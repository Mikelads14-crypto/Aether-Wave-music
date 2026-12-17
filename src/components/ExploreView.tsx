import React, { useEffect, useMemo, useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track, Album } from '../types/music';
import { GENRE_GROUPS, ALL_GENRES } from '../lib/genres';
import { Artwork, ArtistAvatar, LightboxModal } from './MediaFallback';
import {
  Play,
  Pause,
  Heart,
  Clock,
  Disc,
  Layers,
  SlidersHorizontal,
  Plus,
  Search,
  ChevronRight,
  Info,
  X,
  Images,
  Users,
  Sparkles,
  Trash2,
  Camera,
  UserPlus,
  UserCheck,
} from 'lucide-react';

interface ExploreViewProps {
  onOpenAudioMod: () => void;
  onOpenTrackDetails: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onOpenPublish: () => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
  onAddDiscToAlbum: (album: Album) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  searchSubmitToken?: number;
  pendingAlbumId?: string | null;
  onClearPendingAlbum?: () => void;
}

type FilterType = 'all' | 'following' | 'single' | 'ep' | 'album' | 'deluxe' | 'scheduled';

function formatDuration(secs: number): string {
  const safe = Math.max(0, Math.round(secs || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getOrderedAlbumTracks(album: Album, allTracks: Track[]): Track[] {
  const list = allTracks.filter((t) => album.trackIds.includes(t.id) || t.albumId === album.id);
  return [...list].sort((a, b) => {
    const dA = a.discNumber || 1;
    const dB = b.discNumber || 1;
    if (dA !== dB) return dA - dB;
    return (a.trackNumber || 0) - (b.trackNumber || 0);
  });
}

function getDiscCount(album: Album, allTracks: Track[]): number {
  if (album.discs && album.discs.length > 0) return album.discs.length;
  const nums = new Set(
    allTracks
      .filter((t) => album.trackIds.includes(t.id) || t.albumId === album.id)
      .map((t) => t.discNumber || 1)
  );
  return Math.max(1, nums.size);
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onOpenAudioMod,
  onOpenTrackDetails,
  onOpenAddToPlaylist,
  onOpenPublish,
  onViewArtist,
  onAddDiscToAlbum,
  searchQuery: controlledSearchQuery,
  onSearchChange,
  searchSubmitToken = 0,
  pendingAlbumId,
  onClearPendingAlbum,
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
    followedArtistIds,
    isFollowingArtist,
    getFollowerCount,
    toggleFollowArtist,
    canManageContent,
    deleteTrack,
    deleteAlbum,
    updateAlbumCover,
  } = useMusic();

  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [confirmDeleteTrackId, setConfirmDeleteTrackId] = useState<string | null>(null);
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);
  const [updatingAlbumCover, setUpdatingAlbumCover] = useState(false);

  const searchQuery =
    controlledSearchQuery !== undefined ? controlledSearchQuery : localSearchQuery;
  const setSearchQuery = onSearchChange || setLocalSearchQuery;

  useEffect(() => {
    if (searchSubmitToken > 0) {
      setActiveFilter('all');
      setSelectedGenre('all');
      setSelectedAlbumId(null);
    }
  }, [searchSubmitToken]);

  useEffect(() => {
    if (pendingAlbumId) {
      setSelectedAlbumId(pendingAlbumId);
      setConfirmDeleteAlbumId(null);
      setConfirmDeleteTrackId(null);
      onClearPendingAlbum?.();
    }
  }, [pendingAlbumId, onClearPendingAlbum]);

  const selectedAlbum = selectedAlbumId ? albums.find((a) => a.id === selectedAlbumId) || null : null;

  // Include any user-entered custom genres in the filter dropdown
  const customGenresInCatalog = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (t.genre && !ALL_GENRES.includes(t.genre)) set.add(t.genre);
    }
    for (const a of albums) {
      if (a.genre && !ALL_GENRES.includes(a.genre)) set.add(a.genre);
    }
    return Array.from(set).sort();
  }, [tracks, albums]);

  // Unique artists derived strictly from user-posted releases
  const featuredArtists = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; avatarUrl: string; releasesCount: number; genre: string }
    >();

    for (const a of albums) {
      const prof = artistProfiles[a.creatorId];
      const existing = map.get(a.creatorId);
      if (existing) {
        existing.releasesCount += 1;
      } else {
        map.set(a.creatorId, {
          id: a.creatorId,
          name: prof?.name || a.artistName,
          avatarUrl: prof?.avatarUrl || a.artistAvatarUrl || '',
          releasesCount: 1,
          genre: prof?.genre || a.genre,
        });
      }
    }

    for (const t of tracks) {
      if (t.albumId) continue;
      const prof = artistProfiles[t.creatorId];
      const existing = map.get(t.creatorId);
      if (existing) {
        existing.releasesCount += 1;
      } else {
        map.set(t.creatorId, {
          id: t.creatorId,
          name: prof?.name || t.artistName,
          avatarUrl: prof?.avatarUrl || t.artistAvatarUrl || '',
          releasesCount: 1,
          genre: prof?.genre || t.genre,
        });
      }
    }

    return Array.from(map.values());
  }, [tracks, albums, artistProfiles]);

  const getAlbumDiscCountById = (albumId?: string): number => {
    if (!albumId) return 1;
    const alb = albums.find((a) => a.id === albumId);
    if (!alb) return 1;
    return getDiscCount(alb, tracks);
  };

  // Filtered tracks
  const filteredTracks = tracks.filter((track) => {
    if (isExplicitFilterClean && track.isExplicit) return false;
    if (activeFilter === 'following' && !followedArtistIds.has(track.creatorId)) return false;
    if (activeFilter === 'single' && track.releaseType !== 'single') return false;
    if (activeFilter === 'ep' && track.releaseType !== 'ep') return false;
    if (activeFilter === 'album' && track.releaseType !== 'album') return false;
    if (activeFilter === 'deluxe' && !track.isDeluxe) return false;
    if (activeFilter === 'scheduled' && track.status !== 'scheduled') return false;
    if (selectedGenre !== 'all' && track.genre !== selectedGenre) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        track.title.toLowerCase().includes(q) ||
        track.artistName.toLowerCase().includes(q) ||
        track.aiTool.toLowerCase().includes(q) ||
        track.genre.toLowerCase().includes(q) ||
        (track.albumTitle || '').toLowerCase().includes(q) ||
        (track.edition || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  // Filtered albums
  const filteredAlbums = albums.filter((album) => {
    if (isExplicitFilterClean && album.isExplicit) return false;
    if (activeFilter === 'following' && !followedArtistIds.has(album.creatorId)) return false;
    if (activeFilter === 'single') return false;
    if (activeFilter === 'ep' && album.releaseType !== 'ep') return false;
    if (activeFilter === 'album' && album.releaseType !== 'album') return false;
    if (activeFilter === 'deluxe' && !album.isDeluxe) return false;
    if (activeFilter === 'scheduled' && album.status !== 'scheduled') return false;
    if (selectedGenre !== 'all' && album.genre !== selectedGenre) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        album.title.toLowerCase().includes(q) ||
        album.artistName.toLowerCase().includes(q) ||
        album.genre.toLowerCase().includes(q) ||
        album.aiTool.toLowerCase().includes(q) ||
        (album.edition || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const isSearching = searchQuery.trim().length > 0;
  const visibleArtists = isSearching
    ? featuredArtists.filter((ar) => {
        const q = searchQuery.trim().toLowerCase();
        return (
          ar.name.toLowerCase().includes(q) ||
          ar.genre.toLowerCase().includes(q)
        );
      })
    : featuredArtists;

  const featuredTrack =
    tracks.find((t) => !isExplicitFilterClean || !t.isExplicit) || null;
  const hasAnyReleases = tracks.length > 0 || albums.length > 0;
  const hasActiveFilters =
    activeFilter !== 'all' || selectedGenre !== 'all' || isSearching;

  const clearFilters = () => {
    setActiveFilter('all');
    setSelectedGenre('all');
    setSearchQuery('');
  };

  // Group tracks by disc inside the open album modal
  const groupedModalDiscs = useMemo(() => {
    if (!selectedAlbum) return [];
    const ordered = getOrderedAlbumTracks(selectedAlbum, tracks);
    const byDisc = new Map<number, Track[]>();
    for (const t of ordered) {
      const d = t.discNumber || 1;
      const arr = byDisc.get(d) || [];
      arr.push(t);
      byDisc.set(d, arr);
    }
    const discNumbers = new Set<number>(byDisc.keys());
    if (selectedAlbum.discs) {
      for (const d of selectedAlbum.discs) discNumbers.add(d.discNumber);
    }
    return Array.from(discNumbers)
      .sort((a, b) => a - b)
      .map((discNumber) => {
        const meta = selectedAlbum.discs?.find((d) => d.discNumber === discNumber);
        const discTracks = byDisc.get(discNumber) || [];
        return {
          discNumber,
          title: meta?.title || discTracks[0]?.discTitle || '',
          coverUrl: meta?.coverUrl || '',
          tracks: discTracks,
        };
      })
      .filter((g) => g.tracks.length > 0);
  }, [selectedAlbum, tracks]);

  const featuredArtistProfile = featuredTrack ? artistProfiles[featuredTrack.creatorId] : undefined;
  const featuredAvatar =
    featuredArtistProfile?.avatarUrl || featuredTrack?.artistAvatarUrl || '';
  const isFeaturedPlaying = Boolean(
    featuredTrack && isPlaying && activeTrack?.id === featuredTrack.id
  );

  return (
    <div className="space-y-10 pb-16">
      {/* Hero Showcase: Compact Search Summary, Featured Release, OR Empty Welcome Banner */}
      {isSearching ? (
        <section className="rounded-2xl border border-neutral-800 bg-neutral-900/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white truncate">
              Search results for &ldquo;{searchQuery.trim()}&rdquo;
            </h1>
            <p className="text-xs text-neutral-400 font-mono tabular-nums">
              {filteredTracks.length} {filteredTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
              {filteredAlbums.length} {filteredAlbums.length === 1 ? 'collection' : 'collections'} ·{' '}
              {visibleArtists.length} {visibleArtists.length === 1 ? 'artist' : 'artists'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-neutral-200 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear Search</span>
          </button>
        </section>
      ) : featuredTrack ? (
        <section className="relative overflow-hidden rounded-2xl border border-neutral-800 bg-gradient-to-br from-neutral-900 via-neutral-900/90 to-neutral-950 p-6 md:p-8">
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 relative group">
              <div
                onClick={() => featuredTrack.coverUrl && setLightboxSrc(featuredTrack.coverUrl)}
                className={`w-full aspect-square max-w-sm mx-auto rounded-xl overflow-hidden border border-neutral-700/60 shadow-2xl shadow-cyan-950/40 ${
                  featuredTrack.coverUrl ? 'cursor-zoom-in' : ''
                }`}
              >
                <Artwork
                  src={featuredTrack.coverUrl}
                  alt={featuredTrack.title}
                  seed={featuredTrack.id}
                  className="w-full h-full object-cover"
                  iconClassName="w-16 h-16 text-cyan-400/60"
                  showTitleOnFallback
                />
              </div>
              {featuredTrack.isExplicit && (
                <div className="absolute top-3 left-3 bg-neutral-950/85 backdrop-blur-md border border-neutral-700 text-red-400 font-bold text-xs px-2 py-0.5 rounded">
                  EXPLICIT [E]
                </div>
              )}
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 font-mono">
                <span className="text-cyan-400 font-semibold uppercase tracking-wider">
                  Latest Release
                </span>
                <span>·</span>
                <span className="uppercase">{featuredTrack.releaseType}</span>
                {featuredTrack.edition && featuredTrack.edition !== 'Standard' && (
                  <>
                    <span>·</span>
                    <span className="text-violet-300 font-semibold">{featuredTrack.edition}</span>
                  </>
                )}
                <span>·</span>
                <span>{featuredTrack.genre}</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
                {featuredTrack.title}
              </h1>

              {/* Clickable Artist Lockup + Follow */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onViewArtist(featuredTrack.creatorId, featuredTrack.artistName)}
                  className="inline-flex items-center gap-2.5 w-fit group"
                >
                  <div className="w-8 h-8 rounded-full overflow-hidden border border-neutral-700 group-hover:border-cyan-400 transition-colors shrink-0">
                    <ArtistAvatar
                      src={featuredAvatar}
                      name={featuredTrack.artistName}
                      className="w-full h-full rounded-full"
                    />
                  </div>
                  <span className="text-sm font-semibold text-neutral-200 group-hover:text-cyan-400 transition-colors">
                    {featuredTrack.artistName}
                  </span>
                </button>
                <span className="text-xs font-mono text-neutral-400 tabular-nums">
                  {getFollowerCount(featuredTrack.creatorId).toLocaleString()}{' '}
                  {getFollowerCount(featuredTrack.creatorId) === 1 ? 'follower' : 'followers'}
                </span>
                {!canManageContent(featuredTrack.creatorId) && (
                  <button
                    type="button"
                    onClick={() => void toggleFollowArtist(featuredTrack.creatorId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      isFollowingArtist(featuredTrack.creatorId)
                        ? 'bg-neutral-800 border-neutral-700 text-cyan-300 hover:border-neutral-600'
                        : 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/25'
                    }`}
                  >
                    {isFollowingArtist(featuredTrack.creatorId) ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {featuredTrack.description && (
                <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-2xl line-clamp-3">
                  {featuredTrack.description}
                </p>
              )}

              <div className="p-3.5 bg-neutral-950/60 border border-neutral-800 rounded-lg text-xs space-y-1.5 font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-400">AI Model Tool:</span>
                  <span className="text-cyan-400 font-semibold truncate">{featuredTrack.aiTool}</span>
                </div>
                {featuredTrack.prompt && (
                  <div className="text-neutral-400 truncate">
                    <span className="text-neutral-500 mr-2">Prompt:</span>
                    <span className="text-neutral-300 italic">{featuredTrack.prompt}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (isFeaturedPlaying) togglePlay();
                    else playTrack(featuredTrack);
                  }}
                  className="flex items-center gap-2 px-6 py-3 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all active:scale-95"
                >
                  {isFeaturedPlaying ? (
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
                  type="button"
                  onClick={() => toggleVote(featuredTrack.id)}
                  className={`flex items-center gap-2 px-4 py-3 rounded-xl border transition-colors ${
                    userVotes.has(featuredTrack.id)
                      ? 'bg-red-950/50 border-red-800 text-red-400'
                      : 'bg-neutral-800/80 border-neutral-700 text-neutral-200 hover:border-neutral-600'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      userVotes.has(featuredTrack.id) ? 'fill-current text-red-400' : ''
                    }`}
                  />
                  <span className="font-mono tabular-nums text-xs">
                    {featuredTrack.voteCount} Votes
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenAudioMod}
                  className="p-3 rounded-xl bg-neutral-800/80 border border-neutral-700 text-neutral-300 hover:text-cyan-400 transition-colors"
                  title="Open in AudioMod FX Rack"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                <button
                  type="button"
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
              No music has been posted yet. Drop real audio files from your device to publish
              singles, EPs, albums, or multi-disc Deluxe editions with your own cover art, artist
              photo, gallery images, and 1-minute video Waves.
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenPublish}
              className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Drop Your First Release</span>
            </button>
          </div>
        </section>
      )}

      {/* Filter Bar, Genre Selector & Search */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-2 border-b border-neutral-800/80 pb-4">
        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl overflow-x-auto custom-scrollbar">
          {(['all', 'following', 'single', 'ep', 'album', 'deluxe', 'scheduled'] as const).map((filter) => (
            <button
              type="button"
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                activeFilter === filter
                  ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {filter === 'all' && 'All Releases'}
              {filter === 'following' && 'Following'}
              {filter === 'single' && 'Singles'}
              {filter === 'ep' && "EP's"}
              {filter === 'album' && 'Albums'}
              {filter === 'deluxe' && 'Deluxes'}
              {filter === 'scheduled' && 'Scheduled'}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            aria-label="Filter by genre"
            value={selectedGenre}
            onChange={(e) => setSelectedGenre(e.target.value)}
            className="px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 focus:outline-none focus:border-cyan-500/80 sm:w-48"
          >
            <option value="all">All Genres</option>
            {customGenresInCatalog.length > 0 && (
              <optgroup label="Custom Genres">
                {customGenresInCatalog.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </optgroup>
            )}
            {GENRE_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.genres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search title, artist, AI tool..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500/80 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-neutral-500 hover:text-neutral-200 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Artists Strip */}
      {visibleArtists.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-mono uppercase tracking-wider text-neutral-400 font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <span>{isSearching ? 'Matching Artists' : 'Artists'}</span>
          </h2>
          <div className="flex items-start gap-4 overflow-x-auto custom-scrollbar pb-2">
            {visibleArtists.map((artist) => {
              const followers = getFollowerCount(artist.id);
              const following = isFollowingArtist(artist.id);
              const isOwn = canManageContent(artist.id);
              return (
                <div
                  key={artist.id}
                  className="flex flex-col items-center gap-1.5 w-28 shrink-0 text-center"
                >
                  <button
                    type="button"
                    onClick={() => onViewArtist(artist.id, artist.name)}
                    className="flex flex-col items-center gap-1.5 w-full group"
                  >
                    <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-neutral-800 group-hover:border-cyan-400 transition-colors">
                      <ArtistAvatar
                        src={artist.avatarUrl}
                        name={artist.name}
                        className="w-full h-full rounded-full"
                        textClassName="text-base"
                      />
                    </div>
                    <span className="text-xs font-semibold text-white group-hover:text-cyan-400 transition-colors truncate w-full">
                      {artist.name}
                    </span>
                    <span className="text-[10px] font-mono text-neutral-500 tabular-nums truncate w-full">
                      {followers.toLocaleString()} {followers === 1 ? 'follower' : 'followers'} ·{' '}
                      {artist.releasesCount} rel
                    </span>
                  </button>
                  {!isOwn && (
                    <button
                      type="button"
                      onClick={() => void toggleFollowArtist(artist.id)}
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                        following
                          ? 'bg-neutral-800 border-neutral-700 text-cyan-300'
                          : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25'
                      }`}
                    >
                      {following ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* EP, Album & Deluxe Collection Showcase */}
      {activeFilter !== 'single' && filteredAlbums.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-violet-400" />
              <span>
                {activeFilter === 'following'
                  ? 'Releases from Followed Artists'
                  : activeFilter === 'deluxe'
                  ? 'Deluxe & Expanded Editions'
                  : 'EPs, Albums & Multi-Disc Releases'}
              </span>
            </h2>
            <p className="text-xs text-neutral-400">
              Complete collections, Deluxe editions, and multi-disc releases
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAlbums.map((album) => {
              const albumTracks = getOrderedAlbumTracks(album, tracks);
              const discCount = getDiscCount(album, tracks);
              const isAlbumPlaying =
                isPlaying && albumTracks.some((t) => t.id === activeTrack?.id);
              const prof = artistProfiles[album.creatorId];
              const avatar = prof?.avatarUrl || album.artistAvatarUrl || '';

              return (
                <div
                  key={album.id}
                  className="group bg-neutral-900/60 border border-neutral-800 hover:border-neutral-700/80 rounded-xl p-4 transition-all duration-200 hover:shadow-xl hover:shadow-neutral-950 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="relative aspect-square rounded-lg overflow-hidden border border-neutral-800">
                      <Artwork
                        src={album.coverUrl}
                        alt={album.title}
                        seed={album.id}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        iconClassName="w-12 h-12 text-violet-400/60"
                        showTitleOnFallback
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (isAlbumPlaying) togglePlay();
                          else if (albumTracks.length > 0) playTrackList(albumTracks, 0);
                        }}
                        className="absolute inset-0 bg-neutral-950/40 opacity-0 group-hover:opacity-100 backdrop-blur-[2px] flex items-center justify-center transition-opacity"
                        aria-label={`Play ${album.title}`}
                      >
                        <div className="w-12 h-12 rounded-full bg-cyan-400 text-neutral-950 flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                          {isAlbumPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          )}
                        </div>
                      </button>

                      {album.isExplicit && (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-bold bg-neutral-950/85 border border-neutral-700 text-red-400 rounded">
                          E
                        </span>
                      )}

                      {album.isDeluxe && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-mono font-bold bg-violet-950/90 border border-violet-600/80 text-violet-200 rounded">
                          {album.edition || 'Deluxe'}
                        </span>
                      )}

                      <span className="absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-mono bg-neutral-950/85 backdrop-blur-md border border-neutral-800 text-neutral-200 rounded tabular-nums">
                        {discCount > 1 ? `${discCount} Discs · ` : ''}
                        {albumTracks.length || album.tracksCount}{' '}
                        {(albumTracks.length || album.tracksCount) === 1 ? 'Track' : 'Tracks'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-neutral-400 font-mono">
                        <span className="uppercase text-violet-400 font-semibold">
                          {album.releaseType}
                          {album.edition && album.edition !== 'Standard' ? ` · ${album.edition}` : ''}
                        </span>
                        <span className="truncate ml-2">{album.genre}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedAlbumId(album.id)}
                        className="text-base font-bold text-white hover:text-cyan-400 transition-colors truncate block w-full text-left"
                      >
                        {album.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onViewArtist(album.creatorId, album.artistName)}
                        className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-cyan-400 transition-colors max-w-full"
                      >
                        <ArtistAvatar
                          src={avatar}
                          name={album.artistName}
                          className="w-4 h-4 rounded-full shrink-0"
                          textClassName="text-[8px]"
                        />
                        <span className="truncate">{album.artistName}</span>
                      </button>
                    </div>

                    {album.description && (
                      <p className="text-xs text-neutral-400 line-clamp-2">{album.description}</p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between text-xs font-mono tabular-nums text-neutral-400 gap-2">
                    <span className="text-cyan-400/90">{album.totalPlays.toLocaleString()} streams</span>
                    <div className="flex items-center gap-2">
                      {canManageContent(album.creatorId) && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddDiscToAlbum(album)}
                            className="text-[11px] text-violet-300 hover:text-violet-200 transition-colors"
                            title="Add Disc 2, 3, or Deluxe tracks"
                          >
                            + Disc
                          </button>
                          <span className="text-neutral-700">·</span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteAlbumId(null);
                          setConfirmDeleteTrackId(null);
                          setSelectedAlbumId(album.id);
                        }}
                        className="flex items-center gap-0.5 text-xs text-neutral-200 hover:text-white transition-colors"
                      >
                        <span>Open</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tracks Grid Section */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Disc className="w-5 h-5 text-cyan-400" />
            <span>
              {activeFilter === 'following'
                ? 'Tracks from Followed Artists'
                : activeFilter === 'scheduled'
                ? 'Scheduled Upcoming Releases'
                : activeFilter === 'deluxe'
                ? 'Deluxe Edition Tracks'
                : 'Published Tracks'}
            </span>
          </h2>
          <p className="text-xs text-neutral-400">
            Stream user-posted AI music, inspect prompts, and vote for your favorites
          </p>
        </div>

        {filteredTracks.length === 0 ? (
          <div className="p-10 text-center border border-dashed border-neutral-800 rounded-xl bg-neutral-900/30 space-y-3">
            <p className="text-sm text-neutral-400">
              {!hasAnyReleases
                ? 'No tracks have been published yet.'
                : activeFilter === 'following' && followedArtistIds.size === 0
                ? 'You are not following any artists yet. Click Follow on an artist to see their releases here.'
                : 'No tracks match your current filter or search query.'}
            </p>
            {hasAnyReleases && hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredTracks.map((track) => {
              const isCurrentTrackPlaying = isPlaying && activeTrack?.id === track.id;
              const isVoted = userVotes.has(track.id);
              const prof = artistProfiles[track.creatorId];
              const avatar = prof?.avatarUrl || track.artistAvatarUrl || '';
              const multiDisc = getAlbumDiscCountById(track.albumId) > 1;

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
                    <div className="relative aspect-square rounded-lg overflow-hidden border border-neutral-800 bg-neutral-950">
                      <Artwork
                        src={track.coverUrl}
                        alt={track.title}
                        seed={track.id}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        iconClassName="w-10 h-10 text-cyan-400/60"
                      />

                      <button
                        type="button"
                        onClick={() => {
                          if (isCurrentTrackPlaying) togglePlay();
                          else playTrack(track);
                        }}
                        aria-label={`Play ${track.title}`}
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

                      {track.isExplicit && (
                        <span
                          title="Explicit Content"
                          className="absolute top-2 left-2 px-1.5 py-0.5 text-[9px] font-bold bg-neutral-950/90 border border-neutral-700 text-red-400 rounded leading-none"
                        >
                          E
                        </span>
                      )}

                      {track.status === 'scheduled' && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-mono bg-amber-950/90 border border-amber-700/80 text-amber-300 rounded flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Scheduled</span>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-400 font-mono mb-0.5 gap-2">
                        <span className="uppercase text-cyan-400 shrink-0">
                          {track.releaseType}
                          {multiDisc && track.discNumber ? ` · D${track.discNumber}` : ''}
                        </span>
                        <span className="truncate">{track.genre}</span>
                      </div>
                      <h4 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors truncate">
                        {track.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => onViewArtist(track.creatorId, track.artistName)}
                        className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-cyan-400 transition-colors max-w-full mt-0.5"
                      >
                        <ArtistAvatar
                          src={avatar}
                          name={track.artistName}
                          className="w-4 h-4 rounded-full shrink-0"
                          textClassName="text-[8px]"
                        />
                        <span className="truncate">{track.artistName}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 truncate">
                      <span className="font-mono text-[10px] text-cyan-300 shrink-0">
                        {track.aiTool}
                      </span>
                      {track.albumTitle && (
                        <>
                          <span className="text-neutral-600">·</span>
                          <span className="truncate text-neutral-400">{track.albumTitle}</span>
                        </>
                      )}
                      {track.isBonusTrack && (
                        <>
                          <span className="text-neutral-600">·</span>
                          <span className="text-violet-300 font-mono text-[10px] shrink-0">
                            Bonus
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 mt-2 border-t border-neutral-800/80 text-xs">
                    {confirmDeleteTrackId === track.id ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-red-300">Delete track?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTrackId(null)}
                            className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[11px] text-neutral-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteTrackId(null);
                              void deleteTrack(track.id);
                            }}
                            className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-[11px] font-bold text-white"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <span className="font-mono tabular-nums text-neutral-400 text-[11px]">
                          {track.playCount.toLocaleString()} plays
                        </span>

                        <div className="flex items-center gap-1">
                          {canManageContent(track.creatorId) && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTrackId(track.id)}
                              title="Delete track"
                              className="p-1.5 text-neutral-500 hover:text-red-400 rounded hover:bg-neutral-800 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenAddToPlaylist(track)}
                            title="Add to playlist"
                            className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-neutral-800 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenTrackDetails(track)}
                            title="Inspect details & AI prompt"
                            className="p-1.5 text-neutral-400 hover:text-cyan-400 rounded hover:bg-neutral-800 transition-colors"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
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
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Album / Multi-Disc Detail Modal */}
      {selectedAlbum && (() => {
        const albumOrdered = getOrderedAlbumTracks(selectedAlbum, tracks);
        const albumArtistProf = artistProfiles[selectedAlbum.creatorId];
        const albumAvatar = albumArtistProf?.avatarUrl || selectedAlbum.artistAvatarUrl || '';
        const albumAbout = albumArtistProf?.aboutArtist || selectedAlbum.aboutArtist || '';
        const parentAlbum = selectedAlbum.parentAlbumId
          ? albums.find((a) => a.id === selectedAlbum.parentAlbumId)
          : undefined;
        const deluxeSiblings = albums.filter((a) => a.parentAlbumId === selectedAlbum.id);

        return (
          <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-5 shadow-2xl my-auto">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border border-neutral-800 shrink-0 group/cover">
                    <div
                      onClick={() => selectedAlbum.coverUrl && setLightboxSrc(selectedAlbum.coverUrl)}
                      className={`w-full h-full ${selectedAlbum.coverUrl ? 'cursor-zoom-in' : ''}`}
                    >
                      <Artwork
                        src={selectedAlbum.coverUrl}
                        alt={selectedAlbum.title}
                        seed={selectedAlbum.id}
                        className="w-full h-full object-cover"
                        iconClassName="w-10 h-10 text-violet-400/70"
                      />
                    </div>
                    {canManageContent(selectedAlbum.creatorId) && (
                      <label
                        onClick={(e) => e.stopPropagation()}
                        title="Upload or replace album cover"
                        className={`absolute inset-x-0 bottom-0 bg-neutral-950/80 hover:bg-neutral-950/95 text-[10px] font-semibold text-neutral-200 py-1 px-1.5 flex items-center justify-center gap-1 cursor-pointer transition-opacity ${
                          selectedAlbum.coverUrl ? 'sm:opacity-0 sm:group-hover/cover:opacity-100' : 'opacity-100'
                        }`}
                      >
                        <Camera className="w-3 h-3 text-cyan-400" />
                        <span>{updatingAlbumCover ? 'Saving...' : selectedAlbum.coverUrl ? 'Change' : 'Add Cover'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={updatingAlbumCover}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.currentTarget.value = '';
                            if (!f) return;
                            setUpdatingAlbumCover(true);
                            void updateAlbumCover(selectedAlbum.id, f).finally(() =>
                              setUpdatingAlbumCover(false)
                            );
                          }}
                        />
                      </label>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-cyan-400 uppercase">
                      <span>{selectedAlbum.releaseType}</span>
                      {selectedAlbum.edition && selectedAlbum.edition !== 'Standard' && (
                        <>
                          <span className="text-neutral-600">·</span>
                          <span className="text-violet-300 font-bold">{selectedAlbum.edition}</span>
                        </>
                      )}
                      <span className="text-neutral-600">·</span>
                      <span className="text-neutral-300 normal-case">
                        {groupedModalDiscs.length} {groupedModalDiscs.length === 1 ? 'Disc' : 'Discs'}
                      </span>
                      <span className="text-neutral-600">·</span>
                      <span className="text-neutral-300 normal-case">{selectedAlbum.genre}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-bold text-white truncate">{selectedAlbum.title}</h3>
                      {selectedAlbum.isExplicit && (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded shrink-0">
                          E
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onViewArtist(selectedAlbum.creatorId, selectedAlbum.artistName);
                        setSelectedAlbumId(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-neutral-300 hover:text-cyan-400 transition-colors"
                    >
                      <ArtistAvatar
                        src={albumAvatar}
                        name={selectedAlbum.artistName}
                        className="w-5 h-5 rounded-full"
                        textClassName="text-[9px]"
                      />
                      <span>{selectedAlbum.artistName}</span>
                    </button>
                    {selectedAlbum.description && (
                      <p className="text-xs text-neutral-300 pt-1 leading-relaxed">
                        {selectedAlbum.description}
                      </p>
                    )}
                    <div className="text-[11px] font-mono text-neutral-400 pt-0.5">
                      AI Tool: <span className="text-cyan-300">{selectedAlbum.aiTool}</span> ·{' '}
                      {selectedAlbum.totalPlays.toLocaleString()} streams
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAlbumId(null)}
                  className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Linked Original / Deluxe Editions */}
              {(parentAlbum || deluxeSiblings.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {parentAlbum && (
                    <button
                      type="button"
                      onClick={() => setSelectedAlbumId(parentAlbum.id)}
                      className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-cyan-500 text-neutral-300"
                    >
                      Original: {parentAlbum.title}
                    </button>
                  )}
                  {deluxeSiblings.map((sib) => (
                    <button
                      type="button"
                      key={sib.id}
                      onClick={() => setSelectedAlbumId(sib.id)}
                      className="px-2.5 py-1 rounded-lg bg-violet-950/40 border border-violet-700/70 hover:border-violet-500 text-violet-200 flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>
                        {sib.title} ({sib.edition || 'Deluxe'})
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Primary Album Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={albumOrdered.length === 0}
                    onClick={() => playTrackList(albumOrdered, 0)}
                    className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-bold rounded-xl text-xs transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play All ({albumOrdered.length})</span>
                  </button>
                  {canManageContent(selectedAlbum.creatorId) && (
                    <button
                      type="button"
                      onClick={() => {
                        onAddDiscToAlbum(selectedAlbum);
                      }}
                      className="flex items-center gap-1.5 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-violet-300 font-semibold rounded-xl text-xs transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Disc {groupedModalDiscs.length + 1} / Deluxe</span>
                    </button>
                  )}
                </div>

                {canManageContent(selectedAlbum.creatorId) && (
                  confirmDeleteAlbumId === selectedAlbum.id ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-red-300 font-semibold">
                        Delete all {albumOrdered.length} tracks?
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAlbumId(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const idToDelete = selectedAlbum.id;
                          setConfirmDeleteAlbumId(null);
                          setSelectedAlbumId(null);
                          void deleteAlbum(idToDelete);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold"
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAlbumId(selectedAlbum.id)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-neutral-900 hover:bg-red-950/60 border border-neutral-800 hover:border-red-800 text-neutral-400 hover:text-red-300 font-semibold rounded-xl text-xs transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete {selectedAlbum.releaseType.toUpperCase()}</span>
                    </button>
                  )
                )}
              </div>

              {/* Extra Release Gallery Images */}
              {selectedAlbum.galleryImages && selectedAlbum.galleryImages.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-neutral-800">
                  <h4 className="text-xs font-mono uppercase text-neutral-400 flex items-center gap-1.5">
                    <Images className="w-3.5 h-3.5 text-violet-400" />
                    <span>Release Images ({selectedAlbum.galleryImages.length})</span>
                  </h4>
                  <div className="flex items-center gap-2.5 overflow-x-auto custom-scrollbar pb-1">
                    {selectedAlbum.galleryImages.map((imgUrl, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => setLightboxSrc(imgUrl)}
                        className="w-20 h-20 rounded-lg overflow-hidden border border-neutral-800 hover:border-cyan-400 shrink-0 transition-colors"
                      >
                        <Artwork
                          src={imgUrl}
                          alt={`${selectedAlbum.title} image ${i + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Disc-grouped Tracklist */}
              <div className="border-t border-neutral-800 pt-3 space-y-4 max-h-80 overflow-y-auto custom-scrollbar pr-1">
                {groupedModalDiscs.map((discGroup) => (
                  <div key={discGroup.discNumber} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {discGroup.coverUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxSrc(discGroup.coverUrl)}
                            className="w-7 h-7 rounded overflow-hidden border border-neutral-700 shrink-0"
                          >
                            <Artwork
                              src={discGroup.coverUrl}
                              alt={`Disc ${discGroup.discNumber}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                        <span className="text-xs font-mono font-bold text-cyan-300 uppercase">
                          Disc {discGroup.discNumber}
                        </span>
                        {discGroup.title && (
                          <span className="text-xs text-neutral-300 truncate">
                            — {discGroup.title}
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-neutral-500 tabular-nums shrink-0">
                          ({discGroup.tracks.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => playTrackList(discGroup.tracks, 0)}
                        className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 shrink-0"
                      >
                        Play Disc
                      </button>
                    </div>

                    {discGroup.tracks.map((t, idx) => {
                      const isCurrent = isPlaying && activeTrack?.id === t.id;
                      return (
                        <div
                          key={t.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-neutral-950/60 hover:bg-neutral-800/80 transition-colors text-xs gap-2"
                        >
                          <div className="flex items-center gap-2.5 truncate min-w-0">
                            <span className="font-mono text-neutral-500 w-5 text-center shrink-0 tabular-nums">
                              {t.trackNumber || idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenTrackDetails(t)}
                              className="text-white hover:text-cyan-400 font-medium truncate text-left"
                            >
                              {t.title}
                            </button>
                            {t.isExplicit && (
                              <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded shrink-0">
                                E
                              </span>
                            )}
                            {t.isBonusTrack && (
                              <span className="text-[9px] font-mono text-violet-300 shrink-0">
                                Bonus
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 font-mono tabular-nums text-neutral-400 shrink-0">
                            {confirmDeleteTrackId === t.id ? (
                              <div className="flex items-center gap-1 font-sans">
                                <span className="text-[11px] text-red-300">Delete?</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTrackId(null)}
                                  className="px-1.5 py-0.5 rounded bg-neutral-800 text-[10px] text-neutral-200 hover:bg-neutral-700"
                                >
                                  No
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteTrackId(null);
                                    void deleteTrack(t.id);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold text-white hover:bg-red-500"
                                >
                                  Yes
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="hidden sm:inline">{formatDuration(t.duration)}</span>
                                <span>{t.playCount.toLocaleString()}</span>
                                {canManageContent(t.creatorId) && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTrackId(t.id)}
                                    title="Delete track"
                                    className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-neutral-900 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isCurrent) togglePlay();
                                    else playTrackList(albumOrdered, albumOrdered.findIndex((x) => x.id === t.id));
                                  }}
                                  className="p-1.5 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500 hover:text-neutral-950 transition-colors"
                                >
                                  {isCurrent ? (
                                    <Pause className="w-3.5 h-3.5 fill-current" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* About the Artist snippet */}
              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <ArtistAvatar
                    src={albumAvatar}
                    name={selectedAlbum.artistName}
                    className="w-10 h-10 rounded-full shrink-0 border border-neutral-700"
                  />
                  <div className="min-w-0">
                    <span className="text-[11px] font-mono uppercase text-neutral-500">
                      About the Artist
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold text-white truncate">
                        {selectedAlbum.artistName}
                      </p>
                      <span className="text-[10px] font-mono text-neutral-400 tabular-nums">
                        {getFollowerCount(selectedAlbum.creatorId).toLocaleString()}{' '}
                        {getFollowerCount(selectedAlbum.creatorId) === 1 ? 'follower' : 'followers'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-400 line-clamp-2 mt-0.5">
                      {albumAbout || 'No artist bio added yet.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!canManageContent(selectedAlbum.creatorId) && (
                    <button
                      type="button"
                      onClick={() => void toggleFollowArtist(selectedAlbum.creatorId)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        isFollowingArtist(selectedAlbum.creatorId)
                          ? 'bg-neutral-800 border-neutral-700 text-cyan-300'
                          : 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/25'
                      }`}
                    >
                      {isFollowingArtist(selectedAlbum.creatorId) ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onViewArtist(selectedAlbum.creatorId, selectedAlbum.artistName);
                      setSelectedAlbumId(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-white shrink-0"
                  >
                    View Profile
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <LightboxModal src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
};
