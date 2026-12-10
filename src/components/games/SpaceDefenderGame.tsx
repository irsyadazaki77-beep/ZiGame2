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
  buildEnemyShip3D,
  MotionRibbonPool3D,
  triggerMeshHitFlash
} from '../../utils/threeStage';
import {
  FAIR_HITBOX_SCALES,
  computeFairRadius,
  sweptCircleHit2D,
  checkNearMissGraze,
  computePredictiveIntercept
} from '../../utils/gameLogic3D';
import {
  buildContactShadowPlane3D,
  buildPowerUpOrb3D,
  animatePowerUpOrb3D
} from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals, WaveDirector3D } from '../../utils/hangarRuntime3D';
import { gameFx } from '../../utils/gameFx';
import { Shield, Zap, Flame, Crosshair } from 'lucide-react';

interface EnemyEntity3D {
  mesh: THREE.Group;
  x: number;
  z: number;
  speed: number;
  type: 'scout' | 'interceptor' | 'tank' | 'commander';
  hp: number;
  maxHp: number;
  points: number;
  shootCooldown: number;
  radius: number;
}

interface BulletEntity3D {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  isEnemy: boolean;
  grazed: boolean;
  color: number;
}

interface PowerUpEntity3D {
  mesh: THREE.Group;
  x: number;
  z: number;
  type: 'spread' | 'shield' | 'bomb' | 'rapid' | 'dual';
}

const ARENA_HALF_W = 8.5;
const ARENA_TOP_Z = -13.5;
const ARENA_BOT_Z = 7.5;

