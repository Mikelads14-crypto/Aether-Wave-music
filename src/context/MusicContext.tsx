import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import {
  Track,
  Album,
  AlbumDisc,
  Playlist,
  WaveVideo,
  ReleaseType,
  ArtistProfile,
} from '../types/music';
import { INITIAL_TRACKS, INITIAL_ALBUMS, INITIAL_PLAYLISTS } from '../lib/initialData';
import { audioEngine, AudioModSettings, defaultAudioMod } from '../lib/audioEngine';
import {
  createMediaId,
  deleteMediaBlob,
  getMediaBlobUrl,
  saveImageMedia,
  saveMediaBlob,
} from '../lib/mediaStore';

export interface DraftTrackInput {
  title: string;
  audioFile: File;
  duration: number;
  isExplicit: boolean;
  isBonusTrack?: boolean;
  prompt?: string;
}

export interface DraftDiscInput {
  discNumber: number;
  title?: string;
  coverFile?: File | null;
  tracks: DraftTrackInput[];
}

export interface PublishReleaseInput {
  title: string;
  artistName: string;
  artistAvatarFile?: File | null;
  artistAvatarUrl?: string;
  artistAvatarMediaId?: string;
  aboutArtist?: string;
  releaseType: ReleaseType;
  edition?: string;
  isDeluxe?: boolean;
  parentAlbumId?: string;
  coverFile?: File | null;
  coverUrl?: string;
  galleryFiles?: File[];
  genre: string;
  aiTool: string;
  prompt: string;
  description: string;
  isExplicit: boolean;
  // Single
  audioFile?: File | null;
  duration?: number;
  // EP / Album multi-disc
  discs?: DraftDiscInput[];
  // Optional Wave video
  videoFile?: File | null;
  videoDuration?: number;
  scheduledReleaseDate?: string;
}

export interface AddDiscToAlbumInput {
  upgradeToDeluxe?: boolean;
  edition?: string;
  newCoverFile?: File | null;
  addedGalleryFiles?: File[];
  discs: DraftDiscInput[];
}

export interface SaveArtistProfileInput {
  id: string;
  name: string;
  handle?: string;
  aboutArtist: string;
  genre?: string;
  avatarFile?: File | null;
  avatarUrl?: string;
  avatarMediaId?: string;
  headerFile?: File | null;
  headerUrl?: string;
  headerMediaId?: string;
  keptGalleryItems?: { url: string; mediaId?: string }[];
  addedGalleryFiles?: File[];
}

interface MusicContextType {
  // Auth
  user: User | null;
  authReady: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Catalog
  tracks: Track[];
  albums: Album[];
  playlists: Playlist[];
  waves: WaveVideo[];
  artistProfiles: Record<string, ArtistProfile>;
  userVotes: Set<string>;
  followedArtistIds: Set<string>;
  followerCounts: Record<string, number>;
  activeTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackError: string | null;
  clearPlaybackError: () => void;
  isExplicitFilterClean: boolean;
  setIsExplicitFilterClean: (val: boolean) => void;

  // Player controls
  playTrack: (track: Track) => void;
  playTrackList: (list: Track[], startIndex?: number) => void;
  togglePlay: () => void;
  seek: (time: number) => void;
  setVolume: (val: number) => void;
  playNext: () => void;
  playPrevious: () => void;
  queue: Track[];

  // Voting & Followers
  toggleVote: (trackId: string) => Promise<void>;
  isFollowingArtist: (artistId: string) => boolean;
  getFollowerCount: (artistId: string) => number;
  toggleFollowArtist: (artistId: string) => Promise<void>;

  // Publishing, Discs & Management
  canManageContent: (creatorId: string) => boolean;
  publishTrackOrAlbum: (data: PublishReleaseInput) => Promise<{ primaryTrackId: string; albumId?: string }>;
  addDiscToAlbum: (albumId: string, data: AddDiscToAlbumInput) => Promise<void>;
  updateTrackCover: (trackId: string, file: File) => Promise<void>;
  updateAlbumCover: (albumId: string, file: File) => Promise<void>;
  deleteTrack: (trackId: string) => Promise<void>;
  deleteAlbum: (albumId: string) => Promise<void>;
  saveArtistProfile: (data: SaveArtistProfileInput) => Promise<ArtistProfile>;

  // Waves Video Shorts (<= 1 min)
  addWaveVideo: (
    wave: Omit<WaveVideo, 'id' | 'likes' | 'views' | 'createdAt'>,
    videoFile?: File | null
  ) => Promise<void>;
  incrementWaveView: (waveId: string) => void;

  // Playlists
  createPlaylist: (title: string, description: string, coverFile?: File | null) => Promise<string>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  playPlaylist: (playlist: Playlist) => void;

  // AudioMod FX
  audioMod: AudioModSettings;
  updateAudioMod: (settings: Partial<AudioModSettings>) => void;
  resetAudioMod: () => void;
}

const MusicContext = createContext<MusicContextType | null>(null);

const STORAGE_KEY_TRACKS = 'aetherwave_tracks_v3';
const STORAGE_KEY_ALBUMS = 'aetherwave_albums_v3';
const STORAGE_KEY_PLAYLISTS = 'aetherwave_playlists_v3';
const STORAGE_KEY_WAVES = 'aetherwave_waves_v3';
const STORAGE_KEY_VOTES = 'aetherwave_votes_v3';
const STORAGE_KEY_ARTISTS = 'aetherwave_artists_v3';
const STORAGE_KEY_FOLLOWS = 'aetherwave_follows_v3';
const STORAGE_KEY_FOLLOWER_COUNTS = 'aetherwave_follower_counts_v3';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isBlobUrl(val: unknown): val is string {
  return typeof val === 'string' && val.startsWith('blob:');
}

function isDataUrl(val: unknown): val is string {
  return typeof val === 'string' && val.startsWith('data:');
}

function sanitizeValue<T>(value: T, stripDataUrls: boolean): T {
  if (value === null || value === undefined) return value;
  if (isBlobUrl(value) || (stripDataUrls && isDataUrl(value))) return '' as unknown as T;
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeValue(item, stripDataUrls))
      .filter((item) => item !== undefined && item !== '') as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (isBlobUrl(v) || (stripDataUrls && isDataUrl(v))) {
        out[k] = '';
      } else {
        out[k] = sanitizeValue(v, stripDataUrls);
      }
    }
    return out as T;
  }
  return value;
}

/** Keeps compact `data:image/...` URLs for instant rendering; strips dead `blob:` URLs. */
function sanitizeForLocalStorage<T>(value: T): T {
  return sanitizeValue(value, false);
}

/** Strips both `blob:` and `data:` URLs to respect Firestore 1MB docs and URL length rules. */
function sanitizeForFirestore<T>(value: T): T {
  return sanitizeValue(value, true);
}

function safeSetLocalStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(sanitizeForLocalStorage(value)));
  } catch {
    // QuotaExceededError fallback: strip inline data URLs while keeping *MediaId for IndexedDB
    try {
      localStorage.setItem(key, JSON.stringify(sanitizeForFirestore(value)));
    } catch {
      // ignore if storage is completely unavailable
    }
  }
}

