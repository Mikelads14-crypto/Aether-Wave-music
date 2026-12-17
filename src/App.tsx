/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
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
import { INITIAL_ARTISTS } from './lib/initialData';
import { Track, Artist } from './types/music';

function MainApp() {
  const { user, authReady, activeTrack } = useMusic();
  const [currentTab, setCurrentTab] = useState<string>('explore');
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [selectedTrackForDetails, setSelectedTrackForDetails] = useState<Track | null>(null);
  const [selectedTrackForPlaylist, setSelectedTrackForPlaylist] = useState<Track | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<Artist | null>(null);

  // If user is not signed in yet, require sign up at first
  if (!user) {
    return <AuthGate />;
  }

  const handleViewArtist = (artistId: string) => {
    const found = INITIAL_ARTISTS.find(a => a.id === artistId);
    if (found) {
      setSelectedArtist(found);
    } else {
      setSelectedArtist({
        id: artistId,
        name: 'AI Sound Architect',
        handle: '@sound_architect',
        avatarUrl: '/src/assets/images/artist_aetherial_voyager_1797418853884.jpg',
        headerUrl: '/src/assets/images/album_neon_odyssey_1797418509782.jpg',
        bio: 'Independent generative music creator publishing exclusive neural audio compositions.',
        aboutStory: 'Pioneering new forms of algorithmic and neural synthesis on the AetherWave platform.',
        aiToolStack: ['Google Lyria', 'Suno v3.5'],
        genre: 'Electronic / Generative',
        monthlyListeners: 12400,
        totalStreams: 28500,
        totalVotes: 490,
        galleryImages: [
          '/src/assets/images/artist_aetherial_voyager_1797418853884.jpg',
          '/src/assets/images/album_neon_odyssey_1797418509782.jpg'
        ],
        verified: true,
      });
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* Top Header */}
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onOpenPublish={() => setIsPublishOpen(true)}
      />

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 pb-28">
        {currentTab === 'explore' && (
          <ExploreView
            onOpenAudioMod={() => setCurrentTab('audiomod')}
            onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)}
            onOpenAddToPlaylist={(t) => setSelectedTrackForPlaylist(t)}
          />
        )}

        {currentTab === 'waves' && (
          <WavesView
            onOpenPublish={() => setIsPublishOpen(true)}
          />
        )}

        {currentTab === 'charts' && (
          <ChartsView
            onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)}
          />
        )}

        {currentTab === 'audiomod' && (
          <AudioModStudio />
        )}

        {currentTab === 'playlists' && (
          <PlaylistsView
            onOpenTrackDetails={(t) => setSelectedTrackForDetails(t)}
          />
        )}

        {currentTab === 'analytics' && (
          <CreatorAnalytics />
        )}
      </main>

      {/* Sticky Bottom Player (Streaming only, no downloads) */}
      <BottomPlayer
        onOpenAudioMod={() => setCurrentTab('audiomod')}
        onOpenInfo={() => {
          if (activeTrack) setSelectedTrackForDetails(activeTrack);
        }}
      />

      {/* Modals */}
      <PublishModal
        isOpen={isPublishOpen}
        onClose={() => setIsPublishOpen(false)}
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
        onClose={() => setSelectedArtist(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <MusicProvider>
      <MainApp />
    </MusicProvider>
  );
}
