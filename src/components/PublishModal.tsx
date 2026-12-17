import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { ReleaseType } from '../types/music';
import { 
  X, 
  Upload, 
  Music, 
  Video, 
  Clock, 
  Disc, 
  Layers, 
  AlertCircle, 
  CheckCircle2, 
  Play, 
  Pause,
  FileAudio,
  Image as ImageIcon
} from 'lucide-react';

interface PublishModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PublishModal: React.FC<PublishModalProps> = ({ isOpen, onClose }) => {
  const { publishTrackOrAlbum, user, addWaveVideo } = useMusic();

  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState(user?.displayName || 'AI Creator');
  const [releaseType, setReleaseType] = useState<ReleaseType>('single');
  const [genre, setGenre] = useState('Cyberpunk / Synthwave');
  const [aiTool, setAiTool] = useState('Google Lyria');
  const [prompt, setPrompt] = useState('');
  const [description, setDescription] = useState('');
  const [isExplicit, setIsExplicit] = useState(false);

  // REAL AUDIO FILE DROP FROM SYSTEM
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioBlobUrl, setAudioBlobUrl] = useState<string>('');
  const [audioDuration, setAudioDuration] = useState<number>(180);
  const [isPreviewingAudio, setIsPreviewingAudio] = useState(false);
  const [previewAudioEl, setPreviewAudioEl] = useState<HTMLAudioElement | null>(null);

  // COVER ART FILE FROM SYSTEM / DEVICE
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverBlobUrl, setCoverBlobUrl] = useState<string>('');
  const [coverError, setCoverError] = useState('');

  // ARTIST IMAGE FROM SYSTEM & ABOUT THE ARTIST
  const [artistImageFile, setArtistImageFile] = useState<File | null>(null);
  const [artistImageBlobUrl, setArtistImageBlobUrl] = useState<string>('');
  const [aboutArtist, setAboutArtist] = useState<string>('');
  const [artistImageError, setArtistImageError] = useState('');

  // WAVES VIDEO SHORT DROP STATE (<= 1 min)
  const [includeWaveVideo, setIncludeWaveVideo] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string>('');
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [videoError, setVideoError] = useState<string>('');

  // Scheduled Release Option
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('2026-12-25T00:00');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [audioError, setAudioError] = useState('');

  if (!isOpen) return null;

  // Handle Artist Image File From System
  const handleArtistImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setArtistImageError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setArtistImageError('Please select a valid image file for the artist avatar.');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    setArtistImageFile(file);
    setArtistImageBlobUrl(blobUrl);
  };

  // Handle Cover Art File From System
  const handleCoverFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCoverError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setCoverError('Please select an image file (.jpg, .png, .webp, .avif).');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    setCoverFile(file);
    setCoverBlobUrl(blobUrl);
  };

  // Handle Audio File Drop / Selection From System
  const handleAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAudioError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/') && !file.name.match(/\.(mp3|wav|m4a|ogg|flac|aac)$/i)) {
      setAudioError('Please select a valid audio file (.mp3, .wav, .m4a, .ogg, .flac).');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    const audio = new Audio(blobUrl);

    audio.onloadedmetadata = () => {
      const dur = Math.round(audio.duration);
      setAudioDuration(dur || 180);
      setAudioFile(file);
      setAudioBlobUrl(blobUrl);
      if (!title) {
        setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
      }
    };
  };

  // Handle Video File Drop / Selection (Waves <= 60s)
  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setVideoError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setVideoError('Please select a valid video file (.mp4, .webm, .mov).');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = blobUrl;

    video.onloadedmetadata = () => {
      const dur = video.duration;
      if (dur > 60) {
        setVideoError(`Video duration is ${Math.round(dur)}s. Song Waves must be 1 minute or less (max 60 seconds).`);
        setVideoFile(null);
        setVideoBlobUrl('');
      } else {
        setVideoDuration(Math.round(dur));
        setVideoFile(file);
        setVideoBlobUrl(blobUrl);
      }
    };
  };

  const togglePreview = () => {
    if (!audioBlobUrl) return;
    if (isPreviewingAudio && previewAudioEl) {
      previewAudioEl.pause();
      setIsPreviewingAudio(false);
    } else {
      const a = previewAudioEl || new Audio(audioBlobUrl);
      setPreviewAudioEl(a);
      a.play();
      setIsPreviewingAudio(true);
      a.onended = () => setIsPreviewingAudio(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !artistName.trim() || !aiTool.trim()) return;

    if (!audioFile && !audioBlobUrl) {
      setAudioError('Please drop or select your audio music file to publish.');
      return;
    }

    // Default fallback artwork if none selected from system
    const finalCoverUrl = coverBlobUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&h=600&fit=crop';

    setIsSubmitting(true);

    try {
      const trackId = `track-${Date.now()}`;

      await publishTrackOrAlbum({
        title: title.trim(),
        artistName: artistName.trim(),
        artistAvatarUrl: artistImageBlobUrl || user?.photoURL || '',
        aboutArtist: aboutArtist.trim() || 'Generative music producer publishing original soundscapes on AetherWave.',
        releaseType,
        coverUrl: finalCoverUrl,
        genre,
        aiTool: aiTool.trim(),
        prompt: prompt.trim() || `[${genre}, AI produced, ${aiTool}]`,
        description: description.trim() || 'AI audio release published to AetherWave.',
        isExplicit,
        audioUrl: audioBlobUrl,
        videoUrl: videoBlobUrl,
        videoDuration: videoDuration,
        duration: audioDuration,
        scheduledReleaseDate: isScheduled ? new Date(scheduledDate).toISOString() : '',
      });

      // If user included a wave video short (<= 1 min), publish wave
      if (includeWaveVideo && videoBlobUrl && videoDuration <= 60) {
        addWaveVideo({
          trackId,
          trackTitle: title.trim(),
          artistName: artistName.trim(),
          videoUrl: videoBlobUrl,
          coverUrl: finalCoverUrl,
          duration: videoDuration,
          caption: `${title} visualizer wave #aimusic`,
          isExplicit,
        });
      }

      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-2xl w-full p-6 space-y-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <div className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Publish Music Release</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Release Format Selector: Single, EP, Album */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase text-neutral-400 font-semibold">
              Release Format
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { type: 'single' as const, label: 'Single', desc: '1 Track Release' },
                { type: 'ep' as const, label: "EP", desc: '2-5 Track Release' },
                { type: 'album' as const, label: 'Full Album', desc: '6+ Track Release' },
              ].map(({ type, label, desc }) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setReleaseType(type)}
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

          {/* REAL AUDIO FILE DROP ZONE FROM SYSTEM */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center justify-between">
              <span>Drop Audio Music File from System *</span>
              <span className="text-[11px] text-cyan-400 font-normal">Real Audio Playback</span>
            </label>

            <label className="border-2 border-dashed border-neutral-700 hover:border-cyan-500 rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition-colors bg-neutral-950/70 text-center group">
              <FileAudio className="w-8 h-8 text-cyan-400 mb-2 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-bold text-white">
                {audioFile ? audioFile.name : 'Click to select or drag & drop music file from your device'}
              </span>
              <span className="text-[11px] font-mono text-neutral-400 mt-1">
                MP3, WAV, M4A, FLAC, OGG · Streaming in-browser only
              </span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
                onChange={handleAudioFileChange}
                className="hidden"
              />
            </label>

            {audioFile && (
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 text-xs font-mono">
                <div className="flex items-center gap-2 text-cyan-300 truncate">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">{audioFile.name}</span>
                  <span className="text-neutral-500">({Math.floor(audioDuration / 60)}:{(audioDuration % 60).toString().padStart(2, '0')})</span>
                </div>
                <button
                  type="button"
                  onClick={togglePreview}
                  className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-white flex items-center gap-1 shrink-0"
                >
                  {isPreviewingAudio ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPreviewingAudio ? 'Stop' : 'Preview'}</span>
                </button>
              </div>
            )}

            {audioError && (
              <div className="flex items-center gap-1.5 text-xs text-red-400 p-2 rounded bg-red-950/40 border border-red-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{audioError}</span>
              </div>
            )}
          </div>

          {/* COVER ARTWORK FROM SYSTEM FILES */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center justify-between">
              <span>Cover Art from System / Device *</span>
              <span className="text-[11px] text-neutral-400 font-normal">Select image file</span>
            </label>

            <div className="flex items-start gap-4">
              {/* Image Preview Box */}
              <div className="w-24 h-24 rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 shrink-0 flex items-center justify-center relative group">
                {coverBlobUrl ? (
                  <img src={coverBlobUrl} alt="Cover preview" className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-8 h-8 text-neutral-600" />
                )}
              </div>

              {/* Upload Drop Zone */}
              <div className="flex-1">
                <label className="border-2 border-dashed border-neutral-700 hover:border-cyan-500 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors bg-neutral-950/70 text-center group">
                  <Upload className="w-5 h-5 text-neutral-400 group-hover:text-cyan-400 mb-1" />
                  <span className="text-xs font-bold text-white">
                    {coverFile ? coverFile.name : 'Select or drop cover art image from device'}
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500 mt-0.5">
                    JPG, PNG, WebP, AVIF · Square format recommended
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverFileChange}
                    className="hidden"
                  />
                </label>

                {coverError && (
                  <span className="text-xs text-red-400 mt-1 block">{coverError}</span>
                )}
              </div>
            </div>
          </div>

          {/* Title & Artist */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">
                {releaseType === 'single' ? 'Track Title' : 'Album / EP Title'} *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Neon Horizon"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Artist / Creator Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Aetherial Voyager"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* AI Tool Used & Genre */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">AI Tool Used *</label>
              <select
                value={aiTool}
                onChange={(e) => setAiTool(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="Google Lyria">Google Lyria</option>
                <option value="Suno v3.5">Suno v3.5</option>
                <option value="Suno v3">Suno v3</option>
                <option value="Udio v1.5">Udio v1.5</option>
                <option value="Stable Audio 2.0">Stable Audio 2.0</option>
                <option value="MusicLM">MusicLM</option>
                <option value="Mubert AI">Mubert AI</option>
                <option value="Custom Model">Custom Model</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Primary Genre</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="Cyberpunk / Synthwave">Cyberpunk / Synthwave</option>
                <option value="Lo-Fi Chillhop">Lo-Fi Chillhop</option>
                <option value="Hyperpop / Drum & Bass">Hyperpop / Drum & Bass</option>
                <option value="Ambient Orchestral">Ambient Orchestral</option>
                <option value="Techno & Industrial">Techno & Industrial</option>
                <option value="Futuristic R&B">Futuristic R&B</option>
              </select>
            </div>
          </div>

          {/* Prompt & Description */}
          <div className="space-y-1">
            <label className="text-xs font-mono text-neutral-300">AI Prompt Used</label>
            <input
              type="text"
              placeholder="e.g. [Retro synthwave, 80s analog polysynth, gated reverb, 124 BPM]"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-mono text-neutral-300">Description & Liner Notes</label>
            <textarea
              rows={2}
              placeholder="Behind-the-scenes backstory, conceptual lore, or acoustic breakdown..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* WAVES VIDEO SHORT OPTION (MAX 1 MINUTE) */}
          <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-pink-400" />
                <span className="text-xs font-bold text-white">Post Song Wave (Short Video &le; 1 min)</span>
              </div>
              <input
                type="checkbox"
                checked={includeWaveVideo}
                onChange={(e) => setIncludeWaveVideo(e.target.checked)}
                className="w-4 h-4 accent-pink-500 cursor-pointer"
              />
            </div>

            {includeWaveVideo && (
              <div className="space-y-2 pt-2 border-t border-neutral-800">
                <p className="text-[11px] text-neutral-400">
                  Upload a music video teaser or visualizer from your system. Strictly 1 minute or less.
                </p>

                <label className="border border-dashed border-neutral-700 hover:border-pink-500 rounded-lg p-3 flex flex-col items-center justify-center cursor-pointer bg-neutral-900/60 text-center">
                  <Video className="w-5 h-5 text-pink-400 mb-1" />
                  <span className="text-xs text-neutral-200">
                    {videoFile ? videoFile.name : 'Select video clip from system (.mp4, .webm, max 60s)'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleVideoFileChange}
                    className="hidden"
                  />
                </label>

                {videoDuration > 0 && (
                  <div className="text-[11px] font-mono text-emerald-400">
                    Duration: {videoDuration} seconds (&le; 60s verified)
                  </div>
                )}

                {videoError && (
                  <div className="text-xs text-red-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{videoError}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Explicit Content Toggle (Explicit Music Allowed, Badge MUST be shown) */}
          <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">Explicit Content Notice</span>
                {isExplicit ? (
                  <span className="px-1.5 py-0.5 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded">
                    [E] BADGE SHOWN
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 text-[9px] font-mono bg-neutral-800 text-neutral-400 rounded">
                    CLEAN
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-400">
                Explicit music is allowed, but the [E] badge will be shown everywhere.
              </p>
            </div>

            <input
              type="checkbox"
              checked={isExplicit}
              onChange={(e) => setIsExplicit(e.target.checked)}
              className="w-5 h-5 accent-red-500 cursor-pointer shrink-0 ml-3"
            />
          </div>

          {/* Scheduled Release Option */}
          <div className="p-3.5 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-white">Schedule Future Drop Date</span>
              </div>
              <input
                type="checkbox"
                checked={isScheduled}
                onChange={(e) => setIsScheduled(e.target.checked)}
                className="w-4 h-4 accent-amber-500 cursor-pointer"
              />
            </div>

            {isScheduled && (
              <div className="pt-2 border-t border-neutral-800 flex items-center gap-3">
                <input
                  type="datetime-local"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="px-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-xs text-white font-mono"
                />
                <span className="text-[11px] text-amber-400/90 font-mono">
                  Countdown active until scheduled release
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 text-xs font-bold bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-neutral-950 rounded-lg shadow-md transition-all disabled:opacity-50"
            >
              {isSubmitting ? 'Publishing...' : 'Publish Release'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
