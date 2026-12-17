import React from 'react';
import { Artist, Track, Album } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { 
  X, 
  CheckCircle2, 
  Play, 
  Pause, 
  Disc, 
  Layers, 
  Heart, 
  Radio, 
  Sparkles,
  ExternalLink,
  Users
} from 'lucide-react';

interface ArtistProfileModalProps {
  artist: Artist | null;
  onClose: () => void;
}

export const ArtistProfileModal: React.FC<ArtistProfileModalProps> = ({ artist, onClose }) => {
  const { 
    tracks, 
    albums, 
    activeTrack, 
    isPlaying, 
    playTrack, 
    togglePlay, 
    userVotes, 
    toggleVote 
  } = useMusic();

  if (!artist) return null;

  const artistTracks = tracks.filter(t => t.creatorId === artist.id || t.artistName.toLowerCase().includes(artist.name.toLowerCase()));
  const artistAlbums = albums.filter(a => a.creatorId === artist.id || a.artistName.toLowerCase().includes(artist.name.toLowerCase()));

  const handlePlayDiscography = () => {
    if (artistTracks.length > 0) {
      playTrack(artistTracks[0]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="relative bg-neutral-900 border border-neutral-800 rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl my-auto">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-neutral-950/70 hover:bg-neutral-950 text-neutral-300 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Visual Banner */}
        <div className="relative h-48 sm:h-60 w-full overflow-hidden bg-neutral-950">
          <img
            src={artist.headerUrl}
            alt={artist.name}
            className="w-full h-full object-cover opacity-60 filter blur-xs"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-900 via-neutral-900/60 to-transparent" />
        </div>

        {/* Artist Profile Body */}
        <div className="relative px-6 pb-6 pt-0 space-y-6">
          {/* Avatar and Primary Identity Lockup */}
          <div className="flex flex-col sm:flex-row items-center sm:items-end justify-between gap-4 -mt-16 sm:-mt-20">
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 text-center sm:text-left">
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border-4 border-neutral-900 shadow-2xl bg-neutral-950 shrink-0">
                <img
                  src={artist.avatarUrl}
                  alt={artist.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    {artist.name}
                  </h2>
                  {artist.verified && (
                    <CheckCircle2 className="w-5 h-5 text-cyan-400 fill-cyan-400/20 shrink-0" />
                  )}
                </div>
                <p className="text-xs font-mono text-cyan-400">{artist.handle} · {artist.genre}</p>
              </div>
            </div>

            {/* Play Discography CTA */}
            <button
              onClick={handlePlayDiscography}
              className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all text-xs"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
              <span>Play Artist Mix</span>
            </button>
          </div>

          {/* KPI Statistics Bar */}
          <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800 text-center font-mono">
            <div>
              <span className="text-[11px] text-neutral-500 block uppercase">Monthly Listeners</span>
              <span className="text-sm sm:text-base font-bold text-white tabular-nums">
                {artist.monthlyListeners.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-neutral-500 block uppercase">Total Streams</span>
              <span className="text-sm sm:text-base font-bold text-cyan-400 tabular-nums">
                {artist.totalStreams.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-neutral-500 block uppercase">Community Votes</span>
              <span className="text-sm sm:text-base font-bold text-violet-400 tabular-nums">
                {artist.totalVotes.toLocaleString()}
              </span>
            </div>
          </div>

          {/* About the Artist & Bio */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-300 font-mono">
              About the Artist
            </h3>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed bg-neutral-950/40 p-4 rounded-xl border border-neutral-800/80">
              {artist.aboutStory}
            </p>
          </div>

          {/* AI Tool Stack */}
          <div className="space-y-2">
            <h4 className="text-xs font-mono uppercase text-neutral-400">AI Model & Neural Synthesis Stack</h4>
            <div className="flex flex-wrap gap-2">
              {artist.aiToolStack.map((tool, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-cyan-300 font-mono text-xs"
                >
                  {tool}
                </span>
              ))}
            </div>
          </div>

          {/* Artist Image Gallery */}
          {artist.galleryImages && artist.galleryImages.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-mono uppercase text-neutral-400">Studio & Artwork Gallery</h4>
              <div className="grid grid-cols-3 gap-3">
                {artist.galleryImages.map((imgUrl, i) => (
                  <div key={i} className="aspect-square rounded-xl overflow-hidden border border-neutral-800 bg-neutral-950 group">
                    <img
                      src={imgUrl}
                      alt={`${artist.name} studio gallery ${i + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Artist Discography (Singles, EPs, Albums) */}
          <div className="space-y-3 pt-2 border-t border-neutral-800">
            <h4 className="text-xs font-mono uppercase text-neutral-300 font-bold">
              Discography & Published Tracks ({artistTracks.length})
            </h4>

            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
              {artistTracks.map((track, idx) => {
                const isCurrent = isPlaying && activeTrack?.id === track.id;
                const isVoted = userVotes.has(track.id);

                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-neutral-950/60 hover:bg-neutral-800/80 transition-colors text-xs"
                  >
                    <div className="flex items-center gap-3 truncate">
                      <span className="font-mono text-neutral-500 w-4 text-center">{idx + 1}</span>
                      <img src={track.coverUrl} alt={track.title} className="w-8 h-8 rounded object-cover" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-white truncate max-w-[180px]">{track.title}</span>
                          {track.isExplicit && (
                            <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded">
                              E
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-neutral-400">{track.releaseType.toUpperCase()} · {track.genre}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 font-mono tabular-nums text-neutral-400 shrink-0">
                      <span>{track.playCount.toLocaleString()} plays</span>
                      <button
                        onClick={() => toggleVote(track.id)}
                        className={`p-1 rounded ${isVoted ? 'text-red-400' : 'text-neutral-500 hover:text-white'}`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        onClick={() => {
                          if (isCurrent) togglePlay();
                          else playTrack(track);
                        }}
                        className="p-1.5 rounded-md bg-cyan-500 text-neutral-950 hover:bg-cyan-400 transition-colors"
                      >
                        {isCurrent ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
