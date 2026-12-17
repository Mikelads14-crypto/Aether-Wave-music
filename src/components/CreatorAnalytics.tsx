import React from 'react';
import { useMusic } from '../context/MusicContext';
import { Artwork } from './MediaFallback';
import {
  BarChart3,
  Play,
  Heart,
  Disc,
  Layers,
  Video,
  Users,
} from 'lucide-react';

export const CreatorAnalytics: React.FC = () => {
  const { tracks, albums, waves, user, artistProfiles, getFollowerCount, followedArtistIds } = useMusic();

  const totalPlays = tracks.reduce((acc, t) => acc + t.playCount, 0);
  const totalVotes = tracks.reduce((acc, t) => acc + t.voteCount, 0);
  const totalWaveViews = waves.reduce((acc, w) => acc + w.views, 0);
  const deluxeCount = albums.filter((a) => a.isDeluxe).length;
  const totalDiscs = albums.reduce((acc, a) => acc + Math.max(1, a.discs?.length || 1), 0);
  const totalReleases = tracks.filter((t) => !t.albumId).length + albums.length;
  const myFollowers = user ? getFollowerCount(user.uid) : 0;

  const singlePlays = tracks
    .filter((t) => t.releaseType === 'single')
    .reduce((acc, t) => acc + t.playCount, 0);
  const epPlays = tracks
    .filter((t) => t.releaseType === 'ep')
    .reduce((acc, t) => acc + t.playCount, 0);
  const albumPlays = tracks
    .filter((t) => t.releaseType === 'album')
    .reduce((acc, t) => acc + t.playCount, 0);

  const topTracks = [...tracks].sort((a, b) => b.playCount - a.playCount || b.voteCount - a.voteCount);
  const profileName = (user && artistProfiles[user.uid]?.name) || user?.displayName || 'Active Studio';

  return (
    <div className="space-y-8 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-cyan-400" />
            <span>Creator Stream & Audience Analytics</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Verified streaming plays, community upvotes, and Wave video metrics across published releases
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-300">
          <Users className="w-4 h-4 text-cyan-400" />
          <span>{profileName}</span>
        </div>
      </div>

      {/* KPI Metric Cards — real counts only */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 font-mono">
        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Followers</span>
            <Users className="w-4 h-4 text-violet-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-violet-300 tabular-nums">
            {myFollowers.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">
            Following {followedArtistIds.size}
          </span>
        </div>

        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Verified Streams</span>
            <Play className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
            {totalPlays.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">Plays &ge; 3s qualified</span>
        </div>

        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Community Votes</span>
            <Heart className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-400 tabular-nums">
            {totalVotes.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">Across {tracks.length} tracks</span>
        </div>

        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Wave Video Views</span>
            <Video className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-pink-400 tabular-nums">
            {totalWaveViews.toLocaleString()}
          </div>
          <span className="text-[11px] text-neutral-500">
            Across {waves.length} short {waves.length === 1 ? 'wave' : 'waves'}
          </span>
        </div>

        <div className="p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Published Releases</span>
            <Layers className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-400 tabular-nums">
            {totalReleases}
          </div>
          <span className="text-[11px] text-neutral-500">
            {deluxeCount} deluxe · {totalDiscs} {totalDiscs === 1 ? 'disc' : 'discs'}
          </span>
        </div>
      </div>

      {/* Stream Distribution & Top Tracks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Stream Share by Release Format
          </h3>

          <div className="space-y-4 font-mono text-xs">
            {[
              { label: 'Singles', count: singlePlays, icon: <Disc className="w-3.5 h-3.5 text-cyan-400" />, bar: 'bg-cyan-400' },
              { label: "EP's", count: epPlays, icon: <Layers className="w-3.5 h-3.5 text-violet-400" />, bar: 'bg-violet-400' },
              { label: 'Full-Length Albums', count: albumPlays, icon: <Layers className="w-3.5 h-3.5 text-pink-400" />, bar: 'bg-pink-400' },
            ].map((row) => {
              const pct = totalPlays > 0 ? Math.round((row.count / totalPlays) * 100) : 0;
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-neutral-300 mb-1">
                    <span className="flex items-center gap-1.5">
                      {row.icon}
                      <span>{row.label}</span>
                    </span>
                    <span className="tabular-nums font-bold text-white">
                      {row.count.toLocaleString()} streams ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-950 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${row.bar} rounded-full transition-all`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-4">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Most Played Releases
          </h3>

          {topTracks.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-neutral-800 rounded-xl text-xs text-neutral-500">
              No tracks published yet. Drop your first release to track verified streams and votes here.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
              {topTracks.slice(0, 6).map((track, i) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 text-xs gap-3"
                >
                  <div className="flex items-center gap-2.5 truncate min-w-0">
                    <span className="font-mono text-neutral-500 w-4 text-center shrink-0">{i + 1}</span>
                    <div className="w-7 h-7 rounded overflow-hidden shrink-0 border border-neutral-800">
                      <Artwork
                        src={track.coverUrl}
                        alt={track.title}
                        seed={track.id}
                        className="w-full h-full object-cover"
                        iconClassName="w-3.5 h-3.5 text-cyan-400/70"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-white truncate">{track.title}</span>
                        {track.isExplicit && (
                          <span className="px-1 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded leading-none">
                            E
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-cyan-400 truncate block">
                        {track.aiTool}
                        {track.discNumber && track.albumId ? ` · Disc ${track.discNumber}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-right shrink-0">
                    <span className="text-white font-bold">{track.playCount.toLocaleString()} plays</span>
                    <span className="text-neutral-400">{track.voteCount} votes</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
