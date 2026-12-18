/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, ErrorInfo, ReactNode, useMemo, useState } from 'react';
import { MusicProvider, useMusic } from './context/MusicContext';
import { Header } from './components/Header';
import { BottomPlayer } from './components/BottomPlayer';
import { ExploreView } from './components/ExploreView';
import { WavesView } from './components/WavesView';
import { ChartsView } from './components/ChartsView';
import { AudioModStudio } from './components/AudioModStudio';
import { PlaylistsView } from './components/PlaylistsView';
import { CreatorAnalytics } from './components/CreatorAnalytics';
import { PublishModal } from './components/PublishModal';
import { TrackDetailsModal } from './components/TrackDetailsModal';
import { AddToPlaylistModal } from './components/AddToPlaylistModal';
import { ArtistProfileModal } from './components/ArtistProfileModal';
import { AuthGate } from './components/AuthGate';
import { Track, Album, Artist } from './types/music';
import { Radio, AlertTriangle, X, RefreshCw, UploadCloud, HardDrive, LogIn } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application boundary caught error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-6 text-center space-y-4">
            <h2 className="text-lg font-bold text-white">Something went wrong</h2>
            <p className="text-xs text-neutral-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-lg"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function makeHandle(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `@${slug || 'creator'}`;
}

function MainApp() {
  const {
    user,
    authReady,
    activeTrack,
    tracks,
    albums,
    artistProfiles,
    getFollowerCount,
    followedArtistIds,
    authError,
    clearAuthError,
    syncError,
    clearSyncError,
    isLocalOnlySession,
    isSyncing,
    unsyncedOwnedCount,
    legacyLocalCount,
    syncNow,
    claimAndSyncLegacyLocal,
    signInWithGoogle,
  } = useMusic();
  const [currentTab, setCurrentTab] = useState<string>('explore');
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [targetAlbumForDisc, setTargetAlbumForDisc] = useState<Album | null>(null);
  const [selectedTrackForDetails, setSelectedTrackForDetails] = useState<Track | null>(null);
  const [selectedTrackForPlaylist, setSelectedTrackForPlaylist] = useState<Track | null>(null);
  const [selectedArtistRef, setSelectedArtistRef] = useState<{ id: string; name?: string } | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSubmitToken, setSearchSubmitToken] = useState(0);
  const [pendingAlbumId, setPendingAlbumId] = useState<string | null>(null);

  // Derive live artist profile from saved profiles and actual published releases
  const selectedArtist: Artist | null = useMemo(() => {
    if (!selectedArtistRef) return null;
    const { id, name: hintName } = selectedArtistRef;
    const prof = artistProfiles[id];
    const artistTracks = tracks.filter(
      (t) => t.creatorId === id || (!prof && hintName && t.artistName.toLowerCase() === hintName.toLowerCase())
    );
    const artistAlbums = albums.filter(
      (a) => a.creatorId === id || (!prof && hintName && a.artistName.toLowerCase() === hintName.toLowerCase())
    );

    const isCurrentUser = Boolean(user && user.uid === id);
    const name =
      prof?.name ||
      artistTracks[0]?.artistName ||
      artistAlbums[0]?.artistName ||
      hintName ||
      (isCurrentUser ? user?.displayName || 'Artist' : 'Artist');

    const avatarUrl =
      prof?.avatarUrl ||
      artistTracks.find((t) => t.artistAvatarUrl)?.artistAvatarUrl ||
      artistAlbums.find((a) => a.artistAvatarUrl)?.artistAvatarUrl ||
      (isCurrentUser ? user?.photoURL || '' : '');

    const headerUrl =
      prof?.headerUrl ||
      artistAlbums.find((a) => a.coverUrl)?.coverUrl ||
      artistTracks.find((t) => t.coverUrl)?.coverUrl ||
      '';

    const aboutStory =
      prof?.aboutArtist ||
      artistAlbums.find((a) => a.aboutArtist)?.aboutArtist ||
      artistTracks.find((t) => t.aboutArtist)?.aboutArtist ||
      '';

    const genre = prof?.genre || artistAlbums[0]?.genre || artistTracks[0]?.genre || '';
    const aiToolStack = Array.from(
      new Set([
        ...artistAlbums.map((a) => a.aiTool).filter(Boolean),
        ...artistTracks.map((t) => t.aiTool).filter(Boolean),
      ])
    );

    const gallerySet = new Set<string>();
    for (const url of prof?.galleryImages || []) if (url) gallerySet.add(url);
    for (const a of artistAlbums) {
      if (a.coverUrl) gallerySet.add(a.coverUrl);
      for (const url of a.galleryImages || []) if (url) gallerySet.add(url);
      for (const d of a.discs || []) if (d.coverUrl) gallerySet.add(d.coverUrl);
    }
    for (const t of artistTracks) {
      if (t.coverUrl) gallerySet.add(t.coverUrl);
      for (const url of t.galleryImages || []) if (url) gallerySet.add(url);
    }

    const standaloneSingles = artistTracks.filter((t) => !t.albumId).length;
    const totalStreams = artistTracks.reduce((sum, t) => sum + t.playCount, 0);
    const totalVotes = artistTracks.reduce((sum, t) => sum + t.voteCount, 0);

    return {
      id,
      name,
      handle: prof?.handle || makeHandle(name),
      avatarUrl,
      headerUrl,
      bio: aboutStory,
      aboutStory,
      aiToolStack,
      genre,
      releasesCount: standaloneSingles + artistAlbums.length,
      totalStreams,
      totalVotes,
      followersCount: getFollowerCount(id),
      followingCount: isCurrentUser ? followedArtistIds.size : undefined,
      galleryImages: Array.from(gallerySet),
      verified: Boolean(isCurrentUser && user?.emailVerified),
    };
  }, [selectedArtistRef, artistProfiles, tracks, albums, user, getFollowerCount, followedArtistIds]);

  if (!authReady && !user) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-300 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center">
          <Radio className="w-5 h-5 text-white" />
        </div>
        <span className="text-xs font-mono text-neutral-400">Loading Zyllaria...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const openNewPublish = () => {
    setTargetAlbumForDisc(null);
    setIsPublishOpen(true);
  };

  const openAddDisc = (album: Album) => {
    setTargetAlbumForDisc(album);
    setIsPublishOpen(true);
  };

  const handleViewArtist = (creatorId: string, artistName?: string) => {
    setSelectedArtistRef({ id: creatorId, name: artistName });
  };

  const handleSubmitSearch = () => {
    setCurrentTab('explore');
    setSearchSubmitToken((n) => n + 1);
  };

  const handleSelectAlbumFromSearch = (album: Album) => {
    setCurrentTab('explore');
    setPendingAlbumId(album.id);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col selection:bg-cyan-500/30 selection:text-cyan-200">
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onOpenPublish={openNewPublish}
        onOpenMyProfile={() => handleViewArtist(user.uid, user.displayName || undefined)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSubmitSearch={handleSubmitSearch}
        onSelectTrack={(t) => setSelectedTrackForDetails(t)}
        onSelectAlbum={handleSelectAlbumFromSearch}
        onViewArtist={handleViewArtist}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-28">
        {isLocalOnlySession && (
          <div
            role="status"
            className="mb-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-violet-950/45 border border-violet-800/60 text-violet-100 text-xs"
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <HardDrive className="w-4 h-4 text-violet-400 shrink-0 mt-0.5 sm:mt-0" />
              <span className="break-words">
                Local-only preview. Changes stay on this browser and will not sync to your Google
                account until you sign in.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold transition-colors shrink-0 ml-auto"
            >
              <LogIn className="w-3 h-3" />
              <span>Sign In with Google</span>
            </button>
          </div>
        )}

        {isLocalOnlySession && authError && (
          <div
            role="alert"
            className="mb-5 flex items-start sm:items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-950/45 border border-red-800/60 text-red-200 text-xs"
          >
            <span className="break-words">{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Dismiss sign-in error"
              className="p-1 text-red-300/80 hover:text-red-100 rounded transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {syncError && (
          <div
            role="status"
            className="mb-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-950/50 border border-amber-800/70 text-amber-200 text-xs"
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <span className="break-words">{syncError}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {!isLocalOnlySession && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-semibold transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Retry Sync'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={clearSyncError}
                aria-label="Dismiss message"
                className="p-1 text-amber-300/80 hover:text-amber-100 rounded transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {!syncError && !isLocalOnlySession && unsyncedOwnedCount > 0 && (
          <div
            role="status"
            className="mb-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-amber-200 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <UploadCloud className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {unsyncedOwnedCount} {unsyncedOwnedCount === 1 ? 'item is' : 'items are'} saved only
                on this device and not yet visible to other accounts.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold transition-colors shrink-0 disabled:opacity-60 ml-auto"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>
        )}

        {!isLocalOnlySession && legacyLocalCount > 0 && (
          <div
            role="status"
            className="mb-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-cyan-950/40 border border-cyan-800/60 text-cyan-100 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <UploadCloud className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                Found {legacyLocalCount} older local-only{' '}
                {legacyLocalCount === 1 ? 'release' : 'releases'} created before signing in.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void claimAndSyncLegacyLocal()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold transition-colors shrink-0 disabled:opacity-60 ml-auto"
            >
              <span>{isSyncing ? 'Publishing...' : 'Publish to My Account'}</span>
            </button>
          </div>
        )}

        {currentTab === 'explore' && (
          <ExploreView
            onOpenAudioMod={() => setCurrentTab('audiomod')}
            onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)}
            onOpenAddToPlaylist={(t) => setSelectedTrackForPlaylist(t)}
            onOpenPublish={openNewPublish}
            onViewArtist={handleViewArtist}
            onAddDiscToAlbum={openAddDisc}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchSubmitToken={searchSubmitToken}
            pendingAlbumId={pendingAlbumId}
            onClearPendingAlbum={() => setPendingAlbumId(null)}
          />
        )}

        {currentTab === 'waves' && <WavesView onOpenPublish={openNewPublish} />}

        {currentTab === 'charts' && (
          <ChartsView
            onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)}
            onViewArtist={handleViewArtist}
            onOpenPublish={openNewPublish}
          />
        )}

        {currentTab === 'audiomod' && <AudioModStudio />}

        {currentTab === 'playlists' && (
          <PlaylistsView onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)} />
        )}

        {currentTab === 'analytics' && <CreatorAnalytics />}
      </main>

      <BottomPlayer
        onOpenAudioMod={() => setCurrentTab('audiomod')}
        onOpenInfo={() => {
          if (activeTrack) setSelectedTrackForDetails(activeTrack);
        }}
        onViewArtist={handleViewArtist}
      />

      <PublishModal
        isOpen={isPublishOpen}
        existingAlbum={targetAlbumForDisc}
        onClose={() => {
          setIsPublishOpen(false);
          setTargetAlbumForDisc(null);
        }}
      />

      <TrackDetailsModal
        track={selectedTrackForDetails}
        onClose={() => setSelectedTrackForDetails(null)}
        onViewArtist={handleViewArtist}
      />

      <AddToPlaylistModal
        track={selectedTrackForPlaylist}
        onClose={() => setSelectedTrackForPlaylist(null)}
      />

      <ArtistProfileModal
        artist={selectedArtist}
        onClose={() => setSelectedArtistRef(null)}
        onAddDiscToAlbum={(alb) => {
          setSelectedArtistRef(null);
          openAddDisc(alb);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MusicProvider>
        <MainApp />
      </MusicProvider>
    </ErrorBoundary>
  );
}
