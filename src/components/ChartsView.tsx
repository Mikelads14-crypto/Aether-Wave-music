import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track } from '../types/music';
import { 
  Trophy, 
  Flame, 
  Play, 
  Pause, 
  Heart, 
  TrendingUp, 
  Layers, 
  Sparkles,
  Info
} from 'lucide-react';

interface ChartsViewProps {
  onOpenTrackDetails: (track: Track) => void;
}

export const ChartsView: React.FC<ChartsViewProps> = ({ onOpenTrackDetails }) => {
  const { 
    tracks, 
    activeTrack, 
    isPlaying, 
    playTrack, 
    togglePlay, 
    userVotes, 
    toggleVote, 
    isExplicitFilterClean 
  } = useMusic();

  const [chartMode, setChartMode] = useState<'voted' | 'plays' | 'trending'>('voted');

  const visibleTracks = tracks.filter(t => !isExplicitFilterClean || !t.isExplicit);

  const sortedTracks = [...visibleTracks].sort((a, b) => {
    if (chartMode === 'voted') return b.voteCount - a.voteCount;
    if (chartMode === 'plays') return b.playCount - a.playCount;
    // Trending: weighted composite of votes and plays
    const scoreA = a.voteCount * 10 + a.playCount * 0.1;
    const scoreB = b.voteCount * 10 + b.playCount * 0.1;
    return scoreB - scoreA;
  });

  return (
    <div className="space-y-6 pb-20">
      {/* Header and Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-yellow-400" />
            <span>AI Music Leaderboard & Charts</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Official community-curated charts ranked by verified streams and real-time upvotes
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl shrink-0">
          <button
            onClick={() => setChartMode('voted')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              chartMode === 'voted'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Heart className="w-3.5 h-3.5 text-red-400" />
            <span>Top Voted</span>
          </button>

          <button
            onClick={() => setChartMode('plays')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              chartMode === 'plays'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Most Streamed</span>
          </button>

          <button
            onClick={() => setChartMode('trending')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              chartMode === 'trending'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            <span>Viral Velocity</span>
          </button>
        </div>
      </div>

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
              <div className="text-2xl font-black font-mono tracking-tighter shrink-0 w-8 text-center">
                #{idx + 1}
              </div>

              <div className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-neutral-700/60">
                <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
                <button
                  onClick={() => {
                    if (isCurrent) togglePlay();
                    else playTrack(track);
                  }}
                  className="absolute inset-0 bg-neutral-950/40 flex items-center justify-center transition-opacity hover:opacity-100"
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
                    <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded">
                      E
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-400 truncate">{track.artistName}</p>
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

      {/* Complete High-Density Leaderboard Table */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-800 bg-neutral-900/80 text-[11px] font-mono uppercase text-neutral-400 tracking-wider">
                <th className="py-3 px-4 w-12 text-center">#</th>
                <th className="py-3 px-4">Track & Artist</th>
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
                    {/* Rank */}
                    <td className="py-3 px-4 text-center font-mono font-bold text-neutral-400 tabular-nums">
                      {index + 1}
                    </td>

                    {/* Track info */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="relative w-10 h-10 rounded overflow-hidden shrink-0 group">
                          <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
                          <button
                            onClick={() => {
                              if (isCurrent) togglePlay();
                              else playTrack(track);
                            }}
                            className="absolute inset-0 bg-neutral-950/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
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
                                className="px-1 py-0.2 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded shrink-0 leading-none"
                              >
                                E
                              </span>
                            )}
                          </div>
                          <span className="text-neutral-400 truncate block text-[11px]">
                            {track.artistName}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* AI Model */}
                    <td className="py-3 px-4 hidden md:table-cell font-mono text-[11px] text-cyan-400">
                      {track.aiTool}
                    </td>

                    {/* Genre */}
                    <td className="py-3 px-4 hidden lg:table-cell text-neutral-400">
                      {track.genre}
                    </td>

                    {/* Plays Count */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-300">
                      {track.playCount.toLocaleString()}
                    </td>

                    {/* Vote Count */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-400 font-bold">
                      {track.voteCount}
                    </td>

                    {/* Interactive Vote and Info */}
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => toggleVote(track.id)}
                          className={`p-1.5 rounded-md transition-colors ${
                            isVoted
                              ? 'text-red-400 bg-red-950/60'
                              : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                          }`}
                          title={isVoted ? "Remove vote" : "Vote for this track"}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
                        </button>

                        <button
                          onClick={() => onOpenTrackDetails(track)}
                          className="p-1.5 text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 rounded-md transition-colors"
                          title="Prompt info"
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
    </div>
  );
};
