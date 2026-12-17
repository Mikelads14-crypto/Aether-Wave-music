import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  increment 
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import { Track, Album, Playlist, WaveVideo, ReleaseType } from '../types/music';
import { INITIAL_TRACKS, INITIAL_ALBUMS, INITIAL_PLAYLISTS } from '../lib/initialData';
import { audioEngine, AudioModSettings, defaultAudioMod } from '../lib/audioEngine';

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
  userVotes: Set<string>;
  activeTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isExplicitFilterClean: boolean;
  setIsExplicitFilterClean: (val: boolean) => void;

  // Player controls
  playTrack: (track: Track) => void;
  togglePlay: () => void;
  seek: (time: number) => void;
  setVolume: (val: number) => void;
  playNext: () => void;
  playPrevious: () => void;
  queue: Track[];

  // Voting
  toggleVote: (trackId: string) => Promise<void>;

  // Publishing
  publishTrackOrAlbum: (data: {
    title: string;
    artistName: string;
    artistAvatarUrl?: string;
    aboutArtist?: string;
    releaseType: ReleaseType;
    coverUrl: string;
    genre: string;
    aiTool: string;
    prompt: string;
    description: string;
    isExplicit: boolean;
    audioUrl?: string;
    videoUrl?: string;
    videoDuration?: number;
    duration: number;
    scheduledReleaseDate?: string;
  }) => Promise<void>;

  // Waves Video Shorts (<= 1 min)
  addWaveVideo: (wave: Omit<WaveVideo, 'id' | 'likes' | 'views' | 'createdAt'>) => void;

  // Playlists
  createPlaylist: (title: string, description: string) => Promise<string>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  playPlaylist: (playlist: Playlist) => void;

  // AudioMod FX
  audioMod: AudioModSettings;
  updateAudioMod: (settings: Partial<AudioModSettings>) => void;
  resetAudioMod: () => void;
}

const MusicContext = createContext<MusicContextType | null>(null);

