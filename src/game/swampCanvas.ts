import {
  AMMO_REFILL_INTERVAL_MS,
  AMMO_RELOAD_DELAY_MS,
  COMBO_LINES,
  COMBO_WINDOW_MS,
  MAX_AMMO,
  MAX_LIFE,
  ROUND_DURATION_SECONDS,
  ZOMBIE_ARCHETYPES,
  ZombieType,
} from './constants';
import { HorrorAudioEngine } from './horrorAudio';

export interface HudState {
  score: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  ammo: number;
  life: number;
  timeLeft: number;
  combo: number;
  maxCombo: number;
  isDying: boolean;
}

interface ZombieEntity {
  id: number;
  type: ZombieType;
  laneX: number; // -0.82 .. 0.82
  z: number; // 1.0 (horizon) -> 0.0 (player)
  speed: number;
  hp: number;
  maxHp: number;
  damage: number;
  phase: number;
  hitFlash: number;
  stagger: number;
  growledNear: boolean;
}

interface EdgeJumpScare {
  side: -1 | 1; // -1 left, +1 right
  yRatio: number;
  progress: number; // 0..1 slide in
  lifeRemaining: number;
  attacked: boolean;
  wobblePhase: number;
}

interface BloodSplatParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  alpha: number;
  decay: number;
  color: string;
}

interface StickerPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  age: number;
  duration: number;
  tilt: number;
}

interface ScreenCrack {
  cx: number;
  cy: number;
  alpha: number;
  rays: Array<{ angle: number; length: number; kink: number }>;
}

interface CrosshairBlip {
  x: number;
  y: number;
  age: number;
  duration: number;
  hit: boolean;
}

interface FogLayer {
  offset: number;
  speed: number;
  yRatio: number;
  heightRatio: number;
  alpha: number;
}

export interface SwampGalleryCallbacks {
  onHudChange: (hud: HudState) => void;
  onRoundComplete: (finalHud: HudState, survived: boolean) => void;
}

const BLOOD_POOL_SIZE = 160;

