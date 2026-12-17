/**
 * Web Audio Engine & AudioMod Real-Time Processing Rack
 * Plays real audio files/blobs and routes them through the AudioMod DSP rack.
 * STRICTLY STREAMING ONLY: No download buttons or direct download links.
 */

export interface AudioModSettings {
  bassBoost: number; // 0 to 12 dB
  spatial8D: boolean; // 8D auto-panning
  spatialSpeed: number; // 0.1 to 2.0 Hz
  lofiTape: boolean; // Lo-Fi bandpass and warmth
  pitchShift: number; // -12 to +12 semitones
  speedRate: number; // 0.5x to 2.0x
  reverbWet: number; // 0.0 to 1.0
  eq: {
    sub: number; // 60Hz (-10 to +10 dB)
    low: number; // 250Hz (-10 to +10 dB)
    mid: number; // 1000Hz (-10 to +10 dB)
    highMid: number; // 4000Hz (-10 to +10 dB)
    air: number; // 12000Hz (-10 to +10 dB)
  };
}

export const defaultAudioMod: AudioModSettings = {
  bassBoost: 0,
  spatial8D: false,
  spatialSpeed: 0.25,
  lofiTape: false,
  pitchShift: 0,
  speedRate: 1.0,
  reverbWet: 0.15,
  eq: {
    sub: 0,
    low: 0,
    mid: 0,
    highMid: 0,
    air: 0,
  },
};

