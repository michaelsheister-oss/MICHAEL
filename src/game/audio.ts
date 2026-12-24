import { FighterId } from './types';

/**
 * ============================================================================
 * SPECIAL_VOICES — Frases sintetizadas (Web Speech API - pt-BR)
 * Edite o texto, tom (pitch) e velocidade (rate) de cada personagem abaixo!
 * ============================================================================
 */
export const SPECIAL_VOICES: Record<
  FighterId,
  { text: string; pitch: number; rate: number }
> = {
  paulo: {
    text: 'FAZ O L!',
    pitch: 1.15,
    rate: 1.2,
  },
  vinicius: {
    text: 'BORA PESCAR!',
    pitch: 0.95,
    rate: 1.18,
  },
  samuel: {
    text: 'MEGA MENTE!',
    pitch: 0.85,
    rate: 1.1,
  },
  lucas: {
    text: 'METEORO DE PETECA!',
    pitch: 0.92,
    rate: 1.2,
  },
  michael: {
    text: 'NINGUÉM ME PARA!',
    pitch: 0.8,
    rate: 1.15,
  },
  loira: {
    text: 'ONDA DE ALMAS!',
    pitch: 1.48,
    rate: 0.92,
  },
};

export type BgmTrack = 'select' | 'fight';

const BGM_NORMAL_GAIN = 0.28;
const BGM_DUCKED_GAIN = 0.055;
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.11;