export class SwampGalleryEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: HorrorAudioEngine;
  private callbacks: SwampGalleryCallbacks;

  private width = 390;
  private height = 780;
  private dpr = 1;

  private backdropCanvas: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
  private vignetteCanvas: HTMLCanvasElement;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private running = false;

  private nextSpawnIn = 0.45;
  private nextZombieId = 1;
  private elapsedRoundSec = 0;
  private nextJumpScareAt = 9.0;

  private score = 0;
  private kills = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private ammo = MAX_AMMO;
  private reloadAccumulatorMs = 0;
  private reloadPauseMs = 0;
  private life = MAX_LIFE;
  private timeLeft = ROUND_DURATION_SECONDS;
  private combo = 0;
  private maxCombo = 0;
  private lastKillMs = 0;

  private isDying = false;
  private deathTimer = 0;
  private roundFinished = false;

  private zombies: ZombieEntity[] = [];
  private jumpScare: EdgeJumpScare | null = null;
  private bloodPool: BloodSplatParticle[] = [];
  private stickers: StickerPopup[] = [];
  private cracks: ScreenCrack[] = [];
  private crosshair: CrosshairBlip | null = null;
  private fogLayers: FogLayer[] = [
    { offset: 0, speed: 14, yRatio: 0.43, heightRatio: 0.14, alpha: 0.28 },
    { offset: 140, speed: -22, yRatio: 0.56, heightRatio: 0.18, alpha: 0.34 },
    { offset: 60, speed: 30, yRatio: 0.72, heightRatio: 0.2, alpha: 0.22 },
  ];

  private aimNormX = 0;
  private gunRecoil = 0;
  private muzzleFlash = 0;
  private screenShake = 0;
  private redFlash = 0;
  private clawSlashAlpha = 0;
  private hitstopMs = 0;
  private vignetteFlicker = 1;
  private lastHudEmitMs = 0;
  private lastPublishedSec = -1;

  constructor(
    canvas: HTMLCanvasElement,
    audio: HorrorAudioEngine,
    callbacks: SwampGalleryCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.audio = audio;
    this.callbacks = callbacks;

    this.backdropCanvas = document.createElement('canvas');
    this.vignetteCanvas = document.createElement('canvas');

    for (let i = 0; i < BLOOD_POOL_SIZE; i++) {
      this.bloodPool.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        age: 0,
        alpha: 0,
        decay: 1,
        color: '#6dff26',
      });
    }

    this.buildGrainPattern();
    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width || this.canvas.clientWidth || 390));
    const h = Math.max(260, Math.floor(rect.height || this.canvas.clientHeight || 720));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.renderBackdropCache();
    this.renderVignetteCache();
  }

  public startRound(): void {
    this.zombies = [];
    this.jumpScare = null;
    this.stickers = [];
    this.cracks = [];
    for (const p of this.bloodPool) {
      p.active = false;
    }
    this.crosshair = null;

    this.score = 0;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.ammo = MAX_AMMO;
    this.reloadAccumulatorMs = 0;
    this.reloadPauseMs = 0;
    this.life = MAX_LIFE;
    this.timeLeft = ROUND_DURATION_SECONDS;
    this.combo = 0;
    this.maxCombo = 0;
    this.lastKillMs = 0;

    this.elapsedRoundSec = 0;
    this.nextSpawnIn = 0.35;
    this.nextZombieId = 1;
    this.nextJumpScareAt = 8.5 + Math.random() * 2.5;

    this.isDying = false;
    this.deathTimer = 0;
    this.roundFinished = false;

    this.aimNormX = 0;
    this.gunRecoil = 0;
    this.muzzleFlash = 0;
    this.screenShake = 0;
    this.redFlash = 0;
    this.clawSlashAlpha = 0;
    this.hitstopMs = 0;
    this.lastPublishedSec = ROUND_DURATION_SECONDS;

    this.audio.resumeRoundAmbience();
    this.audio.setDangerLevel(0.15, false);
    this.emitHud(true);

    this.running = true;
    this.lastFrameMs = performance.now();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.stopLoops();
  }

  public handleTap(clientX: number, clientY: number): void {
    if (!this.running || this.isDying || this.roundFinished) return;

    const rect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(this.width, clientX - rect.left));
    const y = Math.max(0, Math.min(this.height, clientY - rect.top));

    this.aimNormX = (x / this.width) * 2 - 1;

    if (this.ammo <= 0) {
      this.audio.playDryFire();
      this.audio.triggerWhisper('empty');
      this.crosshair = { x, y, age: 0, duration: 0.35, hit: false };
      this.screenShake = Math.max(this.screenShake, 3);
      return;
    }

    this.ammo -= 1;
    this.shotsFired += 1;
    this.reloadPauseMs = AMMO_RELOAD_DELAY_MS;
    this.gunRecoil = 1.0;
    this.muzzleFlash = 1.0;
    this.screenShake = Math.max(this.screenShake, 5.5);
    this.audio.playGunshot();

    // 1. Check edge jump-scare zombie first (foreground!)
    if (this.jumpScare) {
      const jsBox = this.getJumpScareBox(this.jumpScare);
      if (
        x >= jsBox.x - 24 &&
        x <= jsBox.x + jsBox.w + 24 &&
        y >= jsBox.y - 24 &&
        y <= jsBox.y + jsBox.h + 24
      ) {
        this.shotsHit += 1;
        this.kills += 1;
        this.registerKillCombo(x, y, 2, 'Boo! Splat!');
        this.audio.playWetSplat(this.jumpScare.side, true);
        this.spawnBloodSplatter(x, y, 28);
        this.jumpScare = null;
        this.hitstopMs = 30;
        this.crosshair = { x, y, age: 0, duration: 0.55, hit: true };
        this.emitHud(true);
        return;
      }
    }

    // 2. Hit test depth-sorted zombies (closest first)
    const sorted = [...this.zombies].sort((a, b) => a.z - b.z);
    let hitZombie: ZombieEntity | null = null;

    for (const zmb of sorted) {
      const box = this.getZombieScreenBox(zmb);
      const padX = Math.max(12, box.w * 0.16);
      const padY = Math.max(12, box.h * 0.12);
      if (
        x >= box.cx - box.w * 0.5 - padX &&
        x <= box.cx + box.w * 0.5 + padX &&
        y >= box.topY - padY &&
        y <= box.footY + padY * 0.5
      ) {
        hitZombie = zmb;
        break;
      }
    }

    this.crosshair = {
      x,
      y,
      age: 0,
      duration: 0.55,
      hit: Boolean(hitZombie),
    };

    if (hitZombie) {
      this.shotsHit += 1;
      hitZombie.hp -= 1;
      hitZombie.hitFlash = 1.0;
      const killed = hitZombie.hp <= 0;

      this.audio.playWetSplat(hitZombie.laneX, killed);
      this.spawnBloodSplatter(x, y, killed ? 26 : 14);

      if (killed) {
        this.kills += 1;
        const pointsEarned = this.combo >= 3 ? 3 : this.combo >= 1 && performance.now() - this.lastKillMs <= COMBO_WINDOW_MS ? 2 : 1;
        this.registerKillCombo(x, y, pointsEarned);
        this.zombies = this.zombies.filter((z) => z.id !== hitZombie!.id);
        this.hitstopMs = hitZombie.type === 'brute' ? 45 : 22;
      } else {
        hitZombie.stagger = 0.24;
        hitZombie.z = Math.min(0.95, hitZombie.z + 0.065);
        this.hitstopMs = 28;
      }
    }

    this.emitHud(true);
  }

  private registerKillCombo(x: number, y: number, baseBonus: number, forcedLabel?: string): void {
    const nowMs = performance.now();
    if (nowMs - this.lastKillMs <= COMBO_WINDOW_MS) {
      this.combo += 1;
    } else {
      this.combo = 1;
    }
    this.lastKillMs = nowMs;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }

    const pointsEarned = Math.max(baseBonus, this.combo >= 4 ? 3 : this.combo >= 2 ? 2 : 1);
    this.score += pointsEarned;

    const line =
      forcedLabel ??
      (this.combo >= 2
        ? COMBO_LINES[(this.kills + this.combo) % COMBO_LINES.length]
        : undefined);

    this.stickers.push({
      x,
      y: y - 14,
      vy: -66,
      text: `+${pointsEarned}`,
      subtext: line,
      age: 0,
      duration: 0.85,
      tilt: (Math.random() - 0.5) * 0.24,
    });
  }

  private loop = (nowMs: number): void => {
    if (!this.running) return;
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.update(dt, nowMs);
    this.render(nowMs);

    if (this.running) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private update(dt: number, nowMs: number): void {
    this.gunRecoil = Math.max(0, this.gunRecoil - dt * 7.5);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 15);
    this.screenShake = Math.max(0, this.screenShake - dt * 28);
    this.redFlash = Math.max(0, this.redFlash - dt * 2.4);
    this.clawSlashAlpha = Math.max(0, this.clawSlashAlpha - dt * 2.1);

    // Subtle horror vignette flicker
    this.vignetteFlicker = 0.92 + Math.sin(nowMs * 0.017) * 0.04 + (Math.random() < 0.04 ? -0.09 : 0);

    for (const fog of this.fogLayers) {
      fog.offset = (fog.offset + fog.speed * dt) % (this.width + 320);
    }

    if (this.crosshair) {
      this.crosshair.age += dt;
      if (this.crosshair.age >= this.crosshair.duration) {
        this.crosshair = null;
      }
    }

    for (const p of this.bloodPool) {
      if (!p.active) continue;
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 440 * dt;
      p.alpha -= p.decay * dt;
      if (p.alpha <= 0) {
        p.active = false;
      }
    }

    for (let i = this.stickers.length - 1; i >= 0; i--) {
      const st = this.stickers[i];
      st.age += dt;
      st.y += st.vy * dt;
      st.vy *= 0.95;
      if (st.age >= st.duration) {
        this.stickers.splice(i, 1);
      }
    }

    for (let i = this.cracks.length - 1; i >= 0; i--) {
      this.cracks[i].alpha -= dt * 0.45;
      if (this.cracks[i].alpha <= 0) {
        this.cracks.splice(i, 1);
      }
    }

    if (this.isDying) {
      this.deathTimer += dt;
      if (this.deathTimer >= 0.95 && !this.roundFinished) {
        this.finishRound(false);
      }
      return;
    }

    if (this.hitstopMs > 0) {
      this.hitstopMs -= dt * 1000;
      return;
    }

    this.elapsedRoundSec += dt;
    this.timeLeft = Math.max(0, ROUND_DURATION_SECONDS - this.elapsedRoundSec);

    if (this.timeLeft <= 0 && !this.roundFinished) {
      this.audio.playGameOverSting();
      this.finishRound(true);
      return;
    }

    // Auto-refill ammo
    if (this.ammo < MAX_AMMO) {
      if (this.reloadPauseMs > 0) {
        this.reloadPauseMs -= dt * 1000;
      } else {
        this.reloadAccumulatorMs += dt * 1000;
        if (this.reloadAccumulatorMs >= AMMO_REFILL_INTERVAL_MS) {
          this.reloadAccumulatorMs -= AMMO_REFILL_INTERVAL_MS;
          this.ammo = Math.min(MAX_AMMO, this.ammo + 1);
          this.emitHud(true);
        }
      }
    } else {
      this.reloadAccumulatorMs = 0;
    }

    if (this.combo > 0 && nowMs - this.lastKillMs > COMBO_WINDOW_MS) {
      this.combo = 0;
    }

    // Escalating zombie waves
    const progress = Math.min(1, this.elapsedRoundSec / ROUND_DURATION_SECONDS);
    const speedMultiplier = 1.0 + progress * 0.78;
    const spawnInterval = 1.2 - progress * 0.78;

    this.nextSpawnIn -= dt;
    if (this.nextSpawnIn <= 0 && this.zombies.length < 13) {
      this.spawnWaveZombie(progress, speedMultiplier);
      this.nextSpawnIn = Math.max(0.32, spawnInterval + (Math.random() - 0.5) * 0.24);
    }

    // Sudden edge jump-scare zombies
    if (!this.jumpScare && this.elapsedRoundSec >= this.nextJumpScareAt && this.timeLeft > 3) {
      const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      this.jumpScare = {
        side,
        yRatio: 0.48 + Math.random() * 0.22,
        progress: 0,
        lifeRemaining: 1.45,
        attacked: false,
        wobblePhase: 0,
      };
      this.nextJumpScareAt = this.elapsedRoundSec + 9.5 + Math.random() * 4;
      this.audio.playJumpScareStinger(side);
      this.screenShake = Math.max(this.screenShake, 7);
    }

    if (this.jumpScare) {
      this.jumpScare.progress = Math.min(1, this.jumpScare.progress + dt * 6.5);
      this.jumpScare.wobblePhase += dt * 18;
      this.jumpScare.lifeRemaining -= dt;
      if (this.jumpScare.lifeRemaining <= 0) {
        this.applyDamage(12, false, this.jumpScare.side === -1 ? this.width * 0.12 : this.width * 0.88, this.height * this.jumpScare.yRatio);
        this.jumpScare = null;
      }
    }

    let closestZ = 1.0;
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zmb = this.zombies[i];
      zmb.hitFlash = Math.max(0, zmb.hitFlash - dt * 7);
      zmb.stagger = Math.max(0, zmb.stagger - dt);

      const moveFactor = zmb.stagger > 0 ? 0.15 : 1.0;
      zmb.z -= zmb.speed * moveFactor * dt;
      zmb.phase += dt * (zmb.type === 'crawler' ? 12.2 : zmb.type === 'brute' ? 4.8 : 7.0);

      if (zmb.type === 'crawler') {
        zmb.laneX = Math.max(-0.84, Math.min(0.84, zmb.laneX + Math.sin(zmb.phase * 0.65) * dt * 0.28));
      }

      if (!zmb.growledNear && zmb.z < 0.62) {
        zmb.growledNear = true;
        this.audio.playZombieGrowl(zmb.laneX, zmb.type);
      }

      if (zmb.z < closestZ) {
        closestZ = zmb.z;
      }

      if (zmb.z <= 0) {
        const box = this.getZombieScreenBox(zmb);
        this.applyDamage(zmb.damage, zmb.type === 'brute', box.cx, this.height * 0.5);
        this.zombies.splice(i, 1);
        if (this.isDying) break;
      }
    }

    const lowLifeDanger = 1 - this.life / MAX_LIFE;
    const lowTimeDanger = this.timeLeft <= 10 ? (10 - this.timeLeft) / 10 : 0;
    const nearDeath = this.life <= 32;
    this.audio.setDangerLevel(Math.max(lowLifeDanger, lowTimeDanger * 0.88), nearDeath);

    if (nearDeath) {
      this.audio.triggerWhisper('nearDeath');
    } else if (closestZ < 0.24) {
      this.audio.triggerWhisper('closer');
    } else if (this.timeLeft <= 10 && this.zombies.length >= 4) {
      this.audio.triggerWhisper('keepShooting');
    }

    const secCeil = Math.ceil(this.timeLeft);
    if (secCeil !== this.lastPublishedSec || nowMs - this.lastHudEmitMs > 120) {
      this.lastPublishedSec = secCeil;
      this.emitHud(false, nowMs);
    }
  }

  private spawnWaveZombie(progress: number, speedMultiplier: number): void {
    const roll = Math.random();
    let type: ZombieType = 'walker';

    if (progress > 0.42 && roll > 0.82) {
      type = 'brute';
    } else if (progress > 0.16 && roll > 0.56) {
      type = 'crawler';
    }

    const spec = ZOMBIE_ARCHETYPES[type];
    const laneX = (Math.random() * 2 - 1) * 0.78;
    const speedVariance = 0.92 + Math.random() * 0.22;

    const entity: ZombieEntity = {
      id: this.nextZombieId++,
      type,
      laneX,
      z: 0.96 + Math.random() * 0.04,
      speed: spec.baseSpeed * speedMultiplier * speedVariance,
      hp: spec.hp,
      maxHp: spec.hp,
      damage: spec.damage,
      phase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      stagger: 0,
      growledNear: false,
    };

    this.zombies.push(entity);
    if (Math.random() < 0.58) {
      this.audio.playZombieGrowl(laneX, type);
    }
  }

  private applyDamage(damage: number, isBrute: boolean, hitX: number, hitY: number): void {
    this.life = Math.max(0, this.life - damage);
    this.combo = 0;
    this.screenShake = isBrute ? 22 : 14;
    this.redFlash = 1.0;
    this.clawSlashAlpha = 1.0;
    this.spawnScreenCrack(hitX, hitY);

    this.audio.playPlayerHit(isBrute);

    if (this.life <= 0) {
      this.isDying = true;
      this.deathTimer = 0;
      this.audio.playGameOverSting();
      this.audio.triggerWhisper('nearDeath');
      this.emitHud(true);
      return;
    }

    if (this.life <= 32) {
      this.audio.triggerWhisper('nearDeath');
    } else {
      this.audio.triggerWhisper('bleeding');
    }
    this.emitHud(true);
  }

  private spawnScreenCrack(cx: number, cy: number): void {
    const rays: ScreenCrack['rays'] = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      rays.push({
        angle: (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.3,
        length: 75 + Math.random() * 140,
        kink: (Math.random() - 0.5) * 26,
      });
    }
    this.cracks.push({
      cx: Math.max(40, Math.min(this.width - 40, cx)),
      cy: Math.max(80, Math.min(this.height - 80, cy)),
      alpha: 0.95,
      rays,
    });
    if (this.cracks.length > 3) {
      this.cracks.shift();
    }
  }

  private finishRound(survived: boolean): void {
    this.roundFinished = true;
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.stopLoops();
    const snapshot = this.getHudSnapshot();
    this.callbacks.onHudChange(snapshot);
    this.callbacks.onRoundComplete(snapshot, survived);
  }

  private getHudSnapshot(): HudState {
    return {
      score: this.score,
      kills: this.kills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      ammo: this.ammo,
      life: this.life,
      timeLeft: Math.ceil(this.timeLeft),
      combo: this.combo,
      maxCombo: this.maxCombo,
      isDying: this.isDying,
    };
  }

  private emitHud(force: boolean, nowMs = performance.now()): void {
    if (!force && nowMs - this.lastHudEmitMs < 80) return;
    this.lastHudEmitMs = nowMs;
    this.callbacks.onHudChange(this.getHudSnapshot());
  }

  private spawnBloodSplatter(x: number, y: number, count: number): void {
    let spawned = 0;
    for (const p of this.bloodPool) {
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 250;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 14;
      p.y = y + (Math.random() - 0.5) * 14;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 95;
      p.size = 3.5 + Math.random() * 6.5;
      p.age = 0;
      p.alpha = 1;
      p.decay = 1.45 + Math.random() * 0.9;
      p.color = Math.random() < 0.4 ? '#9bff29' : '#4ce619';
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private getZombieScreenBox(zmb: ZombieEntity) {
    const spec = ZOMBIE_ARCHETYPES[zmb.type];
    const p = Math.max(0, Math.min(1, 1 - zmb.z));
    const persp = Math.pow(p, 1.5);
    const scale = 0.17 + persp * 1.18;

    const yHorizon = this.height * 0.45;
    const yGround = this.height * 0.91;
    const footY = yHorizon + 18 + persp * (yGround - yHorizon);
    const cx = this.width * (0.5 + zmb.laneX * (0.26 + persp * 0.44));

    const w = this.width * spec.widthRatio * scale;
    const h = this.height * spec.heightRatio * scale;
    const topY = footY - h;

    return { cx, footY, topY, w, h, scale, persp };
  }

  private getJumpScareBox(js: EdgeJumpScare) {
    const size = Math.min(148, this.width * 0.36);
    const ease = 1 - Math.pow(1 - js.progress, 3);
    const slideDist = size * 0.88 * ease;
    const x = js.side === -1 ? -size + slideDist : this.width - slideDist;
    const y = this.height * js.yRatio - size * 0.5 + Math.sin(js.wobblePhase) * 4;
    return { x, y, w: size, h: size };
  }

  private render(nowMs: number): void {
    const ctx = this.ctx;
    ctx.save();

    if (this.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * this.screenShake;
      const sy = (Math.random() - 0.5) * this.screenShake;
      ctx.translate(sx, sy);
    }

    // 1. Misty Grayscale Swamp World (matches screenshots)
    ctx.drawImage(this.backdropCanvas, 0, 0, this.width, this.height);

    // 2. Far fog ribbon
    this.drawFogBand(this.fogLayers[0]);

    // 3. Depth-sorted cartoon horror zombies
    const sorted = [...this.zombies].sort((a, b) => b.z - a.z);
    for (const zmb of sorted) {
      this.drawCartoonZombie(zmb);
      if (zmb.z > 0.45 && zmb.z < 0.65) {
        this.drawFogBand(this.fogLayers[1]);
      }
    }
    if (sorted.every((z) => z.z <= 0.45 || z.z >= 0.65)) {
      this.drawFogBand(this.fogLayers[1]);
    }

    // 4. Foreground ground mist
    this.drawFogBand(this.fogLayers[2]);

    // 5. Sudden Jump-Scare Zombie peeking from edge
    if (this.jumpScare) {
      this.drawJumpScareZombie(this.jumpScare);
    }

    // 6. Bouncy cartoon green blood splats
    for (const p of this.bloodPool) {
      if (!p.active) continue;
      const pop = p.age < 0.12 ? 0.5 + (p.age / 0.12) * 0.85 : 1.0;
      const radius = p.size * pop;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#122b07';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 7. Bouncing Sticker "+1" & Funny/Spooky Combo Callouts
    for (const st of this.stickers) {
      this.drawStickerPopup(st);
    }

    // 8. Target Crosshair (white rings + red dot center)
    if (this.crosshair) {
      this.drawCrosshair(this.crosshair);
    }

    // 9. First-person tan hand + dark gray pistol + orange muzzle flash
    this.drawFirstPersonPistol();

    // 10. Flickering vignette & subtle film grain
    ctx.save();
    ctx.globalAlpha = this.vignetteFlicker;
    ctx.drawImage(this.vignetteCanvas, 0, 0, this.width, this.height);
    ctx.restore();

    if (this.grainPattern) {
      ctx.save();
      ctx.globalAlpha = 0.06;
      ctx.translate((Math.random() * 64) | 0, (Math.random() * 64) | 0);
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(-64, -64, this.width + 128, this.height + 128);
      ctx.restore();
    }

    // 11. Red pulsing edges as life drops
    if (this.life < 70) {
      const severity = (70 - this.life) / 70;
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(nowMs * (0.008 + severity * 0.012)));
      const edgeAlpha = Math.min(0.65, severity * 0.58 * pulse);
      const edgeGrad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.28,
        this.width * 0.5,
        this.height * 0.5,
        this.height * 0.68
      );
      edgeGrad.addColorStop(0, 'rgba(220, 20, 20, 0)');
      edgeGrad.addColorStop(1, `rgba(220, 18, 22, ${edgeAlpha})`);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 12. Cracked-screen effect on zombie hits
    for (const crack of this.cracks) {
      this.drawScreenCrack(crack);
    }

    // 13. Claw slash & crimson impact flash
    if (this.clawSlashAlpha > 0.01) {
      this.drawClawSlash(this.clawSlashAlpha);
    }
    if (this.redFlash > 0.01) {
      ctx.fillStyle = `rgba(220, 20, 24, ${Math.min(0.55, this.redFlash * 0.48)})`;
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40);
    }

    // 14. Death fade-to-black
    if (this.isDying) {
      const redPhase = Math.min(1, this.deathTimer / 0.35);
      const blackPhase = Math.max(0, Math.min(1, (this.deathTimer - 0.25) / 0.65));
      ctx.fillStyle = `rgba(175, 10, 14, ${redPhase * 0.7})`;
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40);
      ctx.fillStyle = `rgba(4, 5, 4, ${blackPhase})`;
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40);
    }

    ctx.restore();
  }

  private drawCartoonZombie(zmb: ZombieEntity): void {
    const ctx = this.ctx;
    const box = this.getZombieScreenBox(zmb);
    const { cx, footY, w, h, persp } = box;

    const fogAlpha = Math.max(0.36, Math.min(1, 0.36 + persp * 0.78));
    const sway = Math.sin(zmb.phase) * w * (zmb.type === 'crawler' ? 0.1 : 0.075);
    const squashY = 1 + Math.sin(zmb.phase * 2) * 0.05;
    const squashX = 1 / squashY;

    ctx.save();
    ctx.globalAlpha = fogAlpha;

    // Ground ellipse shadow (exact match to screenshots)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.ellipse(cx, footY, w * 0.4, Math.max(3, h * 0.065), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, footY);
    ctx.scale(squashX, squashY);
    ctx.translate(-cx, -footY);

    const isFlash = zmb.hitFlash > 0.2;
    const skinFill = isFlash ? '#c2ffaa' : '#586058';
    const clothFill = isFlash ? '#a0e888' : zmb.type === 'brute' ? '#2c302c' : '#353935';
    const inkColor = '#0c0d0c';
    const inkW = Math.max(1.5, w * 0.04);

    if (zmb.type === 'crawler') {
      const torsoY = footY - h * 0.42;
      const headX = cx + sway * 1.3;
      const headY = footY - h * 0.65;

      // Cartoon crawling torso
      ctx.fillStyle = clothFill;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = inkW;
      ctx.beginPath();
      ctx.ellipse(cx - sway * 0.3, footY - h * 0.28, w * 0.36, h * 0.26, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Flailing arms
      const reach = Math.sin(zmb.phase * 1.5) * h * 0.22;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = Math.max(3, w * 0.13);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.24, torsoY);
      ctx.lineTo(cx - w * 0.46, footY - reach * 0.35);
      ctx.moveTo(cx + w * 0.24, torsoY);
      ctx.lineTo(cx + w * 0.46, footY + reach * 0.35);
      ctx.stroke();

      // Exaggerated cartoon head
      const headR = w * 0.24;
      ctx.fillStyle = skinFill;
      ctx.lineWidth = inkW;
      ctx.beginPath();
      ctx.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      this.drawCartoonZombieFace(headX, headY, headR, zmb.phase, false);
    } else {
      const isBrute = zmb.type === 'brute';
      const headR = w * (isBrute ? 0.24 : 0.22);
      const shoulderY = footY - h * 0.7;
      const hipY = footY - h * 0.36;
      const headX = cx + sway * 0.85;
      const headY = shoulderY - headR * 1.02;

      // Clumsy waddling legs
      const stride = Math.sin(zmb.phase) * h * 0.08;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = Math.max(4, w * (isBrute ? 0.22 : 0.16));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.14, hipY);
      ctx.lineTo(cx - w * 0.2, footY - Math.max(0, stride));
      ctx.moveTo(cx + w * 0.14, hipY);
      ctx.lineTo(cx + w * 0.2, footY - Math.max(0, -stride));
      ctx.stroke();

      // Tattered cartoon coat/torso
      ctx.fillStyle = clothFill;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = inkW;
      ctx.beginPath();
      ctx.moveTo(cx - w * (isBrute ? 0.44 : 0.3) + sway * 0.4, shoulderY);
      ctx.lineTo(cx + w * (isBrute ? 0.44 : 0.3) + sway * 0.4, shoulderY);
      ctx.lineTo(cx + w * 0.25, hipY);
      ctx.lineTo(cx + w * 0.12, hipY + h * 0.06);
      ctx.lineTo(cx, hipY);
      ctx.lineTo(cx - w * 0.14, hipY + h * 0.07);
      ctx.lineTo(cx - w * 0.25, hipY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Outstretched clumsy arms
      const armBob = Math.sin(zmb.phase + 0.9) * h * 0.08;
      ctx.strokeStyle = skinFill;
      ctx.lineWidth = Math.max(3, w * (isBrute ? 0.16 : 0.11));
      ctx.beginPath();
      ctx.moveTo(cx - w * (isBrute ? 0.4 : 0.26) + sway * 0.4, shoulderY + h * 0.05);
      ctx.lineTo(cx - w * 0.48, shoulderY + h * 0.22 + armBob);
      ctx.moveTo(cx + w * (isBrute ? 0.4 : 0.26) + sway * 0.4, shoulderY + h * 0.05);
      ctx.lineTo(cx + w * 0.48, shoulderY + h * 0.22 - armBob);
      ctx.stroke();

      // Cartoon head
      ctx.fillStyle = skinFill;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = inkW;
      ctx.beginPath();
      ctx.arc(headX, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      this.drawCartoonZombieFace(headX, headY, headR, zmb.phase, isBrute);

      // Brute damage acid-green cracks
      if (isBrute && zmb.hp < zmb.maxHp) {
        ctx.strokeStyle = '#52FF00';
        ctx.lineWidth = Math.max(2, w * 0.04);
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.16, shoulderY + h * 0.08);
        ctx.lineTo(cx + w * 0.08, shoulderY + h * 0.22);
        if (zmb.hp === 1) {
          ctx.moveTo(cx + w * 0.18, shoulderY + h * 0.1);
          ctx.lineTo(cx - w * 0.08, hipY - h * 0.05);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCartoonZombieFace(
    hx: number,
    hy: number,
    r: number,
    phase: number,
    isBrute: boolean
  ): void {
    const ctx = this.ctx;
    // Goofy mismatched cartoon eyes (creepy-cute glowing white!)
    const leftEyeR = r * 0.26;
    const rightEyeR = r * (isBrute ? 0.28 : 0.21);

    ctx.fillStyle = '#0d0e0d';
    ctx.beginPath();
    ctx.arc(hx - r * 0.34, hy - r * 0.12, leftEyeR * 1.25, 0, Math.PI * 2);
    ctx.arc(hx + r * 0.34, hy - r * 0.16, rightEyeR * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8faf8';
    ctx.beginPath();
    ctx.arc(hx - r * 0.34, hy - r * 0.12, leftEyeR * 0.72, 0, Math.PI * 2);
    ctx.arc(hx + r * 0.34, hy - r * 0.16, rightEyeR * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Jagged cartoon grin / open jaw with crooked teeth
    const jawOpen = r * (0.28 + Math.abs(Math.sin(phase * 0.8)) * 0.12);
    ctx.fillStyle = '#111211';
    ctx.beginPath();
    ctx.ellipse(hx, hy + r * 0.42, r * 0.46, jawOpen, 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e2e6e1';
    const teeth = isBrute ? 4 : 3;
    for (let t = 0; t < teeth; t++) {
      const tx = hx - r * 0.28 + (t * r * 0.56) / Math.max(1, teeth - 1);
      ctx.fillRect(tx - r * 0.06, hy + r * 0.22, r * 0.11, r * 0.16);
    }
  }

  private drawJumpScareZombie(js: EdgeJumpScare): void {
    const ctx = this.ctx;
    const box = this.getJumpScareBox(js);
    const cx = box.x + box.w * 0.5;
    const cy = box.y + box.h * 0.5;
    const r = box.w * 0.42;

    ctx.save();
    // Sudden peeking cartoon zombie face & claws
    ctx.fillStyle = '#636d62';
    ctx.strokeStyle = '#090a09';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Big staring cartoon eyes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - r * 0.35, cy - r * 0.15, r * 0.24, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.32, cy - r * 0.18, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090a09';
    ctx.beginPath();
    ctx.arc(cx - r * 0.33, cy - r * 0.14, r * 0.08, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.3, cy - r * 0.17, r * 0.07, 0, Math.PI * 2);
    ctx.fill();

    // Wide howling snaggle-tooth mouth
    ctx.fillStyle = '#140b0b';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.38, r * 0.48, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2f4f0';
    for (let t = -1; t <= 1; t++) {
      ctx.fillRect(cx + t * r * 0.22 - 4, cy + r * 0.12, 8, 12);
    }
    ctx.restore();
  }

  private drawStickerPopup(st: StickerPopup): void {
    const ctx = this.ctx;
    const p = st.age / st.duration;
    // Elastic sticker pop
    const bounce =
      p < 0.22
        ? 0.5 + (p / 0.22) * 0.85
        : p < 0.38
          ? 1.35 - ((p - 0.22) / 0.16) * 0.35
          : 1.0;
    const alpha = p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(st.x, st.y);
    ctx.rotate(st.tilt);
    ctx.scale(bounce, bounce);
    ctx.textAlign = 'center';

    ctx.font = '700 32px "Creepster", "Fredoka", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0c1c06';
    ctx.strokeText(st.text, 0, 0);
    ctx.fillStyle = '#6dff26';
    ctx.fillText(st.text, 0, 0);

    if (st.subtext) {
      ctx.font = '700 22px "Creepster", "Fredoka", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#240707';
      ctx.strokeText(st.subtext, 0, -28);
      ctx.fillStyle = '#ffeb3b';
      ctx.fillText(st.subtext, 0, -28);
    }

    ctx.restore();
  }

  private drawCrosshair(ch: CrosshairBlip): void {
    const ctx = this.ctx;
    const progress = ch.age / ch.duration;
    const alpha = 1 - progress;
    const radius = 17 + progress * 8;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;

    ctx.beginPath();
    ctx.arc(ch.x, ch.y, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ch.x, ch.y, radius * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    const tick = 7;
    ctx.beginPath();
    ctx.moveTo(ch.x - radius - tick, ch.y);
    ctx.lineTo(ch.x - radius + 5, ch.y);
    ctx.moveTo(ch.x + radius - 5, ch.y);
    ctx.lineTo(ch.x + radius + tick, ch.y);
    ctx.moveTo(ch.x, ch.y - radius - tick);
    ctx.lineTo(ch.x, ch.y - radius + 5);
    ctx.moveTo(ch.x, ch.y + radius - 5);
    ctx.lineTo(ch.x, ch.y + radius + tick);
    ctx.stroke();

    // Red center dot (matching screenshots)
    ctx.fillStyle = ch.hit ? '#52FF00' : '#ef4444';
    ctx.beginPath();
    ctx.arc(ch.x, ch.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawFirstPersonPistol(): void {
    const ctx = this.ctx;
    const cx = this.width * 0.62 + this.aimNormX * 32;
    const baseBottom = this.height + 10;
    const kickY = this.gunRecoil * 26;
    const responsiveScale = Math.min(1, Math.max(0.68, this.height / 660));
    const kickScale = (1 + this.gunRecoil * 0.06) * responsiveScale;

    ctx.save();
    ctx.translate(cx, baseBottom + kickY * 0.35);
    ctx.rotate(this.aimNormX * 0.14 - this.gunRecoil * 0.09);
    ctx.scale(kickScale, kickScale);

    const muzzleX = -6;
    const muzzleY = -132 - kickY;

    // Bright orange muzzle flash
    if (this.muzzleFlash > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.muzzleFlash);
      const grad = ctx.createRadialGradient(muzzleX, muzzleY - 12, 4, muzzleX, muzzleY - 18, 76);
      grad.addColorStop(0, '#FFF6BE');
      grad.addColorStop(0.3, '#FF8C00');
      grad.addColorStop(0.75, 'rgba(255, 85, 0, 0.35)');
      grad.addColorStop(1, 'rgba(255, 60, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(muzzleX, muzzleY - 18, 76, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      const spikes = 7;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes - Math.PI / 2;
        const r = i % 2 === 0 ? 44 : 13;
        const px = muzzleX + Math.cos(ang) * r;
        const py = muzzleY - 16 + Math.sin(ang) * r * 1.15;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Warm cartoon-shaded tan forearm & hand (matches reference screenshots)
    ctx.fillStyle = '#d49057';
    ctx.strokeStyle = '#1b120b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-28, 12);
    ctx.lineTo(-18, -56 - kickY * 0.4);
    ctx.lineTo(24, -56 - kickY * 0.4);
    ctx.lineTo(44, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Knuckles wrapping grip
    ctx.fillStyle = '#e0a26c';
    ctx.beginPath();
    ctx.roundRect(-22, -80 - kickY * 0.5, 42, 46, 10);
    ctx.fill();
    ctx.stroke();

    // Dark gray tactical pistol slide
    const slideBack = this.gunRecoil * 14;
    ctx.fillStyle = '#404449';
    ctx.strokeStyle = this.muzzleFlash > 0.15 ? '#ff9c42' : '#16181a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-18, -132 - kickY + slideBack);
    ctx.lineTo(8, -132 - kickY + slideBack);
    ctx.lineTo(14, -70 - kickY * 0.6);
    ctx.lineTo(-20, -70 - kickY * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White 3-dot iron sights
    ctx.fillStyle = '#f4f4f5';
    ctx.beginPath();
    ctx.arc(-11, -124 - kickY + slideBack, 2.2, 0, Math.PI * 2);
    ctx.arc(1, -124 - kickY + slideBack, 2.2, 0, Math.PI * 2);
    ctx.arc(-5, -131 - kickY + slideBack, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Thumb along frame
    ctx.fillStyle = '#c88249';
    ctx.strokeStyle = '#1b120b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-18, -68 - kickY * 0.5, 8, 16, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawFogBand(fog: FogLayer): void {
    const ctx = this.ctx;
    const y = this.height * fog.yRatio;
    const h = this.height * fog.heightRatio;

    ctx.save();
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(220, 224, 222, 0)');
    grad.addColorStop(0.5, `rgba(220, 224, 222, ${fog.alpha})`);
    grad.addColorStop(1, 'rgba(220, 224, 222, 0)');

    ctx.fillStyle = grad;
    for (let i = -1; i <= 2; i++) {
      const x = ((fog.offset + i * 240) % (this.width + 260)) - 130;
      ctx.beginPath();
      ctx.ellipse(x, y + h * 0.5, 165, h * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawScreenCrack(crack: ScreenCrack): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, crack.alpha);
    ctx.strokeStyle = 'rgba(240, 245, 242, 0.85)';
    ctx.lineWidth = 1.8;

    for (const ray of crack.rays) {
      const midX = crack.cx + Math.cos(ray.angle) * ray.length * 0.45 + ray.kink;
      const midY = crack.cy + Math.sin(ray.angle) * ray.length * 0.45 - ray.kink * 0.5;
      const endX = crack.cx + Math.cos(ray.angle) * ray.length;
      const endY = crack.cy + Math.sin(ray.angle) * ray.length;
      ctx.beginPath();
      ctx.moveTo(crack.cx, crack.cy);
      ctx.lineTo(midX, midY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawClawSlash(alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, alpha);
    ctx.strokeStyle = '#ff2229';
    ctx.lineCap = 'round';

    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * 34;
      ctx.lineWidth = 6.5 - i * 0.8;
      ctx.beginPath();
      ctx.moveTo(this.width * 0.16 + offset, this.height * 0.24 + offset * 0.4);
      ctx.quadraticCurveTo(
        this.width * 0.52 + offset,
        this.height * 0.48,
        this.width * 0.84 + offset * 0.5,
        this.height * 0.72 + offset * 0.3
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderBackdropCache(): void {
    this.backdropCanvas.width = Math.floor(this.width * this.dpr);
    this.backdropCanvas.height = Math.floor(this.height * this.dpr);
    const bctx = this.backdropCanvas.getContext('2d');
    if (!bctx) return;

    bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const w = this.width;
    const h = this.height;
    const horizon = h * 0.46;

    // Pale misty-gray overcast sky (matches reference screenshots!)
    const sky = bctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#dfe1e0');
    sky.addColorStop(0.65, '#d5d8d6');
    sky.addColorStop(1, '#c0c4c2');
    bctx.fillStyle = sky;
    bctx.fillRect(0, 0, w, horizon + 12);

    // Dark bush treeline silhouette
    bctx.fillStyle = '#252826';
    bctx.beginPath();
    bctx.moveTo(0, horizon + 8);
    for (let x = 0; x <= w; x += 12) {
      const bump = Math.abs(Math.sin(x * 0.09) * 20 + Math.cos(x * 0.24) * 14);
      bctx.lineTo(x, horizon - 12 - bump);
    }
    bctx.lineTo(w, horizon + 8);
    bctx.closePath();
    bctx.fill();

    // Moody charcoal swamp ground
    const ground = bctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, '#727774');
    ground.addColorStop(0.18, '#383c39');
    ground.addColorStop(0.6, '#1e211f');
    ground.addColorStop(1, '#101211');
    bctx.fillStyle = ground;
    bctx.fillRect(0, horizon, w, h - horizon);

    // Grass tufts in foreground (matching screenshots)
    bctx.strokeStyle = '#0d0f0d';
    bctx.lineWidth = 2;
    bctx.lineCap = 'round';
    for (let i = 0; i < 36; i++) {
      const gx = ((i * 67) % w) + 6;
      const gy = horizon + 45 + ((i * 93) % (h - horizon - 55));
      for (let b = -1; b <= 1; b++) {
        bctx.beginPath();
        bctx.moveTo(gx, gy);
        bctx.lineTo(gx + b * 6, gy - 11 - (i % 6));
        bctx.stroke();
      }
    }

    // Bare dead twisted trees along horizon
    this.drawDeadSwampTree(bctx, w * 0.22, horizon + 4, h * 0.16, 4, 1);
    this.drawDeadSwampTree(bctx, w * 0.78, horizon + 6, h * 0.19, 5, -1);
  }

  private drawDeadSwampTree(
    bctx: CanvasRenderingContext2D,
    baseX: number,
    baseY: number,
    height: number,
    trunkW: number,
    dir: number
  ): void {
    bctx.save();
    bctx.strokeStyle = '#1d1f1d';
    bctx.lineCap = 'round';
    bctx.lineWidth = trunkW;
    bctx.beginPath();
    bctx.moveTo(baseX, baseY);
    bctx.quadraticCurveTo(baseX + dir * 6, baseY - height * 0.5, baseX + dir * 3, baseY - height);
    bctx.stroke();

    bctx.lineWidth = Math.max(1.5, trunkW * 0.45);
    bctx.beginPath();
    bctx.moveTo(baseX + dir * 3, baseY - height * 0.55);
    bctx.lineTo(baseX + dir * 24, baseY - height * 0.85);
    bctx.moveTo(baseX + dir * 2, baseY - height * 0.72);
    bctx.lineTo(baseX - dir * 18, baseY - height * 0.96);
    bctx.stroke();
    bctx.restore();
  }

  private renderVignetteCache(): void {
    this.vignetteCanvas.width = Math.floor(this.width * this.dpr);
    this.vignetteCanvas.height = Math.floor(this.height * this.dpr);
    const vctx = this.vignetteCanvas.getContext('2d');
    if (!vctx) return;

    vctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const grad = vctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      this.width * 0.3,
      this.width * 0.5,
      this.height * 0.5,
      this.height * 0.72
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.16)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.72)');

    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, this.width, this.height);
  }

  private buildGrainPattern(): void {
    const tile = document.createElement('canvas');
    tile.width = 96;
    tile.height = 96;
    const gctx = tile.getContext('2d');
    if (!gctx) return;

    const img = gctx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gctx.putImageData(img, 0, 0);
    this.grainPattern = this.ctx.createPattern(tile, 'repeat');
  }
}
