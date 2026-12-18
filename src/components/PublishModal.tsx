import React, { useEffect, useRef, useState } from 'react';
import { useMusic, DraftDiscInput } from '../context/MusicContext';
import { Album, AlbumEdition, ReleaseType } from '../types/music';
import { GENRE_GROUPS, ALL_GENRES } from '../lib/genres';
import { fileToImageDataUrl } from '../lib/mediaStore';
import { Artwork, ArtistAvatar } from './MediaFallback';
import {
  X,
  Upload,
  Video,
  Clock,
  Disc,
  AlertCircle,
  CheckCircle2,
  Play,
  Pause,
  FileAudio,
  Image as ImageIcon,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  User,
  Images,
  Sparkles,
} from 'lucide-react';

interface PublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingAlbum?: Album | null;
}

interface DraftTrackItem {
  key: string;
  title: string;
  audioFile: File;
  blobUrl: string;
  duration: number;
  isExplicit: boolean;
  isBonusTrack: boolean;
  fileName: string;
}

interface DraftDiscItem {
  key: string;
  title: string;
  coverFile: File | null;
  coverPreviewUrl: string;
  tracks: DraftTrackItem[];
}

interface DraftGalleryItem {
  key: string;
  file: File;
  previewUrl: string;
}

const EDITIONS: AlbumEdition[] = ['Standard', 'Deluxe', 'Super Deluxe', 'Expanded', 'Remastered', 'Custom'];

const AI_TOOLS = [
  'Google Lyria',
  'Suno v4',
  'Suno v3.5',
  'Udio v1.5',
  'Stable Audio 2.0',
  'Riffusion',
  'MusicLM',
  'Mubert AI',
  'AIVA',
  'Soundraw',
  'Custom Model',
];

function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac|opus|wma)$/i.test(file.name);
}

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(file.name);
}

function cleanFileTitle(name: string): string {
  return name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function formatDuration(secs: number): string {
  const safe = Math.max(0, Math.round(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function readAudioFile(file: File): Promise<{ blobUrl: string; duration: number }> {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const finish = (ok: boolean, dur = 0) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      if (ok) resolve({ blobUrl, duration: dur });
      else {
        URL.revokeObjectURL(blobUrl);
        reject(new Error(`Could not read audio file "${file.name}".`));
      }
    };

    const timer = window.setTimeout(() => {
      finish(true, 0);
    }, 4000);

    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      finish(true, dur);
    };
    audio.onerror = () => finish(false);
    audio.src = blobUrl;
  });
}

function readVideoDuration(file: File): Promise<{ blobUrl: string; duration: number }> {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';

    let settled = false;
    const finish = (ok: boolean, dur = 0) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      if (ok) resolve({ blobUrl, duration: dur });
      else {
        URL.revokeObjectURL(blobUrl);
        reject(new Error('Could not read video file metadata.'));
      }
    };

    const timer = window.setTimeout(() => finish(false), 6000);

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      finish(true, dur);
    };
    video.onerror = () => finish(false);
    video.src = blobUrl;
  });
}

function makeEmptyDisc(title = ''): DraftDiscItem {
  return {
    key: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    coverFile: null,
    coverPreviewUrl: '',
    tracks: [],
  };
}

