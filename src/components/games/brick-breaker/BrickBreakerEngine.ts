import * as THREE from 'three';
import { audioController } from '../../../sdk/audioController';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  MotionRibbonPool3D,
  LaserBeamPool3D,
  triggerMeshHitFlash
} from '../../../utils/threeStage';
import { buildHoverPaddle3D, createRoundedBoxGeometry } from '../../../utils/proceduralModels3D';
import { gameFx } from '../../../utils/gameFx';
import { disposeMaterial, disposeThreeScene } from '../../../utils/threeCleanup';
import { solveBrickCollisionStepSync } from '../../../sdk/physicsWorkerController';
import { UgcTileType } from '../../../services/ugcLevelService';

export type BrickKind3D = 'standard' | 'armored' | 'explosive' | 'crystal';
export type BrickPowerUpType3D = 'multiball' | 'wide' | 'laser' | 'fireball' | 'shield';

export interface BrickEntity3D {
  index: number;
  mesh?: THREE.Mesh;
  x: number;
  z: number;
  alive: boolean;
  color: number;
  points: number;
  kind?: BrickKind3D;
  hp?: number;
  maxHp?: number;
}

export interface PowerUpCapsule3D {
  id: number;
  type: BrickPowerUpType3D;
  x: number;
  z: number;
  vz: number;
  mesh?: THREE.Mesh;
  active: boolean;
}

export interface ExtraBall3D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  mesh?: THREE.Mesh;
  active: boolean;
}

export interface ActivePowerUpStatus3D {
  wideTimer: number;
  laserTimer: number;
  fireballTimer: number;
  shieldActive: boolean;
  extraBallCount: number;
  bossHp: number;
  bossMaxHp: number;
  bossActive: boolean;
  ugcTitle: string | null;
}

export interface BrickBreakerPhysicsState {
  paddleX: number;
  paddleW: number;
  ballX: number;
  ballZ: number;
  vx: number;
  vz: number;
  lives: number;
  stage: number;
}

export interface BrickBreakerEngineCallbacks {
  // Primary decoupled UI listeners
  onScoreUpdate?: (score: number) => void;
  onLivesUpdate?: (lives: number) => void;
  onGameOver?: (won: boolean) => void;

  // Granular / legacy SDK listeners
  onScoreAdd?: (points: number) => void;
  onLivesChange?: (lives: number) => void;
  onStageChange?: (stage: number) => void;
  onPowerUpStatusChange?: (status: ActivePowerUpStatus3D) => void;
  onTrajectoryPoint?: (x: number, z: number, action?: string) => void;
  isPlaying?: () => boolean;
}

export const BRICK_ARENA_W = 7.2;
export const BRICK_PADDLE_Z = 5.8;
const ROW_COLORS = [0xf43f5e, 0xf59e0b, 0xec4899, 0xa855f7, 0x06b6d4] as const;
const POWERUP_TYPES: BrickPowerUpType3D[] = ['multiball', 'wide', 'laser', 'fireball', 'shield'];
const POWERUP_COLORS: Record<BrickPowerUpType3D, number> = {
  multiball: 0x38bdf8,
  wide: 0x22c55e,
  laser: 0xf43f5e,
  fireball: 0xf59e0b,
  shield: 0xa855f7,
};
const COLLISION_DISTANCE_THRESHOLD = 0.35; // Sub-stepping threshold for ball radius & brick thickness

/**
 * Decoupled 3D Game Engine for Brick Breaker.
 * Extracts physics calculations, anti-tunneling sub-stepping, 3D power-up capsules,
 * Cyber Sentinel 3D boss waves, UGC custom grid loading, and Three.js scene management
 * away from the React UI render cycle.
 */
export class BrickBreakerEngine {
  private stage: ThreeStageController | null = null;
  private container: HTMLElement | null = null;
  private paddleGroup: THREE.Group | null = null;
  private ballMesh: THREE.Mesh | null = null;
  private shieldBarrierMesh: THREE.Mesh | null = null;
  private bossGroup: THREE.Group | null = null;
  private bossRingMesh: THREE.Mesh | null = null;
  private ballTrail: MotionRibbonPool3D | null = null;
  private laserPool: LaserBeamPool3D | null = null;
  private sharedBrickGeo: THREE.BufferGeometry | null = null;
  private sharedCapsuleGeo: THREE.OctahedronGeometry | null = null;
  private sharedExtraBallGeo: THREE.SphereGeometry | null = null;
  private bricks: BrickEntity3D[] = [];
  private capsules: PowerUpCapsule3D[] = [];
  private extraBalls: ExtraBall3D[] = [];
  private keys: Record<string, boolean> = {};
  private callbacks: BrickBreakerEngineCallbacks;
  private disposed = false;

  private score = 0;
  private combo = 0;
  private lastReportedScore = 0;
  private lastReportedLives = 3;
  private nextCapsuleId = 1;
  private laserCooldown = 0;
  private bossPhaseTime = 0;
  private bossX = 0;
  private customUgcTiles: UgcTileType[] | null = null;
  private customUgcTitle: string | null = null;

  private powerStatus: ActivePowerUpStatus3D = {
    wideTimer: 0,
    laserTimer: 0,
    fireballTimer: 0,
    shieldActive: false,
    extraBallCount: 0,
    bossHp: 0,
    bossMaxHp: 12,
    bossActive: false,
    ugcTitle: null,
  };

  private state: BrickBreakerPhysicsState = {
    paddleX: 0,
    paddleW: 2.5,
    ballX: 0,
    ballZ: 4.5,
    vx: 6.2,
    vz: -9.5,
    lives: 3,
    stage: 1
  };

  constructor(callbacks: BrickBreakerEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.initBrickDataOnly();
  }

