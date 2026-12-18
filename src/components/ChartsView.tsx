import React, { useMemo, useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track } from '../types/music';
import { Artwork, ArtistAvatar } from './MediaFallback';
import {
  CHART_PERIODS,
  CHART_PERIOD_MAP,
  ChartPeriod,
  TrackPeriodStats,
  formatPeriodDateLabel,
  getCurrentPeriodKeys,
  getTrackPeriodStats,
} from '../lib/chartPeriods';
import {
  Trophy,
  Flame,
  Play,
  Pause,
  Heart,
  TrendingUp,
  Info,
  Plus,
  Users,
  Music,
  Calendar,
  UserPlus,
  UserCheck,
} from 'lucide-react';

interface ChartsViewProps {
  onOpenTrackDetails: (track: Track) => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
  onOpenPublish: () => void;
}

type ChartTab = 'tracks' | 'artists';
type SortMode = 'voted' | 'plays' | 'trending' | 'followers';

interface RankedTrackEntry {
  track: Track;
  stats: TrackPeriodStats;
  createdMs: number;
}

interface RankedArtistEntry {
  id: string;
  name: string;
  avatarUrl: string;
  genre: string;
  followers: number;
  periodPlays: number;
  periodVotes: number;
  activeTracksCount: number;
  releasesCount: number;
  topTrack: Track | null;
  topTrackScore: number;
}

const PODIUM_STYLES = [
  'border-yellow-500/50 from-yellow-950/30 to-neutral-900 text-yellow-400',
  'border-slate-400/50 from-slate-900/50 to-neutral-900 text-slate-300',
  'border-amber-700/50 from-amber-950/30 to-neutral-900 text-amber-500',
];

function computeTrendScore(votes: number, plays: number): number {
  return votes * 10 + plays;
}

