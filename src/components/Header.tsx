import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { ArtistAvatar, Artwork } from './MediaFallback';
import { Album, Track } from '../types/music';
import { Radio, PlusCircle, LogOut, Search, X, Play, Pause, Disc, Layers, Users, RefreshCw } from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onOpenPublish: () => void;
  onOpenMyProfile?: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSubmitSearch: () => void;
  onSelectTrack: (track: Track) => void;
  onSelectAlbum: (album: Album) => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setCurrentTab,
  onOpenPublish,
  onOpenMyProfile,
  searchQuery,
  onSearchChange,
  onSubmitSearch,
  onSelectTrack,
  onSelectAlbum,
  onViewArtist,
}) => {
  const {
    user,
    logout,
    tracks,
    albums,
    artistProfiles,
    activeTrack,
    isPlaying,
    playTrack,
    togglePlay,
    getFollowerCount,
    isExplicitFilterClean,
    setIsExplicitFilterClean,
    isLocalOnlySession,
    isSyncing,
    unsyncedOwnedCount,
    syncNow,
  } = useMusic();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const desktopContainerRef = useRef<HTMLDivElement>(null);
  const mobileContainerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const myProfile = user ? artistProfiles[user.uid] : undefined;
  const displayName = myProfile?.name || user?.displayName || user?.email || 'Creator';
  const avatarSrc = myProfile?.avatarUrl || user?.photoURL || '';

  const navLinks = [
    { id: 'explore', label: 'Explore' },
    { id: 'waves', label: 'Waves' },
    { id: 'charts', label: 'Charts' },
    { id: 'audiomod', label: 'AudioMod' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'analytics', label: 'Analytics' },
  ];

  // Press "/" to focus global search when not typing in a field
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      const desktopEl = desktopInputRef.current;
      const mobileEl = mobileInputRef.current;
      if (desktopEl && desktopEl.offsetParent !== null) {
        desktopEl.focus();
      } else if (mobileEl) {
        mobileEl.focus();
      }
      setIsSearchOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isSearchOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopContainerRef.current?.contains(target);
      const inMobile = mobileContainerRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [isSearchOpen]);

  const trimmedQuery = searchQuery.trim();

  const searchResults = useMemo(() => {
    if (!trimmedQuery) {
      return { tracks: [] as Track[], albums: [] as Album[], artists: [] as { id: string; name: string; handle?: string; avatarUrl: string; genre?: string }[] };
    }
    const q = trimmedQuery.toLowerCase();

    const matchedTracks = tracks
      .filter((t) => {
        if (isExplicitFilterClean && t.isExplicit) return false;
        return (
          t.title.toLowerCase().includes(q) ||
          t.artistName.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.aiTool.toLowerCase().includes(q) ||
          (t.albumTitle || '').toLowerCase().includes(q) ||
          (t.edition || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 5);

    const matchedAlbums = albums
      .filter((a) => {
        if (isExplicitFilterClean && a.isExplicit) return false;
        return (
          a.title.toLowerCase().includes(q) ||
          a.artistName.toLowerCase().includes(q) ||
          a.genre.toLowerCase().includes(q) ||
          a.aiTool.toLowerCase().includes(q) ||
          (a.edition || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 3);

    const artistMap = new Map<
      string,
      { id: string; name: string; handle?: string; avatarUrl: string; genre?: string }
    >();
    for (const prof of Object.values(artistProfiles)) {
      artistMap.set(prof.id, {
        id: prof.id,
        name: prof.name,
        handle: prof.handle,
        avatarUrl: prof.avatarUrl || '',
        genre: prof.genre,
      });
    }
    for (const t of tracks) {
      if (!artistMap.has(t.creatorId)) {
        artistMap.set(t.creatorId, {
          id: t.creatorId,
          name: t.artistName,
          avatarUrl: t.artistAvatarUrl || '',
          genre: t.genre,
        });
      }
    }
    for (const a of albums) {
      if (!artistMap.has(a.creatorId)) {
        artistMap.set(a.creatorId, {
          id: a.creatorId,
          name: a.artistName,
          avatarUrl: a.artistAvatarUrl || '',
          genre: a.genre,
        });
      }
    }

    const matchedArtists = Array.from(artistMap.values())
      .filter(
        (ar) =>
          ar.name.toLowerCase().includes(q) ||
          (ar.handle || '').toLowerCase().includes(q) ||
          (ar.genre || '').toLowerCase().includes(q)
      )
      .slice(0, 3);

    return { tracks: matchedTracks, albums: matchedAlbums, artists: matchedArtists };
  }, [trimmedQuery, tracks, albums, artistProfiles, isExplicitFilterClean]);

  const hasAnyResults =
    searchResults.tracks.length > 0 ||
    searchResults.albums.length > 0 ||
    searchResults.artists.length > 0;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsSearchOpen(false);
      e.currentTarget.blur();
    } else if (e.key === 'Enter' && trimmedQuery) {
      e.preventDefault();
      setIsSearchOpen(false);
      onSubmitSearch();
    }
  };

  const renderDropdown = () => {
    if (!isSearchOpen || !trimmedQuery) return null;
    return (
      <div className="absolute left-0 right-0 md:left-auto md:right-0 md:w-96 mt-2 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl shadow-black/70 overflow-hidden z-50">
        {!hasAnyResults ? (
          <div className="p-5 text-center text-xs text-neutral-400">
            No matching tracks, albums, or artists.
          </div>
        ) : (
          <div className="max-h-[70vh] overflow-y-auto custom-scrollbar divide-y divide-neutral-800/80">
            {searchResults.tracks.length > 0 && (
              <div className="p-2">
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <Disc className="w-3 h-3 text-cyan-400" />
                  <span>Tracks</span>
                </div>
                {searchResults.tracks.map((track) => {
                  const playing = isPlaying && activeTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-neutral-800/80 transition-colors group"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (playing) togglePlay();
                          else playTrack(track);
                        }}
                        aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
                        className="relative w-9 h-9 rounded-lg overflow-hidden border border-neutral-800 shrink-0"
                      >
                        <Artwork
                          src={track.coverUrl}
                          alt={track.title}
                          seed={track.id}
                          className="w-full h-full object-cover"
                          iconClassName="w-4 h-4 text-cyan-400/70"
                        />
                        <div className="absolute inset-0 bg-neutral-950/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          {playing ? (
                            <Pause className="w-3.5 h-3.5 text-cyan-300 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-cyan-300 fill-current ml-0.5" />
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          onSelectTrack(track);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-white truncate">
                            {track.title}
                          </span>
                          {track.isExplicit && (
                            <span className="px-1 py-0.5 text-[9px] font-bold bg-neutral-950 border border-neutral-700 text-red-400 rounded leading-none shrink-0">
                              E
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-neutral-400 truncate">
                          {track.artistName}
                          {track.genre ? ` · ${track.genre}` : ''}
                        </p>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {searchResults.albums.length > 0 && (
              <div className="p-2">
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <Layers className="w-3 h-3 text-violet-400" />
                  <span>Albums & EPs</span>
                </div>
                {searchResults.albums.map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(false);
                      onSelectAlbum(album);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-neutral-800/80 transition-colors text-left"
                  >
                    <div className="w-9 h-9 rounded-lg overflow-hidden border border-neutral-800 shrink-0">
                      <Artwork
                        src={album.coverUrl}
                        alt={album.title}
                        seed={album.id}
                        className="w-full h-full object-cover"
                        iconClassName="w-4 h-4 text-violet-400/70"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{album.title}</p>
                      <p className="text-[11px] text-neutral-400 truncate">
                        <span className="uppercase">{album.releaseType}</span>
                        {album.edition && album.edition !== 'Standard' ? ` · ${album.edition}` : ''}
                        {' · '}
                        {album.artistName}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {searchResults.artists.length > 0 && (
              <div className="p-2">
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-neutral-500 flex items-center gap-1.5">
                  <Users className="w-3 h-3 text-cyan-400" />
                  <span>Artists</span>
                </div>
                {searchResults.artists.map((artist) => {
                  const count = getFollowerCount(artist.id);
                  return (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() => {
                        setIsSearchOpen(false);
                        onViewArtist(artist.id, artist.name);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-neutral-800/80 transition-colors text-left"
                    >
                      <div className="w-9 h-9 rounded-full overflow-hidden border border-neutral-800 shrink-0">
                        <ArtistAvatar
                          src={artist.avatarUrl}
                          name={artist.name}
                          className="w-full h-full rounded-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">{artist.name}</p>
                        <p className="text-[11px] text-neutral-400 truncate font-mono tabular-nums">
                          {count.toLocaleString()} {count === 1 ? 'follower' : 'followers'}
                          {artist.genre ? ` · ${artist.genre}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setIsSearchOpen(false);
            onSubmitSearch();
          }}
          className="w-full px-4 py-2.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 bg-neutral-950/80 hover:bg-neutral-950 border-t border-neutral-800 text-left truncate transition-colors"
        >
          See all results for &ldquo;{trimmedQuery}&rdquo;
        </button>
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-neutral-950/90 backdrop-blur-md border-b border-neutral-800/80 px-4 sm:px-6 py-3 transition-colors">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 xl:gap-5">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setCurrentTab('explore')}
          className="flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 group text-left"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 group-hover:shadow-cyan-500/40 transition-shadow">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <span className="text-lg xl:text-xl font-bold tracking-tight text-white group-hover:text-cyan-400 transition-colors">
            Zyllaria
          </span>
        </button>

        {/* Zone 2: Single-line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-[13px] xl:text-sm font-medium text-neutral-400">
          {navLinks.map((link) => (
            <button
              type="button"
              key={link.id}
              onClick={() => setCurrentTab(link.id)}
              className={`whitespace-nowrap shrink-0 transition-colors relative py-1 hover:text-white ${
                currentTab === link.id ? 'text-cyan-400 font-semibold' : ''
              }`}
            >
              {link.label}
              {currentTab === link.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full" />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: Global Searchbar + Controls + Auth Lockup */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Desktop Searchbar */}
          <div ref={desktopContainerRef} className="hidden md:block relative w-52 lg:w-44 xl:w-60">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={desktopInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setIsSearchOpen(true);
              }}
              onFocus={() => setIsSearchOpen(true)}
              onKeyDown={handleInputKeyDown}
              placeholder="Search songs, artists..."
              aria-label="Search published songs, albums, and artists"
              className="w-full pl-8 pr-8 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500/80 transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  desktopInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-neutral-500 hover:text-neutral-200 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden xl:inline-flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-neutral-500 bg-neutral-950 border border-neutral-800 rounded pointer-events-none">
                /
              </kbd>
            )}
            {renderDropdown()}
          </div>

          <button
            type="button"
            onClick={() => setIsExplicitFilterClean(!isExplicitFilterClean)}
            title={
              isExplicitFilterClean
                ? 'Clean filter active: Explicit music hidden'
                : 'Explicit music shown with [E] badge'
            }
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-mono transition-colors border whitespace-nowrap shrink-0 ${
              isExplicitFilterClean
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-400'
                : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <span className="font-bold text-[10px] bg-red-600 text-white px-1 py-0.5 rounded font-sans leading-none">
              E
            </span>
            <span className="hidden 2xl:inline">{isExplicitFilterClean ? 'Clean' : 'Explicit On'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenPublish}
            className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 rounded-lg shadow-md shadow-cyan-600/20 hover:shadow-cyan-600/35 transition-all whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Drop Music</span>
          </button>

          {user && (
            <div className="flex items-center gap-1.5 pl-2 border-l border-neutral-800 shrink-0">
              {!isLocalOnlySession ? (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={isSyncing}
                  title={
                    isSyncing
                      ? 'Syncing account and catalog...'
                      : unsyncedOwnedCount > 0
                      ? `Sync now (${unsyncedOwnedCount} local ${unsyncedOwnedCount === 1 ? 'item' : 'items'} waiting to sync${user.email ? ` to ${user.email}` : ''})`
                      : user.email
                      ? `Synced to ${user.email}`
                      : 'Synced to your Google account'
                  }
                  aria-label="Sync account and catalog"
                  className={`relative p-1.5 rounded-md hover:bg-neutral-800 transition-colors shrink-0 disabled:opacity-60 ${
                    unsyncedOwnedCount > 0
                      ? 'text-amber-400 hover:text-amber-300'
                      : 'text-neutral-400 hover:text-cyan-400'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  {!isSyncing && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                        unsyncedOwnedCount > 0 ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                    />
                  )}
                </button>
              ) : (
                <span
                  title="Local-only preview — sign in with Google to sync across devices"
                  className="hidden sm:inline text-[11px] font-mono text-violet-300 px-1"
                >
                  Local preview
                </span>
              )}
              <button
                type="button"
                onClick={onOpenMyProfile}
                title={
                  isLocalOnlySession
                    ? `Local preview profile (${displayName})`
                    : `Open artist profile (${displayName}${user.email ? ` · ${user.email}` : ''})`
                }
                className="w-8 h-8 rounded-full overflow-hidden border border-neutral-700 hover:border-cyan-400 transition-colors shrink-0"
              >
                <ArtistAvatar src={avatarSrc} name={displayName} className="w-full h-full rounded-full" />
              </button>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                className="p-1.5 text-neutral-400 hover:text-red-400 rounded-md hover:bg-neutral-800 transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Searchbar */}
      <div ref={mobileContainerRef} className="md:hidden relative pt-2.5">
        <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-[calc(50%+5px)] -translate-y-1/2 pointer-events-none" />
        <input
          ref={mobileInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => {
            onSearchChange(e.target.value);
            setIsSearchOpen(true);
          }}
          onFocus={() => setIsSearchOpen(true)}
          onKeyDown={handleInputKeyDown}
          placeholder="Search songs, albums, artists..."
          aria-label="Search published songs, albums, and artists"
          className="w-full pl-8 pr-8 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500/80 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              mobileInputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-[calc(50%+5px)] -translate-y-1/2 p-0.5 text-neutral-500 hover:text-neutral-200 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {renderDropdown()}
      </div>

      {/* Mobile Sub-Navigation Bar */}
      <div className="flex lg:hidden items-center gap-2 pt-2.5 overflow-x-auto custom-scrollbar">
        {navLinks.map((link) => (
          <button
            type="button"
            key={link.id}
            onClick={() => setCurrentTab(link.id)}
            className={`whitespace-nowrap shrink-0 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              currentTab === link.id
                ? 'bg-neutral-800 text-cyan-400 font-semibold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {link.label}
          </button>
        ))}
      </div>
    </header>
  );
};
