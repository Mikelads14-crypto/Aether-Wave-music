import React, { useEffect, useRef, useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { audioEngine } from '../lib/audioEngine';
import { Artwork } from './MediaFallback';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Heart,
  SlidersHorizontal,
  Info,
  AlertCircle,
  X,
} from 'lucide-react';

interface BottomPlayerProps {
  onOpenAudioMod: () => void;
  onOpenInfo: () => void;
  onViewArtist: (creatorId: string, artistName?: string) => void;
}

export const BottomPlayer: React.FC<BottomPlayerProps> = ({
  onOpenAudioMod,
  onOpenInfo,
  onViewArtist,
}) => {
  const {
    activeTrack,
    isPlaying,
    togglePlay,
    seek,
    currentTime,
    duration,
    volume,
    setVolume,
    playNext,
    playPrevious,
    userVotes,
    toggleVote,
    audioMod,
    updateAudioMod,
    playbackError,
    clearPlaybackError,
  } = useMusic();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const prevVolume = useRef(volume);

  useEffect(() => {
    let animId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dataArray = new Uint8Array(new ArrayBuffer(64));

    const render = () => {
      animId = requestAnimationFrame(render);
      if (!isPlaying) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
        return;
      }

      audioEngine.getAnalyserData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barWidth = canvas.width / 32;
      let x = 0;

      for (let i = 0; i < 32; i++) {
        const val = dataArray[i];
        const barHeight = Math.max(2, (val / 255) * canvas.height * 0.9);
        const grad = ctx.createLinearGradient(0, canvas.height, 0, 0);
        grad.addColorStop(0, '#06b6d4');
        grad.addColorStop(1, '#8b5cf6');
        ctx.fillStyle = grad;
        ctx.fillRect(x, canvas.height - barHeight, barWidth - 2, barHeight);
        x += barWidth;
      }
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [isPlaying]);

  const formatTime = (secs: number) => {
    const safe = Number.isFinite(secs) && secs > 0 ? secs : 0;
    const mins = Math.floor(safe / 60);
    const remainder = Math.floor(safe % 60);
    return `${mins}:${remainder < 10 ? '0' : ''}${remainder}`;
  };

  const handleVolumeToggle = () => {
    if (isMuted) {
      setVolume(prevVolume.current || 0.8);
      setIsMuted(false);
    } else {
      prevVolume.current = volume;
      setVolume(0);
      setIsMuted(true);
    }
  };

  if (!activeTrack) return null;

  const isVoted = userVotes.has(activeTrack.id);
  const displayDuration = duration || activeTrack.duration || 0;

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed bottom-0 left-0 right-0 z-40 bg-neutral-950/95 backdrop-blur-xl border-t border-neutral-800/80 px-4 py-2.5 transition-all select-none"
    >
      {playbackError && (
        <div className="max-w-7xl mx-auto mb-2 px-3 py-1.5 rounded-lg bg-red-950/70 border border-red-800/80 text-xs text-red-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="truncate">{playbackError}</span>
          </div>
          <button
            type="button"
            onClick={clearPlaybackError}
            className="text-red-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-3 md:gap-6">
        {/* Left: Track Information & Album Artwork */}
        <div className="flex items-center gap-3 w-full md:w-1/4 min-w-[220px]">
          <div className="relative group shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-neutral-800 shadow-md">
            <Artwork
              src={activeTrack.coverUrl}
              alt={activeTrack.title}
              seed={activeTrack.id}
              className="w-full h-full object-cover"
              iconClassName="w-5 h-5 text-cyan-400/70"
            />
          </div>

          <div className="flex flex-col min-w-0 pr-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenInfo}
                className="text-sm font-semibold text-white hover:text-cyan-400 transition-colors truncate max-w-[160px] sm:max-w-[200px] text-left"
              >
                {activeTrack.title}
              </button>
              {activeTrack.isExplicit && (
                <span
                  title="Explicit Content"
                  className="px-1 py-0.5 text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 rounded shrink-0 leading-none"
                >
                  E
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
              <button
                type="button"
                onClick={() => onViewArtist(activeTrack.creatorId, activeTrack.artistName)}
                className="truncate hover:text-cyan-400 transition-colors"
              >
                {activeTrack.artistName}
              </button>
              {activeTrack.discNumber && activeTrack.albumId && (
                <>
                  <span className="text-neutral-600">·</span>
                  <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                    Disc {activeTrack.discNumber}
                  </span>
                </>
              )}
              <span className="text-neutral-600">·</span>
              <span className="text-[11px] text-cyan-400 font-mono truncate">{activeTrack.aiTool}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => toggleVote(activeTrack.id)}
            title={isVoted ? 'Remove vote' : 'Vote for this track'}
            className={`p-2 rounded-lg transition-colors shrink-0 ml-auto md:ml-0 ${
              isVoted
                ? 'text-red-400 bg-red-950/40 hover:bg-red-900/40'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <Heart className={`w-4 h-4 ${isVoted ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenInfo}
            title="Track Details & AI Prompt"
            className="p-2 text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 rounded-lg transition-colors hidden sm:inline-flex"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        {/* Center: Playback Controls & Seeker */}
        <div className="flex flex-col items-center gap-1.5 w-full md:w-2/4 max-w-xl">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={playPrevious}
              className="p-1.5 text-neutral-400 hover:text-white transition-colors"
              title="Previous Track"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="w-9 h-9 rounded-full bg-white text-neutral-950 hover:bg-cyan-400 flex items-center justify-center shadow-lg transition-transform active:scale-95"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNext}
              className="p-1.5 text-neutral-400 hover:text-white transition-colors"
              title="Next Track"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-neutral-400">
            <span className="w-9 text-right">{formatTime(currentTime)}</span>
            <div className="relative flex-1 flex items-center">
              <input
                type="range"
                min="0"
                max={displayDuration || 1}
                step="0.5"
                value={Math.min(currentTime, displayDuration || 1)}
                onChange={(e) => seek(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-none"
              />
            </div>
            <span className="w-9">{formatTime(displayDuration)}</span>
          </div>
        </div>

        {/* Right: AudioMod Quick Toggles & Volume */}
        <div className="flex items-center justify-end gap-3 w-full md:w-1/4">
          <div className="hidden lg:block w-20 h-6 bg-neutral-900/80 rounded border border-neutral-800/80 overflow-hidden">
            <canvas ref={canvasRef} width={80} height={24} className="w-full h-full" />
          </div>

          <button
            type="button"
            onClick={() => updateAudioMod({ spatial8D: !audioMod.spatial8D })}
            title={audioMod.spatial8D ? '8D Spatial Audio: Active' : 'Enable 8D Spatial Audio'}
            className={`px-2 py-1 text-[10px] font-mono rounded border transition-colors whitespace-nowrap ${
              audioMod.spatial8D
                ? 'bg-violet-950/80 border-violet-700 text-violet-300 font-bold'
                : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
            }`}
          >
            8D {audioMod.spatial8D ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={onOpenAudioMod}
            title="Open AudioMod Rack & FX Studio"
            className="p-2 text-neutral-400 hover:text-cyan-400 hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 text-xs whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden xl:inline text-xs font-medium">AudioMod</span>
          </button>

          <div className="flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={handleVolumeToggle}
              className="p-1.5 text-neutral-400 hover:text-white transition-colors"
            >
              {volume === 0 || isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setIsMuted(false);
                setVolume(parseFloat(e.target.value));
              }}
              className="w-16 h-1 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