export const ChartsView: React.FC<ChartsViewProps> = ({
  onOpenTrackDetails,
  onViewArtist,
  onOpenPublish,
}) => {
  const {
    tracks,
    albums,
    artistProfiles,
    activeTrack,
    isPlaying,
    playTrack,
    playTrackList,
    togglePlay,
    userVotes,
    toggleVote,
    isExplicitFilterClean,
    followerCounts,
    getFollowerCount,
    isFollowingArtist,
    toggleFollowArtist,
    canManageContent,
  } = useMusic();

  const [chartTab, setChartTab] = useState<ChartTab>('tracks');
  const [period, setPeriod] = useState<ChartPeriod>('month');
  const [sortMode, setSortMode] = useState<SortMode>('voted');

  const periodConfig = CHART_PERIOD_MAP[period];
  const now = new Date();
  const periodKeys = getCurrentPeriodKeys(now);
  const periodDateLabel = formatPeriodDateLabel(period, now);
  const periodKeysSignature = `${periodKeys.day}|${periodKeys.week}|${periodKeys.month}`;

  const publishedTracks = useMemo(
    () => tracks.filter((t) => t.status !== 'scheduled'),
    [tracks]
  );

  const visibleTracks = useMemo(
    () => publishedTracks.filter((t) => !isExplicitFilterClean || !t.isExplicit),
    [publishedTracks, isExplicitFilterClean]
  );

  const visibleAlbums = useMemo(
    () =>
      albums.filter(
        (a) => a.status !== 'scheduled' && (!isExplicitFilterClean || !a.isExplicit)
      ),
    [albums, isExplicitFilterClean]
  );

  const { rankedTracks, totalEligibleTracks } = useMemo(() => {
    const keys = {
      day: periodKeysSignature.split('|')[0],
      week: periodKeysSignature.split('|')[1],
      month: periodKeysSignature.split('|')[2],
    };
    const entries: RankedTrackEntry[] = [];
    for (const track of visibleTracks) {
      const stats = getTrackPeriodStats(track, period, keys);
      if (!stats.activeInPeriod) continue;
      const parsed = track.createdAt ? Date.parse(track.createdAt) : 0;
      entries.push({
        track,
        stats,
        createdMs: Number.isFinite(parsed) ? parsed : 0,
      });
    }

    entries.sort((a, b) => {
      if (sortMode === 'plays') {
        return (
          b.stats.plays - a.stats.plays ||
          b.stats.votes - a.stats.votes ||
          b.createdMs - a.createdMs
        );
      }
      if (sortMode === 'trending') {
        return (
          computeTrendScore(b.stats.votes, b.stats.plays) -
            computeTrendScore(a.stats.votes, a.stats.plays) ||
          b.stats.plays - a.stats.plays ||
          b.createdMs - a.createdMs
        );
      }
      return (
        b.stats.votes - a.stats.votes ||
        b.stats.plays - a.stats.plays ||
        b.createdMs - a.createdMs
      );
    });

    return {
      rankedTracks: entries.slice(0, periodConfig.limit),
      totalEligibleTracks: entries.length,
    };
  }, [visibleTracks, period, periodKeysSignature, sortMode, periodConfig.limit]);

  const rankedTrackList = useMemo(() => rankedTracks.map((e) => e.track), [rankedTracks]);

  const { rankedArtists, totalEligibleArtists } = useMemo(() => {
    const keys = {
      day: periodKeysSignature.split('|')[0],
      week: periodKeysSignature.split('|')[1],
      month: periodKeysSignature.split('|')[2],
    };

    const map = new Map<string, RankedArtistEntry>();
    const ensureArtist = (
      id: string,
      fallbackName?: string,
      fallbackAvatar?: string,
      fallbackGenre?: string
    ): RankedArtistEntry => {
      const existing = map.get(id);
      if (existing) {
        if (!existing.avatarUrl && fallbackAvatar) existing.avatarUrl = fallbackAvatar;
        if (!existing.genre && fallbackGenre) existing.genre = fallbackGenre;
        return existing;
      }
      const prof = artistProfiles[id];
      const entry: RankedArtistEntry = {
        id,
        name: prof?.name || fallbackName || 'Artist',
        avatarUrl: prof?.avatarUrl || fallbackAvatar || '',
        genre: prof?.genre || fallbackGenre || '',
        followers: getFollowerCount(id),
        periodPlays: 0,
        periodVotes: 0,
        activeTracksCount: 0,
        releasesCount: 0,
        topTrack: null,
        topTrackScore: -1,
      };
      map.set(id, entry);
      return entry;
    };

    for (const album of visibleAlbums) {
      const entry = ensureArtist(
        album.creatorId,
        album.artistName,
        album.artistAvatarUrl,
        album.genre
      );
      entry.releasesCount += 1;
    }

    for (const track of visibleTracks) {
      const entry = ensureArtist(
        track.creatorId,
        track.artistName,
        track.artistAvatarUrl,
        track.genre
      );
      if (!track.albumId) {
        entry.releasesCount += 1;
      }
      const stats = getTrackPeriodStats(track, period, keys);
      if (stats.activeInPeriod) {
        entry.activeTracksCount += 1;
        entry.periodPlays += stats.plays;
        entry.periodVotes += stats.votes;
      }

      const score = stats.activeInPeriod
        ? computeTrendScore(stats.votes, stats.plays) + 1_000_000
        : computeTrendScore(track.voteCount, track.playCount);
      if (score > entry.topTrackScore) {
        entry.topTrackScore = score;
        entry.topTrack = track;
      }
    }

    if (sortMode === 'followers') {
      for (const prof of Object.values(artistProfiles)) {
        if (getFollowerCount(prof.id) > 0) {
          ensureArtist(prof.id, prof.name, prof.avatarUrl, prof.genre);
        }
      }
    }

    const filtered = Array.from(map.values()).filter((a) => {
      if (sortMode === 'followers') {
        return a.releasesCount > 0 || a.followers > 0;
      }
      return a.activeTracksCount > 0 || a.periodPlays > 0 || a.periodVotes > 0;
    });

    filtered.sort((a, b) => {
      if (sortMode === 'followers') {
        return (
          b.followers - a.followers ||
          b.periodPlays - a.periodPlays ||
          b.periodVotes - a.periodVotes ||
          a.name.localeCompare(b.name)
        );
      }
      if (sortMode === 'plays') {
        return (
          b.periodPlays - a.periodPlays ||
          b.periodVotes - a.periodVotes ||
          b.followers - a.followers ||
          a.name.localeCompare(b.name)
        );
      }
      if (sortMode === 'trending') {
        return (
          computeTrendScore(b.periodVotes, b.periodPlays) -
            computeTrendScore(a.periodVotes, a.periodPlays) ||
          b.periodPlays - a.periodPlays ||
          b.followers - a.followers ||
          a.name.localeCompare(b.name)
        );
      }
      return (
        b.periodVotes - a.periodVotes ||
        b.periodPlays - a.periodPlays ||
        b.followers - a.followers ||
        a.name.localeCompare(b.name)
      );
    });

    return {
      rankedArtists: filtered.slice(0, periodConfig.limit),
      totalEligibleArtists: filtered.length,
    };
  }, [
    visibleTracks,
    visibleAlbums,
    artistProfiles,
    followerCounts,
    getFollowerCount,
    period,
    periodKeysSignature,
    sortMode,
    periodConfig.limit,
  ]);

  const handleSelectTab = (tab: ChartTab) => {
    setChartTab(tab);
    if (tab === 'tracks' && sortMode === 'followers') {
      setSortMode('voted');
    }
  };

  const renderEmptyState = (kind: ChartTab) => {
    if (publishedTracks.length === 0) {
      return (
        <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-3">
          {kind === 'artists' ? (
            <Users className="w-10 h-10 text-neutral-600 mx-auto" />
          ) : (
            <Trophy className="w-10 h-10 text-neutral-600 mx-auto" />
          )}
          <p className="text-sm text-neutral-300">
            {kind === 'artists' ? 'No artists on the charts yet.' : 'No tracks on the charts yet.'}
          </p>
          <button
            type="button"
            onClick={onOpenPublish}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Drop Your First Track</span>
          </button>
        </div>
      );
    }

    if (visibleTracks.length === 0) {
      return (
        <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-2">
          <Trophy className="w-10 h-10 text-neutral-600 mx-auto" />
          <p className="text-sm text-neutral-300">
            All published releases are currently hidden by the Clean filter.
          </p>
        </div>
      );
    }

    const nextPeriod: ChartPeriod = period === 'day' ? 'week' : 'month';
    const nextConfig = CHART_PERIOD_MAP[nextPeriod];
    return (
      <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-3">
        <Calendar className="w-10 h-10 text-neutral-600 mx-auto" />
        <p className="text-sm text-neutral-300">
          No {kind} activity recorded {periodConfig.shortLabel.toLowerCase()} yet.
        </p>
        {period !== 'month' && (
          <button
            type="button"
            onClick={() => setPeriod(nextPeriod)}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-semibold text-xs rounded-lg transition-colors"
          >
            <span>
              View {nextConfig.label} Top {nextConfig.limit}
            </span>
          </button>
        )}
      </div>
    );
  };

  const activeCount = chartTab === 'tracks' ? rankedTracks.length : rankedArtists.length;
  const totalEligible = chartTab === 'tracks' ? totalEligibleTracks : totalEligibleArtists;
  const metricSuffix = period === 'day' ? 'Today' : period === 'week' ? 'Week' : 'Month';

  return (
    <div className="space-y-6 pb-20">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-yellow-400" />
            <span>
              {chartTab === 'tracks'
                ? `Top ${periodConfig.limit} Tracks`
                : `Top ${periodConfig.limit} Artists`}
            </span>
          </h1>
          <p className="text-xs text-neutral-400 mt-0.5">
            Top 10 daily, Top 20 weekly, and Top 50 monthly — ranked by verified streams and upvotes
          </p>
        </div>

        {/* Category Toggle: Top Tracks vs Top Artists */}
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleSelectTab('tracks')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              chartTab === 'tracks'
                ? 'bg-cyan-500 text-neutral-950 shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>Top Tracks</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('artists')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              chartTab === 'artists'
                ? 'bg-cyan-500 text-neutral-950 shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Top Artists</span>
          </button>
        </div>
      </div>

      {/* Filter Bar: Timeframe (Daily 10 / Weekly 20 / Monthly 50) + Sort Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Chart timeframe"
          className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto max-w-full"
        >
          {CHART_PERIODS.map((p) => {
            const isActive = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setPeriod(p.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                    : 'text-neutral-400 hover:text-white font-medium'
                }`}
              >
                <span>{p.label}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    isActive ? 'text-cyan-400' : 'text-neutral-500'
                  }`}
                >
                  Top {p.limit}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSortMode('voted')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              sortMode === 'voted'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Heart className="w-3.5 h-3.5 text-red-400" />
            <span>Top Voted</span>
          </button>

          <button
            type="button"
            onClick={() => setSortMode('plays')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              sortMode === 'plays'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Most Streamed</span>
          </button>

          <button
            type="button"
            onClick={() => setSortMode('trending')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              sortMode === 'trending'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            <span>Trending</span>
          </button>

          {chartTab === 'artists' && (
            <button
              type="button"
              onClick={() => setSortMode('followers')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                sortMode === 'followers'
                  ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-violet-400" />
              <span>Followers</span>
            </button>
          )}
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-400">
        <span className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-cyan-400" />
          <span>
            {periodConfig.shortLabel} · {periodDateLabel}
          </span>
        </span>
        <span className="tabular-nums text-neutral-500">
          Showing {activeCount} of Top {periodConfig.limit}
          {totalEligible > periodConfig.limit ? ` (${totalEligible} active)` : ''}
        </span>
      </div>

      {/* TOP TRACKS VIEW */}
      {chartTab === 'tracks' ? (
        rankedTracks.length === 0 ? (
          renderEmptyState('tracks')
        ) : (
          <>
            {/* Top 3 Podium Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {rankedTracks.slice(0, 3).map(({ track, stats }, idx) => {
                const isCurrent = isPlaying && activeTrack?.id === track.id;

                return (
                  <div
                    key={track.id}
                    className={`relative overflow-hidden rounded-xl border bg-gradient-to-b p-4 flex items-center gap-4 ${PODIUM_STYLES[idx]}`}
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
                          else playTrackList(rankedTrackList, idx);
                        }}
                        aria-label={isCurrent ? `Pause ${track.title}` : `Play ${track.title}`}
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
                        {artistProfiles[track.creatorId]?.name || track.artistName}
                      </button>
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-neutral-400 mt-1">
                        <span className="text-cyan-400 font-semibold">
                          {stats.votes.toLocaleString()} {stats.votes === 1 ? 'vote' : 'votes'}
                        </span>
                        <span>·</span>
                        <span>
                          {stats.plays.toLocaleString()} {stats.plays === 1 ? 'play' : 'plays'}
                        </span>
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
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Streams ({metricSuffix})
                      </th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        Votes ({metricSuffix})
                      </th>
                      <th className="py-3 px-4 w-24 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 text-xs">
                    {rankedTracks.map(({ track, stats }, index) => {
                      const isCurrent = isPlaying && activeTrack?.id === track.id;
                      const isVoted = userVotes.has(track.id);
                      const prof = artistProfiles[track.creatorId];
                      const artistName = prof?.name || track.artistName;
                      const artistAvatar = prof?.avatarUrl || track.artistAvatarUrl || '';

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
                                    else playTrackList(rankedTrackList, index);
                                  }}
                                  aria-label={
                                    isCurrent ? `Pause ${track.title}` : `Play ${track.title}`
                                  }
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
                                  onClick={() => onViewArtist(track.creatorId, artistName)}
                                  className="inline-flex items-center gap-1.5 text-neutral-400 hover:text-cyan-400 truncate text-[11px] text-left transition-colors max-w-full mt-0.5"
                                >
                                  <ArtistAvatar
                                    src={artistAvatar}
                                    name={artistName}
                                    className="w-4 h-4 rounded-full shrink-0"
                                    textClassName="text-[7px]"
                                  />
                                  <span className="truncate">{artistName}</span>
                                </button>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 hidden md:table-cell font-mono text-[11px] text-cyan-400">
                            {track.aiTool}
                          </td>

                          <td className="py-3 px-4 hidden lg:table-cell text-neutral-400">
                            {track.genre || '—'}
                          </td>

                          <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-300">
                            {stats.plays.toLocaleString()}
                          </td>

                          <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-400 font-bold">
                            {stats.votes.toLocaleString()}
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
        )
      ) : /* TOP ARTISTS VIEW */
      rankedArtists.length === 0 ? (
        renderEmptyState('artists')
      ) : (
        <>
          {/* Top 3 Artist Podium Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {rankedArtists.slice(0, 3).map((artist, idx) => {
              const following = isFollowingArtist(artist.id);
              const isOwn = canManageContent(artist.id);

              return (
                <div
                  key={artist.id}
                  className={`relative overflow-hidden rounded-xl border bg-gradient-to-b p-4 flex items-center gap-3.5 ${PODIUM_STYLES[idx]}`}
                >
                  <div className="text-2xl font-black font-mono tracking-tighter shrink-0 w-8 text-center tabular-nums">
                    #{idx + 1}
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewArtist(artist.id, artist.name)}
                    className="w-16 h-16 rounded-full overflow-hidden shrink-0 border-2 border-neutral-700/70 hover:border-cyan-400 transition-colors"
                  >
                    <ArtistAvatar
                      src={artist.avatarUrl}
                      name={artist.name}
                      className="w-full h-full rounded-full"
                      textClassName="text-base"
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onViewArtist(artist.id, artist.name)}
                      className="text-sm font-bold text-white hover:text-cyan-400 truncate block max-w-full text-left transition-colors"
                    >
                      {artist.name}
                    </button>
                    <p className="text-[11px] text-neutral-400 truncate">
                      {artist.genre || 'Independent AI Artist'} ·{' '}
                      {artist.followers.toLocaleString()}{' '}
                      {artist.followers === 1 ? 'follower' : 'followers'}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-neutral-400 min-w-0 truncate">
                        <span className="text-cyan-400 font-semibold">
                          {artist.periodVotes.toLocaleString()} votes
                        </span>
                        <span>·</span>
                        <span>{artist.periodPlays.toLocaleString()} plays</span>
                      </div>
                      {!isOwn && (
                        <button
                          type="button"
                          onClick={() => void toggleFollowArtist(artist.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors shrink-0 ${
                            following
                              ? 'bg-neutral-800 border border-neutral-700 text-neutral-200 hover:bg-neutral-700'
                              : 'bg-cyan-500 hover:bg-cyan-400 text-neutral-950'
                          }`}
                        >
                          {following ? (
                            <>
                              <UserCheck className="w-3 h-3" />
                              <span>Following</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3 h-3" />
                              <span>Follow</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Top Artists Table */}
          <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-800 bg-neutral-900/80 text-[11px] font-mono uppercase text-neutral-400 tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">#</th>
                    <th className="py-3 px-4">Artist</th>
                    <th className="py-3 px-4 hidden md:table-cell">Top Track</th>
                    <th className="py-3 px-4 hidden lg:table-cell text-right">Releases</th>
                    <th className="py-3 px-4 text-right">Followers</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      Streams ({metricSuffix})
                    </th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      Votes ({metricSuffix})
                    </th>
                    <th className="py-3 px-4 w-28 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60 text-xs">
                  {rankedArtists.map((artist, index) => {
                    const following = isFollowingArtist(artist.id);
                    const isOwn = canManageContent(artist.id);
                    const topTrack = artist.topTrack;
                    const isTopPlaying = Boolean(
                      topTrack && isPlaying && activeTrack?.id === topTrack.id
                    );

                    return (
                      <tr key={artist.id} className="hover:bg-neutral-800/40 transition-colors">
                        <td className="py-3 px-4 text-center font-mono font-bold text-neutral-400 tabular-nums">
                          {index + 1}
                        </td>

                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onViewArtist(artist.id, artist.name)}
                            className="flex items-center gap-3 text-left group min-w-0 max-w-full"
                          >
                            <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-neutral-700 group-hover:border-cyan-400 transition-colors">
                              <ArtistAvatar
                                src={artist.avatarUrl}
                                name={artist.name}
                                className="w-full h-full rounded-full"
                                textClassName="text-xs"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-white group-hover:text-cyan-400 truncate max-w-[160px] sm:max-w-[220px] transition-colors">
                                {artist.name}
                              </div>
                              <div className="text-[11px] text-neutral-400 truncate">
                                {artist.genre || 'Independent AI Artist'}
                              </div>
                            </div>
                          </button>
                        </td>

                        <td className="py-3 px-4 hidden md:table-cell">
                          {topTrack ? (
                            <div className="flex items-center gap-2 min-w-0 max-w-[220px]">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isTopPlaying) togglePlay();
                                  else playTrack(topTrack);
                                }}
                                aria-label={
                                  isTopPlaying
                                    ? `Pause ${topTrack.title}`
                                    : `Play ${topTrack.title}`
                                }
                                className="w-6 h-6 rounded-md bg-neutral-800 hover:bg-cyan-500 text-neutral-200 hover:text-neutral-950 flex items-center justify-center shrink-0 transition-colors"
                              >
                                {isTopPlaying ? (
                                  <Pause className="w-3 h-3 fill-current" />
                                ) : (
                                  <Play className="w-3 h-3 fill-current ml-0.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenTrackDetails(topTrack)}
                                className="text-neutral-300 hover:text-cyan-400 truncate transition-colors text-left"
                              >
                                {topTrack.title}
                              </button>
                            </div>
                          ) : (
                            <span className="text-neutral-500">—</span>
                          )}
                        </td>

                        <td className="py-3 px-4 hidden lg:table-cell text-right font-mono tabular-nums text-neutral-400">
                          {artist.releasesCount.toLocaleString()}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-200">
                          {artist.followers.toLocaleString()}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-300">
                          {artist.periodPlays.toLocaleString()}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-400 font-bold">
                          {artist.periodVotes.toLocaleString()}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {isOwn ? (
                            <button
                              type="button"
                              onClick={() => onViewArtist(artist.id, artist.name)}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-neutral-800/80 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 transition-colors"
                            >
                              Profile
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void toggleFollowArtist(artist.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                following
                                  ? 'bg-neutral-800 border border-neutral-700 text-neutral-200 hover:bg-neutral-700'
                                  : 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-neutral-950'
                              }`}
                            >
                              {following ? (
                                <>
                                  <UserCheck className="w-3 h-3" />
                                  <span>Following</span>
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-3 h-3" />
                                  <span>Follow</span>
                                </>
                              )}
                            </button>
                          )}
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
