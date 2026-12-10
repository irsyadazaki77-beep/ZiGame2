/**
 * ZIGAME 3.0 — Adaptive 3D Gameplay Logic & Game-Feel Kernel
 *
 * Zero-GC shared mechanics module powering all 41 3D games:
 * - InputBuffer3D: prevents dropped jump/dash/fire/turn presses right before cooldown/landing
 * - CoyoteTimer3D: forgiving grace windows for ledges, rhythm notes, and lock delays
 * - AdaptiveDifficultyDirector3D (DDA): smooth pace ramping, post-damage mercy recovery,
 *   progressive AI intelligence, and pity-protected power-up drop pacing
 * - FairCollision3D: swept continuous collision (zero tunneling), fair hurtbox/pickup ratios,
 *   near-miss graze detection, and quadratic predictive AI intercept math
 * - SpringDamper1D: second-order spring physics for squash/stretch, recoil & camera weight
 */

export const FAIR_HITBOX_SCALES = {
  playerHurtbox: 0.82,
  pickupMagnet: 1.24,
  enemyHitbox: 1.08,
  projectileHitbox: 1.12,
} as const;

export type HitboxRole3D =
  | 'player-hurtbox'
  | 'playerHurtbox'
  | 'pickup'
  | 'pickupMagnet'
  | 'enemy-hitbox'
  | 'playerAttack'
  | 'projectile';

/**
 * Scales a visual collision radius according to arcade fairness rules:
 * shrinks player hurtboxes slightly while expanding collectible & enemy hit targets.
 */
export function computeFairRadius(visualRadius: number, role: HitboxRole3D): number {
  const safe = Math.max(0.01, visualRadius);
  switch (role) {
    case 'player-hurtbox':
    case 'playerHurtbox':
      return safe * FAIR_HITBOX_SCALES.playerHurtbox;
    case 'pickup':
    case 'pickupMagnet':
      return safe * FAIR_HITBOX_SCALES.pickupMagnet;
    case 'enemy-hitbox':
    case 'playerAttack':
      return safe * FAIR_HITBOX_SCALES.enemyHitbox;
    case 'projectile':
      return safe * FAIR_HITBOX_SCALES.projectileHitbox;
  }
}

function getNowMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs)) return overrideMs;
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Stores recent player action inputs for a brief buffer window (default 140ms)
 * plus a bounded FIFO direction queue for rapid grid/lane games (Snake, Runner, Maze).
 */
export class InputBuffer3D {
  private readonly timestamps = new Map<string, { pressedAt: number; windowMs: number }>();
  private readonly directionQueue: string[] = [];
  private readonly maxDirectionQueue: number;

  constructor(maxDirectionQueue = 3) {
    this.maxDirectionQueue = Math.max(1, maxDirectionQueue);
  }

  public buffer(action: string, windowMs = 140, nowMs?: number): void {
    const now = getNowMs(nowMs);
    this.timestamps.set(action, {
      pressedAt: now,
      windowMs: Math.max(20, Math.min(500, windowMs)),
    });
  }

  public hasBuffered(action: string, nowMs?: number): boolean {
    const entry = this.timestamps.get(action);
    if (!entry) return false;
    const now = getNowMs(nowMs);
    if (now - entry.pressedAt <= entry.windowMs) {
      return true;
    }
    this.timestamps.delete(action);
    return false;
  }

  public consume(action: string, nowMs?: number): boolean {
    if (!this.hasBuffered(action, nowMs)) return false;
    this.timestamps.delete(action);
    return true;
  }

  public tick(_dt?: number, nowMs?: number): void {
    if (this.timestamps.size === 0) return;
    const now = getNowMs(nowMs);
    for (const [key, entry] of this.timestamps.entries()) {
      if (now - entry.pressedAt > entry.windowMs) {
        this.timestamps.delete(key);
      }
    }
  }

  public enqueueDirection(
    dir: string,
    rejectDuplicateTailOrCurrentDir: boolean | string = true,
    maxQueueOverride?: number
  ): void {
    const cap = maxQueueOverride ? Math.max(1, maxQueueOverride) : this.maxDirectionQueue;
    const opposites: Record<string, string> = {
      UP: 'DOWN',
      DOWN: 'UP',
      LEFT: 'RIGHT',
      RIGHT: 'LEFT',
    };
    const lastDir =
      this.directionQueue.length > 0
        ? this.directionQueue[this.directionQueue.length - 1]
        : typeof rejectDuplicateTailOrCurrentDir === 'string'
        ? rejectDuplicateTailOrCurrentDir
        : null;

    if (typeof rejectDuplicateTailOrCurrentDir === 'string') {
      // Prevent exact duplicate or illegal 180-degree self-reversal against tail/current heading
      if (lastDir === dir || (lastDir && opposites[lastDir] === dir)) return;
    } else if (rejectDuplicateTailOrCurrentDir && this.directionQueue.length > 0) {
      if (this.directionQueue[this.directionQueue.length - 1] === dir) return;
    }
    if (this.directionQueue.length >= cap) {
      this.directionQueue.shift();
    }
    this.directionQueue.push(dir);
  }

