import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track } from '../types/music';
import { Artwork } from './MediaFallback';
import {
  Trophy,
  Flame,
  Play,
  Pause,
  Heart,
  TrendingUp,
  Info,
  Plus,
} from 'lucide-react';

interface ChartsViewProps {
  onOpenTrackDetails: (track: Track) => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
  onOpenPublish: () => void;
}

export const ChartsView: React.FC<ChartsViewProps> = ({
  onOpenTrackDetails,
  onViewArtist,
  onOpenPublish,
}) => {
  const {
    tracks,
    activeTrack,
    isPlaying,
    playTrack,
    togglePlay,
    userVotes,
    toggleVote,
    isExplicitFilterClean,
  } = useMusic();

  const [chartMode, setChartMode] = useState<'voted' | 'plays' | 'trending'>('voted');

  const visibleTracks = tracks.filter((t) => !isExplicitFilterClean || !t.isExplicit);

  const sortedTracks = [...visibleTracks].sort((a, b) => {
    if (chartMode === 'voted') return b.voteCount - a.voteCount || b.playCount - a.playCount;
    if (chartMode === 'plays') return b.playCount - a.playCount || b.voteCount - a.voteCount;
    const scoreA = a.voteCount * 10 + a.playCount * 0.1;
    const scoreB = b.voteCount * 10 + b.playCount * 0.1;
    return scoreB - scoreA;
  });

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-yellow-400" />
            <span>Leaderboard &amp; Charts</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Community charts ranked by verified streams and real-time upvotes
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setChartMode('voted')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              chartMode === 'voted'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Heart className="w-3.5 h-3.5 text-red-400" />
            <span>Top Voted</span>
          </button>

          <button
            type="button"
            onClick={() => setChartMode('plays')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              chartMode === 'plays'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Most Streamed</span>
          </button>

          <button
            type="button"
            onClick={() => setChartMode('trending')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              chartMode === 'trending'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            <span>Trending</span>
          </button>
        </div>
      </div>

      {sortedTracks.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-3">
          <Trophy className="w-10 h-10 text-neutral-600 mx-auto" />
          <p className="text-sm text-neutral-300">
            {tracks.length === 0
              ? 'No tracks on the charts yet.'
              : 'All published tracks are currently hidden by the Clean filter.'}
          </p>
          {tracks.length === 0 && (
            <button
              type="button"
              onClick={onOpenPublish}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Drop Your First Track</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Top 3 Podium Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sortedTracks.slice(0, 3).map((track, idx) => {
              const rankColors = [
                'border-yellow-500/50 from-yellow-950/30 to-neutral-900 text-yellow-400',
                'border-slate-400/50 from-slate-900/50 to-neutral-900 text-slate-300',
                'border-amber-700/50 from-amber-950/30 to-neutral-900 text-amber-500',
              ];
              const isCurrent = isPlaying && activeTrack?.id === track.id;

              return (
                <div
                  key={track.id}
                  className={`relative overflow-hidden rounded-xl border bg-gradient-to-b p-4 flex items-center gap-4 ${rankColors[idx]}`}
                >
                  <div className="text-2xl font-black font-mono tracking-tighter shrink-0 w-8 text-center tabular-nums">
                    #{idx + 1}
                  </div>

                  <div className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-neutral-700/60 group">
                    <Artwork
                      src={track.coverUrl}
                      alt={track.title}
                      seed={track.id}
                      className="w-full h-full object-cover"
                      iconClassName="w-6 h-6 text-cyan-400/70"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (isCurrent) togglePlay();
                        else playTrack(track);
                      }}
                      className="absolute inset-0 bg-neutral-950/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      {isCurrent ? (
                        <Pause className="w-5 h-5 text-white fill-current" />
                      ) : (
                        <Play className="w-5 h-5 text-white fill-current ml-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-bold text-white truncate">{track.title}</h3>
                      {track.isExplicit && (
                        <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded shrink-0">
                          E
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewArtist(track.creatorId, track.artistName)}
                      className="text-xs text-neutral-400 hover:text-cyan-400 truncate block max-w-full text-left transition-colors"
                    >
                      {track.artistName}
                    </button>
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-neutral-400 mt-1">
                      <span className="text-cyan-400 font-semibold">{track.voteCount} votes</span>
                      <span>·</span>
                      <span>{track.playCount.toLocaleString()} plays</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Leaderboard Table */}
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-800 bg-neutral-900/80 text-[11px] font-mono uppercase text-neutral-400 tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">#</th>
                    <th className="py-3 px-4">Track &amp; Artist</th>
                    <th className="py-3 px-4 hidden md:table-cell">AI Model</th>
                    <th className="py-3 px-4 hidden lg:table-cell">Genre</th>
                    <th className="py-3 px-4 text-right">Streams</th>
                    <th className="py-3 px-4 text-right">Votes</th>
                    <th className="py-3 px-4 w-24 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60 text-xs">
                  {sortedTracks.map((track, index) => {
                    const isCurrent = isPlaying && activeTrack?.id === track.id;
                    const isVoted = userVotes.has(track.id);

                    return (
                      <tr
                        key={track.id}
                        className={`hover:bg-neutral-800/40 transition-colors ${
                          activeTrack?.id === track.id ? 'bg-cyan-950/20' : ''
                        }`}
                      >
                        <td className="py-3 px-4 text-center font-mono font-bold text-neutral-400 tabular-nums">
                          {index + 1}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="relative w-10 h-10 rounded overflow-hidden shrink-0 group border border-neutral-800">
                              <Artwork
                                src={track.coverUrl}
                                alt={track.title}
                                seed={track.id}
                                className="w-full h-full object-cover"
                                iconClassName="w-4 h-4 text-cyan-400/70"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (isCurrent) togglePlay();
                                  else playTrack(track);
                                }}
                                className="absolute inset-0 bg-neutral-950/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                {isCurrent ? (
                                  <Pause className="w-4 h-4 text-cyan-400 fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 text-cyan-400 fill-current ml-0.5" />
                                )}
                              </button>
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-white truncate max-w-[180px] sm:max-w-xs">
                                  {track.title}
                                </span>
                                {track.isExplicit && (
                                  <span
                                    title="Explicit content"
                                    className="px-1 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded shrink-0 leading-none"
                                  >
                                    E
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onViewArtist(track.creatorId, track.artistName)}
                                className="text-neutral-400 hover:text-cyan-400 truncate block text-[11px] text-left transition-colors"
                              >
                                {track.artistName}
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 hidden md:table-cell font-mono text-[11px] text-cyan-400">
                          {track.aiTool}
                        </td>

                        <td className="py-3 px-4 hidden lg:table-cell text-neutral-400">
                          {track.genre}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-300">
                          {track.playCount.toLocaleString()}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-400 font-bold">
                          {track.voteCount}
                        </td>

                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleVote(track.id)}
                              className={`p-1.5 rounded-md transition-colors ${
                                isVoted
                                  ? 'text-red-400 bg-red-950/60'
                                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                              }`}
                              title={isVoted ? 'Remove vote' : 'Vote for this track'}
                            >
                              <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenTrackDetails(track)}
                              className="p-1.5 text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 rounded-md transition-colors"
                              title="Track details"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
