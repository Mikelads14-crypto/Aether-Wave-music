import React, { useState, useRef } from 'react';
import { useMusic } from '../context/MusicContext';
import { WaveVideo, Track } from '../types/music';
import { 
  Video, 
  Heart, 
  Play, 
  Pause, 
  Plus, 
  Volume2, 
  VolumeX, 
  Eye, 
  Music2, 
  Sparkles, 
  AlertCircle,
  X,
  Clock
} from 'lucide-react';

interface WavesViewProps {
  onOpenPublish: () => void;
}

export const WavesView: React.FC<WavesViewProps> = ({ onOpenPublish }) => {
  const { waves, addWaveVideo, playTrack, tracks, userVotes, toggleVote } = useMusic();
  const [activeWaveIndex, setActiveWaveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isPostWaveModalOpen, setIsPostWaveModalOpen] = useState(false);

  // Form for posting a wave
  const [selectedTrackId, setSelectedTrackId] = useState(tracks[0]?.id || '');
  const [caption, setCaption] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [validationError, setValidationError] = useState<string>('');

  const currentWave = waves[activeWaveIndex] || waves[0];

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValidationError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setValidationError('Please select a valid video file (MP4, WebM, QuickTime).');
      return;
    }

    const blobUrl = URL.createObjectURL(file);
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = blobUrl;

    tempVideo.onloadedmetadata = () => {
      const dur = tempVideo.duration;
      if (dur > 60) {
        setValidationError(`Video is ${Math.round(dur)}s long. Waves must not exceed 1 minute (60 seconds). Please trim your clip.`);
        setVideoFile(null);
        setVideoPreviewUrl('');
      } else {
        setVideoDuration(Math.round(dur));
        setVideoFile(file);
        setVideoPreviewUrl(blobUrl);
      }
    };
  };

  const handlePostWave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoPreviewUrl) {
      setValidationError('Please select a video file.');
      return;
    }
    if (videoDuration > 60) {
      setValidationError('Video exceeds 1 minute limit.');
      return;
    }

    const track = tracks.find(t => t.id === selectedTrackId);
    if (!track) return;

    addWaveVideo({
      trackId: track.id,
      trackTitle: track.title,
      artistName: track.artistName,
      videoUrl: videoPreviewUrl,
      coverUrl: track.coverUrl,
      duration: videoDuration || 30,
      caption: caption || `Wave visual for ${track.title}`,
      isExplicit: track.isExplicit,
    });

    setIsPostWaveModalOpen(false);
    setVideoFile(null);
    setVideoPreviewUrl('');
    setCaption('');
  };

  return (
    <div className="space-y-6 pb-24 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Video className="w-6 h-6 text-pink-400" />
            <span>Song Waves (Shorts &le; 1 Min)</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Music video teasers, 3D visualizers, and short studio clips attached to AI tracks. Maximum 60 seconds.
          </p>
        </div>

        <button
          onClick={() => setIsPostWaveModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-pink-600 to-violet-600 hover:from-pink-500 hover:to-violet-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-pink-600/25 transition-all whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Post Song Wave (&le; 1m)</span>
        </button>
      </div>

      {waves.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-3">
          <p className="text-sm text-neutral-300">No Waves posted yet. Be the first to drop a video clip under 1 minute for a song!</p>
          <button
            onClick={() => setIsPostWaveModalOpen(true)}
            className="px-4 py-2 bg-pink-600 text-white font-semibold text-xs rounded-lg"
          >
            Post First Wave
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Short Video Player */}
          <div className="lg:col-span-7 flex flex-col items-center">
            {currentWave && (
              <div className="relative w-full max-w-sm aspect-[9/16] bg-black rounded-3xl overflow-hidden border border-neutral-800 shadow-2xl group">
                {/* Real video if available, or procedural looping visualizer */}
                {currentWave.videoUrl.startsWith('http') || currentWave.videoUrl.startsWith('blob:') ? (
                  <video
                    key={currentWave.id}
                    src={currentWave.videoUrl}
                    autoPlay
                    loop
                    playsInline
                    muted={isMuted}
                    controlsList="nodownload"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full relative overflow-hidden bg-neutral-950 flex flex-col items-center justify-center p-6 text-center">
                    <img
                      src={currentWave.coverUrl}
                      alt={currentWave.trackTitle}
                      className="absolute inset-0 w-full h-full object-cover opacity-40 filter blur-sm scale-110"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/90" />
                    <div className="relative z-10 space-y-4">
                      <div className="w-20 h-20 rounded-full border-2 border-pink-400/80 flex items-center justify-center mx-auto bg-black/50 backdrop-blur-md animate-pulse">
                        <Music2 className="w-10 h-10 text-pink-400" />
                      </div>
                      <span className="text-xs font-mono text-pink-400 block tracking-widest uppercase">
                        AI Audio Wave Visualizer
                      </span>
                    </div>
                  </div>
                )}

                {/* Top Overlay Badge */}
                <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-neutral-700 text-[10px] font-mono text-pink-300 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{currentWave.duration}s Wave</span>
                  </span>
                  {currentWave.isExplicit && (
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold leading-none">
                      EXPLICIT [E]
                    </span>
                  )}
                </div>

                {/* Sound Mute Toggle */}
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="absolute top-4 right-4 z-20 p-2 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-black/90 transition-colors"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                {/* Right Interactive Rail */}
                <div className="absolute right-3 bottom-20 z-20 flex flex-col items-center gap-4">
                  <button
                    onClick={() => toggleVote(currentWave.trackId)}
                    className="p-3 rounded-full bg-black/60 backdrop-blur-md text-white hover:text-red-400 transition-colors flex flex-col items-center gap-1"
                  >
                    <Heart className={`w-5 h-5 ${userVotes.has(currentWave.trackId) ? 'fill-current text-red-500' : ''}`} />
                    <span className="text-[10px] font-mono tabular-nums">{currentWave.likes}</span>
                  </button>

                  <div className="p-3 rounded-full bg-black/60 backdrop-blur-md text-white flex flex-col items-center gap-1">
                    <Eye className="w-5 h-5 text-cyan-400" />
                    <span className="text-[10px] font-mono tabular-nums">{currentWave.views}</span>
                  </div>
                </div>

                {/* Bottom Song Information & Quick Stream */}
                <div className="absolute bottom-0 left-0 right-0 z-20 p-5 bg-gradient-to-t from-black via-black/80 to-transparent space-y-2">
                  <div className="space-y-0.5">
                    <h3 className="text-base font-bold text-white truncate">{currentWave.trackTitle}</h3>
                    <p className="text-xs text-neutral-300 truncate">{currentWave.artistName}</p>
                  </div>
                  <p className="text-xs text-neutral-400 line-clamp-2">{currentWave.caption}</p>

                  <button
                    onClick={() => {
                      const track = tracks.find(t => t.id === currentWave.trackId);
                      if (track) playTrack(track);
                    }}
                    className="w-full py-2 bg-white/20 hover:bg-white/30 backdrop-blur-md text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors mt-2"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Stream Full Audio</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Waves Feed Thumbnail Grid */}
          <div className="lg:col-span-5 space-y-3">
            <span className="text-xs font-mono uppercase text-neutral-400 font-semibold px-1">
              Browse All Waves ({waves.length})
            </span>

            <div className="space-y-2.5 max-h-[600px] overflow-y-auto custom-scrollbar pr-1">
              {waves.map((w, idx) => (
                <div
                  key={w.id}
                  onClick={() => setActiveWaveIndex(idx)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3.5 ${
                    activeWaveIndex === idx
                      ? 'bg-neutral-900 border-pink-500/70 shadow-md shadow-pink-950/30'
                      : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="relative w-14 h-20 rounded-lg overflow-hidden bg-black shrink-0 border border-neutral-800">
                    <img src={w.coverUrl} alt={w.trackTitle} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                      <Play className="w-4 h-4 text-white fill-current" />
                    </div>
                    <span className="absolute bottom-1 right-1 px-1 text-[9px] font-mono bg-black/80 rounded text-pink-300">
                      {w.duration}s
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-bold text-white truncate">{w.trackTitle}</h4>
                      {w.isExplicit && (
                        <span className="text-[9px] font-bold bg-neutral-800 text-red-400 px-1 rounded">E</span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-400 truncate">{w.artistName}</p>
                    <p className="text-[11px] text-neutral-500 truncate">{w.caption}</p>
                    <div className="flex items-center gap-3 text-[10px] font-mono text-neutral-400 pt-0.5">
                      <span>{w.views} views</span>
                      <span>·</span>
                      <span>{w.likes} likes</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Post Wave Modal */}
      {isPostWaveModalOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <form onSubmit={handlePostWave} className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Video className="w-5 h-5 text-pink-400" />
                <span>Post Song Wave (Max 1 Minute)</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsPostWaveModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Song Picker */}
            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Select Track to Attach Wave *</label>
              <select
                value={selectedTrackId}
                onChange={(e) => setSelectedTrackId(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white"
              >
                {tracks.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.artistName}) {t.isExplicit ? '[E]' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Video File Drop Zone */}
            <div className="space-y-1.5">
              <label className="text-xs font-mono text-neutral-300">Drop Video Short (&le; 60 seconds) *</label>
              <label className="border-2 border-dashed border-neutral-800 hover:border-pink-500/80 rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition-colors bg-neutral-950/60 text-center">
                <Video className="w-7 h-7 text-pink-400 mb-2" />
                <span className="text-xs font-bold text-neutral-200">
                  {videoFile ? videoFile.name : 'Click to select or drag video file here'}
                </span>
                <span className="text-[11px] font-mono text-neutral-500 mt-1">
                  MP4, WebM, MOV · Max 1 minute duration
                </span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoFileChange}
                  className="hidden"
                />
              </label>

              {videoDuration > 0 && (
                <div className="flex items-center justify-between text-xs font-mono text-emerald-400 p-2 rounded bg-emerald-950/40 border border-emerald-800/80">
                  <span>Duration Verified:</span>
                  <span className="font-bold">{videoDuration} seconds (&le; 60s limit passed)</span>
                </div>
              )}

              {validationError && (
                <div className="flex items-center gap-1.5 text-xs text-red-400 p-2 rounded bg-red-950/40 border border-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}
            </div>

            {/* Caption */}
            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Wave Caption & Hashtags</label>
              <input
                type="text"
                placeholder="e.g. Visualizer test in Unreal Engine #aimusic #waves"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-pink-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsPostWaveModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!videoPreviewUrl || videoDuration > 60}
                className="px-5 py-2 text-xs font-bold bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white rounded-lg transition-colors"
              >
                Publish Wave
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