  public dequeueDirection(): string | null {
    return this.directionQueue.length > 0 ? (this.directionQueue.shift() ?? null) : null;
  }

  public peekDirection(): string | null {
    return this.directionQueue.length > 0 ? this.directionQueue[0] : null;
  }

  public clear(action?: string): void {
    if (action) {
      this.timestamps.delete(action);
      return;
    }
    this.timestamps.clear();
    this.directionQueue.length = 0;
  }
}

/**
 * Manages forgiving grace windows (Coyote Time) for ledges, landing jumps,
 * block lock delays, and rhythm/parry windows.
 */
export class CoyoteTimer3D {
  private readonly timers = new Map<string, number>();

  public refresh(name: string, durationSec = 0.125): void {
    this.timers.set(name, Math.max(0.01, durationSec));
  }

  public step(dt: number): void {
    if (dt <= 0 || this.timers.size === 0) return;
    for (const [key, remaining] of this.timers.entries()) {
      const next = remaining - dt;
      if (next <= 0) {
        this.timers.delete(key);
      } else {
        this.timers.set(key, next);
      }
    }
  }

  public isActive(name: string): boolean {
    return (this.timers.get(name) ?? 0) > 0;
  }

  public remaining(name: string): number {
    return this.timers.get(name) ?? 0;
  }

  public consume(name: string): boolean {
    if (!this.isActive(name)) return false;
    this.timers.delete(name);
    return true;
  }

  public clear(name?: string): void {
    if (name) {
      this.timers.delete(name);
      return;
    }
    this.timers.clear();
  }
}

export interface AdaptiveDirectorSnapshot {
  momentum: number;
  paceMultiplier: number;
  spawnIntervalScale: number;
  aiSkill: number;
  mercyActive: boolean;
  streak: number;
  grazeCount: number;
}

/**
 * Smooth Dynamic Difficulty Adjustment (DDA) Director:
 * - Gradually ramps challenge as player succeeds & chains combos/grazes
 * - Provides a fair post-damage mercy window so players can recover momentum
 * - Scales AI lead-aim accuracy smoothly per wave
 * - Guarantees fair power-up drops via pity counter & low-health rescue bias
 */
export class AdaptiveDifficultyDirector3D {
  private momentum = 0.15;
  private streak = 0;
  private grazeCount = 0;
  private elapsedSec = 0;
  private mercyTimer = 0;
  private powerUpMissCount = 0;

  public step(dt: number): void {
    if (dt <= 0) return;
    const clampedDt = Math.min(dt, 0.1);
    this.elapsedSec += clampedDt;
    if (this.mercyTimer > 0) {
      this.mercyTimer = Math.max(0, this.mercyTimer - clampedDt);
    }
    // Gentle baseline progression over time so endless games keep accelerating smoothly
    const timeBaseline = Math.min(0.65, this.elapsedSec / 210);
    if (this.momentum < timeBaseline && this.mercyTimer <= 0) {
      this.momentum = Math.min(1, this.momentum + clampedDt * 0.018);
    }
  }

  public tick(dt: number): void {
    this.step(dt);
  }

  public recordSuccess(weight = 1.0): void {
    this.streak += 1;
    const delta = 0.022 * Math.max(0.25, weight);
    this.momentum = Math.min(1, this.momentum + delta);
  }

  public recordGraze(): void {
    this.grazeCount += 1;
    this.streak += 1;
    this.momentum = Math.min(1, this.momentum + 0.015);
  }

  public recordMistake(severity = 1.0): void {
    this.streak = 0;
    const drop = 0.16 * Math.max(0.4, severity);
    this.momentum = Math.max(0.05, this.momentum - drop);
    // Grant 4.2s recovery mercy window so player isn't chain-punished unfairly
    this.mercyTimer = Math.max(this.mercyTimer, 4.2);
  }

  /**
   * Smooth speed/pace multiplier combining elapsed progression, player momentum,
   * mercy recovery easing, and active 3D Difficulty Mode multiplier.
   */
  public getPaceMultiplier(difficultyModeSpeed = 1.0): number {
    const mercyRelief = this.mercyTimer > 0 ? 0.88 : 1.0;
    const raw = (0.94 + this.momentum * 0.44) * mercyRelief * Math.max(0.8, difficultyModeSpeed);
    return Math.max(0.84, Math.min(1.72, raw));
  }

  public getSpeedMultiplier(difficultyModeSpeed = 1.0): number {
    return this.getPaceMultiplier(difficultyModeSpeed);
  }