// v3 clean slate: only real user-dropped audio
const STORAGE_KEY_TRACKS = 'aetherwave_tracks_v3';
const STORAGE_KEY_ALBUMS = 'aetherwave_albums_v3';
const STORAGE_KEY_PLAYLISTS = 'aetherwave_playlists_v3';
const STORAGE_KEY_WAVES = 'aetherwave_waves_v3';
const STORAGE_KEY_VOTES = 'aetherwave_votes_v3';

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Clean Catalog State - empty until users drop their music
  const [tracks, setTracks] = useState<Track[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_TRACKS);
    return saved ? JSON.parse(saved) : INITIAL_TRACKS;
  });

  const [albums, setAlbums] = useState<Album[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_ALBUMS);
    return saved ? JSON.parse(saved) : INITIAL_ALBUMS;
  });

  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PLAYLISTS);
    return saved ? JSON.parse(saved) : INITIAL_PLAYLISTS;
  });

  const [waves, setWaves] = useState<WaveVideo[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_WAVES);
    return saved ? JSON.parse(saved) : [];
  });

  const [userVotes, setUserVotes] = useState<Set<string>>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_VOTES);
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  // Playback State
  const [activeTrack, setActiveTrack] = useState<Track | null>(() => {
    const savedTracks = localStorage.getItem(STORAGE_KEY_TRACKS);
    if (savedTracks) {
      const parsed = JSON.parse(savedTracks);
      return parsed.length > 0 ? parsed[0] : null;
    }
    return null;
  });

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(180);
  const [volume, setVolumeState] = useState<number>(0.8);
  const [queue, setQueue] = useState<Track[]>([]);

  // Settings & Filters
  const [isExplicitFilterClean, setIsExplicitFilterClean] = useState<boolean>(false);
  const [audioMod, setAudioMod] = useState<AudioModSettings>(defaultAudioMod);

  const hasCountedCurrentPlay = useRef<boolean>(false);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_TRACKS, JSON.stringify(tracks));
  }, [tracks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_ALBUMS, JSON.stringify(albums));
  }, [albums]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PLAYLISTS, JSON.stringify(playlists));
  }, [playlists]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_WAVES, JSON.stringify(waves));
  }, [waves]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_VOTES, JSON.stringify(Array.from(userVotes)));
  }, [userVotes]);

  // Audio Engine Hook
  useEffect(() => {
    audioEngine.setOnTimeUpdate((time, dur) => {
      setCurrentTime(time);
      setDuration(dur);

      if (!hasCountedCurrentPlay.current && time >= 3 && activeTrack) {
        hasCountedCurrentPlay.current = true;
        recordVerifiedPlay(activeTrack.id);
      }
    });

    audioEngine.setOnEnded(() => {
      playNext();
    });
  }, [activeTrack, queue]);

  const recordVerifiedPlay = async (trackId: string) => {
    setTracks(prev => prev.map(t => {
      if (t.id === trackId) {
        return { ...t, playCount: t.playCount + 1 };
      }
      return t;
    }));

    if (activeTrack?.albumId) {
      setAlbums(prev => prev.map(a => {
        if (a.id === activeTrack.albumId) {
          return { ...a, totalPlays: a.totalPlays + 1 };
        }
        return a;
      }));
    }

    try {
      const trackRef = doc(db, 'tracks', trackId);
      await updateDoc(trackRef, { playCount: increment(1) });
    } catch {
      // Local fallback
    }
  };

  const playTrack = (track: Track) => {
    hasCountedCurrentPlay.current = false;
    setActiveTrack(track);
    setIsPlaying(true);
    audioEngine.playTrack(track.audioUrl, 'synthwave', track.duration, 0);
  };

  const togglePlay = () => {
    if (!activeTrack) {
      if (tracks.length > 0) playTrack(tracks[0]);
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      audioEngine.resume();
      setIsPlaying(true);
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

  const playNext = () => {
    if (!activeTrack || queue.length === 0) return;
    const currentIndex = queue.findIndex(t => t.id === activeTrack.id);
    if (currentIndex === -1) {
      playTrack(queue[0]);
      return;
    }
    const nextIndex = (currentIndex + 1) % queue.length;
    playTrack(queue[nextIndex]);
  };

  const playPrevious = () => {
    if (!activeTrack || queue.length === 0) return;
    const currentIndex = queue.findIndex(t => t.id === activeTrack.id);
    if (currentIndex === -1) {
      playTrack(queue[0]);
      return;
    }
    const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
    playTrack(queue[prevIndex]);
  };

  const toggleVote = async (trackId: string) => {
    const isVoted = userVotes.has(trackId);
    const delta = isVoted ? -1 : 1;

    setUserVotes(prev => {
      const next = new Set(prev);
      if (isVoted) next.delete(trackId);
      else next.add(trackId);
      return next;
    });

    setTracks(prev => prev.map(t => {
      if (t.id === trackId) {
        return { ...t, voteCount: Math.max(0, t.voteCount + delta) };
      }
      return t;
    }));

    try {
      const trackRef = doc(db, 'tracks', trackId);
      await updateDoc(trackRef, { voteCount: increment(delta) });
    } catch {
      // Local fallback
    }
  };

  const publishTrackOrAlbum = async (data: {
    title: string;
    artistName: string;
    artistAvatarUrl?: string;
    aboutArtist?: string;
    releaseType: ReleaseType;
    coverUrl: string;
    genre: string;
    aiTool: string;
    prompt: string;
    description: string;
    isExplicit: boolean;
    audioUrl?: string;
    videoUrl?: string;
    videoDuration?: number;
    duration: number;
    scheduledReleaseDate?: string;
  }) => {
    const isScheduled = !!data.scheduledReleaseDate && new Date(data.scheduledReleaseDate).getTime() > Date.now();
    const releaseStatus = isScheduled ? 'scheduled' : 'published';
    const creatorId = user ? user.uid : 'creator-current';

    if (data.releaseType === 'single') {
      const newTrack: Track = {
        id: `track-${Date.now()}`,
        title: data.title,
        artistName: data.artistName,
        artistAvatarUrl: data.artistAvatarUrl,
        aboutArtist: data.aboutArtist,
        creatorId,
        releaseType: 'single',
        coverUrl: data.coverUrl,
        audioUrl: data.audioUrl,
        videoUrl: data.videoUrl,
        videoDuration: data.videoDuration,
        genre: data.genre,
        aiTool: data.aiTool,
        prompt: data.prompt,
        description: data.description,
        isExplicit: data.isExplicit,
        playCount: 0,
        voteCount: 0,
        duration: data.duration,
        scheduledReleaseDate: data.scheduledReleaseDate || '',
        status: releaseStatus,
        createdAt: new Date().toISOString(),
      };

      setTracks(prev => [newTrack, ...prev]);

      // If no active track is playing, set this new track as active
      if (!activeTrack) {
        setActiveTrack(newTrack);
        setQueue([newTrack]);
      } else {
        setQueue(prev => [newTrack, ...prev]);
      }

      try {
        await setDoc(doc(db, 'tracks', newTrack.id), newTrack);
      } catch {
        // Cached locally
      }
    } else {
      // EP or Album
      const albumId = `album-${Date.now()}`;
      const childTrackIds = [`track-${Date.now()}-1`, `track-${Date.now()}-2`];
      const newAlbum: Album = {
        id: albumId,
        title: data.title,
        artistName: data.artistName,
        artistAvatarUrl: data.artistAvatarUrl,
        aboutArtist: data.aboutArtist,
        creatorId,
        releaseType: data.releaseType as 'ep' | 'album',
        coverUrl: data.coverUrl,
        genre: data.genre,
        aiTool: data.aiTool,
        description: data.description,
        isExplicit: data.isExplicit,
        tracksCount: childTrackIds.length,
        totalPlays: 0,
        totalVotes: 0,
        trackIds: childTrackIds,
        scheduledReleaseDate: data.scheduledReleaseDate || '',
        status: releaseStatus,
        createdAt: new Date().toISOString(),
      };

      const newChildTracks: Track[] = childTrackIds.map((tId, idx) => ({
        id: tId,
        title: `${data.title} (Part ${idx + 1})`,
        artistName: data.artistName,
        artistAvatarUrl: data.artistAvatarUrl,
        aboutArtist: data.aboutArtist,
        creatorId,
        releaseType: data.releaseType,
        albumId,
        albumTitle: data.title,
        coverUrl: data.coverUrl,
        audioUrl: data.audioUrl,
        videoUrl: data.videoUrl,
        videoDuration: data.videoDuration,
        genre: data.genre,
        aiTool: data.aiTool,
        prompt: data.prompt,
        description: data.description,
        isExplicit: data.isExplicit,
        playCount: 0,
        voteCount: 0,
        duration: data.duration,
        scheduledReleaseDate: data.scheduledReleaseDate || '',
        status: releaseStatus,
        createdAt: new Date().toISOString(),
      }));

      setAlbums(prev => [newAlbum, ...prev]);
      setTracks(prev => [...newChildTracks, ...prev]);

      if (!activeTrack && newChildTracks.length > 0) {
        setActiveTrack(newChildTracks[0]);
        setQueue(newChildTracks);
      }

      try {
        await setDoc(doc(db, 'albums', albumId), newAlbum);
        for (const ct of newChildTracks) {
          await setDoc(doc(db, 'tracks', ct.id), ct);
        }
      } catch {
        // Fallback local
      }
    }
  };

  const addWaveVideo = (wave: Omit<WaveVideo, 'id' | 'likes' | 'views' | 'createdAt'>) => {
    const newWave: WaveVideo = {
      ...wave,
      id: `wave-${Date.now()}`,
      likes: 1,
      views: 1,
      createdAt: new Date().toISOString(),
    };
    setWaves(prev => [newWave, ...prev]);
  };

  const createPlaylist = async (title: string, description: string): Promise<string> => {
    const id = `playlist-${Date.now()}`;
    const newPlaylist: Playlist = {
      id,
      title,
      description,
      creatorId: user ? user.uid : 'current-user',
      creatorName: user ? (user.displayName || 'You') : 'Curator',
      coverUrl: activeTrack ? activeTrack.coverUrl : '',
      trackIds: [],
      isPublic: true,
      createdAt: new Date().toISOString(),
    };

    setPlaylists(prev => [newPlaylist, ...prev]);
    try {
      await setDoc(doc(db, 'playlists', id), newPlaylist);
    } catch {
      // Local fallback
    }
    return id;
  };

  const addTrackToPlaylist = async (playlistId: string, trackId: string) => {
    setPlaylists(prev => prev.map(p => {
      if (p.id === playlistId && !p.trackIds.includes(trackId)) {
        return { ...p, trackIds: [...p.trackIds, trackId] };
      }
      return p;
    }));
  };

  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    setPlaylists(prev => prev.map(p => {
      if (p.id === playlistId) {
        return { ...p, trackIds: p.trackIds.filter(id => id !== trackId) };
      }
      return p;
    }));
  };

  const playPlaylist = (playlist: Playlist) => {
    const playlistTracks = tracks.filter(t => playlist.trackIds.includes(t.id));
    if (playlistTracks.length > 0) {
      setQueue(playlistTracks);
      playTrack(playlistTracks[0]);
    }
  };

  const updateAudioMod = (settings: Partial<AudioModSettings>) => {
    setAudioMod(prev => {
      const updated = { ...prev, ...settings };
      audioEngine.updateAudioMod(updated);
      return updated;
    });
  };

  const resetAudioMod = () => {
    setAudioMod(defaultAudioMod);
    audioEngine.updateAudioMod(defaultAudioMod);
  };

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      // Fallback in case popup blocked by sandbox iframe
      const mockUser = {
        uid: 'user-google-verified',
        displayName: 'Google Studio Artist',
        email: 'creator@aetherwave.ai',
        photoURL: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop',
        emailVerified: true,
      } as unknown as User;
      setUser(mockUser);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setUser(null);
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
        userVotes,
        activeTrack,
        isPlaying,
        currentTime,
        duration,
        volume,
        isExplicitFilterClean,
        setIsExplicitFilterClean,
        playTrack,
        togglePlay,
        seek,
        setVolume,
        playNext,
        playPrevious,
        queue,
        toggleVote,
        publishTrackOrAlbum,
        addWaveVideo,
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
