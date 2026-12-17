import React, { useState } from 'react';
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
  } = useMusic();
  const [copied, setCopied] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  if (!track) return null;

  const freshTrack = tracks.find((t) => t.id === track.id) || track;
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
          <div
            onClick={() => freshTrack.coverUrl && setLightboxSrc(freshTrack.coverUrl)}
            className={`w-24 h-24 rounded-xl overflow-hidden border border-neutral-800 shadow-md shrink-0 ${
              freshTrack.coverUrl ? 'cursor-zoom-in' : ''
            }`}
          >
            <Artwork
              src={freshTrack.coverUrl}
              alt={freshTrack.title}
              seed={freshTrack.id}
              className="w-full h-full object-cover"
              iconClassName="w-8 h-8 text-cyan-400/70"
            />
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
        <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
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

        {/* Play and Vote actions */}
        <div className="flex items-center justify-between pt-2 border-t border-neutral-800">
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

      <LightboxModal src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
};
