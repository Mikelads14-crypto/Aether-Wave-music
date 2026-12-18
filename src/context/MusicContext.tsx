import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  limit,
  Query,
  QuerySnapshot,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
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
import {
  applyLocalPeriodPlay,
  applyLocalPeriodVote,
  buildFirestorePeriodPlayPatch,
  buildFirestorePeriodVotePatch,
} from '../lib/chartPeriods';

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
  isSyncing: boolean;
  unsyncedOwnedCount: number;
  legacyLocalCount: number;
  syncNow: () => Promise<void>;
  claimAndSyncLegacyLocal: () => Promise<void>;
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
  publishTrackOrAlbum: (
    data: PublishReleaseInput
  ) => Promise<{ primaryTrackId: string; albumId?: string; synced: boolean }>;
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
const STORAGE_KEY_DIRTY_IDS = 'aetherwave_dirty_ids_v1';
const STORAGE_KEY_PREFS = 'aetherwave_prefs_v1';
const STORAGE_KEY_MIGRATED = 'aetherwave_migrated_v4';

const TRACKS_LIMIT = 200;
const ALBUMS_LIMIT = 100;
const ARTISTS_LIMIT = 150;
const PLAYLISTS_LIMIT = 100;
const WAVES_LIMIT = 100;
const FOLLOWS_LIMIT = 200;
const VOTES_LIMIT = 500;
const LEGACY_LOCAL_CREATOR_IDS = new Set(['user-google-verified', 'creator-current', 'current-user']);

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

function sanitizeValue<T>(value: T, forFirestore: boolean): T {
  if (value === undefined) return value;
  if (value === null) return (forFirestore ? undefined : null) as unknown as T;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return (forFirestore ? undefined : 0) as unknown as T;
  }
  if (isBlobUrl(value) || (forFirestore && isDataUrl(value))) return '' as unknown as T;
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeValue(item, forFirestore))
      .filter((item) => item !== undefined && item !== '' && (!forFirestore || item !== null)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (forFirestore && v === null) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      if (isBlobUrl(v) || (forFirestore && isDataUrl(v))) {
        out[k] = '';
      } else {
        const cleaned = sanitizeValue(v, forFirestore);
        if (cleaned !== undefined) out[k] = cleaned;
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

/** Strips `blob:`, `data:`, `null`, `undefined`, and non-finite numbers for Firestore rules safety. */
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

function isGooglePhotoUrl(val: unknown): val is string {
  return typeof val === 'string' && /^https:\/\/lh\d+\.googleusercontent\.com\//i.test(val.trim());
}

function safeHttpUrl(val: unknown, max = 500): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return '';
  return trimmed.length <= max ? trimmed : '';
}

function safeFirestoreUrl(val: unknown, max = 500): string {
  return safeHttpUrl(val, max);
}

function sanitizeAudioModForFirestore(mod: Partial<AudioModSettings> | undefined): AudioModSettings {
  return {
    bassBoost: safeFiniteNum(mod?.bassBoost, 0, 24) ?? defaultAudioMod.bassBoost,
    spatial8D: Boolean(mod?.spatial8D),
    spatialSpeed: safeFiniteNum(mod?.spatialSpeed, 0.05, 5) ?? defaultAudioMod.spatialSpeed,
    lofiTape: Boolean(mod?.lofiTape),
    pitchShift: safeFiniteNum(mod?.pitchShift, -12, 12) ?? defaultAudioMod.pitchShift,
    speedRate: safeFiniteNum(mod?.speedRate, 0.5, 2.0) ?? defaultAudioMod.speedRate,
    reverbWet: safeFiniteNum(mod?.reverbWet, 0, 1) ?? defaultAudioMod.reverbWet,
    eq: {
      sub: safeFiniteNum(mod?.eq?.sub, -24, 24) ?? defaultAudioMod.eq.sub,
      low: safeFiniteNum(mod?.eq?.low, -24, 24) ?? defaultAudioMod.eq.low,
      mid: safeFiniteNum(mod?.eq?.mid, -24, 24) ?? defaultAudioMod.eq.mid,
      highMid: safeFiniteNum(mod?.eq?.highMid, -24, 24) ?? defaultAudioMod.eq.highMid,
      air: safeFiniteNum(mod?.eq?.air, -24, 24) ?? defaultAudioMod.eq.air,
    },
  };
}

function sortByCreatedDesc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return tb - ta;
  });
}

function clampOptId(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.length > 128 ? trimmed.slice(0, 128) : trimmed;
}

function safeFiniteNum(val: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
}

function getFirestoreErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
}

function formatFirestoreReason(error: unknown): string {
  const code = getFirestoreErrorCode(error);
  switch (code) {
    case 'permission-denied':
      return 'permission denied by security rules';
    case 'unauthenticated':
      return 'session expired — please sign in again';
    case 'unavailable':
      return 'network unavailable';
    case 'deadline-exceeded':
      return 'request timed out';
    case 'resource-exhausted':
      return 'cloud quota reached';
    case 'failed-precondition':
      return 'database precondition not met';
    default:
      return code ? code.replace(/-/g, ' ') : '';
  }
}

async function getDocsServerFirst(q: Query<DocumentData>): Promise<QuerySnapshot<DocumentData>> {
  try {
    return await getDocsFromServer(q);
  } catch (err) {
    const code = getFirestoreErrorCode(err);
    if (code === 'unavailable' || code === 'failed-precondition' || code === 'deadline-exceeded') {
      return getDocs(q);
    }
    throw err;
  }
}

async function getDocServerFirst(
  ref: DocumentReference<DocumentData>
): Promise<DocumentSnapshot<DocumentData>> {
  try {
    return await getDocFromServer(ref);
  } catch (err) {
    const code = getFirestoreErrorCode(err);
    if (code === 'unavailable' || code === 'failed-precondition' || code === 'deadline-exceeded') {
      return getDoc(ref);
    }
    throw err;
  }
}

