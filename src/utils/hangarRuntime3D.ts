import * as THREE from 'three';
import {
  getActiveLoadout3D,
  HANGAR_FINISH_CATALOG,
  HANGAR_TRAIL_CATALOG,
} from '../services/hangarLoadoutService';
import {
  computeHangarSkillModifiers,
  getSkillTreeLevels,
} from '../services/hangarSkillTreeService';
import { createRoundedBoxGeometry } from './proceduralModels3D';
import { disposeObject3D } from './threeCleanup';
import type {
  GhostRunData,
  HangarChassisId,
  HangarSkillModifiers,
  HangarSkillNodeId,
  PlayerLoadout3D,
  PlayerProfile,
} from '../types';

export type ActiveSkillId = 'emp' | 'chrono' | 'aegis';

export interface ActiveSkillDefinition {
  id: ActiveSkillId;
  chassisId: HangarChassisId;
  name: string;
  shortLabel: string;
  description: string;
  durationSec: number;
  scoreMultiplier: number;
  timeScale: number;
  accentHex: string;
  accentNum: number;
}

export const ACTIVE_SKILL_CATALOG: Record<ActiveSkillId, ActiveSkillDefinition> = {
  emp: {
    id: 'emp',
    chassisId: 'interceptor',
    name: 'Ion EMP Pulse',
    shortLabel: 'Ion EMP',
    description: 'Gelombang kejut plasma yang membersihkan proyektil musuh dan merusak target arena.',
    durationSec: 4.5,
    scoreMultiplier: 1.6,
    timeScale: 0.78,
    accentHex: '#22d3ee',
    accentNum: 0x22d3ee,
  },
  chrono: {
    id: 'chrono',
    chassisId: 'hypercar',
    name: 'Chrono Overdrive',
    shortLabel: 'Chrono 2x',
    description: 'Slow-motion presisi 0.55x selama 5 detik dengan pengganda skor 2.0x.',
    durationSec: 5.0,
    scoreMultiplier: 2.0,
    timeScale: 0.55,
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
  },
  aegis: {
    id: 'aegis',
    chassisId: 'vanguard-mech',
    name: 'Aegis Shield',
    shortLabel: 'Aegis Shield',
    description: 'Kubah perisai kebal 5.5 detik yang menghancurkan rintangan dan memantulkan ancaman.',
    durationSec: 5.5,
    scoreMultiplier: 1.65,
    timeScale: 0.86,
    accentHex: '#a855f7',
    accentNum: 0xa855f7,
  },
};

export interface ResolvedHangarVisuals {
  loadout: PlayerLoadout3D;
  skinId: string;
  skill: ActiveSkillDefinition;
  skillTree: Record<HangarSkillNodeId, number>;
  modifiers: HangarSkillModifiers;
  primaryHex: string;
  accentHex: string;
  trailHex: string;
  trailSecondaryHex: string;
  primaryNum: number;
  accentNum: number;
  trailNum: number;
  trailSecondaryNum: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  emissiveIntensity: number;
  pbr: {
    metalness: number;
    roughness: number;
    clearcoat: number;
    clearcoatRoughness: number;
    emissiveIntensity: number;
  };
}

export interface ActiveSkillTriggerEvent {
  skillId: ActiveSkillId;
  skill: ActiveSkillDefinition;
  accentNum: number;
  accentHex: string;
  triggeredAt: number;
}

