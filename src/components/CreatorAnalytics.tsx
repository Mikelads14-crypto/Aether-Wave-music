import React from 'react';
import { useMusic } from '../context/MusicContext';
import { 
  BarChart3, 
  Play, 
  Heart, 
  Eye, 
  TrendingUp, 
  Disc, 
  Layers, 
  Video, 
  Users, 
  Award,
  Sparkles
} from 'lucide-react';

export const CreatorAnalytics: React.FC = () => {
  const { tracks, albums, waves, user } = useMusic();

  const totalPlays = tracks.reduce((acc, t) => acc + t.playCount, 0);
  const totalVotes = tracks.reduce((acc, t) => acc + t.voteCount, 0);
  const totalWaveViews = waves.reduce((acc, w) => acc + w.views, 0);
  const totalWaveLikes = waves.reduce((acc, w) => acc + w.likes, 0);

  const singlePlays = tracks.filter(t => t.releaseType === 'single').reduce((acc, t) => acc + t.playCount, 0);
  const epPlays = tracks.filter(t => t.releaseType === 'ep').reduce((acc, t) => acc + t.playCount, 0);
  const albumPlays = tracks.filter(t => t.releaseType === 'album').reduce((acc, t) => acc + t.playCount, 0);

  const topTracks = [...tracks].sort((a, b) => b.playCount - a.playCount);

  return (
    <div className="space-y-8 pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-cyan-400" />
            <span>Creator Stream & Audience Analytics</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Real-time verified streaming performance, community upvotes, and Wave video metrics across your catalog
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-300">
          <Users className="w-4 h-4 text-cyan-400" />
          <span>Creator Profile: {user?.displayName || 'Active Studio'}</span>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        {/* Total Verified Plays */}
        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Verified Streams</span>
            <Play className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
            {totalPlays.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">
            Streams &ge; 3s qualified
          </span>
        </div>

        {/* Community Votes */}
        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Community Votes</span>
            <Heart className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-400 tabular-nums">
            {totalVotes.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">
            Voter approval index
          </span>
        </div>

        {/* Waves Short Views */}
        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Wave Video Views</span>
            <Video className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-pink-400 tabular-nums">
            {totalWaveViews.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">
            Across {waves.length} short waves
          </span>
        </div>

        {/* Completion Rate */}
        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Average Completion</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-400 tabular-nums">
            84.2%
          </div>
          <span className="text-[11px] text-neutral-500">
            Listener retention score
          </span>
        </div>
      </div>

      {/* Stream Distribution & Top Tracks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Release Format Share */}
        <div className="lg:col-span-6 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Stream Share by Release Format
          </h3>

          <div className="space-y-4 font-mono text-xs">
            <div>
              <div className="flex justify-between text-neutral-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Disc className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Singles</span>
                </span>
                <span className="tabular-nums font-bold text-white">
                  {singlePlays.toLocaleString()} streams ({Math.round((singlePlays / (totalPlays || 1)) * 100)}%)
                </span>
              </div>
              <div className="w-full h-2 bg-neutral-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400 rounded-full"
                  style={{ width: `${Math.min(100, (singlePlays / (totalPlays || 1)) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-neutral-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-violet-400" />
                  <span>EP's</span>
                </span>
                <span className="tabular-nums font-bold text-white">
                  {epPlays.toLocaleString()} streams ({Math.round((epPlays / (totalPlays || 1)) * 100)}%)
                </span>
              </div>
              <div className="w-full h-2 bg-neutral-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-violet-400 rounded-full"
                  style={{ width: `${Math.min(100, (epPlays / (totalPlays || 1)) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-neutral-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-pink-400" />
                  <span>Full-Length Albums</span>
                </span>
                <span className="tabular-nums font-bold text-white">
                  {albumPlays.toLocaleString()} streams ({Math.round((albumPlays / (totalPlays || 1)) * 100)}%)
                </span>
              </div>
              <div className="w-full h-2 bg-neutral-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-pink-400 rounded-full"
                  style={{ width: `${Math.min(100, (albumPlays / (totalPlays || 1)) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Top Streamed AI Tracks */}
        <div className="lg:col-span-6 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Most Played AI Releases
          </h3>

          <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
            {topTracks.slice(0, 6).map((track, i) => (
              <div
                key={track.id}
                className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 text-xs"
              >
                <div className="flex items-center gap-2.5 truncate">
                  <span className="font-mono text-neutral-500 w-4 text-center">{i + 1}</span>
                  <img src={track.coverUrl} alt={track.title} className="w-7 h-7 rounded object-cover" />
                  <div className="min-w-0">
                    <span className="font-semibold text-white truncate block">{track.title}</span>
                    <span className="text-[10px] font-mono text-cyan-400">{track.aiTool}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-right">
                  <span className="text-white font-bold">{track.playCount.toLocaleString()} plays</span>
                  <span className="text-neutral-400">{track.voteCount} votes</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