export default function SpaceDefenderGame({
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
    recordGraze,
    recordMistake
  } = useGameEngine({
    gameId: 'space-defender',
    onGameOver,
    onScoreUpdate
  });

  const [wave, setWave] = useState(1);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [weaponType, setWeaponType] = useState<'single' | 'dual' | 'spread' | 'rapid'>('single');
  const [hasShield, setHasShield] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const playerStateRef = useRef({
    x: 0,
    z: 5.5,
    vx: 0,
    vz: 0,
    weapon: 'single' as 'single' | 'dual' | 'spread' | 'rapid',
    weaponTimer: 0,
    shield: false,
    invincibleTimer: 0,
    shootCooldown: 0,
    lives: 3,
    wave: 1,
    killsInWave: 0,
    combo: 0,
    comboTimer: 0,
    spawnTimer: 0
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const waveDirectorRef = useRef(new WaveDirector3D(12, 3));
  const enemyPoolsRef = useRef<Record<EnemyEntity3D['type'], ObjectPool<EnemyEntity3D>> | null>(null);
  const bulletPoolRef = useRef<ObjectPool<BulletEntity3D> | null>(null);
  const powerUpPoolRef = useRef<ObjectPool<PowerUpEntity3D> | null>(null);
  const shipPartsRef = useRef<ReturnType<typeof buildStarfighter3D> | null>(null);

  const clearEntities = useCallback(() => {
    if (enemyPoolsRef.current) {
      enemyPoolsRef.current.scout.releaseAll();
      enemyPoolsRef.current.interceptor.releaseAll();
      enemyPoolsRef.current.tank.releaseAll();
      enemyPoolsRef.current.commander.releaseAll();
    }
    bulletPoolRef.current?.releaseAll();
    powerUpPoolRef.current?.releaseAll();
  }, []);

  const handleStartGame = useCallback(() => {
    clearEntities();
    playerStateRef.current = {
      x: 0,
      z: 5.5,
      vx: 0,
      vz: 0,
      weapon: 'single',
      weaponTimer: 0,
      shield: false,
      invincibleTimer: 0,
      shootCooldown: 0,
      lives: 3,
      wave: 1,
      killsInWave: 0,
      combo: 0,
      comboTimer: 0,
      spawnTimer: 0.4
    };
    waveDirectorRef.current.reset(12);
    setLives(3);
    setWave(1);
    setCombo(0);
    setWeaponType('single');
    setHasShield(false);
    if (shipPartsRef.current) {
      shipPartsRef.current.group.position.set(0, 0.65, 5.5);
      shipPartsRef.current.group.rotation.set(0, 0, 0);
      shipPartsRef.current.shieldMesh.visible = false;
    }
    startWithCountdown();
  }, [clearEntities, startWithCountdown]);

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

  // Input listeners (Keyboard + Unified Input Service)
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
        if (action === 'DOWN') keysRef.current['arrowdown'] = true;
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') keysRef.current['Space'] = true;
      },
      onActionUp: (action) => {
        if (action === 'LEFT') keysRef.current['arrowleft'] = false;
        if (action === 'RIGHT') keysRef.current['arrowright'] = false;
        if (action === 'UP') keysRef.current['arrowup'] = false;
        if (action === 'DOWN') keysRef.current['arrowdown'] = false;
        if (action === 'PRIMARY' || action === 'ACTION_PRIMARY') keysRef.current['Space'] = false;
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      unsub();
    };
  }, []);

  // Initialize Three.js 3D Stage & Game Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x050814,
        fogColor: 0x050814,
        fogDensity: 0.015,
        initialPreset: 'chase',
        gridPrimaryColor: '#6366f1',
        gridSecondaryColor: '#070b18',
        cameraPresets: {
          chase: { position: [0, 8.2, 13.8], lookAt: [0, 0.4, -2.5], fov: 56 },
          isometric: { position: [11.5, 14.5, 11.5], lookAt: [0, 0, -1.5], fov: 46 },
          diorama: { position: [0, 21.5, 2.5], lookAt: [0, 0, -2.0], fov: 48 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build 12-part 3D Starfighter auto-skinned with Hangar 3D loadout + wingtip trails
    const hangar = getResolvedHangarVisuals();
    const ship = buildStarfighter3D(hangar.primaryNum, hangar.accentNum, stage.isSoftwareGl);
    ship.group.add(buildContactShadowPlane3D(2.2, 2.6, 0.45));
    ship.group.position.set(0, 0.65, 5.5);
    stage.scene.add(ship.group);
    shipPartsRef.current = ship;

    const wingRibbonL = new MotionRibbonPool3D(stage.scene, {
      segments: stage.isSoftwareGl ? 6 : 12,
      radius: 0.08,
      decayRate: 5.5,
      color: hangar.trailNum,
    });
    const wingRibbonR = new MotionRibbonPool3D(stage.scene, {
      segments: stage.isSoftwareGl ? 6 : 12,
      radius: 0.08,
      decayRate: 5.5,
      color: hangar.trailSecondaryNum,
    });
    let ribbonAcc = 0;

    // Build Instanced 3D Starfield Pillars & Space Dust
    const starGeo = new THREE.OctahedronGeometry(0.08, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const starCount = 120;
    const starInstanced = new THREE.InstancedMesh(starGeo, starMat, starCount);
    starInstanced.frustumCulled = false;
    const starPositions = Array.from({ length: starCount }, () => ({
      x: (Math.random() - 0.5) * 36,
      y: 0.2 + Math.random() * 5,
      z: (Math.random() - 0.5) * 36,
      speed: 3 + Math.random() * 6
    }));
    const dummyMat = new THREE.Matrix4();
    stage.scene.add(starInstanced);

    const bulletGeo = new THREE.CapsuleGeometry(0.09, 0.42, 4, 8);
    bulletGeo.rotateX(Math.PI / 2);

    const bulletPool = new ObjectPool<BulletEntity3D>(
      () => {
        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x22d3ee,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.25,
          roughness: 0.12,
          clearcoat: 0.9
        });
        const mesh = new THREE.Mesh(bulletGeo, mat);
        mesh.visible = false;
        stage.scene.add(mesh);
        return { mesh, x: 0, z: 0, prevX: 0, prevZ: 0, vx: 0, vz: 0, isEnemy: false, grazed: false, color: 0x22d3ee };
      },
      (b) => {
        b.mesh.visible = false;
        b.grazed = false;
      },
      48
    );
    bulletPoolRef.current = bulletPool;

    const powerUpPool = new ObjectPool<PowerUpEntity3D>(
      () => {
        const g = buildPowerUpOrb3D('shield', 0.95).group;
        g.visible = false;
        stage.scene.add(g);
        return { mesh: g, x: 0, z: 0, type: 'shield' };
      },
      (p) => {
        p.mesh.visible = false;
      },
      6
    );
    powerUpPoolRef.current = powerUpPool;

    const createEnemyPool = (type: EnemyEntity3D['type'], prewarm: number) =>
      new ObjectPool<EnemyEntity3D>(
        () => {
          const mesh = buildEnemyShip3D(type);
          mesh.visible = false;
          stage.scene.add(mesh);
          return {
            mesh,
            x: 0,
            z: 0,
            speed: 4.2,
            type,
            hp: 1,
            maxHp: 1,
            points: 15,
            shootCooldown: 1.5,
            radius: 0.7
          };
        },
        (e) => {
          e.mesh.visible = false;
        },
        prewarm
      );

    const enemyPools: Record<EnemyEntity3D['type'], ObjectPool<EnemyEntity3D>> = {
      scout: createEnemyPool('scout', 10),
      interceptor: createEnemyPool('interceptor', 8),
      tank: createEnemyPool('tank', 6),
      commander: createEnemyPool('commander', 4)
    };
    enemyPoolsRef.current = enemyPools;
    const enemyTypes: EnemyEntity3D['type'][] = ['scout', 'interceptor', 'tank', 'commander'];

    const spawnBullet = (x: number, z: number, vx: number, vz: number, isEnemy: boolean, color: number) => {
      const b = bulletPool.acquire();
      b.x = x;
      b.z = z;
      b.prevX = x;
      b.prevZ = z;
      b.vx = vx;
      b.vz = vz;
      b.isEnemy = isEnemy;
      b.grazed = false;
      b.color = color;
      const mat = b.mesh.material as THREE.MeshPhysicalMaterial;
      mat.color.setHex(color);
      mat.emissive.setHex(color);
      b.mesh.position.set(x, 0.65, z);
      b.mesh.visible = true;
    };

    const spawnPowerUp = (x: number, z: number) => {
      const types: PowerUpEntity3D['type'][] = ['spread', 'dual', 'rapid', 'shield', 'bomb'];
      const type = types[Math.floor(Math.random() * types.length)];
      const colorMap: Record<PowerUpEntity3D['type'], number> = {
        spread: 0xf59e0b,
        dual: 0x38bdf8,
        rapid: 0xa855f7,
        shield: 0x10b981,
        bomb: 0xef4444
      };
      const p = powerUpPool.acquire();
      p.x = x;
      p.z = z;
      p.type = type;
      const coreMesh = p.mesh.getObjectByName('orbCore') as THREE.Mesh | undefined;
      if (coreMesh) {
        const mat = coreMesh.material as THREE.MeshPhysicalMaterial;
        mat.color.setHex(colorMap[type]);
        mat.emissive.setHex(colorMap[type]);
      }
      p.mesh.position.set(x, 0.65, z);
      p.mesh.visible = true;
    };

    const spawnEnemy = (waveNum: number) => {
      const r = Math.random();
      let type: EnemyEntity3D['type'] = 'scout';
      if (waveNum >= 3 && r < 0.14) type = 'commander';
      else if (waveNum >= 2 && r < 0.34) type = 'tank';
      else if (r < 0.62) type = 'interceptor';

      const hpMap = { scout: 1, interceptor: 2, tank: 4 + Math.floor(waveNum / 2), commander: 7 + waveNum };
      const spdMap = { scout: 4.2, interceptor: 5.6, tank: 2.6, commander: 2.1 };
      const ptsMap = { scout: 15, interceptor: 25, tank: 50, commander: 100 };
      const radMap = { scout: 0.68, interceptor: 0.72, tank: 0.95, commander: 1.15 };

      const e = enemyPools[type].acquire();
      const x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.75);
      const z = ARENA_TOP_Z;
      e.x = x;
      e.z = z;
      e.speed = spdMap[type] + Math.min(2.5, waveNum * 0.18);
      e.hp = hpMap[type];
      e.maxHp = hpMap[type];
      e.points = ptsMap[type];
      e.shootCooldown = 1.2 + Math.random() * 1.5;
      e.radius = radMap[type];
      e.mesh.position.set(x, 0.65, z);
      e.mesh.visible = true;
    };

    const spawnDreadnoughtBoss = (waveNum: number) => {
      const boss = enemyPools.commander.acquire();
      boss.x = 0;
      boss.z = ARENA_TOP_Z + 1.5;
      boss.speed = 1.15;
      boss.hp = 18 + waveNum * 4;
      boss.maxHp = boss.hp;
      boss.points = 450 + waveNum * 80;
      boss.shootCooldown = 0.85;
      boss.radius = 1.65;
      boss.mesh.scale.setScalar(1.65);
      boss.mesh.position.set(boss.x, 0.78, boss.z);
      boss.mesh.visible = true;
      stage.triggerShockwave(0, 0.12, boss.z, 0xf43f5e, 7.5, 0.6);
      stage.spawnFloatingText(`DREADNOUGHT BOSS · WAVE ${waveNum}`, 0, 2.2, -3.5, '#fb7185', { scale: 1.45 });
      audioController.setBgmIntensity('critical');
    };

    // Register Hangar Chassis-Bound Active Skill Handler (EMP / Chrono / Aegis)
    stage.setOverdriveHandler(() => {
      const ps = playerStateRef.current;
      const skill = getResolvedHangarVisuals().skill;

      // Clear enemy bullets across all skills for fair tactical relief
      const activeBullets = bulletPool.getActiveItems();
      for (let i = activeBullets.length - 1; i >= 0; i--) {
        if (activeBullets[i].isEnemy) {
          stage.particles.burst(activeBullets[i].x, 0.65, activeBullets[i].z, 6, skill.accentNum, 5);
          bulletPool.release(i);
        }
      }

      if (skill.id === 'aegis') {
        ps.shield = true;
        ps.invincibleTimer = Math.max(ps.invincibleTimer, skill.durationSec);
        setHasShield(true);
        stage.spawnFloatingText('AEGIS BARRIER 5.5s!', ps.x, 1.8, ps.z, '#c084fc', { scale: 1.35 });
      } else if (skill.id === 'chrono') {
        ps.weapon = 'spread';
        ps.weaponTimer = Math.max(ps.weaponTimer, 9);
        setWeaponType('spread');
        ps.invincibleTimer = Math.max(ps.invincibleTimer, 2.0);
        stage.spawnFloatingText('CHRONO SPREAD 2x!', ps.x, 1.8, ps.z, '#fbbf24', { scale: 1.35 });
      } else {
        ps.shield = true;
        ps.invincibleTimer = Math.max(ps.invincibleTimer, 2.5);
        setHasShield(true);
        let bonus = 180;
        for (const eType of enemyTypes) {
          const ep = enemyPools[eType];
          for (const en of ep.getActiveItems()) {
            stage.debris.spawn(en.x, 0.65, en.z, 8, 0x22d3ee, 8.5);
            bonus += en.points;
          }
          ep.releaseAll();
        }
        addScore(bonus);
        stage.spawnFloatingText(`ION EMP NOVA +${bonus}!`, ps.x, 1.8, ps.z, '#22d3ee', { scale: 1.35 });
      }
    });

    stage.startLoop((dt, elapsed) => {
      // Animate starfield
      for (let i = 0; i < starCount; i++) {
        const st = starPositions[i];
        st.z += st.speed * dt * (gameStateRef.current === 'playing' ? 2.2 : 0.6);
        if (st.z > 16) st.z = -20;
        dummyMat.makeTranslation(st.x, st.y, st.z);
        starInstanced.setMatrixAt(i, dummyMat);
      }
      starInstanced.instanceMatrix.needsUpdate = true;

      // Pulse player thrusters
      const pulse = 0.85 + Math.sin(elapsed * 28) * 0.25;
      ship.thrusterL.scale.set(1, pulse, 1);
      ship.thrusterR.scale.set(1, pulse, 1);

      if (gameStateRef.current !== 'playing') return;

      director.tick(dt);
      const ps = playerStateRef.current;
      const keys = keysRef.current;

      // Movement
      let moveX = 0;
      let moveZ = 0;
      if (keys['arrowleft'] || keys['a']) moveX -= 1;
      if (keys['arrowright'] || keys['d']) moveX += 1;
      if (keys['arrowup'] || keys['w']) moveZ -= 1;
      if (keys['arrowdown'] || keys['s']) moveZ += 1;

      const speed = 10.8;
      ps.vx = moveX * speed;
      ps.vz = moveZ * speed;
      ps.x = THREE.MathUtils.clamp(ps.x + ps.vx * dt, -ARENA_HALF_W, ARENA_HALF_W);
      ps.z = THREE.MathUtils.clamp(ps.z + ps.vz * dt, -2.5, ARENA_BOT_Z);

      ship.group.position.set(ps.x, 0.65, ps.z);
      ship.group.rotation.z = THREE.MathUtils.damp(ship.group.rotation.z, -moveX * 0.42, 10, dt);
      ship.group.rotation.x = THREE.MathUtils.damp(ship.group.rotation.x, -moveZ * 0.16, 10, dt);
      ship.shieldMesh.visible = ps.shield || ps.invincibleTimer > 0;
      ship.shieldMesh.rotation.y += dt * 2.5;

      ribbonAcc += dt;
      if (ribbonAcc >= 0.028) {
        ribbonAcc = 0;
        wingRibbonL.pushPoint(ps.x - 1.15, 0.62, ps.z + 0.55);
        wingRibbonR.pushPoint(ps.x + 1.15, 0.62, ps.z + 0.55);
      }
      wingRibbonL.update(dt);
      wingRibbonR.update(dt);

      stage.setFollowTarget(ps.x, 0, (ps.z - 5.5) * 0.5, 0.32);
      stage.setCameraBank(-moveX * 0.04);

      // Timers
      if (ps.invincibleTimer > 0) ps.invincibleTimer -= dt;
      if (ps.weaponTimer > 0) {
        ps.weaponTimer -= dt;
        if (ps.weaponTimer <= 0 && ps.weapon !== 'single') {
          ps.weapon = 'single';
          setWeaponType('single');
        }
      }
      if (ps.comboTimer > 0) {
        ps.comboTimer -= dt;
        if (ps.comboTimer <= 0 && ps.combo !== 0) {
          ps.combo = 0;
          setCombo(0);
        }
      }

      // Auto-fire + rapid fire on Space/Primary
      ps.shootCooldown -= dt;
      const fireHeld = keys[' '] || keys['Space'] || keys['z'];
      if (ps.shootCooldown <= 0) {
        const rate = ps.weapon === 'rapid' ? 0.11 : fireHeld ? 0.16 : 0.21;
        ps.shootCooldown = rate;
        audioController.playSpatialSfx(
          'laser',
          Math.max(-0.9, Math.min(0.9, ps.x / ARENA_HALF_W)),
          ps.weapon === 'rapid' ? 1.2 : 1.0
        );
        if (ps.weapon === 'single' || ps.weapon === 'rapid') {
          spawnBullet(ps.x, ps.z - 1.1, 0, -24, false, hangar.accentNum);
        } else if (ps.weapon === 'dual') {
          spawnBullet(ps.x - 0.55, ps.z - 0.9, 0, -24, false, hangar.trailNum);
          spawnBullet(ps.x + 0.55, ps.z - 0.9, 0, -24, false, hangar.trailNum);
        } else if (ps.weapon === 'spread') {
          spawnBullet(ps.x, ps.z - 1.1, 0, -24, false, 0xf59e0b);
          spawnBullet(ps.x - 0.35, ps.z - 1.0, -4.8, -23, false, hangar.accentNum);
          spawnBullet(ps.x + 0.35, ps.z - 1.0, 4.8, -23, false, hangar.accentNum);
        }
      }

      // Enemy Spawning (adaptive smooth pace)
      ps.spawnTimer -= dt;
      if (ps.spawnTimer <= 0) {
        spawnEnemy(ps.wave);
        ps.spawnTimer = director.getSpawnInterval(Math.max(0.45, 1.35 - ps.wave * 0.08), 0.38);
      }

      // Update Bullets with swept anti-tunneling + bullet graze
      const fairPlayerRadius = computeFairRadius(0.76, 'playerHurtbox');
      const activeBullets = bulletPool.getActiveItems();
      for (let i = activeBullets.length - 1; i >= 0; i--) {
        const b = activeBullets[i];
        b.prevX = b.x;
        b.prevZ = b.z;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.mesh.position.set(b.x, 0.65, b.z);

        if (b.z < ARENA_TOP_Z - 3 || b.z > ARENA_BOT_Z + 3 || Math.abs(b.x) > ARENA_HALF_W + 3) {
          bulletPool.release(i);
          continue;
        }

        if (b.isEnemy) {
          const hit = sweptCircleHit2D(b.prevX, b.prevZ, b.x, b.z, ps.x, ps.z, fairPlayerRadius);
          if (hit) {
            bulletPool.release(i);
            if (ps.invincibleTimer <= 0) {
              recordMistake();
              if (ps.shield) {
                ps.shield = false;
                setHasShield(false);
                ps.invincibleTimer = 1.25;
                triggerMeshHitFlash(shipPartsRef.current?.group, 0.12, 0x22d3ee);
                stage.particles.burst(ps.x, 0.65, ps.z, 22, 0x22d3ee, 8);
                stage.spawnFloatingText('SHIELD DOWN!', ps.x, 1.5, ps.z, '#22d3ee', { scale: 1.05 });
                stage.triggerImpactJuice({
                  x: ps.x,
                  y: 0.65,
                  z: ps.z,
                  colorHex: 0x22d3ee,
                  hitStopSec: 0.035,
                  trauma: 0.38,
                  chromatic: 0.55,
                  shockwaveRadius: 3.4
                });
                audioController.playSpatialSfx('hit', Math.max(-0.9, Math.min(0.9, ps.x / ARENA_HALF_W)), 1.05);
              } else {
                ps.lives -= 1;
                setLives(ps.lives);
                ps.invincibleTimer = 1.85;
                triggerMeshHitFlash(shipPartsRef.current?.group, 0.14, 0xf43f5e);
                stage.particles.burst(ps.x, 0.65, ps.z, 32, 0xef4444, 10);
                stage.spawnFloatingText('-1 HULL', ps.x, 1.5, ps.z, '#f43f5e', { scale: 1.1 });
                stage.triggerImpactJuice({
                  x: ps.x,
                  y: 0.65,
                  z: ps.z,
                  colorHex: 0xf43f5e,
                  hitStopSec: 0.05,
                  trauma: 0.68,
                  chromatic: 0.85,
                  fovKick: -4,
                  shockwaveRadius: 4.2
                });
                gameFx.triggerImpact('damage');
                audioController.syncIntensityFromGameplay(ps.combo, ps.lives <= 1);
                if (ps.lives <= 0) {
                  audioController.playGameOver();
                  triggerGameOver(scoreRef.current);
                  return;
                }
                audioController.playSpatialSfx('hit', Math.max(-0.9, Math.min(0.9, ps.x / ARENA_HALF_W)), 0.78);
              }
            }
          } else if (!b.grazed && checkNearMissGraze(Math.hypot(b.x - ps.x, b.z - ps.z), fairPlayerRadius, 0.85)) {
            b.grazed = true;
            recordGraze(20, 'GRAZE +20', ps.x, 1.4, ps.z);
          }
        }
      }

      // Update Enemies with predictive intercept AI + swept player-shot collision
      const aiSkill = director.getAiSkillLevel(ps.wave);
      for (const eType of enemyTypes) {
        const pool = enemyPools[eType];
        const activeEnemies = pool.getActiveItems();
        for (let i = activeEnemies.length - 1; i >= 0; i--) {
          const e = activeEnemies[i];
          e.z += e.speed * dt;
          if (e.type === 'interceptor') {
            e.x += Math.sin(elapsed * 3.5 + i) * 2.5 * dt;
          }
          e.mesh.position.set(e.x, 0.65, e.z);
          e.mesh.rotation.z = Math.sin(elapsed * 4 + i) * 0.15;

          // Enemy shooting — commanders & interceptors use predictive lead aiming scaled by wave skill
          e.shootCooldown -= dt;
          if (e.shootCooldown <= 0 && e.z < ps.z - 2.5) {
            e.shootCooldown = e.type === 'commander' ? 1.1 : 2.1;
            const projSpd = e.type === 'commander' ? 13.0 : 11.5;
            if (e.type === 'commander' || (e.type === 'interceptor' && ps.wave >= 2)) {
              const intercept = computePredictiveIntercept(
                e.x,
                e.z + 0.8,
                ps.x,
                ps.z,
                ps.vx,
                ps.vz,
                projSpd,
                aiSkill
              );
              spawnBullet(e.x, e.z + 0.8, intercept.vx, intercept.vz, true, 0xf43f5e);
            } else {
              spawnBullet(e.x, e.z + 0.8, 0, projSpd, true, 0xf43f5e);
            }
          }

          // Check swept bullet collisions with enemy (generous player shot hitbox)
          let destroyed = false;
          const enemyHitR = computeFairRadius(e.radius + 0.22, 'playerAttack');
          for (let j = activeBullets.length - 1; j >= 0; j--) {
            const b = activeBullets[j];
            if (b.isEnemy) continue;
            if (sweptCircleHit2D(b.prevX, b.prevZ, b.x, b.z, e.x, e.z, enemyHitR)) {
              bulletPool.release(j);
              e.hp -= 1;
              stage.particles.burst(e.x, 0.65, e.z, 8, 0x38bdf8, 5);
              if (e.hp <= 0) {
                destroyed = true;
                break;
              } else {
                triggerMeshHitFlash(e.mesh, 0.08, 0xffffff);
              }
            }
          }

          if (destroyed) {
            const ex = e.x;
            const ez = e.z;
            const pts = e.points;
            const isCmd = e.type === 'commander';
            pool.release(i);
            ps.combo += 1;
            ps.comboTimer = 3.2;
            setCombo(ps.combo);
            const mult = Math.min(4, 1 + Math.floor(ps.combo / 5));
            const earned = pts * mult;
            addScore(earned);

            stage.particles.burst(
              ex,
              0.65,
              ez,
              isCmd ? 42 : 20,
              isCmd ? 0xf59e0b : 0xf43f5e,
              8.5
            );
            stage.triggerShockwave(
              ex,
              0.08,
              ez,
              isCmd ? 0xf59e0b : 0xf43f5e,
              isCmd ? 5.6 : 2.8,
              isCmd ? 0.55 : 0.35
            );
            stage.spawnFloatingText(
              isCmd ? `COMMANDER +${earned}` : mult > 1 ? `+${earned} x${mult}` : `+${earned}`,
              ex,
              1.45,
              ez,
              isCmd ? '#facc15' : mult > 1 ? '#38bdf8' : '#f43f5e',
              { scale: isCmd ? 1.3 : 0.92 }
            );
            const enemyPan = Math.max(-0.9, Math.min(0.9, ex / ARENA_HALF_W));
            if (isCmd) {
              stage.triggerImpactJuice({
                x: ex,
                y: 0.65,
                z: ez,
                colorHex: 0xf59e0b,
                hitStopSec: 0.055,
                trauma: 0.58,
                chromatic: 0.78,
                fovKick: 4.5,
                shockwaveRadius: 5.6
              });
              stage.triggerSlowMo(0.38, 0.25);
              gameFx.triggerImpact('milestone');
              audioController.playSpatialSfx('explosion', enemyPan, 0.82);
            } else {
              stage.triggerTrauma(0.22);
              if (ps.combo > 2) {
                audioController.playSpatialSfx('combo', enemyPan, 1 + Math.min(0.45, ps.combo * 0.03));
              } else {
                audioController.playSpatialSfx('explosion', enemyPan, 1.05);
              }
            }
            audioController.syncIntensityFromGameplay(ps.combo, ps.wave >= 3 || isCmd);

            if (director.shouldDropPowerUp(0.16, 0.45)) {
              spawnPowerUp(ex, ez);
            }

            if (e.mesh.scale.x > 1.2) {
              e.mesh.scale.setScalar(1);
              spawnPowerUp(ex, ez);
            }

            const waveResult = waveDirectorRef.current.recordProgress(isCmd ? 2 : 1);
            if (waveResult.advanced) {
              ps.killsInWave = 0;
              ps.wave = waveResult.wave;
              setWave(ps.wave);
              stage.kickFov(6);
              stage.triggerShockwave(0, 0.1, 0, waveResult.isBossWave ? 0xf43f5e : 0x22d3ee, 8.0, 0.65);
              stage.spawnFloatingText(waveResult.label, 0, 1.9, 0, waveResult.isBossWave ? '#fb7185' : '#22d3ee', { scale: 1.4 });
              gameFx.triggerImpact('milestone');
              audioController.playPowerup();
              if (waveResult.isBossWave) {
                spawnDreadnoughtBoss(ps.wave);
              }
            }
            continue;
          }

          // Player body collision or enemy passed bottom
          if (Math.hypot(e.x - ps.x, e.z - ps.z) < e.radius + 0.65) {
            pool.release(i);
            if (ps.invincibleTimer <= 0) {
              if (ps.shield) {
                ps.shield = false;
                setHasShield(false);
                ps.invincibleTimer = 1.2;
                stage.particles.burst(ps.x, 0.65, ps.z, 25, 0x22d3ee, 8);
                audioController.playShield();
              } else {
                ps.lives -= 1;
                setLives(ps.lives);
                ps.invincibleTimer = 1.8;
                stage.particles.burst(ps.x, 0.65, ps.z, 35, 0xef4444, 10);
                stage.triggerTrauma(0.7);
                if (ps.lives <= 0) {
                  audioController.playGameOver();
                  triggerGameOver(scoreRef.current);
                  return;
                }
                audioController.playHit();
              }
            }
            continue;
          }

          if (e.z > ARENA_BOT_Z + 2.5) {
            pool.release(i);
          }
        }
      }

      // Update PowerUps
      const activePowerUps = powerUpPool.getActiveItems();
      for (let i = activePowerUps.length - 1; i >= 0; i--) {
        const p = activePowerUps[i];
        p.z += 3.2 * dt;
        p.mesh.position.set(p.x, 0.65, p.z);
        animatePowerUpOrb3D(p.mesh, elapsed, 0.65);

        if (Math.hypot(p.x - ps.x, p.z - ps.z) < 1.1 * FAIR_HITBOX_SCALES.pickupMagnet) {
          const pType = p.type;
          const pPan = Math.max(-0.9, Math.min(0.9, p.x / ARENA_HALF_W));
          powerUpPool.release(i);
          audioController.playSpatialSfx('powerup', pPan, 1.1);
          stage.particles.burst(ps.x, 0.65, ps.z, 24, 0x10b981, 7);
          stage.kickFov(-3.5);
          stage.triggerChromaticPulse(0.35);

          if (pType === 'shield') {
            ps.shield = true;
            setHasShield(true);
          } else if (pType === 'bomb') {
            for (const eType of enemyTypes) {
              const ePool = enemyPools[eType];
              for (const en of ePool.getActiveItems()) {
                stage.particles.burst(en.x, 0.65, en.z, 18, 0xf59e0b, 9);
                addScore(en.points);
              }
              ePool.releaseAll();
            }
            stage.triggerImpactJuice({
              x: ps.x,
              y: 0.65,
              z: ps.z,
              colorHex: 0xf59e0b,
              hitStopSec: 0.065,
              trauma: 0.85,
              chromatic: 0.95,
              fovKick: 6,
              shockwaveRadius: 9.0
            });
            audioController.playSpatialSfx('explosion', 0, 0.72);
            stage.triggerSlowMo(0.35, 0.3);
          } else {
            ps.weapon = pType;
            ps.weaponTimer = 10;
            setWeaponType(pType);
          }
          continue;
        }

        if (p.z > ARENA_BOT_Z + 2) {
          powerUpPool.release(i);
        }
      }
    });

    return () => {
      enemyPools.scout.releaseAll();
      enemyPools.interceptor.releaseAll();
      enemyPools.tank.releaseAll();
      enemyPools.commander.releaseAll();
      bulletPool.releaseAll();
      powerUpPool.releaseAll();
      enemyPoolsRef.current = null;
      bulletPoolRef.current = null;
      powerUpPoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordGraze, recordMistake, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-indigo-500/20">
      {/* Dedicated Empty WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Tactical HUD Bar */}
      <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 max-w-[calc(100%-8.5rem)]">
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-200 tabular-nums">
          <span className="font-semibold text-indigo-400">WAVE {wave}</span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
          {combo > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-semibold">{combo}x</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 text-cyan-400 font-medium">
            <Crosshair className="w-3.5 h-3.5" />
            {weaponType.toUpperCase()}
          </span>
          {hasShield && (
            <>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1 text-emerald-400 font-medium">
                <Shield className="w-3.5 h-3.5" /> SHIELD
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 text-rose-400 font-semibold">
            <Flame className="w-3.5 h-3.5" /> HP: {lives}
          </span>
        </div>
      </div>

      {/* Collapsible 3D Camera & Quality Bottom Dock */}
      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        presetLabels={{
          chase: 'Chase 3D',
          isometric: 'Tactical Iso',
          diorama: 'Overhead 3D'
        }}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-indigo-400" /> WASD / Panah: Manuver 3D · Auto-Plasma Aktif
          </span>
        }
      />

      {/* Game State Overlay (Ready, Countdown, Paused, GameOver) */}
      <GameOverlay
        gameState={gameState}
        score={score}
        highScore={highScore}
        countdown={countdown}
        onStart={handleStartGame}
        onRestart={handleStartGame}
        title="Space Defender 3D"
        description="Kemudikan pesawat tempur Delta-Wing 3D, kumpulkan senjata plasma multi-laras, dan hancurkan armada alien di ruang angkasa 3D!"
        themeColor="indigo"
      />
    </div>
  );
}
