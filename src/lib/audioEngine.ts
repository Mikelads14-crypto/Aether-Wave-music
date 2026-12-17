/**
 * Web Audio Engine & AudioMod Real-Time Processing Rack
 * Streams real user-uploaded audio files/blobs through the AudioMod DSP rack.
 * Strictly streaming only: no download links or procedural fake music fallback.
 */

export interface AudioModSettings {
  bassBoost: number; // 0 to 12 dB
  spatial8D: boolean; // 8D auto-panning
  spatialSpeed: number; // 0.1 to 2.0 Hz
  lofiTape: boolean; // Lo-Fi bandpass and warmth
  pitchShift: number; // -6 to +6 semitones
  speedRate: number; // 0.75x to 1.35x
  reverbWet: number; // 0.0 to 0.8
  eq: {
    sub: number; // 60Hz
    low: number; // 250Hz
    mid: number; // 1000Hz
    highMid: number; // 4000Hz
    air: number; // 12000Hz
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

type PitchAwareAudioElement = HTMLAudioElement & {
  preservesPitch?: boolean;
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private currentVolume = 0.8;
  private currentTime = 0;
  private trackDuration = 0;
  private loadedSrc = '';
  private audioElement: PitchAwareAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;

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
  private lfoAngle = 0;
  private lfoIntervalId: number | null = null;

  // Settings & Callbacks
  private modSettings: AudioModSettings = { ...defaultAudioMod, eq: { ...defaultAudioMod.eq } };
  private onTimeUpdateCallback: ((time: number, duration: number) => void) | null = null;
  private onEndedCallback: (() => void) | null = null;

  private initContext() {
    if (this.ctx) return;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioContextClass();

    this.analyserNode = this.ctx.createAnalyser();
    this.analyserNode.fftSize = 128;
    this.analyserNode.smoothingTimeConstant = 0.8;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.currentVolume;

    this.bassFilter = this.ctx.createBiquadFilter();
    this.bassFilter.type = 'lowshelf';
    this.bassFilter.frequency.value = 120;
    this.bassFilter.gain.value = this.modSettings.bassBoost;

    this.lofiFilter = this.ctx.createBiquadFilter();
    this.lofiFilter.type = 'lowpass';
    this.lofiFilter.frequency.value = this.modSettings.lofiTape ? 2400 : 20000;
    this.lofiFilter.Q.value = this.modSettings.lofiTape ? 3.5 : 0.7;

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

    if (this.ctx.createStereoPanner) {
      this.pannerNode = this.ctx.createStereoPanner();
    }

    this.delayNode = this.ctx.createDelay();
    this.delayNode.delayTime.value = 0.28;
    this.delayFeedback = this.ctx.createGain();
    this.delayFeedback.gain.value = 0.35;
    this.delayWet = this.ctx.createGain();
    this.delayWet.gain.value = this.modSettings.reverbWet;

    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);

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

  private applyPlaybackRate() {
    if (!this.audioElement) return;
    const preserve = this.modSettings.pitchShift === 0;
    this.audioElement.preservesPitch = preserve;
    this.audioElement.mozPreservesPitch = preserve;
    this.audioElement.webkitPreservesPitch = preserve;
    const rate = this.modSettings.speedRate * Math.pow(2, this.modSettings.pitchShift / 12);
    this.audioElement.playbackRate = Math.max(0.25, Math.min(4, rate));
  }

  public setOnTimeUpdate(cb: (time: number, duration: number) => void) {
    this.onTimeUpdateCallback = cb;
  }

  public setOnEnded(cb: () => void) {
    this.onEndedCallback = cb;
  }

  public hasLoadedSrc(audioUrl?: string): boolean {
    return !!audioUrl && !!this.audioElement && this.loadedSrc === audioUrl;
  }

  public async playTrack(audioUrl?: string, duration = 0): Promise<boolean> {
    if (!audioUrl) {
      this.pause();
      return false;
    }

    this.initContext();
    if (!this.ctx) return false;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }

    this.trackDuration = duration || 0;
    this.currentTime = 0;

    if (!this.audioElement) {
      const el = new Audio() as PitchAwareAudioElement;
      el.crossOrigin = 'anonymous';
      el.setAttribute('controlsList', 'nodownload');
      el.preload = 'auto';
      this.audioElement = el;

      if (this.bassFilter) {
        this.mediaSourceNode = this.ctx.createMediaElementSource(this.audioElement);
        this.mediaSourceNode.connect(this.bassFilter);
      }
    }

    this.audioElement.pause();
    this.audioElement.src = audioUrl;
    this.loadedSrc = audioUrl;
    this.applyPlaybackRate();

    this.audioElement.ontimeupdate = () => {
      if (!this.audioElement) return;
      this.currentTime = this.audioElement.currentTime;
      if (this.audioElement.duration && !Number.isNaN(this.audioElement.duration) && Number.isFinite(this.audioElement.duration)) {
        this.trackDuration = this.audioElement.duration;
      }
      if (this.onTimeUpdateCallback) {
        this.onTimeUpdateCallback(this.currentTime, this.trackDuration);
      }
    };

    this.audioElement.onloadedmetadata = () => {
      if (!this.audioElement) return;
      if (this.audioElement.duration && Number.isFinite(this.audioElement.duration)) {
        this.trackDuration = this.audioElement.duration;
        if (this.onTimeUpdateCallback) {
          this.onTimeUpdateCallback(this.currentTime, this.trackDuration);
        }
      }
    };

    this.audioElement.onended = () => {
      this.isPlaying = false;
      this.stop8DLoop();
      if (this.onEndedCallback) {
        this.onEndedCallback();
      }
    };

    try {
      await this.audioElement.play();
      this.isPlaying = true;
      if (this.modSettings.spatial8D) {
        this.start8DLoop();
      } else {
        this.stop8DLoop();
      }
      return true;
    } catch {
      this.isPlaying = false;
      this.stop8DLoop();
      return false;
    }
  }

  public pause() {
    this.isPlaying = false;
    if (this.audioElement) {
      this.audioElement.pause();
    }
    this.stop8DLoop();
  }

  public async resume(): Promise<boolean> {
    if (!this.audioElement || !this.loadedSrc) return false;
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }
    try {
      await this.audioElement.play();
      this.isPlaying = true;
      if (this.modSettings.spatial8D) {
        this.start8DLoop();
      }
      return true;
    } catch {
      this.isPlaying = false;
      return false;
    }
  }