function parseHexColor(hex: string | undefined, fallback: number): number {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.replace('#', '').trim();
  const parsed = parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function resolveSkillForChassis(chassisId?: HangarChassisId): ActiveSkillDefinition {
  if (chassisId === 'hypercar') return ACTIVE_SKILL_CATALOG.chrono;
  if (chassisId === 'vanguard-mech') return ACTIVE_SKILL_CATALOG.aegis;
  return ACTIVE_SKILL_CATALOG.emp;
}

/**
 * Reads the player's equipped Hangar 3D Loadout and resolves exact PBR properties,
 * trail colors, Skill Tree modifiers, and chassis-bound Active Skill metadata for use inside any 3D game.
 */
export function getResolvedHangarVisuals(profile?: PlayerProfile | null): ResolvedHangarVisuals {
  const loadout = getActiveLoadout3D(profile);
  const finish =
    HANGAR_FINISH_CATALOG.find((f) => f.id === loadout.materialFinish) || HANGAR_FINISH_CATALOG[0];
  const trail =
    HANGAR_TRAIL_CATALOG.find((t) => t.id === loadout.trailEffectId) || HANGAR_TRAIL_CATALOG[0];
  const baseSkill = resolveSkillForChassis(loadout.chassisId);
  const skillTree = getSkillTreeLevels(profile);
  const modifiers = computeHangarSkillModifiers(skillTree);

  const skill: ActiveSkillDefinition = {
    ...baseSkill,
    durationSec: Number((baseSkill.durationSec + modifiers.overdriveDurationBonusSec).toFixed(2)),
    scoreMultiplier: Number((baseSkill.scoreMultiplier + modifiers.scoreMultiplierBonus).toFixed(2)),
  };

  const primaryHex = loadout.primaryHex || '#1e293b';
  const accentHex = loadout.accentHex || '#22d3ee';
  const trailHex = trail.hex || accentHex;
  const trailSecondaryHex = trail.secondaryHex || accentHex;
  const pbr = {
    metalness: finish.metalness,
    roughness: finish.roughness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: finish.clearcoatRoughness,
    emissiveIntensity: finish.emissiveIntensity,
  };

  return {
    loadout,
    skinId: loadout.materialFinish || 'default',
    skill,
    skillTree,
    modifiers,
    primaryHex,
    accentHex,
    trailHex,
    trailSecondaryHex,
    primaryNum: parseHexColor(primaryHex, 0x1e293b),
    accentNum: parseHexColor(accentHex, 0x22d3ee),
    trailNum: parseHexColor(trailHex, 0x22d3ee),
    trailSecondaryNum: parseHexColor(trailSecondaryHex, 0x0284c7),
    metalness: finish.metalness,
    roughness: finish.roughness,
    clearcoat: finish.clearcoat,
    clearcoatRoughness: finish.clearcoatRoughness,
    emissiveIntensity: finish.emissiveIntensity,
    pbr,
  };
}

/**
 * Creates a calibrated PBR MeshPhysicalMaterial styled with the player's active Hangar finish.
 */
export function createHangarPrimaryMaterial(profile?: PlayerProfile | null): THREE.MeshPhysicalMaterial {
  const v = getResolvedHangarVisuals(profile);
  return new THREE.MeshPhysicalMaterial({
    color: v.primaryNum,
    metalness: v.metalness,
    roughness: v.roughness,
    clearcoat: v.clearcoat,
    clearcoatRoughness: v.clearcoatRoughness,
    emissive: v.accentNum,
    emissiveIntensity: Math.min(0.28, v.emissiveIntensity * 0.45),
  });
}

/**
 * Creates an emissive accent trim material matching the player's active Hangar accent & trail.
 */
export function createHangarAccentMaterial(
  profile?: PlayerProfile | null,
  intensity = 1.45
): THREE.MeshStandardMaterial {
  const v = getResolvedHangarVisuals(profile);
  return new THREE.MeshStandardMaterial({
    color: v.accentNum,
    emissive: v.accentNum,
    emissiveIntensity: intensity,
    roughness: 0.2,
    metalness: 0.35,
  });
}

/**
 * Procedurally mounts active Hangar Skill Tree hardware modules (plasma pods, chrono gyro ring,
 * dorsal arc coil, orbital shield plates) directly onto a 3D chassis group.
 */
export function attachSkillModulesToGroup(
  group: THREE.Object3D,
  profile?: PlayerProfile | null,
  chassisOverride?: HangarChassisId
): THREE.Group | null {
  const existing = group.getObjectByName('hangarSkillModules');
  if (existing) {
    group.remove(existing);
    disposeObject3D(existing);
  }

  const v = getResolvedHangarVisuals(profile);
  const levels = v.skillTree;
  if (v.modifiers.totalTiers <= 0) return null;

  const chassis = chassisOverride || v.loadout.chassisId;
  const modGroup = new THREE.Group();
  modGroup.name = 'hangarSkillModules';

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.85,
    roughness: 0.24,
    clearcoat: 0.75,
  });
  const glowCyanMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });
  const glowAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });
  const glowVioletMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0xa855f7,
    emissiveIntensity: 1.65,
    transparent: true,
    opacity: 0.82,
    roughness: 0.16,
  });

  const yOffset = chassis === 'vanguard-mech' ? 1.55 : 0.48;
  const wingSpread = chassis === 'interceptor' ? 1.48 : chassis === 'hypercar' ? 0.92 : 1.05;

  // Offense Lv1+: Twin Wing Plasma Pods
  if ((levels.plasma_overclock || 0) >= 1) {
    const podGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.72, 12);
    podGeo.rotateX(Math.PI / 2);
    const tipGeo = new THREE.ConeGeometry(0.09, 0.26, 10);
    tipGeo.rotateX(-Math.PI / 2);
    [-1, 1].forEach((side) => {
      const pod = new THREE.Mesh(podGeo, frameMat);
      pod.position.set(side * wingSpread, yOffset + 0.08, 0.15);
      const tip = new THREE.Mesh(tipGeo, glowCyanMat);
      tip.position.set(side * wingSpread, yOffset + 0.08, -0.32);
      modGroup.add(pod, tip);
    });
  }

  // Offense Lv2+: Dorsal Arc Coil
  if ((levels.emp_capacitor || 0) >= 1) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 24), glowCyanMat);
    coil.position.set(0, yOffset + 0.44, -0.45);
    coil.rotation.x = Math.PI / 2;
    modGroup.add(coil);
  }

  // Offense Lv3+: Forward Ion Spear Emitter
  if ((levels.titan_breaker || 0) >= 1) {
    const spear = new THREE.Mesh(createRoundedBoxGeometry(0.12, 0.1, 0.75, 2, 0.03), glowCyanMat);
    spear.position.set(0, yOffset + 0.06, chassis === 'vanguard-mech' ? 0.95 : -1.55);
    modGroup.add(spear);
  }

  // Chrono Lv1+: Spinning Chrono Gyro Ring
  if ((levels.chrono_catalyst || 0) >= 1) {
    const gyro = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.038, 10, 32), glowAmberMat);
    gyro.name = 'chronoGyroRing';
    gyro.position.set(0, yOffset + 0.16, -0.95);
    modGroup.add(gyro);
  }

  // Chrono Lv2+: Auxiliary Vector Thrusters
  if ((levels.vector_thrusters || 0) >= 1) {
    const boostGeo = new THREE.ConeGeometry(0.11, 0.44, 10);
    boostGeo.rotateX(Math.PI / 2);
    [-1, 1].forEach((side) => {
      const aux = new THREE.Mesh(boostGeo, glowAmberMat);
      aux.position.set(side * (wingSpread * 0.68), yOffset + 0.04, -1.25);
      modGroup.add(aux);
    });
  }

  // Chrono Lv3+: Aero Holo Stabilizers
  if ((levels.hyper_combo || 0) >= 1) {
    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(createRoundedBoxGeometry(0.06, 0.44, 0.48, 2, 0.02), glowAmberMat);
      fin.position.set(side * (wingSpread * 0.85), yOffset + 0.3, -0.78);
      fin.rotation.z = side * -0.28;
      modGroup.add(fin);
    });
  }

  // Bastion Lv1+: Orbital Aegis Plates
  if ((levels.aegis_plating || 0) >= 1) {
    const plateCount = Math.min(4, 1 + (levels.aegis_plating || 0));
    const plateGeo = createRoundedBoxGeometry(0.12, 0.42, 0.56, 2, 0.04);
    for (let i = 0; i < plateCount; i++) {
      const ang = (i / plateCount) * Math.PI * 2;
      const plate = new THREE.Mesh(plateGeo, glowVioletMat);
      plate.position.set(Math.cos(ang) * (wingSpread + 0.24), yOffset + 0.18, Math.sin(ang) * 0.9);
      plate.rotation.y = -ang;
      modGroup.add(plate);
    }
  }

  // Bastion Lv2+: Halo Sensor Array
  if ((levels.phase_graze || 0) >= 1) {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.022, 8, 36), glowVioletMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.12, 0);
    modGroup.add(halo);
  }

  group.add(modGroup);
  return modGroup;
}

