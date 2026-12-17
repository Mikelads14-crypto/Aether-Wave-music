import React, { useState } from 'react';
import { Track } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { 
  X, 
  Copy, 
  Check, 
  Play, 
  Pause, 
  Heart, 
  Sparkles, 
  Clock, 
  User, 
  Layers,
  Radio
} from 'lucide-react';

interface TrackDetailsModalProps {
  track: Track | null;
  onClose: () => void;
  onViewArtist: (artistId: string) => void;
}

export const TrackDetailsModal: React.FC<TrackDetailsModalProps> = ({ 
  track, 
  onClose,
  onViewArtist 
}) => {
  const { isPlaying, activeTrack, playTrack, togglePlay, userVotes, toggleVote } = useMusic();
  const [copied, setCopied] = useState(false);

  if (!track) return null;

  const isCurrent = isPlaying && activeTrack?.id === track.id;
  const isVoted = userVotes.has(track.id);

  const copyPrompt = () => {
    navigator.clipboard.writeText(track.prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <span className="text-xs font-mono uppercase text-cyan-400 font-semibold">
            Track Specifications & AI Prompt
          </span>
          <button
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-start gap-4">
          <img
            src={track.coverUrl}
            alt={track.title}
            className="w-24 h-24 rounded-xl object-cover border border-neutral-800 shadow-md shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-bold text-white truncate">{track.title}</h3>
              {track.isExplicit && (
                <span className="text-[10px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1.5 py-0.5 rounded">
                  EXPLICIT [E]
                </span>
              )}
            </div>

            <button
              onClick={() => {
                onViewArtist(track.creatorId);
                onClose();
              }}
              className="text-xs text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1 transition-colors"
            >
              <User className="w-3.5 h-3.5" />
              <span>{track.artistName} (View Artist Profile)</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-mono text-neutral-400 pt-1">
              <span className="text-white font-semibold">{track.aiTool}</span>
              <span>·</span>
              <span>{track.genre}</span>
              {track.bpm && (
                <>
                  <span>·</span>
                  <span>{track.bpm} BPM</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Prompt Section */}
        <div className="space-y-1.5 p-3.5 bg-neutral-950 rounded-xl border border-neutral-800 text-xs">
          <div className="flex items-center justify-between font-mono text-neutral-400 pb-1">
            <span className="uppercase text-cyan-400 font-semibold">Generation Prompt</span>
            <button
              onClick={copyPrompt}
              className="flex items-center gap-1 text-[11px] text-neutral-300 hover:text-white transition-colors"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied!' : 'Copy Prompt'}</span>
            </button>
          </div>
          <p className="font-mono text-neutral-200 italic leading-relaxed break-words">
            {track.prompt}
          </p>
        </div>

        {/* Description Section */}
        <div className="space-y-1.5 text-xs">
          <span className="font-mono uppercase text-neutral-400 font-semibold">Description & Liner Notes</span>
          <p className="text-neutral-300 leading-relaxed bg-neutral-950/50 p-3 rounded-lg border border-neutral-800/80">
            {track.description}
          </p>
        </div>

        {/* Play and Vote actions */}
        <div className="flex items-center justify-between pt-2 border-t border-neutral-800">
          <div className="flex items-center gap-2 font-mono text-xs text-neutral-400 tabular-nums">
            <span>{track.playCount.toLocaleString()} plays</span>
            <span>·</span>
            <button
              onClick={() => toggleVote(track.id)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded transition-colors ${
                isVoted ? 'bg-red-950 border border-red-800 text-red-400' : 'bg-neutral-800 text-neutral-300'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isVoted ? 'fill-current' : ''}`} />
              <span>{track.voteCount} Votes</span>
            </button>
          </div>

          <button
            onClick={() => {
              if (isCurrent) togglePlay();
              else playTrack(track);
            }}
            className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold rounded-xl text-xs transition-colors"
          >
            {isCurrent ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            <span>{isCurrent ? 'Pause' : 'Stream Track'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
