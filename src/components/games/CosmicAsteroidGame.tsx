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
  buildStarfighter3D,
  MotionRibbonPool3D
} from '../../utils/threeStage';
import {
  computeFairRadius,
  sweptCircleHit2D,
  checkNearMissGraze
} from '../../utils/gameLogic3D';
import { buildContactShadowPlane3D } from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { Flame, Compass, Sparkles } from 'lucide-react';

interface Asteroid3D {
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  sizeTier: 3 | 2 | 1; // 3=Large, 2=Medium, 1=Small
  radius: number;
  grazed: boolean;
  rotVel: THREE.Vector3;
}

interface PlasmaShot3D {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  wrapped: boolean;
  vx: number;
  vz: number;
  life: number;
}

const WRAP_X = 11.5;
const WRAP_Z = 8.5;

function buildAsteroidGroup3D(sizeTier: 3 | 2 | 1): THREE.Group {
  const g = new THREE.Group();
  const radius = sizeTier === 3 ? 1.35 : sizeTier === 2 ? 0.82 : 0.45;
  const rockMat = new THREE.MeshPhysicalMaterial({
    color: sizeTier === 3 ? 0x475569 : sizeTier === 2 ? 0x64748b : 0x94a3b8,
    roughness: 0.62,
    metalness: 0.38,
    clearcoat: 0.45,
    clearcoatRoughness: 0.35,
    flatShading: true
  });
  const veinMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.75,
    wireframe: true,
    roughness: 0.2
  });

  // 1. Primary Cratered Core
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 1), rockMat);
  core.castShadow = true;
  g.add(core);

  // 2. Secondary Sub-Boulder Lobe
  const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.65, 0), rockMat);
  lobe.position.set(radius * 0.45, radius * 0.2, 0);
  g.add(lobe);

  // 3. Glowing Mineral Vein Cage
  const cage = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 1.02, 0), veinMat);
  g.add(cage);

  return g;
}