function toFirestoreArtist(
  profile: ArtistProfile,
  fallbackAvatarUrl?: string
): Record<string, unknown> {
  return sanitizeForFirestore({
    id: clampStr(profile.id, 128),
    name: clampStr(profile.name, 100, 'Artist'),
    handle: clampStr(profile.handle || makeHandle(profile.name || 'Artist'), 60),
    avatarUrl: safeFirestoreUrl(profile.avatarUrl) || safeFirestoreUrl(fallbackAvatarUrl),
    avatarMediaId: clampOptId(profile.avatarMediaId),
    headerUrl: safeFirestoreUrl(profile.headerUrl),
    headerMediaId: clampOptId(profile.headerMediaId),
    aboutArtist: clampStr(profile.aboutArtist, 1500),
    genre: profile.genre ? clampStr(profile.genre, 60) : undefined,
    galleryImages: (profile.galleryImages || [])
      .map((u) => safeFirestoreUrl(u))
      .filter(Boolean)
      .slice(0, 12),
    galleryMediaIds: (profile.galleryMediaIds || [])
      .map((id) => clampOptId(id))
      .filter((id): id is string => Boolean(id))
      .slice(0, 12),
    updatedAt: clampStr(profile.updatedAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestoreTrack(
  track: Track,
  forCreate = false,
  fallbackAvatarUrl?: string
): Record<string, unknown> {
  return sanitizeForFirestore({
    id: clampStr(track.id, 128),
    title: clampStr(track.title, 100, 'Untitled Track'),
    artistName: clampStr(track.artistName, 100, 'Artist'),
    artistAvatarUrl: safeFirestoreUrl(track.artistAvatarUrl) || safeFirestoreUrl(fallbackAvatarUrl),
    artistAvatarMediaId: clampOptId(track.artistAvatarMediaId),
    aboutArtist: track.aboutArtist ? clampStr(track.aboutArtist, 1500) : '',
    creatorId: clampStr(track.creatorId, 128),
    releaseType:
      track.releaseType === 'ep' || track.releaseType === 'album' ? track.releaseType : 'single',
    albumId: clampOptId(track.albumId),
    albumTitle: track.albumTitle ? clampStr(track.albumTitle, 100) : undefined,
    discNumber: safeFiniteNum(track.discNumber, 1),
    discTitle: track.discTitle ? clampStr(track.discTitle, 80) : undefined,
    trackNumber: safeFiniteNum(track.trackNumber, 1),
    edition: track.edition ? clampStr(track.edition, 60) : 'Standard',
    isDeluxe: typeof track.isDeluxe === 'boolean' ? track.isDeluxe : undefined,
    isBonusTrack: typeof track.isBonusTrack === 'boolean' ? track.isBonusTrack : undefined,
    coverUrl: safeFirestoreUrl(track.coverUrl),
    coverMediaId: clampOptId(track.coverMediaId),
    galleryImages: track.galleryImages
      ? track.galleryImages.map((u) => safeFirestoreUrl(u)).filter(Boolean).slice(0, 12)
      : undefined,
    galleryMediaIds: track.galleryMediaIds
      ? track.galleryMediaIds
          .map((id) => clampOptId(id))
          .filter((id): id is string => Boolean(id))
          .slice(0, 12)
      : undefined,
    audioUrl: safeFirestoreUrl(track.audioUrl),
    audioMediaId: clampOptId(track.audioMediaId),
    videoUrl: track.videoUrl ? safeFirestoreUrl(track.videoUrl) : undefined,
    videoMediaId: clampOptId(track.videoMediaId),
    videoDuration: safeFiniteNum(track.videoDuration, 0),
    genre: clampStr(track.genre, 60),
    aiTool: clampStr(track.aiTool, 80, 'AI Audio'),
    prompt: clampStr(track.prompt, 1000),
    description: clampStr(track.description, 2000),
    isExplicit: Boolean(track.isExplicit),
    playCount: forCreate ? 0 : Math.max(0, Number(track.playCount) || 0),
    voteCount: forCreate ? 0 : Math.max(0, Number(track.voteCount) || 0),
    duration: Math.max(0, Number(track.duration) || 0),
    scheduledReleaseDate: clampStr(track.scheduledReleaseDate, 60),
    status: track.status === 'scheduled' ? 'scheduled' : 'published',
    createdAt: clampStr(track.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestoreAlbum(
  album: Album,
  forCreate = false,
  fallbackAvatarUrl?: string
): Record<string, unknown> {
  return sanitizeForFirestore({
    id: clampStr(album.id, 128),
    title: clampStr(album.title, 100, 'Untitled Release'),
    artistName: clampStr(album.artistName, 100, 'Artist'),
    artistAvatarUrl: safeFirestoreUrl(album.artistAvatarUrl) || safeFirestoreUrl(fallbackAvatarUrl),
    artistAvatarMediaId: clampOptId(album.artistAvatarMediaId),
    aboutArtist: album.aboutArtist ? clampStr(album.aboutArtist, 1500) : '',
    creatorId: clampStr(album.creatorId, 128),
    releaseType: album.releaseType === 'ep' ? 'ep' : 'album',
    edition: album.edition ? clampStr(album.edition, 60) : 'Standard',
    isDeluxe: typeof album.isDeluxe === 'boolean' ? album.isDeluxe : undefined,
    parentAlbumId: clampOptId(album.parentAlbumId),
    coverUrl: safeFirestoreUrl(album.coverUrl),
    coverMediaId: clampOptId(album.coverMediaId),
    galleryImages: album.galleryImages
      ? album.galleryImages.map((u) => safeFirestoreUrl(u)).filter(Boolean).slice(0, 12)
      : undefined,
    galleryMediaIds: album.galleryMediaIds
      ? album.galleryMediaIds
          .map((id) => clampOptId(id))
          .filter((id): id is string => Boolean(id))
          .slice(0, 12)
      : undefined,
    discs: album.discs
      ? album.discs.slice(0, 50).map((d, idx) => ({
          discNumber: safeFiniteNum(d.discNumber, 1) ?? idx + 1,
          title: d.title ? clampStr(d.title, 80) : undefined,
          coverUrl: safeFirestoreUrl(d.coverUrl) || undefined,
          coverMediaId: clampOptId(d.coverMediaId),
          trackIds: (d.trackIds || [])
            .map((id) => clampOptId(id))
            .filter((id): id is string => Boolean(id))
            .slice(0, 200),
        }))
      : undefined,
    genre: clampStr(album.genre, 60),
    aiTool: clampStr(album.aiTool, 80, 'AI Audio'),
    description: clampStr(album.description, 2000),
    isExplicit: Boolean(album.isExplicit),
    tracksCount: Math.max(0, Number(album.tracksCount) || (album.trackIds || []).length),
    totalPlays: forCreate ? 0 : Math.max(0, Number(album.totalPlays) || 0),
    totalVotes: forCreate ? 0 : Math.max(0, Number(album.totalVotes) || 0),
    trackIds: (album.trackIds || [])
      .map((id) => clampOptId(id))
      .filter((id): id is string => Boolean(id))
      .slice(0, 200),
    scheduledReleaseDate: clampStr(album.scheduledReleaseDate, 60),
    status: album.status === 'scheduled' ? 'scheduled' : 'published',
    createdAt: clampStr(album.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestorePlaylist(playlist: Playlist): Record<string, unknown> {
  return sanitizeForFirestore({
    id: clampStr(playlist.id, 128),
    title: clampStr(playlist.title, 100, 'Untitled Playlist'),
    description: clampStr(playlist.description, 1000),
    creatorId: clampStr(playlist.creatorId, 128),
    creatorName: clampStr(playlist.creatorName, 100, 'Curator'),
    coverUrl: safeFirestoreUrl(playlist.coverUrl),
    coverMediaId: clampOptId(playlist.coverMediaId),
    trackIds: (playlist.trackIds || [])
      .map((id) => clampOptId(id))
      .filter((id): id is string => Boolean(id))
      .slice(0, 200),
    isPublic: Boolean(playlist.isPublic),
    createdAt: clampStr(playlist.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function toFirestoreWave(
  wave: WaveVideo,
  forCreate = false,
  fallbackAvatarUrl?: string
): Record<string, unknown> {
  return sanitizeForFirestore({
    id: clampStr(wave.id, 128),
    trackId: clampStr(wave.trackId, 128),
    trackTitle: clampStr(wave.trackTitle, 100, 'Untitled Track'),
    artistName: clampStr(wave.artistName, 100, 'Artist'),
    artistAvatarUrl: safeFirestoreUrl(wave.artistAvatarUrl) || safeFirestoreUrl(fallbackAvatarUrl),
    artistAvatarMediaId: clampOptId(wave.artistAvatarMediaId),
    creatorId: clampStr(wave.creatorId, 128),
    videoUrl: safeFirestoreUrl(wave.videoUrl),
    videoMediaId: clampOptId(wave.videoMediaId),
    coverUrl: safeFirestoreUrl(wave.coverUrl),
    coverMediaId: clampOptId(wave.coverMediaId),
    duration: safeFiniteNum(wave.duration, 0, 60) ?? 1,
    caption: clampStr(wave.caption, 300),
    likes: forCreate ? 0 : Math.max(0, Number(wave.likes) || 0),
    views: forCreate ? 0 : Math.max(0, Number(wave.views) || 0),
    isExplicit: Boolean(wave.isExplicit),
    createdAt: clampStr(wave.createdAt || new Date().toISOString(), 60),
  }) as Record<string, unknown>;
}

function pickMediaUrl(
  remoteUrl: string | undefined,
  remoteMediaId: string | undefined,
  existingUrl: string | undefined,
  existingMediaId: string | undefined
): string {
  if (remoteUrl && !isBlobUrl(remoteUrl)) {
    if (
      isGooglePhotoUrl(remoteUrl) &&
      remoteMediaId &&
      existingMediaId === remoteMediaId &&
      existingUrl &&
      (isDataUrl(existingUrl) || isBlobUrl(existingUrl))
    ) {
      return existingUrl;
    }
    return remoteUrl;
  }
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

  const [tracks, setTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [waves, setWaves] = useState<WaveVideo[]>([]);
  const [artistProfiles, setArtistProfiles] = useState<Record<string, ArtistProfile>>({});
  const [userVotes, setUserVotes] = useState<Set<string>>(() => new Set());
  const [followedArtistIds, setFollowedArtistIds] = useState<Set<string>>(() => new Set());
  const [followerCounts, setFollowerCounts] = useState<Record<string, number>>({});

  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);

  const activeTrack = tracks.find((t) => t.id === activeTrackId) || null;

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [queue, setQueue] = useState<Track[]>([]);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isExplicitFilterClean, setIsExplicitFilterCleanState] = useState(false);
  const [audioMod, setAudioMod] = useState<AudioModSettings>(() => ({
    ...defaultAudioMod,
    eq: { ...defaultAudioMod.eq },
  }));

  const hasCountedCurrentPlay = useRef(false);
  const playbackErrorTimer = useRef<number | null>(null);
  const [loadedCatalogUid, setLoadedCatalogUid] = useState<string | null>(null);
  const loadedCatalogUidRef = useRef<string | null>(null);
  const [loadedUserPrefsUid, setLoadedUserPrefsUid] = useState<string | null>(null);
  const syncedIdsRef = useRef<Set<string>>(new Set());
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const pendingDeletesRef = useRef<Set<string>>(new Set());
  const autoSyncedUidsRef = useRef<Set<string>>(new Set());
  const photoBackfilledUidsRef = useRef<Set<string>>(new Set());
  const remoteArtistAvatarUrlsRef = useRef<Map<string, string>>(new Map());
  const syncInFlightRef = useRef(false);
  const pendingVoteOpsRef = useRef<Map<string, boolean>>(new Map());
  const pendingFollowOpsRef = useRef<Map<string, boolean>>(new Map());
  const prevAuthUidRef = useRef<string | null>(null);
  const prefsDirtyRef = useRef(false);
  const prefsSaveTimerRef = useRef<number | null>(null);
  const lastVisibilitySyncRef = useRef<number>(Date.now());
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const explicitFilterRef = useRef(isExplicitFilterClean);
  explicitFilterRef.current = isExplicitFilterClean;
  const audioModRef = useRef(audioMod);
  audioModRef.current = audioMod;

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncedIdsVersion, setSyncedIdsVersion] = useState(0);
  const [tracksServerSynced, setTracksServerSynced] = useState(false);
  const [albumsServerSynced, setAlbumsServerSynced] = useState(false);
  const [artistsServerSynced, setArtistsServerSynced] = useState(false);
  const [wavesServerSynced, setWavesServerSynced] = useState(false);
  const [playlistsServerSynced, setPlaylistsServerSynced] = useState(false);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const albumsRef = useRef(albums);
  albumsRef.current = albums;
  const artistProfilesRef = useRef(artistProfiles);
  artistProfilesRef.current = artistProfiles;
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const wavesRef = useRef(waves);
  wavesRef.current = waves;

  const isRealFirebaseUser = Boolean(user && auth.currentUser && auth.currentUser.uid === user.uid);
  const isLocalOnlySession = Boolean(user && !isRealFirebaseUser);

  const persistSyncedIds = useCallback(() => {
    const uid = loadedCatalogUidRef.current;
    if (!uid) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEY_SYNCED_IDS}_${uid}`,
        JSON.stringify(Array.from(syncedIdsRef.current))
      );
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistDirtyIds = useCallback(() => {
    const uid = loadedCatalogUidRef.current;
    if (!uid) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEY_DIRTY_IDS}_${uid}`,
        JSON.stringify(Array.from(dirtyIdsRef.current))
      );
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
      if (changed) {
        persistSyncedIds();
        setSyncedIdsVersion((v) => v + 1);
      }
    },
    [persistSyncedIds]
  );

  const markDirtyIds = useCallback(
    (add: string[], remove: string[] = []) => {
      let changed = false;
      for (const id of add) {
        if (!dirtyIdsRef.current.has(id)) {
          dirtyIdsRef.current.add(id);
          changed = true;
        }
      }
      for (const id of remove) {
        if (dirtyIdsRef.current.delete(id)) {
          changed = true;
        }
      }
      if (changed) {
        persistDirtyIds();
        setSyncedIdsVersion((v) => v + 1);
      }
    },
    [persistDirtyIds]
  );

  const reportFirestoreError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null, userMessage?: string) => {
      const code = getFirestoreErrorCode(error);
      try {
        handleFirestoreError(error, operationType, path);
      } catch {
        // handleFirestoreError already logged structured JSON to console.error
      }
      if (code === 'resource-exhausted') {
        setSyncError('Cloud sync quota is temporarily reached. Changes are saved on this device.');
      } else if (userMessage) {
        const reason = formatFirestoreReason(error);
        const cleanBase = userMessage.replace(/\.$/, '');
        setSyncError(reason ? `${cleanBase} (${reason}).` : userMessage);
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

  // Load UID-scoped localStorage cache (with safe one-time legacy migration) & rehydrate IndexedDB media
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (prefsSaveTimerRef.current) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    prefsDirtyRef.current = false;
    pendingDeletesRef.current.clear();
    remoteArtistAvatarUrlsRef.current.clear();
    lastVisibilitySyncRef.current = Date.now();

    if (!uid) {
      loadedCatalogUidRef.current = null;
      setLoadedCatalogUid(null);
      syncedIdsRef.current = new Set();
      dirtyIdsRef.current = new Set();
      tracksRef.current = [];
      albumsRef.current = [];
      playlistsRef.current = [];
      wavesRef.current = [];
      artistProfilesRef.current = {};
      audioEngine.pause();
      const freshMod = { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };
      audioEngine.setVolume(0.8);
      audioEngine.updateAudioMod(freshMod);
      volumeRef.current = 0.8;
      explicitFilterRef.current = false;
      audioModRef.current = freshMod;
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setTracks([]);
      setAlbums([]);
      setPlaylists([]);
      setWaves([]);
      setArtistProfiles({});
      setFollowerCounts({});
      setActiveTrackId(null);
      setQueue([]);
      setVolumeState(0.8);
      setIsExplicitFilterCleanState(false);
      setAudioMod(freshMod);
      setSyncedIdsVersion((v) => v + 1);
      return;
    }

    let cancelled = false;

    const alreadyMigrated = localStorage.getItem(`${STORAGE_KEY_MIGRATED}_${uid}`) === '1';
    const hasScopedData =
      alreadyMigrated ||
      localStorage.getItem(`${STORAGE_KEY_TRACKS}_${uid}`) !== null ||
      localStorage.getItem(`${STORAGE_KEY_ARTISTS}_${uid}`) !== null ||
      localStorage.getItem(`${STORAGE_KEY_PLAYLISTS}_${uid}`) !== null;

    let storedTracks: Track[];
    let storedAlbums: Album[];
    let storedPlaylists: Playlist[];
    let storedWaves: WaveVideo[];
    let storedArtists: Record<string, ArtistProfile>;
    let storedCounts: Record<string, number>;
    let storedSynced: string[];
    let storedDirty: string[];

    if (hasScopedData) {
      storedTracks = sortByCreatedDesc(
        sanitizeForLocalStorage(safeParse(localStorage.getItem(`${STORAGE_KEY_TRACKS}_${uid}`), []))
      );
      storedAlbums = sortByCreatedDesc(
        sanitizeForLocalStorage(safeParse(localStorage.getItem(`${STORAGE_KEY_ALBUMS}_${uid}`), []))
      );
      storedPlaylists = sortByCreatedDesc(
        sanitizeForLocalStorage(
          safeParse(localStorage.getItem(`${STORAGE_KEY_PLAYLISTS}_${uid}`), [])
        )
      );
      storedWaves = sortByCreatedDesc(
        sanitizeForLocalStorage(safeParse(localStorage.getItem(`${STORAGE_KEY_WAVES}_${uid}`), []))
      );
      storedArtists = sanitizeForLocalStorage(
        safeParse(localStorage.getItem(`${STORAGE_KEY_ARTISTS}_${uid}`), {})
      );
      storedCounts = safeParse<Record<string, number>>(
        localStorage.getItem(`${STORAGE_KEY_FOLLOWER_COUNTS}_${uid}`),
        {}
      );
      storedSynced = safeParse<string[]>(
        localStorage.getItem(`${STORAGE_KEY_SYNCED_IDS}_${uid}`),
        []
      );
      storedDirty = safeParse<string[]>(
        localStorage.getItem(`${STORAGE_KEY_DIRTY_IDS}_${uid}`),
        []
      );
    } else {
      // One-time safe migration from pre-scoped global localStorage:
      // never leak another real Google account's private playlists or unsynced drafts.
      const legacySynced = new Set(
        safeParse<string[]>(localStorage.getItem(STORAGE_KEY_SYNCED_IDS), [])
      );
      const isOwnedOrLegacy = (creatorId?: string) =>
        Boolean(creatorId && (creatorId === uid || LEGACY_LOCAL_CREATOR_IDS.has(creatorId)));

      const rawTracks = sanitizeForLocalStorage(
        safeParse<Track[]>(localStorage.getItem(STORAGE_KEY_TRACKS), INITIAL_TRACKS)
      );
      storedTracks = sortByCreatedDesc(
        rawTracks.filter((t) => isOwnedOrLegacy(t.creatorId) || legacySynced.has(`tracks:${t.id}`))
      );

      const rawAlbums = sanitizeForLocalStorage(
        safeParse<Album[]>(localStorage.getItem(STORAGE_KEY_ALBUMS), INITIAL_ALBUMS)
      );
      storedAlbums = sortByCreatedDesc(
        rawAlbums.filter((a) => isOwnedOrLegacy(a.creatorId) || legacySynced.has(`albums:${a.id}`))
      );

      const rawPlaylists = sanitizeForLocalStorage(
        safeParse<Playlist[]>(localStorage.getItem(STORAGE_KEY_PLAYLISTS), INITIAL_PLAYLISTS)
      );
      storedPlaylists = sortByCreatedDesc(
        rawPlaylists.filter(
          (p) =>
            isOwnedOrLegacy(p.creatorId) ||
            (Boolean(p.isPublic) && legacySynced.has(`playlists:${p.id}`))
        )
      );

      const rawWaves = sanitizeForLocalStorage(
        safeParse<WaveVideo[]>(localStorage.getItem(STORAGE_KEY_WAVES), [])
      );
      storedWaves = sortByCreatedDesc(
        rawWaves.filter((w) => isOwnedOrLegacy(w.creatorId) || legacySynced.has(`waves:${w.id}`))
      );

      const rawArtists = sanitizeForLocalStorage(
        safeParse<Record<string, ArtistProfile>>(localStorage.getItem(STORAGE_KEY_ARTISTS), {})
      );
      storedArtists = {};
      for (const [id, prof] of Object.entries(rawArtists)) {
        if (isOwnedOrLegacy(id) || legacySynced.has(`artists:${id}`)) {
          storedArtists[id] = prof;
        }
      }

      storedCounts = safeParse<Record<string, number>>(
        localStorage.getItem(STORAGE_KEY_FOLLOWER_COUNTS),
        {}
      );
      const migratedKeys = new Set<string>([
        ...storedTracks.map((t) => `tracks:${t.id}`),
        ...storedAlbums.map((a) => `albums:${a.id}`),
        ...storedPlaylists.map((p) => `playlists:${p.id}`),
        ...storedWaves.map((w) => `waves:${w.id}`),
        ...Object.keys(storedArtists).map((id) => `artists:${id}`),
      ]);
      storedSynced = Array.from(legacySynced).filter((k) => migratedKeys.has(k));
      storedDirty = [];
      try {
        localStorage.setItem(`${STORAGE_KEY_MIGRATED}_${uid}`, '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const storedPrefs = safeParse<{
      isExplicitFilterClean?: boolean;
      volume?: number;
      audioMod?: Partial<AudioModSettings>;
    }>(localStorage.getItem(`${STORAGE_KEY_PREFS}_${uid}`), {});
    const initClean = Boolean(storedPrefs.isExplicitFilterClean);
    const initVol =
      typeof storedPrefs.volume === 'number' && Number.isFinite(storedPrefs.volume)
        ? Math.max(0, Math.min(1, storedPrefs.volume))
        : 0.8;
    const initMod = storedPrefs.audioMod
      ? sanitizeAudioModForFirestore(storedPrefs.audioMod)
      : { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };

    audioEngine.pause();
    audioEngine.setVolume(initVol);
    audioEngine.updateAudioMod(initMod);
    volumeRef.current = initVol;
    explicitFilterRef.current = initClean;
    audioModRef.current = initMod;

    syncedIdsRef.current = new Set(storedSynced);
    dirtyIdsRef.current = new Set(storedDirty);
    tracksRef.current = storedTracks;
    albumsRef.current = storedAlbums;
    playlistsRef.current = storedPlaylists;
    wavesRef.current = storedWaves;
    artistProfilesRef.current = storedArtists;
    loadedCatalogUidRef.current = uid;

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setTracks(storedTracks);
    setAlbums(storedAlbums);
    setPlaylists(storedPlaylists);
    setWaves(storedWaves);
    setArtistProfiles(storedArtists);
    setFollowerCounts(storedCounts);
    setActiveTrackId(storedTracks.length > 0 ? storedTracks[0].id : null);
    setQueue([]);
    setIsExplicitFilterCleanState(initClean);
    setVolumeState(initVol);
    setAudioMod(initMod);
    setSyncedIdsVersion((v) => v + 1);
    setLoadedCatalogUid(uid);

    const resolveSingle = async (
      current?: string,
      mediaId?: string,
      preferLocalOverGoogle = false
    ): Promise<string> => {
      const keepCurrent =
        current && !isBlobUrl(current) && !(preferLocalOverGoogle && isGooglePhotoUrl(current));
      if (keepCurrent) return current;
      if (mediaId) {
        const localUrl = await getMediaBlobUrl(mediaId);
        if (localUrl) return localUrl;
      }
      return current && !isBlobUrl(current) ? current : '';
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
      const hydratedTracks = await Promise.all(
        storedTracks.map(async (t) => {
          const [audioUrl, coverUrl, artistAvatarUrl, videoUrl, galleryImages] = await Promise.all([
            resolveSingle(t.audioUrl, t.audioMediaId),
            resolveSingle(t.coverUrl, t.coverMediaId),
            resolveSingle(t.artistAvatarUrl, t.artistAvatarMediaId, true),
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
            resolveSingle(a.artistAvatarUrl, a.artistAvatarMediaId, true),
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
          const [videoUrl, coverUrl, artistAvatarUrl] = await Promise.all([
            resolveSingle(w.videoUrl, w.videoMediaId),
            resolveSingle(w.coverUrl, w.coverMediaId),
            resolveSingle(w.artistAvatarUrl, w.artistAvatarMediaId, true),
          ]);
          return { id: w.id, videoUrl, coverUrl, artistAvatarUrl };
        })
      );

      const hydratedArtists = await Promise.all(
        Object.entries(storedArtists).map(async ([id, prof]) => {
          const [avatarUrl, headerUrl, galleryImages] = await Promise.all([
            resolveSingle(prof.avatarUrl, prof.avatarMediaId, true),
            resolveSingle(prof.headerUrl, prof.headerMediaId),
            resolveGallery(prof.galleryImages, prof.galleryMediaIds),
          ]);
          return [id, { avatarUrl, headerUrl, galleryImages }] as const;
        })
      );

      if (cancelled || loadedCatalogUidRef.current !== uid) return;

      const mergeAvatar = (cur: string | undefined, next: string): string => {
        if (!next) return cur || '';
        if (!cur || (isGooglePhotoUrl(cur) && (isDataUrl(next) || isBlobUrl(next)))) return next;
        return cur;
      };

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
              artistAvatarUrl: mergeAvatar(t.artistAvatarUrl, h.artistAvatarUrl),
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
              artistAvatarUrl: mergeAvatar(a.artistAvatarUrl, h.artistAvatarUrl),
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
              ? {
                  ...w,
                  videoUrl: w.videoUrl || h.videoUrl,
                  coverUrl: w.coverUrl || h.coverUrl,
                  artistAvatarUrl: mergeAvatar(w.artistAvatarUrl, h.artistAvatarUrl),
                }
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
              avatarUrl: mergeAvatar(prof.avatarUrl, h.avatarUrl),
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
  }, [user?.uid]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      const nextUid = currentUser?.uid ?? null;
      if (nextUid !== prevAuthUidRef.current) {
        prevAuthUidRef.current = nextUid;
        setTracksServerSynced(false);
        setAlbumsServerSynced(false);
        setArtistsServerSynced(false);
        setWavesServerSynced(false);
        setPlaylistsServerSynced(false);
        setSyncError(null);
      }
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setAuthError(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const applyFollowsSnapshot = useCallback((snap: QuerySnapshot<DocumentData>) => {
    const fromServer = !snap.metadata.fromCache;
    const isAuthoritative = fromServer && snap.docs.length < FOLLOWS_LIMIT;
    const remoteIds = new Set<string>();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.artistId === 'string' && data.artistId) {
        remoteIds.add(data.artistId);
      }
    });
    setFollowedArtistIds((prev) => {
      const next = isAuthoritative ? new Set<string>(remoteIds) : new Set<string>(prev);
      if (!isAuthoritative) {
        remoteIds.forEach((id) => next.add(id));
      }
      pendingFollowOpsRef.current.forEach((desired, artistId) => {
        if (desired) next.add(artistId);
        else next.delete(artistId);
      });
      return next;
    });
  }, []);

  const applyVotesSnapshot = useCallback((snap: QuerySnapshot<DocumentData>) => {
    const fromServer = !snap.metadata.fromCache;
    const isAuthoritative = fromServer && snap.docs.length < VOTES_LIMIT;
    const remoteIds = new Set<string>();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.trackId === 'string' && data.trackId) {
        remoteIds.add(data.trackId);
      }
    });
    setUserVotes((prev) => {
      const next = isAuthoritative ? new Set<string>(remoteIds) : new Set<string>(prev);
      if (!isAuthoritative) {
        remoteIds.forEach((id) => next.add(id));
      }
      pendingVoteOpsRef.current.forEach((desired, trackId) => {
        if (desired) next.add(trackId);
        else next.delete(trackId);
      });
      return next;
    });
  }, []);

  const applyRemoteUserPrefs = useCallback((raw: Record<string, unknown> | undefined) => {
    if (!raw || prefsDirtyRef.current) return;
    if (typeof raw.isExplicitFilterClean === 'boolean') {
      explicitFilterRef.current = raw.isExplicitFilterClean;
      setIsExplicitFilterCleanState(raw.isExplicitFilterClean);
    }
    if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) {
      const clampedVol = Math.max(0, Math.min(1, raw.volume));
      volumeRef.current = clampedVol;
      setVolumeState(clampedVol);
      audioEngine.setVolume(clampedVol);
    }
    if (raw.audioMod && typeof raw.audioMod === 'object') {
      const sanitized = sanitizeAudioModForFirestore(raw.audioMod as Partial<AudioModSettings>);
      audioModRef.current = sanitized;
      setAudioMod(sanitized);
      audioEngine.updateAudioMod(sanitized);
    }
  }, []);

  const flushUserPrefsToCloud = useCallback(
    async (uid: string) => {
      if (prefsSaveTimerRef.current) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
      if (!auth.currentUser || auth.currentUser.uid !== uid || !prefsDirtyRef.current) return;
      const payload = {
        isExplicitFilterClean: Boolean(explicitFilterRef.current),
        volume: Math.max(0, Math.min(1, Number(volumeRef.current) || 0)),
        audioMod: sanitizeAudioModForFirestore(audioModRef.current),
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'users', uid), payload, { merge: true });
        if (auth.currentUser?.uid === uid) {
          prefsDirtyRef.current = false;
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    },
    [reportFirestoreError]
  );

  const scheduleUserPrefsSave = useCallback(() => {
    const uid = auth.currentUser?.uid;
    if (!uid || loadedCatalogUidRef.current !== uid) return;
    prefsDirtyRef.current = true;
    if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
    prefsSaveTimerRef.current = window.setTimeout(() => {
      prefsSaveTimerRef.current = null;
      void flushUserPrefsToCloud(uid);
    }, 1200);
  }, [flushUserPrefsToCloud]);

  // Load & live-sync per-user scoped votes, follows, and playback preferences across devices
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) {
      setLoadedUserPrefsUid(null);
      setUserVotes(new Set());
      setFollowedArtistIds(new Set());
      return;
    }

    const storedVotes = safeParse<string[]>(localStorage.getItem(`${STORAGE_KEY_VOTES}_${uid}`), []);
    const storedFollows = safeParse<string[]>(
      localStorage.getItem(`${STORAGE_KEY_FOLLOWS}_${uid}`),
      []
    );
    setUserVotes(new Set(storedVotes));
    setFollowedArtistIds(new Set(storedFollows));
    setLoadedUserPrefsUid(uid);

    if (!isRealFirebaseUser) return;

    const followsQuery = query(
      collection(db, 'follows'),
      where('followerId', '==', uid),
      limit(FOLLOWS_LIMIT)
    );
    const unsubFollows = onSnapshot(
      followsQuery,
      (snap) => applyFollowsSnapshot(snap),
      (err) => reportFirestoreError(err, OperationType.LIST, 'follows')
    );

    const votesQuery = query(
      collection(db, 'votes'),
      where('userId', '==', uid),
      limit(VOTES_LIMIT)
    );
    const unsubVotes = onSnapshot(
      votesQuery,
      (snap) => applyVotesSnapshot(snap),
      (err) => reportFirestoreError(err, OperationType.LIST, 'votes')
    );

    const unsubPrefs = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          applyRemoteUserPrefs(snap.data() as Record<string, unknown>);
        }
      },
      (err) => reportFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    return () => {
      unsubFollows();
      unsubVotes();
      unsubPrefs();
    };
  }, [
    user?.uid,
    isRealFirebaseUser,
    applyFollowsSnapshot,
    applyVotesSnapshot,
    applyRemoteUserPrefs,
    reportFirestoreError,
  ]);

  const applyWavesSnapshot = useCallback(
    (snap: QuerySnapshot<DocumentData>, isCancelled: () => boolean) => {
      if (isCancelled()) return;
      const fromServer = !snap.metadata.fromCache;
      const canPruneDeleted = fromServer && snap.docs.length < WAVES_LIMIT;
      const remoteMap = new Map<string, WaveVideo>();
      const serverSyncedKeys: string[] = [];

      snap.forEach((docSnap) => {
        const key = `waves:${docSnap.id}`;
        if (pendingDeletesRef.current.has(key)) return;
        const raw = docSnap.data() as Partial<WaveVideo>;
        remoteMap.set(docSnap.id, {
          ...(raw as WaveVideo),
          id: docSnap.id,
          trackId: raw.trackId || '',
          trackTitle: raw.trackTitle || 'Untitled Track',
          artistName: raw.artistName || 'Artist',
          caption: raw.caption || '',
          videoUrl: raw.videoUrl || '',
          coverUrl: raw.coverUrl || '',
          duration: Math.max(0, Math.min(60, Number(raw.duration) || 1)),
          likes: Math.max(0, Number(raw.likes) || 0),
          views: Math.max(0, Number(raw.views) || 0),
          isExplicit: Boolean(raw.isExplicit),
          createdAt: raw.createdAt || '',
        });
        if (fromServer && !docSnap.metadata.hasPendingWrites) {
          serverSyncedKeys.push(key);
        }
      });

      const toRemoveKeys: string[] = [];
      if (canPruneDeleted) {
        for (const key of Array.from(pendingDeletesRef.current)) {
          if (key.startsWith('waves:')) {
            const id = key.slice('waves:'.length);
            if (!snap.docs.some((d) => d.id === id)) {
              pendingDeletesRef.current.delete(key);
              toRemoveKeys.push(key);
            }
          }
        }
      }

      const needsIdb: WaveVideo[] = [];
      const currentMap = new Map(wavesRef.current.map((w) => [w.id, w]));
      for (const [id, remote] of remoteMap.entries()) {
        const existing = currentMap.get(id);
        const videoUrl = pickMediaUrl(
          remote.videoUrl,
          remote.videoMediaId,
          existing?.videoUrl,
          existing?.videoMediaId
        );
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
        if (
          (!videoUrl && remote.videoMediaId) ||
          (!coverUrl && remote.coverMediaId) ||
          ((!artistAvatarUrl || isGooglePhotoUrl(artistAvatarUrl)) && remote.artistAvatarMediaId)
        ) {
          needsIdb.push({ ...existing, ...remote, id, videoUrl, coverUrl, artistAvatarUrl });
        }
      }
      if (canPruneDeleted) {
        for (const existing of wavesRef.current) {
          if (remoteMap.has(existing.id)) continue;
          const key = `waves:${existing.id}`;
          if (syncedIdsRef.current.has(key)) toRemoveKeys.push(key);
        }
      }

      setWaves((prev) => {
        const prevMap = new Map(prev.map((w) => [w.id, w]));
        const merged: WaveVideo[] = [];
        for (const [id, remote] of remoteMap.entries()) {
          const existing = prevMap.get(id);
          if (existing && dirtyIdsRef.current.has(`waves:${id}`)) {
            merged.push({
              ...existing,
              likes: Math.max(0, Number(remote.likes ?? existing.likes ?? 0)),
              views: Math.max(0, Number(remote.views ?? existing.views ?? 0)),
            });
            continue;
          }
          merged.push({
            ...existing,
            ...remote,
            id,
            videoUrl: pickMediaUrl(
              remote.videoUrl,
              remote.videoMediaId,
              existing?.videoUrl,
              existing?.videoMediaId
            ),
            coverUrl: pickMediaUrl(
              remote.coverUrl,
              remote.coverMediaId,
              existing?.coverUrl,
              existing?.coverMediaId
            ),
            artistAvatarUrl: pickMediaUrl(
              remote.artistAvatarUrl,
              remote.artistAvatarMediaId,
              existing?.artistAvatarUrl,
              existing?.artistAvatarMediaId
            ),
            likes: Math.max(0, Number(remote.likes ?? existing?.likes ?? 0)),
            views: Math.max(0, Number(remote.views ?? existing?.views ?? 0)),
          });
        }
        for (const existing of prev) {
          if (remoteMap.has(existing.id)) continue;
          const key = `waves:${existing.id}`;
          if (pendingDeletesRef.current.has(key)) continue;
          if (canPruneDeleted && syncedIdsRef.current.has(key)) continue;
          merged.push(existing);
        }
        return sortByCreatedDesc(merged);
      });

      if (serverSyncedKeys.length > 0 || toRemoveKeys.length > 0) {
        markSyncedIds(serverSyncedKeys, toRemoveKeys);
      }
      if (fromServer) setWavesServerSynced(true);

      if (needsIdb.length > 0) {
        void Promise.all(
          needsIdb.map(async (w) => ({
            id: w.id,
            videoUrl: !w.videoUrl && w.videoMediaId ? await getMediaBlobUrl(w.videoMediaId) : '',
            coverUrl: !w.coverUrl && w.coverMediaId ? await getMediaBlobUrl(w.coverMediaId) : '',
            artistAvatarUrl:
              (!w.artistAvatarUrl || isGooglePhotoUrl(w.artistAvatarUrl)) && w.artistAvatarMediaId
                ? await getMediaBlobUrl(w.artistAvatarMediaId)
                : '',
          }))
        ).then((resolved) => {
          if (isCancelled()) return;
          const patchMap = new Map(
            resolved
              .filter((r) => r.videoUrl || r.coverUrl || r.artistAvatarUrl)
              .map((r) => [r.id, r])
          );
          if (patchMap.size === 0) return;
          setWaves((prev) =>
            prev.map((w) => {
              const p = patchMap.get(w.id);
              return p
                ? {
                    ...w,
                    videoUrl: w.videoUrl || p.videoUrl,
                    coverUrl: w.coverUrl || p.coverUrl,
                    artistAvatarUrl:
                      p.artistAvatarUrl &&
                      (!w.artistAvatarUrl || isGooglePhotoUrl(w.artistAvatarUrl))
                        ? p.artistAvatarUrl
                        : w.artistAvatarUrl,
                  }
                : w;
            })
          );
        });
      }
    },
    [markSyncedIds]
  );

  // Real-time Firestore catalog sync (tracks, albums, artists, playlists, waves)
  useEffect(() => {
    if (!authReady || !user?.uid || loadedCatalogUid !== user.uid) return;
    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const uid = user.uid;
    const hasRealAuth = isRealFirebaseUser;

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
              ((!artistAvatarUrl || isGooglePhotoUrl(artistAvatarUrl)) && remote.artistAvatarMediaId) ||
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
              if (existing && dirtyIdsRef.current.has(`tracks:${id}`)) {
                merged.push({
                  ...existing,
                  playCount: Math.max(0, Number(remote.playCount ?? existing.playCount ?? 0)),
                  voteCount: Math.max(0, Number(remote.voteCount ?? existing.voteCount ?? 0)),
                  dayKey: remote.dayKey ?? existing.dayKey,
                  dayPlays: remote.dayPlays ?? existing.dayPlays,
                  dayVotes: remote.dayVotes ?? existing.dayVotes,
                  weekKey: remote.weekKey ?? existing.weekKey,
                  weekPlays: remote.weekPlays ?? existing.weekPlays,
                  weekVotes: remote.weekVotes ?? existing.weekVotes,
                  monthKey: remote.monthKey ?? existing.monthKey,
                  monthPlays: remote.monthPlays ?? existing.monthPlays,
                  monthVotes: remote.monthVotes ?? existing.monthVotes,
                });
                continue;
              }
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
                  (!t.artistAvatarUrl || isGooglePhotoUrl(t.artistAvatarUrl)) &&
                  t.artistAvatarMediaId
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
                    artistAvatarUrl:
                      p.artistAvatarUrl &&
                      (!t.artistAvatarUrl || isGooglePhotoUrl(t.artistAvatarUrl))
                        ? p.artistAvatarUrl
                        : t.artistAvatarUrl,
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
              ((!artistAvatarUrl || isGooglePhotoUrl(artistAvatarUrl)) && remote.artistAvatarMediaId) ||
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
              if (existing && dirtyIdsRef.current.has(`albums:${id}`)) {
                merged.push({
                  ...existing,
                  totalPlays: Math.max(0, Number(remote.totalPlays ?? existing.totalPlays ?? 0)),
                  totalVotes: Math.max(0, Number(remote.totalVotes ?? existing.totalVotes ?? 0)),
                });
                continue;
              }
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
                  (!a.artistAvatarUrl || isGooglePhotoUrl(a.artistAvatarUrl)) &&
                  a.artistAvatarMediaId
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
                    artistAvatarUrl:
                      p.artistAvatarUrl &&
                      (!a.artistAvatarUrl || isGooglePhotoUrl(a.artistAvatarUrl))
                        ? p.artistAvatarUrl
                        : a.artistAvatarUrl,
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
          const canPruneDeleted = fromServer && snap.docs.length < ARTISTS_LIMIT;
          const serverSyncedKeys: string[] = [];
          const toRemoveKeys: string[] = [];
          const countUpdates: Record<string, number> = {};
          const needsIdb: ArtistProfile[] = [];
          const remoteEntries: [string, ArtistProfile][] = [];
          const remoteIds = new Set<string>();

          snap.forEach((docSnap) => {
            const raw = docSnap.data() as Partial<ArtistProfile>;
            remoteIds.add(docSnap.id);
            if (fromServer) {
              remoteArtistAvatarUrlsRef.current.set(docSnap.id, safeFirestoreUrl(raw.avatarUrl));
            }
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
          if (canPruneDeleted) {
            for (const id of Object.keys(currentArtists)) {
              if (remoteIds.has(id)) continue;
              const key = `artists:${id}`;
              if (syncedIdsRef.current.has(key) && !dirtyIdsRef.current.has(key)) {
                toRemoveKeys.push(key);
              }
            }
          }

          for (const [id, remote] of remoteEntries) {
            const existing = currentArtists[id];
            if (existing && dirtyIdsRef.current.has(`artists:${id}`)) continue;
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
              ((!avatarUrl || isGooglePhotoUrl(avatarUrl)) && remote.avatarMediaId) ||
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
              if (existing && dirtyIdsRef.current.has(`artists:${id}`)) {
                next[id] = {
                  ...existing,
                  followerCount:
                    typeof remote.followerCount === 'number'
                      ? Math.max(0, remote.followerCount)
                      : existing.followerCount,
                };
                continue;
              }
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
            if (canPruneDeleted) {
              for (const id of Object.keys(next)) {
                if (remoteIds.has(id)) continue;
                const key = `artists:${id}`;
                if (syncedIdsRef.current.has(key) && !dirtyIdsRef.current.has(key)) {
                  delete next[id];
                }
              }
            }
            return next;
          });

          if (Object.keys(countUpdates).length > 0) {
            setFollowerCounts((prev) => ({ ...prev, ...countUpdates }));
          }
          if (serverSyncedKeys.length > 0 || toRemoveKeys.length > 0) {
            markSyncedIds(serverSyncedKeys, toRemoveKeys);
          }
          if (fromServer) setArtistsServerSynced(true);

          if (needsIdb.length > 0) {
            void Promise.all(
              needsIdb.map(async (prof) => ({
                id: prof.id,
                avatarUrl:
                  (!prof.avatarUrl || isGooglePhotoUrl(prof.avatarUrl)) && prof.avatarMediaId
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
                    avatarUrl:
                      p.avatarUrl && (!cur.avatarUrl || isGooglePhotoUrl(cur.avatarUrl))
                        ? p.avatarUrl
                        : cur.avatarUrl,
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
          if (existing && dirtyIdsRef.current.has(`playlists:${id}`)) {
            merged.push(existing);
            continue;
          }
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
      if (publicFromServer && ownFromServer) setPlaylistsServerSynced(true);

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

    // 5. Waves (short-form Song Wave videos)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'waves'), limit(WAVES_LIMIT)),
        (snap) => applyWavesSnapshot(snap, () => cancelled),
        (err) => reportFirestoreError(err, OperationType.LIST, 'waves')
      )
    );

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [
    authReady,
    user?.uid,
    loadedCatalogUid,
    isRealFirebaseUser,
    markSyncedIds,
    applyWavesSnapshot,
    reportFirestoreError,
  ]);

  const pushUnsyncedOwnedItems = useCallback(
    async (uid: string): Promise<{ failed: number; firstError: unknown }> => {
      if (!auth.currentUser || auth.currentUser.uid !== uid) {
        return { failed: 0, firstError: null };
      }
      const fallbackPhoto = auth.currentUser.photoURL || undefined;
      let failed = 0;
      let firstError: unknown = null;
      const recordFail = (err: unknown) => {
        failed += 1;
        if (!firstError) firstError = err;
      };

      const artistKey = `artists:${uid}`;
      const myProfile = artistProfilesRef.current[uid];
      if (
        myProfile &&
        (!syncedIdsRef.current.has(artistKey) || dirtyIdsRef.current.has(artistKey))
      ) {
        try {
          await setDoc(doc(db, 'artists', uid), toFirestoreArtist(myProfile, fallbackPhoto), {
            merge: true,
          });
          markSyncedIds([artistKey]);
          markDirtyIds([], [artistKey]);
        } catch (err) {
          markDirtyIds([artistKey]);
          reportFirestoreError(err, OperationType.WRITE, `artists/${uid}`);
          recordFail(err);
        }
      }

      const pendingAlbums = albumsRef.current.filter((a) => {
        const k = `albums:${a.id}`;
        return (
          a.creatorId === uid &&
          !pendingDeletesRef.current.has(k) &&
          (!syncedIdsRef.current.has(k) || dirtyIdsRef.current.has(k))
        );
      });
      for (const alb of pendingAlbums) {
        const k = `albums:${alb.id}`;
        const alreadySynced = syncedIdsRef.current.has(k);
        try {
          if (alreadySynced) {
            const payload = toFirestoreAlbum(alb, false, fallbackPhoto);
            delete payload.totalPlays;
            delete payload.totalVotes;
            await updateDoc(doc(db, 'albums', alb.id), payload);
          } else {
            await setDoc(doc(db, 'albums', alb.id), toFirestoreAlbum(alb, true, fallbackPhoto));
            markSyncedIds([k]);
          }
          markDirtyIds([], [k]);
        } catch (err) {
          if (alreadySynced) markDirtyIds([k]);
          reportFirestoreError(
            err,
            alreadySynced ? OperationType.UPDATE : OperationType.CREATE,
            `albums/${alb.id}`
          );
          recordFail(err);
        }
      }

      const pendingTracks = tracksRef.current.filter((t) => {
        const k = `tracks:${t.id}`;
        return (
          t.creatorId === uid &&
          !pendingDeletesRef.current.has(k) &&
          (!syncedIdsRef.current.has(k) || dirtyIdsRef.current.has(k))
        );
      });
      for (const tr of pendingTracks) {
        const k = `tracks:${tr.id}`;
        const alreadySynced = syncedIdsRef.current.has(k);
        try {
          if (alreadySynced) {
            const payload = toFirestoreTrack(tr, false, fallbackPhoto);
            delete payload.playCount;
            delete payload.voteCount;
            await updateDoc(doc(db, 'tracks', tr.id), payload);
          } else {
            await setDoc(doc(db, 'tracks', tr.id), toFirestoreTrack(tr, true, fallbackPhoto));
            markSyncedIds([k]);
          }
          markDirtyIds([], [k]);
        } catch (err) {
          if (alreadySynced) markDirtyIds([k]);
          reportFirestoreError(
            err,
            alreadySynced ? OperationType.UPDATE : OperationType.CREATE,
            `tracks/${tr.id}`
          );
          recordFail(err);
        }
      }

      const pendingWaves = wavesRef.current.filter((w) => {
        const k = `waves:${w.id}`;
        return (
          w.creatorId === uid &&
          !pendingDeletesRef.current.has(k) &&
          (!syncedIdsRef.current.has(k) || dirtyIdsRef.current.has(k))
        );
      });
      for (const w of pendingWaves) {
        const k = `waves:${w.id}`;
        const alreadySynced = syncedIdsRef.current.has(k);
        try {
          if (alreadySynced) {
            const payload = toFirestoreWave(w, false, fallbackPhoto);
            delete payload.likes;
            delete payload.views;
            await updateDoc(doc(db, 'waves', w.id), payload);
          } else {
            await setDoc(doc(db, 'waves', w.id), toFirestoreWave(w, true, fallbackPhoto));
            markSyncedIds([k]);
          }
          markDirtyIds([], [k]);
        } catch (err) {
          if (alreadySynced) markDirtyIds([k]);
          reportFirestoreError(
            err,
            alreadySynced ? OperationType.UPDATE : OperationType.CREATE,
            `waves/${w.id}`
          );
          recordFail(err);
        }
      }

      const pendingPlaylists = playlistsRef.current.filter((p) => {
        const k = `playlists:${p.id}`;
        return (
          p.creatorId === uid &&
          !pendingDeletesRef.current.has(k) &&
          (!syncedIdsRef.current.has(k) || dirtyIdsRef.current.has(k))
        );
      });
      for (const pl of pendingPlaylists) {
        const k = `playlists:${pl.id}`;
        const alreadySynced = syncedIdsRef.current.has(k);
        try {
          if (alreadySynced) {
            await updateDoc(doc(db, 'playlists', pl.id), toFirestorePlaylist(pl));
          } else {
            await setDoc(doc(db, 'playlists', pl.id), toFirestorePlaylist(pl));
            markSyncedIds([k]);
          }
          markDirtyIds([], [k]);
        } catch (err) {
          if (alreadySynced) markDirtyIds([k]);
          reportFirestoreError(
            err,
            alreadySynced ? OperationType.UPDATE : OperationType.CREATE,
            `playlists/${pl.id}`
          );
          recordFail(err);
        }
      }

      if (prefsDirtyRef.current) {
        await flushUserPrefsToCloud(uid);
      }

      return { failed, firstError };
    },
    [markSyncedIds, markDirtyIds, flushUserPrefsToCloud, reportFirestoreError]
  );

  // Full pull + push sync callable on demand or on reconnect
  const syncNow = useCallback(async () => {
    if (syncInFlightRef.current) return;
    if (!auth.currentUser || !user || auth.currentUser.uid !== user.uid) return;
    const uid = user.uid;
    syncInFlightRef.current = true;
    setIsSyncing(true);

    let pullError: unknown = null;
    try {
      const [
        tracksRes,
        albumsRes,
        artistsRes,
        wavesRes,
        pubPlaylistsRes,
        ownPlaylistsRes,
        followsRes,
        votesRes,
        prefsRes,
      ] = await Promise.allSettled([
        getDocsServerFirst(query(collection(db, 'tracks'), limit(TRACKS_LIMIT))),
        getDocsServerFirst(query(collection(db, 'albums'), limit(ALBUMS_LIMIT))),
        getDocsServerFirst(query(collection(db, 'artists'), limit(ARTISTS_LIMIT))),
        getDocsServerFirst(query(collection(db, 'waves'), limit(WAVES_LIMIT))),
        getDocsServerFirst(
          query(collection(db, 'playlists'), where('isPublic', '==', true), limit(PLAYLISTS_LIMIT))
        ),
        getDocsServerFirst(
          query(collection(db, 'playlists'), where('creatorId', '==', uid), limit(PLAYLISTS_LIMIT))
        ),
        getDocsServerFirst(
          query(collection(db, 'follows'), where('followerId', '==', uid), limit(FOLLOWS_LIMIT))
        ),
        getDocsServerFirst(
          query(collection(db, 'votes'), where('userId', '==', uid), limit(VOTES_LIMIT))
        ),
        getDocServerFirst(doc(db, 'users', uid)),
      ]);

      if (loadedCatalogUidRef.current !== uid || auth.currentUser?.uid !== uid) return;

      const addedKeys: string[] = [];
      const removedKeys: string[] = [];

      if (tracksRes.status === 'fulfilled') {
        const snap = tracksRes.value;
        const fromServer = !snap.metadata.fromCache;
        const canPrune = fromServer && snap.docs.length < TRACKS_LIMIT;
        const remoteMap = new Map<string, Track>();
        snap.forEach((d) => {
          const key = `tracks:${d.id}`;
          if (pendingDeletesRef.current.has(key)) return;
          const raw = d.data() as Partial<Track>;
          remoteMap.set(d.id, {
            ...(raw as Track),
            id: d.id,
            title: raw.title || 'Untitled Track',
            artistName: raw.artistName || 'Artist',
            genre: raw.genre || '',
            aiTool: raw.aiTool || 'AI Audio',
            prompt: raw.prompt || '',
            description: raw.description || '',
            createdAt: raw.createdAt || '',
          });
          if (fromServer) addedKeys.push(key);
        });
        if (canPrune) {
          for (const ex of tracksRef.current) {
            if (remoteMap.has(ex.id)) continue;
            const key = `tracks:${ex.id}`;
            if (syncedIdsRef.current.has(key) && !pendingDeletesRef.current.has(key)) {
              removedKeys.push(key);
            }
          }
        }
        setTracks((prev) => {
          const prevMap = new Map(prev.map((t) => [t.id, t]));
          const merged: Track[] = [];
          for (const [id, remote] of remoteMap.entries()) {
            const ex = prevMap.get(id);
            if (ex && dirtyIdsRef.current.has(`tracks:${id}`)) {
              merged.push({
                ...ex,
                playCount: Math.max(0, Number(remote.playCount ?? ex.playCount ?? 0)),
                voteCount: Math.max(0, Number(remote.voteCount ?? ex.voteCount ?? 0)),
                dayKey: remote.dayKey ?? ex.dayKey,
                dayPlays: remote.dayPlays ?? ex.dayPlays,
                dayVotes: remote.dayVotes ?? ex.dayVotes,
                weekKey: remote.weekKey ?? ex.weekKey,
                weekPlays: remote.weekPlays ?? ex.weekPlays,
                weekVotes: remote.weekVotes ?? ex.weekVotes,
                monthKey: remote.monthKey ?? ex.monthKey,
                monthPlays: remote.monthPlays ?? ex.monthPlays,
                monthVotes: remote.monthVotes ?? ex.monthVotes,
              });
              continue;
            }
            merged.push({
              ...ex,
              ...remote,
              id,
              coverUrl: pickMediaUrl(remote.coverUrl, remote.coverMediaId, ex?.coverUrl, ex?.coverMediaId),
              audioUrl: pickMediaUrl(remote.audioUrl, remote.audioMediaId, ex?.audioUrl, ex?.audioMediaId),
              artistAvatarUrl: pickMediaUrl(
                remote.artistAvatarUrl,
                remote.artistAvatarMediaId,
                ex?.artistAvatarUrl,
                ex?.artistAvatarMediaId
              ),
              videoUrl:
                pickMediaUrl(remote.videoUrl, remote.videoMediaId, ex?.videoUrl, ex?.videoMediaId) ||
                undefined,
              galleryImages: pickGalleryImages(
                remote.galleryImages,
                remote.galleryMediaIds,
                ex?.galleryImages,
                ex?.galleryMediaIds
              ),
              playCount: Math.max(0, Number(remote.playCount ?? ex?.playCount ?? 0)),
              voteCount: Math.max(0, Number(remote.voteCount ?? ex?.voteCount ?? 0)),
            });
          }
          for (const ex of prev) {
            if (remoteMap.has(ex.id)) continue;
            const key = `tracks:${ex.id}`;
            if (pendingDeletesRef.current.has(key)) continue;
            if (canPrune && syncedIdsRef.current.has(key)) continue;
            merged.push(ex);
          }
          return sortByCreatedDesc(merged);
        });
        if (fromServer) setTracksServerSynced(true);
      } else if (!pullError) {
        pullError = tracksRes.reason;
      }

      if (albumsRes.status === 'fulfilled') {
        const snap = albumsRes.value;
        const fromServer = !snap.metadata.fromCache;
        const canPrune = fromServer && snap.docs.length < ALBUMS_LIMIT;
        const remoteMap = new Map<string, Album>();
        snap.forEach((d) => {
          const key = `albums:${d.id}`;
          if (pendingDeletesRef.current.has(key)) return;
          const raw = d.data() as Partial<Album>;
          remoteMap.set(d.id, {
            ...(raw as Album),
            id: d.id,
            title: raw.title || 'Untitled Release',
            artistName: raw.artistName || 'Artist',
            genre: raw.genre || '',
            aiTool: raw.aiTool || 'AI Audio',
            description: raw.description || '',
            createdAt: raw.createdAt || '',
          });
          if (fromServer) addedKeys.push(key);
        });
        if (canPrune) {
          for (const ex of albumsRef.current) {
            if (remoteMap.has(ex.id)) continue;
            const key = `albums:${ex.id}`;
            if (syncedIdsRef.current.has(key) && !pendingDeletesRef.current.has(key)) {
              removedKeys.push(key);
            }
          }
        }
        setAlbums((prev) => {
          const prevMap = new Map(prev.map((a) => [a.id, a]));
          const merged: Album[] = [];
          for (const [id, remote] of remoteMap.entries()) {
            const ex = prevMap.get(id);
            if (ex && dirtyIdsRef.current.has(`albums:${id}`)) {
              merged.push({
                ...ex,
                totalPlays: Math.max(0, Number(remote.totalPlays ?? ex.totalPlays ?? 0)),
                totalVotes: Math.max(0, Number(remote.totalVotes ?? ex.totalVotes ?? 0)),
              });
              continue;
            }
            const exDiscMap = new Map((ex?.discs || []).map((dc) => [dc.discNumber, dc]));
            merged.push({
              ...ex,
              ...remote,
              id,
              coverUrl: pickMediaUrl(remote.coverUrl, remote.coverMediaId, ex?.coverUrl, ex?.coverMediaId),
              artistAvatarUrl: pickMediaUrl(
                remote.artistAvatarUrl,
                remote.artistAvatarMediaId,
                ex?.artistAvatarUrl,
                ex?.artistAvatarMediaId
              ),
              galleryImages: pickGalleryImages(
                remote.galleryImages,
                remote.galleryMediaIds,
                ex?.galleryImages,
                ex?.galleryMediaIds
              ),
              discs: remote.discs
                ? remote.discs.map((dc) => {
                    const prevDisc = exDiscMap.get(dc.discNumber);
                    return {
                      ...dc,
                      coverUrl:
                        pickMediaUrl(dc.coverUrl, dc.coverMediaId, prevDisc?.coverUrl, prevDisc?.coverMediaId) ||
                        undefined,
                    };
                  })
                : undefined,
              trackIds: Array.isArray(remote.trackIds) ? remote.trackIds : ex?.trackIds || [],
              tracksCount: Math.max(
                0,
                Number(remote.tracksCount ?? remote.trackIds?.length ?? ex?.tracksCount ?? 0)
              ),
              totalPlays: Math.max(0, Number(remote.totalPlays ?? ex?.totalPlays ?? 0)),
              totalVotes: Math.max(0, Number(remote.totalVotes ?? ex?.totalVotes ?? 0)),
            });
          }
          for (const ex of prev) {
            if (remoteMap.has(ex.id)) continue;
            const key = `albums:${ex.id}`;
            if (pendingDeletesRef.current.has(key)) continue;
            if (canPrune && syncedIdsRef.current.has(key)) continue;
            merged.push(ex);
          }
          return sortByCreatedDesc(merged);
        });
        if (fromServer) setAlbumsServerSynced(true);
      } else if (!pullError) {
        pullError = albumsRes.reason;
      }

      if (artistsRes.status === 'fulfilled') {
        const snap = artistsRes.value;
        const fromServer = !snap.metadata.fromCache;
        const canPrune = fromServer && snap.docs.length < ARTISTS_LIMIT;
        const entries: [string, ArtistProfile][] = [];
        const remoteIds = new Set<string>();
        const counts: Record<string, number> = {};
        snap.forEach((d) => {
          const raw = d.data() as Partial<ArtistProfile>;
          remoteIds.add(d.id);
          if (fromServer) {
            remoteArtistAvatarUrlsRef.current.set(d.id, safeFirestoreUrl(raw.avatarUrl));
          }
          entries.push([
            d.id,
            {
              ...(raw as ArtistProfile),
              id: d.id,
              name: raw.name || 'Artist',
              aboutArtist: raw.aboutArtist || '',
            },
          ]);
          if (typeof raw.followerCount === 'number') counts[d.id] = Math.max(0, raw.followerCount);
          if (fromServer) addedKeys.push(`artists:${d.id}`);
        });
        if (canPrune) {
          for (const id of Object.keys(artistProfilesRef.current)) {
            if (remoteIds.has(id)) continue;
            const key = `artists:${id}`;
            if (syncedIdsRef.current.has(key) && !dirtyIdsRef.current.has(key)) {
              removedKeys.push(key);
            }
          }
        }
        setArtistProfiles((prev) => {
          const next = { ...prev };
          for (const [id, remote] of entries) {
            const ex = prev[id];
            if (ex && dirtyIdsRef.current.has(`artists:${id}`)) {
              next[id] = {
                ...ex,
                followerCount:
                  typeof remote.followerCount === 'number'
                    ? Math.max(0, remote.followerCount)
                    : ex.followerCount,
              };
              continue;
            }
            next[id] = {
              ...ex,
              ...remote,
              id,
              avatarUrl: pickMediaUrl(remote.avatarUrl, remote.avatarMediaId, ex?.avatarUrl, ex?.avatarMediaId),
              headerUrl: pickMediaUrl(remote.headerUrl, remote.headerMediaId, ex?.headerUrl, ex?.headerMediaId),
              galleryImages:
                pickGalleryImages(
                  remote.galleryImages,
                  remote.galleryMediaIds,
                  ex?.galleryImages,
                  ex?.galleryMediaIds
                ) || [],
              followerCount:
                typeof remote.followerCount === 'number'
                  ? Math.max(0, remote.followerCount)
                  : ex?.followerCount,
            };
          }
          if (canPrune) {
            for (const id of Object.keys(next)) {
              if (remoteIds.has(id)) continue;
              const key = `artists:${id}`;
              if (syncedIdsRef.current.has(key) && !dirtyIdsRef.current.has(key)) {
                delete next[id];
              }
            }
          }
          return next;
        });
        if (Object.keys(counts).length > 0) setFollowerCounts((prev) => ({ ...prev, ...counts }));
        if (fromServer) setArtistsServerSynced(true);
      }

      if (wavesRes.status === 'fulfilled') {
        applyWavesSnapshot(wavesRes.value, () => false);
      }

      if (pubPlaylistsRes.status === 'fulfilled' || ownPlaylistsRes.status === 'fulfilled') {
        const combined = new Map<string, Playlist>();
        const bothServer =
          pubPlaylistsRes.status === 'fulfilled' &&
          ownPlaylistsRes.status === 'fulfilled' &&
          !pubPlaylistsRes.value.metadata.fromCache &&
          !ownPlaylistsRes.value.metadata.fromCache;
        const canPrune =
          bothServer &&
          pubPlaylistsRes.value.docs.length < PLAYLISTS_LIMIT &&
          ownPlaylistsRes.value.docs.length < PLAYLISTS_LIMIT;
        const ingest = (snap: QuerySnapshot<DocumentData>) => {
          snap.forEach((d) => {
            const raw = d.data() as Partial<Playlist>;
            combined.set(d.id, {
              ...(raw as Playlist),
              id: d.id,
              title: raw.title || 'Untitled Playlist',
              description: raw.description || '',
              creatorName: raw.creatorName || 'Curator',
              createdAt: raw.createdAt || '',
            });
            if (!snap.metadata.fromCache) addedKeys.push(`playlists:${d.id}`);
          });
        };
        if (pubPlaylistsRes.status === 'fulfilled') ingest(pubPlaylistsRes.value);
        if (ownPlaylistsRes.status === 'fulfilled') ingest(ownPlaylistsRes.value);
        if (canPrune) {
          for (const ex of playlistsRef.current) {
            if (combined.has(ex.id)) continue;
            const key = `playlists:${ex.id}`;
            if (syncedIdsRef.current.has(key)) removedKeys.push(key);
          }
        }
        setPlaylists((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          const merged: Playlist[] = [];
          for (const [id, remote] of combined.entries()) {
            const ex = prevMap.get(id);
            if (ex && dirtyIdsRef.current.has(`playlists:${id}`)) {
              merged.push(ex);
              continue;
            }
            merged.push({
              ...ex,
              ...remote,
              id,
              coverUrl: pickMediaUrl(remote.coverUrl, remote.coverMediaId, ex?.coverUrl, ex?.coverMediaId),
              trackIds: Array.isArray(remote.trackIds) ? remote.trackIds : ex?.trackIds || [],
            });
          }
          for (const ex of prev) {
            if (combined.has(ex.id)) continue;
            const key = `playlists:${ex.id}`;
            if (canPrune && syncedIdsRef.current.has(key)) continue;
            merged.push(ex);
          }
          return sortByCreatedDesc(merged);
        });
        if (bothServer) setPlaylistsServerSynced(true);
      }

      if (followsRes.status === 'fulfilled') applyFollowsSnapshot(followsRes.value);
      if (votesRes.status === 'fulfilled') applyVotesSnapshot(votesRes.value);
      if (prefsRes.status === 'fulfilled' && prefsRes.value.exists()) {
        applyRemoteUserPrefs(prefsRes.value.data() as Record<string, unknown>);
      }

      if (addedKeys.length > 0 || removedKeys.length > 0) {
        markSyncedIds(addedKeys, removedKeys);
      }

      // Now push any local-only or edited items owned by this account that aren't yet on the server
      const { failed, firstError } = await pushUnsyncedOwnedItems(uid);

      if (failed > 0) {
        const reason = formatFirestoreReason(firstError);
        setSyncError(
          `Could not sync ${failed} local ${failed === 1 ? 'item' : 'items'} to other accounts${
            reason ? ` (${reason})` : ''
          }.`
        );
      } else if (pullError) {
        const reason = formatFirestoreReason(pullError);
        setSyncError(
          `Could not refresh the latest shared catalog${reason ? ` (${reason})` : ''}.`
        );
      } else {
        setSyncError(null);
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [
    user,
    applyWavesSnapshot,
    applyFollowsSnapshot,
    applyVotesSnapshot,
    applyRemoteUserPrefs,
    markSyncedIds,
    pushUnsyncedOwnedItems,
  ]);

  // Auto-push any unsynced local-only releases once initial server snapshots arrive for this UID
  useEffect(() => {
    if (!isRealFirebaseUser || !user?.uid) return;
    if (
      !tracksServerSynced ||
      !albumsServerSynced ||
      !artistsServerSynced ||
      !wavesServerSynced ||
      !playlistsServerSynced
    ) {
      return;
    }
    const uid = user.uid;
    if (autoSyncedUidsRef.current.has(uid)) return;
    autoSyncedUidsRef.current.add(uid);

    void pushUnsyncedOwnedItems(uid).then(({ failed, firstError }) => {
      if (failed > 0) {
        const reason = formatFirestoreReason(firstError);
        setSyncError(
          `${failed} local ${failed === 1 ? 'item' : 'items'} could not sync yet${
            reason ? ` (${reason})` : ''
          }.`
        );
      }
    });
  }, [
    isRealFirebaseUser,
    user?.uid,
    tracksServerSynced,
    albumsServerSynced,
    artistsServerSynced,
    wavesServerSynced,
    playlistsServerSynced,
    pushUnsyncedOwnedItems,
  ]);

  // One-time backfill of Google photoURL when a synced artist profile has no public avatarUrl yet
  useEffect(() => {
    if (!isRealFirebaseUser || !artistsServerSynced || !user?.uid || !user.photoURL) return;
    const uid = user.uid;
    if (photoBackfilledUidsRef.current.has(uid)) return;
    const safePhoto = safeFirestoreUrl(user.photoURL);
    if (!safePhoto) return;
    const prof = artistProfiles[uid];
    if (!prof || !syncedIdsRef.current.has(`artists:${uid}`)) return;
    photoBackfilledUidsRef.current.add(uid);
    const remoteUrl = remoteArtistAvatarUrlsRef.current.get(uid) || '';
    if (safeFirestoreUrl(remoteUrl)) return;
    void updateDoc(doc(db, 'artists', uid), { avatarUrl: safePhoto })
      .then(() => {
        remoteArtistAvatarUrlsRef.current.set(uid, safePhoto);
      })
      .catch(() => {
        // Ignore transient backfill failures; next profile save will include the fallback
      });
  }, [isRealFirebaseUser, artistsServerSynced, user?.uid, user?.photoURL, artistProfiles, syncedIdsVersion]);

  // Automatically retry sync when regaining connectivity or returning to the tab (throttled >= 30s)
  useEffect(() => {
    if (!isRealFirebaseUser || !user?.uid) return;
    const handleOnline = () => {
      void syncNow();
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilitySyncRef.current < 30_000) return;
      lastVisibilitySyncRef.current = now;
      void syncNow();
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRealFirebaseUser, user?.uid, syncNow]);

  const unsyncedOwnedCount = useMemo(() => {
    if (
      !isRealFirebaseUser ||
      !user?.uid ||
      !tracksServerSynced ||
      !albumsServerSynced ||
      !artistsServerSynced ||
      !wavesServerSynced ||
      !playlistsServerSynced
    ) {
      return 0;
    }
    const uid = user.uid;
    const synced = syncedIdsRef.current;
    const dirty = dirtyIdsRef.current;
    const deleting = pendingDeletesRef.current;
    const needsSync = (k: string) => (!synced.has(k) || dirty.has(k)) && !deleting.has(k);
    let count = 0;
    if (artistProfiles[uid] && needsSync(`artists:${uid}`)) count += 1;
    for (const t of tracks) {
      if (t.creatorId === uid && needsSync(`tracks:${t.id}`)) count += 1;
    }
    for (const a of albums) {
      if (a.creatorId === uid && needsSync(`albums:${a.id}`)) count += 1;
    }
    for (const w of waves) {
      if (w.creatorId === uid && needsSync(`waves:${w.id}`)) count += 1;
    }
    for (const p of playlists) {
      if (p.creatorId === uid && needsSync(`playlists:${p.id}`)) count += 1;
    }
    return count;
  }, [
    isRealFirebaseUser,
    user?.uid,
    tracksServerSynced,
    albumsServerSynced,
    artistsServerSynced,
    wavesServerSynced,
    playlistsServerSynced,
    artistProfiles,
    tracks,
    albums,
    waves,
    playlists,
    syncedIdsVersion,
  ]);

  const legacyLocalCount = useMemo(() => {
    if (!isRealFirebaseUser || !user?.uid) return 0;
    let count = 0;
    for (const t of tracks) if (LEGACY_LOCAL_CREATOR_IDS.has(t.creatorId)) count += 1;
    for (const a of albums) if (LEGACY_LOCAL_CREATOR_IDS.has(a.creatorId)) count += 1;
    for (const w of waves) if (w.creatorId && LEGACY_LOCAL_CREATOR_IDS.has(w.creatorId)) count += 1;
    for (const p of playlists) if (LEGACY_LOCAL_CREATOR_IDS.has(p.creatorId)) count += 1;
    return count;
  }, [isRealFirebaseUser, user?.uid, tracks, albums, waves, playlists]);

  const claimAndSyncLegacyLocal = useCallback(async () => {
    if (!auth.currentUser || !user || auth.currentUser.uid !== user.uid) return;
    if (syncInFlightRef.current) return;
    const uid = user.uid;

    const nextTracks = tracksRef.current.map((t) =>
      LEGACY_LOCAL_CREATOR_IDS.has(t.creatorId) ? { ...t, creatorId: uid } : t
    );
    const nextAlbums = albumsRef.current.map((a) =>
      LEGACY_LOCAL_CREATOR_IDS.has(a.creatorId) ? { ...a, creatorId: uid } : a
    );
    const nextWaves = wavesRef.current.map((w) =>
      w.creatorId && LEGACY_LOCAL_CREATOR_IDS.has(w.creatorId) ? { ...w, creatorId: uid } : w
    );
    const nextPlaylists = playlistsRef.current.map((p) =>
      LEGACY_LOCAL_CREATOR_IDS.has(p.creatorId)
        ? { ...p, creatorId: uid, creatorName: p.creatorName || user.displayName || 'Curator' }
        : p
    );

    const legacyProfile = Array.from(LEGACY_LOCAL_CREATOR_IDS)
      .map((id) => artistProfilesRef.current[id])
      .find(Boolean);
    if (legacyProfile && !artistProfilesRef.current[uid]) {
      const migrated: ArtistProfile = {
        ...legacyProfile,
        id: uid,
        updatedAt: new Date().toISOString(),
      };
      artistProfilesRef.current = { ...artistProfilesRef.current, [uid]: migrated };
      setArtistProfiles((prev) => ({ ...prev, [uid]: migrated }));
    }

    tracksRef.current = nextTracks;
    albumsRef.current = nextAlbums;
    wavesRef.current = nextWaves;
    playlistsRef.current = nextPlaylists;
    setTracks(nextTracks);
    setAlbums(nextAlbums);
    setWaves(nextWaves);
    setPlaylists(nextPlaylists);

    await syncNow();
  }, [user, syncNow]);

  // Sync sanitized metadata strictly scoped to the active UID (never writes across accounts)
  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    safeSetLocalStorage(`${STORAGE_KEY_TRACKS}_${uid}`, tracks);
  }, [tracks, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    safeSetLocalStorage(`${STORAGE_KEY_ALBUMS}_${uid}`, albums);
  }, [albums, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    safeSetLocalStorage(`${STORAGE_KEY_PLAYLISTS}_${uid}`, playlists);
  }, [playlists, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    safeSetLocalStorage(`${STORAGE_KEY_WAVES}_${uid}`, waves);
  }, [waves, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    safeSetLocalStorage(`${STORAGE_KEY_ARTISTS}_${uid}`, artistProfiles);
  }, [artistProfiles, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedUserPrefsUid !== uid) return;
    try {
      localStorage.setItem(`${STORAGE_KEY_VOTES}_${uid}`, JSON.stringify(Array.from(userVotes)));
    } catch {
      // ignore
    }
  }, [userVotes, user?.uid, loadedUserPrefsUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedUserPrefsUid !== uid) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEY_FOLLOWS}_${uid}`,
        JSON.stringify(Array.from(followedArtistIds))
      );
    } catch {
      // ignore
    }
  }, [followedArtistIds, user?.uid, loadedUserPrefsUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    try {
      localStorage.setItem(`${STORAGE_KEY_FOLLOWER_COUNTS}_${uid}`, JSON.stringify(followerCounts));
    } catch {
      // ignore
    }
  }, [followerCounts, user?.uid, loadedCatalogUid]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || loadedCatalogUid !== uid) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEY_PREFS}_${uid}`,
        JSON.stringify({ isExplicitFilterClean, volume, audioMod })
      );
    } catch {
      // ignore
    }
  }, [isExplicitFilterClean, volume, audioMod, user?.uid, loadedCatalogUid]);

  const recordVerifiedPlay = useCallback(
    async (trackId: string, albumId?: string) => {
      const targetTrack = tracksRef.current.find((t) => t.id === trackId);
      const now = new Date();
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? applyLocalPeriodPlay(t, now) : t))
      );

      if (albumId) {
        setAlbums((prev) =>
          prev.map((a) => (a.id === albumId ? { ...a, totalPlays: a.totalPlays + 1 } : a))
        );
      }

      if (!auth.currentUser) return;
      if (syncedIdsRef.current.has(`tracks:${trackId}`)) {
        const patch = buildFirestorePeriodPlayPatch(targetTrack, increment, now);
        try {
          await updateDoc(doc(db, 'tracks', trackId), patch);
        } catch (err) {
          const code = getFirestoreErrorCode(err);
          if (code === 'permission-denied') {
            // Concurrent period rollover or slightly skewed clock: still record the lifetime play.
            try {
              await updateDoc(doc(db, 'tracks', trackId), { playCount: increment(1) });
            } catch (retryErr) {
              if (getFirestoreErrorCode(retryErr) !== 'not-found') {
                reportFirestoreError(retryErr, OperationType.UPDATE, `tracks/${trackId}`);
              }
            }
          } else if (code !== 'not-found') {
            reportFirestoreError(err, OperationType.UPDATE, `tracks/${trackId}`);
          }
        }
      }
      if (albumId && syncedIdsRef.current.has(`albums:${albumId}`)) {
        try {
          await updateDoc(doc(db, 'albums', albumId), { totalPlays: increment(1) });
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            reportFirestoreError(err, OperationType.UPDATE, `albums/${albumId}`);
          }
        }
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

  const setIsExplicitFilterClean = (val: boolean) => {
    const next = Boolean(val);
    explicitFilterRef.current = next;
    setIsExplicitFilterCleanState(next);
    scheduleUserPrefsSave();
  };

  const setVolume = (val: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0.8));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    audioEngine.setVolume(clamped);
    scheduleUserPrefsSave();
  };

  const toggleVote = async (trackId: string) => {
    const isVoted = userVotes.has(trackId);
    const delta: 1 | -1 = isVoted ? -1 : 1;
    const now = new Date();
    const targetTrack = tracksRef.current.find((t) => t.id === trackId);
    const matchingWaves = wavesRef.current.filter((w) => w.trackId === trackId);

    setUserVotes((prev) => {
      const next = new Set(prev);
      if (isVoted) next.delete(trackId);
      else next.add(trackId);
      return next;
    });

    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? applyLocalPeriodVote(t, delta, now) : t))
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
    pendingVoteOpsRef.current.set(trackId, !isVoted);
    try {
      if (isVoted) {
        await deleteDoc(doc(db, 'votes', voteDocId));
      } else {
        await setDoc(doc(db, 'votes', voteDocId), {
          trackId: clampStr(trackId, 128),
          userId: user.uid,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      if (!(isVoted && getFirestoreErrorCode(err) === 'not-found')) {
        reportFirestoreError(
          err,
          OperationType.WRITE,
          `votes/${voteDocId}`,
          'Could not sync your vote to the cloud right now.'
        );
      }
    } finally {
      pendingVoteOpsRef.current.delete(trackId);
    }

    if (syncedIdsRef.current.has(`tracks:${trackId}`)) {
      const patch = buildFirestorePeriodVotePatch(targetTrack, delta, increment, now);
      try {
        await updateDoc(doc(db, 'tracks', trackId), patch);
      } catch (err) {
        const code = getFirestoreErrorCode(err);
        if (code === 'permission-denied') {
          try {
            await updateDoc(doc(db, 'tracks', trackId), { voteCount: increment(delta) });
          } catch (retryErr) {
            if (getFirestoreErrorCode(retryErr) !== 'not-found') {
              reportFirestoreError(retryErr, OperationType.UPDATE, `tracks/${trackId}`);
            }
          }
        } else if (code !== 'not-found') {
          reportFirestoreError(err, OperationType.UPDATE, `tracks/${trackId}`);
        }
      }
    }
    if (targetTrack?.albumId && syncedIdsRef.current.has(`albums:${targetTrack.albumId}`)) {
      try {
        await updateDoc(doc(db, 'albums', targetTrack.albumId), { totalVotes: increment(delta) });
      } catch (err) {
        if (getFirestoreErrorCode(err) !== 'not-found') {
          reportFirestoreError(err, OperationType.UPDATE, `albums/${targetTrack.albumId}`);
        }
      }
    }
    for (const w of matchingWaves) {
      if (!syncedIdsRef.current.has(`waves:${w.id}`)) continue;
      try {
        await updateDoc(doc(db, 'waves', w.id), { likes: increment(delta) });
      } catch (err) {
        if (getFirestoreErrorCode(err) !== 'not-found') {
          reportFirestoreError(err, OperationType.UPDATE, `waves/${w.id}`);
        }
      }
    }
  };

  const persistArtistSnapshot = async (profile: ArtistProfile) => {
    artistProfilesRef.current = { ...artistProfilesRef.current, [profile.id]: profile };
    setArtistProfiles((prev) => ({ ...prev, [profile.id]: profile }));
    if (!auth.currentUser || auth.currentUser.uid !== profile.id) return;
    const key = `artists:${profile.id}`;
    try {
      const payload = toFirestoreArtist(profile, auth.currentUser.photoURL || undefined);
      await setDoc(doc(db, 'artists', profile.id), payload, {
        merge: true,
      });
      remoteArtistAvatarUrlsRef.current.set(
        profile.id,
        typeof payload.avatarUrl === 'string' ? payload.avatarUrl : ''
      );
      markSyncedIds([key]);
      markDirtyIds([], [key]);
    } catch (err) {
      markDirtyIds([key]);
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
    let avatarUrl = isBlobUrl(data.avatarUrl) ? '' : (data.avatarUrl || '').trim();
    if (data.avatarFile) {
      avatarMediaId = createMediaId('avatar');
      avatarUrl = await saveImageMedia(avatarMediaId, data.avatarFile, 512);
    }

    let headerMediaId = data.headerMediaId || '';
    let headerUrl = isBlobUrl(data.headerUrl) ? '' : (data.headerUrl || '').trim();
    if (data.headerFile) {
      headerMediaId = createMediaId('header');
      headerUrl = await saveImageMedia(headerMediaId, data.headerFile, 1280);
    }

    const kept = data.keptGalleryItems || [];
    const galleryImages: string[] = [];
    const galleryMediaIds: string[] = [];
    for (const item of kept) {
      const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
      const cleanUrl = rawUrl && !isBlobUrl(rawUrl) ? rawUrl : '';
      if (cleanUrl) {
        galleryImages.push(cleanUrl);
        if (item.mediaId) galleryMediaIds.push(item.mediaId);
      } else if (item.mediaId) {
        // Preserve mediaId-only entries uploaded on another device
        galleryMediaIds.push(item.mediaId);
      }
    }

    if (data.addedGalleryFiles && data.addedGalleryFiles.length > 0) {
      for (const file of data.addedGalleryFiles) {
        const mId = createMediaId('artist-img');
        const url = await saveImageMedia(mId, file, 1200);
        galleryMediaIds.push(mId);
        galleryImages.push(url);
      }
    }

    const existing = artistProfilesRef.current[data.id];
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

    setWaves((prev) =>
      prev.map((w) =>
        w.creatorId === profile.id
          ? {
              ...w,
              artistName: profile.name,
              artistAvatarUrl: profile.avatarUrl,
              artistAvatarMediaId: profile.avatarMediaId,
            }
          : w
      )
    );
    const ownedWavesToSync = wavesRef.current.filter(
      (w) => w.creatorId === profile.id && syncedIdsRef.current.has(`waves:${w.id}`)
    );

    if (auth.currentUser && auth.currentUser.uid === profile.id) {
      const syncedAvatarUrl =
        safeFirestoreUrl(profile.avatarUrl) || safeFirestoreUrl(auth.currentUser.photoURL);
      const propagationTasks: Promise<unknown>[] = [];
      for (const tr of ownedTracksToSync) {
        const patch = sanitizeForFirestore({
          artistName: clampStr(profile.name, 100, 'Artist'),
          artistAvatarUrl: syncedAvatarUrl,
          artistAvatarMediaId: clampOptId(profile.avatarMediaId),
          aboutArtist: clampStr(tr.aboutArtist, 1500),
        }) as Record<string, unknown>;
        propagationTasks.push(
          updateDoc(doc(db, 'tracks', tr.id), patch)
            .then(() => markDirtyIds([], [`tracks:${tr.id}`]))
            .catch((err) => {
              markDirtyIds([`tracks:${tr.id}`]);
              reportFirestoreError(err, OperationType.UPDATE, `tracks/${tr.id}`);
            })
        );
      }
      for (const alb of ownedAlbumsToSync) {
        const patch = sanitizeForFirestore({
          artistName: clampStr(profile.name, 100, 'Artist'),
          artistAvatarUrl: syncedAvatarUrl,
          artistAvatarMediaId: clampOptId(profile.avatarMediaId),
          aboutArtist: clampStr(alb.aboutArtist, 1500),
        }) as Record<string, unknown>;
        propagationTasks.push(
          updateDoc(doc(db, 'albums', alb.id), patch)
            .then(() => markDirtyIds([], [`albums:${alb.id}`]))
            .catch((err) => {
              markDirtyIds([`albums:${alb.id}`]);
              reportFirestoreError(err, OperationType.UPDATE, `albums/${alb.id}`);
            })
        );
      }
      for (const w of ownedWavesToSync) {
        const patch = sanitizeForFirestore({
          artistName: clampStr(profile.name, 100, 'Artist'),
          artistAvatarUrl: syncedAvatarUrl,
          artistAvatarMediaId: clampOptId(profile.avatarMediaId),
        }) as Record<string, unknown>;
        propagationTasks.push(
          updateDoc(doc(db, 'waves', w.id), patch)
            .then(() => markDirtyIds([], [`waves:${w.id}`]))
            .catch((err) => {
              markDirtyIds([`waves:${w.id}`]);
              reportFirestoreError(err, OperationType.UPDATE, `waves/${w.id}`);
            })
        );
      }
      if (propagationTasks.length > 0) {
        await Promise.allSettled(propagationTasks);
      }
    }

    return profile;
  };

  const publishTrackOrAlbum = async (
    data: PublishReleaseInput
  ): Promise<{ primaryTrackId: string; albumId?: string; synced: boolean }> => {
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const isScheduled =
      !!data.scheduledReleaseDate && new Date(data.scheduledReleaseDate).getTime() > now;
    const releaseStatus = isScheduled ? 'scheduled' : 'published';
    const creatorId = user ? user.uid : 'creator-current';

    // Save main cover art (resized persistent data URL)
    let coverMediaId = '';
    let coverUrl = isBlobUrl(data.coverUrl) ? '' : (data.coverUrl || '').trim();
    if (data.coverFile) {
      coverMediaId = createMediaId('cover');
      coverUrl = await saveImageMedia(coverMediaId, data.coverFile, 900);
    }

    // Save artist avatar (resized persistent data URL)
    let artistAvatarMediaId = data.artistAvatarMediaId || '';
    let artistAvatarUrl = isBlobUrl(data.artistAvatarUrl) ? '' : (data.artistAvatarUrl || '').trim();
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
    const existingProfile = artistProfilesRef.current[creatorId];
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

      tracksRef.current = [newTrack, ...tracksRef.current];
      setTracks((prev) => [newTrack, ...prev]);
      if (!activeTrackId) {
        setActiveTrackId(newTrack.id);
        setQueue([newTrack]);
      } else {
        setQueue((prev) => [newTrack, ...prev]);
      }

      let createdWave: WaveVideo | null = null;
      if (videoUrl && (data.videoDuration || 0) <= 60) {
        createdWave = {
          id: `wave-${now}`,
          trackId: newTrack.id,
          trackTitle: newTrack.title,
          artistName: newTrack.artistName,
          artistAvatarUrl: newTrack.artistAvatarUrl,
          artistAvatarMediaId: newTrack.artistAvatarMediaId,
          creatorId,
          videoUrl,
          videoMediaId,
          coverUrl,
          coverMediaId: coverMediaId || undefined,
          duration: Math.max(1, Math.min(60, data.videoDuration || 1)),
          caption: `${newTrack.title} wave`,
          likes: 0,
          views: 0,
          isExplicit: newTrack.isExplicit,
          createdAt,
        };
        wavesRef.current = [createdWave, ...wavesRef.current];
        setWaves((prev) => [createdWave as WaveVideo, ...prev]);
      }

      let synced = false;
      if (auth.currentUser && auth.currentUser.uid === creatorId) {
        const fallbackPhoto = auth.currentUser.photoURL || undefined;
        let trackOk = false;
        try {
          await setDoc(doc(db, 'tracks', newTrack.id), toFirestoreTrack(newTrack, true, fallbackPhoto));
          markSyncedIds([`tracks:${newTrack.id}`]);
          trackOk = true;
        } catch (err) {
          reportFirestoreError(
            err,
            OperationType.CREATE,
            `tracks/${newTrack.id}`,
            'Saved locally, but could not sync to other accounts.'
          );
        }
        let waveOk = true;
        if (createdWave) {
          try {
            await setDoc(
              doc(db, 'waves', createdWave.id),
              toFirestoreWave(createdWave, true, fallbackPhoto)
            );
            markSyncedIds([`waves:${createdWave.id}`]);
          } catch (err) {
            waveOk = false;
            reportFirestoreError(
              err,
              OperationType.CREATE,
              `waves/${createdWave.id}`,
              'Track published, but its Wave video could not sync to other accounts.'
            );
          }
        }
        synced = trackOk && waveOk;
        if (synced) setSyncError(null);
      } else if (isLocalOnlySession) {
        setSyncError('Saved on this device only. Sign in with Google to share releases across accounts.');
      }

      return { primaryTrackId: trackId, synced };
    }

    // EP or Album with real multi-disc tracks
    const albumId = `album-${now}`;
    const inputDiscs = data.discs || [];
    const builtDiscs: AlbumDisc[] = [];
    const newChildTracks: Track[] = [];
    let trackSeq = 0;

    const pendingBlobSaves: Promise<string>[] = [];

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
        const audioUrl = URL.createObjectURL(dt.audioFile);
        pendingBlobSaves.push(saveMediaBlob(audioMediaId, dt.audioFile));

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

    albumsRef.current = [newAlbum, ...albumsRef.current];
    tracksRef.current = [...newChildTracks, ...tracksRef.current];
    setAlbums((prev) => [newAlbum, ...prev]);
    setTracks((prev) => [...newChildTracks, ...prev]);

    if (!activeTrackId && newChildTracks.length > 0) {
      setActiveTrackId(newChildTracks[0].id);
      setQueue(newChildTracks);
    }

    let createdWave: WaveVideo | null = null;
    if (videoUrl && (data.videoDuration || 0) <= 60 && newChildTracks.length > 0) {
      const lead = newChildTracks[0];
      createdWave = {
        id: `wave-${now}`,
        trackId: lead.id,
        trackTitle: lead.title,
        artistName: lead.artistName,
        artistAvatarUrl: lead.artistAvatarUrl,
        artistAvatarMediaId: lead.artistAvatarMediaId,
        creatorId,
        videoUrl,
        videoMediaId,
        coverUrl: lead.coverUrl || coverUrl,
        coverMediaId: lead.coverMediaId || (coverMediaId || undefined),
        duration: Math.max(1, Math.min(60, data.videoDuration || 1)),
        caption: `${newAlbum.title} wave`,
        likes: 0,
        views: 0,
        isExplicit: lead.isExplicit,
        createdAt,
      };
      wavesRef.current = [createdWave, ...wavesRef.current];
      setWaves((prev) => [createdWave as WaveVideo, ...prev]);
    }

    let synced = false;
    if (auth.currentUser && auth.currentUser.uid === creatorId) {
      const fallbackPhoto = auth.currentUser.photoURL || undefined;
      let failedWrites = 0;
      let firstErr: unknown = null;
      try {
        await setDoc(doc(db, 'albums', albumId), toFirestoreAlbum(newAlbum, true, fallbackPhoto));
        markSyncedIds([`albums:${albumId}`]);
      } catch (err) {
        failedWrites += 1;
        if (!firstErr) firstErr = err;
        reportFirestoreError(err, OperationType.CREATE, `albums/${albumId}`);
      }
      for (const ct of newChildTracks) {
        try {
          await setDoc(doc(db, 'tracks', ct.id), toFirestoreTrack(ct, true, fallbackPhoto));
          markSyncedIds([`tracks:${ct.id}`]);
        } catch (err) {
          failedWrites += 1;
          if (!firstErr) firstErr = err;
          reportFirestoreError(err, OperationType.CREATE, `tracks/${ct.id}`);
        }
      }
      if (createdWave) {
        try {
          await setDoc(
            doc(db, 'waves', createdWave.id),
            toFirestoreWave(createdWave, true, fallbackPhoto)
          );
          markSyncedIds([`waves:${createdWave.id}`]);
        } catch (err) {
          failedWrites += 1;
          if (!firstErr) firstErr = err;
          reportFirestoreError(err, OperationType.CREATE, `waves/${createdWave.id}`);
        }
      }
      synced = failedWrites === 0;
      if (synced) {
        setSyncError(null);
      } else {
        const reason = formatFirestoreReason(firstErr);
        setSyncError(
          `Saved locally, but ${failedWrites} ${
            failedWrites === 1 ? 'item' : 'items'
          } could not sync to other accounts${reason ? ` (${reason})` : ''}.`
        );
      }
    } else if (isLocalOnlySession) {
      setSyncError('Saved on this device only. Sign in with Google to share releases across accounts.');
    }

    if (pendingBlobSaves.length > 0) {
      void Promise.allSettled(pendingBlobSaves);
    }

    return { primaryTrackId: newChildTracks[0]?.id || '', albumId, synced };
  };

  const addDiscToAlbum = async (albumId: string, data: AddDiscToAlbumInput): Promise<void> => {
    const existing = albumsRef.current.find((a) => a.id === albumId);
    if (!existing || !user || user.uid !== existing.creatorId) return;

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
        const audioUrl = URL.createObjectURL(dt.audioFile);
        void saveMediaBlob(audioMediaId, dt.audioFile);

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
      let failedWrites = 0;
      let firstErr: unknown = null;
      try {
        if (syncedIdsRef.current.has(`albums:${albumId}`)) {
          const patch = sanitizeForFirestore({
            edition: clampStr(updatedAlbum.edition, 60, 'Standard'),
            isDeluxe: Boolean(updatedAlbum.isDeluxe),
            coverUrl: safeFirestoreUrl(updatedAlbum.coverUrl),
            coverMediaId: clampOptId(updatedAlbum.coverMediaId),
            galleryImages: updatedAlbum.galleryImages
              ? updatedAlbum.galleryImages.map((u) => safeFirestoreUrl(u)).filter(Boolean).slice(0, 12)
              : undefined,
            galleryMediaIds: updatedAlbum.galleryMediaIds
              ? updatedAlbum.galleryMediaIds
                  .map((id) => clampOptId(id))
                  .filter((id): id is string => Boolean(id))
                  .slice(0, 12)
              : undefined,
            discs: (updatedAlbum.discs || []).slice(0, 50).map((d, idx) => ({
              discNumber: safeFiniteNum(d.discNumber, 1) ?? idx + 1,
              title: d.title ? clampStr(d.title, 80) : undefined,
              coverUrl: safeFirestoreUrl(d.coverUrl) || undefined,
              coverMediaId: clampOptId(d.coverMediaId),
              trackIds: (d.trackIds || []).slice(0, 200),
            })),
            trackIds: updatedAlbum.trackIds.slice(0, 200),
            tracksCount: updatedAlbum.tracksCount,
            isExplicit: Boolean(updatedAlbum.isExplicit),
          }) as Record<string, unknown>;
          await updateDoc(doc(db, 'albums', albumId), patch);
        } else {
          await setDoc(doc(db, 'albums', albumId), toFirestoreAlbum(updatedAlbum, true));
        }
        markSyncedIds([`albums:${albumId}`]);
      } catch (err) {
        failedWrites += 1;
        if (!firstErr) firstErr = err;
        reportFirestoreError(err, OperationType.WRITE, `albums/${albumId}`);
      }
      for (const ct of newChildTracks) {
        try {
          await setDoc(doc(db, 'tracks', ct.id), toFirestoreTrack(ct, true));
          markSyncedIds([`tracks:${ct.id}`]);
        } catch (err) {
          failedWrites += 1;
          if (!firstErr) firstErr = err;
          reportFirestoreError(err, OperationType.CREATE, `tracks/${ct.id}`);
        }
      }
      if (failedWrites > 0) {
        const reason = formatFirestoreReason(firstErr);
        setSyncError(
          `Saved locally, but ${failedWrites} ${
            failedWrites === 1 ? 'item' : 'items'
          } could not sync to other accounts${reason ? ` (${reason})` : ''}.`
        );
      } else {
        setSyncError(null);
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

    const creatorId = user?.uid || wave.creatorId || 'creator-current';
    const newWave: WaveVideo = {
      ...wave,
      creatorId,
      id: `wave-${Date.now()}`,
      videoUrl,
      videoMediaId: videoMediaId || undefined,
      duration: Math.max(1, Math.min(60, Number(wave.duration) || 1)),
      likes: 0,
      views: 0,
      createdAt: new Date().toISOString(),
    };
    wavesRef.current = [newWave, ...wavesRef.current];
    setWaves((prev) => [newWave, ...prev]);

    if (auth.currentUser && auth.currentUser.uid === creatorId) {
      try {
        await setDoc(doc(db, 'waves', newWave.id), toFirestoreWave(newWave, true));
        markSyncedIds([`waves:${newWave.id}`]);
      } catch (err) {
        reportFirestoreError(
          err,
          OperationType.CREATE,
          `waves/${newWave.id}`,
          'Saved locally, but could not sync Wave video to other accounts.'
        );
      }
    } else if (isLocalOnlySession) {
      setSyncError('Saved on this device only. Sign in with Google to share Waves across accounts.');
    }
  };

  const incrementWaveView = useCallback(
    (waveId: string) => {
      setWaves((prev) => prev.map((w) => (w.id === waveId ? { ...w, views: w.views + 1 } : w)));
      if (auth.currentUser && syncedIdsRef.current.has(`waves:${waveId}`)) {
        void updateDoc(doc(db, 'waves', waveId), { views: increment(1) }).catch((err) => {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            reportFirestoreError(err, OperationType.UPDATE, `waves/${waveId}`);
          }
        });
      }
    },
    [reportFirestoreError]
  );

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
      creatorName: user
        ? artistProfilesRef.current[user.uid]?.name || user.displayName || 'Curator'
        : 'Curator',
      coverUrl,
      coverMediaId: coverMediaId || undefined,
      trackIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
    };

    playlistsRef.current = [newPlaylist, ...playlistsRef.current];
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
    const targetTrack = tracksRef.current.find((t) => t.id === trackId);
    const existing = playlistsRef.current.find((p) => p.id === playlistId);
    if (!existing || existing.trackIds.includes(trackId)) return;
    if (!user || user.uid !== existing.creatorId) return;

    const updated: Playlist = {
      ...existing,
      coverUrl: existing.coverUrl || targetTrack?.coverUrl || '',
      coverMediaId: existing.coverMediaId || targetTrack?.coverMediaId,
      trackIds: [...existing.trackIds, trackId],
    };

    playlistsRef.current = playlistsRef.current.map((p) => (p.id === playlistId ? updated : p));
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));

    if (auth.currentUser && auth.currentUser.uid === existing.creatorId) {
      try {
        if (syncedIdsRef.current.has(`playlists:${playlistId}`)) {
          await updateDoc(doc(db, 'playlists', playlistId), {
            trackIds: updated.trackIds.slice(0, 200),
            coverUrl: safeFirestoreUrl(updated.coverUrl),
            ...(updated.coverMediaId ? { coverMediaId: clampStr(updated.coverMediaId, 128) } : {}),
          });
          markDirtyIds([], [`playlists:${playlistId}`]);
        } else {
          await setDoc(doc(db, 'playlists', playlistId), toFirestorePlaylist(updated));
          markSyncedIds([`playlists:${playlistId}`]);
          markDirtyIds([], [`playlists:${playlistId}`]);
        }
      } catch (err) {
        if (syncedIdsRef.current.has(`playlists:${playlistId}`)) {
          markDirtyIds([`playlists:${playlistId}`]);
        }
        reportFirestoreError(err, OperationType.UPDATE, `playlists/${playlistId}`);
      }
    }
  };

  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    const existing = playlistsRef.current.find((p) => p.id === playlistId);
    if (!existing || !existing.trackIds.includes(trackId)) return;
    if (!user || user.uid !== existing.creatorId) return;

    const nextTrackIds = existing.trackIds.filter((id) => id !== trackId);
    playlistsRef.current = playlistsRef.current.map((p) =>
      p.id === playlistId ? { ...p, trackIds: nextTrackIds } : p
    );
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, trackIds: nextTrackIds } : p))
    );

    if (auth.currentUser && auth.currentUser.uid === existing.creatorId) {
      try {
        if (syncedIdsRef.current.has(`playlists:${playlistId}`)) {
          await updateDoc(doc(db, 'playlists', playlistId), {
            trackIds: nextTrackIds.slice(0, 200),
          });
          markDirtyIds([], [`playlists:${playlistId}`]);
        } else {
          await setDoc(
            doc(db, 'playlists', playlistId),
            toFirestorePlaylist({ ...existing, trackIds: nextTrackIds })
          );
          markSyncedIds([`playlists:${playlistId}`]);
          markDirtyIds([], [`playlists:${playlistId}`]);
        }
      } catch (err) {
        if (syncedIdsRef.current.has(`playlists:${playlistId}`)) {
          markDirtyIds([`playlists:${playlistId}`]);
        }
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
      audioModRef.current = updated;
      audioEngine.updateAudioMod(updated);
      return updated;
    });
    scheduleUserPrefsSave();
  };

  const resetAudioMod = () => {
    const fresh = { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };
    audioModRef.current = fresh;
    setAudioMod(fresh);
    audioEngine.updateAudioMod(fresh);
    scheduleUserPrefsSave();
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
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `"${host}" is not authorized for Google sign-in yet. Add it under Firebase Console → Authentication → Settings → Authorized domains (project ${auth.app.options.projectId}), or open a local-only preview below.`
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
      email: 'creator@zyllaria.ai',
      photoURL: null,
      emailVerified: true,
    } as unknown as User;
    setUser(fallbackUser);
  }, []);

  const logout = async () => {
    if (prefsSaveTimerRef.current) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    if (prefsDirtyRef.current && auth.currentUser) {
      await flushUserPrefsToCloud(auth.currentUser.uid);
    }
    prefsDirtyRef.current = false;
    audioEngine.pause();
    const freshMod = { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };
    audioEngine.setVolume(0.8);
    audioEngine.updateAudioMod(freshMod);
    volumeRef.current = 0.8;
    explicitFilterRef.current = false;
    audioModRef.current = freshMod;
    setIsPlaying(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    loadedCatalogUidRef.current = null;
    setLoadedCatalogUid(null);
    setLoadedUserPrefsUid(null);
    prevAuthUidRef.current = null;
    syncInFlightRef.current = false;
    syncedIdsRef.current.clear();
    dirtyIdsRef.current.clear();
    pendingDeletesRef.current.clear();
    pendingVoteOpsRef.current.clear();
    pendingFollowOpsRef.current.clear();
    autoSyncedUidsRef.current.clear();
    photoBackfilledUidsRef.current.clear();
    remoteArtistAvatarUrlsRef.current.clear();
    tracksRef.current = [];
    albumsRef.current = [];
    playlistsRef.current = [];
    wavesRef.current = [];
    artistProfilesRef.current = {};
    setIsSyncing(false);
    setTracksServerSynced(false);
    setAlbumsServerSynced(false);
    setArtistsServerSynced(false);
    setWavesServerSynced(false);
    setPlaylistsServerSynced(false);
    setTracks([]);
    setAlbums([]);
    setPlaylists([]);
    setWaves([]);
    setArtistProfiles({});
    setFollowerCounts({});
    setActiveTrackId(null);
    setQueue([]);
    setVolumeState(0.8);
    setIsExplicitFilterCleanState(false);
    setAudioMod(freshMod);
    setUserVotes(new Set());
    setFollowedArtistIds(new Set());
    setSyncedIdsVersion((v) => v + 1);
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
      pendingFollowOpsRef.current.set(artistId, !currentlyFollowing);
      try {
        if (currentlyFollowing) {
          await deleteDoc(doc(db, 'follows', followDocId));
        } else {
          await setDoc(doc(db, 'follows', followDocId), {
            followerId: user.uid,
            artistId: clampStr(artistId, 128),
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (!(currentlyFollowing && getFirestoreErrorCode(err) === 'not-found')) {
          reportFirestoreError(
            err,
            OperationType.WRITE,
            `follows/${followDocId}`,
            'Could not sync follow status to the cloud right now.'
          );
        }
      } finally {
        pendingFollowOpsRef.current.delete(artistId);
      }

      if (syncedIdsRef.current.has(`artists:${artistId}`)) {
        try {
          await updateDoc(doc(db, 'artists', artistId), { followerCount: increment(delta) });
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            reportFirestoreError(err, OperationType.UPDATE, `artists/${artistId}`);
          }
        }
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
        if (syncedIdsRef.current.has(`tracks:${trackId}`)) {
          await updateDoc(doc(db, 'tracks', trackId), {
            coverUrl: safeFirestoreUrl(newCoverUrl),
            coverMediaId: newMediaId,
          });
          markDirtyIds([], [`tracks:${trackId}`]);
        } else {
          await setDoc(
            doc(db, 'tracks', trackId),
            toFirestoreTrack(updatedTrack, true, auth.currentUser.photoURL || undefined)
          );
          markSyncedIds([`tracks:${trackId}`]);
        }
      } catch (err) {
        if (syncedIdsRef.current.has(`tracks:${trackId}`)) {
          markDirtyIds([`tracks:${trackId}`]);
        }
        reportFirestoreError(
          err,
          OperationType.UPDATE,
          `tracks/${trackId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
      for (const w of nextWaves) {
        if (
          w.trackId === trackId &&
          w.creatorId === target.creatorId &&
          w.coverMediaId === newMediaId &&
          syncedIdsRef.current.has(`waves:${w.id}`)
        ) {
          void updateDoc(doc(db, 'waves', w.id), {
            coverUrl: safeFirestoreUrl(newCoverUrl),
            coverMediaId: newMediaId,
          }).catch(() => {});
        }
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
        if (syncedIdsRef.current.has(`albums:${albumId}`)) {
          await updateDoc(doc(db, 'albums', albumId), {
            coverUrl: safeFirestoreUrl(newCoverUrl),
            coverMediaId: newMediaId,
          });
          markDirtyIds([], [`albums:${albumId}`]);
        } else {
          await setDoc(
            doc(db, 'albums', albumId),
            toFirestoreAlbum(updatedAlbum, true, auth.currentUser.photoURL || undefined)
          );
          markSyncedIds([`albums:${albumId}`]);
        }
      } catch (err) {
        if (syncedIdsRef.current.has(`albums:${albumId}`)) {
          markDirtyIds([`albums:${albumId}`]);
        }
        reportFirestoreError(
          err,
          OperationType.UPDATE,
          `albums/${albumId}`,
          'Saved locally, but could not sync to other accounts.'
        );
      }
      for (const ct of updatedChildTracks) {
        try {
          if (syncedIdsRef.current.has(`tracks:${ct.id}`)) {
            await updateDoc(doc(db, 'tracks', ct.id), {
              coverUrl: safeFirestoreUrl(newCoverUrl),
              coverMediaId: newMediaId,
            });
            markDirtyIds([], [`tracks:${ct.id}`]);
          } else {
            await setDoc(
              doc(db, 'tracks', ct.id),
              toFirestoreTrack(ct, true, auth.currentUser.photoURL || undefined)
            );
            markSyncedIds([`tracks:${ct.id}`]);
          }
        } catch (err) {
          if (syncedIdsRef.current.has(`tracks:${ct.id}`)) {
            markDirtyIds([`tracks:${ct.id}`]);
          }
          reportFirestoreError(err, OperationType.UPDATE, `tracks/${ct.id}`);
        }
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
      const uid = auth.currentUser.uid;
      const ownedRemovedWaves = removedWaves.filter((w) => w.creatorId === uid);
      pendingDeletesRef.current.add(`tracks:${trackId}`);
      if (deletedParentAlbum) {
        pendingDeletesRef.current.add(`albums:${(deletedParentAlbum as Album).id}`);
      }
      for (const w of ownedRemovedWaves) pendingDeletesRef.current.add(`waves:${w.id}`);

      const removedKeys: string[] = [];
      try {
        if (syncedIdsRef.current.has(`tracks:${trackId}`)) {
          await deleteDoc(doc(db, 'tracks', trackId));
        }
        removedKeys.push(`tracks:${trackId}`);
      } catch (err) {
        if (getFirestoreErrorCode(err) !== 'not-found') {
          pendingDeletesRef.current.delete(`tracks:${trackId}`);
          reportFirestoreError(
            err,
            OperationType.DELETE,
            `tracks/${trackId}`,
            'Removed locally, but could not delete from the cloud right now.'
          );
        } else {
          removedKeys.push(`tracks:${trackId}`);
        }
      }

      if (deletedParentAlbum) {
        const da = deletedParentAlbum as Album;
        try {
          if (syncedIdsRef.current.has(`albums:${da.id}`)) {
            await deleteDoc(doc(db, 'albums', da.id));
          }
          removedKeys.push(`albums:${da.id}`);
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            pendingDeletesRef.current.delete(`albums:${da.id}`);
            reportFirestoreError(err, OperationType.DELETE, `albums/${da.id}`);
          } else {
            removedKeys.push(`albums:${da.id}`);
          }
        }
      } else if (updatedParentAlbum) {
        const ua = updatedParentAlbum as Album;
        try {
          await setDoc(doc(db, 'albums', ua.id), toFirestoreAlbum(ua));
          markSyncedIds([`albums:${ua.id}`]);
        } catch (err) {
          reportFirestoreError(err, OperationType.UPDATE, `albums/${ua.id}`);
        }
      }

      for (const w of ownedRemovedWaves) {
        try {
          if (syncedIdsRef.current.has(`waves:${w.id}`)) {
            await deleteDoc(doc(db, 'waves', w.id));
          }
          removedKeys.push(`waves:${w.id}`);
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            pendingDeletesRef.current.delete(`waves:${w.id}`);
            reportFirestoreError(err, OperationType.DELETE, `waves/${w.id}`);
          } else {
            removedKeys.push(`waves:${w.id}`);
          }
        }
      }

      for (const pl of nextPlaylists) {
        const before = playlists.find((p) => p.id === pl.id);
        if (
          before &&
          before.trackIds.includes(trackId) &&
          pl.creatorId === uid &&
          syncedIdsRef.current.has(`playlists:${pl.id}`)
        ) {
          void updateDoc(doc(db, 'playlists', pl.id), {
            trackIds: pl.trackIds.slice(0, 200),
          }).catch(() => {});
        }
      }

      if (removedKeys.length > 0) {
        markSyncedIds([], removedKeys);
        markDirtyIds([], removedKeys);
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
      const uid = auth.currentUser.uid;
      const ownedRemovedWaves = removedWaves.filter((w) => w.creatorId === uid);
      pendingDeletesRef.current.add(`albums:${albumId}`);
      for (const ct of childTracks) pendingDeletesRef.current.add(`tracks:${ct.id}`);
      for (const w of ownedRemovedWaves) pendingDeletesRef.current.add(`waves:${w.id}`);

      const removedKeys: string[] = [];
      let hadDeleteError = false;
      try {
        if (syncedIdsRef.current.has(`albums:${albumId}`)) {
          await deleteDoc(doc(db, 'albums', albumId));
        }
        removedKeys.push(`albums:${albumId}`);
      } catch (err) {
        if (getFirestoreErrorCode(err) !== 'not-found') {
          hadDeleteError = true;
          pendingDeletesRef.current.delete(`albums:${albumId}`);
          reportFirestoreError(err, OperationType.DELETE, `albums/${albumId}`);
        } else {
          removedKeys.push(`albums:${albumId}`);
        }
      }

      for (const ct of childTracks) {
        try {
          if (syncedIdsRef.current.has(`tracks:${ct.id}`)) {
            await deleteDoc(doc(db, 'tracks', ct.id));
          }
          removedKeys.push(`tracks:${ct.id}`);
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            hadDeleteError = true;
            pendingDeletesRef.current.delete(`tracks:${ct.id}`);
            reportFirestoreError(err, OperationType.DELETE, `tracks/${ct.id}`);
          } else {
            removedKeys.push(`tracks:${ct.id}`);
          }
        }
      }

      for (const w of ownedRemovedWaves) {
        try {
          if (syncedIdsRef.current.has(`waves:${w.id}`)) {
            await deleteDoc(doc(db, 'waves', w.id));
          }
          removedKeys.push(`waves:${w.id}`);
        } catch (err) {
          if (getFirestoreErrorCode(err) !== 'not-found') {
            pendingDeletesRef.current.delete(`waves:${w.id}`);
            reportFirestoreError(err, OperationType.DELETE, `waves/${w.id}`);
          } else {
            removedKeys.push(`waves:${w.id}`);
          }
        }
      }

      for (const pl of nextPlaylists) {
        const before = playlists.find((p) => p.id === pl.id);
        if (
          before &&
          before.trackIds.length !== pl.trackIds.length &&
          pl.creatorId === uid &&
          syncedIdsRef.current.has(`playlists:${pl.id}`)
        ) {
          void updateDoc(doc(db, 'playlists', pl.id), {
            trackIds: pl.trackIds.slice(0, 200),
          }).catch(() => {});
        }
      }

      if (removedKeys.length > 0) {
        markSyncedIds([], removedKeys);
        markDirtyIds([], removedKeys);
      }
      if (hadDeleteError) {
        setSyncError('Removed locally, but some cloud items could not be deleted right now.');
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
        isSyncing,
        unsyncedOwnedCount,
        legacyLocalCount,
        syncNow,
        claimAndSyncLegacyLocal,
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