  public seek(time: number) {
    const maxDur = this.trackDuration || (this.audioElement?.duration && Number.isFinite(this.audioElement.duration) ? this.audioElement.duration : time);
    this.currentTime = Math.max(0, Math.min(time, maxDur));
    if (this.audioElement && this.loadedSrc) {
      this.audioElement.currentTime = this.currentTime;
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
    this.modSettings = {
      ...this.modSettings,
      ...settings,
      eq: settings.eq ? { ...settings.eq } : this.modSettings.eq,
    };

    this.applyPlaybackRate();

    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    if (this.bassFilter) {
      this.bassFilter.gain.setValueAtTime(this.modSettings.bassBoost, t);
    }

    if (this.lofiFilter) {
      this.lofiFilter.frequency.setValueAtTime(this.modSettings.lofiTape ? 2400 : 20000, t);
      this.lofiFilter.Q.setValueAtTime(this.modSettings.lofiTape ? 3.5 : 0.7, t);
    }

    if (this.delayWet) {
      this.delayWet.gain.setValueAtTime(this.modSettings.reverbWet, t);
    }

    if (this.eqSub) this.eqSub.gain.setValueAtTime(this.modSettings.eq.sub, t);
    if (this.eqLow) this.eqLow.gain.setValueAtTime(this.modSettings.eq.low, t);
    if (this.eqMid) this.eqMid.gain.setValueAtTime(this.modSettings.eq.mid, t);
    if (this.eqHighMid) this.eqHighMid.gain.setValueAtTime(this.modSettings.eq.highMid, t);
    if (this.eqAir) this.eqAir.gain.setValueAtTime(this.modSettings.eq.air, t);

    if (this.modSettings.spatial8D && this.isPlaying) {
      this.start8DLoop();
    } else if (!this.modSettings.spatial8D) {
      this.stop8DLoop();
    }
  }

  public getAnalyserData(dataArray: Uint8Array<ArrayBuffer>): void {
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(dataArray);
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
    return { ...this.modSettings, eq: { ...this.modSettings.eq } };
  }

  private start8DLoop() {
    this.stop8DLoop();
    if (!this.modSettings.spatial8D || !this.pannerNode) return;

    this.lfoIntervalId = window.setInterval(() => {
      if (!this.isPlaying || !this.pannerNode || !this.ctx) return;
      if (!this.modSettings.spatial8D) {
        this.pannerNode.pan.setValueAtTime(0, this.ctx.currentTime);
        return;
      }
      this.lfoAngle += 0.05 * Math.PI * 2 * this.modSettings.spatialSpeed;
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
}

export const audioEngine = new AudioEngine();