export default function CosmicAsteroidGame({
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
    recordGraze,
    recordMistake
  } = useGameEngine({
    gameId: 'cosmic-asteroid',
    onGameOver,
    onScoreUpdate
  });

  const [lives, setLives] = useState(3);
  const [sector, setSector] = useState(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('diorama');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const shipStateRef = useRef({
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    angle: 0,
    lives: 3,
    sector: 1,
    invuln: 0,
    fireCooldown: 0
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const asteroidPoolsRef = useRef<Record<1 | 2 | 3, ObjectPool<Asteroid3D>> | null>(null);
  const shotPoolRef = useRef<ObjectPool<PlasmaShot3D> | null>(null);
  const spawnSectorRef = useRef<(sec: number) => void>(() => {});

  const handleStart = useCallback(() => {
    if (asteroidPoolsRef.current) {
      asteroidPoolsRef.current[1].releaseAll();
      asteroidPoolsRef.current[2].releaseAll();
      asteroidPoolsRef.current[3].releaseAll();
    }
    shotPoolRef.current?.releaseAll();
    shipStateRef.current = {
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      angle: 0,
      lives: 3,
      sector: 1,
      invuln: 2.0,
      fireCooldown: 0
    };
    setLives(3);
    setSector(1);
    stageRef.current?.resetStyleRank();
    spawnSectorRef.current(1);
    startWithCountdown();
  }, [startWithCountdown]);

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
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') keysRef.current['arrowleft'] = true;
        if (action === 'RIGHT') keysRef.current['arrowright'] = true;
        if (action === 'UP') keysRef.current['arrowup'] = true;
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') keysRef.current['Space'] = true;
      },
      onActionUp: (action) => {
        if (action === 'LEFT') keysRef.current['arrowleft'] = false;
        if (action === 'RIGHT') keysRef.current['arrowright'] = false;
        if (action === 'UP') keysRef.current['arrowup'] = false;
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') keysRef.current['Space'] = false;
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
        backgroundColor: 0x040711,
        fogColor: 0x040711,
        fogDensity: 0.014,
        initialPreset: 'diorama',
        gridPrimaryColor: '#06b6d4',
        gridSecondaryColor: '#070c18',
        bloom: {
          enabled: true,
          strength: 0.56,
          radius: 0.42,
          threshold: 0.78
        },
        cameraPresets: {
          diorama: { position: [0, 19.5, 2.2], lookAt: [0, 0, 0], fov: 48 },
          isometric: { position: [10.5, 14.5, 10.5], lookAt: [0, 0, 0], fov: 46 },
          chase: { position: [0, 9.5, 13.5], lookAt: [0, 0, 0], fov: 54 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Deep-space InstancedMesh starfield beneath cyber plane
    const starCount = 150;
    const starInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.7,
        roughness: 0.2
      }),
      starCount
    );
    const starDummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      starDummy.position.set(
        (Math.random() - 0.5) * 44,
        -1.5 - Math.random() * 8,
        (Math.random() - 0.5) * 34
      );
      starDummy.scale.setScalar(0.6 + Math.random() * 1.1);
      starDummy.updateMatrix();
      starInst.setMatrixAt(i, starDummy.matrix);
    }
    starInst.instanceMatrix.needsUpdate = true;
    stage.scene.add(starInst);

    const hangar = getResolvedHangarVisuals();
    const ship = buildStarfighter3D(hangar.primaryNum, hangar.accentNum, stage.isSoftwareGl);
    // HDR glowing engine core tinted with Hangar trail color
    const flameMat = new THREE.MeshStandardMaterial({
      color: hangar.trailNum,
      emissive: hangar.trailNum,
      emissiveIntensity: 2.35,
      roughness: 0.1
    });
    ship.thrusterL.material = flameMat;
    ship.thrusterR.material = flameMat;
    ship.group.add(buildContactShadowPlane3D(2.1, 2.5, 0.42));
    ship.group.position.set(0, 0.7, 0);
    stage.scene.add(ship.group);

    // AA Plasma Ion Ribbon Trail matching Hangar 3D trail
    const ionRibbon = new MotionRibbonPool3D(stage.scene, {
      segments: stage.isSoftwareGl ? 10 : 18,
      radius: 0.18,
      decayRate: 4.5,
      color: hangar.trailNum,
    });

    const shotGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const shotMat = new THREE.MeshStandardMaterial({
      color: hangar.accentNum,
      emissive: hangar.accentNum,
      emissiveIntensity: 2.35,
      roughness: 0.1
    });

    const shotPool = new ObjectPool<PlasmaShot3D>(
      () => {
        const mesh = new THREE.Mesh(shotGeo, shotMat);
        mesh.visible = false;
        stage.scene.add(mesh);
        return { mesh, x: 0, z: 0, prevX: 0, prevZ: 0, wrapped: false, vx: 0, vz: 0, life: 1.1 };
      },
      (sh) => {
        sh.mesh.visible = false;
      },
      18
    );
    shotPoolRef.current = shotPool;

    const createAsteroidPool = (tier: 3 | 2 | 1, prewarm: number) =>
      new ObjectPool<Asteroid3D>(
        () => {
          const mesh = buildAsteroidGroup3D(tier);
          mesh.visible = false;
          stage.scene.add(mesh);
          return {
            mesh,
            x: 0,
            z: 0,
            vx: 0,
            vz: 0,
            sizeTier: tier,
            radius: tier === 3 ? 1.3 : tier === 2 ? 0.8 : 0.45,
            grazed: false,
            rotVel: new THREE.Vector3(0, 0, 0)
          };
        },
        (a) => {
          a.mesh.visible = false;
          a.grazed = false;
        },
        prewarm
      );

    const asteroidPools: Record<1 | 2 | 3, ObjectPool<Asteroid3D>> = {
      3: createAsteroidPool(3, 8),
      2: createAsteroidPool(2, 12),
      1: createAsteroidPool(1, 16)
    };
    asteroidPoolsRef.current = asteroidPools;
    const asteroidTiers: (3 | 2 | 1)[] = [3, 2, 1];

    const spawnAsteroid = (x: number, z: number, tier: 3 | 2 | 1) => {
      const a = asteroidPools[tier].acquire();
      const angle = Math.random() * Math.PI * 2;
      const spd = (4 - tier) * 1.85 + Math.random() * 1.5;
      a.x = x;
      a.z = z;
      a.vx = Math.cos(angle) * spd;
      a.vz = Math.sin(angle) * spd;
      a.rotVel.set(
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5
      );
      a.mesh.position.set(x, 0.7, z);
      a.mesh.visible = true;
    };

    spawnSectorRef.current = (sec: number) => {
      const count = 4 + sec;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const ax = Math.cos(angle) * 7.5;
        const az = Math.sin(angle) * 5.8;
        spawnAsteroid(ax, az, 3);
      }
      // Every 3rd sector spawns a towering Crystal Monolith Core cluster!
      if (sec > 0 && sec % 3 === 0) {
        const bossRock = asteroidPools[3].acquire();
        bossRock.x = 0;
        bossRock.z = -6.8;
        bossRock.vx = 1.6;
        bossRock.vz = 1.1;
        bossRock.radius = 1.85;
        bossRock.mesh.scale.setScalar(1.45);
        bossRock.mesh.position.set(bossRock.x, 0.75, bossRock.z);
        bossRock.mesh.visible = true;
        stage.spawnFloatingText(`SEKTOR ${sec} · CRYSTAL MONOLITH!`, 0, 2.1, -3, '#fbbf24', { scale: 1.4 });
      }
    };

    let thrustParticleAcc = 0;
    let ribbonAcc = 0;
    let chronoTriShotTimer = 0;

    // Register Hangar Chassis-Bound Active Skill Handler (EMP / Chrono / Aegis)
    stage.setOverdriveHandler(() => {
      const s = shipStateRef.current;
      const skill = getResolvedHangarVisuals().skill;

      if (skill.id === 'aegis') {
        s.invuln = Math.max(s.invuln, skill.durationSec);
        stage.triggerShockwave(s.x, 0.5, s.z, 0xa855f7, 7.5, 0.55);
        stage.spawnFloatingText('AEGIS DOME 5.5s!', s.x, 1.8, s.z, '#c084fc', { scale: 1.35 });
      } else if (skill.id === 'chrono') {
        chronoTriShotTimer = skill.durationSec;
        s.invuln = Math.max(s.invuln, 2.2);
        stage.spawnFloatingText('CHRONO TRI-PLASMA 2x!', s.x, 1.8, s.z, '#fbbf24', { scale: 1.35 });
      } else {
        s.invuln = Math.max(s.invuln, 3.2);
        let cleared = 0;
        for (const tier of asteroidTiers) {
          const pool = asteroidPools[tier];
          const items = pool.getActiveItems();
          for (let i = items.length - 1; i >= 0; i--) {
            const a = items[i];
            if (Math.hypot(a.x - s.x, a.z - s.z) < 10.5) {
              stage.debris.spawn(a.x, 0.7, a.z, 10, 0x22d3ee, 9.0);
              stage.particles.burst(a.x, 0.7, a.z, 14, 0xfacc15, 8);
              a.mesh.scale.setScalar(1);
              pool.release(i);
              cleared++;
            }
          }
        }
        const bonus = 240 + cleared * 50;
        addScore(bonus);
        stage.spawnFloatingText(`ION SUPERNOVA +${bonus}!`, s.x, 1.8, s.z, '#22d3ee', { scale: 1.35 });
      }
    });

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      if (gameStateRef.current !== 'playing') return;

      const s = shipStateRef.current;
      const keys = keysRef.current;

      if (keys['arrowleft'] || keys['a']) s.angle += 4.2 * dt;
      if (keys['arrowright'] || keys['d']) s.angle -= 4.2 * dt;

      const thrusting = keys['arrowup'] || keys['w'];
      if (thrusting) {
        s.vx += -Math.sin(s.angle) * 14 * dt;
        s.vz += -Math.cos(s.angle) * 14 * dt;
        thrustParticleAcc += dt;
        if (thrustParticleAcc >= 0.04) {
          thrustParticleAcc = 0;
          stage.particles.burst(
            s.x + Math.sin(s.angle) * 0.9,
            0.7,
            s.z + Math.cos(s.angle) * 0.9,
            2,
            0xf59e0b,
            3.2,
            0.55,
            0
          );
        }
      }

      // Zero-G damping
      s.vx *= Math.pow(0.985, dt * 60);
      s.vz *= Math.pow(0.985, dt * 60);

      s.x += s.vx * dt;
      s.z += s.vz * dt;

      // Toroidal screen wrap
      if (s.x > WRAP_X) s.x = -WRAP_X;
      if (s.x < -WRAP_X) s.x = WRAP_X;
      if (s.z > WRAP_Z) s.z = -WRAP_Z;
      if (s.z < -WRAP_Z) s.z = WRAP_Z;

      ship.group.position.set(s.x, 0.7, s.z);
      ship.group.rotation.y = s.angle;
      ship.thrusterL.visible = Boolean(thrusting);
      ship.thrusterR.visible = Boolean(thrusting);
      if (thrusting) {
        const flicker = 0.9 + Math.sin(elapsed * 28) * 0.22;
        ship.thrusterL.scale.setScalar(flicker);
        ship.thrusterR.scale.setScalar(flicker);
        ribbonAcc += dt;
        if (ribbonAcc >= 0.025) {
          ribbonAcc = 0;
          ionRibbon.pushPoint(s.x + Math.sin(s.angle) * 0.85, 0.7, s.z + Math.cos(s.angle) * 0.85);
        }
      }
      ionRibbon.update(dt);
      ship.shieldMesh.visible = s.invuln > 0;

      if (s.invuln > 0) s.invuln -= dt;
      if (chronoTriShotTimer > 0) chronoTriShotTimer = Math.max(0, chronoTriShotTimer - dt);

      stage.setFollowTarget(s.x, 0, s.z, 0.25);

      // Firing plasma cannon (Chrono Overdrive fires triple-spread plasma fan!)
      s.fireCooldown -= dt;
      if ((keys[' '] || keys['Space'] || keys['z']) && s.fireCooldown <= 0) {
        s.fireCooldown = chronoTriShotTimer > 0 ? 0.14 : 0.2;
        const angles = chronoTriShotTimer > 0 ? [s.angle, s.angle - 0.18, s.angle + 0.18] : [s.angle];
        for (const fireAng of angles) {
          const dirX = -Math.sin(fireAng);
          const dirZ = -Math.cos(fireAng);
          const sh = shotPool.acquire();
          sh.x = s.x + dirX * 0.9;
          sh.z = s.z + dirZ * 0.9;
          sh.prevX = sh.x;
          sh.prevZ = sh.z;
          sh.wrapped = false;
          sh.vx = dirX * 20 + s.vx * 0.3;
          sh.vz = dirZ * 20 + s.vz * 0.3;
          sh.life = 1.1;
          sh.mesh.position.set(sh.x, 0.7, sh.z);
          sh.mesh.visible = true;
        }
        audioController.playSpatialSfx('laser', s.x / WRAP_X, chronoTriShotTimer > 0 ? 1.2 : 1.05);
      }

      // Update plasma shots
      const activeShots = shotPool.getActiveItems();
      for (let i = activeShots.length - 1; i >= 0; i--) {
        const sh = activeShots[i];
        sh.life -= dt;
        if (sh.life <= 0) {
          shotPool.release(i);
          continue;
        }
        sh.prevX = sh.x;
        sh.prevZ = sh.z;
        sh.x += sh.vx * dt;
        sh.z += sh.vz * dt;
        sh.wrapped = false;
        if (sh.x > WRAP_X) { sh.x = -WRAP_X; sh.wrapped = true; }
        if (sh.x < -WRAP_X) { sh.x = WRAP_X; sh.wrapped = true; }
        if (sh.z > WRAP_Z) { sh.z = -WRAP_Z; sh.wrapped = true; }
        if (sh.z < -WRAP_Z) { sh.z = WRAP_Z; sh.wrapped = true; }
        sh.mesh.position.set(sh.x, 0.7, sh.z);
      }

      // Update Asteroids
      for (const tier of asteroidTiers) {
        const pool = asteroidPools[tier];
        const activeList = pool.getActiveItems();
        for (let i = activeList.length - 1; i >= 0; i--) {
          const a = activeList[i];
          a.x += a.vx * dt;
          a.z += a.vz * dt;
          if (a.x > WRAP_X) a.x = -WRAP_X;
          if (a.x < -WRAP_X) a.x = WRAP_X;
          if (a.z > WRAP_Z) a.z = -WRAP_Z;
          if (a.z < -WRAP_Z) a.z = WRAP_Z;

          a.mesh.position.set(a.x, 0.7, a.z);
          a.mesh.rotation.x += a.rotVel.x * dt;
          a.mesh.rotation.y += a.rotVel.y * dt;

          // Check swept shot hits (anti-tunneling, generous player shot hitbox)
          let hit = false;
          const hitRadius = computeFairRadius(a.radius + 0.2, 'playerAttack');
          for (let j = activeShots.length - 1; j >= 0; j--) {
            const sh = activeShots[j];
            const struck = sh.wrapped
              ? Math.hypot(sh.x - a.x, sh.z - a.z) < hitRadius
              : sweptCircleHit2D(sh.prevX, sh.prevZ, sh.x, sh.z, a.x, a.z, hitRadius);
            if (struck) {
              shotPool.release(j);
              hit = true;
              break;
            }
          }

          if (hit) {
            const ax = a.x;
            const az = a.z;
            const sizeTier = a.sizeTier;
            const basePts = sizeTier === 3 ? 20 : sizeTier === 2 ? 50 : 100;
            const styleLabel = sizeTier === 1 ? 'PRECISION SHATTER' : sizeTier === 2 ? 'CORE CRACK' : 'ASTEROID BREAK';
            const styleSnap = stage.registerStyleAction(sizeTier === 1 ? 95 : sizeTier === 2 ? 65 : 45, sizeTier === 1 ? 14 : 9, styleLabel);
            const pts = Math.round(basePts * styleSnap.multiplier);
            pool.release(i);
            addScore(pts);
            stage.particles.burst(ax, 0.7, az, sizeTier * 10, 0x06b6d4, 7.5);
            stage.triggerImpactJuice({
              x: ax,
              y: 0.7,
              z: az,
              colorHex: sizeTier === 1 ? 0xfacc15 : 0x06b6d4,
              hitStopSec: sizeTier === 3 ? 0.035 : 0,
              trauma: sizeTier === 3 ? 0.34 : 0.22,
              chromatic: sizeTier === 3 ? 0.45 : 0.25,
              shockwaveRadius: sizeTier * 1.6,
              debrisCount: 6 + sizeTier * 3,
            });
            stage.spawnFloatingText(`+${pts}`, ax, 1.35, az, sizeTier === 1 ? '#facc15' : '#38bdf8', {
              scale: sizeTier === 1 ? 1.2 : 0.95
            });
            audioController.playSpatialSfx('explosion', ax / WRAP_X, sizeTier === 1 ? 1.2 : 0.95);

            if (sizeTier > 1) {
              const nextTier = (sizeTier - 1) as 2 | 1;
              spawnAsteroid(ax, az, nextTier);
              spawnAsteroid(ax, az, nextTier);
            }

            const remaining =
              asteroidPools[3].activeCount +
              asteroidPools[2].activeCount +
              asteroidPools[1].activeCount;
            if (remaining === 0) {
              s.sector += 1;
              setSector(s.sector);
              s.invuln = 2.0;
              stage.registerStyleAction(220, 28, `SECTOR ${s.sector} CLEAR!`);
              stage.triggerFinisherSlowMo(s.x, 0.8, s.z, 0x22d3ee);
              stage.spawnFloatingText(`SEKTOR ${s.sector}!`, s.x, 2.0, s.z, '#fde047', { scale: 1.4 });
              spawnSectorRef.current(s.sector);
              audioController.playSpatialSfx('powerup', 0, 1.2);
            }
            continue;
          }

          // Check fair ship collision & near-miss asteroid graze
          const shipDist = Math.hypot(a.x - s.x, a.z - s.z);
          const fairShipHitR = computeFairRadius(a.radius + 0.55, 'playerHurtbox');
          if (!a.grazed && s.invuln <= 0 && checkNearMissGraze(shipDist, fairShipHitR, 0.85)) {
            a.grazed = true;
            recordGraze(25, 'ROCK GRAZE +25', s.x, 1.4, s.z);
          }
          if (s.invuln <= 0 && shipDist < fairShipHitR) {
            recordMistake();
            s.lives -= 1;
            setLives(s.lives);
            s.invuln = 2.2;
            s.x = 0;
            s.z = 0;
            s.vx = 0;
            s.vz = 0;
            stage.particles.burst(a.x, 0.7, a.z, 35, 0xef4444, 10);
            stage.triggerImpactJuice({
              x: a.x,
              y: 0.7,
              z: a.z,
              colorHex: 0xef4444,
              hitStopSec: 0.06,
              trauma: 0.8,
              chromatic: 1.0,
              shockwaveRadius: 6.5,
              debrisCount: 20,
            });
            if (s.lives <= 0) {
              stage.triggerFinisherSlowMo(a.x, 0.8, a.z, 0xef4444);
              audioController.playGameOver();
              triggerGameOver(scoreRef.current);
              return;
            }
            audioController.playSpatialSfx('explosion', a.x / WRAP_X, 0.85);
          }
        }
      }
    });

    return () => {
      asteroidPools[3].releaseAll();
      asteroidPools[2].releaseAll();
      asteroidPools[1].releaseAll();
      shotPool.releaseAll();
      asteroidPoolsRef.current = null;
      shotPoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, recordGraze, recordMistake, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-cyan-500/20">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 max-w-[calc(100%-8.5rem)]">
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-cyan-400">
            <Compass className="w-3.5 h-3.5" /> SEKTOR {sector}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 text-rose-400 font-semibold">
            <Flame className="w-3.5 h-3.5" /> NYAWA: {lives}
          </span>
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Sparkles className="w-3 h-3 text-cyan-400" /> A/D: Putar · W: Dorong · Space: Tembak Plasma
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
        title="Cosmic Asteroid 3D"
        description="Hancurkan bongkahan asteroid polihedral 3D di gravitasi nol sebelum bertabrakan dengan pesawat Anda!"
        themeColor="cyan"
      />
    </div>
  );
}