  public updateCallbacks(callbacks: Partial<BrickBreakerEngineCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  public getState(): Readonly<BrickBreakerPhysicsState> {
    return { ...this.state };
  }

  public getScore(): number {
    return this.score;
  }

  public getBricks(): ReadonlyArray<BrickEntity3D> {
    return this.bricks;
  }

  public getPowerUpStatus(): Readonly<ActivePowerUpStatus3D> {
    return { ...this.powerStatus };
  }

  public setKey(key: string, isDown: boolean): void {
    this.keys[key.toLowerCase()] = isDown;
  }

  public setPaddleNormalizedX(nx: number): void {
    const halfPad = this.state.paddleW * 0.5;
    const maxOffset = BRICK_ARENA_W - halfPad;
    this.state.paddleX = THREE.MathUtils.clamp(nx * maxOffset, -maxOffset, maxOffset);
    if (this.paddleGroup) {
      this.paddleGroup.position.x = this.state.paddleX;
    }
  }

  /**
   * Loads an 8x8 UGC custom level grid directly into the 3D Brick Breaker arena.
   */
  public loadUgcLevel(tiles: UgcTileType[], title = 'Custom UGC Arena'): void {
    if (!Array.isArray(tiles) || tiles.length === 0) return;
    this.customUgcTiles = tiles.slice(0, 64);
    this.customUgcTitle = title;
    this.powerStatus.ugcTitle = title;
    this.resetGame();
  }

  public clearUgcLevel(): void {
    this.customUgcTiles = null;
    this.customUgcTitle = null;
    this.powerStatus.ugcTitle = null;
    this.resetGame();
  }

  private emitPowerStatus(): void {
    this.powerStatus.extraBallCount = this.extraBalls.filter((b) => b.active).length;
    this.callbacks.onPowerUpStatusChange?.({ ...this.powerStatus });
  }

  private initBrickDataOnly(): void {
    this.bricks = [];
    let idx = 0;

    if (this.customUgcTiles && this.customUgcTiles.length > 0) {
      const rows = Math.min(8, Math.ceil(this.customUgcTiles.length / 8));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 8; c++) {
          const tile = this.customUgcTiles[r * 8 + c] ?? 0;
          if (tile === 0 && idx >= 8) continue; // Keep arena playable while respecting empty cells
          const bx = -5.95 + c * 1.7;
          const bz = -6.1 + r * 0.78;
          const kind: BrickKind3D =
            tile === 1 ? 'armored' : tile === 3 ? 'explosive' : tile === 4 ? 'crystal' : 'standard';
          const color =
            kind === 'armored'
              ? 0x94a3b8
              : kind === 'explosive'
                ? 0xf43f5e
                : kind === 'crystal'
                  ? 0x10b981
                  : ROW_COLORS[r % ROW_COLORS.length];
          const maxHp = kind === 'armored' ? 2 : 1;
          this.bricks.push({
            index: idx++,
            x: bx,
            z: bz,
            alive: true,
            color,
            points: kind === 'crystal' ? 80 : kind === 'armored' ? 50 : (5 - (r % 5)) * 10,
            kind,
            hp: maxHp,
            maxHp
          });
        }
      }
      if (this.bricks.length > 0) return;
    }

    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        const bx = -5.95 + c * 1.7;
        const bz = -5.8 + r * 0.88;
        const isExplosive = r === 2 && (c === 2 || c === 5);
        const isArmored = this.state?.stage >= 2 && r === 0 && c % 2 === 1;
        const kind: BrickKind3D = isExplosive ? 'explosive' : isArmored ? 'armored' : 'standard';
        const color = isExplosive ? 0xf97316 : isArmored ? 0x94a3b8 : ROW_COLORS[r % ROW_COLORS.length];
        const maxHp = isArmored ? 2 : 1;
        this.bricks.push({
          index: idx++,
          x: bx,
          z: bz,
          alive: true,
          color,
          points: (5 - r) * 10 * maxHp,
          kind,
          hp: maxHp,
          maxHp
        });
      }
    }
  }

  public resetGame(randomDirection = Math.random() > 0.5 ? 1 : -1): void {
    this.score = 0;
    this.combo = 0;
    this.lastReportedScore = 0;
    this.lastReportedLives = 3;
    this.laserCooldown = 0;
    this.bossPhaseTime = 0;
    this.bossX = 0;

    const diffMode = this.stage?.getDifficultyMode() || 'normal';
    const initialLives = diffMode === 'hardcore' ? 2 : 3;
    const isBossRush = diffMode === 'boss-rush';

    this.state = {
      paddleX: 0,
      paddleW: 2.5,
      ballX: 0,
      ballZ: 4.5,
      vx: 6.2 * (randomDirection >= 0 ? 1 : -1),
      vz: -9.5,
      lives: initialLives,
      stage: 1
    };

    this.clearCapsulesAndExtraBalls();
    this.powerStatus = {
      wideTimer: 0,
      laserTimer: 0,
      fireballTimer: 0,
      shieldActive: false,
      extraBallCount: 0,
      bossHp: isBossRush ? 14 : 0,
      bossMaxHp: 14,
      bossActive: isBossRush,
      ugcTitle: this.customUgcTitle,
    };

    if (this.paddleGroup) {
      this.paddleGroup.scale.x = 1;
    }
    if (this.shieldBarrierMesh) {
      this.shieldBarrierMesh.visible = false;
    }
    if (this.bossGroup) {
      this.bossGroup.visible = isBossRush;
      this.bossGroup.position.set(0, 0.75, -3.2);
    }

    this.callbacks.onScoreUpdate?.(0);
    this.callbacks.onLivesUpdate?.(initialLives);
    this.callbacks.onLivesChange?.(initialLives);
    this.callbacks.onStageChange?.(1);
    this.rebuildBricks();
    this.emitPowerStatus();
  }

  private clearCapsulesAndExtraBalls(): void {
    if (this.stage) {
      for (const cap of this.capsules) {
        if (cap.mesh) {
          this.stage.scene.remove(cap.mesh);
          disposeMaterial(cap.mesh.material);
        }
      }
      for (const eb of this.extraBalls) {
        if (eb.mesh) {
          this.stage.scene.remove(eb.mesh);
          disposeMaterial(eb.mesh.material);
        }
      }
    }
    this.capsules = [];
    this.extraBalls = [];
  }

  public rebuildBricks(): void {
    if (!this.stage) {
      this.initBrickDataOnly();
      return;
    }

    const scene = this.stage.scene;
    for (const b of this.bricks) {
      if (b.mesh) {
        scene.remove(b.mesh);
        disposeMaterial(b.mesh.material);
      }
    }
    this.bricks = [];

    if (!this.sharedBrickGeo) {
      this.sharedBrickGeo = createRoundedBoxGeometry(1.55, 0.48, 0.65, 3, 0.11);
    }

    this.initBrickDataOnly();
    for (const b of this.bricks) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: b.color,
        emissive: b.color,
        emissiveIntensity: b.kind === 'explosive' ? 0.36 : b.kind === 'crystal' ? 0.42 : 0.14,
        roughness: b.kind === 'armored' ? 0.18 : 0.24,
        metalness: b.kind === 'armored' ? 0.85 : 0.32,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12
      });
      const mesh = new THREE.Mesh(this.sharedBrickGeo, mat);
      mesh.position.set(b.x, 0.24, b.z);
      mesh.castShadow = true;
      scene.add(mesh);
      b.mesh = mesh;
    }
  }

  /**
   * Spawns a 3D falling power-up capsule at the specified world coordinates.
   */
  public spawnPowerUpCapsule(x: number, z: number, forcedType?: BrickPowerUpType3D): PowerUpCapsule3D {
    const type = forcedType ?? POWERUP_TYPES[this.nextCapsuleId % POWERUP_TYPES.length];
    const color = POWERUP_COLORS[type];
    let mesh: THREE.Mesh | undefined;

    if (this.stage) {
      if (!this.sharedCapsuleGeo) {
        this.sharedCapsuleGeo = new THREE.OctahedronGeometry(0.32, 0);
      }
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.9,
        metalness: 0.5,
        roughness: 0.15
      });
      mesh = new THREE.Mesh(this.sharedCapsuleGeo, mat);
      mesh.position.set(x, 0.38, z);
      this.stage.scene.add(mesh);
    }

    const cap: PowerUpCapsule3D = {
      id: this.nextCapsuleId++,
      type,
      x,
      z,
      vz: 4.4,
      mesh,
      active: true
    };
    this.capsules.push(cap);
    return cap;
  }

  /**
   * Activates a collected 3D power-up effect immediately.
   */
  public applyPowerUp(type: BrickPowerUpType3D): void {
    const st = this.state;
    const pan = Math.max(-0.9, Math.min(0.9, st.paddleX / BRICK_ARENA_W));
    audioController.playSpatialSfx('powerup', pan, 1.08);
    this.stage?.triggerChromaticPulse(0.35);

    if (type === 'wide') {
      this.powerStatus.wideTimer = 14;
      st.paddleW = 3.75;
      if (this.paddleGroup) {
        this.paddleGroup.scale.x = 1.5;
      }
      this.stage?.spawnFloatingText('WIDE PADDLE!', st.paddleX, 1.1, BRICK_PADDLE_Z, '#22c55e', { scale: 1.15 });
    } else if (type === 'laser') {
      this.powerStatus.laserTimer = 12;
      this.stage?.spawnFloatingText('TWIN LASERS!', st.paddleX, 1.1, BRICK_PADDLE_Z, '#f43f5e', { scale: 1.15 });
    } else if (type === 'fireball') {
      this.powerStatus.fireballTimer = 10;
      this.stage?.spawnFloatingText('PLASMA FIREBALL!', st.paddleX, 1.1, BRICK_PADDLE_Z, '#f59e0b', { scale: 1.15 });
    } else if (type === 'shield') {
      this.powerStatus.shieldActive = true;
      if (this.shieldBarrierMesh) {
        this.shieldBarrierMesh.visible = true;
      }
      this.stage?.spawnFloatingText('ENERGY SHIELD!', st.paddleX, 1.1, BRICK_PADDLE_Z, '#a855f7', { scale: 1.15 });
    } else if (type === 'multiball') {
      for (const dir of [-1, 1]) {
        if (this.extraBalls.filter((b) => b.active).length >= 3) break;
        let mesh: THREE.Mesh | undefined;
        if (this.stage) {
          if (!this.sharedExtraBallGeo) {
            this.sharedExtraBallGeo = new THREE.SphereGeometry(0.28, 14, 14);
          }
          const mat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 0.9,
            roughness: 0.1
          });
          mesh = new THREE.Mesh(this.sharedExtraBallGeo, mat);
          mesh.position.set(st.ballX, 0.3, st.ballZ);
          this.stage.scene.add(mesh);
        }
        this.extraBalls.push({
          x: st.ballX,
          z: st.ballZ,
          vx: 6.4 * dir,
          vz: -Math.abs(st.vz),
          mesh,
          active: true
        });
      }
      this.stage?.spawnFloatingText('MULTI-BALL x3!', st.paddleX, 1.1, BRICK_PADDLE_Z, '#38bdf8', { scale: 1.2 });
    }

    this.stage?.triggerShockwave(st.paddleX, 0.08, BRICK_PADDLE_Z, POWERUP_COLORS[type], 4.2, 0.42);
    this.emitPowerStatus();
  }

  /**
   * Physics sub-step to prevent high-velocity tunneling (anti-clipping).
   * Subdivides delta-time into smaller chunks if speed * dt exceeds the collision distance threshold.
   */
  public stepPhysics(dt: number): void {
    if (this.disposed || dt <= 0) return;

    const st = this.state;
    const maxPaddleOffset = BRICK_ARENA_W - st.paddleW * 0.5;

    // Paddle movement from keys
    if (this.keys['arrowleft'] || this.keys['a']) {
      st.paddleX -= 12.5 * dt;
    }
    if (this.keys['arrowright'] || this.keys['d']) {
      st.paddleX += 12.5 * dt;
    }
    st.paddleX = THREE.MathUtils.clamp(st.paddleX, -maxPaddleOffset, maxPaddleOffset);

    if (this.paddleGroup) {
      this.paddleGroup.position.x = st.paddleX;
    }
    this.stage?.setFollowTarget(st.paddleX, 0, 0, 0.25);

    // Step Power-Up durations & Twin Laser auto-fire
    this.stepPowerUpTimersAndLasers(dt);

    // Step 3D Boss Sentinel Core movement & collision
    if (this.powerStatus.bossActive && this.powerStatus.bossHp > 0) {
      this.stepBossSentinel(dt);
    }

    // Calculate ball velocity magnitude
    const ballSpeed = Math.hypot(st.vx, st.vz);
    const stepDistance = ballSpeed * dt;

    // Sub-stepping: divide into 2 or 3 smaller steps if ball moves further than threshold in one frame
    const subSteps = stepDistance > COLLISION_DISTANCE_THRESHOLD
      ? (stepDistance > COLLISION_DISTANCE_THRESHOLD * 2 ? 3 : 2)
      : 1;
    const subDt = dt / subSteps;

    for (let i = 0; i < subSteps; i++) {
      this.runSinglePhysicsStep(subDt);
      if (st.lives <= 0) {
        break;
      }
    }

    // Step extra multi-balls
    this.stepExtraBalls(dt);

    if (this.ballMesh) {
      this.ballMesh.position.set(st.ballX, 0.32, st.ballZ);
    }
    this.ballTrail?.pushPoint(st.ballX, 0.32, st.ballZ);
    this.ballTrail?.update(dt);
    this.laserPool?.update(dt);
  }

  private stepPowerUpTimersAndLasers(dt: number): void {
    let statusDirty = false;
    const st = this.state;

    if (this.powerStatus.wideTimer > 0) {
      this.powerStatus.wideTimer = Math.max(0, this.powerStatus.wideTimer - dt);
      if (this.powerStatus.wideTimer === 0) {
        st.paddleW = 2.5;
        if (this.paddleGroup) this.paddleGroup.scale.x = 1;
        statusDirty = true;
      }
    }

    if (this.powerStatus.fireballTimer > 0) {
      this.powerStatus.fireballTimer = Math.max(0, this.powerStatus.fireballTimer - dt);
      if (this.powerStatus.fireballTimer === 0) statusDirty = true;
    }

    if (this.powerStatus.laserTimer > 0) {
      this.powerStatus.laserTimer = Math.max(0, this.powerStatus.laserTimer - dt);
      this.laserCooldown -= dt;
      if (this.laserCooldown <= 0) {
        this.laserCooldown = 0.55;
        this.fireTwinPaddleLasers();
      }
      if (this.powerStatus.laserTimer === 0) statusDirty = true;
    }

    // Step falling 3D power-up capsules
    for (let i = this.capsules.length - 1; i >= 0; i--) {
      const cap = this.capsules[i];
      if (!cap.active) continue;
      cap.z += cap.vz * dt;
      if (cap.mesh) {
        cap.mesh.position.z = cap.z;
        cap.mesh.rotation.y += dt * 4.5;
        cap.mesh.rotation.x += dt * 2.5;
      }

      // Check paddle catch
      if (Math.abs(cap.z - BRICK_PADDLE_Z) < 0.65 && Math.abs(cap.x - st.paddleX) < st.paddleW * 0.58 + 0.35) {
        cap.active = false;
        if (cap.mesh && this.stage) {
          this.stage.scene.remove(cap.mesh);
          disposeMaterial(cap.mesh.material);
        }
        this.capsules.splice(i, 1);
        this.applyPowerUp(cap.type);
        statusDirty = true;
      } else if (cap.z > BRICK_PADDLE_Z + 1.8) {
        cap.active = false;
        if (cap.mesh && this.stage) {
          this.stage.scene.remove(cap.mesh);
          disposeMaterial(cap.mesh.material);
        }
        this.capsules.splice(i, 1);
      }
    }

    if (statusDirty) {
      this.emitPowerStatus();
    }
  }

  private fireTwinPaddleLasers(): void {
    const st = this.state;
    const pan = Math.max(-0.9, Math.min(0.9, st.paddleX / BRICK_ARENA_W));
    audioController.playSpatialSfx('laser', pan, 1.12);
    const offsets = [-st.paddleW * 0.38, st.paddleW * 0.38];

    for (const ox of offsets) {
      const lx = st.paddleX + ox;
      let targetZ = -7.2;
      let hitCandidate: BrickEntity3D | null = null;

      for (const b of this.bricks) {
        if (!b.alive) continue;
        if (Math.abs(b.x - lx) < 0.85 && b.z > targetZ) {
          if (!hitCandidate || b.z > hitCandidate.z) {
            hitCandidate = b;
          }
        }
      }

      if (hitCandidate) {
        targetZ = hitCandidate.z;
        this.damageBrick(hitCandidate, 25, true);
      }

      this.laserPool?.fire([lx, 0.34, BRICK_PADDLE_Z - 0.3], [lx, 0.34, targetZ], 0xf43f5e, 0.14);
    }
  }

  private stepBossSentinel(dt: number): void {
    const st = this.state;
    this.bossPhaseTime += dt;
    this.bossX = Math.sin(this.bossPhaseTime * 1.45) * 4.2;
    const bossZ = -2.8 + Math.cos(this.bossPhaseTime * 0.9) * 0.65;

    if (this.bossGroup) {
      this.bossGroup.visible = true;
      this.bossGroup.position.set(this.bossX, 0.75, bossZ);
      this.bossGroup.rotation.y += dt * 1.8;
    }
    if (this.bossRingMesh) {
      this.bossRingMesh.rotation.z -= dt * 3.2;
    }

    // Check ball collision with Boss Sentinel Core
    if (Math.abs(st.ballX - this.bossX) < 1.35 && Math.abs(st.ballZ - bossZ) < 0.85) {
      st.vz = st.ballZ > bossZ ? Math.abs(st.vz) : -Math.abs(st.vz);
      this.powerStatus.bossHp = Math.max(0, this.powerStatus.bossHp - 1);
      triggerMeshHitFlash(this.bossGroup, 0.1, 0xf43f5e);
      this.stage?.particles.burst(this.bossX, 0.8, bossZ, 24, 0xf43f5e, 8.5);
      this.stage?.triggerShockwave(this.bossX, 0.08, bossZ, 0xf43f5e, 4.5, 0.42);
      this.stage?.triggerTrauma(0.32);

      const pts = 75;
      this.score += pts;
      this.callbacks.onScoreAdd?.(pts);
      this.lastReportedScore = this.score;
      this.callbacks.onScoreUpdate?.(this.score);

      const bossPan = Math.max(-0.9, Math.min(0.9, this.bossX / BRICK_ARENA_W));
      if (this.powerStatus.bossHp <= 0) {
        this.powerStatus.bossActive = false;
        if (this.bossGroup) this.bossGroup.visible = false;
        this.score += 500;
        this.callbacks.onScoreAdd?.(500);
        this.lastReportedScore = this.score;
        this.callbacks.onScoreUpdate?.(this.score);
        this.stage?.triggerImpactJuice({
          x: this.bossX,
          y: 0.7,
          z: bossZ,
          colorHex: 0xfacc15,
          hitStopSec: 0.065,
          trauma: 0.72,
          chromatic: 0.9,
          fovKick: 5,
          shockwaveRadius: 9.0
        });
        this.stage?.spawnFloatingText('SENTINEL DESTROYED! +500', this.bossX, 1.6, bossZ, '#facc15', { scale: 1.4 });
        audioController.playSpatialSfx('explosion', bossPan, 0.8);
        audioController.syncIntensityFromGameplay(this.combo, false);
        this.spawnPowerUpCapsule(this.bossX, bossZ, 'multiball');
      } else {
        this.stage?.triggerHitStop(0.032);
        this.stage?.triggerChromaticPulse(0.42);
        this.stage?.spawnFloatingText(`BOSS HIT! +${pts}`, this.bossX, 1.4, bossZ, '#f43f5e', { scale: 1.1 });
        audioController.playSpatialSfx('hit', bossPan, 0.88);
        audioController.syncIntensityFromGameplay(this.combo + 2, true);
      }
      this.emitPowerStatus();
    }
  }

  private stepExtraBalls(dt: number): void {
    const st = this.state;
    let removedAny = false;

    for (let i = this.extraBalls.length - 1; i >= 0; i--) {
      const eb = this.extraBalls[i];
      if (!eb.active) continue;

      const res = solveBrickCollisionStepSync({
        ballX: eb.x,
        ballZ: eb.z,
        vx: eb.vx,
        vz: eb.vz,
        dt,
        paddleX: st.paddleX,
        paddleW: st.paddleW,
        paddleZ: BRICK_PADDLE_Z,
        arenaW: BRICK_ARENA_W,
        bricks: this.bricks
      });

      eb.x = res.ballX;
      eb.z = res.ballZ;
      eb.vx = res.vx;
      eb.vz = res.vz;

      if (res.hitBrickIndex >= 0) {
        const hitBrick = this.bricks[res.hitBrickIndex];
        if (hitBrick && hitBrick.alive) {
          this.damageBrick(hitBrick, res.scoreDelta, false);
        }
      }

      if (res.ballLost) {
        eb.active = false;
        if (eb.mesh && this.stage) {
          this.stage.scene.remove(eb.mesh);
          disposeMaterial(eb.mesh.material);
        }
        this.extraBalls.splice(i, 1);
        removedAny = true;
      } else if (eb.mesh) {
        eb.mesh.position.set(eb.x, 0.3, eb.z);
      }
    }

    if (removedAny) {
      this.emitPowerStatus();
    }
  }

  private damageBrick(hitBrick: BrickEntity3D, baseScoreDelta: number, fromLaser: boolean): void {
    if (!hitBrick.alive) return;
    const isFireball = this.powerStatus.fireballTimer > 0 && !fromLaser;
    const currentHp = (hitBrick.hp ?? 1) - (isFireball ? 2 : 1);
    hitBrick.hp = currentHp;

    if (currentHp > 0) {
      // Armored brick cracked but still alive
      triggerMeshHitFlash(hitBrick.mesh, 0.09, 0xffffff);
      this.stage?.particles.burst(hitBrick.x, 0.35, hitBrick.z, 10, 0x94a3b8, 5.5);
      audioController.playHit();
      return;
    }

    hitBrick.alive = false;
    if (hitBrick.mesh) {
      hitBrick.mesh.visible = false;
    }

    const diffMult = this.stage ? (this.stage.getDifficultyMode() === 'boss-rush' ? 2 : this.stage.getDifficultyMode() === 'hardcore' ? 1.5 : 1) : 1;
    const finalDelta = Math.round(baseScoreDelta * diffMult);

    this.combo += 1;
    this.score += finalDelta;
    this.callbacks.onScoreAdd?.(finalDelta);

    if (this.score !== this.lastReportedScore) {
      this.lastReportedScore = this.score;
      this.callbacks.onScoreUpdate?.(this.score);
    }

    this.stage?.registerStyleAction(
      hitBrick.kind === 'explosive' ? 95 : hitBrick.kind === 'crystal' ? 110 : 40 + this.combo * 5,
      hitBrick.kind === 'explosive' ? 14 : 7,
      this.combo >= 4 ? `BREAKER CHAIN x${this.combo}` : undefined
    );
    this.stage?.particles.burst(hitBrick.x, 0.4, hitBrick.z, 20, hitBrick.color, 7.5);
    this.stage?.debris.spawn(hitBrick.x, 0.35, hitBrick.z, hitBrick.kind === 'explosive' ? 12 : 6, hitBrick.color, 7.0);
    this.stage?.triggerShockwave(hitBrick.x, 0.08, hitBrick.z, hitBrick.color, 2.8, 0.36);
    this.stage?.spawnFloatingText(
      this.combo >= 3 ? `COMBO x${this.combo}! +${finalDelta}` : `+${finalDelta}`,
      hitBrick.x,
      0.9,
      hitBrick.z,
      this.combo >= 3 ? '#facc15' : hitBrick.color,
      { scale: this.combo >= 3 ? 1.15 : 0.9 }
    );
    this.stage?.triggerTrauma(0.22);

    const brickPan = Math.max(-0.9, Math.min(0.9, hitBrick.x / BRICK_ARENA_W));

    // Explosive Nova Brick chain reaction
    if (hitBrick.kind === 'explosive') {
      audioController.playSpatialSfx('explosion', brickPan, 0.92);
      this.stage?.triggerHitStop(0.042);
      this.stage?.triggerChromaticPulse(0.62);
      this.stage?.triggerShockwave(hitBrick.x, 0.1, hitBrick.z, 0xf97316, 5.2, 0.48);
      for (const neighbor of this.bricks) {
        if (neighbor.alive && Math.hypot(neighbor.x - hitBrick.x, neighbor.z - hitBrick.z) < 2.1) {
          neighbor.hp = 1;
          this.damageBrick(neighbor, neighbor.points, true);
        }
      }
    } else if (this.combo > 1) {
      audioController.playSpatialSfx('combo', brickPan, 1 + Math.min(0.5, this.combo * 0.04));
      if (this.combo >= 5) {
        this.stage?.triggerChromaticPulse(0.32);
      }
    } else {
      audioController.playSpatialSfx('hit', brickPan, 1.15);
    }

    audioController.syncIntensityFromGameplay(this.combo, this.powerStatus.bossActive);

    // 22% chance (or 100% on crystal bricks) to drop a 3D power-up capsule
    if (hitBrick.kind === 'crystal' || (this.combo % 4 === 0 && this.capsules.length < 3)) {
      this.spawnPowerUpCapsule(hitBrick.x, hitBrick.z);
    }
  }

  private runSinglePhysicsStep(subDt: number): void {
    const st = this.state;
    const prevVz = st.vz;

    const stepResult = solveBrickCollisionStepSync({
      ballX: st.ballX,
      ballZ: st.ballZ,
      vx: st.vx,
      vz: st.vz,
      dt: subDt,
      paddleX: st.paddleX,
      paddleW: st.paddleW,
      paddleZ: BRICK_PADDLE_Z,
      arenaW: BRICK_ARENA_W,
      bricks: this.bricks
    });

    st.ballX = stepResult.ballX;
    st.ballZ = stepResult.ballZ;
    st.vx = stepResult.vx;
    // Plasma Fireball pierces straight through standard bricks without bouncing back
    st.vz = stepResult.hitBrickIndex >= 0 && this.powerStatus.fireballTimer > 0 ? prevVz : stepResult.vz;

    if (stepResult.wallBounced) {
      audioController.playClick();
    }

    if (stepResult.paddleBounced) {
      this.combo = 0;
      triggerMeshHitFlash(this.paddleGroup, 0.085, 0x38bdf8);
      this.stage?.particles.burst(st.ballX, 0.35, BRICK_PADDLE_Z, 12, 0x38bdf8, 5);
      this.stage?.triggerShockwave(st.ballX, 0.08, BRICK_PADDLE_Z, 0x38bdf8, 2.2, 0.3);
      audioController.playReflect();
      this.callbacks.onTrajectoryPoint?.(st.paddleX, st.ballZ, 'paddle_hit');
    } else {
      this.callbacks.onTrajectoryPoint?.(st.paddleX, st.ballZ);
    }

    // Brick hit handling
    if (stepResult.hitBrickIndex >= 0) {
      const hitBrick = this.bricks[stepResult.hitBrickIndex];
      if (hitBrick && hitBrick.alive) {
        this.damageBrick(hitBrick, stepResult.scoreDelta, false);
      }
    }

    // Stage cleared condition
    if (this.bricks.length > 0 && this.bricks.every((b) => !b.alive)) {
      st.stage += 1;
      this.callbacks.onStageChange?.(st.stage);
      this.score += 150;
      this.callbacks.onScoreAdd?.(150);

      if (this.score !== this.lastReportedScore) {
        this.lastReportedScore = this.score;
        this.callbacks.onScoreUpdate?.(this.score);
      }

      // Activate Cyber Sentinel Boss on Stage 3+ or Boss Rush mode
      if (st.stage >= 3 || this.stage?.getDifficultyMode() === 'boss-rush') {
        this.powerStatus.bossActive = true;
        this.powerStatus.bossMaxHp = 12 + st.stage * 2;
        this.powerStatus.bossHp = this.powerStatus.bossMaxHp;
        if (this.bossGroup) this.bossGroup.visible = true;
        this.emitPowerStatus();
      }

      st.ballX = st.paddleX;
      st.ballZ = 4.2;
      st.vz = -(9.5 + st.stage * 0.8);
      this.ballTrail?.reset();
      this.stage?.kickFov(5);
      this.stage?.triggerShockwave(0, 0.1, 0, 0xfacc15, 7.5, 0.6);
      this.stage?.spawnFloatingText(`STAGE ${st.stage}! +150`, 0, 1.5, 0, '#facc15', { scale: 1.35 });
      gameFx.triggerImpact('milestone');

      if (st.stage > 5) {
        // Player completed all 5 stages!
        audioController.playWin();
        this.callbacks.onGameOver?.(true);
        return;
      }

      audioController.playPowerup();
      this.rebuildBricks();
    }

    // Bottom Energy Shield Barrier intercepts ball before loss
    if (stepResult.ballLost && this.powerStatus.shieldActive) {
      this.powerStatus.shieldActive = false;
      if (this.shieldBarrierMesh) {
        this.shieldBarrierMesh.visible = false;
      }
      st.ballZ = BRICK_PADDLE_Z + 0.4;
      st.vz = -Math.abs(st.vz);
      this.stage?.triggerShockwave(st.ballX, 0.08, BRICK_PADDLE_Z + 0.5, 0xa855f7, 4.5, 0.45);
      this.stage?.spawnFloatingText('SHIELD SAVED!', st.ballX, 1.0, BRICK_PADDLE_Z, '#a855f7', { scale: 1.15 });
      audioController.playReflect();
      this.emitPowerStatus();
      return;
    }

    // Ball lost off bottom edge
    if (stepResult.ballLost) {
      this.combo = 0;
      st.lives -= 1;

      // Notify UI listener only if lives actually changed
      if (st.lives !== this.lastReportedLives) {
        this.lastReportedLives = st.lives;
        this.callbacks.onLivesUpdate?.(st.lives);
        this.callbacks.onLivesChange?.(st.lives);
      }

      this.stage?.particles.burst(st.ballX, 0.4, BRICK_PADDLE_Z, 30, 0xef4444, 9);
      this.stage?.triggerImpactJuice({
        x: st.ballX,
        y: 0.2,
        z: BRICK_PADDLE_Z,
        colorHex: 0xef4444,
        hitStopSec: 0.05,
        trauma: 0.65,
        chromatic: 0.8,
        fovKick: -4,
        shockwaveRadius: 4.2
      });
      this.stage?.spawnFloatingText('-1 LIFE', st.ballX, 1.1, BRICK_PADDLE_Z, '#f43f5e', { scale: 1.15 });
      gameFx.triggerImpact('damage');
      this.ballTrail?.reset();
      audioController.syncIntensityFromGameplay(0, this.powerStatus.bossActive);

      if (st.lives <= 0) {
        audioController.playGameOver();
        this.callbacks.onGameOver?.(false);
        return;
      }

      audioController.playSpatialSfx('hit', Math.max(-0.9, Math.min(0.9, st.ballX / BRICK_ARENA_W)), 0.72);
      st.ballX = st.paddleX;
      st.ballZ = 4.2;
      st.vx = 5.5 * (Math.random() > 0.5 ? 1 : -1);
      st.vz = -9.5;
    }
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.disposed || !this.container) return;
    if (this.callbacks.isPlaying && !this.callbacks.isPlaying()) return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.setPaddleNormalizedX(nx);
  };

  /**
   * Initializes the Three.js scene, composite 3D paddle/ball/arena/boss meshes, and starts the render loop.
   */
  public mount(container: HTMLElement): QualityLevel3D {
    this.container = container;
    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x0b0e17,
        fogColor: 0x0b0e17,
        fogDensity: 0.015,
        initialPreset: 'chase',
        gridPrimaryColor: '#38bdf8',
        gridSecondaryColor: '#111622',
        cameraPresets: {
          chase: { position: [0, 10.2, 14.4], lookAt: [0, 0.2, 0.4], fov: 46 },
          isometric: { position: [9.8, 12.6, 9.8], lookAt: [0, 0.3, -0.5], fov: 44 },
          diorama: { position: [0, 17.2, 1.8], lookAt: [0, 0, -0.5], fov: 44 }
        }
      });
    } catch {
      return 'performance';
    }

    this.stage = stage;
    this.ballTrail = new MotionRibbonPool3D(stage.scene, {
      segments: 16,
      color: 0x38bdf8,
      radius: 0.22,
      decayRate: 4.2
    });
    this.laserPool = new LaserBeamPool3D(stage.scene, 6, 0xf43f5e);

    // Architectural Dark Studio Beveled Bumper Walls + Subtle Accent Strip
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1d2433,
      metalness: 0.68,
      roughness: 0.42
    });
    const accentRailMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      roughness: 0.2
    });
    const wallL = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.54, 14.4, 3, 0.08), wallMat);
    wallL.position.set(-BRICK_ARENA_W - 0.24, 0.27, -0.4);
    wallL.castShadow = true;
    const wallR = wallL.clone();
    wallR.position.x = BRICK_ARENA_W + 0.24;
    const wallTop = new THREE.Mesh(
      createRoundedBoxGeometry(BRICK_ARENA_W * 2 + 0.84, 0.54, 0.36, 3, 0.08),
      wallMat
    );
    wallTop.position.set(0, 0.27, -7.45);
    wallTop.castShadow = true;

    const guideL = new THREE.Mesh(createRoundedBoxGeometry(0.06, 0.06, 13.8, 2, 0.02), accentRailMat);
    guideL.position.set(-BRICK_ARENA_W - 0.04, 0.34, -0.4);
    const guideR = guideL.clone();
    guideR.position.x = BRICK_ARENA_W + 0.04;
    const guideTop = new THREE.Mesh(
      createRoundedBoxGeometry(BRICK_ARENA_W * 2 + 0.1, 0.06, 0.06, 2, 0.02),
      accentRailMat
    );
    guideTop.position.set(0, 0.34, -7.25);

    stage.scene.add(wallL, wallR, wallTop, guideL, guideR, guideTop);

    // Bottom Energy Shield Barrier Mesh (Visible when Shield Power-Up active)
    const shieldGeo = createRoundedBoxGeometry(BRICK_ARENA_W * 2, 0.18, 0.18, 2, 0.06);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.72
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.position.set(0, 0.18, BRICK_PADDLE_Z + 0.65);
    shieldMesh.visible = this.powerStatus.shieldActive;
    stage.scene.add(shieldMesh);
    this.shieldBarrierMesh = shieldMesh;

    // Composite 4-Part Cyber Sentinel 3D Boss Core
    const bossGroup = new THREE.Group();
    const bossCoreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.68, 1),
      new THREE.MeshPhysicalMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.75,
        metalness: 0.75,
        roughness: 0.18,
        clearcoat: 0.9
      })
    );
    const bossRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.08, 12, 32),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        metalness: 0.8,
        roughness: 0.2
      })
    );
    bossRingMesh.rotation.x = Math.PI / 2;
    const bossCrown = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.55, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.3 })
    );
    bossCrown.position.y = 0.65;
    bossGroup.add(bossCoreMesh, bossRingMesh, bossCrown);
    bossGroup.position.set(0, 0.75, -2.8);
    bossGroup.visible = this.powerStatus.bossActive;
    stage.scene.add(bossGroup);
    this.bossGroup = bossGroup;
    this.bossRingMesh = bossRingMesh;

    // Multi-part Composite 3D Magnetic Hover-Paddle (proceduralModels3D)
    const paddleGroup = buildHoverPaddle3D(2.4, 0x38bdf8, 0x22d3ee).group;
    paddleGroup.position.set(this.state.paddleX, 0, BRICK_PADDLE_Z);
    stage.scene.add(paddleGroup);
    this.paddleGroup = paddleGroup;

    // 3D Clearcoat Plasma Energy Ball
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 18, 18),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: 0xf43f5e,
        emissiveIntensity: 1.15,
        roughness: 0.08,
        metalness: 0.25,
        clearcoat: 1.0
      })
    );
    ballMesh.position.set(this.state.ballX, 0.32, this.state.ballZ);
    ballMesh.castShadow = true;
    stage.scene.add(ballMesh);
    this.ballMesh = ballMesh;

    // Overdrive Ultimate: Plasma Fireball + Energy Shield + Multi-Ball Surge
    stage.setOverdriveHandler(() => {
      this.applyPowerUp('fireball');
      this.applyPowerUp('shield');
      this.applyPowerUp('multiball');
      this.score += 200;
      this.callbacks.onScoreAdd?.(200);
      this.lastReportedScore = this.score;
      this.callbacks.onScoreUpdate?.(this.score);
      stage.spawnFloatingText('HYPER BREAKER +200!', this.state.paddleX, 1.5, BRICK_PADDLE_Z, '#facc15', { scale: 1.35 });
    });

    this.rebuildBricks();

    container.addEventListener('pointermove', this.handlePointerMove);
    container.addEventListener('pointerdown', this.handlePointerMove);

    stage.startLoop((dt) => {
      if (this.callbacks.isPlaying && !this.callbacks.isPlaying()) return;
      this.stepPhysics(dt);
    });

    return stage.getQualityLevel();
  }

  public setCameraPreset(preset: CameraPreset3D): void {
    this.stage?.setCameraPreset(preset);
  }

  public setQualityLevel(level: QualityLevel3D): void {
    this.stage?.setQualityLevel(level);
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Strict lifecycle cleanup: stops animation loop, removes DOM listeners,
   * and disposes all Three.js geometries, materials, textures, and WebGL context.
   */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.container) {
      this.container.removeEventListener('pointermove', this.handlePointerMove);
      this.container.removeEventListener('pointerdown', this.handlePointerMove);
      this.container = null;
    }

    this.clearCapsulesAndExtraBalls();

    if (this.sharedBrickGeo) {
      try {
        this.sharedBrickGeo.dispose();
      } catch {}
      this.sharedBrickGeo = null;
    }
    if (this.sharedCapsuleGeo) {
      try {
        this.sharedCapsuleGeo.dispose();
      } catch {}
      this.sharedCapsuleGeo = null;
    }
    if (this.sharedExtraBallGeo) {
      try {
        this.sharedExtraBallGeo.dispose();
      } catch {}
      this.sharedExtraBallGeo = null;
    }

    for (const b of this.bricks) {
      if (b.mesh) {
        disposeMaterial(b.mesh.material);
      }
    }
    this.bricks = [];

    if (this.stage) {
      this.stage.dispose();
      this.stage = null;
    } else if (this.paddleGroup) {
      const tempScene = new THREE.Scene();
      tempScene.add(this.paddleGroup);
      if (this.ballMesh) tempScene.add(this.ballMesh);
      disposeThreeScene(tempScene);
    }

    this.paddleGroup = null;
    this.ballMesh = null;
    this.shieldBarrierMesh = null;
    this.bossGroup = null;
    this.bossRingMesh = null;
    this.ballTrail = null;
    this.laserPool = null;
    this.keys = {};
  }
}