type PresetType = 'synthwave' | 'lofi' | 'hyperpop' | 'orchestral' | 'ambient' | 'techno';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private isPlaying: boolean = false;
  private currentVolume: number = 0.8;
  private currentTime: number = 0;
  private trackDuration: number = 180;
  private audioElement: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private isUsingRealAudio: boolean = false;

  // Synthesizer fallback for demo tracks
  private currentPreset: PresetType = 'synthwave';
  private currentBpm: number = 120;
  private stepIntervalId: number | null = null;
  private stepIndex: number = 0;

  // Audio Nodes Chain
  private masterGain: GainNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private lofiFilter: BiquadFilterNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;

  // 5-Band EQ Nodes
  private eqSub: BiquadFilterNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHighMid: BiquadFilterNode | null = null;
  private eqAir: BiquadFilterNode | null = null;

  // 8D Audio LFO
  private lfoAngle: number = 0;
  private lfoIntervalId: number | null = null;

  // Settings & Callbacks
  private modSettings: AudioModSettings = { ...defaultAudioMod };
  private onTimeUpdateCallback: ((time: number, duration: number) => void) | null = null;
  private onEndedCallback: (() => void) | null = null;

  private initContext() {
    if (this.ctx) return;
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioContextClass();

    // 1. Analyser
    this.analyserNode = this.ctx.createAnalyser();
    this.analyserNode.fftSize = 128;
    this.analyserNode.smoothingTimeConstant = 0.8;

    // 2. Master Gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.currentVolume;

    // 3. Bass Boost
    this.bassFilter = this.ctx.createBiquadFilter();
    this.bassFilter.type = 'lowshelf';
    this.bassFilter.frequency.value = 120;
    this.bassFilter.gain.value = this.modSettings.bassBoost;

    // 4. Lo-Fi Tape Filter
    this.lofiFilter = this.ctx.createBiquadFilter();
    this.lofiFilter.type = 'lowpass';
    this.lofiFilter.frequency.value = this.modSettings.lofiTape ? 2200 : 20000;

    // 5. 5-Band EQ
    this.eqSub = this.ctx.createBiquadFilter();
    this.eqSub.type = 'lowshelf';
    this.eqSub.frequency.value = 60;
    this.eqSub.gain.value = this.modSettings.eq.sub;

    this.eqLow = this.ctx.createBiquadFilter();
    this.eqLow.type = 'peaking';
    this.eqLow.frequency.value = 250;
    this.eqLow.gain.value = this.modSettings.eq.low;

    this.eqMid = this.ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1000;
    this.eqMid.gain.value = this.modSettings.eq.mid;

    this.eqHighMid = this.ctx.createBiquadFilter();
    this.eqHighMid.type = 'peaking';
    this.eqHighMid.frequency.value = 4000;
    this.eqHighMid.gain.value = this.modSettings.eq.highMid;

    this.eqAir = this.ctx.createBiquadFilter();
    this.eqAir.type = 'highshelf';
    this.eqAir.frequency.value = 12000;
    this.eqAir.gain.value = this.modSettings.eq.air;

    // 6. Stereo Panner (8D Audio)
    if (this.ctx.createStereoPanner) {
      this.pannerNode = this.ctx.createStereoPanner();
    }

    // 7. Delay / Reverb Room
    this.delayNode = this.ctx.createDelay();
    this.delayNode.delayTime.value = 0.28;
    this.delayFeedback = this.ctx.createGain();
    this.delayFeedback.gain.value = 0.35;
    this.delayWet = this.ctx.createGain();
    this.delayWet.gain.value = this.modSettings.reverbWet;

    // Connect Delay Loop
    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);

    // Audio Graph Chain:
    // bassFilter -> eqSub -> eqLow -> eqMid -> eqHighMid -> eqAir -> lofiFilter -> (delayWet & dry) -> panner -> masterGain -> analyser -> destination
    this.bassFilter.connect(this.eqSub);
    this.eqSub.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHighMid);
    this.eqHighMid.connect(this.eqAir);
    this.eqAir.connect(this.lofiFilter);

    this.lofiFilter.connect(this.delayNode);

    if (this.pannerNode) {
      this.lofiFilter.connect(this.pannerNode);
      this.delayWet.connect(this.pannerNode);
      this.pannerNode.connect(this.masterGain);
    } else {
      this.lofiFilter.connect(this.masterGain);
      this.delayWet.connect(this.masterGain);
    }

    this.masterGain.connect(this.analyserNode);
    this.analyserNode.connect(this.ctx.destination);
  }

  public setOnTimeUpdate(cb: (time: number, duration: number) => void) {
    this.onTimeUpdateCallback = cb;
  }

  public setOnEnded(cb: () => void) {
    this.onEndedCallback = cb;
  }

  public playTrack(audioUrl?: string, preset: PresetType = 'synthwave', bpm: number = 120, duration: number = 180) {
    this.initContext();
    if (!this.ctx) return;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.trackDuration = duration || 180;
    this.currentTime = 0;
    this.isPlaying = true;

    // Stop any existing playback
    this.stopStepSequencer();
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.src = '';
    }

    if (audioUrl && audioUrl.length > 0) {
      // Play real audio file / blob
      this.isUsingRealAudio = true;
      if (!this.audioElement) {
        this.audioElement = new Audio();
        this.audioElement.crossOrigin = 'anonymous';

        if (this.ctx && this.bassFilter) {
          this.mediaSourceNode = this.ctx.createMediaElementSource(this.audioElement);
          this.mediaSourceNode.connect(this.bassFilter);
        }
      }

      this.audioElement.src = audioUrl;
      this.audioElement.playbackRate = this.modSettings.speedRate;

      this.audioElement.ontimeupdate = () => {
        if (!this.audioElement) return;
        this.currentTime = this.audioElement.currentTime;
        if (this.audioElement.duration && !isNaN(this.audioElement.duration)) {
          this.trackDuration = this.audioElement.duration;
        }
        if (this.onTimeUpdateCallback) {
          this.onTimeUpdateCallback(this.currentTime, this.trackDuration);
        }
      };

      this.audioElement.onended = () => {
        this.isPlaying = false;
        if (this.onEndedCallback) {
          this.onEndedCallback();
        }
      };

      this.audioElement.play().catch(e => {
        console.warn('Playback notice:', e);
      });
    } else {
      // Procedural audio synth
      this.isUsingRealAudio = false;
      this.currentPreset = preset;
      this.currentBpm = bpm;
      this.stepIndex = 0;
      this.startStepSequencer();
    }

    this.start8DLoop();
  }

  public pause() {
    this.isPlaying = false;
    if (this.isUsingRealAudio && this.audioElement) {
      this.audioElement.pause();
    } else {
      this.stopStepSequencer();
    }
    this.stop8DLoop();
  }

  public resume() {
    if (!this.isPlaying) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.isPlaying = true;
      if (this.isUsingRealAudio && this.audioElement) {
        this.audioElement.play().catch(e => console.warn(e));
      } else {
        this.startStepSequencer();
      }
      this.start8DLoop();
    }
  }

  public seek(time: number) {
    this.currentTime = Math.max(0, Math.min(time, this.trackDuration));
    if (this.isUsingRealAudio && this.audioElement) {
      this.audioElement.currentTime = this.currentTime;
    } else {
      this.stepIndex = Math.floor((this.currentTime * this.currentBpm) / 60 * 4) % 32;
    }
    if (this.onTimeUpdateCallback) {
      this.onTimeUpdateCallback(this.currentTime, this.trackDuration);
    }
  }

  public setVolume(val: number) {
    this.currentVolume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.currentVolume, this.ctx.currentTime);
    }
  }

  public updateAudioMod(settings: Partial<AudioModSettings>) {
    this.modSettings = { ...this.modSettings, ...settings };
    if (!this.ctx) return;

    const t = this.ctx.currentTime;

    // Speed Rate
    if (this.isUsingRealAudio && this.audioElement) {
      this.audioElement.playbackRate = this.modSettings.speedRate;
    }

    // Bass
    if (this.bassFilter) {
      this.bassFilter.gain.setValueAtTime(this.modSettings.bassBoost, t);
    }

    // Lo-Fi
    if (this.lofiFilter) {
      this.lofiFilter.frequency.setValueAtTime(this.modSettings.lofiTape ? 2400 : 20000, t);
      this.lofiFilter.Q.setValueAtTime(this.modSettings.lofiTape ? 3.5 : 0.7, t);
    }

    // Delay / Reverb wet
    if (this.delayWet) {
      this.delayWet.gain.setValueAtTime(this.modSettings.reverbWet, t);
    }

    // EQ
    if (this.eqSub) this.eqSub.gain.setValueAtTime(this.modSettings.eq.sub, t);
    if (this.eqLow) this.eqLow.gain.setValueAtTime(this.modSettings.eq.low, t);
    if (this.eqMid) this.eqMid.gain.setValueAtTime(this.modSettings.eq.mid, t);
    if (this.eqHighMid) this.eqHighMid.gain.setValueAtTime(this.modSettings.eq.highMid, t);
    if (this.eqAir) this.eqAir.gain.setValueAtTime(this.modSettings.eq.air, t);
  }

  public getAnalyserData(dataArray: Uint8Array): void {
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(dataArray as any);
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public getDuration(): number {
    return this.trackDuration;
  }

  public getModSettings(): AudioModSettings {
    return { ...this.modSettings };
  }

  // Sequencer loop for procedural fallback
  private startStepSequencer() {
    this.stopStepSequencer();

    const effectiveBpm = this.currentBpm * this.modSettings.speedRate;
    const stepDurationMs = (60 / effectiveBpm / 4) * 1000;

    this.stepIntervalId = window.setInterval(() => {
      if (!this.isPlaying || !this.ctx) return;

      this.triggerStep(this.stepIndex);
      this.stepIndex = (this.stepIndex + 1) % 32;

      this.currentTime += stepDurationMs / 1000;
      if (this.onTimeUpdateCallback) {
        this.onTimeUpdateCallback(this.currentTime, this.trackDuration);
      }

      if (this.currentTime >= this.trackDuration) {
        this.pause();
        this.currentTime = 0;
        if (this.onEndedCallback) {
          this.onEndedCallback();
        }
      }
    }, stepDurationMs);
  }

  private stopStepSequencer() {
    if (this.stepIntervalId !== null) {
      clearInterval(this.stepIntervalId);
      this.stepIntervalId = null;
    }
  }

  // 8D Audio Panning Loop
  private start8DLoop() {
    this.stop8DLoop();
    if (!this.modSettings.spatial8D || !this.pannerNode) return;

    this.lfoIntervalId = window.setInterval(() => {
      if (!this.isPlaying || !this.pannerNode || !this.ctx) return;
      if (!this.modSettings.spatial8D) {
        this.pannerNode.pan.setValueAtTime(0, this.ctx.currentTime);
        return;
      }

      this.lfoAngle += 0.05 * this.modSettings.spatialSpeed;
      const panValue = Math.sin(this.lfoAngle) * 0.9;
      this.pannerNode.pan.setValueAtTime(panValue, this.ctx.currentTime);
    }, 50);
  }

  private stop8DLoop() {
    if (this.lfoIntervalId !== null) {
      clearInterval(this.lfoIntervalId);
      this.lfoIntervalId = null;
    }
    if (this.pannerNode && this.ctx) {
      this.pannerNode.pan.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  private triggerStep(step: number) {
    if (!this.ctx || !this.bassFilter) return;
    const t = this.ctx.currentTime;
    const semitoneRatio = Math.pow(2, this.modSettings.pitchShift / 12);
    const scale = this.getScaleFrequencies(this.currentPreset);

    if (step % 8 === 0 || (this.currentPreset === 'hyperpop' && step % 4 === 0)) {
      this.playKick(t);
    }
    if (step % 16 === 8) {
      this.playSnare(t);
    }
    if (step % 2 === 0) {
      this.playHiHat(t, step % 4 === 2);
    }
    if (step % 4 === 0 || step % 8 === 6) {
      const bassIndex = (Math.floor(step / 8) * 2) % scale.bass.length;
      const freq = scale.bass[bassIndex] * semitoneRatio;
      this.playBassNote(t, freq);
    }
    if (step % 2 === 0) {
      const melodyIndex = (step * 3) % scale.melody.length;
      const freq = scale.melody[melodyIndex] * semitoneRatio;
      this.playSynthNote(t, freq, this.currentPreset);
    }
  }

  private playKick(t: number) {
    if (!this.ctx || !this.bassFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    gain.gain.setValueAtTime(0.9, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.bassFilter);
    osc.start(t);
    osc.stop(t + 0.23);
  }

  private playSnare(t: number) {
    if (!this.ctx || !this.bassFilter) return;
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t);
    oscGain.gain.setValueAtTime(0.4, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(oscGain);
    oscGain.connect(this.bassFilter);
    osc.start(t);
    osc.stop(t + 0.16);

    const bufferSize = this.ctx.sampleRate * 0.18;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    const whiteNoise = this.ctx.createBufferSource();
    whiteNoise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 800;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.3, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.bassFilter);
    whiteNoise.start(t);
  }

  private playHiHat(t: number, open: boolean = false) {
    if (!this.ctx || !this.bassFilter) return;
    const bufferSize = this.ctx.sampleRate * (open ? 0.12 : 0.04);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(open ? 0.2 : 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.12 : 0.04));
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.bassFilter);
    noise.start(t);
  }

  private playBassNote(t: number, freq: number) {
    if (!this.ctx || !this.bassFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = this.currentPreset === 'synthwave' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(gain);
    gain.connect(this.bassFilter);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  private playSynthNote(t: number, freq: number, preset: PresetType) {
    if (!this.ctx || !this.bassFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (preset === 'synthwave') osc.type = 'sawtooth';
    else if (preset === 'lofi') osc.type = 'triangle';
    else if (preset === 'ambient' || preset === 'orchestral') osc.type = 'sine';
    else osc.type = 'square';

    osc.frequency.setValueAtTime(freq, t);
    const dur = preset === 'ambient' ? 0.9 : 0.28;
    const amp = preset === 'ambient' ? 0.12 : 0.2;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(amp, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.bassFilter);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  private getScaleFrequencies(preset: PresetType) {
    if (preset === 'synthwave') {
      return {
        bass: [87.31, 103.83, 116.54, 130.81],
        melody: [349.23, 392.00, 415.30, 466.16, 523.25, 622.25, 698.46]
      };
    }
    if (preset === 'lofi') {
      return {
        bass: [73.42, 92.50, 110.00, 123.47],
        melody: [293.66, 369.99, 440.00, 554.37, 587.33, 659.25]
      };
    }
    if (preset === 'hyperpop') {
      return {
        bass: [65.41, 82.41, 98.00, 110.00],
        melody: [523.25, 659.25, 783.99, 987.77, 1046.50, 1174.66]
      };
    }
    return {
      bass: [73.42, 82.41, 98.00, 110.00],
      melody: [220.00, 293.66, 329.63, 440.00, 587.33, 659.25]
    };
  }
}

export const audioEngine = new AudioEngine();
