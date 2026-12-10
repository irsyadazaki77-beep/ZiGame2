import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk/audioController';
import { ObjectPool } from '../../sdk/objectPool';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  buildCyberActionHero3D,
  triggerMeshHitFlash
} from '../../utils/threeStage';
import {
  computeFairRadius,
  sweptCircleHit2D,
  computePredictiveIntercept
} from '../../utils/gameLogic3D';
import { buildContactShadowPlane3D, createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals, WaveDirector3D } from '../../utils/hangarRuntime3D';
import { gameFx } from '../../utils/gameFx';
import { Shield, Sword, Sparkles, Heart } from 'lucide-react';

interface VoidMonster3D {
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  speed: number;
  type: 'swarmer' | 'brute' | 'voidlord';
  radius: number;
  xpValue: number;
}

interface VoidBolt3D {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  damage: number;
}

interface XpGem3D {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  value: number;
}

const ARENA_BOUND = 15.5;

function buildVoidMonsterMesh(type: VoidMonster3D['type']): THREE.Group {
  const g = new THREE.Group();
  const color = type === 'voidlord' ? 0xf43f5e : type === 'brute' ? 0xa855f7 : 0x8b5cf6;
  const scale = type === 'voidlord' ? 1.55 : type === 'brute' ? 1.15 : 0.72;

  g.add(buildContactShadowPlane3D(1.05 * scale, 1.05 * scale, 0.45));

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.25,
    metalness: 0.72,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.45
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b4b,
    roughness: 0.45,
    metalness: 0.85
  });

  // 1. Core Carapace
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48 * scale, 0), bodyMat);
  core.position.y = 0.55 * scale;
  core.castShadow = true;
  g.add(core);

  // 2. Glowing Void Eye
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 10, 10), eyeMat);
  eye.position.set(0, 0.62 * scale, 0.38 * scale);
  g.add(eye);

  // 3 & 4. Shoulder Spikes
  const spikeGeo = new THREE.ConeGeometry(0.16 * scale, 0.55 * scale, 6);
  const spikeL = new THREE.Mesh(spikeGeo, spikeMat);
  spikeL.position.set(-0.42 * scale, 0.85 * scale, 0);
  spikeL.rotation.z = 0.45;
  const spikeR = spikeL.clone();
  spikeR.position.x = 0.42 * scale;
  spikeR.rotation.z = -0.45;
  g.add(spikeL, spikeR);

  return g;
}