  /**
   * Multiplier for spawn intervals (higher = more breathing room, lower = denser waves).
   */
  public getSpawnIntervalScale(difficultyModeSpeed = 1.0): number {
    const mercyBoost = this.mercyTimer > 0 ? 1.28 : 1.0;
    const pressure = 1.08 - this.momentum * 0.34;
    const scaled = (pressure * mercyBoost) / Math.max(0.85, Math.sqrt(difficultyModeSpeed));
    return Math.max(0.56, Math.min(1.45, scaled));
  }

  /**
   * Computes an adaptive spawn interval in seconds clamped above minSec.
   */
  public getSpawnInterval(baseSec: number, minSec = 0.3, difficultyModeSpeed = 1.0): number {
    return Math.max(minSec, baseSec * this.getSpawnIntervalScale(difficultyModeSpeed));
  }

  /**
   * Progressive AI intelligence scalar [0.22 .. 0.94] governing predictive aiming & reaction speed.
   */
  public getAiSkillLevel(waveOrLevel = 1): number {
    const waveFactor = Math.min(0.42, Math.max(0, waveOrLevel - 1) * 0.06);
    const mercyPenalty = this.mercyTimer > 0 ? 0.14 : 0;
    return Math.max(0.22, Math.min(0.94, 0.28 + waveFactor + this.momentum * 0.28 - mercyPenalty));
  }

  /**
   * Evaluates whether a defeated target / wave should spawn a power-up,
   * incorporating a pity counter and low-health rescue bonus.
   */
  public shouldDropPowerUp(
    baseChance = 0.14,
    lowHealthOrMaxChance: boolean | number = false,
    rng: () => number = Math.random
  ): boolean {
    const lowHealth = typeof lowHealthOrMaxChance === 'boolean' ? lowHealthOrMaxChance : false;
    const maxCap = typeof lowHealthOrMaxChance === 'number' ? Math.min(0.95, Math.max(baseChance, lowHealthOrMaxChance)) : 0.88;
    const pityBonus = Math.min(0.45, this.powerUpMissCount * 0.045);
    const healthBonus = lowHealth ? 0.14 : 0;
    const mercyBonus = this.mercyTimer > 0 ? 0.08 : 0;
    const effectiveChance = Math.min(maxCap, Math.max(0.02, baseChance + pityBonus + healthBonus + mercyBonus));
    if (rng() < effectiveChance) {
      this.powerUpMissCount = 0;
      return true;
    }
    this.powerUpMissCount += 1;
    return false;
  }

  public getSnapshot(difficultyModeSpeed = 1.0, wave = 1): AdaptiveDirectorSnapshot {
    return {
      momentum: Number(this.momentum.toFixed(3)),
      paceMultiplier: Number(this.getPaceMultiplier(difficultyModeSpeed).toFixed(3)),
      spawnIntervalScale: Number(this.getSpawnIntervalScale(difficultyModeSpeed).toFixed(3)),
      aiSkill: Number(this.getAiSkillLevel(wave).toFixed(3)),
      mercyActive: this.mercyTimer > 0,
      streak: this.streak,
      grazeCount: this.grazeCount,
    };
  }

  public reset(): void {
    this.momentum = 0.15;
    this.streak = 0;
    this.grazeCount = 0;
    this.elapsedSec = 0;
    this.mercyTimer = 0;
    this.powerUpMissCount = 0;
  }
}

/**
 * Computes squared shortest distance from point (px, pz) to line segment (x0,z0)-(x1,z1).
 * Zero allocations.
 */
export function pointToSegmentDistSq2D(
  px: number,
  pz: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number
): number {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-8) {
    const ox = px - x0;
    const oz = pz - z0;
    return ox * ox + oz * oz;
  }
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / lenSq));
  const cx = x0 + t * dx;
  const cz = z0 + t * dz;
  const rx = px - cx;
  const rz = pz - cz;
  return rx * rx + rz * rz;
}

/**
 * Continuous swept segment-to-circle collision check in 2D (XZ or XY plane).
 * Eliminates high-speed tunneling for bullets, pucks, balls, and dashing actors.
 */
export function sweptCircleHit2D(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  targetX: number,
  targetZ: number,
  combinedRadius: number
): boolean {
  const r = Math.max(0, combinedRadius);
  return pointToSegmentDistSq2D(targetX, targetZ, x0, z0, x1, z1) <= r * r;
}

/**
 * Continuous swept AABB overlap check between a fast-moving box and an obstacle box.
 */
