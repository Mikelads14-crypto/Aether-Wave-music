export type ReleaseType = 'single' | 'ep' | 'album';
export type ReleaseStatus = 'published' | 'scheduled';

export interface Track {
  id: string;
  title: string;
  artistName: string;
  artistAvatarUrl?: string; // Artist image from system
  aboutArtist?: string; // About the artist bio/story
  creatorId: string;
  releaseType: ReleaseType;
  albumId?: string;
  albumTitle?: string;
  coverUrl: string;
  audioUrl?: string; // Real audio Blob URL or stream source
  videoUrl?: string; // Optional short video under 1 minute (Waves)
  videoDuration?: number; // In seconds, max 60s
  genre: string;
  aiTool: string;
  prompt: string;
  description: string;
  isExplicit: boolean;
  playCount: number;
  voteCount: number;
  duration: number; // in seconds
  bpm?: number;
  audioPreset?: string;
  scheduledReleaseDate?: string; // empty string or ISO string
  status: ReleaseStatus;
  createdAt: string;
}

export interface Album {
  id: string;
  title: string;
  artistName: string;
  artistAvatarUrl?: string;
  aboutArtist?: string;
  creatorId: string;
  releaseType: 'ep' | 'album';
  coverUrl: string;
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
  trackIds: string[];
  isPublic: boolean;
  createdAt: string;
}

export interface WaveVideo {
  id: string;
  trackId: string;
  trackTitle: string;
  artistName: string;
  videoUrl: string;
  coverUrl: string;
  duration: number; // Max 60 seconds
  caption: string;
  likes: number;
  views: number;
  isExplicit: boolean;
  createdAt: string;
}

export interface CreatorAnalytics {
  creatorId: string;
  creatorName: string;
  totalPlays: number;
  totalVotes: number;
  totalWavesViews: number;
  listenerReach: number;
  completionRate: number; // e.g. 78%
  dailyStreamHistory: {
    date: string;
    plays: number;
    votes: number;
  }[];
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
  monthlyListeners: number;
  totalStreams: number;
  totalVotes: number;
  galleryImages: string[];
  verified: boolean;
}