function makeHandle(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `@${slug || 'creator'}`;
}

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [tracks, setTracks] = useState<Track[]>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_TRACKS), INITIAL_TRACKS))
  );
  const [albums, setAlbums] = useState<Album[]>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_ALBUMS), INITIAL_ALBUMS))
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_PLAYLISTS), INITIAL_PLAYLISTS))
  );
  const [waves, setWaves] = useState<WaveVideo[]>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_WAVES), []))
  );
  const [artistProfiles, setArtistProfiles] = useState<Record<string, ArtistProfile>>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_ARTISTS), {}))
  );
  const [userVotes, setUserVotes] = useState<Set<string>>(() => {
    const arr = safeParse<string[]>(localStorage.getItem(STORAGE_KEY_VOTES), []);
    return new Set(arr);
  });
  const [followedArtistIds, setFollowedArtistIds] = useState<Set<string>>(() => {
    const arr = safeParse<string[]>(localStorage.getItem(STORAGE_KEY_FOLLOWS), []);
    return new Set(arr);
  });
  const [followerCounts, setFollowerCounts] = useState<Record<string, number>>(() =>
    safeParse<Record<string, number>>(localStorage.getItem(STORAGE_KEY_FOLLOWER_COUNTS), {})
  );

  const [activeTrackId, setActiveTrackId] = useState<string | null>(() => {
    const initial = safeParse<Track[]>(localStorage.getItem(STORAGE_KEY_TRACKS), INITIAL_TRACKS);
    return initial.length > 0 ? initial[0].id : null;
  });

  const activeTrack = tracks.find((t) => t.id === activeTrackId) || null;

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [queue, setQueue] = useState<Track[]>([]);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isExplicitFilterClean, setIsExplicitFilterClean] = useState(false);
  const [audioMod, setAudioMod] = useState<AudioModSettings>(defaultAudioMod);

  const hasCountedCurrentPlay = useRef(false);
  const didHydrateRef = useRef(false);
  const playbackErrorTimer = useRef<number | null>(null);

  const showPlaybackError = useCallback((msg: string) => {
    setPlaybackError(msg);
    if (playbackErrorTimer.current) window.clearTimeout(playbackErrorTimer.current);
    playbackErrorTimer.current = window.setTimeout(() => setPlaybackError(null), 5000);
  }, []);

  const clearPlaybackError = useCallback(() => {
    setPlaybackError(null);
  }, []);

  // Rehydrate persisted IndexedDB media once on mount (preserving valid inline data URLs)
  useEffect(() => {
    if (didHydrateRef.current) return;
    didHydrateRef.current = true;
    let cancelled = false;

    const resolveSingle = async (current?: string, mediaId?: string): Promise<string> => {
      if (current && !isBlobUrl(current)) return current;
      if (mediaId) return (await getMediaBlobUrl(mediaId)) || '';
      return '';
    };

    const resolveGallery = async (existing?: string[], mediaIds?: string[]): Promise<string[]> => {
      const cleanExisting = (existing || []).map((u) => (isBlobUrl(u) ? '' : u));
      const ids = mediaIds || [];
      const count = Math.max(cleanExisting.length, ids.length);
      if (count === 0) return [];
      const resolved = await Promise.all(
        Array.from({ length: count }, (_, idx) => resolveSingle(cleanExisting[idx], ids[idx]))
      );
      return resolved.filter(Boolean);
    };

    const hydrate = async () => {
      const storedTracks = safeParse<Track[]>(localStorage.getItem(STORAGE_KEY_TRACKS), INITIAL_TRACKS);
      const storedAlbums = safeParse<Album[]>(localStorage.getItem(STORAGE_KEY_ALBUMS), INITIAL_ALBUMS);
      const storedPlaylists = safeParse<Playlist[]>(localStorage.getItem(STORAGE_KEY_PLAYLISTS), INITIAL_PLAYLISTS);
      const storedWaves = safeParse<WaveVideo[]>(localStorage.getItem(STORAGE_KEY_WAVES), []);
      const storedArtists = safeParse<Record<string, ArtistProfile>>(localStorage.getItem(STORAGE_KEY_ARTISTS), {});

      const hydratedTracks = await Promise.all(
        storedTracks.map(async (t) => {
          const [audioUrl, coverUrl, artistAvatarUrl, videoUrl, galleryImages] = await Promise.all([
            resolveSingle(t.audioUrl, t.audioMediaId),
            resolveSingle(t.coverUrl, t.coverMediaId),
            resolveSingle(t.artistAvatarUrl, t.artistAvatarMediaId),
            resolveSingle(t.videoUrl, t.videoMediaId),
            resolveGallery(t.galleryImages, t.galleryMediaIds),
          ]);
          return {
            id: t.id,
            audioUrl,
            coverUrl,
            artistAvatarUrl,
            videoUrl,
            galleryImages,
          };
        })
      );

      const hydratedAlbums = await Promise.all(
        storedAlbums.map(async (a) => {
          const [coverUrl, artistAvatarUrl, galleryImages, discs] = await Promise.all([
            resolveSingle(a.coverUrl, a.coverMediaId),
            resolveSingle(a.artistAvatarUrl, a.artistAvatarMediaId),
            resolveGallery(a.galleryImages, a.galleryMediaIds),
            a.discs
              ? Promise.all(
                  a.discs.map(async (d) => ({
                    discNumber: d.discNumber,
                    coverUrl: await resolveSingle(d.coverUrl, d.coverMediaId),
                  }))
                )
              : Promise.resolve(undefined),
          ]);
          return { id: a.id, coverUrl, artistAvatarUrl, galleryImages, discs };
        })
      );

      const hydratedPlaylists = await Promise.all(
        storedPlaylists.map(async (p) => ({
          id: p.id,
          coverUrl: await resolveSingle(p.coverUrl, p.coverMediaId),
        }))
      );

      const hydratedWaves = await Promise.all(
        storedWaves.map(async (w) => {
          const [videoUrl, coverUrl] = await Promise.all([
            resolveSingle(w.videoUrl, w.videoMediaId),
            resolveSingle(w.coverUrl, w.coverMediaId),
          ]);
          return { id: w.id, videoUrl, coverUrl };
        })
      );

      const hydratedArtists = await Promise.all(
        Object.entries(storedArtists).map(async ([id, prof]) => {
          const [avatarUrl, headerUrl, galleryImages] = await Promise.all([
            resolveSingle(prof.avatarUrl, prof.avatarMediaId),
            resolveSingle(prof.headerUrl, prof.headerMediaId),
            resolveGallery(prof.galleryImages, prof.galleryMediaIds),
          ]);
          return [id, { avatarUrl, headerUrl, galleryImages }] as const;
        })
      );

      if (cancelled) return;

      const trackMap = new Map(hydratedTracks.map((h) => [h.id, h]));
      if (trackMap.size > 0) {
        setTracks((prev) =>
          prev.map((t) => {
            const h = trackMap.get(t.id);
            if (!h) return t;
            return {
              ...t,
              audioUrl: t.audioUrl || h.audioUrl,
              coverUrl: t.coverUrl || h.coverUrl,
              artistAvatarUrl: t.artistAvatarUrl || h.artistAvatarUrl,
              videoUrl: t.videoUrl || h.videoUrl,
              galleryImages:
                t.galleryImages && t.galleryImages.length > 0 ? t.galleryImages : h.galleryImages,
            };
          })
        );
      }

      const albumMap = new Map(hydratedAlbums.map((h) => [h.id, h]));
      if (albumMap.size > 0) {
        setAlbums((prev) =>
          prev.map((a) => {
            const h = albumMap.get(a.id);
            if (!h) return a;
            const discCoverMap = new Map((h.discs || []).map((d) => [d.discNumber, d.coverUrl]));
            return {
              ...a,
              coverUrl: a.coverUrl || h.coverUrl,
              artistAvatarUrl: a.artistAvatarUrl || h.artistAvatarUrl,
              galleryImages:
                a.galleryImages && a.galleryImages.length > 0 ? a.galleryImages : h.galleryImages,
              discs: a.discs
                ? a.discs.map((d) => ({
                    ...d,
                    coverUrl: d.coverUrl || discCoverMap.get(d.discNumber) || '',
                  }))
                : a.discs,
            };
          })
        );
      }

      const playlistMap = new Map(hydratedPlaylists.map((h) => [h.id, h]));
      if (playlistMap.size > 0) {
        setPlaylists((prev) =>
          prev.map((p) => {
            const h = playlistMap.get(p.id);
            return h ? { ...p, coverUrl: p.coverUrl || h.coverUrl } : p;
          })
        );
      }

      const waveMap = new Map(hydratedWaves.map((h) => [h.id, h]));
      if (waveMap.size > 0) {
        setWaves((prev) =>
          prev.map((w) => {
            const h = waveMap.get(w.id);
            return h
              ? { ...w, videoUrl: w.videoUrl || h.videoUrl, coverUrl: w.coverUrl || h.coverUrl }
              : w;
          })
        );
      }

      const artistMap = new Map(hydratedArtists);
      if (artistMap.size > 0) {
        setArtistProfiles((prev) => {
          const next = { ...prev };
          for (const [id, prof] of Object.entries(prev)) {
            const h = artistMap.get(id);
            if (!h) continue;
            next[id] = {
              ...prof,
              avatarUrl: prof.avatarUrl || h.avatarUrl,
              headerUrl: prof.headerUrl || h.headerUrl,
              galleryImages:
                prof.galleryImages && prof.galleryImages.length > 0
                  ? prof.galleryImages
                  : h.galleryImages,
            };
          }
          return next;
        });
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auth Listener & remote follows sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser && currentUser.uid !== 'user-google-verified') {
        const q = query(collection(db, 'follows'), where('followerId', '==', currentUser.uid));
        void getDocs(q)
          .then((snap) => {
            if (snap.empty) return;
            setFollowedArtistIds((prev) => {
              const next = new Set(prev);
              snap.forEach((docSnap) => {
                const data = docSnap.data();
                if (typeof data.artistId === 'string' && data.artistId) {
                  next.add(data.artistId);
                }
              });
              return next;
            });
          })
          .catch(() => {
            // Local fallback when offline
          });
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync sanitized metadata (keeps inline image data URLs with automatic quota fallback; never dead blob: URLs)
  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_TRACKS, tracks);
  }, [tracks]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_ALBUMS, albums);
  }, [albums]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_PLAYLISTS, playlists);
  }, [playlists]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_WAVES, waves);
  }, [waves]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEY_ARTISTS, artistProfiles);
  }, [artistProfiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_VOTES, JSON.stringify(Array.from(userVotes)));
    } catch {
      // ignore
    }
  }, [userVotes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FOLLOWS, JSON.stringify(Array.from(followedArtistIds)));
    } catch {
      // ignore
    }
  }, [followedArtistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FOLLOWER_COUNTS, JSON.stringify(followerCounts));
    } catch {
      // ignore
    }
  }, [followerCounts]);

  const recordVerifiedPlay = useCallback(async (trackId: string, albumId?: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, playCount: t.playCount + 1 } : t))
    );

    if (albumId) {
      setAlbums((prev) =>
        prev.map((a) => (a.id === albumId ? { ...a, totalPlays: a.totalPlays + 1 } : a))
      );
    }

    try {
      await updateDoc(doc(db, 'tracks', trackId), { playCount: increment(1) });
      if (albumId) {
        await updateDoc(doc(db, 'albums', albumId), { totalPlays: increment(1) });
      }
    } catch {
      // Local fallback
    }
  }, []);

  const playTrack = useCallback(
    async (track: Track) => {
      let sourceUrl = track.audioUrl || '';
      if (!sourceUrl && track.audioMediaId) {
        sourceUrl = await getMediaBlobUrl(track.audioMediaId);
        if (sourceUrl) {
          setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, audioUrl: sourceUrl } : t)));
        }
      }

      hasCountedCurrentPlay.current = false;
      setActiveTrackId(track.id);
      setCurrentTime(0);
      setDuration(track.duration || 0);

      if (!sourceUrl) {
        setIsPlaying(false);
        showPlaybackError('Audio file is unavailable for this track. Please re-drop the audio file to stream.');
        return;
      }

      const started = await audioEngine.playTrack(sourceUrl, track.duration);
      setIsPlaying(started);
      if (!started) {
        showPlaybackError('Could not play this audio file. Try clicking Play again or check the file format.');
      }
    },
    [showPlaybackError]
  );

  const playTrackList = useCallback(
    (list: Track[], startIndex = 0) => {
      if (list.length === 0) return;
      const safeIndex = Math.max(0, Math.min(startIndex, list.length - 1));
      setQueue(list);
      void playTrack(list[safeIndex]);
    },
    [playTrack]
  );

  const playNext = useCallback(() => {
    const activeList = queue.length > 0 ? queue : tracks;
    if (!activeTrackId || activeList.length === 0) return;
    const currentIndex = activeList.findIndex((t) => t.id === activeTrackId);
    const nextTrack = activeList[(currentIndex + 1) % activeList.length];
    if (nextTrack) {
      const fresh = tracks.find((t) => t.id === nextTrack.id) || nextTrack;
      void playTrack(fresh);
    }
  }, [activeTrackId, queue, tracks, playTrack]);

  const playPrevious = useCallback(() => {
    const activeList = queue.length > 0 ? queue : tracks;
    if (!activeTrackId || activeList.length === 0) return;
    const currentIndex = activeList.findIndex((t) => t.id === activeTrackId);
    const prevIndex = currentIndex <= 0 ? activeList.length - 1 : currentIndex - 1;
    const prevTrack = activeList[prevIndex];
    if (prevTrack) {
      const fresh = tracks.find((t) => t.id === prevTrack.id) || prevTrack;
      void playTrack(fresh);
    }
  }, [activeTrackId, queue, tracks, playTrack]);

  // Audio Engine Callbacks
  useEffect(() => {
    audioEngine.setOnTimeUpdate((time, dur) => {
      setCurrentTime(time);
      if (dur > 0) setDuration(dur);

      if (!hasCountedCurrentPlay.current && time >= 3 && activeTrack) {
        hasCountedCurrentPlay.current = true;
        void recordVerifiedPlay(activeTrack.id, activeTrack.albumId);
      }
    });

    audioEngine.setOnEnded(() => {
      setIsPlaying(false);
      if ((queue.length > 1 || tracks.length > 1) && activeTrackId) {
        playNext();
      }
    });
  }, [activeTrack, activeTrackId, queue.length, tracks.length, playNext, recordVerifiedPlay]);

  const togglePlay = () => {
    if (!activeTrack) {
      if (tracks.length > 0) void playTrack(tracks[0]);
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else if (audioEngine.hasLoadedSrc(activeTrack.audioUrl)) {
      void audioEngine.resume().then((ok) => {
        setIsPlaying(ok);
        if (!ok) showPlaybackError('Could not resume playback.');
      });
    } else {
      void playTrack(activeTrack);
    }
  };

  const seek = (time: number) => {
    audioEngine.seek(time);
    setCurrentTime(time);
  };

  const setVolume = (val: number) => {
    setVolumeState(val);
    audioEngine.setVolume(val);
  };

  const toggleVote = async (trackId: string) => {
    const isVoted = userVotes.has(trackId);
    const delta = isVoted ? -1 : 1;
    const targetTrack = tracks.find((t) => t.id === trackId);

    setUserVotes((prev) => {
      const next = new Set(prev);
      if (isVoted) next.delete(trackId);
      else next.add(trackId);
      return next;
    });

    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, voteCount: Math.max(0, t.voteCount + delta) } : t))
    );

    if (targetTrack?.albumId) {
      setAlbums((prev) =>
        prev.map((a) =>
          a.id === targetTrack.albumId ? { ...a, totalVotes: Math.max(0, a.totalVotes + delta) } : a
        )
      );
    }

    setWaves((prev) =>
      prev.map((w) => (w.trackId === trackId ? { ...w, likes: Math.max(0, w.likes + delta) } : w))
    );

    try {
      await updateDoc(doc(db, 'tracks', trackId), { voteCount: increment(delta) });
      if (targetTrack?.albumId) {
        await updateDoc(doc(db, 'albums', targetTrack.albumId), { totalVotes: increment(delta) });
      }
    } catch {
      // Local fallback
    }
  };

  const persistArtistSnapshot = async (profile: ArtistProfile) => {
    setArtistProfiles((prev) => ({ ...prev, [profile.id]: profile }));
    try {
      const withoutFollowerCount: Partial<ArtistProfile> = { ...profile };
      delete withoutFollowerCount.followerCount;
      await setDoc(doc(db, 'artists', profile.id), sanitizeForFirestore(withoutFollowerCount), {
        merge: true,
      });
    } catch {
      // Local fallback
    }
  };

  const saveArtistProfile = async (data: SaveArtistProfileInput): Promise<ArtistProfile> => {
    let avatarMediaId = data.avatarMediaId || '';
    let avatarUrl = isBlobUrl(data.avatarUrl) ? '' : data.avatarUrl || '';
    if (data.avatarFile) {
      avatarMediaId = createMediaId('avatar');
      avatarUrl = await saveImageMedia(avatarMediaId, data.avatarFile, 512);
    }

    let headerMediaId = data.headerMediaId || '';
    let headerUrl = isBlobUrl(data.headerUrl) ? '' : data.headerUrl || '';
    if (data.headerFile) {
      headerMediaId = createMediaId('header');
      headerUrl = await saveImageMedia(headerMediaId, data.headerFile, 1280);
    }

    const kept = data.keptGalleryItems || [];
    const galleryImages: string[] = [];
    const galleryMediaIds: string[] = [];
    for (const item of kept) {
      if (!item.url || isBlobUrl(item.url)) continue;
      galleryImages.push(item.url);
      if (item.mediaId) galleryMediaIds.push(item.mediaId);
    }

    if (data.addedGalleryFiles && data.addedGalleryFiles.length > 0) {
      for (const file of data.addedGalleryFiles) {
        const mId = createMediaId('artist-img');
        const url = await saveImageMedia(mId, file, 1200);
        galleryMediaIds.push(mId);
        galleryImages.push(url);
      }
    }

    const existing = artistProfiles[data.id];
    const profile: ArtistProfile = {
      id: data.id,
      name: data.name.trim(),
      handle: data.handle?.trim() || makeHandle(data.name),
      avatarUrl,
      avatarMediaId: avatarMediaId || undefined,
      headerUrl,
      headerMediaId: headerMediaId || undefined,
      aboutArtist: data.aboutArtist.trim(),
      genre: data.genre?.trim() || undefined,
      galleryImages,
      galleryMediaIds,
      followerCount: existing?.followerCount,
      updatedAt: new Date().toISOString(),
    };

    await persistArtistSnapshot(profile);

    // Propagate updated artist info onto this creator's existing releases
    setTracks((prev) =>
      prev.map((t) =>
        t.creatorId === profile.id
          ? {
              ...t,
              artistName: profile.name,
              artistAvatarUrl: profile.avatarUrl,
              artistAvatarMediaId: profile.avatarMediaId,
              aboutArtist: profile.aboutArtist || t.aboutArtist,
            }
          : t
      )
    );
    setAlbums((prev) =>
      prev.map((a) =>
        a.creatorId === profile.id
          ? {
              ...a,
              artistName: profile.name,
              artistAvatarUrl: profile.avatarUrl,
              artistAvatarMediaId: profile.avatarMediaId,
              aboutArtist: profile.aboutArtist || a.aboutArtist,
            }
          : a
      )
    );

    return profile;
  };

  const publishTrackOrAlbum = async (
    data: PublishReleaseInput
  ): Promise<{ primaryTrackId: string; albumId?: string }> => {
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const isScheduled =
      !!data.scheduledReleaseDate && new Date(data.scheduledReleaseDate).getTime() > now;
    const releaseStatus = isScheduled ? 'scheduled' : 'published';
    const creatorId = user ? user.uid : 'creator-current';

    // Save main cover art (resized persistent data URL)
    let coverMediaId = '';
    let coverUrl = isBlobUrl(data.coverUrl) ? '' : data.coverUrl || '';
    if (data.coverFile) {
      coverMediaId = createMediaId('cover');
      coverUrl = await saveImageMedia(coverMediaId, data.coverFile, 900);
    }

    // Save artist avatar (resized persistent data URL)
    let artistAvatarMediaId = data.artistAvatarMediaId || '';
    let artistAvatarUrl = isBlobUrl(data.artistAvatarUrl) ? '' : data.artistAvatarUrl || '';
    if (data.artistAvatarFile) {
      artistAvatarMediaId = createMediaId('avatar');
      artistAvatarUrl = await saveImageMedia(artistAvatarMediaId, data.artistAvatarFile, 512);
    }

    // Save release gallery images
    const galleryImages: string[] = [];
    const galleryMediaIds: string[] = [];
    if (data.galleryFiles && data.galleryFiles.length > 0) {
      for (const file of data.galleryFiles) {
        const mId = createMediaId('gallery');
        const url = await saveImageMedia(mId, file, 1200);
        galleryMediaIds.push(mId);
        galleryImages.push(url);
      }
    }

    // Save optional wave video
    let videoMediaId = '';
    let videoUrl = '';
    if (data.videoFile) {
      videoMediaId = createMediaId('wave');
      videoUrl = await saveMediaBlob(videoMediaId, data.videoFile);
    }

    // Upsert creator's saved artist profile so avatar & bio persist for future releases
    const existingProfile = artistProfiles[creatorId];
    const updatedProfile: ArtistProfile = {
      id: creatorId,
      name: data.artistName.trim(),
      handle: existingProfile?.handle || makeHandle(data.artistName),
      avatarUrl: artistAvatarUrl || existingProfile?.avatarUrl || '',
      avatarMediaId: artistAvatarMediaId || existingProfile?.avatarMediaId,
      headerUrl: existingProfile?.headerUrl || '',
      headerMediaId: existingProfile?.headerMediaId,
      aboutArtist: data.aboutArtist?.trim() || existingProfile?.aboutArtist || '',
      genre: data.genre || existingProfile?.genre,
      galleryImages: existingProfile?.galleryImages || [],
      galleryMediaIds: existingProfile?.galleryMediaIds || [],
      followerCount: existingProfile?.followerCount,
      updatedAt: createdAt,
    };
    await persistArtistSnapshot(updatedProfile);

    const editionLabel = data.edition?.trim() || 'Standard';
    const isDeluxe = Boolean(data.isDeluxe || /deluxe|expanded|remaster/i.test(editionLabel));

    if (data.releaseType === 'single') {
      const trackId = `track-${now}`;
      let audioMediaId = '';
      let audioUrl = '';
      if (data.audioFile) {
        audioMediaId = createMediaId('audio');
        audioUrl = await saveMediaBlob(audioMediaId, data.audioFile);
      }

      const newTrack: Track = {
        id: trackId,
        title: data.title.trim(),
        artistName: data.artistName.trim(),
        artistAvatarUrl: artistAvatarUrl || updatedProfile.avatarUrl,
        artistAvatarMediaId: artistAvatarMediaId || updatedProfile.avatarMediaId,
        aboutArtist: data.aboutArtist?.trim() || updatedProfile.aboutArtist,
        creatorId,
        releaseType: 'single',
        edition: editionLabel,
        isDeluxe,
        discNumber: 1,
        trackNumber: 1,
        coverUrl,
        coverMediaId: coverMediaId || undefined,
        galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
        galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : undefined,
        audioUrl,
        audioMediaId: audioMediaId || undefined,
        videoUrl: videoUrl || undefined,
        videoMediaId: videoMediaId || undefined,
        videoDuration: data.videoDuration || undefined,
        genre: data.genre,
        aiTool: data.aiTool.trim(),
        prompt: data.prompt.trim() || `[${data.genre}, ${data.aiTool}]`,
        description: data.description.trim() || '',
        isExplicit: data.isExplicit,
        playCount: 0,
        voteCount: 0,
        duration: data.duration || 0,
        scheduledReleaseDate: data.scheduledReleaseDate || '',
        status: releaseStatus,
        createdAt,
      };

      setTracks((prev) => [newTrack, ...prev]);
      if (!activeTrackId) {
        setActiveTrackId(newTrack.id);
        setQueue([newTrack]);
      } else {
        setQueue((prev) => [newTrack, ...prev]);
      }

      if (videoUrl && (data.videoDuration || 0) <= 60) {
        const newWave: WaveVideo = {
          id: `wave-${now}`,
          trackId: newTrack.id,
          trackTitle: newTrack.title,
          artistName: newTrack.artistName,
          artistAvatarUrl: newTrack.artistAvatarUrl,
          creatorId,
          videoUrl,
          videoMediaId,
          coverUrl,
          coverMediaId: coverMediaId || undefined,
          duration: data.videoDuration || 1,
          caption: `${newTrack.title} wave`,
          likes: 0,
          views: 0,
          isExplicit: newTrack.isExplicit,
          createdAt,
        };
        setWaves((prev) => [newWave, ...prev]);
      }

      try {
        await setDoc(doc(db, 'tracks', newTrack.id), sanitizeForFirestore(newTrack));
      } catch {
        // Cached locally
      }

      return { primaryTrackId: trackId };
    }

    // EP or Album with real multi-disc tracks
    const albumId = `album-${now}`;
    const inputDiscs = data.discs || [];
    const builtDiscs: AlbumDisc[] = [];
    const newChildTracks: Track[] = [];
    let trackSeq = 0;

    for (let dIdx = 0; dIdx < inputDiscs.length; dIdx++) {
      const discInput = inputDiscs[dIdx];
      const discNumber = discInput.discNumber || dIdx + 1;
      const discTitle = discInput.title?.trim() || '';

      let discCoverMediaId = '';
      let discCoverUrl = '';
      if (discInput.coverFile) {
        discCoverMediaId = createMediaId(`disc${discNumber}-cover`);
        discCoverUrl = await saveImageMedia(discCoverMediaId, discInput.coverFile, 900);
      }

      const discTrackIds: string[] = [];

      for (let tIdx = 0; tIdx < discInput.tracks.length; tIdx++) {
        trackSeq += 1;
        const dt = discInput.tracks[tIdx];
        const tId = `track-${now}-${trackSeq}`;
        const audioMediaId = createMediaId('audio');
        const audioUrl = await saveMediaBlob(audioMediaId, dt.audioFile);

        const trackCoverUrl = discCoverUrl || coverUrl;
        const trackCoverMediaId = discCoverMediaId || coverMediaId || undefined;

        const childTrack: Track = {
          id: tId,
          title: dt.title.trim() || `Track ${tIdx + 1}`,
          artistName: data.artistName.trim(),
          artistAvatarUrl: artistAvatarUrl || updatedProfile.avatarUrl,
          artistAvatarMediaId: artistAvatarMediaId || updatedProfile.avatarMediaId,
          aboutArtist: data.aboutArtist?.trim() || updatedProfile.aboutArtist,
          creatorId,
          releaseType: data.releaseType,
          albumId,
          albumTitle: data.title.trim(),
          discNumber,
          discTitle: discTitle || undefined,
          trackNumber: tIdx + 1,
          edition: editionLabel,
          isDeluxe,
          isBonusTrack: Boolean(dt.isBonusTrack),
          coverUrl: trackCoverUrl,
          coverMediaId: trackCoverMediaId,
          galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
          galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : undefined,
          audioUrl,
          audioMediaId,
          videoUrl: trackSeq === 1 && videoUrl ? videoUrl : undefined,
          videoMediaId: trackSeq === 1 && videoMediaId ? videoMediaId : undefined,
          videoDuration: trackSeq === 1 && data.videoDuration ? data.videoDuration : undefined,
          genre: data.genre,
          aiTool: data.aiTool.trim(),
          prompt: dt.prompt?.trim() || data.prompt.trim() || `[${data.genre}, ${data.aiTool}]`,
          description: data.description.trim() || '',
          isExplicit: Boolean(dt.isExplicit || data.isExplicit),
          playCount: 0,
          voteCount: 0,
          duration: dt.duration || 0,
          scheduledReleaseDate: data.scheduledReleaseDate || '',
          status: releaseStatus,
          createdAt,
        };

        discTrackIds.push(tId);
        newChildTracks.push(childTrack);
      }

      if (discTrackIds.length > 0) {
        builtDiscs.push({
          discNumber,
          title: discTitle || undefined,
          coverUrl: discCoverUrl || undefined,
          coverMediaId: discCoverMediaId || undefined,
          trackIds: discTrackIds,
        });
      }
    }

    const allTrackIds = newChildTracks.map((t) => t.id);
    const anyExplicit = data.isExplicit || newChildTracks.some((t) => t.isExplicit);

    const newAlbum: Album = {
      id: albumId,
      title: data.title.trim(),
      artistName: data.artistName.trim(),
      artistAvatarUrl: artistAvatarUrl || updatedProfile.avatarUrl,
      artistAvatarMediaId: artistAvatarMediaId || updatedProfile.avatarMediaId,
      aboutArtist: data.aboutArtist?.trim() || updatedProfile.aboutArtist,
      creatorId,
      releaseType: data.releaseType,
      edition: editionLabel,
      isDeluxe,
      parentAlbumId: data.parentAlbumId || undefined,
      coverUrl,
      coverMediaId: coverMediaId || undefined,
      galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
      galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : undefined,
      discs: builtDiscs,
      genre: data.genre,
      aiTool: data.aiTool.trim(),
      description: data.description.trim() || '',
      isExplicit: anyExplicit,
      tracksCount: allTrackIds.length,
      totalPlays: 0,
      totalVotes: 0,
      trackIds: allTrackIds,
      scheduledReleaseDate: data.scheduledReleaseDate || '',
      status: releaseStatus,
      createdAt,
    };

    setAlbums((prev) => [newAlbum, ...prev]);
    setTracks((prev) => [...newChildTracks, ...prev]);

    if (!activeTrackId && newChildTracks.length > 0) {
      setActiveTrackId(newChildTracks[0].id);
      setQueue(newChildTracks);
    }

    if (videoUrl && (data.videoDuration || 0) <= 60 && newChildTracks.length > 0) {
      const lead = newChildTracks[0];
      const newWave: WaveVideo = {
        id: `wave-${now}`,
        trackId: lead.id,
        trackTitle: lead.title,
        artistName: lead.artistName,
        artistAvatarUrl: lead.artistAvatarUrl,
        creatorId,
        videoUrl,
        videoMediaId,
        coverUrl: lead.coverUrl || coverUrl,
        coverMediaId: lead.coverMediaId || (coverMediaId || undefined),
        duration: data.videoDuration || 1,
        caption: `${newAlbum.title} wave`,
        likes: 0,
        views: 0,
        isExplicit: lead.isExplicit,
        createdAt,
      };
      setWaves((prev) => [newWave, ...prev]);
    }

    try {
      await setDoc(doc(db, 'albums', albumId), sanitizeForFirestore(newAlbum));
      for (const ct of newChildTracks) {
        await setDoc(doc(db, 'tracks', ct.id), sanitizeForFirestore(ct));
      }
    } catch {
      // Fallback local
    }

    return { primaryTrackId: newChildTracks[0]?.id || '', albumId };
  };

  const addDiscToAlbum = async (albumId: string, data: AddDiscToAlbumInput): Promise<void> => {
    const existing = albums.find((a) => a.id === albumId);
    if (!existing) return;

    const now = Date.now();
    const createdAt = new Date(now).toISOString();

    let coverUrl = existing.coverUrl;
    let coverMediaId = existing.coverMediaId;
    if (data.newCoverFile) {
      coverMediaId = createMediaId('cover');
      coverUrl = await saveImageMedia(coverMediaId, data.newCoverFile, 900);
    }

    const galleryImages = [...(existing.galleryImages || [])];
    const galleryMediaIds = [...(existing.galleryMediaIds || [])];
    if (data.addedGalleryFiles && data.addedGalleryFiles.length > 0) {
      for (const file of data.addedGalleryFiles) {
        const mId = createMediaId('gallery');
        const url = await saveImageMedia(mId, file, 1200);
        galleryMediaIds.push(mId);
        galleryImages.push(url);
      }
    }

    const existingDiscs: AlbumDisc[] =
      existing.discs && existing.discs.length > 0
        ? [...existing.discs]
        : [
            {
              discNumber: 1,
              title: 'Disc 1',
              trackIds: [...existing.trackIds],
            },
          ];

    const nextEdition = data.edition?.trim()
      ? data.edition.trim()
      : data.upgradeToDeluxe
      ? 'Deluxe'
      : existing.edition || 'Standard';
    const nextIsDeluxe = Boolean(
      existing.isDeluxe || data.upgradeToDeluxe || /deluxe|expanded|remaster/i.test(nextEdition)
    );

    const newChildTracks: Track[] = [];
    const addedDiscs: AlbumDisc[] = [];
    let seq = 0;

    for (let i = 0; i < data.discs.length; i++) {
      const discInput = data.discs[i];
      const discNumber = discInput.discNumber || existingDiscs.length + i + 1;
      const discTitle = discInput.title?.trim() || '';

      let discCoverMediaId = '';
      let discCoverUrl = '';
      if (discInput.coverFile) {
        discCoverMediaId = createMediaId(`disc${discNumber}-cover`);
        discCoverUrl = await saveImageMedia(discCoverMediaId, discInput.coverFile, 900);
      }

      const discTrackIds: string[] = [];
      for (let tIdx = 0; tIdx < discInput.tracks.length; tIdx++) {
        seq += 1;
        const dt = discInput.tracks[tIdx];
        const tId = `track-${now}-d${discNumber}-${seq}`;
        const audioMediaId = createMediaId('audio');
        const audioUrl = await saveMediaBlob(audioMediaId, dt.audioFile);

        const childTrack: Track = {
          id: tId,
          title: dt.title.trim() || `Track ${tIdx + 1}`,
          artistName: existing.artistName,
          artistAvatarUrl: existing.artistAvatarUrl,
          artistAvatarMediaId: existing.artistAvatarMediaId,
          aboutArtist: existing.aboutArtist,
          creatorId: existing.creatorId,
          releaseType: existing.releaseType,
          albumId: existing.id,
          albumTitle: existing.title,
          discNumber,
          discTitle: discTitle || undefined,
          trackNumber: tIdx + 1,
          edition: nextEdition,
          isDeluxe: nextIsDeluxe,
          isBonusTrack: Boolean(dt.isBonusTrack ?? nextIsDeluxe),
          coverUrl: discCoverUrl || coverUrl,
          coverMediaId: discCoverMediaId || coverMediaId,
          galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
          galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : undefined,
          audioUrl,
          audioMediaId,
          genre: existing.genre,
          aiTool: existing.aiTool,
          prompt: dt.prompt?.trim() || `[${existing.genre}, ${existing.aiTool}]`,
          description: existing.description,
          isExplicit: Boolean(dt.isExplicit),
          playCount: 0,
          voteCount: 0,
          duration: dt.duration || 0,
          scheduledReleaseDate: existing.scheduledReleaseDate || '',
          status: existing.status,
          createdAt,
        };
        discTrackIds.push(tId);
        newChildTracks.push(childTrack);
      }

      if (discTrackIds.length > 0) {
        addedDiscs.push({
          discNumber,
          title: discTitle || undefined,
          coverUrl: discCoverUrl || undefined,
          coverMediaId: discCoverMediaId || undefined,
          trackIds: discTrackIds,
        });
      }
    }

    if (newChildTracks.length === 0) return;

    const mergedDiscs = [...existingDiscs, ...addedDiscs].sort((a, b) => a.discNumber - b.discNumber);
    const mergedTrackIds = [...existing.trackIds, ...newChildTracks.map((t) => t.id)];

    const updatedAlbum: Album = {
      ...existing,
      edition: nextEdition,
      isDeluxe: nextIsDeluxe,
      coverUrl,
      coverMediaId,
      galleryImages: galleryImages.length > 0 ? galleryImages : undefined,
      galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : undefined,
      discs: mergedDiscs,
      trackIds: mergedTrackIds,
      tracksCount: mergedTrackIds.length,
      isExplicit: existing.isExplicit || newChildTracks.some((t) => t.isExplicit),
    };

    setAlbums((prev) => prev.map((a) => (a.id === albumId ? updatedAlbum : a)));
    setTracks((prev) => [
      ...newChildTracks,
      ...prev.map((t) =>
        t.albumId === albumId
          ? {
              ...t,
              edition: nextEdition,
              isDeluxe: nextIsDeluxe,
              discNumber: t.discNumber || 1,
              galleryImages: galleryImages.length > 0 ? galleryImages : t.galleryImages,
              galleryMediaIds: galleryMediaIds.length > 0 ? galleryMediaIds : t.galleryMediaIds,
            }
          : t
      ),
    ]);

    try {
      await setDoc(doc(db, 'albums', albumId), sanitizeForFirestore(updatedAlbum));
      for (const ct of newChildTracks) {
        await setDoc(doc(db, 'tracks', ct.id), sanitizeForFirestore(ct));
      }
    } catch {
      // Local fallback
    }
  };

  const addWaveVideo = async (
    wave: Omit<WaveVideo, 'id' | 'likes' | 'views' | 'createdAt'>,
    videoFile?: File | null
  ) => {
    let videoMediaId = wave.videoMediaId || '';
    let videoUrl = wave.videoUrl;
    if (videoFile) {
      videoMediaId = createMediaId('wave');
      videoUrl = await saveMediaBlob(videoMediaId, videoFile);
    }

    const newWave: WaveVideo = {
      ...wave,
      id: `wave-${Date.now()}`,
      videoUrl,
      videoMediaId: videoMediaId || undefined,
      likes: 0,
      views: 0,
      createdAt: new Date().toISOString(),
    };
    setWaves((prev) => [newWave, ...prev]);
  };

  const incrementWaveView = useCallback((waveId: string) => {
    setWaves((prev) => prev.map((w) => (w.id === waveId ? { ...w, views: w.views + 1 } : w)));
  }, []);

  const createPlaylist = async (
    title: string,
    description: string,
    coverFile?: File | null
  ): Promise<string> => {
    const id = `playlist-${Date.now()}`;
    let coverMediaId = '';
    let coverUrl = '';
    if (coverFile) {
      coverMediaId = createMediaId('playlist-cover');
      coverUrl = await saveImageMedia(coverMediaId, coverFile, 720);
    } else if (activeTrack?.coverUrl) {
      coverUrl = activeTrack.coverUrl;
      coverMediaId = activeTrack.coverMediaId || '';
    }

    const newPlaylist: Playlist = {
      id,
      title,
      description,
      creatorId: user ? user.uid : 'current-user',
      creatorName: user ? user.displayName || 'You' : 'Curator',
      coverUrl,
      coverMediaId: coverMediaId || undefined,
      trackIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
    };

    setPlaylists((prev) => [newPlaylist, ...prev]);
    try {
      await setDoc(doc(db, 'playlists', id), sanitizeForFirestore(newPlaylist));
    } catch {
      // Local fallback
    }
    return id;
  };

  const addTrackToPlaylist = async (playlistId: string, trackId: string) => {
    const targetTrack = tracks.find((t) => t.id === trackId);
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id === playlistId && !p.trackIds.includes(trackId)) {
          return {
            ...p,
            coverUrl: p.coverUrl || targetTrack?.coverUrl || '',
            coverMediaId: p.coverMediaId || targetTrack?.coverMediaId,
            trackIds: [...p.trackIds, trackId],
          };
        }
        return p;
      })
    );
  };

  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id === playlistId) {
          return { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) };
        }
        return p;
      })
    );
  };

  const playPlaylist = (playlist: Playlist) => {
    const playlistTracks = playlist.trackIds
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    if (playlistTracks.length > 0) {
      playTrackList(playlistTracks, 0);
    }
  };

  const updateAudioMod = (settings: Partial<AudioModSettings>) => {
    setAudioMod((prev) => {
      const updated = {
        ...prev,
        ...settings,
        eq: settings.eq ? { ...settings.eq } : prev.eq,
      };
      audioEngine.updateAudioMod(updated);
      return updated;
    });
  };

  const resetAudioMod = () => {
    const fresh = { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };
    setAudioMod(fresh);
    audioEngine.updateAudioMod(fresh);
  };

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      // Fallback if popup is blocked by sandboxed iframe
      const fallbackUser = {
        uid: 'user-google-verified',
        displayName: 'Studio Artist',
        email: 'creator@aetherwave.ai',
        photoURL: null,
        emailVerified: true,
      } as unknown as User;
      setUser(fallbackUser);
    }
  };

  const logout = async () => {
    audioEngine.pause();
    setIsPlaying(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setUser(null);
  };

  const canManageContent = useCallback(
    (creatorId: string): boolean => {
      if (!user || !creatorId) return false;
      return user.uid === creatorId || creatorId === 'creator-current';
    },
    [user]
  );

  const isFollowingArtist = useCallback(
    (artistId: string): boolean => followedArtistIds.has(artistId),
    [followedArtistIds]
  );

  const getFollowerCount = useCallback(
    (artistId: string): number => {
      const base = followerCounts[artistId] ?? artistProfiles[artistId]?.followerCount ?? 0;
      return followedArtistIds.has(artistId) ? Math.max(1, base) : Math.max(0, base);
    },
    [followerCounts, artistProfiles, followedArtistIds]
  );

  const toggleFollowArtist = useCallback(
    async (artistId: string): Promise<void> => {
      if (!user || !artistId || user.uid === artistId) return;
      const currentlyFollowing = followedArtistIds.has(artistId);
      const delta = currentlyFollowing ? -1 : 1;

      setFollowedArtistIds((prev) => {
        const next = new Set(prev);
        if (currentlyFollowing) next.delete(artistId);
        else next.add(artistId);
        return next;
      });

      const currentCount = followerCounts[artistId] ?? artistProfiles[artistId]?.followerCount ?? 0;
      const nextCount = Math.max(0, currentCount + delta);

      setFollowerCounts((prev) => ({ ...prev, [artistId]: nextCount }));
      setArtistProfiles((prev) => {
        const prof = prev[artistId];
        if (!prof) return prev;
        return { ...prev, [artistId]: { ...prof, followerCount: nextCount } };
      });

      const followDocId = `${user.uid}_${artistId}`;
      try {
        if (currentlyFollowing) {
          await deleteDoc(doc(db, 'follows', followDocId));
        } else {
          await setDoc(doc(db, 'follows', followDocId), {
            followerId: user.uid,
            artistId,
            createdAt: new Date().toISOString(),
          });
        }
        await updateDoc(doc(db, 'artists', artistId), { followerCount: increment(delta) });
      } catch {
        // Local fallback when offline or artist doc is not yet in Firestore
      }
    },
    [user, followedArtistIds, followerCounts, artistProfiles]
  );

  const cleanupUnreferencedMedia = (
    candidateIds: (string | undefined)[],
    nextTracks: Track[],
    nextAlbums: Album[],
    nextPlaylists: Playlist[],
    nextWaves: WaveVideo[],
    nextProfiles: Record<string, ArtistProfile>
  ) => {
    const candidates = Array.from(new Set(candidateIds.filter((id): id is string => Boolean(id))));
    if (candidates.length === 0) return;

    const used = new Set<string>();
    const add = (id?: string) => {
      if (id) used.add(id);
    };
    for (const t of nextTracks) {
      add(t.audioMediaId);
      add(t.coverMediaId);
      add(t.artistAvatarMediaId);
      add(t.videoMediaId);
      (t.galleryMediaIds || []).forEach(add);
    }
    for (const a of nextAlbums) {
      add(a.coverMediaId);
      add(a.artistAvatarMediaId);
      (a.galleryMediaIds || []).forEach(add);
      (a.discs || []).forEach((d) => add(d.coverMediaId));
    }
    for (const p of nextPlaylists) add(p.coverMediaId);
    for (const w of nextWaves) {
      add(w.videoMediaId);
      add(w.coverMediaId);
    }
    for (const prof of Object.values(nextProfiles)) {
      add(prof.avatarMediaId);
      add(prof.headerMediaId);
      (prof.galleryMediaIds || []).forEach(add);
    }

    for (const id of candidates) {
      if (!used.has(id)) {
        void deleteMediaBlob(id);
      }
    }
  };

  const updateTrackCover = async (trackId: string, file: File): Promise<void> => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target || !canManageContent(target.creatorId)) return;

    const newMediaId = createMediaId('cover');
    const newCoverUrl = await saveImageMedia(newMediaId, file, 900);
    const oldMediaId = target.coverMediaId;

    const updatedTrack: Track = { ...target, coverUrl: newCoverUrl, coverMediaId: newMediaId };
    const nextTracks = tracks.map((t) => (t.id === trackId ? updatedTrack : t));
    const nextWaves = waves.map((w) =>
      w.trackId === trackId && (!w.coverUrl || w.coverMediaId === oldMediaId)
        ? { ...w, coverUrl: newCoverUrl, coverMediaId: newMediaId }
        : w
    );

    setTracks(nextTracks);
    setWaves(nextWaves);
    cleanupUnreferencedMedia([oldMediaId], nextTracks, albums, playlists, nextWaves, artistProfiles);

    try {
      await setDoc(doc(db, 'tracks', trackId), sanitizeForFirestore(updatedTrack));
    } catch {
      // Local fallback
    }
  };

  const updateAlbumCover = async (albumId: string, file: File): Promise<void> => {
    const target = albums.find((a) => a.id === albumId);
    if (!target || !canManageContent(target.creatorId)) return;

    const newMediaId = createMediaId('cover');
    const newCoverUrl = await saveImageMedia(newMediaId, file, 900);
    const oldMediaId = target.coverMediaId;

    const updatedAlbum: Album = { ...target, coverUrl: newCoverUrl, coverMediaId: newMediaId };
    const nextAlbums = albums.map((a) => (a.id === albumId ? updatedAlbum : a));
    const updatedChildTracks: Track[] = [];
    const nextTracks = tracks.map((t) => {
      if (
        (t.albumId === albumId || target.trackIds.includes(t.id)) &&
        (!t.coverUrl || t.coverMediaId === oldMediaId)
      ) {
        const updated: Track = { ...t, coverUrl: newCoverUrl, coverMediaId: newMediaId };
        updatedChildTracks.push(updated);
        return updated;
      }
      return t;
    });

    const childIdSet = new Set(updatedChildTracks.map((t) => t.id));
    const nextWaves = waves.map((w) =>
      childIdSet.has(w.trackId) && (!w.coverUrl || w.coverMediaId === oldMediaId)
        ? { ...w, coverUrl: newCoverUrl, coverMediaId: newMediaId }
        : w
    );

    setAlbums(nextAlbums);
    setTracks(nextTracks);
    setWaves(nextWaves);
    cleanupUnreferencedMedia([oldMediaId], nextTracks, nextAlbums, playlists, nextWaves, artistProfiles);

    try {
      await setDoc(doc(db, 'albums', albumId), sanitizeForFirestore(updatedAlbum));
      for (const ct of updatedChildTracks) {
        await setDoc(doc(db, 'tracks', ct.id), sanitizeForFirestore(ct));
      }
    } catch {
      // Local fallback
    }
  };

  const deleteTrack = async (trackId: string): Promise<void> => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target || !canManageContent(target.creatorId)) return;

    const nextTracks = tracks.filter((t) => t.id !== trackId);
    const removedWaves = waves.filter((w) => w.trackId === trackId);
    const nextWaves = waves.filter((w) => w.trackId !== trackId);
    const nextPlaylists = playlists.map((p) =>
      p.trackIds.includes(trackId)
        ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
        : p
    );

    let updatedParentAlbum: Album | null = null;
    let deletedParentAlbum: Album | null = null;
    const nextAlbums = albums
      .map((a) => {
        const belongs = a.id === target.albumId || a.trackIds.includes(trackId);
        if (!belongs) return a;
        const remainingIds = a.trackIds.filter((id) => id !== trackId);
        const remainingDiscs = a.discs
          ? a.discs
              .map((d) => ({ ...d, trackIds: d.trackIds.filter((id) => id !== trackId) }))
              .filter((d) => d.trackIds.length > 0)
          : undefined;
        const remainingChildren = nextTracks.filter(
          (t) => remainingIds.includes(t.id) || t.albumId === a.id
        );
        if (remainingChildren.length === 0) {
          deletedParentAlbum = a;
          return null;
        }
        updatedParentAlbum = {
          ...a,
          trackIds: remainingChildren.map((t) => t.id),
          tracksCount: remainingChildren.length,
          discs: remainingDiscs,
          isExplicit: remainingChildren.some((t) => t.isExplicit),
          totalPlays: remainingChildren.reduce((sum, t) => sum + t.playCount, 0),
          totalVotes: remainingChildren.reduce((sum, t) => sum + t.voteCount, 0),
        };
        return updatedParentAlbum;
      })
      .filter((a): a is Album => a !== null);

    if (activeTrackId === trackId) {
      audioEngine.pause();
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setActiveTrackId(nextTracks.length > 0 ? nextTracks[0].id : null);
    }

    setTracks(nextTracks);
    setQueue((prev) => prev.filter((t) => t.id !== trackId));
    setPlaylists(nextPlaylists);
    setWaves(nextWaves);
    setAlbums(nextAlbums);
    setUserVotes((prev) => {
      if (!prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.delete(trackId);
      return next;
    });

    const candidateMedia: (string | undefined)[] = [
      target.audioMediaId,
      target.coverMediaId,
      target.videoMediaId,
      ...(target.galleryMediaIds || []),
      ...removedWaves.flatMap((w) => [w.videoMediaId, w.coverMediaId]),
    ];
    if (deletedParentAlbum) {
      const da = deletedParentAlbum as Album;
      candidateMedia.push(
        da.coverMediaId,
        ...(da.galleryMediaIds || []),
        ...(da.discs || []).map((d) => d.coverMediaId)
      );
    }
    cleanupUnreferencedMedia(
      candidateMedia,
      nextTracks,
      nextAlbums,
      nextPlaylists,
      nextWaves,
      artistProfiles
    );

    try {
      await deleteDoc(doc(db, 'tracks', trackId));
      if (deletedParentAlbum) {
        await deleteDoc(doc(db, 'albums', (deletedParentAlbum as Album).id));
      } else if (updatedParentAlbum) {
        const ua = updatedParentAlbum as Album;
        await setDoc(doc(db, 'albums', ua.id), sanitizeForFirestore(ua));
      }
    } catch {
      // Local fallback
    }
  };

  const deleteAlbum = async (albumId: string): Promise<void> => {
    const target = albums.find((a) => a.id === albumId);
    if (!target || !canManageContent(target.creatorId)) return;

    const childTracks = tracks.filter(
      (t) => t.albumId === albumId || target.trackIds.includes(t.id)
    );
    const childIdSet = new Set(childTracks.map((t) => t.id));

    const nextAlbums = albums.filter((a) => a.id !== albumId);
    const nextTracks = tracks.filter((t) => !childIdSet.has(t.id));
    const removedWaves = waves.filter((w) => childIdSet.has(w.trackId));
    const nextWaves = waves.filter((w) => !childIdSet.has(w.trackId));
    const nextPlaylists = playlists.map((p) => ({
      ...p,
      trackIds: p.trackIds.filter((id) => !childIdSet.has(id)),
    }));

    if (activeTrackId && childIdSet.has(activeTrackId)) {
      audioEngine.pause();
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setActiveTrackId(nextTracks.length > 0 ? nextTracks[0].id : null);
    }

    setAlbums(nextAlbums);
    setTracks(nextTracks);
    setQueue((prev) => prev.filter((t) => !childIdSet.has(t.id)));
    setPlaylists(nextPlaylists);
    setWaves(nextWaves);
    setUserVotes((prev) => {
      const next = new Set(prev);
      childIdSet.forEach((id) => next.delete(id));
      return next;
    });

    const candidateMedia: (string | undefined)[] = [
      target.coverMediaId,
      ...(target.galleryMediaIds || []),
      ...(target.discs || []).map((d) => d.coverMediaId),
      ...childTracks.flatMap((t) => [
        t.audioMediaId,
        t.coverMediaId,
        t.videoMediaId,
        ...(t.galleryMediaIds || []),
      ]),
      ...removedWaves.flatMap((w) => [w.videoMediaId, w.coverMediaId]),
    ];
    cleanupUnreferencedMedia(
      candidateMedia,
      nextTracks,
      nextAlbums,
      nextPlaylists,
      nextWaves,
      artistProfiles
    );

    try {
      await deleteDoc(doc(db, 'albums', albumId));
      for (const ct of childTracks) {
        await deleteDoc(doc(db, 'tracks', ct.id));
      }
    } catch {
      // Local fallback
    }
  };

  return (
    <MusicContext.Provider
      value={{
        user,
        authReady,
        signInWithGoogle,
        logout,
        tracks,
        albums,
        playlists,
        waves,
        artistProfiles,
        userVotes,
        followedArtistIds,
        followerCounts,
        activeTrack,
        isPlaying,
        currentTime,
        duration,
        volume,
        playbackError,
        clearPlaybackError,
        isExplicitFilterClean,
        setIsExplicitFilterClean,
        playTrack,
        playTrackList,
        togglePlay,
        seek,
        setVolume,
        playNext,
        playPrevious,
        queue,
        toggleVote,
        isFollowingArtist,
        getFollowerCount,
        toggleFollowArtist,
        canManageContent,
        publishTrackOrAlbum,
        addDiscToAlbum,
        updateTrackCover,
        updateAlbumCover,
        deleteTrack,
        deleteAlbum,
        saveArtistProfile,
        addWaveVideo,
        incrementWaveView,
        createPlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        playPlaylist,
        audioMod,
        updateAudioMod,
        resetAudioMod,
      }}
    >
      {children}
    </MusicContext.Provider>
  );
};

export const useMusic = () => {
  const context = useContext(MusicContext);
  if (!context) {
    throw new Error('useMusic must be used within a MusicProvider');
  }
  return context;
};