export const PublishModal: React.FC<PublishModalProps> = ({ isOpen, onClose, existingAlbum }) => {
  const { publishTrackOrAlbum, addDiscToAlbum, user, albums, artistProfiles } = useMusic();

  const isAppendMode = Boolean(existingAlbum);
  const existingMaxDisc = existingAlbum
    ? Math.max(1, ...(existingAlbum.discs?.map((d) => d.discNumber) || [1]))
    : 0;

  // Release metadata
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState('');
  const [releaseType, setReleaseType] = useState<ReleaseType>('single');
  const [edition, setEdition] = useState<AlbumEdition>('Standard');
  const [customEdition, setCustomEdition] = useState('');
  const [parentAlbumId, setParentAlbumId] = useState('');
  const [upgradeToDeluxe, setUpgradeToDeluxe] = useState(true);

  const [genreSelect, setGenreSelect] = useState<string>(ALL_GENRES[0]);
  const [customGenre, setCustomGenre] = useState('');
  const [aiToolSelect, setAiToolSelect] = useState<string>('Google Lyria');
  const [customAiTool, setCustomAiTool] = useState('');
  const [prompt, setPrompt] = useState('');
  const [description, setDescription] = useState('');
  const [isExplicit, setIsExplicit] = useState(false);

  // Single audio state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioBlobUrl, setAudioBlobUrl] = useState('');
  const [audioDuration, setAudioDuration] = useState(0);

  // Multi-disc state
  const [discs, setDiscs] = useState<DraftDiscItem[]>([makeEmptyDisc('Main Album')]);

  // Preview playback
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);

  // Cover art & gallery images
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [galleryItems, setGalleryItems] = useState<DraftGalleryItem[]>([]);

  // Artist image & about
  const [artistImageFile, setArtistImageFile] = useState<File | null>(null);
  const [artistImagePreviewUrl, setArtistImagePreviewUrl] = useState('');
  const [artistAvatarMediaId, setArtistAvatarMediaId] = useState<string | undefined>(undefined);
  const [aboutArtist, setAboutArtist] = useState('');

  // Wave video short (<= 60s)
  const [includeWaveVideo, setIncludeWaveVideo] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoError, setVideoError] = useState('');

  // Scheduled drop
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('2026-12-25T00:00');

  // Drag states & errors
  const [dragZone, setDragZone] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    setPreviewingKey(null);
  };

  // Initialize / reset form whenever modal opens or target album changes
  useEffect(() => {
    stopPreview();
    if (!isOpen) return;

    const myProfile = user ? artistProfiles[user.uid] : undefined;
    setFormError('');
    setVideoError('');
    setDragZone(null);
    setIsSubmitting(false);

    if (existingAlbum) {
      setTitle(existingAlbum.title);
      setReleaseType(existingAlbum.releaseType);
      setUpgradeToDeluxe(true);
      const nextEd = existingAlbum.isDeluxe ? (existingAlbum.edition || 'Deluxe') : 'Deluxe';
      if (EDITIONS.includes(nextEd as AlbumEdition) && nextEd !== 'Custom') {
        setEdition(nextEd as AlbumEdition);
        setCustomEdition('');
      } else {
        setEdition('Custom');
        setCustomEdition(nextEd);
      }
      setCoverFile(null);
      setCoverPreviewUrl('');
      setGalleryItems([]);
      setDiscs([makeEmptyDisc(`Deluxe Disc ${existingMaxDisc + 1}`)]);
    } else {
      setTitle('');
      setArtistName(myProfile?.name || user?.displayName || '');
      setArtistImageFile(null);
      setArtistImagePreviewUrl(myProfile?.avatarUrl || user?.photoURL || '');
      setArtistAvatarMediaId(myProfile?.avatarMediaId);
      setAboutArtist(myProfile?.aboutArtist || '');
      setReleaseType('single');
      setEdition('Standard');
      setCustomEdition('');
      setParentAlbumId('');
      setGenreSelect(myProfile?.genre && ALL_GENRES.includes(myProfile.genre) ? myProfile.genre : ALL_GENRES[0]);
      setCustomGenre(myProfile?.genre && !ALL_GENRES.includes(myProfile.genre) ? myProfile.genre : '');
      setAiToolSelect('Google Lyria');
      setCustomAiTool('');
      setPrompt('');
      setDescription('');
      setIsExplicit(false);
      setAudioFile(null);
      setAudioBlobUrl('');
      setAudioDuration(0);
      setCoverFile(null);
      setCoverPreviewUrl('');
      setGalleryItems([]);
      setDiscs([makeEmptyDisc('Main Album')]);
      setIncludeWaveVideo(false);
      setVideoFile(null);
      setVideoDuration(0);
      setIsScheduled(false);
      setScheduledDate('2026-12-25T00:00');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, existingAlbum?.id]);

  // Cleanup preview on unmount
  useEffect(() => {
    return () => stopPreview();
  }, []);

  if (!isOpen) return null;

  const handleClose = () => {
    stopPreview();
    onClose();
  };

  const togglePreview = (key: string, url: string) => {
    if (!url) return;
    if (previewingKey === key && previewAudioRef.current) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(url);
    audio.setAttribute('controlsList', 'nodownload');
    previewAudioRef.current = audio;
    setPreviewingKey(key);
    audio.onended = () => setPreviewingKey(null);
    audio.play().catch(() => {
      setPreviewingKey(null);
      setFormError('Could not preview this audio file.');
    });
  };

  const handleReleaseTypeChange = (next: ReleaseType) => {
    if (next !== 'single' && releaseType === 'single' && audioFile && audioBlobUrl) {
      setDiscs((prev) => {
        if (prev.length > 0 && prev[0].tracks.length === 0) {
          const item: DraftTrackItem = {
            key: `trk-${Date.now()}`,
            title: title.trim() || cleanFileTitle(audioFile.name),
            audioFile,
            blobUrl: audioBlobUrl,
            duration: audioDuration,
            isExplicit,
            isBonusTrack: false,
            fileName: audioFile.name,
          };
          return [{ ...prev[0], tracks: [item] }, ...prev.slice(1)];
        }
        return prev;
      });
    }
    setReleaseType(next);
    setFormError('');
  };

  // Single audio ingestion
  const ingestSingleAudio = async (file: File) => {
    setFormError('');
    if (!isAudioFile(file)) {
      setFormError('Please select a valid audio file (.mp3, .wav, .m4a, .ogg, .flac, .aac).');
      return;
    }
    stopPreview();
    try {
      const { blobUrl, duration } = await readAudioFile(file);
      setAudioFile(file);
      setAudioBlobUrl(blobUrl);
      setAudioDuration(duration);
      if (!title.trim()) {
        setTitle(cleanFileTitle(file.name).slice(0, 100));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not read audio file.');
    }
  };

  // Multi-disc audio ingestion
  const ingestDiscTracks = async (discKey: string, fileList: FileList | File[]) => {
    setFormError('');
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const valid = files.filter(isAudioFile);
    if (valid.length === 0) {
      setFormError('Please drop valid audio files (.mp3, .wav, .m4a, .ogg, .flac, .aac).');
      return;
    }

    const added: DraftTrackItem[] = [];
    for (const file of valid) {
      try {
        const { blobUrl, duration } = await readAudioFile(file);
        added.push({
          key: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanFileTitle(file.name).slice(0, 100),
          audioFile: file,
          blobUrl,
          duration,
          isExplicit: false,
          isBonusTrack: false,
          fileName: file.name,
        });
      } catch {
        setFormError(`Skipped unreadable audio file "${file.name}".`);
      }
    }

    if (added.length > 0) {
      setDiscs((prev) =>
        prev.map((d) => (d.key === discKey ? { ...d, tracks: [...d.tracks, ...added] } : d))
      );
      if (!isAppendMode && !title.trim() && added[0]) {
        setTitle(added[0].title);
      }
    }
  };

  const ingestCoverImage = async (file: File) => {
    setFormError('');
    if (!isImageFile(file)) {
      setFormError('Please select a valid image file for cover art (.jpg, .png, .webp, .avif).');
      return;
    }
    try {
      const previewUrl = await fileToImageDataUrl(file, 900);
      setCoverFile(file);
      setCoverPreviewUrl(previewUrl);
    } catch {
      setFormError('Could not read the selected cover art image.');
    }
  };

  const ingestDiscCover = async (discKey: string, file: File) => {
    setFormError('');
    if (!isImageFile(file)) {
      setFormError('Please select a valid image file for the disc cover.');
      return;
    }
    try {
      const url = await fileToImageDataUrl(file, 900);
      setDiscs((prev) =>
        prev.map((d) => (d.key === discKey ? { ...d, coverFile: file, coverPreviewUrl: url } : d))
      );
    } catch {
      setFormError('Could not read the selected disc cover image.');
    }
  };

  const ingestArtistImage = async (file: File) => {
    setFormError('');
    if (!isImageFile(file)) {
      setFormError('Please select a valid image file for the artist image.');
      return;
    }
    try {
      const previewUrl = await fileToImageDataUrl(file, 512);
      setArtistImageFile(file);
      setArtistImagePreviewUrl(previewUrl);
      setArtistAvatarMediaId(undefined);
    } catch {
      setFormError('Could not read the selected artist image.');
    }
  };

  const ingestGalleryImages = async (fileList: FileList | File[]) => {
    setFormError('');
    const valid = Array.from(fileList).filter(isImageFile);
    if (valid.length === 0) {
      setFormError('Please select valid image files for the gallery.');
      return;
    }
    const items: DraftGalleryItem[] = [];
    for (const file of valid.slice(0, 12)) {
      try {
        const previewUrl = await fileToImageDataUrl(file, 900);
        items.push({
          key: `gal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl,
        });
      } catch {
        // skip unreadable image
      }
    }
    if (items.length === 0) {
      setFormError('Could not read the selected gallery image(s).');
      return;
    }
    setGalleryItems((prev) => [...prev, ...items].slice(0, 12));
  };

  const ingestWaveVideo = async (file: File) => {
    setVideoError('');
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
      setVideoError('Please select a valid video file (.mp4, .webm, .mov).');
      return;
    }
    try {
      const { duration } = await readVideoDuration(file);
      if (duration > 60) {
        setVideoError(`Video is ${Math.round(duration)}s long. Song Waves must be 1 minute (60s) or less.`);
        setVideoFile(null);
        setVideoDuration(0);
      } else {
        setVideoFile(file);
        setVideoDuration(Math.max(1, Math.round(duration)));
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Could not read video file.');
    }
  };

  const updateDiscTrack = (discKey: string, trackKey: string, patch: Partial<DraftTrackItem>) => {
    setDiscs((prev) =>
      prev.map((d) =>
        d.key === discKey
          ? { ...d, tracks: d.tracks.map((t) => (t.key === trackKey ? { ...t, ...patch } : t)) }
          : d
      )
    );
  };

  const moveTrackOrder = (discKey: string, trackIdx: number, dir: -1 | 1) => {
    setDiscs((prev) =>
      prev.map((d) => {
        if (d.key !== discKey) return d;
        const target = trackIdx + dir;
        if (target < 0 || target >= d.tracks.length) return d;
        const copy = [...d.tracks];
        const [item] = copy.splice(trackIdx, 1);
        copy.splice(target, 0, item);
        return { ...d, tracks: copy };
      })
    );
  };

  const moveTrackToDisc = (fromDiscKey: string, toDiscKey: string, trackKey: string) => {
    if (fromDiscKey === toDiscKey) return;
    setDiscs((prev) => {
      const source = prev.find((d) => d.key === fromDiscKey);
      const track = source?.tracks.find((t) => t.key === trackKey);
      if (!track) return prev;
      return prev.map((d) => {
        if (d.key === fromDiscKey) {
          return { ...d, tracks: d.tracks.filter((t) => t.key !== trackKey) };
        }
        if (d.key === toDiscKey) {
          return { ...d, tracks: [...d.tracks, track] };
        }
        return d;
      });
    });
  };

  const removeDiscTrack = (discKey: string, trackKey: string) => {
    if (previewingKey === trackKey) stopPreview();
    setDiscs((prev) =>
      prev.map((d) => (d.key === discKey ? { ...d, tracks: d.tracks.filter((t) => t.key !== trackKey) } : d))
    );
  };

  const dragHandlers = (zoneId: string, onFiles: (files: FileList) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragZone !== zoneId) setDragZone(zoneId);
    },
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragZone === zoneId) setDragZone(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragZone(null);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        onFiles(e.dataTransfer.files);
      }
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const resolvedEdition = edition === 'Custom' ? customEdition.trim() || 'Deluxe' : edition;
    const isDeluxeEdition = /deluxe|expanded|remaster/i.test(resolvedEdition) || (edition === 'Custom' && Boolean(customEdition.trim()));

    if (isAppendMode && existingAlbum) {
      const nonEmptyDiscs = discs.filter((d) => d.tracks.length > 0);
      if (nonEmptyDiscs.length === 0) {
        setFormError('Drop at least one audio file onto a disc before adding it to this release.');
        return;
      }
      setIsSubmitting(true);
      try {
        const draftDiscs: DraftDiscInput[] = nonEmptyDiscs.map((d, idx) => ({
          discNumber: existingMaxDisc + idx + 1,
          title: d.title.trim(),
          coverFile: d.coverFile,
          tracks: d.tracks.map((t) => ({
            title: t.title.trim() || cleanFileTitle(t.fileName),
            audioFile: t.audioFile,
            duration: t.duration,
            isExplicit: t.isExplicit,
            isBonusTrack: t.isBonusTrack,
          })),
        }));

        await addDiscToAlbum(existingAlbum.id, {
          upgradeToDeluxe,
          edition: upgradeToDeluxe ? resolvedEdition : existingAlbum.edition,
          newCoverFile: coverFile,
          addedGalleryFiles: galleryItems.map((g) => g.file),
          discs: draftDiscs,
        });
        handleClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Failed to update release.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // New release validation
    if (!title.trim()) {
      setFormError('Please enter a release title.');
      return;
    }
    if (!artistName.trim()) {
      setFormError('Please enter an artist or creator name.');
      return;
    }

    const resolvedGenre = genreSelect === '__custom__' ? customGenre.trim() || 'Other' : genreSelect;
    const resolvedAiTool = aiToolSelect === 'Custom Model' ? customAiTool.trim() || 'Custom Model' : aiToolSelect;

    if (releaseType === 'single') {
      if (!audioFile) {
        setFormError('Please drop or select your audio file from your device.');
        return;
      }
    } else {
      const totalTracks = discs.reduce((sum, d) => sum + d.tracks.length, 0);
      if (totalTracks === 0) {
        setFormError('Please drop at least one audio file onto Disc 1 (or another disc).');
        return;
      }
    }

    if (includeWaveVideo && videoFile && videoDuration > 60) {
      setFormError('Wave video must be 60 seconds or less.');
      return;
    }

    let scheduledIso = '';
    if (isScheduled) {
      const parsed = new Date(scheduledDate);
      if (Number.isNaN(parsed.getTime())) {
        setFormError('Please pick a valid scheduled release date.');
        return;
      }
      scheduledIso = parsed.toISOString();
    }

    setIsSubmitting(true);
    try {
      const draftDiscs: DraftDiscInput[] =
        releaseType === 'single'
          ? []
          : discs
              .filter((d) => d.tracks.length > 0)
              .map((d, idx) => ({
                discNumber: idx + 1,
                title: d.title.trim(),
                coverFile: d.coverFile,
                tracks: d.tracks.map((t) => ({
                  title: t.title.trim() || cleanFileTitle(t.fileName),
                  audioFile: t.audioFile,
                  duration: t.duration,
                  isExplicit: t.isExplicit || isExplicit,
                  isBonusTrack: t.isBonusTrack,
                })),
              }));

      await publishTrackOrAlbum({
        title: title.trim(),
        artistName: artistName.trim(),
        artistAvatarFile: artistImageFile,
        artistAvatarUrl: artistImageFile ? undefined : artistImagePreviewUrl.trim(),
        artistAvatarMediaId: artistImageFile ? undefined : artistAvatarMediaId,
        aboutArtist: aboutArtist.trim(),
        releaseType,
        edition: resolvedEdition,
        isDeluxe: isDeluxeEdition,
        parentAlbumId: parentAlbumId || undefined,
        coverFile,
        coverUrl: coverFile ? undefined : coverPreviewUrl.trim(),
        galleryFiles: galleryItems.map((g) => g.file),
        genre: resolvedGenre,
        aiTool: resolvedAiTool,
        prompt: prompt.trim(),
        description: description.trim(),
        isExplicit,
        audioFile: releaseType === 'single' ? audioFile : undefined,
        duration: releaseType === 'single' ? audioDuration : undefined,
        discs: draftDiscs,
        videoFile: includeWaveVideo ? videoFile : null,
        videoDuration: includeWaveVideo ? videoDuration : 0,
        scheduledReleaseDate: scheduledIso,
      });

      handleClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to publish release.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderMultiDiscBuilder = () => {
    const startNumber = isAppendMode ? existingMaxDisc + 1 : 1;
    const totalAddedTracks = discs.reduce((sum, d) => sum + d.tracks.length, 0);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center gap-2">
            <Disc className="w-4 h-4 text-cyan-400" />
            <span>
              {isAppendMode ? 'New Discs & Tracks *' : 'Discs & Tracklist (Drop Audio Files) *'}
            </span>
          </label>
          <span className="text-[11px] font-mono text-cyan-400 tabular-nums">
            {discs.length} {discs.length === 1 ? 'disc' : 'discs'} · {totalAddedTracks}{' '}
            {totalAddedTracks === 1 ? 'track' : 'tracks'}
          </span>
        </div>

        <div className="space-y-3">
          {discs.map((disc, dIdx) => {
            const discNumber = startNumber + dIdx;
            const zoneId = `disc-audio-${disc.key}`;
            const coverZoneId = `disc-cover-${disc.key}`;

            return (
              <div
                key={disc.key}
                className="rounded-xl border border-neutral-800 bg-neutral-950/80 p-3.5 space-y-3"
              >
                {/* Disc Header */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-2 py-1 rounded-md bg-neutral-900 border border-neutral-700 text-[11px] font-mono font-bold text-cyan-300 shrink-0">
                    DISC {discNumber}
                  </span>

                  <input
                    type="text"
                    maxLength={80}
                    placeholder={
                      discNumber === 1
                        ? 'Optional disc title (e.g. Main Album)'
                        : 'Optional disc title (e.g. Deluxe Bonus, Instrumentals)'
                    }
                    value={disc.title}
                    onChange={(e) =>
                      setDiscs((prev) =>
                        prev.map((d) => (d.key === disc.key ? { ...d, title: e.target.value } : d))
                      )
                    }
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                  />

                  {/* Optional per-disc cover art */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label
                      {...dragHandlers(coverZoneId, (files) => files[0] && ingestDiscCover(disc.key, files[0]))}
                      title="Optional cover art for this disc"
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        dragZone === coverZoneId
                          ? 'border-cyan-400 bg-cyan-950/40 text-cyan-200'
                          : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      {disc.coverPreviewUrl ? (
                        <img
                          src={disc.coverPreviewUrl}
                          alt={`Disc ${discNumber} cover`}
                          className="w-5 h-5 rounded object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                      <span>{disc.coverPreviewUrl ? 'Disc Art' : '+ Disc Art'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          if (e.target.files?.[0]) ingestDiscCover(disc.key, e.target.files[0]);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    {disc.coverPreviewUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDiscs((prev) =>
                            prev.map((d) =>
                              d.key === disc.key ? { ...d, coverFile: null, coverPreviewUrl: '' } : d
                            )
                          )
                        }
                        title="Clear disc cover art"
                        className="p-1 text-neutral-500 hover:text-red-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {discs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (disc.tracks.some((t) => t.key === previewingKey)) stopPreview();
                        setDiscs((prev) => prev.filter((d) => d.key !== disc.key));
                      }}
                      title={`Remove Disc ${discNumber}`}
                      className="p-1.5 text-neutral-500 hover:text-red-400 hover:bg-neutral-900 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Disc Audio Multi-File Drop Zone */}
                <label
                  {...dragHandlers(zoneId, (files) => void ingestDiscTracks(disc.key, files))}
                  className={`border border-dashed rounded-lg p-3.5 flex flex-col items-center justify-center cursor-pointer transition-colors text-center ${
                    dragZone === zoneId
                      ? 'border-cyan-400 bg-cyan-950/30'
                      : 'border-neutral-700 hover:border-cyan-500/80 bg-neutral-900/50'
                  }`}
                >
                  <FileAudio className="w-5 h-5 text-cyan-400 mb-1" />
                  <span className="text-xs font-semibold text-neutral-200">
                    Click or drag &amp; drop one or more audio files onto Disc {discNumber}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500 mt-0.5">
                    MP3, WAV, M4A, FLAC, OGG · Multi-select supported
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
                    onChange={(e) => {
                      if (e.target.files) void ingestDiscTracks(disc.key, e.target.files);
                      e.currentTarget.value = '';
                    }}
                    className="hidden"
                  />
                </label>

                {/* Tracks Inside Disc */}
                {disc.tracks.length > 0 && (
                  <div className="space-y-1.5">
                    {disc.tracks.map((trk, tIdx) => (
                      <div
                        key={trk.key}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-lg bg-neutral-900/90 border border-neutral-800 text-xs"
                      >
                        <span className="font-mono text-neutral-500 w-5 text-center shrink-0 tabular-nums">
                          {tIdx + 1}
                        </span>

                        <button
                          type="button"
                          onClick={() => togglePreview(trk.key, trk.blobUrl)}
                          title={previewingKey === trk.key ? 'Stop preview' : 'Preview audio'}
                          className="p-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-cyan-300 shrink-0"
                        >
                          {previewingKey === trk.key ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </button>

                        <input
                          type="text"
                          maxLength={100}
                          value={trk.title}
                          onChange={(e) =>
                            updateDiscTrack(disc.key, trk.key, { title: e.target.value })
                          }
                          placeholder="Track title"
                          className="flex-1 min-w-[120px] px-2 py-1 bg-neutral-950 border border-neutral-800 rounded text-xs text-white focus:outline-none focus:border-cyan-500"
                        />

                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums shrink-0">
                          {formatDuration(trk.duration)}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            updateDiscTrack(disc.key, trk.key, { isExplicit: !trk.isExplicit })
                          }
                          title="Toggle Explicit [E] badge"
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 transition-colors ${
                            trk.isExplicit
                              ? 'bg-red-950 border-red-700 text-red-400'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-500 hover:text-neutral-300'
                          }`}
                        >
                          E
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            updateDiscTrack(disc.key, trk.key, { isBonusTrack: !trk.isBonusTrack })
                          }
                          title="Mark as bonus track"
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border shrink-0 transition-colors ${
                            trk.isBonusTrack
                              ? 'bg-violet-950 border-violet-700 text-violet-300'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-500 hover:text-neutral-300'
                          }`}
                        >
                          Bonus
                        </button>

                        {discs.length > 1 && (
                          <select
                            aria-label="Move track to disc"
                            value={disc.key}
                            onChange={(e) => moveTrackToDisc(disc.key, e.target.value, trk.key)}
                            className="px-1.5 py-1 bg-neutral-950 border border-neutral-800 rounded text-[10px] font-mono text-neutral-300 shrink-0"
                          >
                            {discs.map((targetD, targetIdx) => (
                              <option key={targetD.key} value={targetD.key}>
                                D{startNumber + targetIdx}
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="flex items-center shrink-0">
                          <button
                            type="button"
                            disabled={tIdx === 0}
                            onClick={() => moveTrackOrder(disc.key, tIdx, -1)}
                            className="p-1 text-neutral-500 hover:text-white disabled:opacity-30"
                            title="Move up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={tIdx === disc.tracks.length - 1}
                            onClick={() => moveTrackOrder(disc.key, tIdx, 1)}
                            className="p-1 text-neutral-500 hover:text-white disabled:opacity-30"
                            title="Move down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDiscTrack(disc.key, trk.key)}
                            className="p-1 text-neutral-500 hover:text-red-400"
                            title="Remove track"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            const nextNum = startNumber + discs.length;
            setDiscs((prev) => [
              ...prev,
              makeEmptyDisc(nextNum === 2 ? 'Bonus / Side B' : `Disc ${nextNum}`),
            ]);
          }}
          className="w-full py-2 rounded-xl border border-dashed border-neutral-700 hover:border-cyan-500 text-xs font-semibold text-cyan-300 hover:bg-cyan-950/20 flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Disc {startNumber + discs.length}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-5 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white truncate">
                {isAppendMode && existingAlbum
                  ? `Add Disc / Deluxe — ${existingAlbum.title}`
                  : 'Publish Music Release'}
              </h2>
              {isAppendMode && existingAlbum && (
                <p className="text-[11px] font-mono text-neutral-400 truncate">
                  Currently {existingMaxDisc} {existingMaxDisc === 1 ? 'disc' : 'discs'} ·{' '}
                  {existingAlbum.tracksCount} tracks
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {isAppendMode ? (
            <>
              {/* Upgrade to Deluxe / Edition */}
              <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-400" />
                    <span className="text-xs font-bold text-white">
                      Upgrade / Tag Edition (Deluxe, Expanded, etc.)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={upgradeToDeluxe}
                    onChange={(e) => setUpgradeToDeluxe(e.target.checked)}
                    className="w-4 h-4 accent-violet-500 cursor-pointer"
                  />
                </div>
                {upgradeToDeluxe && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <select
                      value={edition}
                      onChange={(e) => setEdition(e.target.value as AlbumEdition)}
                      className="px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                    >
                      {EDITIONS.filter((ed) => ed !== 'Standard').map((ed) => (
                        <option key={ed} value={ed}>
                          {ed} Edition
                        </option>
                      ))}
                    </select>
                    {edition === 'Custom' && (
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="e.g. Anniversary, Director's Cut"
                        value={customEdition}
                        onChange={(e) => setCustomEdition(e.target.value)}
                        className="px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                      />
                    )}
                  </div>
                )}
              </div>

              {renderMultiDiscBuilder()}

              {/* Optional Updated Cover Art & Extra Gallery Images */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-neutral-300">
                    Update Main Cover Art (Optional)
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-lg overflow-hidden border border-neutral-800 shrink-0">
                      <Artwork
                        src={coverPreviewUrl || existingAlbum?.coverUrl}
                        alt={existingAlbum?.title || 'Cover'}
                        seed={existingAlbum?.id}
                        className="w-full h-full object-cover"
                        iconClassName="w-6 h-6 text-neutral-500"
                      />
                    </div>
                    <label
                      {...dragHandlers('append-cover', (f) => f[0] && ingestCoverImage(f[0]))}
                      className={`flex-1 border border-dashed rounded-lg p-3 text-center cursor-pointer text-xs transition-colors ${
                        dragZone === 'append-cover'
                          ? 'border-cyan-400 bg-cyan-950/30'
                          : 'border-neutral-700 hover:border-cyan-500 bg-neutral-950/60'
                      }`}
                    >
                      <span className="text-neutral-200 font-medium block truncate">
                        {coverFile ? coverFile.name : 'Replace cover from device'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          if (e.target.files?.[0]) ingestCoverImage(e.target.files[0]);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-neutral-300">
                    Add Extra Images to Gallery (Optional)
                  </label>
                  <label
                    {...dragHandlers('append-gallery', (f) => ingestGalleryImages(f))}
                    className={`border border-dashed rounded-lg p-3 h-16 flex flex-col items-center justify-center text-center cursor-pointer text-xs transition-colors ${
                      dragZone === 'append-gallery'
                        ? 'border-cyan-400 bg-cyan-950/30'
                        : 'border-neutral-700 hover:border-cyan-500 bg-neutral-950/60'
                    }`}
                  >
                    <span className="text-neutral-200 font-medium">
                      {galleryItems.length > 0
                        ? `${galleryItems.length} new image(s) queued`
                        : 'Drop or select images'}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files) ingestGalleryImages(e.target.files);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              {galleryItems.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {galleryItems.map((item) => (
                    <div
                      key={item.key}
                      className="relative w-14 h-14 rounded-lg overflow-hidden border border-neutral-700"
                    >
                      <img src={item.previewUrl} alt="Gallery" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setGalleryItems((prev) => prev.filter((g) => g.key !== item.key))
                        }
                        className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-neutral-950/80 text-white hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Release Format & Edition */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono uppercase text-neutral-400 font-semibold">
                    Release Format
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { type: 'single' as const, label: 'Single', desc: '1 Track' },
                      { type: 'ep' as const, label: 'EP', desc: 'Multi-Track / Discs' },
                      { type: 'album' as const, label: 'Album', desc: 'Full / Multi-Disc' },
                    ].map(({ type, label, desc }) => (
                      <button
                        type="button"
                        key={type}
                        onClick={() => handleReleaseTypeChange(type)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          releaseType === type
                            ? 'bg-neutral-800 border-cyan-500 shadow-sm shadow-cyan-950'
                            : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                        }`}
                      >
                        <span className="block text-xs font-bold text-white">{label}</span>
                        <span className="block text-[11px] font-mono text-cyan-400">{desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Edition Selector (Standard, Deluxe, Super Deluxe, etc.) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-mono text-neutral-300">Edition</label>
                    <div className="flex gap-2">
                      <select
                        value={edition}
                        onChange={(e) => setEdition(e.target.value as AlbumEdition)}
                        className="flex-1 px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        {EDITIONS.map((ed) => (
                          <option key={ed} value={ed}>
                            {ed === 'Standard' ? 'Standard Edition' : ed === 'Custom' ? 'Custom Edition...' : `${ed} Edition`}
                          </option>
                        ))}
                      </select>
                      {edition === 'Custom' && (
                        <input
                          type="text"
                          maxLength={40}
                          placeholder="e.g. Complete"
                          value={customEdition}
                          onChange={(e) => setCustomEdition(e.target.value)}
                          className="w-36 px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                        />
                      )}
                    </div>
                  </div>

                  {releaseType !== 'single' && edition !== 'Standard' && albums.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-xs font-mono text-neutral-300">
                        Link to Original Release (Optional)
                      </label>
                      <select
                        value={parentAlbumId}
                        onChange={(e) => setParentAlbumId(e.target.value)}
                        className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="">Standalone release</option>
                        {albums.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title} ({a.artistName})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Audio Upload: Single OR Multi-Disc */}
              {releaseType === 'single' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center justify-between">
                    <span>Drop Audio File from System *</span>
                    <span className="text-[11px] text-cyan-400 font-normal">Streaming Only</span>
                  </label>

                  <label
                    {...dragHandlers('single-audio', (f) => f[0] && void ingestSingleAudio(f[0]))}
                    className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition-colors text-center group ${
                      dragZone === 'single-audio'
                        ? 'border-cyan-400 bg-cyan-950/30'
                        : 'border-neutral-700 hover:border-cyan-500 bg-neutral-950/70'
                    }`}
                  >
                    <FileAudio className="w-8 h-8 text-cyan-400 mb-2 group-hover:scale-105 transition-transform" />
                    <span className="text-xs font-bold text-white">
                      {audioFile ? audioFile.name : 'Click or drag & drop an audio file from your device'}
                    </span>
                    <span className="text-[11px] font-mono text-neutral-400 mt-1">
                      MP3, WAV, M4A, FLAC, OGG · No downloads allowed
                    </span>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
                      onChange={(e) => {
                        if (e.target.files?.[0]) void ingestSingleAudio(e.target.files[0]);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  {audioFile && (
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 text-xs font-mono gap-2">
                      <div className="flex items-center gap-2 text-cyan-300 truncate min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="truncate">{audioFile.name}</span>
                        <span className="text-neutral-500 tabular-nums shrink-0">
                          ({formatDuration(audioDuration)})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePreview('single', audioBlobUrl)}
                          className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white flex items-center gap-1"
                        >
                          {previewingKey === 'single' ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>{previewingKey === 'single' ? 'Stop' : 'Preview'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (previewingKey === 'single') stopPreview();
                            setAudioFile(null);
                            setAudioBlobUrl('');
                            setAudioDuration(0);
                          }}
                          className="p-1 text-neutral-400 hover:text-red-400"
                          title="Remove audio file"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                renderMultiDiscBuilder()
              )}

              {/* Cover Art & Additional Images from System */}
              <div className="space-y-3 p-4 rounded-xl border border-neutral-800 bg-neutral-950/50">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center justify-between">
                    <span>Cover Art from System / Device</span>
                    <span className="text-[11px] text-neutral-400 font-normal">JPG, PNG, WebP, AVIF</span>
                  </label>
                  <div className="flex items-center gap-3.5">
                    <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 shrink-0">
                      <Artwork
                        src={
                          coverPreviewUrl.startsWith('data:') ||
                          /^https?:\/\/\S+$/i.test(coverPreviewUrl.trim())
                            ? coverPreviewUrl.trim()
                            : ''
                        }
                        alt={title || 'Cover art'}
                        className="w-full h-full object-cover"
                        iconClassName="w-7 h-7 text-neutral-600"
                      />
                      {coverPreviewUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverFile(null);
                            setCoverPreviewUrl('');
                          }}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-neutral-950/85 text-white hover:text-red-400"
                          title="Remove cover art"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <label
                      {...dragHandlers('cover-art', (f) => f[0] && ingestCoverImage(f[0]))}
                      className={`flex-1 border-2 border-dashed rounded-xl p-3.5 flex flex-col items-center justify-center cursor-pointer transition-colors text-center ${
                        dragZone === 'cover-art'
                          ? 'border-cyan-400 bg-cyan-950/30'
                          : 'border-neutral-700 hover:border-cyan-500 bg-neutral-900/60'
                      }`}
                    >
                      <ImageIcon className="w-5 h-5 text-neutral-400 mb-1" />
                      <span className="text-xs font-semibold text-white truncate max-w-full">
                        {coverFile ? coverFile.name : 'Click or drag & drop cover art image'}
                      </span>
                      <span className="text-[10px] font-mono text-neutral-500 mt-0.5">
                        Square format recommended
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          if (e.target.files?.[0]) ingestCoverImage(e.target.files[0]);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    maxLength={500}
                    placeholder="Or paste public https:// cover art URL"
                    aria-label="Cover art image URL"
                    value={
                      coverPreviewUrl.startsWith('data:') || coverPreviewUrl.startsWith('blob:')
                        ? ''
                        : coverPreviewUrl
                    }
                    onChange={(e) => {
                      setCoverFile(null);
                      setCoverPreviewUrl(e.target.value);
                    }}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[11px] text-neutral-500">
                    Files picked from a device stay on this browser until Firebase Storage is
                    enabled; paste an HTTPS link to display on all devices.
                  </p>
                </div>

                {/* Extra Release Images Gallery */}
                <div className="space-y-1.5 pt-2 border-t border-neutral-800/80">
                  <label className="text-xs font-mono text-neutral-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Images className="w-3.5 h-3.5 text-violet-400" />
                      <span>Extra Release Images / Booklet (Optional)</span>
                    </span>
                    <span className="text-[10px] text-neutral-500">{galleryItems.length}/12</span>
                  </label>
                  <label
                    {...dragHandlers('release-gallery', (f) => ingestGalleryImages(f))}
                    className={`border border-dashed rounded-lg p-3 flex items-center justify-center gap-2 cursor-pointer text-xs transition-colors ${
                      dragZone === 'release-gallery'
                        ? 'border-violet-400 bg-violet-950/30 text-violet-200'
                        : 'border-neutral-700 hover:border-violet-500 bg-neutral-900/50 text-neutral-300'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 text-violet-400" />
                    <span>Add promo photos, tracklist card, or artwork from device</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files) ingestGalleryImages(e.target.files);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  {galleryItems.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {galleryItems.map((item) => (
                        <div
                          key={item.key}
                          className="relative w-14 h-14 rounded-lg overflow-hidden border border-neutral-700"
                        >
                          <img src={item.previewUrl} alt="Release extra" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setGalleryItems((prev) => prev.filter((g) => g.key !== item.key))
                            }
                            className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-neutral-950/85 text-white hover:text-red-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Release Title & Genre */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">
                    {releaseType === 'single' ? 'Track Title' : 'Album / EP Title'} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="e.g. Midnight Signal"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">Primary Genre *</label>
                  <select
                    value={genreSelect}
                    onChange={(e) => setGenreSelect(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    {GENRE_GROUPS.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.genres.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__custom__">Other / Custom Genre...</option>
                  </select>
                  {genreSelect === '__custom__' && (
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="Enter custom genre..."
                      value={customGenre}
                      onChange={(e) => setCustomGenre(e.target.value)}
                      className="w-full mt-1.5 px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                    />
                  )}
                </div>
              </div>

              {/* Artist Name, Artist Image & About the Artist */}
              <div className="space-y-3 p-4 rounded-xl border border-neutral-800 bg-neutral-950/50">
                <div className="flex items-center gap-2 text-xs font-mono uppercase text-neutral-300 font-bold">
                  <User className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Artist Identity &amp; Bio</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
                  <div className="sm:col-span-5 flex items-center gap-3">
                    <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-neutral-700 shrink-0">
                      <ArtistAvatar
                        src={
                          artistImagePreviewUrl.startsWith('data:') ||
                          /^https?:\/\/\S+$/i.test(artistImagePreviewUrl.trim())
                            ? artistImagePreviewUrl.trim()
                            : ''
                        }
                        name={artistName || 'Artist'}
                        className="w-full h-full rounded-full"
                        textClassName="text-base"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label
                        {...dragHandlers('artist-img', (f) => f[0] && ingestArtistImage(f[0]))}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                          dragZone === 'artist-img'
                            ? 'border-cyan-400 bg-cyan-950/40 text-cyan-200'
                            : 'border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-cyan-500'
                        }`}
                      >
                        <Upload className="w-3 h-3" />
                        <span>{artistImagePreviewUrl ? 'Change Image' : 'Artist Image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            if (e.target.files?.[0]) ingestArtistImage(e.target.files[0]);
                            e.currentTarget.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {artistImagePreviewUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setArtistImageFile(null);
                            setArtistImagePreviewUrl('');
                            setArtistAvatarMediaId(undefined);
                          }}
                          className="block text-[10px] text-neutral-500 hover:text-red-400"
                        >
                          Remove photo
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-7 space-y-1">
                    <label className="text-xs font-mono text-neutral-300">Artist / Creator Name *</label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      placeholder="Your artist name"
                      value={artistName}
                      onChange={(e) => setArtistName(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <input
                  type="url"
                  maxLength={500}
                  placeholder="Or paste public https:// artist image URL"
                  aria-label="Artist image URL"
                  value={
                    artistImagePreviewUrl.startsWith('data:') ||
                    artistImagePreviewUrl.startsWith('blob:')
                      ? ''
                      : artistImagePreviewUrl
                  }
                  onChange={(e) => {
                    setArtistImageFile(null);
                    setArtistAvatarMediaId(undefined);
                    setArtistImagePreviewUrl(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                />

                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">About the Artist</label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    placeholder="Share your background, sound, influences, or creative process..."
                    value={aboutArtist}
                    onChange={(e) => setAboutArtist(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* AI Tool Used & Prompt */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">AI Tool Used *</label>
                  <select
                    value={aiToolSelect}
                    onChange={(e) => setAiToolSelect(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    {AI_TOOLS.map((tool) => (
                      <option key={tool} value={tool}>
                        {tool}
                      </option>
                    ))}
                  </select>
                  {aiToolSelect === 'Custom Model' && (
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="Enter AI tool / model name..."
                      value={customAiTool}
                      onChange={(e) => setCustomAiTool(e.target.value)}
                      className="w-full mt-1.5 px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                    />
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">AI Prompt Used</label>
                  <input
                    type="text"
                    maxLength={1000}
                    placeholder="e.g. [analog synth, warm bassline, 118 BPM]"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-mono text-neutral-300">Description &amp; Liner Notes</label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  placeholder="Story behind this release, track notes, or credits..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Song Wave Video Short (<= 60s) */}
              <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4 text-pink-400" />
                    <span className="text-xs font-bold text-white">
                      Post Song Wave (Short Video &le; 1 min)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeWaveVideo}
                    onChange={(e) => {
                      setIncludeWaveVideo(e.target.checked);
                      setVideoError('');
                    }}
                    className="w-4 h-4 accent-pink-500 cursor-pointer"
                  />
                </div>

                {includeWaveVideo && (
                  <div className="space-y-2 pt-2 border-t border-neutral-800">
                    <label
                      {...dragHandlers('wave-video', (f) => f[0] && void ingestWaveVideo(f[0]))}
                      className={`border border-dashed rounded-lg p-3 flex flex-col items-center justify-center cursor-pointer text-center transition-colors ${
                        dragZone === 'wave-video'
                          ? 'border-pink-400 bg-pink-950/30'
                          : 'border-neutral-700 hover:border-pink-500 bg-neutral-900/60'
                      }`}
                    >
                      <Video className="w-5 h-5 text-pink-400 mb-1" />
                      <span className="text-xs text-neutral-200">
                        {videoFile
                          ? videoFile.name
                          : 'Click or drag & drop video clip (.mp4, .webm, .mov — max 60s)'}
                      </span>
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => {
                          if (e.target.files?.[0]) void ingestWaveVideo(e.target.files[0]);
                          e.currentTarget.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    {videoDuration > 0 && (
                      <div className="text-[11px] font-mono text-emerald-400">
                        Duration: {videoDuration}s (&le; 60s verified)
                      </div>
                    )}
                    {videoError && (
                      <div className="text-xs text-red-400 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{videoError}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Explicit & Scheduled */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">Explicit Content</span>
                      {isExplicit && (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded">
                          E
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      Allowed — [E] badge is shown everywhere.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isExplicit}
                    onChange={(e) => setIsExplicit(e.target.checked)}
                    className="w-4 h-4 accent-red-500 cursor-pointer shrink-0"
                  />
                </div>

                <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-400" />
                      <span className="text-xs font-bold text-white">Schedule Drop</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isScheduled}
                      onChange={(e) => setIsScheduled(e.target.checked)}
                      className="w-4 h-4 accent-amber-500 cursor-pointer"
                    />
                  </div>
                  {isScheduled && (
                    <input
                      type="datetime-local"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-xs text-white font-mono"
                    />
                  )}
                </div>
              </div>
            </>
          )}

          {formError && (
            <div className="flex items-center gap-2 text-xs text-red-300 p-3 rounded-xl bg-red-950/50 border border-red-800">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 text-xs font-bold bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-neutral-950 rounded-lg shadow-md transition-all disabled:opacity-50"
            >
              {isSubmitting
                ? 'Saving...'
                : isAppendMode
                ? 'Add Disc(s) to Release'
                : 'Publish Release'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