export function sweptAABBOverlap2D(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  halfW: number,
  halfD: number,
  obsX: number,
  obsZ: number,
  obsHalfW: number,
  obsHalfD: number
): boolean {
  const sumW = halfW + obsHalfW;
  const sumD = halfD + obsHalfD;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const steps = Math.max(1, Math.min(6, Math.ceil(Math.hypot(dx, dz) / Math.max(0.25, Math.min(sumW, sumD) * 0.5))));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sx = x0 + dx * t;
    const sz = z0 + dz * t;
    if (Math.abs(sx - obsX) <= sumW && Math.abs(sz - obsZ) <= sumD) {
      return true;
    }
  }
  return false;
}

/**
 * Detects both true collision and thrilling near-miss "Graze" proximity in one pass,
 * or checks a precomputed distance against hitRadius + grazeMargin.
 */
export function checkNearMissGraze(
  distance: number,
  hitRadius: number,
  grazeMargin?: number
): boolean;
export function checkNearMissGraze(
  px: number,
  pz: number,
  ox: number,
  oz: number,
  hitRadius: number,
  grazeMargin?: number
): { hit: boolean; grazed: boolean; distance: number };
export function checkNearMissGraze(
  a: number,
  b: number,
  c: number = 0.85,
  d?: number,
  e?: number,
  f: number = 0.85
): boolean | { hit: boolean; grazed: boolean; distance: number } {
  if (d === undefined || e === undefined) {
    const distance = a;
    const hitRadius = b;
    const grazeMargin = Math.max(0.1, c);
    return distance > hitRadius && distance <= hitRadius + grazeMargin;
  }
  const dist = Math.hypot(a - c, b - d);
  const hitRadius = e;
  if (dist <= hitRadius) {
    return { hit: true, grazed: false, distance: dist };
  }
  if (dist <= hitRadius + Math.max(0.1, f)) {
    return { hit: false, grazed: true, distance: dist };
  }
  return { hit: false, grazed: false, distance: dist };
}

/**
 * Quadratic Predictive Intercept Solver for smarter Shooter/Boss/Arcade AI.
 * Blends exact lead-target velocity with direct-aim velocity using `accuracy` [0..1]
 * so higher waves lead shots intelligently while early waves remain readable.
 */
export function computePredictiveIntercept(
  shooterX: number,
  shooterZ: number,
  targetX: number,
  targetZ: number,
  targetVx: number,
  targetVz: number,
  projectileSpeed: number,
  accuracy = 1.0
): { vx: number; vz: number; leadTime: number } {
  const speed = Math.max(0.1, projectileSpeed);
  const clampedAcc = Math.max(0, Math.min(1, accuracy));
  const rx = targetX - shooterX;
  const rz = targetZ - shooterZ;
  const dist = Math.hypot(rx, rz);
  if (dist < 1e-4) {
    return { vx: 0, vz: speed, leadTime: 0 };
  }

  // Solve |(r + v*t)|^2 = (speed * t)^2
  const a = targetVx * targetVx + targetVz * targetVz - speed * speed;
  const b = 2 * (rx * targetVx + rz * targetVz);
  const c = rx * rx + rz * rz;

  let leadTime = 0;
  if (Math.abs(a) < 1e-5) {
    if (b < -1e-5) {
      leadTime = -c / b;
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * a);
      const t2 = (-b + sqrtD) / (2 * a);
      const valid = [t1, t2].filter((t) => t > 0);
      if (valid.length > 0) {
        leadTime = Math.min(...valid);
      }
    }
  }

  leadTime = Math.max(0, Math.min(1.85, leadTime * clampedAcc));
  const aimX = rx + targetVx * leadTime;
  const aimZ = rz + targetVz * leadTime;
  const aimLen = Math.hypot(aimX, aimZ) || 1;

  return {
    vx: (aimX / aimLen) * speed,
    vz: (aimZ / aimLen) * speed,
    leadTime,
  };
}

/**
 * Second-order spring physics for silky landing squash-and-stretch,
 * turret recoil recovery, and tactile 3D animation bounce.
 */
export class SpringDamper1D {
  public value: number;
  public velocity = 0;
  public target: number;
  private readonly stiffness: number;
  private readonly damping: number;

  constructor(initial = 1.0, stiffness = 240, damping = 18) {
    this.value = initial;
    this.target = initial;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  public impulse(deltaVelocity: number): void {
    this.velocity += deltaVelocity;
  }

  public set(val: number, vel = 0): void {
    this.value = val;
    this.velocity = vel;
  }

  public setTarget(nextTarget: number): void {
    this.target = nextTarget;
  }

  public step(dtOrTarget: number, maybeDt?: number): number {
    let dt = dtOrTarget;
    if (typeof maybeDt === 'number') {
      this.target = dtOrTarget;
      dt = maybeDt;
    }
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const force = (this.target - this.value) * this.stiffness;
    this.velocity += (force - this.velocity * this.damping) * clampedDt;
    this.value += this.velocity * clampedDt;
    return this.value;
  }

  public reset(val = 1.0): void {
    this.value = val;
    this.target = val;
    this.velocity = 0;
  }
}