/**
 * Skins a composite 3D hero/vehicle/ship group with the player's active Hangar 3D finish
 * and mounts active Skill Tree hardware modules without disturbing transparent glass canopies.
 */
export function applyHangarLoadoutToGroup(
  group: THREE.Object3D,
  profile?: PlayerProfile | null
): ResolvedHangarVisuals {
  const v = getResolvedHangarVisuals(profile);
  let skinnedPrimaryCount = 0;

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        // Leave transparent glass canopies untouched
        if (mat.transparent && (mat.transmission > 0.1 || mat.opacity < 0.94)) {
          continue;
        }
        mat.color.setHex(v.primaryNum);
        mat.metalness = v.metalness;
        mat.roughness = v.roughness;
        mat.clearcoat = v.clearcoat;
        mat.clearcoatRoughness = v.clearcoatRoughness;
        if (v.emissiveIntensity > 0.3) {
          mat.emissive.setHex(v.accentNum);
          mat.emissiveIntensity = Math.min(0.26, v.emissiveIntensity * 0.42);
        }
        mat.needsUpdate = true;
        skinnedPrimaryCount++;
      } else if (mat instanceof THREE.MeshStandardMaterial) {
        // Retint luminous accent strips / thrusters to the Hangar accent color
        if (mat.emissiveIntensity >= 0.85 && !mat.transparent) {
          mat.color.setHex(v.accentNum);
          mat.emissive.setHex(v.accentNum);
          mat.needsUpdate = true;
        }
      }
    }
  });

  // Fallback: if a group used only MeshStandardMaterial without MeshPhysicalMaterial, tint its primary non-dark mesh
  if (skinnedPrimaryCount === 0) {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
      if (!mesh.material.transparent && mesh.material.emissiveIntensity < 0.5 && mesh.material.metalness >= 0.35) {
        mesh.material.color.setHex(v.primaryNum);
        mesh.material.metalness = Math.min(0.92, v.metalness);
        mesh.material.roughness = v.roughness;
        mesh.material.needsUpdate = true;
      }
    });
  }

  attachSkillModulesToGroup(group, profile);

  return v;
}

