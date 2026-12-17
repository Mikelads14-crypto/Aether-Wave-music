import React, { useEffect, useState } from 'react';
import { Track } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { Artwork, ArtistAvatar, LightboxModal } from './MediaFallback';
import {
  X,
  Copy,
  Check,
  Play,
  Pause,
  Heart,
  Images,
  Calendar,
  Trash2,
  Camera,
  UserPlus,
  UserCheck,
} from 'lucide-react';

interface TrackDetailsModalProps {
  track: Track | null;
  onClose: () => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
}

export const TrackDetailsModal: React.FC<TrackDetailsModalProps> = ({
  track,
  onClose,
  onViewArtist,
}) => {
  const {
    tracks,
    albums,
    artistProfiles,
    isPlaying,
    activeTrack,
    playTrack,
    togglePlay,
    userVotes,
    toggleVote,
    canManageContent,
    deleteTrack,
    updateTrackCover,
    isFollowingArtist,
    getFollowerCount,
    toggleFollowArtist,
  } = useMusic();
  const [copied, setCopied] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [updatingCover, setUpdatingCover] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setLightboxSrc(null);
  }, [track?.id]);

  if (!track) return null;

  const freshTrack = tracks.find((t) => t.id === track.id);
  if (!freshTrack) return null;

  const parentAlbum = freshTrack.albumId
    ? albums.find((a) => a.id === freshTrack.albumId)
    : undefined;
  const profile = artistProfiles[freshTrack.creatorId];
  const artistAvatar = profile?.avatarUrl || freshTrack.artistAvatarUrl || '';
  const aboutArtist = profile?.aboutArtist || freshTrack.aboutArtist || '';
  const gallery =
    freshTrack.galleryImages && freshTrack.galleryImages.length > 0
      ? freshTrack.galleryImages
      : parentAlbum?.galleryImages || [];

  const isCurrent = isPlaying && activeTrack?.id === freshTrack.id;
  const isVoted = userVotes.has(freshTrack.id);
  const isOwner = canManageContent(freshTrack.creatorId);
  const followerCount = getFollowerCount(freshTrack.creatorId);
  const isFollowing = isFollowingArtist(freshTrack.creatorId);

  const copyPrompt = () => {
    if (!freshTrack.prompt) return;
    navigator.clipboard?.writeText(freshTrack.prompt).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <span className="text-xs font-mono uppercase text-cyan-400 font-semibold">
            Track Details &amp; AI Prompt
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-start gap-4">
          <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-neutral-800 shadow-md shrink-0 group/cover">
            <div
              onClick={() => freshTrack.coverUrl && setLightboxSrc(freshTrack.coverUrl)}
              className={`w-full h-full ${freshTrack.coverUrl ? 'cursor-zoom-in' : ''}`}
            >
              <Artwork
                src={freshTrack.coverUrl}
                alt={freshTrack.title}
                seed={freshTrack.id}
                className="w-full h-full object-cover"
                iconClassName="w-8 h-8 text-cyan-400/70"
              />
            </div>
            {isOwner && (
              <label
                onClick={(e) => e.stopPropagation()}
                title="Upload or replace cover art"
                className={`absolute inset-x-0 bottom-0 bg-neutral-950/80 hover:bg-neutral-950/95 text-[10px] font-semibold text-neutral-200 py-1 px-1 flex items-center justify-center gap-1 cursor-pointer transition-opacity ${
                  freshTrack.coverUrl ? 'sm:opacity-0 sm:group-hover/cover:opacity-100' : 'opacity-100'
                }`}
              >
                <Camera className="w-3 h-3 text-cyan-400" />
                <span>{updatingCover ? 'Saving...' : freshTrack.coverUrl ? 'Change' : 'Add Cover'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={updatingCover}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (!f) return;
                    setUpdatingCover(true);
                    void updateTrackCover(freshTrack.id, f).finally(() => setUpdatingCover(false));
                  }}
                />
              </label>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-bold text-white truncate">{freshTrack.title}</h3>
              {freshTrack.isExplicit && (
                <span className="text-[10px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1.5 py-0.5 rounded shrink-0">
                  E
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onViewArtist(freshTrack.creatorId, freshTrack.artistName);
                  onClose();
                }}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-medium inline-flex items-center gap-2 transition-colors"
              >
                <ArtistAvatar
                  src={artistAvatar}
                  name={freshTrack.artistName}
                  className="w-5 h-5 rounded-full"
                  textClassName="text-[9px]"
                />
                <span>{freshTrack.artistName}</span>
              </button>
              <span className="text-[10px] font-mono text-neutral-400 tabular-nums">
                {followerCount.toLocaleString()} {followerCount === 1 ? 'follower' : 'followers'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-neutral-400">
              <span className="text-white font-semibold">{freshTrack.aiTool}</span>
              <span>·</span>
              <span>{freshTrack.genre}</span>
              {freshTrack.edition && freshTrack.edition !== 'Standard' && (
                <>
                  <span>·</span>
                  <span className="text-violet-300">{freshTrack.edition}</span>
                </>
              )}
              {freshTrack.albumTitle && (
                <>
                  <span>·</span>
                  <span className="truncate max-w-[180px]">{freshTrack.albumTitle}</span>
                </>
              )}
              {freshTrack.discNumber && freshTrack.albumId && (
                <>
                  <span>·</span>
                  <span>
                    Disc {freshTrack.discNumber}
                    {freshTrack.trackNumber ? ` · Track ${freshTrack.trackNumber}` : ''}
                  </span>
                </>
              )}
              {freshTrack.isBonusTrack && (
                <>
                  <span>·</span>
                  <span className="text-violet-300">Bonus</span>
                </>
              )}
            </div>

            {freshTrack.status === 'scheduled' && freshTrack.scheduledReleaseDate && (
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  Scheduled: {new Date(freshTrack.scheduledReleaseDate).toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Prompt Section */}
        <div className="space-y-1.5 p-3.5 bg-neutral-950 rounded-xl border border-neutral-800 text-xs">
          <div className="flex items-center justify-between font-mono text-neutral-400 pb-1">
            <span className="uppercase text-cyan-400 font-semibold">Generation Prompt</span>
            {freshTrack.prompt && (
              <button
                type="button"
                onClick={copyPrompt}
                className="flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white transition-colors"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>
          <p className="font-mono text-neutral-200 italic leading-relaxed break-words">
            {freshTrack.prompt || 'No prompt provided.'}
          </p>
        </div>

        {/* Description Section */}
        {freshTrack.description && (
          <div className="space-y-1.5 text-xs">
            <span className="font-mono uppercase text-neutral-400 font-semibold">
              Description &amp; Liner Notes
            </span>
            <p className="text-neutral-300 leading-relaxed bg-neutral-950/50 p-3 rounded-lg border border-neutral-800/80 whitespace-pre-line">
              {freshTrack.description}
            </p>
          </div>
        )}

        {/* Release Gallery Images */}
        {gallery.length > 0 && (
          <div className="space-y-2 text-xs">
            <span className="font-mono uppercase text-neutral-400 font-semibold flex items-center gap-1.5">
              <Images className="w-3.5 h-3.5 text-violet-400" />
              <span>Images ({gallery.length})</span>
            </span>
            <div className="grid grid-cols-4 gap-2">
              {gallery.map((imgUrl, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setLightboxSrc(imgUrl)}
                  className="aspect-square rounded-lg overflow-hidden border border-neutral-800 hover:border-cyan-400 transition-colors"
                >
                  <Artwork
                    src={imgUrl}
                    alt={`${freshTrack.title} image ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* About the Artist */}
        <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <ArtistAvatar
              src={artistAvatar}
              name={freshTrack.artistName}
              className="w-10 h-10 rounded-full shrink-0 border border-neutral-700"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <span className="text-[11px] font-mono uppercase text-neutral-500">
                About the Artist
              </span>
              <p className="text-xs font-bold text-white">{freshTrack.artistName}</p>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {aboutArtist || 'No artist bio added yet.'}
              </p>
            </div>
          </div>
          {!isOwner && (
            <button
              type="button"
              onClick={() => void toggleFollowArtist(freshTrack.creatorId)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border shrink-0 transition-colors ${
                isFollowing
                  ? 'bg-neutral-800 border-neutral-700 text-cyan-300'
                  : 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/25'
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
        </div>

        {/* Play, Vote & Owner Delete actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800">
          <div className="flex items-center gap-2 font-mono text-xs text-neutral-400 tabular-nums">
            <span>{freshTrack.playCount.toLocaleString()} plays</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => toggleVote(freshTrack.id)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded transition-colors ${
                isVoted
                  ? 'bg-red-950 border border-red-800 text-red-400'
                  : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
              <span>{freshTrack.voteCount} Votes</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isOwner && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-red-300 font-semibold">Delete?</span>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idToDelete = freshTrack.id;
                      setConfirmDelete(false);
                      void deleteTrack(idToDelete);
                      onClose();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold"
                  >
                    Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-neutral-900 hover:bg-red-950/60 border border-neutral-800 hover:border-red-800 text-neutral-400 hover:text-red-300 font-semibold rounded-xl text-xs transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                if (isCurrent) togglePlay();
                else playTrack(freshTrack);
              }}
              className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold rounded-xl text-xs transition-colors"
            >
              {isCurrent ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
              <span>{isCurrent ? 'Pause' : 'Stream Track'}</span>
            </button>
          </div>
        </div>
      </div>

      <LightboxModal src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
};
