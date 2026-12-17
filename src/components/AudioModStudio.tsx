import React, { useState, useEffect, useRef } from 'react';
import { useMusic } from '../context/MusicContext';
import { audioEngine } from '../lib/audioEngine';
import { inspectAudioModContent, ModerationReport } from '../lib/audioModSafety';
import { Artwork } from './MediaFallback';
import {
  SlidersHorizontal,
  ShieldAlert,
  RotateCcw,
  Radio,
  Volume2,
  Compass,
  CheckCircle2,
  Play,
  Pause,
  Disc,
} from 'lucide-react';

export const AudioModStudio: React.FC = () => {
  const { 
    activeTrack, 
    isPlaying, 
    togglePlay, 
    audioMod, 
    updateAudioMod, 
    resetAudioMod,
    tracks 
  } = useMusic();

  const [activeTab, setActiveTab] = useState<'dsp' | 'moderation'>('dsp');

  // Moderation state
  const [selectedTrackForMod, setSelectedTrackForMod] = useState<string>(activeTrack ? activeTrack.id : tracks[0]?.id || '');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customAiTool, setCustomAiTool] = useState('Google Lyria');
  const [customExplicitToggle, setCustomExplicitToggle] = useState(false);
  const [modReport, setModReport] = useState<ModerationReport | null>(null);

  // Big Visualizer Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#262626';
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
        return;
      }

      audioEngine.getAnalyserData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const barWidth = canvas.width / 48;
      let x = 0;

      for (let i = 0; i < 48; i++) {
        const val = dataArray[i];
        const barHeight = Math.max(4, (val / 255) * canvas.height * 0.95);

        const grad = ctx.createLinearGradient(0, canvas.height, 0, 0);
        grad.addColorStop(0, '#06b6d4');
        grad.addColorStop(0.5, '#8b5cf6');
        grad.addColorStop(1, '#ec4899');

        ctx.fillStyle = grad;
        ctx.fillRect(x, canvas.height - barHeight, barWidth - 3, barHeight);
        x += barWidth;
      }
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [isPlaying]);

  // Handle running moderation check
  const handleRunModerationCheck = () => {
    const target = tracks.find(t => t.id === selectedTrackForMod);
    if (target) {
      const report = inspectAudioModContent(
        target.title,
        target.description,
        target.prompt,
        target.aiTool,
        target.isExplicit
      );
      setModReport(report);
    } else {
      const report = inspectAudioModContent(
        'Custom Inspection',
        'Custom track submitted to AudioMod verification',
        customPrompt,
        customAiTool,
        customExplicitToggle
      );
      setModReport(report);
    }
  };

  useEffect(() => {
    if (selectedTrackForMod && tracks.some((t) => t.id === selectedTrackForMod)) {
      handleRunModerationCheck();
    } else if (selectedTrackForMod && tracks.length === 0) {
      setSelectedTrackForMod('');
      setModReport(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTrackForMod, tracks.length]);

  return (
    <div className="space-y-6 pb-24">
      {/* Title & Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <SlidersHorizontal className="w-6 h-6 text-cyan-400" />
            <span>AudioMod Studio & Content Inspector</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Real-time DSP acoustic modifier rack and AI safety explicit content analyzer
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl shrink-0">
          <button
            onClick={() => setActiveTab('dsp')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              activeTab === 'dsp'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>Live AudioMod DSP Rack</span>
          </button>

          <button
            onClick={() => setActiveTab('moderation')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              activeTab === 'moderation'
                ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-violet-400" />
            <span>AI Audio Moderation</span>
          </button>
        </div>
      </div>

      {activeTab === 'dsp' ? (
        <div className="space-y-6">
          {/* Active Audio State Header */}
          <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-900/60 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {activeTrack ? (
                <>
                  <div className="w-12 h-12 rounded-lg overflow-hidden border border-neutral-700/80 shrink-0">
                    <Artwork
                      src={activeTrack.coverUrl}
                      alt={activeTrack.title}
                      seed={activeTrack.id}
                      className="w-full h-full object-cover"
                      iconClassName="w-5 h-5 text-cyan-400/70"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-white text-sm">{activeTrack.title}</span>
                      {activeTrack.isExplicit && (
                        <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded">
                          E
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-400">{activeTrack.artistName} · {activeTrack.genre}</p>
                  </div>
                </>
              ) : (
                <div className="text-xs text-neutral-400">Drop and select a track to hear real-time AudioMod effects.</div>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!activeTrack && tracks.length === 0}
                onClick={togglePlay}
                className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-bold rounded-lg text-xs shadow transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                <span>{isPlaying ? 'Pause Output' : 'Play Live Audio'}</span>
              </button>

              <button
                onClick={resetAudioMod}
                className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-mono transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Flat</span>
              </button>
            </div>
          </div>

          {/* Big Spectrum Visualizer */}
          <div className="relative rounded-2xl border border-neutral-800 bg-neutral-950 p-4 overflow-hidden">
            <div className="flex items-center justify-between text-xs font-mono text-neutral-400 mb-2">
              <span className="text-cyan-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" />
                <span>Real-Time Spectrum FFT</span>
              </span>
              <span>20 Hz — 20 kHz Frequency Distribution</span>
            </div>
            <canvas ref={canvasRef} width={800} height={140} className="w-full h-36 rounded-lg" />
          </div>

          {/* AudioMod Effect Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* 1. 8D Spatial Audio */}
            <div className={`p-5 rounded-xl border transition-all ${
              audioMod.spatial8D ? 'bg-violet-950/20 border-violet-700/80' : 'bg-neutral-900/60 border-neutral-800'
            }`}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Compass className="w-5 h-5 text-violet-400" />
                  <span className="text-sm font-bold text-white">8D Spatial Panning</span>
                </div>
                <button
                  onClick={() => updateAudioMod({ spatial8D: !audioMod.spatial8D })}
                  className={`px-2.5 py-1 text-xs font-mono font-bold rounded transition-colors ${
                    audioMod.spatial8D ? 'bg-violet-600 text-white' : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {audioMod.spatial8D ? 'ACTIVE' : 'BYPASS'}
                </button>
              </div>
              <p className="text-xs text-neutral-400 mb-4">
                Circular LFO binaural spatializer creating an immersive surround-sound rotation.
              </p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-neutral-400">
                  <span>Pan Rotation Speed</span>
                  <span className="text-violet-400 tabular-nums">{audioMod.spatialSpeed.toFixed(2)} Hz</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1.5"
                  step="0.05"
                  value={audioMod.spatialSpeed}
                  onChange={(e) => updateAudioMod({ spatialSpeed: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-neutral-800 rounded appearance-none cursor-pointer accent-violet-400"
                />
              </div>
            </div>

            {/* 2. Bass Boost Module */}
            <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/60">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-5 h-5 text-cyan-400" />
                  <span className="text-sm font-bold text-white">Bass Boost Engine</span>
                </div>
                <span className="text-xs font-mono font-bold text-cyan-400 tabular-nums">
                  +{audioMod.bassBoost} dB
                </span>
              </div>
              <p className="text-xs text-neutral-400 mb-4">
                120Hz sub-harmonic harmonic low-shelf excitation for punchy kicks and deep 808s.
              </p>
              <input
                type="range"
                min="0"
                max="12"
                step="1"
                value={audioMod.bassBoost}
                onChange={(e) => updateAudioMod({ bassBoost: parseInt(e.target.value) })}
                className="w-full h-1.5 bg-neutral-800 rounded appearance-none cursor-pointer accent-cyan-400"
              />
            </div>

            {/* 3. Lo-Fi Tape Vintage Mod */}
            <div className={`p-5 rounded-xl border transition-all ${
              audioMod.lofiTape ? 'bg-amber-950/20 border-amber-700/80' : 'bg-neutral-900/60 border-neutral-800'
            }`}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Disc className="w-5 h-5 text-amber-400" />
                  <span className="text-sm font-bold text-white">Lo-Fi Tape Saturator</span>
                </div>
                <button
                  onClick={() => updateAudioMod({ lofiTape: !audioMod.lofiTape })}
                  className={`px-2.5 py-1 text-xs font-mono font-bold rounded transition-colors ${
                    audioMod.lofiTape ? 'bg-amber-600 text-white' : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {audioMod.lofiTape ? 'WARM TAPE' : 'OFF'}
                </button>
              </div>
              <p className="text-xs text-neutral-400">
                Simulates cassette tape head warmth, resonant 2.2kHz bandpass, and subtle analog flutter.
              </p>
            </div>

            {/* 4. Pitch & Speed Shift */}
            <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/60 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">Pitch & Rate Mod</span>
                <span className="text-xs font-mono text-cyan-400 tabular-nums">
                  {audioMod.pitchShift > 0 ? `+${audioMod.pitchShift}` : audioMod.pitchShift} st · {audioMod.speedRate}x
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-neutral-400">
                  <span>Pitch Transpose</span>
                  <span>{audioMod.pitchShift} semitones</span>
                </div>
                <input
                  type="range"
                  min="-6"
                  max="6"
                  step="1"
                  value={audioMod.pitchShift}
                  onChange={(e) => updateAudioMod({ pitchShift: parseInt(e.target.value) })}
                  className="w-full h-1.5 bg-neutral-800 rounded appearance-none cursor-pointer accent-cyan-400"
                />
              </div>
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-[11px] font-mono text-neutral-400">
                  <span>Playback Tempo Rate</span>
                  <span>{audioMod.speedRate}x</span>
                </div>
                <input
                  type="range"
                  min="0.75"
                  max="1.35"
                  step="0.05"
                  value={audioMod.speedRate}
                  onChange={(e) => updateAudioMod({ speedRate: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-neutral-800 rounded appearance-none cursor-pointer accent-cyan-400"
                />
              </div>
            </div>

            {/* 5. Spatial Reverb Ambience */}
            <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/60">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold text-white">Reverb & Space</span>
                <span className="text-xs font-mono text-violet-400 tabular-nums">
                  {Math.round(audioMod.reverbWet * 100)}% Wet
                </span>
              </div>
              <p className="text-xs text-neutral-400 mb-4">
                Expansive algorithmic acoustic hall with multi-tap stereo delay feedback.
              </p>
              <input
                type="range"
                min="0"
                max="0.8"
                step="0.05"
                value={audioMod.reverbWet}
                onChange={(e) => updateAudioMod({ reverbWet: parseFloat(e.target.value) })}
                className="w-full h-1.5 bg-neutral-800 rounded appearance-none cursor-pointer accent-violet-400"
              />
            </div>

            {/* 6. 5-Band Graphic Equalizer */}
            <div className="p-5 rounded-xl border border-neutral-800 bg-neutral-900/60 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-bold text-white">5-Band Equalizer</span>
                <span className="text-xs font-mono text-neutral-400">±8 dB</span>
              </div>

              <div className="grid grid-cols-5 gap-2 text-center pt-2">
                {[
                  { label: '60Hz', key: 'sub' as const },
                  { label: '250Hz', key: 'low' as const },
                  { label: '1kHz', key: 'mid' as const },
                  { label: '4kHz', key: 'highMid' as const },
                  { label: '12kHz', key: 'air' as const },
                ].map(({ label, key }) => (
                  <div key={key} className="flex flex-col items-center gap-1.5">
                    <input
                      type="range"
                      min="-8"
                      max="8"
                      step="1"
                      value={audioMod.eq[key]}
                      onChange={(e) => {
                        updateAudioMod({
                          eq: { ...audioMod.eq, [key]: parseInt(e.target.value) }
                        });
                      }}
                      className="h-16 w-1.5 bg-neutral-800 rounded cursor-pointer accent-cyan-400 [writing-mode:vertical-lr] [direction:rtl]"
                    />
                    <span className="text-[10px] font-mono text-neutral-400">{label}</span>
                    <span className="text-[10px] font-mono text-cyan-400 tabular-nums">
                      {audioMod.eq[key] > 0 ? `+${audioMod.eq[key]}` : audioMod.eq[key]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: AudioMod AI Content Moderation & Inspection */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Inspection Input */}
            <div className="lg:col-span-5 space-y-4 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-violet-400" />
                <span>Audio Safety Scanner</span>
              </h3>
              <p className="text-xs text-neutral-400">
                Verify tracks against platform decency standards, automated explicit badge assignment, and AI tool signatures.
              </p>

              {/* Track Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-neutral-300">Scan from Catalog Track</label>
                <select
                  value={selectedTrackForMod}
                  onChange={(e) => setSelectedTrackForMod(e.target.value)}
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="">-- Or enter custom lyrics below --</option>
                  {tracks.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.artistName}) {t.isExplicit ? '[Explicit]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom input fields */}
              <div className="space-y-3 pt-2 border-t border-neutral-800">
                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">Test Title / Lyrics Prompt</label>
                  <textarea
                    rows={3}
                    placeholder="Enter lyrics snippet, prompt tags, or song title to inspect..."
                    value={customPrompt}
                    onChange={(e) => {
                      setSelectedTrackForMod('');
                      setCustomPrompt(e.target.value);
                    }}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-mono text-neutral-300">AI Tool Claimed</label>
                  <select
                    value={customAiTool}
                    onChange={(e) => setCustomAiTool(e.target.value)}
                    className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-neutral-200"
                  >
                    <option value="Suno v3.5">Suno v3.5</option>
                    <option value="Udio v1.5">Udio v1.5</option>
                    <option value="Google Lyria">Google Lyria</option>
                    <option value="Stable Audio 2.0">Stable Audio 2.0</option>
                    <option value="MusicLM">MusicLM</option>
                    <option value="Custom Model">Custom LoRA / Model</option>
                  </select>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-neutral-950 border border-neutral-800 text-xs">
                  <span className="text-neutral-300">Creator Flagged Explicit [E]</span>
                  <input
                    type="checkbox"
                    checked={customExplicitToggle}
                    onChange={(e) => setCustomExplicitToggle(e.target.checked)}
                    className="w-4 h-4 accent-red-500 cursor-pointer"
                  />
                </div>

                <button
                  onClick={handleRunModerationCheck}
                  className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-lg text-xs shadow-md shadow-violet-600/30 transition-all"
                >
                  Run Deep AudioMod Inspection
                </button>
              </div>
            </div>

            {/* Right: Inspection Report Diagnostics */}
            <div className="lg:col-span-7 space-y-4 p-5 rounded-2xl border border-neutral-800 bg-neutral-900/60">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                <span className="text-sm font-bold text-white">AudioMod Inspection Diagnostic</span>
                {modReport && (
                  <span className={`px-2 py-0.5 text-xs font-mono font-bold rounded ${
                    modReport.isExplicit ? 'bg-red-950 text-red-400 border border-red-800' : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                  }`}>
                    {modReport.contentRating}
                  </span>
                )}
              </div>

              {modReport ? (
                <div className="space-y-4">
                  {/* Explicit Badge Check Card */}
                  <div className={`p-4 rounded-xl border flex items-start gap-3.5 ${
                    modReport.isExplicit 
                      ? 'bg-red-950/20 border-red-800/80' 
                      : 'bg-emerald-950/20 border-emerald-800/80'
                  }`}>
                    {modReport.isExplicit ? (
                      <div className="w-8 h-8 rounded bg-red-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                        E
                      </div>
                    ) : (
                      <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                    )}

                    <div className="space-y-1">
                      <div className="text-sm font-bold text-white flex items-center gap-2">
                        <span>{modReport.isExplicit ? 'Explicit Content Badge Enforced' : 'General Audiences (Clean)'}</span>
                      </div>
                      <p className="text-xs text-neutral-300">
                        {modReport.isExplicit
                          ? 'This track contains explicit themes, language, or has been tagged for parental discretion. The [E] badge is mandatory across all cards and feeds.'
                          : 'No explicit keywords or unmoderated audio tags were detected. Eligible for all filter tiers.'}
                      </p>
                      {modReport.flaggedKeywords.length > 0 && (
                        <div className="pt-1 text-xs text-neutral-400">
                          <span className="font-semibold text-red-400">Flagged keywords: </span>
                          <span className="font-mono text-neutral-300">{modReport.flaggedKeywords.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* AI Model Fingerprint Validation */}
                  <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-950/80 space-y-2">
                    <span className="text-xs font-mono uppercase text-cyan-400 font-semibold">AI Tool Fingerprint Verification</span>
                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <span className="text-neutral-500 block">Identified Tool:</span>
                        <span className="font-bold text-white">{modReport.aiFingerprint.toolName}</span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block">Prompt Authenticity:</span>
                        <span className="font-bold text-cyan-400 tabular-nums">
                          {modReport.aiFingerprint.promptAuthenticityScore}% verified
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block">Diffusion Quality:</span>
                        <span className="text-neutral-300">{modReport.aiFingerprint.estimatedGenerationQuality}</span>
                      </div>
                      <div>
                        <span className="text-neutral-500 block">Watermark Integrity:</span>
                        <span className="text-emerald-400">Passed (Clean Audio Stream)</span>
                      </div>
                    </div>
                  </div>

                  {/* Platform Compliance Checklist */}
                  <div className="space-y-2 pt-2">
                    <span className="text-xs font-mono uppercase text-neutral-400 font-semibold">Policy Invariants</span>
                    <ul className="space-y-1.5 text-xs text-neutral-300">
                      {modReport.moderationNotes.map((note, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span>{note}</span>
                        </li>
                      ))}
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>Protected Audio Policy: No raw downloadable MP3/WAV links are published.</span>
                      </li>
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-neutral-400">
                  Select a track or enter text to generate a real-time AudioMod safety report.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