/**
 * Lightweight Active Skill Event Bus connecting ThreeStageController / HUD / keyboard [Q]
 * directly to any mounted 3D game loop.
 */
type SkillListener = (event: ActiveSkillTriggerEvent) => void;

class ActiveSkillEventBus {
  private listeners = new Set<SkillListener>();
  private lastEvent: ActiveSkillTriggerEvent | null = null;

  public subscribe(listener: SkillListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(event: ActiveSkillTriggerEvent): void {
    this.lastEvent = event;
    this.listeners.forEach((fn) => {
      try {
        fn(event);
      } catch {}
    });
  }

  public getLastEvent(): ActiveSkillTriggerEvent | null {
    return this.lastEvent;
  }

  public clear(): void {
    this.lastEvent = null;
  }
}

export const activeSkillBus = new ActiveSkillEventBus();

/**
 * Builds a sleek translucent 3D Holographic Ghost mesh for Ghost Race & Live Rival display.
 */
export function buildHolographicGhost3D(
  kind: 'car' | 'ship' | 'runner' = 'car',
  accentHex = 0x38bdf8
): {
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const coreMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.34,
    roughness: 0.2,
    metalness: 0.4,
    depthWrite: false,
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    wireframe: true,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  if (kind === 'car') {
    const bodyGeo = createRoundedBoxGeometry(1.5, 0.46, 3.1, 2, 0.14);
    const body = new THREE.Mesh(bodyGeo, coreMat);
    body.position.y = 0.42;
    const bodyWire = new THREE.Mesh(bodyGeo, wireMat);
    bodyWire.position.y = 0.42;
    const cabinGeo = createRoundedBoxGeometry(1.12, 0.34, 1.38, 2, 0.12);
    const cabin = new THREE.Mesh(cabinGeo, coreMat);
    cabin.position.set(0, 0.74, -0.1);
    const wing = new THREE.Mesh(createRoundedBoxGeometry(1.56, 0.08, 0.34, 2, 0.02), coreMat);
    wing.position.set(0, 0.84, 1.32);
    group.add(body, bodyWire, cabin, wing);
  } else if (kind === 'ship') {
    const hullGeo = createRoundedBoxGeometry(0.95, 0.34, 2.2, 2, 0.1);
    const hull = new THREE.Mesh(hullGeo, coreMat);
    hull.position.y = 0.55;
    const hullWire = new THREE.Mesh(hullGeo, wireMat);
    hullWire.position.y = 0.55;
    const wings = new THREE.Mesh(createRoundedBoxGeometry(3.0, 0.08, 0.82, 2, 0.03), coreMat);
    wings.position.set(0, 0.5, 0.28);
    group.add(hull, hullWire, wings);
  } else {
    const torsoGeo = new THREE.CapsuleGeometry(0.32, 0.75, 6, 12);
    const torso = new THREE.Mesh(torsoGeo, coreMat);
    torso.position.y = 0.95;
    const torsoWire = new THREE.Mesh(torsoGeo, wireMat);
    torsoWire.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), coreMat);
    head.position.y = 1.62;
    group.add(torso, torsoWire, head);
  }

  // Holographic base ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.12, 28),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  return { group, ring, coreMat };
}

