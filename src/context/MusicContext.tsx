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
  onSnapshot,
  limit,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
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
  authError: string | null;
  clearAuthError: () => void;
  continueOfflinePreview: () => void;
  isLocalOnlySession: boolean;
  syncError: string | null;
  clearSyncError: () => void;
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
const STORAGE_KEY_SYNCED_IDS = 'aetherwave_synced_ids_v1';

const TRACKS_LIMIT = 200;
const ALBUMS_LIMIT = 100;
const ARTISTS_LIMIT = 150;
const PLAYLISTS_LIMIT = 100;
const FOLLOWS_LIMIT = 200;
const VOTES_LIMIT = 500;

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

function clampStr(val: unknown, max: number, fallback = ''): string {
  const trimmed = typeof val === 'string' ? val.trim() : '';
  const base = trimmed || fallback;
  return base.length > max ? base.slice(0, max) : base;
}

function safeFirestoreUrl(val: unknown, max = 500): string {
  if (typeof val !== 'string') return '';
  if (val.startsWith('blob:') || val.startsWith('data:')) return '';
  return val.length <= max ? val : '';
}

function sortByCreatedDesc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return tb - ta;
  });
}

function toFirestoreArtist(profile: ArtistProfile): Record<string, unknown> {
  const base = sanitizeForFirestore({
    ...profile,
    id: clampStr(profile.id, 128),
    name: clampStr(profile.name, 100, 'Artist'),
    handle: clampStr(profile.handle || makeHandle(profile.name || 'Artist'), 60),
    aboutArtist: clampStr(profile.aboutArtist, 1500),
    avatarUrl: safeFirestoreUrl(profile.avatarUrl),
    headerUrl: safeFirestoreUrl(profile.headerUrl),
    genre: profile.genre ? clampStr(profile.genre, 60) : undefined,
    galleryImages: (profile.galleryImages || [])
      .map((u) => safeFirestoreUrl(u))
      .filter(Boolean)
      .slice(0, 12),
    galleryMediaIds: (profile.galleryMediaIds || []).filter(Boolean).slice(0, 12),
    updatedAt: clampStr(profile.updatedAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
  delete base.followerCount;
  return base;
}

function toFirestoreTrack(track: Track, forCreate = false): Record<string, unknown> {
  return sanitizeForFirestore({
    ...track,
    id: clampStr(track.id, 128),
    title: clampStr(track.title, 100, 'Untitled Track'),
    artistName: clampStr(track.artistName, 100, 'Artist'),
    creatorId: clampStr(track.creatorId, 128),
    artistAvatarUrl: safeFirestoreUrl(track.artistAvatarUrl),
    aboutArtist: track.aboutArtist ? clampStr(track.aboutArtist, 1500) : '',
    albumTitle: track.albumTitle ? clampStr(track.albumTitle, 100) : undefined,
    discTitle: track.discTitle ? clampStr(track.discTitle, 80) : undefined,
    edition: track.edition ? clampStr(track.edition, 60) : 'Standard',
    coverUrl: safeFirestoreUrl(track.coverUrl),
    audioUrl: safeFirestoreUrl(track.audioUrl),
    videoUrl: track.videoUrl ? safeFirestoreUrl(track.videoUrl) : undefined,
    galleryImages: track.galleryImages
      ? track.galleryImages.map((u) => safeFirestoreUrl(u)).filter(Boolean).slice(0, 12)
      : undefined,
    galleryMediaIds: track.galleryMediaIds
      ? track.galleryMediaIds.filter(Boolean).slice(0, 12)
      : undefined,
    genre: clampStr(track.genre, 60),
    aiTool: clampStr(track.aiTool, 80, 'AI Audio'),
    prompt: clampStr(track.prompt, 1000),
    description: clampStr(track.description, 2000),
    isExplicit: Boolean(track.isExplicit),
    playCount: forCreate ? 0 : Math.max(0, Number(track.playCount) || 0),
    voteCount: forCreate ? 0 : Math.max(0, Number(track.voteCount) || 0),
    duration: Math.max(0, Number(track.duration) || 0),
    releaseType:
      track.releaseType === 'ep' || track.releaseType === 'album' ? track.releaseType : 'single',
    status: track.status === 'scheduled' ? 'scheduled' : 'published',
    scheduledReleaseDate: clampStr(track.scheduledReleaseDate, 60),
    createdAt: clampStr(track.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestoreAlbum(album: Album): Record<string, unknown> {
  return sanitizeForFirestore({
    ...album,
    id: clampStr(album.id, 128),
    title: clampStr(album.title, 100, 'Untitled Release'),
    artistName: clampStr(album.artistName, 100, 'Artist'),
    creatorId: clampStr(album.creatorId, 128),
    artistAvatarUrl: safeFirestoreUrl(album.artistAvatarUrl),
    aboutArtist: album.aboutArtist ? clampStr(album.aboutArtist, 1500) : '',
    releaseType: album.releaseType === 'ep' ? 'ep' : 'album',
    edition: album.edition ? clampStr(album.edition, 60) : 'Standard',
    coverUrl: safeFirestoreUrl(album.coverUrl),
    galleryImages: album.galleryImages
      ? album.galleryImages.map((u) => safeFirestoreUrl(u)).filter(Boolean).slice(0, 12)
      : undefined,
    galleryMediaIds: album.galleryMediaIds
      ? album.galleryMediaIds.filter(Boolean).slice(0, 12)
      : undefined,
    discs: album.discs
      ? album.discs.slice(0, 50).map((d) => ({
          ...d,
          title: d.title ? clampStr(d.title, 80) : undefined,
          coverUrl: safeFirestoreUrl(d.coverUrl) || undefined,
          trackIds: (d.trackIds || []).slice(0, 200),
        }))
      : undefined,
    trackIds: (album.trackIds || []).slice(0, 200),
    tracksCount: Math.max(0, Number(album.tracksCount) || (album.trackIds || []).length),
    totalPlays: Math.max(0, Number(album.totalPlays) || 0),
    totalVotes: Math.max(0, Number(album.totalVotes) || 0),
    genre: clampStr(album.genre, 60),
    aiTool: clampStr(album.aiTool, 80, 'AI Audio'),
    description: clampStr(album.description, 2000),
    isExplicit: Boolean(album.isExplicit),
    status: album.status === 'scheduled' ? 'scheduled' : 'published',
    scheduledReleaseDate: clampStr(album.scheduledReleaseDate, 60),
    createdAt: clampStr(album.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestorePlaylist(playlist: Playlist): Record<string, unknown> {
  return sanitizeForFirestore({
    ...playlist,
    id: clampStr(playlist.id, 128),
    title: clampStr(playlist.title, 100, 'Untitled Playlist'),
    description: clampStr(playlist.description, 1000),
    creatorId: clampStr(playlist.creatorId, 128),
    creatorName: clampStr(playlist.creatorName, 100, 'Curator'),
    coverUrl: safeFirestoreUrl(playlist.coverUrl),
    coverMediaId: playlist.coverMediaId ? clampStr(playlist.coverMediaId, 128) : undefined,
    trackIds: (playlist.trackIds || []).slice(0, 200),
    isPublic: Boolean(playlist.isPublic),
    createdAt: clampStr(playlist.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function pickMediaUrl(
  remoteUrl: string | undefined,
  remoteMediaId: string | undefined,
  existingUrl: string | undefined,
  existingMediaId: string | undefined
): string {
  if (remoteUrl && !isBlobUrl(remoteUrl)) return remoteUrl;
  if (remoteMediaId && existingMediaId && remoteMediaId !== existingMediaId) {
    return '';
  }
  return existingUrl || '';
}

function pickGalleryImages(
  remoteImages: string[] | undefined,
  remoteMediaIds: string[] | undefined,
  existingImages: string[] | undefined,
  existingMediaIds: string[] | undefined
): string[] | undefined {
  const cleanRemote = (remoteImages || []).filter((u) => u && !isBlobUrl(u));
  if (cleanRemote.length > 0) return cleanRemote;
  const rIds = remoteMediaIds || [];
  const eIds = existingMediaIds || [];
  if (rIds.length > 0 && eIds.length > 0 && rIds.join('|') !== eIds.join('|')) {
    return undefined;
  }
  if (existingImages && existingImages.length > 0) return existingImages;
  return undefined;
}

async function resolveGalleryFromIdb(
  existing?: string[],
  mediaIds?: string[]
): Promise<string[]> {
  const cleanExisting = (existing || []).map((u) => (isBlobUrl(u) ? '' : u));
  const ids = mediaIds || [];
  const count = Math.max(cleanExisting.length, ids.length);
  if (count === 0) return [];
  const resolved = await Promise.all(
    Array.from({ length: count }, async (_, idx) => {
      if (cleanExisting[idx]) return cleanExisting[idx];
      if (ids[idx]) return (await getMediaBlobUrl(ids[idx])) || '';
      return '';
    })
  );
  return resolved.filter(Boolean);
}

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [tracks, setTracks] = useState<Track[]>(() =>
    sortByCreatedDesc(
      sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_TRACKS), INITIAL_TRACKS))
    )
  );
  const [albums, setAlbums] = useState<Album[]>(() =>
    sortByCreatedDesc(
      sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_ALBUMS), INITIAL_ALBUMS))
    )
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    sortByCreatedDesc(
      sanitizeForLocalStorage(
        safeParse(localStorage.getItem(STORAGE_KEY_PLAYLISTS), INITIAL_PLAYLISTS)
      )
    )
  );
  const [waves, setWaves] = useState<WaveVideo[]>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_WAVES), []))
  );
  const [artistProfiles, setArtistProfiles] = useState<Record<string, ArtistProfile>>(() =>
    sanitizeForLocalStorage(safeParse(localStorage.getItem(STORAGE_KEY_ARTISTS), {}))
  );
  const [userVotes, setUserVotes] = useState<Set<string>>(() => new Set());
  const [followedArtistIds, setFollowedArtistIds] = useState<Set<string>>(() => new Set());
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
  const loadedUserPrefsUidRef = useRef<string | null>(null);
  const syncedIdsRef = useRef<Set<string>>(
    new Set(safeParse<string[]>(localStorage.getItem(STORAGE_KEY_SYNCED_IDS), []))
  );
  const pendingDeletesRef = useRef<Set<string>>(new Set());
  const backfilledUidsRef = useRef<Set<string>>(new Set());

  const [tracksServerSynced, setTracksServerSynced] = useState(false);
  const [albumsServerSynced, setAlbumsServerSynced] = useState(false);
  const [artistsServerSynced, setArtistsServerSynced] = useState(false);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const albumsRef = useRef(albums);
  albumsRef.current = albums;
  const artistProfilesRef = useRef(artistProfiles);
  artistProfilesRef.current = artistProfiles;
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;

  const isRealFirebaseUser = Boolean(user && auth.currentUser && auth.currentUser.uid === user.uid);
  const isLocalOnlySession = Boolean(user && !isRealFirebaseUser);

  const persistSyncedIds = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SYNCED_IDS, JSON.stringify(Array.from(syncedIdsRef.current)));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const markSyncedIds = useCallback(
    (add: string[], remove: string[] = []) => {
      let changed = false;
      for (const id of add) {
        if (!syncedIdsRef.current.has(id)) {
          syncedIdsRef.current.add(id);
          changed = true;
        }
      }
      for (const id of remove) {
        if (syncedIdsRef.current.delete(id)) {
          changed = true;
        }
      }
      if (changed) persistSyncedIds();
    },
    [persistSyncedIds]
  );

  const reportFirestoreError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null, userMessage?: string) => {
      try {
        handleFirestoreError(error, operationType, path);
      } catch {
        // handleFirestoreError already logged structured JSON to console.error
      }
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'resource-exhausted') {
        setSyncError('Cloud sync quota is temporarily reached. Changes are saved on this device.');
      } else if (userMessage) {
        setSyncError(userMessage);
      }
    },
    []
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const clearSyncError = useCallback(() => setSyncError(null), []);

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

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setAuthError(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Load per-user scoped votes & follows when active user changes
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      loadedUserPrefsUidRef.current = null;
      setUserVotes(new Set());
      setFollowedArtistIds(new Set());
      return;
    }

    const storedVotes = safeParse<string[]>(localStorage.getItem(`${STORAGE_KEY_VOTES}_${uid}`), []);
    const storedFollows = safeParse<string[]>(
      localStorage.getItem(`${STORAGE_KEY_FOLLOWS}_${uid}`),
      []
    );
    loadedUserPrefsUidRef.current = uid;
    setUserVotes(new Set(storedVotes));
    setFollowedArtistIds(new Set(storedFollows));

    if (!auth.currentUser || auth.currentUser.uid !== uid) return;

    let cancelled = false;

    const followsQuery = query(
      collection(db, 'follows'),
      where('followerId', '==', uid),
      limit(FOLLOWS_LIMIT)
    );
    void getDocs(followsQuery)
      .then((snap) => {
        if (cancelled || snap.empty) return;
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
      .catch((err) => {
        reportFirestoreError(err, OperationType.LIST, 'follows');
      });

    const votesQuery = query(
      collection(db, 'votes'),
      where('userId', '==', uid),
      limit(VOTES_LIMIT)
    );
    void getDocs(votesQuery)
      .then((snap) => {
        if (cancelled || snap.empty) return;
        setUserVotes((prev) => {
          const next = new Set(prev);
          snap.forEach((docSnap) => {
            const data = docSnap.data();
            if (typeof data.trackId === 'string' && data.trackId) {
              next.add(data.trackId);
            }
          });
          return next;
        });
      })
      .catch((err) => {
        reportFirestoreError(err, OperationType.LIST, 'votes');
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, reportFirestoreError]);

  // Real-time Firestore catalog sync (tracks, albums, artists, playlists)
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const uid = user.uid;
    const hasRealAuth = Boolean(auth.currentUser && auth.currentUser.uid === uid);

    // 1. Tracks
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tracks'), limit(TRACKS_LIMIT)),
        (snap) => {
          if (cancelled) return;
          const fromServer = !snap.metadata.fromCache;
          const canPruneDeleted = fromServer && snap.docs.length < TRACKS_LIMIT;
          const remoteMap = new Map<string, Track>();
          const serverSyncedKeys: string[] = [];

          snap.forEach((docSnap) => {
            const key = `tracks:${docSnap.id}`;
            if (pendingDeletesRef.current.has(key)) return;
            const raw = docSnap.data() as Partial<Track>;
            remoteMap.set(docSnap.id, {
              ...(raw as Track),
              id: docSnap.id,
              title: raw.title || 'Untitled Track',
              artistName: raw.artistName || 'Artist',
              genre: raw.genre || '',
              aiTool: raw.aiTool || 'AI Audio',
              prompt: raw.prompt || '',
              description: raw.description || '',
              createdAt: raw.createdAt || '',
            });
            if (fromServer && !docSnap.metadata.hasPendingWrites) {
              serverSyncedKeys.push(key);
            }
          });

          const toRemoveKeys: string[] = [];
          if (canPruneDeleted) {
            for (const key of Array.from(pendingDeletesRef.current)) {
              if (key.startsWith('tracks:')) {
                const id = key.slice('tracks:'.length);
                if (!snap.docs.some((d) => d.id === id)) {
                  pendingDeletesRef.current.delete(key);
                  toRemoveKeys.push(key);
                }
              }
            }
          }

          const needsIdb: Track[] = [];
          const currentTracksMap = new Map(tracksRef.current.map((t) => [t.id, t]));
          for (const [id, remote] of remoteMap.entries()) {
            const existing = currentTracksMap.get(id);
            const coverUrl = pickMediaUrl(
              remote.coverUrl,
              remote.coverMediaId,
              existing?.coverUrl,
              existing?.coverMediaId
            );
            const audioUrl = pickMediaUrl(
              remote.audioUrl,
              remote.audioMediaId,
              existing?.audioUrl,
              existing?.audioMediaId
            );
            const artistAvatarUrl = pickMediaUrl(
              remote.artistAvatarUrl,
              remote.artistAvatarMediaId,
              existing?.artistAvatarUrl,
              existing?.artistAvatarMediaId
            );
            const videoUrl =
              pickMediaUrl(
                remote.videoUrl,
                remote.videoMediaId,
                existing?.videoUrl,
                existing?.videoMediaId
              ) || undefined;
            const galleryImages = pickGalleryImages(
              remote.galleryImages,
              remote.galleryMediaIds,
              existing?.galleryImages,
              existing?.galleryMediaIds
            );
            if (
              (!coverUrl && remote.coverMediaId) ||
              (!audioUrl && remote.audioMediaId) ||
              (!artistAvatarUrl && remote.artistAvatarMediaId) ||
              (!videoUrl && remote.videoMediaId) ||
              ((!galleryImages || galleryImages.length === 0) &&
                remote.galleryMediaIds &&
                remote.galleryMediaIds.length > 0)
            ) {
              needsIdb.push({
                ...existing,
                ...remote,
                id,
                coverUrl,
                audioUrl,
                artistAvatarUrl,
                videoUrl,
                galleryImages,
              });
            }
          }
          if (canPruneDeleted) {
            for (const existing of tracksRef.current) {
              if (remoteMap.has(existing.id)) continue;
              const key = `tracks:${existing.id}`;
              if (syncedIdsRef.current.has(key)) toRemoveKeys.push(key);
            }
          }
          const newestRemoteId = sortByCreatedDesc(Array.from(remoteMap.values()))[0]?.id || null;

          setTracks((prev) => {
            const prevMap = new Map(prev.map((t) => [t.id, t]));
            const merged: Track[] = [];

            for (const [id, remote] of remoteMap.entries()) {
              const existing = prevMap.get(id);
              const coverUrl = pickMediaUrl(
                remote.coverUrl,
                remote.coverMediaId,
                existing?.coverUrl,
                existing?.coverMediaId
              );
              const audioUrl = pickMediaUrl(
                remote.audioUrl,
                remote.audioMediaId,
                existing?.audioUrl,
                existing?.audioMediaId
              );
              const artistAvatarUrl = pickMediaUrl(
                remote.artistAvatarUrl,
                remote.artistAvatarMediaId,
                existing?.artistAvatarUrl,
                existing?.artistAvatarMediaId
              );
              const videoUrl =
                pickMediaUrl(
                  remote.videoUrl,
                  remote.videoMediaId,
                  existing?.videoUrl,
                  existing?.videoMediaId
                ) || undefined;
              const galleryImages = pickGalleryImages(
                remote.galleryImages,
                remote.galleryMediaIds,
                existing?.galleryImages,
                existing?.galleryMediaIds
              );

              merged.push({
                ...existing,
                ...remote,
                id,
                coverUrl,
                audioUrl,
                artistAvatarUrl,
                videoUrl,
                galleryImages,
                playCount: Math.max(0, Number(remote.playCount ?? existing?.playCount ?? 0)),
                voteCount: Math.max(0, Number(remote.voteCount ?? existing?.voteCount ?? 0)),
              });
            }

            for (const existing of prev) {
              if (remoteMap.has(existing.id)) continue;
              const key = `tracks:${existing.id}`;
              if (pendingDeletesRef.current.has(key)) continue;
              if (canPruneDeleted && syncedIdsRef.current.has(key)) continue;
              merged.push(existing);
            }

            return sortByCreatedDesc(merged);
          });

          if (serverSyncedKeys.length > 0 || toRemoveKeys.length > 0) {
            markSyncedIds(serverSyncedKeys, toRemoveKeys);
          }
          if (fromServer) {
            setTracksServerSynced(true);
            setSyncError((prev) => (prev && prev.includes('load') ? null : prev));
          }
          if (newestRemoteId) {
            setActiveTrackId((prev) => prev || newestRemoteId);
          }

          if (needsIdb.length > 0) {
            void Promise.all(
              needsIdb.map(async (t) => ({
                id: t.id,
                coverUrl: !t.coverUrl && t.coverMediaId ? await getMediaBlobUrl(t.coverMediaId) : '',
                audioUrl: !t.audioUrl && t.audioMediaId ? await getMediaBlobUrl(t.audioMediaId) : '',
                artistAvatarUrl:
                  !t.artistAvatarUrl && t.artistAvatarMediaId
                    ? await getMediaBlobUrl(t.artistAvatarMediaId)
                    : '',
                videoUrl: !t.videoUrl && t.videoMediaId ? await getMediaBlobUrl(t.videoMediaId) : '',
                galleryImages:
                  (!t.galleryImages || t.galleryImages.length === 0) && t.galleryMediaIds?.length
                    ? await resolveGalleryFromIdb(t.galleryImages, t.galleryMediaIds)
                    : [],
              }))
            ).then((resolved) => {
              if (cancelled) return;
              const patchMap = new Map(
                resolved
                  .filter(
                    (r) =>
                      r.coverUrl ||
                      r.audioUrl ||
                      r.artistAvatarUrl ||
                      r.videoUrl ||
                      r.galleryImages.length > 0
                  )
                  .map((r) => [r.id, r])
              );
              if (patchMap.size === 0) return;
              setTracks((prev) =>
                prev.map((t) => {
                  const p = patchMap.get(t.id);
                  if (!p) return t;
                  return {
                    ...t,
                    coverUrl: t.coverUrl || p.coverUrl,
                    audioUrl: t.audioUrl || p.audioUrl,
                    artistAvatarUrl: t.artistAvatarUrl || p.artistAvatarUrl,
                    videoUrl: t.videoUrl || p.videoUrl || undefined,
                    galleryImages:
                      t.galleryImages && t.galleryImages.length > 0
                        ? t.galleryImages
                        : p.galleryImages.length > 0
                        ? p.galleryImages
                        : undefined,
                  };
                })
              );
            });
          }
        },
        (err) => {
          reportFirestoreError(
            err,
            OperationType.LIST,
            'tracks',
            'Could not load shared tracks from the cloud right now.'
          );
        }
      )
    );

    // 2. Albums
    unsubs.push(
      onSnapshot(
        query(collection(db, 'albums'), limit(ALBUMS_LIMIT)),
        (snap) => {
          if (cancelled) return;
          const fromServer = !snap.metadata.fromCache;
          const canPruneDeleted = fromServer && snap.docs.length < ALBUMS_LIMIT;
          const remoteMap = new Map<string, Album>();
          const serverSyncedKeys: string[] = [];

          snap.forEach((docSnap) => {
            const key = `albums:${docSnap.id}`;
            if (pendingDeletesRef.current.has(key)) return;
            const raw = docSnap.data() as Partial<Album>;
            remoteMap.set(docSnap.id, {
              ...(raw as Album),
              id: docSnap.id,
              title: raw.title || 'Untitled Release',
              artistName: raw.artistName || 'Artist',
              genre: raw.genre || '',
              aiTool: raw.aiTool || 'AI Audio',
              description: raw.description || '',
              createdAt: raw.createdAt || '',
            });
            if (fromServer && !docSnap.metadata.hasPendingWrites) {
              serverSyncedKeys.push(key);
            }
          });

          const toRemoveKeys: string[] = [];
          if (canPruneDeleted) {
            for (const key of Array.from(pendingDeletesRef.current)) {
              if (key.startsWith('albums:')) {
                const id = key.slice('albums:'.length);
                if (!snap.docs.some((d) => d.id === id)) {
                  pendingDeletesRef.current.delete(key);
                  toRemoveKeys.push(key);
                }
              }
            }
          }

          const needsIdb: Album[] = [];
          const currentAlbumsMap = new Map(albumsRef.current.map((a) => [a.id, a]));
          for (const [id, remote] of remoteMap.entries()) {
            const existing = currentAlbumsMap.get(id);
            const coverUrl = pickMediaUrl(
              remote.coverUrl,
              remote.coverMediaId,
              existing?.coverUrl,
              existing?.coverMediaId
            );
            const artistAvatarUrl = pickMediaUrl(
              remote.artistAvatarUrl,
              remote.artistAvatarMediaId,
              existing?.artistAvatarUrl,
              existing?.artistAvatarMediaId
            );
            const galleryImages = pickGalleryImages(
              remote.galleryImages,
              remote.galleryMediaIds,
              existing?.galleryImages,
              existing?.galleryMediaIds
            );
            const existingDiscMap = new Map((existing?.discs || []).map((d) => [d.discNumber, d]));
            const mergedDiscs = remote.discs
              ? remote.discs.map((d) => {
                  const prevDisc = existingDiscMap.get(d.discNumber);
                  const dCover = pickMediaUrl(
                    d.coverUrl,
                    d.coverMediaId,
                    prevDisc?.coverUrl,
                    prevDisc?.coverMediaId
                  );
                  return { ...d, coverUrl: dCover || undefined };
                })
              : undefined;
            const discNeedsIdb = (mergedDiscs || []).some((d) => !d.coverUrl && d.coverMediaId);
            if (
              (!coverUrl && remote.coverMediaId) ||
              (!artistAvatarUrl && remote.artistAvatarMediaId) ||
              discNeedsIdb ||
              ((!galleryImages || galleryImages.length === 0) &&
                remote.galleryMediaIds &&
                remote.galleryMediaIds.length > 0)
            ) {
              needsIdb.push({
                ...existing,
                ...remote,
                id,
                coverUrl,
                artistAvatarUrl,
                galleryImages,
                discs: mergedDiscs,
              });
            }
          }
          if (canPruneDeleted) {
            for (const existing of albumsRef.current) {
              if (remoteMap.has(existing.id)) continue;
              const key = `albums:${existing.id}`;
              if (syncedIdsRef.current.has(key)) toRemoveKeys.push(key);
            }
          }

          setAlbums((prev) => {
            const prevMap = new Map(prev.map((a) => [a.id, a]));
            const merged: Album[] = [];

            for (const [id, remote] of remoteMap.entries()) {
              const existing = prevMap.get(id);
              const coverUrl = pickMediaUrl(
                remote.coverUrl,
                remote.coverMediaId,
                existing?.coverUrl,
                existing?.coverMediaId
              );
              const artistAvatarUrl = pickMediaUrl(
                remote.artistAvatarUrl,
                remote.artistAvatarMediaId,
                existing?.artistAvatarUrl,
                existing?.artistAvatarMediaId
              );
              const galleryImages = pickGalleryImages(
                remote.galleryImages,
                remote.galleryMediaIds,
                existing?.galleryImages,
                existing?.galleryMediaIds
              );
              const existingDiscMap = new Map(
                (existing?.discs || []).map((d) => [d.discNumber, d])
              );
              const mergedDiscs = remote.discs
                ? remote.discs.map((d) => {
                    const prevDisc = existingDiscMap.get(d.discNumber);
                    const dCover = pickMediaUrl(
                      d.coverUrl,
                      d.coverMediaId,
                      prevDisc?.coverUrl,
                      prevDisc?.coverMediaId
                    );
                    return { ...d, coverUrl: dCover || undefined };
                  })
                : undefined;

              merged.push({
                ...existing,
                ...remote,
                id,
                coverUrl,
                artistAvatarUrl,
                galleryImages,
                discs: mergedDiscs,
                trackIds: Array.isArray(remote.trackIds) ? remote.trackIds : existing?.trackIds || [],
                tracksCount: Math.max(
                  0,
                  Number(remote.tracksCount ?? remote.trackIds?.length ?? existing?.tracksCount ?? 0)
                ),
                totalPlays: Math.max(0, Number(remote.totalPlays ?? existing?.totalPlays ?? 0)),
                totalVotes: Math.max(0, Number(remote.totalVotes ?? existing?.totalVotes ?? 0)),
              });
            }

            for (const existing of prev) {
              if (remoteMap.has(existing.id)) continue;
              const key = `albums:${existing.id}`;
              if (pendingDeletesRef.current.has(key)) continue;
              if (canPruneDeleted && syncedIdsRef.current.has(key)) continue;
              merged.push(existing);
            }

            return sortByCreatedDesc(merged);
          });

          if (serverSyncedKeys.length > 0 || toRemoveKeys.length > 0) {
            markSyncedIds(serverSyncedKeys, toRemoveKeys);
          }
          if (fromServer) setAlbumsServerSynced(true);

          if (needsIdb.length > 0) {
            void Promise.all(
              needsIdb.map(async (a) => ({
                id: a.id,
                coverUrl: !a.coverUrl && a.coverMediaId ? await getMediaBlobUrl(a.coverMediaId) : '',
                artistAvatarUrl:
                  !a.artistAvatarUrl && a.artistAvatarMediaId
                    ? await getMediaBlobUrl(a.artistAvatarMediaId)
                    : '',
                galleryImages:
                  (!a.galleryImages || a.galleryImages.length === 0) && a.galleryMediaIds?.length
                    ? await resolveGalleryFromIdb(a.galleryImages, a.galleryMediaIds)
                    : [],
                discs: a.discs
                  ? await Promise.all(
                      a.discs.map(async (d) => ({
                        discNumber: d.discNumber,
                        coverUrl:
                          !d.coverUrl && d.coverMediaId ? await getMediaBlobUrl(d.coverMediaId) : '',
                      }))
                    )
                  : [],
              }))
            ).then((resolved) => {
              if (cancelled) return;
              const patchMap = new Map(
                resolved
                  .filter(
                    (r) =>
                      r.coverUrl ||
                      r.artistAvatarUrl ||
                      r.galleryImages.length > 0 ||
                      r.discs.some((d) => d.coverUrl)
                  )
                  .map((r) => [r.id, r])
              );
              if (patchMap.size === 0) return;
              setAlbums((prev) =>
                prev.map((a) => {
                  const p = patchMap.get(a.id);
                  if (!p) return a;
                  const discCoverMap = new Map(p.discs.map((d) => [d.discNumber, d.coverUrl]));
                  return {
                    ...a,
                    coverUrl: a.coverUrl || p.coverUrl,
                    artistAvatarUrl: a.artistAvatarUrl || p.artistAvatarUrl,
                    galleryImages:
                      a.galleryImages && a.galleryImages.length > 0
                        ? a.galleryImages
                        : p.galleryImages.length > 0
                        ? p.galleryImages
                        : undefined,
                    discs: a.discs
                      ? a.discs.map((d) => ({
                          ...d,
                          coverUrl: d.coverUrl || discCoverMap.get(d.discNumber) || undefined,
                        }))
                      : a.discs,
                  };
                })
              );
            });
          }
        },
        (err) => {
          reportFirestoreError(
            err,
            OperationType.LIST,
            'albums',
            'Could not load shared albums from the cloud right now.'
          );
        }
      )
    );

    // 3. Artists
    unsubs.push(
      onSnapshot(
        query(collection(db, 'artists'), limit(ARTISTS_LIMIT)),
        (snap) => {
          if (cancelled) return;
          const fromServer = !snap.metadata.fromCache;
          const serverSyncedKeys: string[] = [];
          const countUpdates: Record<string, number> = {};
          const needsIdb: ArtistProfile[] = [];
          const remoteEntries: [string, ArtistProfile][] = [];

          snap.forEach((docSnap) => {
            const raw = docSnap.data() as Partial<ArtistProfile>;
            const prof: ArtistProfile = {
              ...(raw as ArtistProfile),
              id: docSnap.id,
              name: raw.name || 'Artist',
              aboutArtist: raw.aboutArtist || '',
            };
            remoteEntries.push([docSnap.id, prof]);
            if (typeof raw.followerCount === 'number') {
              countUpdates[docSnap.id] = Math.max(0, raw.followerCount);
            }
            if (fromServer && !docSnap.metadata.hasPendingWrites) {
              serverSyncedKeys.push(`artists:${docSnap.id}`);
            }
          });

          const currentArtists = artistProfilesRef.current;
          for (const [id, remote] of remoteEntries) {
            const existing = currentArtists[id];
            const avatarUrl = pickMediaUrl(
              remote.avatarUrl,
              remote.avatarMediaId,
              existing?.avatarUrl,
              existing?.avatarMediaId
            );
            const headerUrl = pickMediaUrl(
              remote.headerUrl,
              remote.headerMediaId,
              existing?.headerUrl,
              existing?.headerMediaId
            );
            const galleryImages =
              pickGalleryImages(
                remote.galleryImages,
                remote.galleryMediaIds,
                existing?.galleryImages,
                existing?.galleryMediaIds
              ) || [];
            if (
              (!avatarUrl && remote.avatarMediaId) ||
              (!headerUrl && remote.headerMediaId) ||
              (galleryImages.length === 0 &&
                remote.galleryMediaIds &&
                remote.galleryMediaIds.length > 0)
            ) {
              needsIdb.push({ ...existing, ...remote, id, avatarUrl, headerUrl, galleryImages });
            }
          }

          setArtistProfiles((prev) => {
            const next = { ...prev };
            for (const [id, remote] of remoteEntries) {
              const existing = prev[id];
              const avatarUrl = pickMediaUrl(
                remote.avatarUrl,
                remote.avatarMediaId,
                existing?.avatarUrl,
                existing?.avatarMediaId
              );
              const headerUrl = pickMediaUrl(
                remote.headerUrl,
                remote.headerMediaId,
                existing?.headerUrl,
                existing?.headerMediaId
              );
              const galleryImages =
                pickGalleryImages(
                  remote.galleryImages,
                  remote.galleryMediaIds,
                  existing?.galleryImages,
                  existing?.galleryMediaIds
                ) || [];

              next[id] = {
                ...existing,
                ...remote,
                id,
                avatarUrl,
                headerUrl,
                galleryImages,
                followerCount:
                  typeof remote.followerCount === 'number'
                    ? Math.max(0, remote.followerCount)
                    : existing?.followerCount,
              };
            }
            return next;
          });

          if (Object.keys(countUpdates).length > 0) {
            setFollowerCounts((prev) => ({ ...prev, ...countUpdates }));
          }
          if (serverSyncedKeys.length > 0) {
            markSyncedIds(serverSyncedKeys);
          }
          if (fromServer) setArtistsServerSynced(true);

          if (needsIdb.length > 0) {
            void Promise.all(
              needsIdb.map(async (prof) => ({
                id: prof.id,
                avatarUrl:
                  !prof.avatarUrl && prof.avatarMediaId
                    ? await getMediaBlobUrl(prof.avatarMediaId)
                    : '',
                headerUrl:
                  !prof.headerUrl && prof.headerMediaId
                    ? await getMediaBlobUrl(prof.headerMediaId)
                    : '',
                galleryImages:
                  (!prof.galleryImages || prof.galleryImages.length === 0) &&
                  prof.galleryMediaIds?.length
                    ? await resolveGalleryFromIdb(prof.galleryImages, prof.galleryMediaIds)
                    : [],
              }))
            ).then((resolved) => {
              if (cancelled) return;
              const patchMap = new Map(
                resolved
                  .filter((r) => r.avatarUrl || r.headerUrl || r.galleryImages.length > 0)
                  .map((r) => [r.id, r])
              );
              if (patchMap.size === 0) return;
              setArtistProfiles((prev) => {
                const next = { ...prev };
                for (const [id, p] of patchMap.entries()) {
                  const cur = next[id];
                  if (!cur) continue;
                  next[id] = {
                    ...cur,
                    avatarUrl: cur.avatarUrl || p.avatarUrl,
                    headerUrl: cur.headerUrl || p.headerUrl,
                    galleryImages:
                      cur.galleryImages && cur.galleryImages.length > 0
                        ? cur.galleryImages
                        : p.galleryImages,
                  };
                }
                return next;
              });
            });
          }
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'artists');
        }
      )
    );

    // 4. Playlists (public + signed-in user's own, respecting Firestore allow read rule)
    const publicPlaylistsMap = new Map<string, Playlist>();
    const ownPlaylistsMap = new Map<string, Playlist>();
    let publicFromServer = false;
    let ownFromServer = !hasRealAuth;
    let publicFull = false;
    let ownFull = false;

    const flushPlaylists = () => {
      const combined = new Map<string, Playlist>();
      for (const [id, pl] of publicPlaylistsMap.entries()) combined.set(id, pl);
      for (const [id, pl] of ownPlaylistsMap.entries()) combined.set(id, pl);
      const canPrune = publicFromServer && ownFromServer && !publicFull && !ownFull;
      const toRemoveKeys: string[] = [];
      const needsIdb: Playlist[] = [];

      const currentPlaylistsMap = new Map(playlistsRef.current.map((p) => [p.id, p]));
      for (const [id, remote] of combined.entries()) {
        const existing = currentPlaylistsMap.get(id);
        const coverUrl = pickMediaUrl(
          remote.coverUrl,
          remote.coverMediaId,
          existing?.coverUrl,
          existing?.coverMediaId
        );
        if (!coverUrl && remote.coverMediaId) {
          needsIdb.push({ ...existing, ...remote, id, coverUrl });
        }
      }
      if (canPrune) {
        for (const existing of playlistsRef.current) {
          if (combined.has(existing.id)) continue;
          const key = `playlists:${existing.id}`;
          if (syncedIdsRef.current.has(key)) toRemoveKeys.push(key);
        }
      }

      setPlaylists((prev) => {
        const prevMap = new Map(prev.map((p) => [p.id, p]));
        const merged: Playlist[] = [];

        for (const [id, remote] of combined.entries()) {
          const existing = prevMap.get(id);
          const coverUrl = pickMediaUrl(
            remote.coverUrl,
            remote.coverMediaId,
            existing?.coverUrl,
            existing?.coverMediaId
          );
          merged.push({
            ...existing,
            ...remote,
            id,
            coverUrl,
            trackIds: Array.isArray(remote.trackIds) ? remote.trackIds : existing?.trackIds || [],
          });
        }

        for (const existing of prev) {
          if (combined.has(existing.id)) continue;
          const key = `playlists:${existing.id}`;
          if (canPrune && syncedIdsRef.current.has(key)) continue;
          merged.push(existing);
        }

        return sortByCreatedDesc(merged);
      });

      if (toRemoveKeys.length > 0) markSyncedIds([], toRemoveKeys);

      if (needsIdb.length > 0) {
        void Promise.all(
          needsIdb.map(async (p) => ({
            id: p.id,
            coverUrl: p.coverMediaId ? await getMediaBlobUrl(p.coverMediaId) : '',
          }))
        ).then((resolved) => {
          if (cancelled) return;
          const patchMap = new Map(resolved.filter((r) => r.coverUrl).map((r) => [r.id, r.coverUrl]));
          if (patchMap.size === 0) return;
          setPlaylists((prev) =>
            prev.map((p) => {
              const url = patchMap.get(p.id);
              return url ? { ...p, coverUrl: p.coverUrl || url } : p;
            })
          );
        });
      }
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'playlists'), where('isPublic', '==', true), limit(PLAYLISTS_LIMIT)),
        (snap) => {
          if (cancelled) return;
          publicPlaylistsMap.clear();
          const syncedKeys: string[] = [];
          const fromServer = !snap.metadata.fromCache;
          snap.forEach((docSnap) => {
            const raw = docSnap.data() as Partial<Playlist>;
            publicPlaylistsMap.set(docSnap.id, {
              ...(raw as Playlist),
              id: docSnap.id,
              title: raw.title || 'Untitled Playlist',
              description: raw.description || '',
              creatorName: raw.creatorName || 'Curator',
              createdAt: raw.createdAt || '',
            });
            if (fromServer && !docSnap.metadata.hasPendingWrites) {
              syncedKeys.push(`playlists:${docSnap.id}`);
            }
          });
          if (syncedKeys.length > 0) markSyncedIds(syncedKeys);
          if (fromServer) publicFromServer = true;
          publicFull = snap.docs.length >= PLAYLISTS_LIMIT;
          flushPlaylists();
        },
        (err) => {
          reportFirestoreError(err, OperationType.LIST, 'playlists');
        }
      )
    );

    if (hasRealAuth) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'playlists'), where('creatorId', '==', uid), limit(PLAYLISTS_LIMIT)),
          (snap) => {
            if (cancelled) return;
            ownPlaylistsMap.clear();
            const syncedKeys: string[] = [];
            const fromServer = !snap.metadata.fromCache;
            snap.forEach((docSnap) => {
              const raw = docSnap.data() as Partial<Playlist>;
              ownPlaylistsMap.set(docSnap.id, {
                ...(raw as Playlist),
                id: docSnap.id,
                title: raw.title || 'Untitled Playlist',
                description: raw.description || '',
                creatorName: raw.creatorName || 'Curator',
                createdAt: raw.createdAt || '',
              });
              if (fromServer && !docSnap.metadata.hasPendingWrites) {
                syncedKeys.push(`playlists:${docSnap.id}`);
              }
            });
            if (syncedKeys.length > 0) markSyncedIds(syncedKeys);
            if (fromServer) ownFromServer = true;
            ownFull = snap.docs.length >= PLAYLISTS_LIMIT;
            flushPlaylists();
          },
          (err) => {
            reportFirestoreError(err, OperationType.LIST, 'playlists');
          }
        )
      );
    }

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user?.uid, markSyncedIds, reportFirestoreError]);

  // One-time-per-UID backfill for older unsynced local-only releases owned by the signed-in user
  useEffect(() => {
    if (!isRealFirebaseUser || !user?.uid) return;
    if (!tracksServerSynced || !albumsServerSynced || !artistsServerSynced) return;
    const uid = user.uid;
    if (backfilledUidsRef.current.has(uid)) return;
    backfilledUidsRef.current.add(uid);

    const runBackfill = async () => {
      const myProfile = artistProfiles[uid];
      if (myProfile && !syncedIdsRef.current.has(`artists:${uid}`)) {
        try {
          await setDoc(doc(db, 'artists', uid), toFirestoreArtist(myProfile), { merge: true });
          markSyncedIds([`artists:${uid}`]);
        } catch (err) {
          reportFirestoreError(err, OperationType.WRITE, `artists/${uid}`);
        }
      }

      const unsyncedAlbums = albums.filter(
        (a) => a.creatorId === uid && !syncedIdsRef.current.has(`albums:${a.id}`)
      );
      for (const alb of unsyncedAlbums) {
        try {
          await setDoc(doc(db, 'albums', alb.id), toFirestoreAlbum(alb));
          markSyncedIds([`albums:${alb.id}`]);
        } catch (err) {
          reportFirestoreError(err, OperationType.CREATE, `albums/${alb.id}`);
        }
      }

      const unsyncedTracks = tracks.filter(
        (t) => t.creatorId === uid && !syncedIdsRef.current.has(`tracks:${t.id}`)
      );
      for (const tr of unsyncedTracks) {
        try {
          // Track create rule requires playCount == 0 && voteCount == 0
          await setDoc(doc(db, 'tracks', tr.id), toFirestoreTrack(tr, true));
          markSyncedIds([`tracks:${tr.id}`]);
        } catch (err) {
          reportFirestoreError(err, OperationType.CREATE, `tracks/${tr.id}`);
        }
      }

      const unsyncedPlaylists = playlists.filter(
        (p) => p.creatorId === uid && !syncedIdsRef.current.has(`playlists:${p.id}`)
      );
      for (const pl of unsyncedPlaylists) {
        try {
          await setDoc(doc(db, 'playlists', pl.id), toFirestorePlaylist(pl));
          markSyncedIds([`playlists:${pl.id}`]);
        } catch (err) {
          reportFirestoreError(err, OperationType.CREATE, `playlists/${pl.id}`);
        }
      }
    };

    void runBackfill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRealFirebaseUser, user?.uid, tracksServerSynced, albumsServerSynced, artistsServerSynced]);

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
    const uid = user?.uid;
    if (!uid || loadedUserPrefsUidRef.current !== uid) return;
    try {
      localStorage.setItem(`${STORAGE_KEY_VOTES}_${uid}`, JSON.stringify(Array.from(userVotes)));
    } catch {
      // ignore
    }
  }, [userVotes, user?.uid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedUserPrefsUidRef.current !== uid) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEY_FOLLOWS}_${uid}`,
        JSON.stringify(Array.from(followedArtistIds))
      );
    } catch {
      // ignore
    }
  }, [followedArtistIds, user?.uid]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FOLLOWER_COUNTS, JSON.stringify(followerCounts));
    } catch {
      // ignore
    }
  }, [followerCounts]);

  const recordVerifiedPlay = useCallback(
    async (trackId: string, albumId?: string) => {
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, playCount: t.playCount + 1 } : t))
      );

      if (albumId) {
        setAlbums((prev) =>
          prev.map((a) => (a.id === albumId ? { ...a, totalPlays: a.totalPlays + 1 } : a))
        );
      }

      if (!auth.currentUser) return;
      try {
        await updateDoc(doc(db, 'tracks', trackId), { playCount: increment(1) });
        if (albumId) {
          await updateDoc(doc(db, 'albums', albumId), { totalPlays: increment(1) });
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `tracks/${trackId}`);
      }
    },
    [reportFirestoreError]
  );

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
        const isOwner = Boolean(user && track.creatorId && user.uid === track.creatorId);
        showPlaybackError(
          isOwner
            ? 'Audio file is unavailable on this device. Play it from the device where you uploaded it, or delete and re-upload.'
            : "This track's audio is stored locally on the creator's device. Enable Firebase Storage to stream audio across different devices."
        );
        return;
      }

      const started = await audioEngine.playTrack(sourceUrl, track.duration);
      setIsPlaying(started);
      if (!started) {
        showPlaybackError('Could not play this audio file. Try clicking Play again or check the file format.');
      }
    },
    [showPlaybackError, user]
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

    if (!auth.currentUser || !user || auth.currentUser.uid !== user.uid) return;
    const voteDocId = `${user.uid}_${trackId}`;
    try {
      if (isVoted) {
        await deleteDoc(doc(db, 'votes', voteDocId));
      } else {
        await setDoc(doc(db, 'votes', voteDocId), {
          trackId,
          userId: user.uid,
          createdAt: new Date().toISOString(),
        });
      }
      await updateDoc(doc(db, 'tracks', trackId), { voteCount: increment(delta) });
      if (targetTrack?.albumId) {
        await updateDoc(doc(db, 'albums', targetTrack.albumId), { totalVotes: increment(delta) });
      }
    } catch (err) {
      reportFirestoreError(
        err,
        OperationType.WRITE,
        `votes/${voteDocId}`,
        'Could not sync your vote to the cloud right now.'
      );
    }
  };

  const persistArtistSnapshot = async (profile: ArtistProfile) => {
    setArtistProfiles((prev) => ({ ...prev, [profile.id]: profile }));
    if (!auth.currentUser || auth.currentUser.uid !== profile.id) return;
    try {
      await setDoc(doc(db, 'artists', profile.id), toFirestoreArtist(profile), {
        merge: true,
      });
      markSyncedIds([`artists:${profile.id}`]);
    } catch (err) {
      reportFirestoreError(
        err,
        OperationType.WRITE,
        `artists/${profile.id}`,
        'Saved locally, but could not sync artist profile to other accounts.'
      );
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
    const ownedTracksToSync: Track[] = tracksRef.current
      .filter((t) => t.creatorId === profile.id && syncedIdsRef.current.has(`tracks:${t.id}`))
      .map((t) => ({
        ...t,
        artistName: profile.name,
        artistAvatarUrl: profile.avatarUrl,
        artistAvatarMediaId: profile.avatarMediaId,
        aboutArtist: profile.aboutArtist || t.aboutArtist,
      }));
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
    const ownedAlbumsToSync: Album[] = albumsRef.current
      .filter((a) => a.creatorId === profile.id && syncedIdsRef.current.has(`albums:${a.id}`))
      .map((a) => ({
        ...a,
        artistName: profile.name,
        artistAvatarUrl: profile.avatarUrl,
        artistAvatarMediaId: profile.avatarMediaId,
        aboutArtist: profile.aboutArtist || a.aboutArtist,
      }));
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

    if (auth.currentUser && auth.currentUser.uid === profile.id) {
      for (const tr of ownedTracksToSync) {
        void setDoc(doc(db, 'tracks', tr.id), toFirestoreTrack(tr)).catch((err) => {
          reportFirestoreError(err, OperationType.UPDATE, `tracks/${tr.id}`);
        });
      }
      for (const alb of ownedAlbumsToSync) {
        void setDoc(doc(db, 'albums', alb.id), toFirestoreAlbum(alb)).catch((err) => {
          reportFirestoreError(err, OperationType.UPDATE, `albums/${alb.id}`);
        });
      }
    }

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

      if (auth.currentUser && auth.currentUser.uid === creatorId) {
        try {
          await setDoc(doc(db, 'tracks', newTrack.id), toFirestoreTrack(newTrack, true));
          markSyncedIds([`tracks:${newTrack.id}`]);
        } catch (err) {
          reportFirestoreError(
            err,
            OperationType.CREATE,
            `tracks/${newTrack.id}`,
            'Saved locally, but could not sync to other accounts.'
          );
        }
      } else if (isLocalOnlySession) {
        setSyncError('Saved on this device only. Sign in with Google to share releases across accounts.');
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

    if (auth.currentUser && auth.currentUser.uid === creatorId) {
      try {
        await setDoc(doc(db, 'albums', albumId), toFirestoreAlbum(newAlbum));
        markSyncedIds([`albums:${albumId}`]);
        for (const ct of newChildTracks) {
          await setDoc(doc(db, 'tracks', ct.id), toFirestoreTrack(ct, true));
          markSyncedIds([`tracks:${ct.id}`]);
        }
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.CREATE,
          `albums/${albumId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
    } else if (isLocalOnlySession) {
      setSyncError('Saved on this device only. Sign in with Google to share releases across accounts.');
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

    if (auth.currentUser && auth.currentUser.uid === existing.creatorId) {
      try {
        await setDoc(doc(db, 'albums', albumId), toFirestoreAlbum(updatedAlbum));
        markSyncedIds([`albums:${albumId}`]);
        for (const ct of newChildTracks) {
          await setDoc(doc(db, 'tracks', ct.id), toFirestoreTrack(ct, true));
          markSyncedIds([`tracks:${ct.id}`]);
        }
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.WRITE,
          `albums/${albumId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
    } else if (isLocalOnlySession) {
      setSyncError('Saved on this device only. Sign in with Google to share releases across accounts.');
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
    if (auth.currentUser && auth.currentUser.uid === newPlaylist.creatorId) {
      try {
        await setDoc(doc(db, 'playlists', id), toFirestorePlaylist(newPlaylist));
        markSyncedIds([`playlists:${id}`]);
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.CREATE,
          `playlists/${id}`,
          'Saved locally, but could not sync playlist to other accounts.'
        );
      }
    }
    return id;
  };

  const addTrackToPlaylist = async (playlistId: string, trackId: string) => {
    const targetTrack = tracks.find((t) => t.id === trackId);
    const existing = playlists.find((p) => p.id === playlistId);
    if (!existing || existing.trackIds.includes(trackId)) return;

    const updated: Playlist = {
      ...existing,
      coverUrl: existing.coverUrl || targetTrack?.coverUrl || '',
      coverMediaId: existing.coverMediaId || targetTrack?.coverMediaId,
      trackIds: [...existing.trackIds, trackId],
    };

    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));

    if (auth.currentUser && auth.currentUser.uid === existing.creatorId) {
      try {
        await updateDoc(doc(db, 'playlists', playlistId), {
          trackIds: updated.trackIds.slice(0, 200),
          coverUrl: safeFirestoreUrl(updated.coverUrl),
          ...(updated.coverMediaId ? { coverMediaId: clampStr(updated.coverMediaId, 128) } : {}),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `playlists/${playlistId}`);
      }
    }
  };

  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    const existing = playlists.find((p) => p.id === playlistId);
    if (!existing || !existing.trackIds.includes(trackId)) return;

    const nextTrackIds = existing.trackIds.filter((id) => id !== trackId);
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, trackIds: nextTrackIds } : p))
    );

    if (auth.currentUser && auth.currentUser.uid === existing.creatorId) {
      try {
        await updateDoc(doc(db, 'playlists', playlistId), {
          trackIds: nextTrackIds.slice(0, 200),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `playlists/${playlistId}`);
      }
    }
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
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in was canceled. Click the button again to pick a Google account.');
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setAuthError(
          'Your browser blocked the Google sign-in popup. Allow popups for this site to sync music across accounts, or open a local-only preview below.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not authorized for Google sign-in yet. Add it in Firebase Auth settings, or open a local-only preview below.'
        );
      } else {
        setAuthError('Could not complete Google sign-in. Please check your connection and try again.');
      }
    }
  };

  const continueOfflinePreview = useCallback(() => {
    setAuthError(null);
    const fallbackUser = {
      uid: 'user-google-verified',
      displayName: 'Studio Artist',
      email: 'creator@aetherwave.ai',
      photoURL: null,
      emailVerified: true,
    } as unknown as User;
    setUser(fallbackUser);
  }, []);

  const logout = async () => {
    audioEngine.pause();
    setIsPlaying(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    loadedUserPrefsUidRef.current = null;
    setTracksServerSynced(false);
    setAlbumsServerSynced(false);
    setArtistsServerSynced(false);
    setUserVotes(new Set());
    setFollowedArtistIds(new Set());
    setAuthError(null);
    setSyncError(null);
    setUser(null);
  };

  const canManageContent = useCallback(
    (creatorId: string): boolean => {
      return Boolean(user && creatorId && user.uid === creatorId);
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

      if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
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
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.WRITE,
          `follows/${followDocId}`,
          'Could not sync follow status to the cloud right now.'
        );
      }
    },
    [user, followedArtistIds, followerCounts, artistProfiles, reportFirestoreError]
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

    if (auth.currentUser && auth.currentUser.uid === target.creatorId) {
      try {
        await setDoc(doc(db, 'tracks', trackId), toFirestoreTrack(updatedTrack));
        markSyncedIds([`tracks:${trackId}`]);
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.UPDATE,
          `tracks/${trackId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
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

    if (auth.currentUser && auth.currentUser.uid === target.creatorId) {
      try {
        await setDoc(doc(db, 'albums', albumId), toFirestoreAlbum(updatedAlbum));
        markSyncedIds([`albums:${albumId}`]);
        for (const ct of updatedChildTracks) {
          await setDoc(doc(db, 'tracks', ct.id), toFirestoreTrack(ct));
          markSyncedIds([`tracks:${ct.id}`]);
        }
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.UPDATE,
          `albums/${albumId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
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

    if (auth.currentUser && auth.currentUser.uid === target.creatorId) {
      pendingDeletesRef.current.add(`tracks:${trackId}`);
      if (deletedParentAlbum) {
        pendingDeletesRef.current.add(`albums:${(deletedParentAlbum as Album).id}`);
      }
      try {
        await deleteDoc(doc(db, 'tracks', trackId));
        markSyncedIds([], [`tracks:${trackId}`]);
        if (deletedParentAlbum) {
          const da = deletedParentAlbum as Album;
          await deleteDoc(doc(db, 'albums', da.id));
          markSyncedIds([], [`albums:${da.id}`]);
        } else if (updatedParentAlbum) {
          const ua = updatedParentAlbum as Album;
          await setDoc(doc(db, 'albums', ua.id), toFirestoreAlbum(ua));
          markSyncedIds([`albums:${ua.id}`]);
        }
      } catch (err) {
        pendingDeletesRef.current.delete(`tracks:${trackId}`);
        if (deletedParentAlbum) {
          pendingDeletesRef.current.delete(`albums:${(deletedParentAlbum as Album).id}`);
        }
        reportFirestoreError(
          err,
          OperationType.DELETE,
          `tracks/${trackId}`,
          'Removed locally, but could not delete from the cloud right now.'
        );
      }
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

    if (auth.currentUser && auth.currentUser.uid === target.creatorId) {
      pendingDeletesRef.current.add(`albums:${albumId}`);
      for (const ct of childTracks) pendingDeletesRef.current.add(`tracks:${ct.id}`);
      try {
        await deleteDoc(doc(db, 'albums', albumId));
        const removedKeys = [`albums:${albumId}`];
        for (const ct of childTracks) {
          await deleteDoc(doc(db, 'tracks', ct.id));
          removedKeys.push(`tracks:${ct.id}`);
        }
        markSyncedIds([], removedKeys);
      } catch (err) {
        pendingDeletesRef.current.delete(`albums:${albumId}`);
        for (const ct of childTracks) pendingDeletesRef.current.delete(`tracks:${ct.id}`);
        reportFirestoreError(
          err,
          OperationType.DELETE,
          `albums/${albumId}`,
          'Removed locally, but could not delete from the cloud right now.'
        );
      }
    }
  };

  return (
    <MusicContext.Provider
      value={{
        user,
        authReady,
        authError,
        clearAuthError,
        continueOfflinePreview,
        isLocalOnlySession,
        syncError,
        clearSyncError,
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