// Pure Web Audio API 8-bit/16-bit Arcade Synthesizer + Lookahead BGM Sequencer + Web Speech API (zero external files)
class RetroAudioEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Sequencer state
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private nextNoteTime = 0;
  private bgmPlaying = false;
  private currentTrack: BgmTrack | null = null;
  private desiredTrack: BgmTrack | null = null;
  private highTension = false;

  // Speech state
  private speechUnlocked = false;
  private cachedPtVoice: SpeechSynthesisVoice | null = null;
  private specialVoiceLockUntil = 0;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.refreshVoices();
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          this.refreshVoices();
        });
      } catch {
        // Older mobile browsers may only support onvoiceschanged
        window.speechSynthesis.onvoiceschanged = () => this.refreshVoices();
      }
    }
  }

  private refreshVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;

    // Prefer male pt-BR voices (Daniel / Felipe / Antonio / Google / Luciana fallback)
    const ptBrVoices = voices.filter((v) => v.lang.toLowerCase() === 'pt-br');
    const ptAnyVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));
    const pool = ptBrVoices.length > 0 ? ptBrVoices : ptAnyVoices;

    this.cachedPtVoice =
      pool.find((v) => /daniel|felipe|antonio|thiago|ricardo|male|masculin/i.test(v.name)) ||
      pool.find((v) => /google/i.test(v.name)) ||
      pool.find((v) => /luciana/i.test(v.name)) ||
      pool[0] ||
      null;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx) {
      if (!this.bgmGain) {
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.setValueAtTime(BGM_NORMAL_GAIN, this.ctx.currentTime);
        this.bgmGain.connect(this.ctx.destination);
      }
      if (!this.noiseBuffer) {
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          ch[i] = i % 2 === 0 ? Math.random() * 2 - 1 : ch[i - 1] || 0;
        }
        this.noiseBuffer = buf;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    return this.ctx;
  }

  /**
   * Unlocks Web Audio API (including iOS Safari silent buffer trick), initializes
   * Web Speech API on the user's very first tap/click/key press, and starts any
   * queued BGM track immediately once unlocked.
   */
  public unlock() {
    const ctx = this.ensureContext();
    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          ctx
            .resume()
            .then(() => {
              if (!this.muted && this.desiredTrack && !this.bgmPlaying) {
                this.startBgm(this.desiredTrack);
              }
            })
            .catch(() => {});
        }
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // ignore if already running
      }

      if (!this.muted && this.desiredTrack && !this.bgmPlaying) {
        this.startBgm(this.desiredTrack);
      }
    }

    if (!this.speechUnlocked && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.speechUnlocked = true;
      this.refreshVoices();
      try {
        // Warm up mobile Chrome / Safari speech engine on user gesture
        const warm = new SpeechSynthesisUtterance('');
        warm.lang = 'pt-BR';
        warm.volume = 0;
        window.speechSynthesis.speak(warm);
      } catch {
        // ignore
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      // Keep desiredTrack so unmuting resumes the right track cleanly without overlapping
      this.stopBgm(false);
      this.stopSpeech();
    } else {
      this.unlock();
      if (this.desiredTrack) {
        this.startBgm(this.desiredTrack, true);
      }
    }
    return this.muted;
  }

  public stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Temporarily dips BGM volume during Super Flash & hero voice shouts so the voice
   * and 8-bit special sound effects cut through with full arcade impact!
   */
  public duckBgm(durationMs = 1150) {
    if (this.muted || !this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const holdSec = Math.max(0.3, durationMs / 1000);
    const gainParam = this.bgmGain.gain;
    try {
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(Math.max(0.001, gainParam.value), now);
      gainParam.linearRampToValueAtTime(BGM_DUCKED_GAIN, now + 0.03);
      gainParam.setValueAtTime(BGM_DUCKED_GAIN, now + holdSec);
      gainParam.linearRampToValueAtTime(BGM_NORMAL_GAIN, now + holdSec + 0.35);
    } catch {
      // ignore scheduling conflicts
    }
  }

  /**
   * Enables or disables "Tensão Máxima" mode (accelerates Stage 1 BGM from 145 BPM -> 170 BPM!).
   */
  public setBgmTension(urgent: boolean) {
    this.highTension = urgent;
  }

  /**
   * Speaks the fighter's pt-BR special catchphrase using Web Speech API.
   * Cancels any previous utterance so voices never overlap, and respects the mute toggle.
   */
  public speakSpecial(id: FighterId) {
    if (this.muted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const cfg = SPECIAL_VOICES[id];
    if (!cfg || !cfg.text) return;

    try {
      this.refreshVoices();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cfg.text);
      utterance.lang = 'pt-BR';
      utterance.pitch = cfg.pitch;
      utterance.rate = cfg.rate;
      utterance.volume = 1.0;
      if (this.cachedPtVoice) {
        utterance.voice = this.cachedPtVoice;
      }
      this.specialVoiceLockUntil = performance.now() + 1450;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore if speech synthesis is unavailable
    }
  }

  /**
   * Background megaphone announcement for the Carro do Ovo cruising behind Rua Lambari.
   * Speaks at lower background volume and never interrupts Special shouts!
   */
  public speakEggCar() {
    if (this.muted) return;
    // Play a quiet classic 8-bit megaphone horn melody right as the egg car rolls in!
    this.playTone(523.25, 0.08, 'triangle', 0.06, undefined, 0);
    this.playTone(659.25, 0.08, 'triangle', 0.06, undefined, 0.09);
    this.playTone(783.99, 0.14, 'triangle', 0.065, undefined, 0.18);

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (performance.now() < this.specialVoiceLockUntil) return;

    try {
      this.refreshVoices();
      const utterance = new SpeechSynthesisUtterance('Olha o carro do ovo passando na sua rua!');
      utterance.lang = 'pt-BR';
      utterance.pitch = 0.92;
      utterance.rate = 0.98;
      utterance.volume = 0.42;
      if (this.cachedPtVoice) {
        utterance.voice = this.cachedPtVoice;
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore
    }
  }

  /**
   * Narrates "[Nome 1] versus [Nome 2]!" in pt-BR for the classic arcade VS screen.
   */
  public speakVsAnnouncer(p1Name: string, p2Name: string) {
    if (this.muted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      this.refreshVoices();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(`${p1Name} versus ${p2Name}!`);
      utterance.lang = 'pt-BR';
      utterance.pitch = 0.86;
      utterance.rate = 1.12;
      utterance.volume = 1.0;
      if (this.cachedPtVoice) {
        utterance.voice = this.cachedPtVoice;
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore if speech synthesis is unavailable
    }
  }

  // ==========================================================================
  // CORE 8-BIT CHIPTUNE SYNTHESIS PRIMITIVES (SFX)
  // ==========================================================================

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.14,
    slideTo?: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(
    duration: number,
    volume = 0.16,
    filterFreq = 1200,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    filterSweepTo?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      // Stepped 8-bit crunchy NES white noise
      const val = i % 3 === 0 ? Math.random() * 2 - 1 : data[i - 1] || 0;
      data[i] = val;
    }

    const now = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), now);
    if (filterSweepTo !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterSweepTo), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.03, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  // ==========================================================================
  // EXCLUSIVE 8-BIT SPECIAL MOVE SOUND EFFECTS (1 PER FIGHTER)
  // ==========================================================================

  /**
   * Heroic 8-bit Super Combo Flash chord played at millisecond 0 alongside the voice shout!
   */
  public playHeroSuperChord() {
    // Classic sparkling super-freeze chime + heroic arcade power chord (C5-E5-G5-C6)
    this.playTone(1046.5, 0.08, 'square', 0.16, 1567.98, 0);
    this.playTone(523.25, 0.24, 'square', 0.15, undefined, 0.02);
    this.playTone(659.25, 0.24, 'square', 0.13, undefined, 0.04);
    this.playTone(783.99, 0.26, 'sawtooth', 0.12, undefined, 0.06);
    this.playTone(1046.5, 0.3, 'square', 0.14, 1080, 0.08);
    this.playTone(261.63, 0.32, 'triangle', 0.18, 130.81, 0.02);
    this.playNoise(0.22, 0.16, 2600, 0, 'bandpass', 720);
  }

  /**
   * Triggers BGM ducking + heroic Super Flash 8-bit chord + instant pt-BR voice shout,
   * followed seamlessly by the fighter's exclusive 8-bit special sound effect!
   */
  public playSpecialForFighter(id: FighterId) {
    if (this.muted) return;

    // 1. Duck background music during the Super Flash & hero shout!
    this.duckBgm(1200);

    // 2. Instant hero shout + Super Flash 8-bit chord at millisecond 0
    this.speakSpecial(id);
    this.playHeroSuperChord();

    // 3. Exclusive fighter 8-bit chiptune effect right as the freeze releases
    window.setTimeout(() => {
      if (this.muted) return;
      switch (id) {
        case 'lucas':
          this.playLucasPetecaSlap();
          break;
        case 'vinicius':
          this.playViniciusWaveSurge();
          break;
        case 'samuel':
          this.playSamuelInflate();
          break;
        case 'paulo':
          this.playPauloFanfare();
          break;
        case 'michael':
          this.playMichaelPowerUp();
          break;
        case 'loira':
          this.playSoulWaveScream();
          break;
      }
    }, 140);
  }

  /**
   * LUCAS — Serve Slap: Crisp dry palm slap launching the peteca skyward!
   */
  public playLucasPetecaSlap() {
    this.playNoise(0.065, 0.28, 2600, 0, 'bandpass', 1200);
    this.playTone(340, 0.07, 'square', 0.18, 95, 0);
    this.playTone(210, 0.08, 'triangle', 0.16, 75, 0.01);
    this.playTone(420, 0.14, 'triangle', 0.12, 1180, 0.04);
  }

  /**
   * LUCAS — Meteor Whistle: Fast descending 8-bit pitch drop as each flaming peteca streaks down!
   */
  public playLucasMeteorWhistle(pitchOffset = 0) {
    const startFreq = 1420 + pitchOffset;
    this.playTone(startFreq, 0.24, 'triangle', 0.12, 230, 0);
    this.playTone(startFreq * 0.72, 0.2, 'square', 0.06, 190, 0.02);
    this.playNoise(0.18, 0.08, 2400, 0, 'bandpass', 620);
  }

  /**
   * LUCAS — Meteor Explosion: Punchy 8-bit mini fire blast synchronized with each flaming peteca hit!
   */
  public playLucasMeteorExplosion(heavy = false) {
    this.playNoise(heavy ? 0.24 : 0.15, heavy ? 0.28 : 0.2, 720, 0, 'lowpass', 160);
    this.playTone(heavy ? 240 : 195, heavy ? 0.2 : 0.13, 'sawtooth', heavy ? 0.22 : 0.16, 38, 0);
    this.playTone(heavy ? 150 : 125, heavy ? 0.22 : 0.14, 'square', 0.14, 34, 0.02);
    this.playNoise(0.08, 0.14, 3400, 0.02, 'highpass');
  }

  /**
   * VINICIUS — Activation: Rising & falling ocean wave (white noise + lowpass sweep) + water splashes!
   */
  public playViniciusWaveSurge() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const dur = 0.72;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = i % 2 === 0 ? Math.random() * 2 - 1 : data[i - 1] || 0;
    }

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.4, now);
    filter.frequency.setValueAtTime(200, now);
    filter.frequency.exponentialRampToValueAtTime(2500, now + 0.34);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    this.playTone(280, 0.08, 'triangle', 0.12, 560, 0.08);
    this.playTone(390, 0.09, 'triangle', 0.12, 780, 0.18);
    this.playTone(520, 0.1, 'square', 0.09, 980, 0.28);
  }

  /**
   * VINICIUS — Multi-hit Fin Slap: Wet water splash + punchy bass "SLAP!"
   */
  public playViniciusFishSlap(isFinisher = false) {
    this.playNoise(isFinisher ? 0.22 : 0.13, isFinisher ? 0.24 : 0.18, 2200, 0, 'bandpass', 950);
    this.playTone(isFinisher ? 260 : 220, isFinisher ? 0.16 : 0.1, 'triangle', 0.22, 48, 0);
    this.playTone(isFinisher ? 440 : 380, 0.06, 'square', 0.16, 110, 0);
    if (isFinisher) {
      this.playTone(130, 0.22, 'sawtooth', 0.18, 36, 0.03);
    }
  }

  /**
   * SAMUEL — Activation: Fast pitch-rising inflate/swell sound!
   */
  public playSamuelInflate() {
    const steps = [150, 210, 290, 400, 540, 720, 960];
    steps.forEach((f, i) => {
      this.playTone(f, 0.055, 'square', 0.13, f * 1.24, i * 0.036);
      this.playTone(f * 0.5, 0.055, 'triangle', 0.12, f * 0.62, i * 0.036);
    });
  }

  /**
   * SAMUEL — Giant Headbutt Impact: Massive deep 8-bit gong/bell crash!
   */
  public playSamuelGongImpact() {
    this.playTone(125, 0.42, 'triangle', 0.28, 32, 0);
    this.playNoise(0.28, 0.26, 420, 0, 'lowpass', 140);
    this.playTone(185, 0.52, 'square', 0.15, 174, 0.01);
    this.playTone(277, 0.48, 'sawtooth', 0.12, 265, 0.01);
    this.playTone(466, 0.38, 'square', 0.1, 448, 0.02);
    this.playTone(698, 0.26, 'triangle', 0.09, 670, 0.02);
  }

  /**
   * PAULO — Activation: Short upbeat 8-bit arcade fanfare announcing Lula's arrival!
   */
  public playPauloFanfare() {
    const fanfare: [number, number, number][] = [
      [523.25, 0.08, 0.0],
      [659.25, 0.08, 0.08],
      [783.99, 0.08, 0.16],
      [1046.5, 0.15, 0.24],
      [783.99, 0.07, 0.4],
      [1046.5, 0.22, 0.48],
    ];
    for (const [f, d, t] of fanfare) {
      this.playTone(f, d, 'square', 0.14, undefined, t);
      this.playTone(f * 0.5, d, 'triangle', 0.12, undefined, t);
    }
    this.playNoise(0.05, 0.1, 3200, 0.24);
    this.playNoise(0.07, 0.12, 2800, 0.48);
  }

  /**
   * PAULO — Lula Flurry Punch: Rapid snappy "pow, pow, pow"!
   */
  public playPauloFlurryPunch(isFinisher = false) {
    this.playNoise(isFinisher ? 0.18 : 0.09, isFinisher ? 0.25 : 0.2, 1050);
    this.playTone(isFinisher ? 290 : 250, isFinisher ? 0.15 : 0.08, 'square', 0.19, 62);
    if (isFinisher) {
      this.playTone(140, 0.2, 'sawtooth', 0.2, 40, 0.03);
    }
  }

  /**
   * MICHAEL — Activation: Epic ascending 8-bit power-up arpeggio!
   */
  public playMichaelPowerUp() {
    const arp = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    arp.forEach((f, i) => {
      const t = i * 0.045;
      this.playTone(f, 0.11, 'square', 0.13, f * 1.04, t);
      this.playTone(f * 0.5, 0.12, 'sawtooth', 0.09, undefined, t);
    });
    this.playNoise(0.28, 0.15, 1800, 0.12, 'bandpass', 3600);
  }

  /**
   * MICHAEL — Heavy Flurry Punch with deep bass echo!
   */
  public playMichaelHeavyPunch() {
    this.playNoise(0.14, 0.24, 620, 0, 'lowpass');
    this.playTone(195, 0.14, 'sawtooth', 0.22, 44, 0);
    this.playTone(120, 0.16, 'square', 0.16, 36, 0.01);
    this.playTone(150, 0.11, 'triangle', 0.13, 42, 0.085);
    this.playNoise(0.08, 0.1, 480, 0.085, 'lowpass');
    this.playTone(120, 0.09, 'triangle', 0.07, 36, 0.165);
  }

  // ==========================================================================
  // STANDARD ARCADE SFX & VICTORY FANFARE
  // ==========================================================================

  public playMenuMove() {
    this.playTone(580, 0.06, 'square', 0.1, 740);
  }

  public playMenuConfirm() {
    this.playTone(523.25, 0.07, 'square', 0.13);
    this.playTone(659.25, 0.07, 'square', 0.13, undefined, 0.06);
    this.playTone(783.99, 0.14, 'square', 0.14, undefined, 0.12);
  }

  public playTypewriterBlip() {
    this.playTone(740, 0.028, 'square', 0.038, 660);
  }

  public playBonusDrop() {
    // Crisp retro chime announcing a bonus item dropping onto Rua Lambari
    this.playTone(659.25, 0.06, 'triangle', 0.11, 880, 0);
    this.playTone(987.77, 0.09, 'square', 0.08, 1318.5, 0.05);
  }

  public playBonusPickup(kind: 'espetinho' | 'energetico') {
    if (kind === 'espetinho') {
      // Classic 8-bit coin ding (B5 -> E6) + warm healing power-up arpeggio
      this.playTone(987.77, 0.075, 'square', 0.16, undefined, 0);
      this.playTone(1318.51, 0.18, 'square', 0.17, undefined, 0.065);
      this.playTone(659.25, 0.07, 'triangle', 0.13, undefined, 0.065);
      this.playTone(830.61, 0.07, 'triangle', 0.13, undefined, 0.12);
      this.playTone(987.77, 0.11, 'triangle', 0.14, undefined, 0.175);
      this.playTone(1318.51, 0.16, 'triangle', 0.14, undefined, 0.23);
    } else {
      // Electric 8-bit energy coin + hyper rising special-charge power-up!
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      notes.forEach((n, i) => {
        this.playTone(n, 0.07, 'square', 0.14, undefined, i * 0.042);
        this.playTone(n * 0.5, 0.07, 'triangle', 0.1, undefined, i * 0.042);
      });
    }
  }

  public playDogBark() {
    // Crisp retro 8-bit double bark ("AU! AU!")
    this.playTone(540, 0.055, 'sawtooth', 0.12, 260, 0);
    this.playNoise(0.04, 0.09, 1600, 0, 'bandpass');
    this.playTone(620, 0.06, 'sawtooth', 0.12, 290, 0.095);
    this.playNoise(0.04, 0.09, 1750, 0.095, 'bandpass');
  }

  public playTripBonk() {
    // Comic cartoon slide-whistle slip + faceplant bonk!
    this.playTone(680, 0.09, 'triangle', 0.15, 220, 0);
    this.playTone(185, 0.12, 'square', 0.17, 58, 0.08);
    this.playNoise(0.11, 0.16, 520, 0.08, 'lowpass');
  }

  public playWhoosh() {
    this.playNoise(0.08, 0.08, 1800);
    this.playTone(340, 0.07, 'triangle', 0.07, 130);
  }

  public playPunchHit() {
    this.playNoise(0.11, 0.22, 950);
    this.playTone(210, 0.09, 'square', 0.18, 65);
  }

  public playKickHit() {
    this.playNoise(0.15, 0.26, 650);
    this.playTone(170, 0.13, 'sawtooth', 0.2, 48);
  }

  public playBlock() {
    this.playTone(920, 0.06, 'square', 0.14, 480);
    this.playNoise(0.05, 0.12, 2600);
  }

  public playJump() {
    this.playTone(200, 0.14, 'square', 0.1, 560);
  }

  public playDoubleJump() {
    // Crisp higher-pitched 8-bit mid-air impulse chirp + light air-ring puff
    this.playTone(380, 0.11, 'square', 0.11, 940);
    this.playTone(540, 0.08, 'triangle', 0.08, 1180, 0.02);
    this.playNoise(0.06, 0.07, 2800, 0, 'bandpass');
  }

  public playSpecialReady() {
    // Classic 8-bit "SPECIAL MAX / READY!" alert chime when bar hits 100%
    this.playTone(880, 0.055, 'square', 0.14, undefined, 0);
    this.playTone(1108.73, 0.055, 'square', 0.14, undefined, 0.05);
    this.playTone(1318.51, 0.065, 'square', 0.15, undefined, 0.1);
    this.playTone(1760, 0.16, 'square', 0.16, undefined, 0.155);
    this.playTone(880, 0.16, 'triangle', 0.12, undefined, 0.155);
  }

  public playSpecialActivate() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.09, 'square', 0.15, undefined, i * 0.045);
    });
    this.playNoise(0.18, 0.14, 1500, 0.15);
  }

  public playSpecialImpact() {
    this.playNoise(0.24, 0.28, 520);
    this.playTone(280, 0.18, 'sawtooth', 0.22, 42);
    this.playTone(130, 0.22, 'square', 0.18, 36, 0.04);
  }

  public playFishSplash() {
    this.playNoise(0.22, 0.2, 2200, 0, 'bandpass', 780);
    this.playTone(320, 0.15, 'triangle', 0.14, 620);
  }

  public playRoundStart() {
    this.playTone(330, 0.1, 'square', 0.13);
    this.playTone(440, 0.1, 'square', 0.13, undefined, 0.12);
    this.playTone(659.25, 0.24, 'square', 0.16, undefined, 0.25);
  }

  public playKO() {
    this.playNoise(0.45, 0.3, 400);
    this.playTone(440, 0.14, 'sawtooth', 0.2, 220, 0);
    this.playTone(220, 0.2, 'sawtooth', 0.2, 90, 0.14);
    this.playTone(110, 0.35, 'square', 0.18, 45, 0.32);
  }

  /**
   * Dramatic 8-bit arcade VS thunder slam + lightning crackle + power-chord brass hit!
   */
  public playVsImpact() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // 1. Heavy sub-bass arcade slam drop
    this.playTone(175, 0.32, 'triangle', 0.28, 36, 0);
    this.playTone(110, 0.38, 'sawtooth', 0.2, 28, 0.01);

    // 2. Dramatic 8-bit minor power-chord stab (D3 + A3 + D4 + F4)
    this.playTone(146.83, 0.42, 'sawtooth', 0.15, 138, 0.02);
    this.playTone(220.0, 0.42, 'square', 0.14, undefined, 0.02);
    this.playTone(293.66, 0.46, 'square', 0.15, undefined, 0.02);
    this.playTone(349.23, 0.36, 'sawtooth', 0.1, undefined, 0.05);

    // 3. Electric lightning crackle + rolling 8-bit thunder rumble
    this.playNoise(0.11, 0.26, 3600, 0, 'highpass');
    this.playNoise(0.09, 0.22, 2200, 0.09, 'bandpass');
    this.playNoise(0.75, 0.28, 520, 0.04, 'lowpass', 110);
    this.playNoise(0.42, 0.18, 340, 0.32, 'lowpass', 90);

    // 4. Crisp high arcade glint accent
    this.playTone(880, 0.08, 'square', 0.1, 1318.5, 0.02);
  }

  /**
   * Triumphant 90s arcade victory jingle (Street Fighter II / KOF round-win brass + snare roll + crash!)
   */
  public playVictoryFanfare() {
    if (this.muted) return;
    this.stopBgm(true);

    // Snare roll pickup
    this.playNoise(0.06, 0.13, 2200, 0.0, 'bandpass');
    this.playNoise(0.06, 0.15, 2400, 0.06, 'bandpass');
    this.playNoise(0.06, 0.17, 2600, 0.12, 'bandpass');

    // Heroic arcade brass fanfare (G4 -> C5 -> E5 -> G5 -> E5 -> G5 -> C6!)
    const melody: [number, number, number][] = [
      [392.0, 0.09, 0.16],
      [523.25, 0.1, 0.26],
      [659.25, 0.1, 0.37],
      [783.99, 0.22, 0.48],
      [659.25, 0.09, 0.72],
      [783.99, 0.12, 0.83],
      [1046.5, 0.56, 0.96],
    ];
    for (const [f, d, t] of melody) {
      this.playTone(f, d, 'sawtooth', 0.12, undefined, t);
      this.playTone(f, d, 'square', 0.1, undefined, t);
      this.playTone(f * 0.5, d, 'triangle', 0.13, undefined, t);
    }

    // Triumphant final C major harmony chord + cymbal crash
    this.playTone(659.25, 0.54, 'square', 0.09, undefined, 0.96);
    this.playTone(783.99, 0.54, 'sawtooth', 0.09, undefined, 0.96);
    this.playTone(130.81, 0.56, 'triangle', 0.16, undefined, 0.96);
    this.playNoise(0.42, 0.14, 5200, 0.96, 'highpass');
  }

  /**
   * 8-bit metallic clang + sheet-metal crunch for smashing the Uno Mille!
   */
  public playCarHit(heavy = false) {
    if (this.muted) return;
    // Metallic clang resonance
    this.playTone(heavy ? 185 : 240, heavy ? 0.14 : 0.09, 'square', heavy ? 0.2 : 0.14, 72);
    this.playTone(heavy ? 640 : 790, 0.07, 'triangle', 0.12, 310);
    this.playNoise(heavy ? 0.12 : 0.07, heavy ? 0.24 : 0.16, heavy ? 1600 : 2400, 0, 'bandpass');
  }

  /**
   * 8-bit glass shatter + heavy metal tear when the Uno crosses a damage stage (75%, 50%)!
   */
  public playCarStageBreak() {
    if (this.muted) return;
    // Glass shatter sparkle burst
    this.playNoise(0.22, 0.26, 4800, 0, 'highpass');
    this.playTone(1680, 0.06, 'square', 0.12, 920, 0.0);
    this.playTone(2120, 0.06, 'square', 0.11, 1140, 0.04);
    this.playTone(1420, 0.08, 'triangle', 0.1, 680, 0.08);
    // Low fender crunch
    this.playTone(150, 0.18, 'sawtooth', 0.18, 48, 0.02);
  }

  /**
   * Big arcade car wreck explosion + triumphant Bonus Clear jingle!
   */
  public playCarExplode() {
    if (this.muted) return;
    this.playNoise(0.48, 0.34, 420, 0, 'lowpass');
    this.playNoise(0.32, 0.22, 3200, 0.04, 'highpass');
    this.playTone(170, 0.42, 'sawtooth', 0.24, 34, 0);
    this.playTone(115, 0.48, 'square', 0.2, 26, 0.04);
    // Triumphant "PERFECT!" arcade fanfare chime right after the boom
    const notes: [number, number, number][] = [
      [523.25, 0.09, 0.42],
      [659.25, 0.09, 0.52],
      [783.99, 0.09, 0.62],
      [1046.5, 0.36, 0.72],
    ];
    for (const [f, d, t] of notes) {
      this.playTone(f, d, 'square', 0.14, undefined, t);
      this.playTone(f * 0.5, d, 'triangle', 0.13, undefined, t);
    }
  }

  /**
   * Classic arcade "CONTINUE? 9.. 8.. 7.." countdown tick beep!
   */
  public playContinueTick(urgent = false) {
    if (this.muted) return;
    this.playTone(urgent ? 587.33 : 440, 0.09, 'square', 0.14, urgent ? 440 : 330);
    this.playTone(urgent ? 293.66 : 220, 0.11, 'triangle', 0.13);
  }

  /**
   * Classic arcade coin-insert / "TRY AGAIN!" confirm fanfare!
   */
  public playContinueConfirm() {
    if (this.muted) return;
    this.playTone(987.77, 0.08, 'square', 0.17, undefined, 0);
    this.playTone(1318.51, 0.24, 'square', 0.18, undefined, 0.08);
    this.playTone(659.25, 0.22, 'triangle', 0.15, undefined, 0.08);
  }

  /**
   * Classic arcade 8-bit WARNING siren ("WARNING! CHALLENGER APPROACHING!")
   */
  public playWarningSiren() {
    if (this.muted) return;
    for (let i = 0; i < 2; i++) {
      const t = i * 0.52;
      this.playTone(440, 0.24, 'sawtooth', 0.16, 980, t);
      this.playTone(330, 0.24, 'square', 0.11, 740, t);
      this.playTone(980, 0.24, 'sawtooth', 0.14, 420, t + 0.24);
      this.playTone(740, 0.24, 'square', 0.1, 310, t + 0.24);
    }
  }

  /**
   * Ghostly Web Speech API intro line for Loira do Bonfim + eerie haunted chime!
   */
  public speakLoiraIntro() {
    if (this.muted) return;
    this.playTone(659.25, 0.45, 'triangle', 0.12, 622.25, 0);
    this.playTone(932.33, 0.55, 'sine', 0.1, 880, 0.08);
    this.playNoise(0.45, 0.08, 1200, 0, 'bandpass', 480);

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      this.refreshVoices();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('Vamos dar uma voltinha no Bonfim?!');
      utterance.lang = 'pt-BR';
      utterance.pitch = 1.44;
      utterance.rate = 0.84;
      utterance.volume = 0.96;
      if (this.cachedPtVoice) utterance.voice = this.cachedPtVoice;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore
    }
  }

  /**
   * Ethereal ghost teleport vanish/reappear swoosh!
   */
  public playGhostTeleport() {
    if (this.muted) return;
    this.playNoise(0.26, 0.16, 2200, 0, 'bandpass', 600);
    this.playTone(980, 0.16, 'sine', 0.12, 340, 0);
    this.playTone(380, 0.16, 'triangle', 0.12, 1180, 0.14);
  }

  /**
   * Spectral flying skull cast SFX!
   */
  public playSpectralCast() {
    if (this.muted) return;
    this.playTone(780, 0.18, 'triangle', 0.13, 310, 0);
    this.playTone(1120, 0.12, 'sine', 0.09, 520, 0.04);
    this.playNoise(0.14, 0.12, 2600, 0, 'bandpass', 900);
  }

  /**
   * Supernatural scream + soul torrent roar for ONDA DE ALMAS!
   */
  public playSoulWaveScream() {
    if (this.muted) return;
    this.playTone(540, 0.48, 'sawtooth', 0.16, 1380, 0);
    this.playTone(1380, 0.42, 'sine', 0.14, 420, 0.34);
    this.playTone(140, 0.55, 'triangle', 0.18, 52, 0);
    this.playNoise(0.65, 0.22, 1800, 0.06, 'bandpass', 540);
  }

  /**
   * Rising sparkling cyan soul-ascension arpeggio when Loira do Bonfim is defeated!
   */
  public playBossDissolve() {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093.0];
    notes.forEach((f, i) => {
      this.playTone(f, 0.22, 'triangle', 0.12, f * 1.06, i * 0.07);
      this.playTone(f * 0.5, 0.22, 'sine', 0.08, undefined, i * 0.07);
    });
    this.playNoise(0.55, 0.14, 3400, 0, 'highpass');
  }

  // ==========================================================================
  // COMPANION MASCOT 8-BIT SOUND EFFECTS (5 EXCLUSIVE MASCOTS)
  // ==========================================================================

  /** LUCAS — Galo de um Olho Só: snappy 8-bit rooster crow ("cocoricó!") + sharp beak peck! */
  public playMascotRoosterCrow() {
    if (this.muted) return;
    this.playTone(720, 0.06, 'square', 0.11, 1080, 0);
    this.playTone(920, 0.06, 'square', 0.11, 1340, 0.065);
    this.playTone(1380, 0.13, 'sawtooth', 0.1, 860, 0.13);
  }

  public playMascotRoosterPeck() {
    if (this.muted) return;
    this.playTone(980, 0.055, 'square', 0.17, 260, 0);
    this.playNoise(0.08, 0.2, 2400, 0, 'bandpass', 900);
  }

  /** PAULINHO — Mini Policial Civil: sharp 8-bit pistol "BANG!" shot! */
  public playMascotPoliceShot() {
    if (this.muted) return;
    this.playNoise(0.09, 0.26, 3600, 0, 'highpass');
    this.playNoise(0.11, 0.2, 1100, 0.01, 'bandpass', 320);
    this.playTone(620, 0.075, 'square', 0.18, 95, 0);
  }

  /** VINÍCIUS — Pinguim: light snowball throw + frosty ice-shatter chime on impact! */
  public playMascotSnowballThrow() {
    if (this.muted) return;
    this.playNoise(0.09, 0.11, 2600, 0, 'bandpass', 1400);
    this.playTone(460, 0.09, 'triangle', 0.11, 780, 0);
  }

  public playMascotIceShatter() {
    if (this.muted) return;
    this.playNoise(0.14, 0.2, 4600, 0, 'highpass');
    this.playTone(1567.98, 0.06, 'square', 0.12, 1046.5, 0);
    this.playTone(2093.0, 0.07, 'triangle', 0.11, 1318.5, 0.035);
    this.playTone(1318.5, 0.09, 'square', 0.1, 783.99, 0.07);
  }

  /** SAMUEL — Mini Cristiano Ronaldo: punchy soccer ball kick + quick "SIUUU!" celebration chime! */
  public playMascotSoccerKick() {
    if (this.muted) return;
    this.playTone(185, 0.11, 'triangle', 0.24, 52, 0);
    this.playNoise(0.07, 0.18, 920, 0, 'lowpass', 260);
    this.playTone(340, 0.06, 'square', 0.13, 140, 0.01);
  }

  public playMascotSiuuu() {
    if (this.muted) return;
    this.playTone(587.33, 0.06, 'square', 0.1, 783.99, 0);
    this.playTone(880.0, 0.14, 'square', 0.12, 1174.66, 0.06);
  }

  /** MICHAEL — Halter Vivo: spinning boomerang whoosh + heavy iron barbell metallic CLANG! */
  public playMascotDumbbellSpin() {
    if (this.muted) return;
    this.playTone(240, 0.11, 'triangle', 0.12, 480, 0);
    this.playTone(480, 0.11, 'triangle', 0.12, 240, 0.11);
    this.playNoise(0.18, 0.1, 1600, 0, 'bandpass', 720);
  }

  public playMascotMetalClang() {
    if (this.muted) return;
    this.playTone(860, 0.18, 'square', 0.16, 790, 0);
    this.playTone(1290, 0.16, 'triangle', 0.14, 1180, 0);
    this.playTone(220, 0.15, 'sawtooth', 0.18, 68, 0);
    this.playNoise(0.11, 0.22, 2800, 0, 'highpass');
  }

  // ==========================================================================
  // 90s ARCADE LOOKAHEAD SEQUENCER (STAGE 1: RUA LAMBARI + SELECT SCREEN)
  // ==========================================================================

  private getCurrentBpm(): number {
    if (this.currentTrack === 'select') return 130;
    return this.highTension ? 170 : 145;
  }

  /**
   * 16-bit CPS-1 / NeoGeo style biting lead synth (layered sawtooth + detuned square through lowpass)
   */
  private scheduleLead(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol = 0.24,
    bright = true
  ) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time); // slight arcade chorus detune

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.6, time);
    filter.frequency.setValueAtTime(bright ? 3800 : 2400, time);
    filter.frequency.exponentialRampToValueAtTime(bright ? 1900 : 1200, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  /**
   * Driving 90s arcade rock bassline (deep triangle sub + filtered sawtooth grit)
   */
  private scheduleBass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol = 0.34
  ) {
    const sub = ctx.createOscillator();
    const grit = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    sub.type = 'triangle';
    grit.type = 'sawtooth';
    sub.frequency.setValueAtTime(freq, time);
    grit.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(720, time);
    filter.frequency.exponentialRampToValueAtTime(240, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(0.45, time);

    sub.connect(gain);
    grit.connect(filter);
    filter.connect(gritGain);
    gritGain.connect(gain);
    gain.connect(dest);

    sub.start(time);
    grit.start(time);
    sub.stop(time + dur + 0.02);
    grit.stop(time + dur + 0.02);
  }

  /**
   * 90s arcade synth-brass power chord stab (root + fifth)
   */
  private scheduleChordStab(
    ctx: AudioContext,
    dest: AudioNode,
    rootFreq: number,
    time: number,
    dur: number,
    vol = 0.13
  ) {
    const freqs = [rootFreq, rootFreq * 1.498]; // power fifth
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(gain);
    gain.connect(dest);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  /**
   * Punchy arcade Kick drum (fast sine pitch drop 160Hz -> 42Hz)
   */
  private scheduleKick(ctx: AudioContext, dest: AudioNode, time: number, vol = 0.46) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.1);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  /**
   * Crisp dry 90s arcade Snare drum (filtered white noise + short triangle body snap)
   */
  private scheduleSnare(ctx: AudioContext, dest: AudioNode, time: number, vol = 0.3) {
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1250, time);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

      src.connect(hp);
      hp.connect(ng);
      ng.connect(dest);
      src.start(time);
      src.stop(time + 0.14);
    }

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.065);
    bg.gain.setValueAtTime(vol * 0.65, time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

    body.connect(bg);
    bg.connect(dest);
    body.start(time);
    body.stop(time + 0.09);
  }

  /**
   * Fast arcade Hi-Hat (closed or open highpass white noise)
   */
  private scheduleHiHat(ctx: AudioContext, dest: AudioNode, time: number, open = false, vol = 0.14) {
    if (!this.noiseBuffer) return;
    const dur = open ? 0.12 : 0.036;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6200 : 7800, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  /**
   * Arcade Tom fill hit (sine/triangle pitch drop)
   */
  private scheduleTom(ctx: AudioContext, dest: AudioNode, time: number, startFreq: number, vol = 0.28) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.48, time + 0.11);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  private scheduleFightStep(ctx: AudioContext, dest: AudioNode, step: number, time: number, stepDur: number) {
    const s = step % 64;
    const barStep = s % 16;

    // 64-step Heroic 90s Arcade Rock Lead in E minor (Street Fighter II / KOF vibe)
    // Tuple: [freq, lengthInSteps] or 0 for rest/hold
    const leadPattern: Record<number, [number, number]> = {
      // Bar 1 (Em): Fierce heroic opening hook
      0: [659.25, 2], // E5
      3: [493.88, 1], // B4
      4: [587.33, 1], // D5
      5: [659.25, 2], // E5
      7: [783.99, 2], // G5
      9: [739.99, 1], // F#5
      10: [659.25, 1], // E5
      11: [587.33, 1], // D5
      12: [493.88, 1], // B4
      13: [659.25, 3], // E5!
      // Bar 2 (C -> D): Driving upward climb
      16: [523.25, 2], // C5
      19: [392.0, 1], // G4
      20: [493.88, 1], // B4
      21: [523.25, 2], // C5
      23: [659.25, 1], // E5
      24: [587.33, 2], // D5
      27: [440.0, 1], // A4
      28: [523.25, 1], // C5
      29: [587.33, 1], // D5
      30: [739.99, 2], // F#5!
      // Bar 3 (Em -> G -> Am): High-flying arcade chorus climax
      32: [783.99, 2], // G5
      35: [739.99, 1], // F#5
      36: [659.25, 1], // E5
      37: [783.99, 2], // G5
      39: [987.77, 2], // B5!
      41: [880.0, 1], // A5
      42: [783.99, 1], // G5
      43: [739.99, 1], // F#5
      44: [659.25, 2], // E5
      46: [587.33, 2], // D5
      // Bar 4 (C -> B7): Aggressive KOF harmonic-minor turnaround!
      48: [659.25, 1], // E5
      49: [587.33, 1], // D5
      50: [523.25, 1], // C5
      51: [493.88, 1], // B4
      52: [523.25, 2], // C5
      54: [440.0, 2], // A4
      56: [493.88, 2], // B4
      58: [622.25, 1], // D#5 (tension!)
      59: [739.99, 1], // F#5
      60: [987.77, 2], // B5!
      62: [739.99, 1], // F#5
      63: [622.25, 1], // D#5 -> resolves to E5!
    };

    const leadNote = leadPattern[s];
    if (leadNote) {
      const [freq, len] = leadNote;
      this.scheduleLead(ctx, dest, freq, time, stepDur * len * 0.94, 0.25, true);
    }

    // Power-chord brass stabs on dramatic accents
    const chordStabs: Record<number, number> = {
      0: 164.81, // E3
      6: 164.81,
      16: 130.81, // C3
      24: 146.83, // D3
      32: 164.81, // E3
      38: 196.0, // G3
      42: 220.0, // A3
      48: 130.81, // C3
      56: 123.47, // B2
      60: 123.47,
    };
    if (chordStabs[s]) {
      this.scheduleChordStab(ctx, dest, chordStabs[s], time, stepDur * 2.2, 0.13);
    }

    // Relentless octave-pumping 16th-note arcade rock bassline (64 steps)
    const bassLine = [
      // Bar 1 (Em)
      82.41, 82.41, 164.81, 82.41, 82.41, 164.81, 98.0, 82.41,
      82.41, 164.81, 82.41, 82.41, 146.83, 123.47, 98.0, 123.47,
      // Bar 2 (C -> D)
      65.41, 65.41, 130.81, 65.41, 65.41, 130.81, 98.0, 65.41,
      73.42, 73.42, 146.83, 73.42, 73.42, 146.83, 110.0, 146.83,
      // Bar 3 (Em -> G -> Am -> G)
      82.41, 82.41, 164.81, 82.41, 98.0, 98.0, 196.0, 98.0,
      110.0, 110.0, 220.0, 110.0, 98.0, 98.0, 92.5, 98.0,
      // Bar 4 (C -> Am -> B7)
      65.41, 65.41, 130.81, 65.41, 110.0, 110.0, 130.81, 110.0,
      61.74, 61.74, 123.47, 61.74, 61.74, 77.78, 92.5, 123.47,
    ];
    const bassFreq = bassLine[s];
    if (bassFreq > 0) {
      this.scheduleBass(ctx, dest, bassFreq, time, stepDur * 0.88, 0.34);
    }

    // 90s Arcade Drum Kit
    // Bar 4 dramatic tom + snare turnaround fill on steps 60..63
    if (s >= 60) {
      if (s === 60) this.scheduleSnare(ctx, dest, time, 0.32);
      if (s === 61) this.scheduleTom(ctx, dest, time, 250, 0.3);
      if (s === 62) this.scheduleTom(ctx, dest, time, 185, 0.3);
      if (s === 63) {
        this.scheduleTom(ctx, dest, time, 135, 0.32);
        this.scheduleKick(ctx, dest, time, 0.42);
      }
      return;
    }

    // Kick: driving double-kick rock groove
    if (barStep === 0 || barStep === 3 || barStep === 6 || barStep === 8 || barStep === 10 || barStep === 14) {
      this.scheduleKick(ctx, dest, time, barStep === 0 || barStep === 8 ? 0.48 : 0.38);
    }
    // Snare: hard punch on beats 2 & 4 (+ ghost fill on bar 2 end)
    if (barStep === 4 || barStep === 12 || (s === 31)) {
      this.scheduleSnare(ctx, dest, time, barStep === 4 || barStep === 12 ? 0.32 : 0.22);
    }
    // Hi-Hat: rapid 16th-note adrenaline pulse
    if (barStep === 14) {
      this.scheduleHiHat(ctx, dest, time, true, 0.16);
    } else if (barStep % 2 === 0 || this.highTension) {
      this.scheduleHiHat(ctx, dest, time, false, barStep % 4 === 2 ? 0.16 : 0.1);
    }
  }

  private scheduleSelectStep(ctx: AudioContext, dest: AudioNode, step: number, time: number, stepDur: number) {
    const s = step % 32;
    const barStep = s % 16;

    // 32-step exciting arcade "SELECT YOUR FIGHTER" groove in A minor (130 BPM)
    const leadPattern: Record<number, [number, number]> = {
      0: [440.0, 2], // A4
      2: [523.25, 1], // C5
      3: [659.25, 2], // E5
      6: [880.0, 2], // A5
      8: [783.99, 2], // G5
      10: [659.25, 1], // E5
      11: [587.33, 2], // D5
      14: [523.25, 2], // C5
      16: [349.23, 2], // F4
      18: [440.0, 1], // A4
      19: [523.25, 2], // C5
      22: [659.25, 2], // E5
      24: [587.33, 2], // D5
      26: [493.88, 1], // B4
      27: [415.3, 2], // G#4
      30: [659.25, 2], // E5 -> back to A4!
    };
    const leadNote = leadPattern[s];
    if (leadNote) {
      const [freq, len] = leadNote;
      this.scheduleLead(ctx, dest, freq, time, stepDur * len * 0.86, 0.2, false);
    }

    const chordStabs: Record<number, number> = {
      0: 220.0, // A3
      16: 174.61, // F3
      24: 196.0, // G3
      28: 164.81, // E3
    };
    if (chordStabs[s]) {
      this.scheduleChordStab(ctx, dest, chordStabs[s], time, stepDur * 2.0, 0.1);
    }

    // Bouncy 16th-note arcade funk-rock bassline (32 steps)
    const bassLine = [
      110.0, 0, 110.0, 82.41, 110.0, 0, 130.81, 98.0,
      110.0, 0, 110.0, 130.81, 146.83, 0, 130.81, 98.0,
      87.31, 0, 87.31, 65.41, 87.31, 0, 110.0, 87.31,
      98.0, 0, 98.0, 110.0, 82.41, 0, 103.83, 123.47,
    ];
    const bassFreq = bassLine[s];
    if (bassFreq > 0) {
      this.scheduleBass(ctx, dest, bassFreq, time, stepDur * 0.9, 0.3);
    }

    // Tight arcade character-select beat
    if (barStep === 0 || barStep === 6 || barStep === 8 || barStep === 14) {
      this.scheduleKick(ctx, dest, time, 0.42);
    }
    if (barStep === 4 || barStep === 12) {
      this.scheduleSnare(ctx, dest, time, 0.26);
    }
    if (barStep === 14) {
      this.scheduleHiHat(ctx, dest, time, true, 0.13);
    } else if (barStep % 2 === 0) {
      this.scheduleHiHat(ctx, dest, time, false, 0.1);
    }
  }

  private schedulerTick() {
    if (!this.bgmPlaying || this.muted || !this.ctx || !this.bgmGain) return;
    if (this.ctx.state !== 'running') return;

    // Prevent catch-up burst if tab was backgrounded
    if (this.nextNoteTime < this.ctx.currentTime - 0.2) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const bpm = this.getCurrentBpm();
      const stepDur = 60 / bpm / 4; // 16th-note duration

      if (this.currentTrack === 'select') {
        this.scheduleSelectStep(this.ctx, this.bgmGain, this.bgmStep, this.nextNoteTime, stepDur);
      } else {
        this.scheduleFightStep(this.ctx, this.bgmGain, this.bgmStep, this.nextNoteTime, stepDur);
      }

      this.nextNoteTime += stepDur;
      this.bgmStep++;
    }
  }

  /**
   * Starts a 90s arcade BGM track ('select' @ 130 BPM or 'fight' @ 145/170 BPM).
   * Guarantees zero overlapping loops and respects mute & mobile AudioContext unlock.
   */
  public startBgm(track: BgmTrack = 'fight', restart = false) {
    this.desiredTrack = track;
    if (this.muted) return;

    if (this.bgmPlaying && this.currentTrack === track && !restart) {
      this.ensureContext();
      return;
    }

    // Cleanly stop any previous loop before starting the new track
    this.stopBgm(false);

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) return;

    if (track === 'select') {
      this.highTension = false;
    }

    this.currentTrack = track;
    this.bgmPlaying = true;
    this.bgmStep = 0;

    // Restore normal BGM mix volume (28%)
    const now = ctx.currentTime;
    try {
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(BGM_NORMAL_GAIN, now);
    } catch {
      // ignore
    }

    this.nextNoteTime = now + 0.04;
    this.schedulerTick();
    this.bgmTimer = window.setInterval(() => this.schedulerTick(), LOOKAHEAD_MS);
  }

  public stopBgm(clearDesired = true) {
    this.bgmPlaying = false;
    this.currentTrack = null;
    if (clearDesired) {
      this.desiredTrack = null;
    }
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      try {
        this.bgmGain.gain.cancelScheduledValues(now);
        this.bgmGain.gain.setValueAtTime(0.0001, now);
      } catch {
        // ignore
      }
    }
  }
}

export const retroAudio = new RetroAudioEngine();