export interface SampledGhostPose {
  active: boolean;
  x: number;
  y: number;
  score: number;
  progress: number;
}

/**
 * Smoothly interpolates a recorded GhostRunData at elapsedMs (zero allocations for callers
 * when reading coordinates).
 */
export function sampleGhostTransformAtTime(
  ghost: GhostRunData | null | undefined,
  elapsedMs: number
): SampledGhostPose {
  if (!ghost || !ghost.points || ghost.points.length === 0) {
    return { active: false, x: 0, y: 0, score: 0, progress: 0 };
  }

  const pts = ghost.points;
  const clampedT = Math.max(0, elapsedMs);
  const totalDuration = Math.max(1, ghost.durationMs || pts[pts.length - 1].t || 1);
  const progress = Math.min(1, clampedT / totalDuration);

  if (clampedT <= pts[0].t) {
    return {
      active: true,
      x: pts[0].x ?? 0,
      y: pts[0].y ?? 0,
      score: pts[0].s ?? 0,
      progress,
    };
  }

  const last = pts[pts.length - 1];
  if (clampedT >= last.t) {
    return {
      active: true,
      x: last.x ?? 0,
      y: last.y ?? 0,
      score: last.s ?? ghost.score,
      progress: 1,
    };
  }

  // Binary search for surrounding keyframes
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t <= clampedT) lo = mid;
    else hi = mid;
  }

  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1, b.t - a.t);
  const alpha = Math.max(0, Math.min(1, (clampedT - a.t) / span));

  const ax = a.x ?? 0;
  const bx = b.x ?? ax;
  const ay = a.y ?? 0;
  const by = b.y ?? ay;
  const as = a.s ?? 0;
  const bs = b.s ?? as;

  return {
    active: true,
    x: ax + (bx - ax) * alpha,
    y: ay + (by - ay) * alpha,
    score: Math.round(as + (bs - as) * alpha),
    progress,
  };
}

/**
 * Shared Dynamic Wave & Boss Escalation Director for cross-genre 3D games.
 */
export interface WaveAdvanceResult {
  advanced: boolean;
  wave: number;
  isBossWave: boolean;
  label: string;
}

export class WaveDirector3D {
  private wave = 1;
  private progress = 0;
  private targetPerWave: number;
  private readonly bossEveryNWaves: number;

  constructor(initialTarget = 8, bossEveryNWaves = 3) {
    this.targetPerWave = Math.max(3, initialTarget);
    this.bossEveryNWaves = Math.max(2, bossEveryNWaves);
  }

  public reset(initialTarget?: number): void {
    this.wave = 1;
    this.progress = 0;
    if (typeof initialTarget === 'number') {
      this.targetPerWave = Math.max(3, initialTarget);
    }
  }

  public getWave(): number {
    return this.wave;
  }

  public isBossWave(): boolean {
    return this.wave > 0 && this.wave % this.bossEveryNWaves === 0;
  }

  public getProgressRatio(): number {
    return Math.min(1, this.progress / Math.max(1, this.targetPerWave));
  }

  public recordProgress(amount = 1): WaveAdvanceResult {
    this.progress += Math.max(0, amount);
    if (this.progress >= this.targetPerWave) {
      this.progress = 0;
      this.wave += 1;
      this.targetPerWave = Math.min(36, Math.round(this.targetPerWave + 3));
      const boss = this.isBossWave();
      return {
        advanced: true,
        wave: this.wave,
        isBossWave: boss,
        label: boss ? `WAVE ${this.wave} · BOSS ALERT!` : `WAVE ${this.wave}`,
      };
    }
    return {
      advanced: false,
      wave: this.wave,
      isBossWave: this.isBossWave(),
      label: `WAVE ${this.wave}`,
    };
  }
}
