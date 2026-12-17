import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track, Album } from '../types/music';
import { 
  Play, 
  Pause, 
  Heart, 
  Sparkles, 
  Calendar, 
  Clock, 
  Disc, 
  Layers, 
  SlidersHorizontal, 
  Plus, 
  Search, 
  ChevronRight,
  Info
} from 'lucide-react';

interface ExploreViewProps {
  onOpenAudioMod: () => void;
  onOpenTrackDetails: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onOpenPublish: () => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({ 
  onOpenAudioMod, 
  onOpenTrackDetails,
  onOpenAddToPlaylist,
  onOpenPublish
}) => {
  const { 
    tracks, 
    albums, 
    activeTrack, 
    isPlaying, 
    playTrack, 
    togglePlay, 
    userVotes, 
    toggleVote,
    isExplicitFilterClean 
  } = useMusic();

  const [activeFilter, setActiveFilter] = useState<'all' | 'single' | 'ep' | 'album' | 'scheduled'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlbumModal, setSelectedAlbumModal] = useState<Album | null>(null);

  // Filtered tracks
  const filteredTracks = tracks.filter(track => {
    // Explicit filter check
    if (isExplicitFilterClean && track.isExplicit) return false;

    // Type / Status filter
    if (activeFilter === 'single' && track.releaseType !== 'single') return false;
    if (activeFilter === 'ep' && track.releaseType !== 'ep') return false;
    if (activeFilter === 'album' && track.releaseType !== 'album') return false;
    if (activeFilter === 'scheduled' && track.status !== 'scheduled') return false;

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match = track.title.toLowerCase().includes(q) ||
        track.artistName.toLowerCase().includes(q) ||
        track.aiTool.toLowerCase().includes(q) ||
        track.genre.toLowerCase().includes(q);
      if (!match) return false;
    }

    return true;
  });

  // Filtered albums
  const filteredAlbums = albums.filter(album => {
    if (isExplicitFilterClean && album.isExplicit) return false;
    if (activeFilter === 'single') return false;
    if (activeFilter === 'ep' && album.releaseType !== 'ep') return false;
    if (activeFilter === 'album' && album.releaseType !== 'album') return false;
    if (activeFilter === 'scheduled' && album.status !== 'scheduled') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return album.title.toLowerCase().includes(q) ||
        album.artistName.toLowerCase().includes(q) ||
        album.genre.toLowerCase().includes(q);
    }
    return true;
  });

  const featuredTrack = tracks[0];

  return (
    <div className="space-y-10 pb-16">
      {/* Hero Showcase: Featured AI Release OR Welcome Banner */}
      {featuredTrack ? (
        <section className="relative overflow-hidden rounded-2xl border border-neutral-800 bg-gradient-to-br from-neutral-900 via-neutral-900/90 to-neutral-950 p-6 md:p-8">
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left: Album Cover Art */}
            <div className="lg:col-span-5 relative group">
              <img
                src={featuredTrack.coverUrl}
                alt={featuredTrack.title}
                className="w-full aspect-square max-w-sm mx-auto rounded-xl object-cover border border-neutral-700/60 shadow-2xl shadow-cyan-950/40"
              />
              {featuredTrack.isExplicit && (
                <div className="absolute top-3 left-3 bg-neutral-950/80 backdrop-blur-md border border-neutral-700 text-red-400 font-bold text-xs px-2 py-0.5 rounded">
                  EXPLICIT [E]
                </div>
              )}
            </div>

            {/* Right: Metadata & Direct Action */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
              <div className="flex items-center gap-2 text-xs text-neutral-400 font-mono">
                <span className="text-cyan-400 font-semibold uppercase tracking-wider">Featured Release</span>
                <span>·</span>
                <span>{featuredTrack.releaseType.toUpperCase()}</span>
                <span>·</span>
                <span>{featuredTrack.genre}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
                {featuredTrack.title}
              </h1>

              <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-2xl">
                {featuredTrack.description}
              </p>

              {/* AI Tool Details Box */}
              <div className="p-3.5 bg-neutral-950/60 border border-neutral-800 rounded-lg text-xs space-y-1.5 font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">AI Model Tool:</span>
                  <span className="text-cyan-400 font-semibold">{featuredTrack.aiTool}</span>
                </div>
                <div className="text-neutral-400 truncate">
                  <span className="text-neutral-500 mr-2">Prompt:</span>
                  <span className="text-neutral-300 italic">{featuredTrack.prompt}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => playTrack(featuredTrack)}
                  className="flex items-center gap-2 px-6 py-3 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all active:scale-95"
                >
                  {isPlaying && activeTrack?.id === featuredTrack.id ? (
                    <>
                      <Pause className="w-5 h-5 fill-current" />
                      <span>Pause Audio</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" />
                      <span>Stream Now</span>
                    </>
                  )}
                </button>

                <button
                  onClick={() => toggleVote(featuredTrack.id)}
                  className={`flex items-center gap-2 px-4 py-3 rounded-xl border transition-colors ${
                    userVotes.has(featuredTrack.id)
                      ? 'bg-red-950/50 border-red-800 text-red-400'
                      : 'bg-neutral-800/80 border-neutral-700 text-neutral-200 hover:border-neutral-600'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${userVotes.has(featuredTrack.id) ? 'fill-current text-red-400' : ''}`} />
                  <span className="font-mono tabular-nums text-xs">
                    {featuredTrack.voteCount} Votes
                  </span>
                </button>

                <button
                  onClick={() => onOpenTrackDetails(featuredTrack)}
                  className="p-3 rounded-xl bg-neutral-800/80 border border-neutral-700 text-neutral-300 hover:text-white transition-colors"
                  title="View Prompt & Liner Notes"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-2xl border border-neutral-800 bg-gradient-to-br from-neutral-900 via-neutral-900/90 to-neutral-950 p-8 sm:p-12 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center mx-auto shadow-xl shadow-cyan-500/20">
            <Disc className="w-8 h-8 text-white" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              AetherWave Music Publishing
            </h1>
            <p className="text-sm text-neutral-300 leading-relaxed">
              No music has been posted yet. Drop and publish real AI music files (.mp3, .wav), add system cover art, and share 1-minute video Waves with the community.
            </p>
          </div>

          <div className="pt-2">
            <button
              onClick={onOpenPublish}
              className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Drop Your First Release</span>
            </button>
          </div>
        </section>
      )}

      {/* Filter Bar & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2 border-b border-neutral-800/80 pb-4">
        {/* Filter Segmented Control */}
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto custom-scrollbar">
          {(['all', 'single', 'ep', 'album', 'scheduled'] as const).map((filter) => (
            <button
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                activeFilter === filter
                  ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {filter === 'all' && 'All Releases'}
              {filter === 'single' && 'Singles'}
              {filter === 'ep' && "EP's"}
              {filter === 'album' && 'Albums'}
              {filter === 'scheduled' && 'Scheduled Drops'}
            </button>
          ))}
        </div>

        {/* Live Search */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search title, artist, AI tool..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500/80 transition-colors"
          />
        </div>
      </div>

      {/* EP & Albums Collection Showcase (if showing all, EPs, or Albums) */}
      {(activeFilter === 'all' || activeFilter === 'ep' || activeFilter === 'album') && filteredAlbums.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-violet-400" />
                <span>Featured EPs & Full-Length Albums</span>
              </h2>
              <p className="text-xs text-neutral-400">Complete AI multi-track collections and conceptual beat tapes</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAlbums.map((album) => {
              const albumTracks = tracks.filter(t => album.trackIds.includes(t.id));
              const isFirstTrackPlaying = isPlaying && albumTracks.some(t => t.id === activeTrack?.id);

              return (
                <div
                  key={album.id}
                  className="group bg-neutral-900/60 border border-neutral-800 hover:border-neutral-700/80 rounded-xl p-4 transition-all duration-200 hover:shadow-xl hover:shadow-neutral-950 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="relative aspect-square rounded-lg overflow-hidden border border-neutral-800">
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <button
                        onClick={() => {
                          if (albumTracks.length > 0) playTrack(albumTracks[0]);
                        }}
                        className="absolute inset-0 bg-neutral-950/40 opacity-0 group-hover:opacity-100 backdrop-blur-[2px] flex items-center justify-center transition-opacity"
                      >
                        <div className="w-12 h-12 rounded-full bg-cyan-400 text-neutral-950 flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                          {isFirstTrackPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          )}
                        </div>
                      </button>

                      {album.isExplicit && (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-bold bg-neutral-950/80 border border-neutral-700 text-red-400 rounded">
                          EXPLICIT
                        </span>
                      )}

                      <span className="absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-mono bg-neutral-950/80 backdrop-blur-md border border-neutral-800 text-neutral-300 rounded">
                        {album.tracksCount} Tracks
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-neutral-400 font-mono mb-1">
                        <span className="uppercase text-violet-400 font-semibold">{album.releaseType}</span>
                        <span>{album.genre}</span>
                      </div>
                      <h3 className="text-base font-bold text-white group-hover:text-cyan-400 transition-colors truncate">
                        {album.title}
                      </h3>
                      <p className="text-xs text-neutral-400 truncate">{album.artistName}</p>
                    </div>

                    <p className="text-xs text-neutral-400 line-clamp-2">
                      {album.description}
                    </p>
                  </div>

                  {/* Album Footer: Tracks inspection & Play stats */}
                  <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between text-xs font-mono tabular-nums text-neutral-400">
                    <span className="text-cyan-400/90">{album.totalPlays.toLocaleString()} streams</span>
                    <button
                      onClick={() => setSelectedAlbumModal(album)}
                      className="flex items-center gap-1 text-xs text-neutral-300 hover:text-white transition-colors"
                    >
                      <span>Tracklist</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tracks Grid Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Disc className="w-5 h-5 text-cyan-400" />
              <span>
                {activeFilter === 'scheduled' ? 'Scheduled Upcoming Releases' : 'All Published AI Tracks'}
              </span>
            </h2>
            <p className="text-xs text-neutral-400">
              Listen to generative creations, inspect prompts, and vote for your favorites
            </p>
          </div>
        </div>

        {filteredTracks.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-neutral-800 rounded-xl bg-neutral-900/30">
            <p className="text-sm text-neutral-400">No tracks match your current filter or search query.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredTracks.map((track) => {
              const isCurrentTrackPlaying = isPlaying && activeTrack?.id === track.id;
              const isVoted = userVotes.has(track.id);

              return (
                <div
                  key={track.id}
                  className={`group bg-neutral-900/60 border rounded-xl p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-lg ${
                    activeTrack?.id === track.id
                      ? 'border-cyan-500/50 bg-neutral-900/90'
                      : 'border-neutral-800 hover:border-neutral-700/80'
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Artwork with Quick Play */}
                    <div className="relative aspect-square rounded-lg overflow-hidden border border-neutral-800 bg-neutral-950">
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />

                      <button
                        onClick={() => {
                          if (isCurrentTrackPlaying) togglePlay();
                          else playTrack(track);
                        }}
                        className="absolute inset-0 bg-neutral-950/40 opacity-0 group-hover:opacity-100 backdrop-blur-[2px] flex items-center justify-center transition-opacity"
                      >
                        <div className="w-10 h-10 rounded-full bg-cyan-400 text-neutral-950 flex items-center justify-center shadow-md transform group-hover:scale-110 transition-transform">
                          {isCurrentTrackPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </div>
                      </button>

                      {/* Explicit Badge [E] */}
                      {track.isExplicit && (
                        <span 
                          title="Explicit Content"
                          className="absolute top-2 left-2 px-1.5 py-0.5 text-[9px] font-bold bg-neutral-950/90 border border-neutral-700 text-red-400 rounded leading-none"
                        >
                          E
                        </span>
                      )}

                      {/* Scheduled Status Tag */}
                      {track.status === 'scheduled' && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-mono bg-amber-950/90 border border-amber-700/80 text-amber-300 rounded flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Pre-Release</span>
                        </div>
                      )}
                    </div>

                    {/* Metadata */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-400 font-mono mb-0.5">
                        <span className="uppercase text-cyan-400">{track.releaseType}</span>
                        <span className="truncate">{track.genre}</span>
                      </div>
                      <h4 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors truncate">
                        {track.title}
                      </h4>
                      <p className="text-xs text-neutral-400 truncate">{track.artistName}</p>
                    </div>

                    {/* AI Tool tag & description */}
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                      <span className="px-1.5 py-0.5 rounded bg-neutral-800 border border-neutral-700/50 font-mono text-[10px] text-cyan-300">
                        {track.aiTool}
                      </span>
                      {track.albumTitle && (
                        <span className="text-[11px] text-neutral-500 truncate">
                          from {track.albumTitle}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Actions: Play count, Upvote, Add to Playlist */}
                  <div className="pt-3 mt-2 border-t border-neutral-800/80 flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums text-neutral-400 text-[11px]">
                      {track.playCount.toLocaleString()} plays
                    </span>

                    <div className="flex items-center gap-1">
                      {/* Add to Playlist button */}
                      <button
                        onClick={() => onOpenAddToPlaylist(track)}
                        title="Add to playlist"
                        className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-neutral-800 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>

                      {/* Track Details / Prompt Info */}
                      <button
                        onClick={() => onOpenTrackDetails(track)}
                        title="Inspect AI Prompt & Details"
                        className="p-1.5 text-neutral-400 hover:text-cyan-400 rounded hover:bg-neutral-800 transition-colors"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>

                      {/* Vote Button */}
                      <button
                        onClick={() => toggleVote(track.id)}
                        className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors ${
                          isVoted
                            ? 'bg-red-950/60 border border-red-800 text-red-400'
                            : 'bg-neutral-800 hover:bg-neutral-700/80 text-neutral-300'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current text-red-400' : ''}`} />
                        <span>{track.voteCount}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Album Modal Detail */}
      {selectedAlbumModal && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-start gap-4">
              <img
                src={selectedAlbumModal.coverUrl}
                alt={selectedAlbumModal.title}
                className="w-24 h-24 rounded-xl object-cover border border-neutral-800 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-mono text-cyan-400 uppercase">
                  {selectedAlbumModal.releaseType} · {selectedAlbumModal.genre}
                </div>
                <h3 className="text-xl font-bold text-white truncate">{selectedAlbumModal.title}</h3>
                <p className="text-xs text-neutral-400">{selectedAlbumModal.artistName}</p>
                <p className="text-xs text-neutral-300 mt-2">{selectedAlbumModal.description}</p>
              </div>
            </div>

            <div className="border-t border-neutral-800 pt-3 space-y-2">
              <h4 className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Tracks in Collection</h4>
              <div className="space-y-1.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                {tracks
                  .filter(t => selectedAlbumModal.trackIds.includes(t.id))
                  .map((t, idx) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 hover:bg-neutral-800/80 transition-colors text-xs"
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <span className="font-mono text-neutral-500 w-4">{idx + 1}.</span>
                        <span className="text-white font-medium truncate">{t.title}</span>
                        {t.isExplicit && (
                          <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 py-0.2 rounded">
                            E
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums text-neutral-400 shrink-0">
                        <span>{t.playCount.toLocaleString()} plays</span>
                        <button
                          onClick={() => playTrack(t)}
                          className="p-1 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500 hover:text-neutral-950 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedAlbumModal(null)}
                className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
