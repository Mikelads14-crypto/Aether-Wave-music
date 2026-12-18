import React, { useEffect, useState } from 'react';
import { Artist, Album } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { GENRE_GROUPS, ALL_GENRES } from '../lib/genres';
import { fileToImageDataUrl } from '../lib/mediaStore';
import { Artwork, ArtistAvatar, LightboxModal } from './MediaFallback';
import {
  X,
  CheckCircle2,
  Play,
  Pause,
  Heart,
  Pencil,
  Upload,
  Plus,
  Layers,
  Image as ImageIcon,
  Trash2,
  UserPlus,
  UserCheck,
} from 'lucide-react';

interface ArtistProfileModalProps {
  artist: Artist | null;
  onClose: () => void;
  onAddDiscToAlbum?: (album: Album) => void;
}

export const ArtistProfileModal: React.FC<ArtistProfileModalProps> = ({
  artist,
  onClose,
  onAddDiscToAlbum,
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
    saveArtistProfile,
    canManageContent,
    isFollowingArtist,
    toggleFollowArtist,
    deleteTrack,
    deleteAlbum,
  } = useMusic();

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editAbout, setEditAbout] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarMediaId, setAvatarMediaId] = useState<string | undefined>(undefined);
  const [headerFile, setHeaderFile] = useState<File | null>(null);
  const [headerPreview, setHeaderPreview] = useState('');
  const [headerMediaId, setHeaderMediaId] = useState<string | undefined>(undefined);
  const [keptGallery, setKeptGallery] = useState<{ url: string; mediaId?: string }[]>([]);
  const [addedGallery, setAddedGallery] = useState<{ file: File; previewUrl: string }[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState(false);
  const [confirmDeleteTrackId, setConfirmDeleteTrackId] = useState<string | null>(null);
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);

  const isRenderableImg = (u: string) =>
    u.startsWith('data:') || /^https?:\/\/\S+$/i.test(u.trim());
  const bannerSrc = isEditing ? (isRenderableImg(headerPreview) ? headerPreview.trim() : '') : artist?.headerUrl || '';

  useEffect(() => {
    setIsEditing(false);
    setLightboxSrc(null);
    setConfirmDeleteTrackId(null);
    setConfirmDeleteAlbumId(null);
  }, [artist?.id]);

  useEffect(() => {
    setBannerError(false);
  }, [bannerSrc]);

  if (!artist) return null;

  const isOwnProfile = canManageContent(artist.id);
  const isFollowing = isFollowingArtist(artist.id);
  const savedProfile = artistProfiles[artist.id];

  const artistTracks = tracks.filter(
    (t) => t.creatorId === artist.id || (!savedProfile && t.artistName.toLowerCase() === artist.name.toLowerCase())
  );
  const artistAlbums = albums.filter(
    (a) => a.creatorId === artist.id || (!savedProfile && a.artistName.toLowerCase() === artist.name.toLowerCase())
  );

  const startEditing = () => {
    setEditName(savedProfile?.name || artist.name);
    setEditHandle(savedProfile?.handle || artist.handle);
    setEditGenre(savedProfile?.genre || artist.genre || ALL_GENRES[0]);
    setEditAbout(savedProfile?.aboutArtist || artist.aboutStory || '');
    setAvatarFile(null);
    setAvatarPreview(savedProfile?.avatarUrl || artist.avatarUrl || '');
    setAvatarMediaId(savedProfile?.avatarMediaId);
    setHeaderFile(null);
    setHeaderPreview(savedProfile?.headerUrl || artist.headerUrl || '');
    setHeaderMediaId(savedProfile?.headerMediaId);
    const existingImgs = savedProfile?.galleryImages || [];
    const existingIds = savedProfile?.galleryMediaIds || [];
    const galleryLen = Math.max(existingImgs.length, existingIds.length);
    setKeptGallery(
      Array.from({ length: galleryLen }, (_, idx) => ({
        url: existingImgs[idx] || '',
        mediaId: existingIds[idx],
      })).filter((x) => Boolean(x.url || x.mediaId))
    );
    setAddedGallery([]);
    setIsEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setIsSaving(true);
    try {
      await saveArtistProfile({
        id: artist.id,
        name: editName.trim(),
        handle: editHandle.trim(),
        genre: editGenre.trim(),
        aboutArtist: editAbout.trim(),
        avatarFile,
        avatarUrl: avatarFile ? undefined : avatarPreview.trim(),
        avatarMediaId: avatarFile ? undefined : avatarMediaId,
        headerFile,
        headerUrl: headerFile ? undefined : headerPreview.trim(),
        headerMediaId: headerFile ? undefined : headerMediaId,
        keptGalleryItems: keptGallery,
        addedGalleryFiles: addedGallery.map((g) => g.file),
      });
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="relative bg-neutral-900 border border-neutral-800 rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl my-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-neutral-950/75 hover:bg-neutral-950 text-neutral-300 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Visual Banner */}
        <div
          onClick={() => artist.headerUrl && !isEditing && setLightboxSrc(artist.headerUrl)}
          className={`relative h-44 sm:h-52 w-full overflow-hidden bg-gradient-to-br from-cyan-950 via-neutral-900 to-violet-950 ${
            artist.headerUrl && !isEditing ? 'cursor-zoom-in' : ''
          }`}
        >
          {bannerSrc && !bannerError && (
            <img
              src={bannerSrc}
              alt={artist.name}
              referrerPolicy={bannerSrc.startsWith('http') ? 'no-referrer' : undefined}
              onContextMenu={(e) => e.preventDefault()}
              onError={() => setBannerError(true)}
              className="w-full h-full object-cover opacity-70"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-900 via-neutral-900/50 to-transparent" />
        </div>

        <div className="relative px-5 sm:px-6 pb-6 pt-0 space-y-6">
          {isEditing ? (
            <form onSubmit={handleSave} className="space-y-4 -mt-12 relative z-10">
              <div className="flex flex-wrap items-end gap-4">
                <div className="w-24 h-24 rounded-2xl overflow-hidden border-4 border-neutral-900 bg-neutral-950 shrink-0 shadow-xl">
                  <ArtistAvatar
                    src={isRenderableImg(avatarPreview) ? avatarPreview.trim() : ''}
                    name={editName || 'Artist'}
                    className="w-full h-full"
                    textClassName="text-2xl"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <label className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Artist Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (f) {
                          setAvatarFile(f);
                          setAvatarMediaId(undefined);
                          void fileToImageDataUrl(f, 512)
                            .then((url) => setAvatarPreview(url))
                            .catch(() => {});
                        }
                      }}
                    />
                  </label>
                  <label className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                    <span>Banner Image</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        if (f) {
                          setHeaderFile(f);
                          setHeaderMediaId(undefined);
                          void fileToImageDataUrl(f, 1280)
                            .then((url) => setHeaderPreview(url))
                            .catch(() => {});
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="url"
                    maxLength={500}
                    placeholder="Or paste public https:// avatar URL"
                    aria-label="Artist avatar image URL"
                    value={
                      avatarPreview.startsWith('data:') || avatarPreview.startsWith('blob:')
                        ? ''
                        : avatarPreview
                    }
                    onChange={(e) => {
                      setAvatarFile(null);
                      setAvatarMediaId(undefined);
                      setAvatarPreview(e.target.value);
                    }}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                  />
                  <input
                    type="url"
                    maxLength={500}
                    placeholder="Or paste public https:// banner URL"
                    aria-label="Artist banner image URL"
                    value={
                      headerPreview.startsWith('data:') || headerPreview.startsWith('blob:')
                        ? ''
                        : headerPreview
                    }
                    onChange={(e) => {
                      setHeaderFile(null);
                      setHeaderMediaId(undefined);
                      setHeaderPreview(e.target.value);
                    }}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
                <p className="text-[11px] text-neutral-500">
                  Files picked from a device stay on this browser until Firebase Storage is enabled;
                  paste an HTTPS link to display on all devices.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">Artist Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">Handle</label>
                  <input
                    type="text"
                    maxLength={50}
                    value={editHandle}
                    onChange={(e) => setEditHandle(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">Primary Genre</label>
                  <select
                    value={ALL_GENRES.includes(editGenre) ? editGenre : ''}
                    onChange={(e) => setEditGenre(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    {!ALL_GENRES.includes(editGenre) && (
                      <option value="">{editGenre || 'Select genre'}</option>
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
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-mono text-neutral-300">About the Artist</label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={editAbout}
                  onChange={(e) => setEditAbout(e.target.value)}
                  placeholder="Tell listeners about your music, story, and style..."
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono text-neutral-300">Artist Gallery Images</label>
                  <label className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] font-semibold text-cyan-300 cursor-pointer inline-flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Images</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []).filter(
                          (f) =>
                            f.type.startsWith('image/') ||
                            /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name)
                        );
                        e.currentTarget.value = '';
                        if (files.length === 0) return;
                        void Promise.all(
                          files.slice(0, 12).map(async (file) => ({
                            file,
                            previewUrl: await fileToImageDataUrl(file, 900),
                          }))
                        )
                          .then((items) => setAddedGallery((prev) => [...prev, ...items].slice(0, 12)))
                          .catch(() => {});
                      }}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {keptGallery.map((item, idx) =>
                    item.url ? (
                      <div
                        key={`kept-${idx}`}
                        className="relative w-16 h-16 rounded-lg overflow-hidden border border-neutral-700"
                      >
                        <img
                          src={item.url}
                          alt="Gallery"
                          referrerPolicy={item.url.startsWith('http') ? 'no-referrer' : undefined}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setKeptGallery((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-neutral-950/85 text-white hover:text-red-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : null
                  )}
                  {addedGallery.map((item, idx) => (
                    <div
                      key={`new-${idx}`}
                      className="relative w-16 h-16 rounded-lg overflow-hidden border border-cyan-600/70"
                    >
                      <img src={item.previewUrl} alt="New gallery" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setAddedGallery((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-neutral-950/85 text-white hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
                {keptGallery.some((item) => !item.url && Boolean(item.mediaId)) && (
                  <p className="text-[11px] text-neutral-500">
                    {keptGallery.filter((item) => !item.url && Boolean(item.mediaId)).length}{' '}
                    gallery{' '}
                    {keptGallery.filter((item) => !item.url && Boolean(item.mediaId)).length === 1
                      ? 'photo'
                      : 'photos'}{' '}
                    stored on another device will be preserved.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-neutral-950 rounded-lg disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Avatar and Primary Identity */}
              <div className="flex flex-col sm:flex-row items-center sm:items-end justify-between gap-4 -mt-14 sm:-mt-16">
                <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 text-center sm:text-left min-w-0">
                  <div
                    onClick={() => artist.avatarUrl && setLightboxSrc(artist.avatarUrl)}
                    className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-4 border-neutral-900 shadow-2xl bg-neutral-950 shrink-0 ${
                      artist.avatarUrl ? 'cursor-zoom-in' : ''
                    }`}
                  >
                    <ArtistAvatar
                      src={artist.avatarUrl}
                      name={artist.name}
                      className="w-full h-full"
                      textClassName="text-3xl"
                    />
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-center sm:justify-start gap-1.5">
                      <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight truncate">
                        {artist.name}
                      </h2>
                      {artist.verified && (
                        <CheckCircle2 className="w-5 h-5 text-cyan-400 fill-cyan-400/20 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs font-mono text-cyan-400 truncate">
                      {artist.handle}
                      {artist.genre ? ` · ${artist.genre}` : ''}
                      {isOwnProfile && typeof artist.followingCount === 'number'
                        ? ` · Following ${artist.followingCount}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isOwnProfile ? (
                    <button
                      type="button"
                      onClick={startEditing}
                      className="flex items-center gap-1.5 px-3.5 py-2.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-semibold rounded-xl text-xs transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Edit Profile</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void toggleFollowArtist(artist.id)}
                      className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                        isFollowing
                          ? 'bg-neutral-800 border-neutral-700 text-cyan-300 hover:border-neutral-600'
                          : 'bg-violet-600 hover:bg-violet-500 border-violet-500 text-white'
                      }`}
                    >
                      {isFollowing ? (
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
                    disabled={artistTracks.length === 0}
                    onClick={() => playTrackList(artistTracks, 0)}
                    className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all text-xs"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                    <span>Play All</span>
                  </button>
                </div>
              </div>

              {/* Real KPI Statistics Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-neutral-950/70 border border-neutral-800 text-center font-mono">
                <div>
                  <span className="text-[11px] text-neutral-500 block uppercase">Followers</span>
                  <span className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums">
                    {artist.followersCount.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-neutral-500 block uppercase">Releases</span>
                  <span className="text-sm sm:text-base font-bold text-white tabular-nums">
                    {artist.releasesCount}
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

              {/* About the Artist */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-mono">
                  About the Artist
                </h3>
                <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed bg-neutral-950/40 p-4 rounded-xl border border-neutral-800/80 whitespace-pre-line">
                  {artist.aboutStory ||
                    (isOwnProfile
                      ? 'Add your bio, story, and artist image using Edit Profile.'
                      : 'This artist has not added a bio yet.')}
                </p>
              </div>

              {/* AI Tool Stack */}
              {artist.aiToolStack.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-mono uppercase text-neutral-400">AI Tools Used</h4>
                  <p className="text-xs font-mono text-cyan-300">
                    {artist.aiToolStack.join(' · ')}
                  </p>
                </div>
              )}

              {/* Image Gallery */}
              {artist.galleryImages.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-mono uppercase text-neutral-400">Images &amp; Artwork Gallery</h4>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {artist.galleryImages.map((imgUrl, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => setLightboxSrc(imgUrl)}
                        className="aspect-square rounded-xl overflow-hidden border border-neutral-800 hover:border-cyan-400 bg-neutral-950 group transition-colors"
                      >
                        <Artwork
                          src={imgUrl}
                          alt={`${artist.name} image ${i + 1}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Albums / EPs / Deluxes */}
              {artistAlbums.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-neutral-800">
                  <h4 className="text-xs font-mono uppercase text-neutral-300 font-bold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-violet-400" />
                    <span>Albums, EPs &amp; Deluxes ({artistAlbums.length})</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {artistAlbums.map((alb) => {
                      const discCount = Math.max(1, alb.discs?.length || 1);
                      const albTracks = tracks.filter(
                        (t) => alb.trackIds.includes(t.id) || t.albumId === alb.id
                      );
                      return (
                        <div
                          key={alb.id}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-neutral-950/60 border border-neutral-800"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-12 h-12 rounded-lg overflow-hidden border border-neutral-800 shrink-0">
                              <Artwork
                                src={alb.coverUrl}
                                alt={alb.title}
                                seed={alb.id}
                                className="w-full h-full object-cover"
                                iconClassName="w-5 h-5 text-violet-400/70"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-white truncate">
                                  {alb.title}
                                </span>
                                {alb.isExplicit && (
                                  <span className="text-[9px] font-bold bg-neutral-800 text-red-400 px-1 rounded">
                                    E
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-neutral-400 block truncate">
                                {alb.releaseType.toUpperCase()}
                                {alb.edition && alb.edition !== 'Standard' ? ` · ${alb.edition}` : ''}
                                {discCount > 1 ? ` · ${discCount} Discs` : ''} · {albTracks.length} tracks
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {confirmDeleteAlbumId === alb.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAlbumId(null)}
                                  className="px-2 py-1 rounded bg-neutral-800 text-[10px] text-neutral-200 hover:bg-neutral-700"
                                >
                                  No
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteAlbumId(null);
                                    void deleteAlbum(alb.id);
                                  }}
                                  className="px-2 py-1 rounded bg-red-600 text-[10px] font-bold text-white hover:bg-red-500"
                                >
                                  Delete
                                </button>
                              </div>
                            ) : (
                              <>
                                {isOwnProfile && onAddDiscToAlbum && (
                                  <button
                                    type="button"
                                    onClick={() => onAddDiscToAlbum(alb)}
                                    className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[10px] font-mono text-violet-300"
                                    title="Add disc or deluxe tracks"
                                  >
                                    + Disc
                                  </button>
                                )}
                                {isOwnProfile && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAlbumId(alb.id)}
                                    className="p-1.5 rounded bg-neutral-900 hover:bg-red-950/70 text-neutral-500 hover:text-red-400"
                                    title={`Delete ${alb.releaseType}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => albTracks.length > 0 && playTrackList(albTracks, 0)}
                                  className="p-1.5 rounded-md bg-cyan-500 text-neutral-950 hover:bg-cyan-400"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Discography Tracks */}
              <div className="space-y-2.5 pt-2 border-t border-neutral-800">
                <h4 className="text-xs font-mono uppercase text-neutral-300 font-bold">
                  Published Tracks ({artistTracks.length})
                </h4>
                {artistTracks.length === 0 ? (
                  <div className="p-6 text-center rounded-xl border border-dashed border-neutral-800 text-xs text-neutral-500">
                    No tracks published yet.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                    {artistTracks.map((track, idx) => {
                      const isCurrent = isPlaying && activeTrack?.id === track.id;
                      const isVoted = userVotes.has(track.id);
                      return (
                        <div
                          key={track.id}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-neutral-950/60 hover:bg-neutral-800/80 transition-colors text-xs gap-2"
                        >
                          <div className="flex items-center gap-3 truncate min-w-0">
                            <span className="font-mono text-neutral-500 w-4 text-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="w-8 h-8 rounded overflow-hidden shrink-0 border border-neutral-800">
                              <Artwork
                                src={track.coverUrl}
                                alt={track.title}
                                seed={track.id}
                                className="w-full h-full object-cover"
                                iconClassName="w-4 h-4 text-cyan-400/70"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-white truncate max-w-[200px]">
                                  {track.title}
                                </span>
                                {track.isExplicit && (
                                  <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded shrink-0">
                                    E
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] font-mono text-neutral-400 truncate block">
                                {track.releaseType.toUpperCase()}
                                {track.discNumber && track.albumId ? ` · Disc ${track.discNumber}` : ''}{' '}
                                · {track.genre}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 font-mono tabular-nums text-neutral-400 shrink-0">
                            {confirmDeleteTrackId === track.id ? (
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
                                    void deleteTrack(track.id);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold text-white hover:bg-red-500"
                                >
                                  Yes
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="hidden sm:inline">{track.playCount.toLocaleString()} plays</span>
                                <button
                                  type="button"
                                  onClick={() => toggleVote(track.id)}
                                  className={`p-1 rounded ${
                                    isVoted ? 'text-red-400' : 'text-neutral-500 hover:text-white'
                                  }`}
                                >
                                  <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
                                </button>
                                {isOwnProfile && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTrackId(track.id)}
                                    title="Delete track"
                                    className="p-1 rounded text-neutral-500 hover:text-red-400"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isCurrent) togglePlay();
                                    else playTrack(track);
                                  }}
                                  className="p-1.5 rounded-md bg-cyan-500 text-neutral-950 hover:bg-cyan-400 transition-colors"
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
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <LightboxModal src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
};