export default function VoidSurvivorGame({
  onGameOver,
  onScoreUpdate,
  highScore
}: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<ThreeStageController | null>(null);

  const {
    gameState,
    score,
    addScore,
    startWithCountdown,
    countdown,
    triggerGameOver,
    scoreRef,
    director,
    recordMistake
  } = useGameEngine({
    gameId: 'void-survivor',
    onGameOver,
    onScoreUpdate
  });

  const [hp, setHp] = useState(100);
  const [level, setLevel] = useState(1);
  const [bladeCount, setBladeCount] = useState(2);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const heroStateRef = useRef({
    x: 0,
    z: 0,
    hp: 100,
    maxHp: 100,
    xp: 0,
    nextXp: 50,
    level: 1,
    speed: 7.2,
    bladeCount: 2,
    boltCooldown: 0,
    fireRate: 0.45,
    damage: 1,
    invuln: 0,
    spawnTimer: 0
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const waveDirectorRef = useRef(new WaveDirector3D(10, 3));
  const monsterPoolsRef = useRef<Record<VoidMonster3D['type'], ObjectPool<VoidMonster3D>> | null>(null);
  const boltPoolRef = useRef<ObjectPool<VoidBolt3D> | null>(null);
  const gemPoolRef = useRef<ObjectPool<XpGem3D> | null>(null);
  const bladesGroupRef = useRef<THREE.Group | null>(null);

  const rebuildOrbitBlades = useCallback((count: number) => {
    const g = bladesGroupRef.current;
    if (!g) return;
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
    const hangar = getResolvedHangarVisuals();
    const bladeMat = new THREE.MeshPhysicalMaterial({
      color: hangar.accentNum,
      emissive: hangar.trailNum,
      emissiveIntensity: 1.15,
      roughness: 0.14,
      metalness: 0.78,
      clearcoat: 0.9,
    });
    const bladeGeo = createRoundedBoxGeometry(0.18, 0.08, 0.92, 2, 0.025);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.set(Math.cos(angle) * 2.2, 0.65, Math.sin(angle) * 2.2);
      blade.rotation.y = -angle;
      g.add(blade);
    }
  }, []);

  const handleStart = useCallback(() => {
    if (monsterPoolsRef.current) {
      monsterPoolsRef.current.swarmer.releaseAll();
      monsterPoolsRef.current.brute.releaseAll();
      monsterPoolsRef.current.voidlord.releaseAll();
    }
    boltPoolRef.current?.releaseAll();
    gemPoolRef.current?.releaseAll();

    heroStateRef.current = {
      x: 0,
      z: 0,
      hp: 100,
      maxHp: 100,
      xp: 0,
      nextXp: 50,
      level: 1,
      speed: 7.2,
      bladeCount: 2,
      boltCooldown: 0,
      fireRate: 0.42,
      damage: 1,
      invuln: 0,
      spawnTimer: 0.5
    };
    waveDirectorRef.current.reset(10);
    setHp(100);
    setLevel(1);
    setBladeCount(2);
    rebuildOrbitBlades(2);
    startWithCountdown();
  }, [rebuildOrbitBlades, startWithCountdown]);

  const handleSelectPreset = useCallback((preset: CameraPreset3D) => {
    setCameraPreset(preset);
    stageRef.current?.setCameraPreset(preset);
  }, []);

  const handleCycleQuality = useCallback(() => {
    setQuality((prev) => {
      const next: QualityLevel3D =
        prev === 'ultra' ? 'balanced' : prev === 'balanced' ? 'performance' : 'ultra';
      stageRef.current?.setQualityLevel(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') keysRef.current['arrowleft'] = true;
        if (action === 'RIGHT') keysRef.current['arrowright'] = true;
        if (action === 'UP') keysRef.current['arrowup'] = true;
        if (action === 'DOWN') keysRef.current['arrowdown'] = true;
      },
      onActionUp: (action) => {
        if (action === 'LEFT') keysRef.current['arrowleft'] = false;
        if (action === 'RIGHT') keysRef.current['arrowright'] = false;
        if (action === 'UP') keysRef.current['arrowup'] = false;
        if (action === 'DOWN') keysRef.current['arrowdown'] = false;
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      unsub();
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x090614,
        fogColor: 0x090614,
        fogDensity: 0.016,
        initialPreset: 'isometric',
        gridSize: 40,
        gridPrimaryColor: '#a855f7',
        gridSecondaryColor: '#0c081d',
        cameraPresets: {
          isometric: { position: [10.5, 13.5, 10.5], lookAt: [0, 0.4, 0], fov: 46 },
          chase: { position: [0, 8.5, 12.5], lookAt: [0, 0.5, 0], fov: 54 },
          diorama: { position: [0, 20.5, 2.0], lookAt: [0, 0, 0], fov: 48 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build 8-part Cyber Hero (auto-skinned with Hangar 3D loadout) + Sculpted Arena Monoliths
    const hangar = getResolvedHangarVisuals();
    const hero = buildCyberActionHero3D(hangar.primaryNum, hangar.accentNum);
    stage.scene.add(hero.group);

    // Sculpted obsidian perimeter monolith pillars for strong 3D spatial grounding
    const monolithGeo = createRoundedBoxGeometry(1.15, 3.6, 1.15, 2, 0.16);
    const monolithMat = new THREE.MeshPhysicalMaterial({
      color: 0x120f24,
      metalness: 0.72,
      roughness: 0.34,
      clearcoat: 0.65,
    });
    const runeGeo = createRoundedBoxGeometry(1.22, 0.18, 1.22, 2, 0.04);
    const runeMat = new THREE.MeshStandardMaterial({
      color: hangar.accentNum,
      emissive: hangar.accentNum,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(angle) * (ARENA_BOUND + 1.4);
      const pz = Math.sin(angle) * (ARENA_BOUND + 1.4);
      const pillar = new THREE.Mesh(monolithGeo, monolithMat);
      pillar.position.set(px, 1.8, pz);
      const rune = new THREE.Mesh(runeGeo, runeMat);
      rune.position.set(px, 2.85, pz);
      stage.scene.add(pillar, rune);
    }

    // Orbiting Plasma Blades Group
    const bladesGroup = new THREE.Group();
    stage.scene.add(bladesGroup);
    bladesGroupRef.current = bladesGroup;
    rebuildOrbitBlades(2);

    const boltGeo = new THREE.SphereGeometry(0.18, 10, 10);
    const boltMat = new THREE.MeshStandardMaterial({
      color: hangar.accentNum,
      emissive: hangar.trailNum,
      emissiveIntensity: 1.35
    });

    const gemGeo = new THREE.OctahedronGeometry(0.24, 0);
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.85
    });

    const boltPool = new ObjectPool<VoidBolt3D>(
      () => {
        const mesh = new THREE.Mesh(boltGeo, boltMat);
        mesh.visible = false;
        stage.scene.add(mesh);
        return { mesh, x: 0, z: 0, prevX: 0, prevZ: 0, vx: 0, vz: 0, damage: 1 };
      },
      (b) => {
        b.mesh.visible = false;
      },
      24
    );
    boltPoolRef.current = boltPool;

    const gemPool = new ObjectPool<XpGem3D>(
      () => {
        const mesh = new THREE.Mesh(gemGeo, gemMat);
        mesh.visible = false;
        stage.scene.add(mesh);
        return { mesh, x: 0, z: 0, value: 8 };
      },
      (gm) => {
        gm.mesh.visible = false;
      },
      24
    );
    gemPoolRef.current = gemPool;

    const createMonsterPool = (type: VoidMonster3D['type'], prewarm: number) =>
      new ObjectPool<VoidMonster3D>(
        () => {
          const mesh = buildVoidMonsterMesh(type);
          mesh.visible = false;
          stage.scene.add(mesh);
          return {
            mesh,
            x: 0,
            z: 0,
            vx: 0,
            vz: 0,
            hp: 1,
            maxHp: 1,
            speed: 3.6,
            type,
            radius: type === 'voidlord' ? 0.95 : type === 'brute' ? 0.72 : 0.52,
            xpValue: type === 'voidlord' ? 30 : type === 'brute' ? 15 : 8
          };
        },
        (m) => {
          m.mesh.visible = false;
        },
        prewarm
      );

    const monsterPools: Record<VoidMonster3D['type'], ObjectPool<VoidMonster3D>> = {
      swarmer: createMonsterPool('swarmer', 16),
      brute: createMonsterPool('brute', 8),
      voidlord: createMonsterPool('voidlord', 4)
    };
    monsterPoolsRef.current = monsterPools;
    const monsterPoolTypes: VoidMonster3D['type'][] = ['swarmer', 'brute', 'voidlord'];

    // Register Hangar Chassis-Bound Active Skill Handler (EMP / Chrono / Aegis)
    let chronoBarrageTimer = 0;
    stage.setOverdriveHandler(() => {
      const hs = heroStateRef.current;
      const skill = getResolvedHangarVisuals().skill;

      // Magnet-pull all active XP gems immediately on any Active Skill!
      for (const gm of gemPool.getActiveItems()) {
        gm.x = hs.x + (gm.x - hs.x) * 0.2;
        gm.z = hs.z + (gm.z - hs.z) * 0.2;
      }

      if (skill.id === 'aegis') {
        hs.hp = Math.min(hs.maxHp, hs.hp + 35);
        hs.invuln = Math.max(hs.invuln, skill.durationSec);
        setHp(hs.hp);
        stage.spawnFloatingText('AEGIS SANCTUARY +35 HP', hs.x, 2.0, hs.z, '#c084fc', { scale: 1.35 });
      } else if (skill.id === 'chrono') {
        chronoBarrageTimer = skill.durationSec;
        hs.hp = Math.min(hs.maxHp, hs.hp + 15);
        hs.invuln = Math.max(hs.invuln, 2.2);
        setHp(hs.hp);
        stage.spawnFloatingText('CHRONO BARRAGE 2x!', hs.x, 2.0, hs.z, '#fbbf24', { scale: 1.35 });
      } else {
        hs.hp = Math.min(hs.maxHp, hs.hp + 25);
        hs.invuln = Math.max(hs.invuln, 2.5);
        setHp(hs.hp);
        let cleared = 0;
        for (const t of monsterPoolTypes) {
          const pool = monsterPools[t];
          const items = pool.getActiveItems();
          for (let i = items.length - 1; i >= 0; i--) {
            const m = items[i];
            if (Math.hypot(m.x - hs.x, m.z - hs.z) < 12.0) {
              stage.debris.spawn(m.x, 0.7, m.z, 8, 0x22d3ee, 8.0);
              pool.release(i);
              cleared++;
            }
          }
        }
        const bonus = 180 + cleared * 30;
        addScore(bonus);
        stage.spawnFloatingText(`VOID EMP NOVA +${bonus}!`, hs.x, 2.0, hs.z, '#22d3ee', { scale: 1.35 });
      }
    });

    stage.startLoop((dt, elapsed) => {
      if (gameStateRef.current !== 'playing') return;

      const hs = heroStateRef.current;
      const keys = keysRef.current;

      let mx = 0;
      let mz = 0;
      if (keys['arrowleft'] || keys['a']) mx -= 1;
      if (keys['arrowright'] || keys['d']) mx += 1;
      if (keys['arrowup'] || keys['w']) mz -= 1;
      if (keys['arrowdown'] || keys['s']) mz += 1;

      if (mx !== 0 || mz !== 0) {
        const len = Math.hypot(mx, mz);
        mx /= len;
        mz /= len;
        hs.x = THREE.MathUtils.clamp(hs.x + mx * hs.speed * dt, -ARENA_BOUND, ARENA_BOUND);
        hs.z = THREE.MathUtils.clamp(hs.z + mz * hs.speed * dt, -ARENA_BOUND, ARENA_BOUND);
        hero.group.rotation.y = Math.atan2(mx, mz);
        const swing = Math.sin(elapsed * 14) * 0.45;
        hero.legL.rotation.x = swing;
        hero.legR.rotation.x = -swing;
        hero.armL.rotation.x = -swing * 0.7;
        hero.armR.rotation.x = swing * 0.7;
      } else {
        hero.legL.rotation.x = 0;
        hero.legR.rotation.x = 0;
      }

      hero.group.position.set(hs.x, 0, hs.z);
      bladesGroup.position.set(hs.x, 0, hs.z);
      bladesGroup.rotation.y = elapsed * 3.8;

      stage.setFollowTarget(hs.x, 0, hs.z, 0.75);

      if (hs.invuln > 0) hs.invuln -= dt;
      if (chronoBarrageTimer > 0) chronoBarrageTimer = Math.max(0, chronoBarrageTimer - dt);

      const totalActiveMonsters =
        monsterPools.swarmer.activeCount +
        monsterPools.brute.activeCount +
        monsterPools.voidlord.activeCount;

      // Auto-fire arcane bolt at nearest monster (Chrono doubles fire cadence!)
      hs.boltCooldown -= dt;
      if (hs.boltCooldown <= 0 && totalActiveMonsters > 0) {
        let nearest: VoidMonster3D | null = null;
        let minDist = Infinity;
        for (const t of monsterPoolTypes) {
          for (const m of monsterPools[t].getActiveItems()) {
            const d = Math.hypot(m.x - hs.x, m.z - hs.z);
            if (d < minDist) {
              minDist = d;
              nearest = m;
            }
          }
        }
        if (nearest && minDist < 16) {
          hs.boltCooldown = chronoBarrageTimer > 0 ? Math.max(0.1, hs.fireRate * 0.45) : hs.fireRate;
          const dx = nearest.x - hs.x;
          const lead = computePredictiveIntercept(
            hs.x,
            hs.z,
            nearest.x,
            nearest.z,
            nearest.vx,
            nearest.vz,
            17,
            0.85
          );
          const b = boltPool.acquire();
          b.x = hs.x;
          b.z = hs.z;
          b.prevX = hs.x;
          b.prevZ = hs.z;
          b.vx = lead.vx;
          b.vz = lead.vz;
          b.damage = hs.damage;
          b.mesh.position.set(hs.x, 0.75, hs.z);
          b.mesh.visible = true;
          audioController.playSpatialSfx('laser', Math.max(-0.9, Math.min(0.9, dx / 10)), 1.15);
        }
      }

      // Spawn Void Monsters around perimeter (adaptive smooth pacing)
      director.tick(dt);
      hs.spawnTimer -= dt;
      if (hs.spawnTimer <= 0 && totalActiveMonsters < 36) {
        hs.spawnTimer = director.getSpawnInterval(Math.max(0.32, 1.15 - hs.level * 0.06), 0.28);
        const angle = Math.random() * Math.PI * 2;
        const dist = 11 + Math.random() * 4;
        const sx = THREE.MathUtils.clamp(hs.x + Math.cos(angle) * dist, -ARENA_BOUND, ARENA_BOUND);
        const sz = THREE.MathUtils.clamp(hs.z + Math.sin(angle) * dist, -ARENA_BOUND, ARENA_BOUND);

        const r = Math.random();
        const type: VoidMonster3D['type'] =
          hs.level >= 3 && r < 0.12 ? 'voidlord' : hs.level >= 2 && r < 0.35 ? 'brute' : 'swarmer';

        const m = monsterPools[type].acquire();
        m.x = sx;
        m.z = sz;
        m.vx = 0;
        m.vz = 0;
        m.hp = type === 'voidlord' ? 6 + hs.level : type === 'brute' ? 3 : 1;
        m.maxHp = m.hp;
        m.speed = type === 'swarmer' ? 3.6 : type === 'brute' ? 2.5 : 2.1;
        m.mesh.position.set(sx, 0, sz);
        m.mesh.visible = true;
      }

      // Update Bolts
      const activeBolts = boltPool.getActiveItems();
      for (let i = activeBolts.length - 1; i >= 0; i--) {
        const b = activeBolts[i];
        b.prevX = b.x;
        b.prevZ = b.z;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.mesh.position.set(b.x, 0.75, b.z);
        if (Math.abs(b.x) > ARENA_BOUND + 4 || Math.abs(b.z) > ARENA_BOUND + 4) {
          boltPool.release(i);
        }
      }

      // Update Monsters & Collisions
      for (const t of monsterPoolTypes) {
        const pool = monsterPools[t];
        const activeList = pool.getActiveItems();
        for (let i = activeList.length - 1; i >= 0; i--) {
          const m = activeList[i];
          const dx = hs.x - m.x;
          const dz = hs.z - m.z;
          const dist = Math.max(0.01, Math.hypot(dx, dz));
          m.vx = (dx / dist) * m.speed;
          m.vz = (dz / dist) * m.speed;
          m.x += m.vx * dt;
          m.z += m.vz * dt;
          m.mesh.position.set(m.x, Math.abs(Math.sin(elapsed * 6 + i)) * 0.15, m.z);
          m.mesh.lookAt(hs.x, 0.5, hs.z);

          // Orbiting blades damage check
          if (Math.abs(dist - 2.2) < m.radius + 0.35) {
            m.hp -= dt * 4.5;
            stage.particles.burst(m.x, 0.65, m.z, 2, 0x22d3ee, 4);
          }

          // Swept Bolt hits (zero tunneling, generous player attack radius)
          const boltHitR = computeFairRadius(m.radius + 0.24, 'playerAttack');
          for (let j = activeBolts.length - 1; j >= 0; j--) {
            const b = activeBolts[j];
            if (sweptCircleHit2D(b.prevX, b.prevZ, b.x, b.z, m.x, m.z, boltHitR)) {
              const isCrit = b.damage >= 2;
              const displayDmg = Math.round(b.damage * 15);
              m.hp -= b.damage;
              boltPool.release(j);
              stage.particles.burst(m.x, 0.65, m.z, 7, 0xa855f7, 5.5);
              if (m.hp > 0) {
                triggerMeshHitFlash(m.mesh, 0.08, 0xffffff);
                stage.spawnFloatingText(
                  isCrit ? `CRIT -${displayDmg}` : `-${displayDmg}`,
                  m.x,
                  1.3,
                  m.z,
                  isCrit ? '#facc15' : '#e2e8f0',
                  { scale: isCrit ? 0.95 : 0.72, duration: 0.52, riseSpeed: 1.8 }
                );
              }
              if (m.hp <= 0) break;
            }
          }

          if (m.hp <= 0) {
            const mxPos = m.x;
            const mzPos = m.z;
            const xpVal = m.xpValue;
            const isLord = m.type === 'voidlord';
            pool.release(i);
            addScore(xpVal * 2);
            stage.particles.burst(mxPos, 0.65, mzPos, isLord ? 32 : 14, 0xc084fc, 7.5);
            stage.triggerShockwave(
              mxPos,
              0.08,
              mzPos,
              isLord ? 0xf59e0b : 0xa855f7,
              isLord ? 5.2 : 2.5,
              isLord ? 0.5 : 0.34
            );
            stage.spawnFloatingText(
              isLord ? `VOID LORD +${xpVal * 2}` : `+${xpVal * 2}`,
              mxPos,
              1.45,
              mzPos,
              isLord ? '#facc15' : '#c084fc',
              { scale: isLord ? 1.25 : 0.82 }
            );
            const relPan = Math.max(-0.9, Math.min(0.9, (mxPos - hs.x) / 10));
            if (isLord) {
              stage.triggerImpactJuice({
                x: mxPos,
                y: 0.65,
                z: mzPos,
                colorHex: 0xf59e0b,
                hitStopSec: 0.055,
                trauma: 0.52,
                chromatic: 0.75,
                fovKick: 4,
                shockwaveRadius: 5.2
              });
              audioController.playSpatialSfx('explosion', relPan, 0.8);
            } else {
              stage.triggerTrauma(0.16);
              audioController.playSpatialSfx('explosion', relPan, 1.1);
            }

            const gem = gemPool.acquire();
            gem.x = mxPos;
            gem.z = mzPos;
            gem.value = xpVal;
            gem.mesh.position.set(mxPos, 0.35, mzPos);
            gem.mesh.visible = true;

            const waveAdv = waveDirectorRef.current.recordProgress(isLord ? 3 : 1);
            if (waveAdv.advanced && waveAdv.isBossWave) {
              const monarch = monsterPools.voidlord.acquire();
              const ang = Math.random() * Math.PI * 2;
              monarch.x = THREE.MathUtils.clamp(hs.x + Math.cos(ang) * 11.5, -ARENA_BOUND, ARENA_BOUND);
              monarch.z = THREE.MathUtils.clamp(hs.z + Math.sin(ang) * 11.5, -ARENA_BOUND, ARENA_BOUND);
              monarch.hp = 14 + hs.level * 3;
              monarch.maxHp = monarch.hp;
              monarch.speed = 2.6;
              monarch.xpValue = 65;
              monarch.mesh.scale.setScalar(1.45);
              monarch.mesh.position.set(monarch.x, 0, monarch.z);
              monarch.mesh.visible = true;
              stage.spawnFloatingText(`VOID MONARCH · WAVE ${waveAdv.wave}`, hs.x, 2.3, hs.z, '#fb7185', { scale: 1.4 });
              audioController.setBgmIntensity('critical');
            }
            continue;
          }

          // Fair hero contact damage
          if (dist < computeFairRadius(m.radius + 0.48, 'playerHurtbox') && hs.invuln <= 0) {
            recordMistake();
            const dmgTaken = m.type === 'voidlord' ? 20 : 12;
            hs.hp = Math.max(0, hs.hp - dmgTaken);
            setHp(hs.hp);
            hs.invuln = 0.72;
            stage.triggerImpactJuice({
              x: hs.x,
              y: 0.8,
              z: hs.z,
              colorHex: 0xef4444,
              hitStopSec: 0.042,
              trauma: 0.55,
              chromatic: 0.78,
              fovKick: -3,
              shockwaveRadius: 3.2
            });
            stage.particles.burst(hs.x, 0.8, hs.z, 20, 0xef4444, 7);
            stage.spawnFloatingText(`-${dmgTaken} HP`, hs.x, 1.7, hs.z, '#f43f5e', { scale: 1.05 });
            gameFx.triggerImpact('damage');
            audioController.syncIntensityFromGameplay(hs.level, hs.hp <= 35);
            if (hs.hp <= 0) {
              audioController.playGameOver();
              triggerGameOver(scoreRef.current);
              return;
            }
            audioController.playSpatialSfx('hit', 0, 0.82);
          }
        }
      }

      // Collect XP Gems
      const activeGems = gemPool.getActiveItems();
      for (let i = activeGems.length - 1; i >= 0; i--) {
        const gm = activeGems[i];
        gm.mesh.rotation.y += dt * 3;
        const d = Math.hypot(hs.x - gm.x, hs.z - gm.z);
        if (d < 3.5) {
          gm.x = THREE.MathUtils.damp(gm.x, hs.x, 9, dt);
          gm.z = THREE.MathUtils.damp(gm.z, hs.z, 9, dt);
          gm.mesh.position.set(gm.x, 0.35, gm.z);
        }
        if (d < 0.75) {
          const val = gm.value;
          gemPool.release(i);
          hs.xp += val;
          addScore(val);
          audioController.playScore();
          if (hs.xp >= hs.nextXp) {
            hs.xp -= hs.nextXp;
            hs.level += 1;
            hs.nextXp = Math.floor(hs.nextXp * 1.35);
            hs.bladeCount = Math.min(6, hs.bladeCount + 1);
            hs.fireRate = Math.max(0.16, hs.fireRate * 0.9);
            hs.hp = Math.min(hs.maxHp, hs.hp + 25);
            setLevel(hs.level);
            setBladeCount(hs.bladeCount);
            setHp(hs.hp);
            rebuildOrbitBlades(hs.bladeCount);
            stage.particles.burst(hs.x, 1.0, hs.z, 36, 0x22d3ee, 9);
            stage.triggerImpactJuice({
              x: hs.x,
              y: 0.9,
              z: hs.z,
              colorHex: 0x22d3ee,
              hitStopSec: 0.045,
              trauma: 0.38,
              chromatic: 0.55,
              fovKick: 5,
              shockwaveRadius: 6.2
            });
            stage.spawnFloatingText(`LEVEL ${hs.level}!`, hs.x, 2.0, hs.z, '#22d3ee', { scale: 1.35 });
            gameFx.triggerImpact('powerup');
            audioController.playSpatialSfx('powerup', 0, 1.15);
            audioController.syncIntensityFromGameplay(hs.level * 2, hs.level >= 4);
          }
        }
      }
    });

    return () => {
      monsterPools.swarmer.releaseAll();
      monsterPools.brute.releaseAll();
      monsterPools.voidlord.releaseAll();
      boltPool.releaseAll();
      gemPool.releaseAll();
      monsterPoolsRef.current = null;
      boltPoolRef.current = null;
      gemPoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, rebuildOrbitBlades, recordMistake, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-purple-500/20">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 max-w-[calc(100%-8.5rem)]">
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-purple-400">
            <Sparkles className="w-3.5 h-3.5" /> LVL {level}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 text-cyan-400 font-medium">
            <Sword className="w-3.5 h-3.5" /> {bladeCount} PEDANG
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 text-emerald-400 font-semibold">
            <Heart className="w-3.5 h-3.5" /> {hp}% HP
          </span>
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        presetLabels={{
          isometric: 'Isometric 3D',
          chase: 'Third-Person 3D',
          diorama: 'Top Arena 3D'
        }}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Shield className="w-3 h-3 text-purple-400" /> WASD / Panah: Bertahan & Kumpulkan Kristal XP
          </span>
        }
      />

      <GameOverlay
        gameState={gameState}
        score={score}
        highScore={highScore}
        countdown={countdown}
        onStart={handleStart}
        onRestart={handleStart}
        title="Void Survivor 3D"
        description="Bertahan hidup di arena 3D melawan gelombang entitas Void dengan pedang orbit plasma dan meriam otomatis!"
        themeColor="purple"
      />
    </div>
  );
}
