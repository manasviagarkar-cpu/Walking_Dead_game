import { ZombieType } from './constants';

export type WhisperTrigger = 'closer' | 'keepShooting' | 'empty' | 'bleeding' | 'nearDeath';

const WHISPER_LINES: Record<WhisperTrigger, string[]> = {
  closer: ["They're coming...", 'Look behind the mist...'],
  keepShooting: ["Don't stop shooting...", 'Keep firing!'],
  empty: ['Out of bullets?', 'Empty chamber!'],
  bleeding: ["You're bleeding...", 'Hold on...'],
  nearDeath: ['Last light... is fading...', 'Almost gone...'],
};

export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private earRingGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private started = false;
  private dangerLevel = 0; // 0..1

  private bedNodes: AudioNode[] = [];
  private heartbeatTimer: number | null = null;
  private moanTimer: number | null = null;
  private lastWhisperAt = 0;

  public unlockAndStart(): void {
    if (typeof window === 'undefined') return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 12;
      this.limiter.ratio.value = 8;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.95;

      this.limiter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.bedGain = this.ctx.createGain();
      this.bedGain.gain.value = 0.72;
      this.bedGain.connect(this.limiter);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 3.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    // iOS Safari unlock: play a silent 1-sample buffer inside user gesture
    try {
      const silent = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }

    if (!this.started) {
      this.started = true;
      this.startHeavyBed();
      this.scheduleNextMoan();
      this.scheduleNextHeartbeat();
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.started && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.95, this.ctx.currentTime, 0.03);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setDangerLevel(level: number, nearDeath = false): void {
    this.dangerLevel = Math.max(0, Math.min(1, level));

    if (this.ctx && this.tensionFilter) {
      const targetFreq = 220 + this.dangerLevel * 580;
      this.tensionFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.2);
    }

    if (this.ctx && this.earRingGain) {
      const ringTarget = nearDeath && !this.muted ? 0.075 : 0.0;
      this.earRingGain.gain.setTargetAtTime(ringTarget, this.ctx.currentTime, 0.25);
    }
  }

  public stopLoops(): void {
    if (this.heartbeatTimer !== null) {
      window.clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.moanTimer !== null) {
      window.clearTimeout(this.moanTimer);
      this.moanTimer = null;
    }
    this.started = false;

    if (this.bedGain && this.ctx) {
      this.bedGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.08);
    }
    if (this.earRingGain && this.ctx) {
      this.earRingGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.05);
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public resumeRoundAmbience(): void {
    if (!this.ctx) {
      this.unlockAndStart();
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.bedGain) {
      this.bedGain.gain.setTargetAtTime(0.72, this.ctx.currentTime, 0.12);
    }
    if (!this.started) {
      this.started = true;
      if (this.bedNodes.length === 0) {
        this.startHeavyBed();
      }
      this.scheduleNextMoan();
      this.scheduleNextHeartbeat();
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.4 + white * 0.18; // Mixed low rumble + crisp high air
    }
    return buffer;
  }

  private startHeavyBed(): void {
    if (!this.ctx || !this.bedGain || !this.noiseBuffer) return;

    // 1. Constant heavy low horror drone (never drops out)
    const sub = this.ctx.createOscillator();
    const droneSaw = this.ctx.createOscillator();
    const droneTri = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 46;
    droneSaw.type = 'sawtooth';
    droneSaw.frequency.value = 55;
    droneTri.type = 'triangle';
    droneTri.frequency.value = 82.4; // tense fifth interval

    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 230;
    droneFilter.Q.value = 1.6;
    this.tensionFilter = droneFilter;

    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.42;

    sub.connect(droneFilter);
    droneSaw.connect(droneFilter);
    droneTri.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(this.bedGain);

    sub.start();
    droneSaw.start();
    droneTri.start();

    // 2. Dense swirling swamp wind (mid + crisp high shimmer)
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;

    const windMid = this.ctx.createBiquadFilter();
    windMid.type = 'bandpass';
    windMid.frequency.value = 460;
    windMid.Q.value = 1.4;

    const windLfo = this.ctx.createOscillator();
    const windLfoGain = this.ctx.createGain();
    windLfo.frequency.value = 0.21;
    windLfoGain.gain.value = 220;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windMid.frequency);

    const windHigh = this.ctx.createBiquadFilter();
    windHigh.type = 'highpass';
    windHigh.frequency.value = 2400;

    const windMidGain = this.ctx.createGain();
    windMidGain.gain.value = 0.44;
    const windHighGain = this.ctx.createGain();
    windHighGain.gain.value = 0.14;

    windSrc.connect(windMid);
    windMid.connect(windMidGain);
    windMidGain.connect(this.bedGain);

    windSrc.connect(windHigh);
    windHigh.connect(windHighGain);
    windHighGain.connect(this.bedGain);

    windSrc.start();
    windLfo.start();

    // 3. Near-death tinnitus ear-ringing oscillator (controlled by danger state)
    const ringOsc = this.ctx.createOscillator();
    ringOsc.type = 'sine';
    ringOsc.frequency.value = 3580;
    this.earRingGain = this.ctx.createGain();
    this.earRingGain.gain.value = 0.0;
    ringOsc.connect(this.earRingGain);
    this.earRingGain.connect(this.bedGain);
    ringOsc.start();

    this.bedNodes.push(sub, droneSaw, droneTri, windSrc, windLfo, ringOsc);
  }

  private scheduleNextHeartbeat(): void {
    if (!this.started) return;
    // Accelerates rapidly as life drops or timer enters final 10 seconds
    const interval = 760 - this.dangerLevel * 430; // 760ms (~79 BPM) -> 330ms (~182 BPM)
    this.playHeartbeatPulse();
    this.heartbeatTimer = window.setTimeout(() => {
      this.scheduleNextHeartbeat();
    }, interval);
  }

  private playHeartbeatPulse(): void {
    if (!this.ctx || !this.limiter || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = 0.34 + this.dangerLevel * 0.34;

    const thump = (offset: number, startFreq: number, endFreq: number, peak: number) => {
      if (!this.ctx || !this.limiter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + offset + 0.11);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(peak, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);

      osc.connect(gain);
      gain.connect(this.limiter);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    };

    thump(0, 74, 34, vol);
    thump(0.13, 60, 29, vol * 0.78);
  }

  private scheduleNextMoan(): void {
    if (!this.started) return;
    // Frequent distant moans so the soundscape stays packed & tense
    const delay = 1900 + Math.random() * 2100 - this.dangerLevel * 600;
    this.moanTimer = window.setTimeout(() => {
      this.playDistantMoan((Math.random() * 2 - 1) * 0.85);
      this.scheduleNextMoan();
    }, Math.max(950, delay));
  }

  private playDistantMoan(pan: number): void {
    if (!this.ctx || !this.bedGain || this.muted) return;
    const now = this.ctx.currentTime;
    const duration = 1.6 + Math.random() * 1.1;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    const base = 86 + Math.random() * 44;
    osc1.frequency.setValueAtTime(base, now);
    osc1.frequency.linearRampToValueAtTime(base * 0.74, now + duration);
    osc2.frequency.setValueAtTime(base * 1.04, now);
    osc2.frequency.linearRampToValueAtTime(base * 0.77, now + duration);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(210, now + duration);
    filter.Q.value = 3.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + duration * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.bedGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  public playGunshot(): void {
    if (!this.ctx || !this.limiter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Heavy bass kick for phone speaker weight
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(195, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    subGain.gain.setValueAtTime(0.82, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(subGain);
    subGain.connect(this.limiter);
    sub.start(now);
    sub.stop(now + 0.17);

    // Sharp high-end crack + mid punch
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(2500, now);
    crackFilter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
    crackFilter.Q.value = 0.7;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.88, now);
    nGain.gain.exponentialRampToValueAtTime(0.14, now + 0.06);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    noise.connect(crackFilter);
    crackFilter.connect(nGain);
    nGain.connect(this.limiter);
    noise.start(now);
    noise.stop(now + 0.36);
  }

  public playDryFire(): void {
    if (!this.ctx || !this.limiter || this.muted) return;
    const now = this.ctx.currentTime;

    [2650, 1280].forEach((freq, idx) => {
      if (!this.ctx || !this.limiter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + idx * 0.012);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
      gain.gain.setValueAtTime(0.32, now + idx * 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.limiter);
      osc.start(now + idx * 0.012);
      osc.stop(now + 0.055);
    });
  }

  public playWetSplat(pan: number, isKill: boolean): void {
    if (!this.ctx || !this.limiter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.limiter);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isKill ? 1280 : 760, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.21);
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isKill ? 0.65 : 0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    noise.start(now);
    noise.stop(now + 0.24);

    if (isKill) {
      // Cartoon-juicy wet pop
      const pop = this.ctx.createOscillator();
      const popGain = this.ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(360, now);
      pop.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      popGain.gain.setValueAtTime(0.36, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      pop.connect(popGain);
      popGain.connect(panner);
      pop.start(now);
      pop.stop(now + 0.12);
    }
  }

  public playZombieGrowl(pan: number, type: ZombieType): void {
    if (!this.ctx || !this.limiter || this.muted) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.limiter);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const baseFreq = type === 'brute' ? 60 : type === 'crawler' ? 168 : 102;
    const dur = type === 'brute' ? 0.72 : 0.45;

    osc.frequency.setValueAtTime(baseFreq * 1.18, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.7, now + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(type === 'crawler' ? 880 : 420, now);
    filter.Q.value = 2.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(type === 'brute' ? 0.36 : 0.26, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  public playJumpScareStinger(pan: number): void {
    if (!this.ctx || !this.limiter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.limiter);

    // Sharp shriek + screech
    [740, 815].forEach((freq) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.28);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(panner);
      osc.start(now);
      osc.stop(now + 0.32);
    });
  }

  public playPlayerHit(isBrute: boolean): void {
    if (!this.ctx || !this.limiter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Brute deep bass boom
    if (isBrute) {
      const boom = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(105, now);
      boom.frequency.exponentialRampToValueAtTime(24, now + 0.42);
      bGain.gain.setValueAtTime(0.9, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      boom.connect(bGain);
      bGain.connect(this.limiter);
      boom.start(now);
      boom.stop(now + 0.48);
    }

    // Claw / crack impact
    const slash = this.ctx.createBufferSource();
    slash.buffer = this.noiseBuffer;
    const sFilter = this.ctx.createBiquadFilter();
    sFilter.type = 'highpass';
    sFilter.frequency.setValueAtTime(1100, now);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.65, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    slash.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(this.limiter);
    slash.start(now);
    slash.stop(now + 0.26);

    // Visceral scream formant
    const scream = this.ctx.createOscillator();
    scream.type = 'sawtooth';
    scream.frequency.setValueAtTime(620, now + 0.01);
    scream.frequency.exponentialRampToValueAtTime(185, now + 0.44);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1350, now + 0.01);
    formant.frequency.exponentialRampToValueAtTime(480, now + 0.44);
    formant.Q.value = 3.0;

    const vGain = this.ctx.createGain();
    vGain.gain.setValueAtTime(0.001, now);
    vGain.gain.linearRampToValueAtTime(0.45, now + 0.04);
    vGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    scream.connect(formant);
    formant.connect(vGain);
    vGain.connect(this.limiter);
    scream.start(now);
    scream.stop(now + 0.48);
  }

  public playGameOverSting(): void {
    if (!this.ctx || !this.limiter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Final scream
    const scream = this.ctx.createOscillator();
    scream.type = 'sawtooth';
    scream.frequency.setValueAtTime(760, now);
    scream.frequency.exponentialRampToValueAtTime(150, now + 0.62);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(360, now + 0.62);
    bp.Q.value = 2.6;

    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.55, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    scream.connect(bp);
    bp.connect(sGain);
    sGain.connect(this.limiter);
    scream.start(now);
    scream.stop(now + 0.68);

    // Massive low drop before silence
    const drop = this.ctx.createOscillator();
    const dGain = this.ctx.createGain();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(110, now);
    drop.frequency.exponentialRampToValueAtTime(22, now + 0.78);
    dGain.gain.setValueAtTime(0.85, now);
    dGain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
    drop.connect(dGain);
    dGain.connect(this.limiter);
    drop.start(now);
    drop.stop(now + 0.85);
  }

  public triggerWhisper(trigger: WhisperTrigger): void {
    if (this.muted || !this.started) return;
    const nowMs = performance.now();
    const cooldown = trigger === 'nearDeath' ? 4500 : 6200;
    if (nowMs - this.lastWhisperAt < cooldown) return;
    this.lastWhisperAt = nowMs;

    // Breathy eerie whisper noise burst
    if (this.ctx && this.limiter && this.noiseBuffer) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(trigger === 'nearDeath' ? 980 : 1850, now);
      bp.Q.value = trigger === 'nearDeath' ? 6.0 : 3.8;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.limiter);
      src.start(now);
      src.stop(now + 1.1);
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const lines = WHISPER_LINES[trigger];
        const phrase = lines[Math.floor(Math.random() * lines.length)];
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.volume = 0.42;
        utter.rate = trigger === 'nearDeath' ? 0.62 : 0.84;
        utter.pitch = trigger === 'nearDeath' ? 0.2 : 0.52;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore restricted speech synthesis
      }
    }
  }
}
