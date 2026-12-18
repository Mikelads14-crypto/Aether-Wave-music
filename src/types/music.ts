export type ReleaseType = 'single' | 'ep' | 'album';
export type ReleaseStatus = 'published' | 'scheduled';
export type AlbumEdition = 'Standard' | 'Deluxe' | 'Super Deluxe' | 'Expanded' | 'Remastered' | 'Custom';

export interface AlbumDisc {
  discNumber: number;
  title?: string;
  coverUrl?: string;
  coverMediaId?: string;
  trackIds: string[];
}

export interface ArtistProfile {
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string;
  avatarMediaId?: string;
  headerUrl?: string;
  headerMediaId?: string;
  aboutArtist: string;
  genre?: string;
  galleryImages?: string[];
  galleryMediaIds?: string[];
  followerCount?: number;
  updatedAt?: string;
}

export interface Track {
  id: string;
  title: string;
  artistName: string;
  artistAvatarUrl?: string;
  artistAvatarMediaId?: string;
  aboutArtist?: string;
  creatorId: string;
  releaseType: ReleaseType;
  albumId?: string;
  albumTitle?: string;
  discNumber?: number;
  discTitle?: string;
  trackNumber?: number;
  edition?: string;
  isDeluxe?: boolean;
  isBonusTrack?: boolean;
  coverUrl: string;
  coverMediaId?: string;
  galleryImages?: string[];
  galleryMediaIds?: string[];
  audioUrl?: string;
  audioMediaId?: string;
  videoUrl?: string;
  videoMediaId?: string;
  videoDuration?: number;
  genre: string;
  aiTool: string;
  prompt: string;
  description: string;
  isExplicit: boolean;
  playCount: number;
  voteCount: number;
  dayKey?: string;
  dayPlays?: number;
  dayVotes?: number;
  weekKey?: string;
  weekPlays?: number;
  weekVotes?: number;
  monthKey?: string;
  monthPlays?: number;
  monthVotes?: number;
  duration: number;
  bpm?: number;
  audioPreset?: string;
  scheduledReleaseDate?: string;
  status: ReleaseStatus;
  createdAt: string;
}

export interface Album {
  id: string;
  title: string;
  artistName: string;
  artistAvatarUrl?: string;
  artistAvatarMediaId?: string;
  aboutArtist?: string;
  creatorId: string;
  releaseType: 'ep' | 'album';
  edition?: string;
  isDeluxe?: boolean;
  parentAlbumId?: string;
  coverUrl: string;
  coverMediaId?: string;
  galleryImages?: string[];
  galleryMediaIds?: string[];
  discs?: AlbumDisc[];
  genre: string;
  aiTool: string;
  description: string;
  isExplicit: boolean;
  tracksCount: number;
  totalPlays: number;
  totalVotes: number;
  trackIds: string[];
  scheduledReleaseDate?: string;
  status: ReleaseStatus;
  createdAt: string;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  creatorId: string;
  creatorName: string;
  coverUrl: string;
  coverMediaId?: string;
  trackIds: string[];
  isPublic: boolean;
  createdAt: string;
}

export interface WaveVideo {
  id: string;
  trackId: string;
  trackTitle: string;
  artistName: string;
  artistAvatarUrl?: string;
  artistAvatarMediaId?: string;
  creatorId?: string;
  videoUrl: string;
  videoMediaId?: string;
  coverUrl: string;
  coverMediaId?: string;
  duration: number;
  caption: string;
  likes: number;
  views: number;
  isExplicit: boolean;
  createdAt: string;
}

export interface Artist {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
  headerUrl: string;
  bio: string;
  aboutStory: string;
  aiToolStack: string[];
  genre: string;
  releasesCount: number;
  totalStreams: number;
  totalVotes: number;
  followersCount: number;
  followingCount?: number;
  galleryImages: string[];
  verified: boolean;
}
