import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk/audioController';
import { ObjectPool } from '../../sdk/objectPool';
import { useGameEngine } from '../../hooks/useGameEngine';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  LaserBeamPool3D,
  triggerMeshHitFlash
} from '../../utils/threeStage';
import {
  buildContactShadowPlane3D,
  buildCyberDrone3D
} from '../../utils/proceduralModels3D';
import { Shield, Cpu, Zap, PlusCircle } from 'lucide-react';

interface TurretSlot3D {
  index: number;
  x: number;
  z: number;
  level: number;
  group: THREE.Group;
  head: THREE.Group;
  cooldown: number;
}

interface InvaderDrone3D {
  mesh: THREE.Group;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  isElite: boolean;
}

function buildTurretPad3D(): { group: THREE.Group; head: THREE.Group } {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.82,
    roughness: 0.25,
    clearcoat: 0.75
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 0.25, 8), baseMat);
  pad.position.y = 0.125;
  group.add(buildContactShadowPlane3D(1.65, 1.65, 0.45), pad);

  const head = new THREE.Group();
  head.position.y = 0.35;
  group.add(head);

  return { group, head };
}

function populateTurretHead(head: THREE.Group, level: number): void {
  while (head.children.length > 0) head.remove(head.children[0]);
  if (level <= 0) return;

  const color = level === 1 ? 0x38bdf8 : level === 2 ? 0xa855f7 : 0xf59e0b;
  const turretMat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.8,
    roughness: 0.18,
    clearcoat: 0.92
  });
  const barrelMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.8
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), turretMat);
  head.add(dome);

  const barrelGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8);
  barrelGeo.rotateX(Math.PI / 2);
  if (level === 1) {
    const b = new THREE.Mesh(barrelGeo, barrelMat);
    b.position.set(0, 0.1, 0.42);
    head.add(b);
  } else {
    const bL = new THREE.Mesh(barrelGeo, barrelMat);
    bL.position.set(-0.14, 0.1, 0.42);
    const bR = bL.clone();
    bR.position.x = 0.14;
    head.add(bL, bR);
  }
}

export default function OrbitalDefenseGame({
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
    gameId: 'orbital-defense',
    onGameOver,
    onScoreUpdate
  });

  const [energy, setEnergy] = useState(120);
  const [coreHp, setCoreHp] = useState(100);
  const [wave, setWave] = useState(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const defenseStateRef = useRef({
    energy: 120,
    coreHp: 100,
    wave: 1,
    kills: 0,
    spawnTimer: 0.5
  });

  const slotsRef = useRef<TurretSlot3D[]>([]);
  const dronePoolRef = useRef<ObjectPool<InvaderDrone3D> | null>(null);

  const upgradeNextTurret = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const ds = defenseStateRef.current;
    if (ds.energy < 40) return;

    // Find lowest-level turret slot
    let targetSlot: TurretSlot3D | null = null;
    for (const s of slotsRef.current) {
      if (s.level < 3 && (!targetSlot || s.level < targetSlot.level)) {
        targetSlot = s;
      }
    }
    if (!targetSlot) return;

    ds.energy -= 40;
    setEnergy(ds.energy);
    targetSlot.level += 1;
    populateTurretHead(targetSlot.head, targetSlot.level);
    audioController.playSpatialSfx('powerup', targetSlot.x / 6, 1.15);
    stageRef.current?.registerStyleAction(65, 10, `TURRET LV.${targetSlot.level}`);
    stageRef.current?.triggerImpactJuice({
      x: targetSlot.x,
      y: 0.6,
      z: targetSlot.z,
      colorHex: targetSlot.level === 3 ? 0xf59e0b : targetSlot.level === 2 ? 0xa855f7 : 0x38bdf8,
      shockwaveRadius: 2.8,
      debrisCount: 6,
    });
    stageRef.current?.particles.burst(targetSlot.x, 0.6, targetSlot.z, 20, 0x38bdf8, 6);
  }, []);

  const handleStart = useCallback(() => {
    dronePoolRef.current?.releaseAll();
    defenseStateRef.current = {
      energy: 120,
      coreHp: 100,
      wave: 1,
      kills: 0,
      spawnTimer: 0.5
    };
    setEnergy(120);
    setCoreHp(100);
    setWave(1);
    stageRef.current?.resetStyleRank();

    slotsRef.current.forEach((s, idx) => {
      s.level = idx < 2 ? 1 : 0;
      populateTurretHead(s.head, s.level);
    });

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
    const container = mountRef.current;
    if (!container) return;

    let stage: ThreeStageController;
    try {
      stage = new ThreeStageController({
        container,
        backgroundColor: 0x050914,
        fogColor: 0x050914,
        fogDensity: 0.015,
        initialPreset: 'isometric',
        gridPrimaryColor: '#38bdf8',
        gridSecondaryColor: '#071020',
        cameraPresets: {
          isometric: { position: [10.5, 13.5, 10.5], lookAt: [0, 0.4, 0], fov: 46 },
          chase: { position: [0, 9.5, 13.5], lookAt: [0, 0.4, 0], fov: 52 },
          diorama: { position: [0, 19.5, 2.0], lookAt: [0, 0, 0], fov: 48 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build Central Planetary Reactor Core (composite PBR)
    const reactorGroup = new THREE.Group();
    const coreSphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 1),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.95,
        roughness: 0.15,
        metalness: 0.55,
        clearcoat: 1.0
      })
    );
    coreSphere.position.y = 1.25;
    const gyroRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.65, 0.08, 8, 28),
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.16, clearcoat: 0.85 })
    );
    gyroRing1.position.y = 1.25;
    const gyroRing2 = gyroRing1.clone();
    gyroRing2.rotation.x = Math.PI / 2;
    reactorGroup.add(buildContactShadowPlane3D(3.2, 3.2, 0.52), coreSphere, gyroRing1, gyroRing2);
    stage.scene.add(reactorGroup);

    // Build 6 Orbital Turret Pads around radius 3.8
    const builtSlots: TurretSlot3D[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const tx = Math.cos(angle) * 3.8;
      const tz = Math.sin(angle) * 3.8;
      const { group, head } = buildTurretPad3D();
      group.position.set(tx, 0, tz);
      const lvl = i < 2 ? 1 : 0;
      populateTurretHead(head, lvl);
      stage.scene.add(group);
      builtSlots.push({ index: i, x: tx, z: tz, level: lvl, group, head, cooldown: 0 });
    }
    slotsRef.current = builtSlots;

    const dronePool = new ObjectPool<InvaderDrone3D>(
      () => {
        const g = buildCyberDrone3D(0xf43f5e, 0xfef08a, 0.85).group;
        g.visible = false;
        stage.scene.add(g);
        return { mesh: g, angle: 0, radius: 11.5, hp: 2, maxHp: 2, speed: 1.55, isElite: false };
      },
      (d) => {
        d.mesh.visible = false;
        d.mesh.scale.setScalar(1);
        d.isElite = false;
      },
      14
    );
    dronePoolRef.current = dronePool;

    // AA Orbital Turret Laser Beam Pool
    const laserBeams = new LaserBeamPool3D(stage.scene, 14, 0x38bdf8);
    let spawnedCounter = 0;

    // Register AA Overdrive Ultimate: Orbital EMP Nova
    stage.setOverdriveHandler(() => {
      const ds = defenseStateRef.current;
      const active = dronePool.getActiveItems();
      let destroyed = 0;
      for (let i = active.length - 1; i >= 0; i--) {
        const d = active[i];
        const dx = d.mesh.position.x;
        const dz = d.mesh.position.z;
        stage.debris.spawn(dx, 0.7, dz, 10, 0xf59e0b, 8.5);
        stage.particles.burst(dx, 0.7, dz, 14, 0x38bdf8, 8);
        dronePool.release(i);
        destroyed++;
      }
      ds.coreHp = Math.min(100, ds.coreHp + 20);
      ds.energy += 60;
      setCoreHp(ds.coreHp);
      setEnergy(ds.energy);
      const bonus = 150 + destroyed * 35;
      addScore(bonus);
      stage.spawnFloatingText(`EMP NOVA +${bonus}!`, 0, 2.5, 0, '#fde047', { scale: 1.4 });
    });

    stage.startLoop((dt, elapsed) => {
      if (dt <= 0) return;
      coreSphere.rotation.y = elapsed * 1.4;
      gyroRing1.rotation.z = elapsed * 2.1;
      gyroRing2.rotation.y = -elapsed * 1.8;
      laserBeams.update(dt);

      if (gameStateRef.current !== 'playing') return;

      director.tick(dt);
      const ds = defenseStateRef.current;
      const activeDrones = dronePool.getActiveItems();

      // Spawn spiralling invader drones (every 5th in wave 2+ is an Elite Dreadnought!)
      ds.spawnTimer -= dt;
      if (ds.spawnTimer <= 0) {
        ds.spawnTimer = director.getSpawnInterval(Math.max(0.45, 1.35 - ds.wave * 0.08), 0.36);
        spawnedCounter += 1;
        const isElite = ds.wave >= 2 && spawnedCounter % 5 === 0;
        const angle = Math.random() * Math.PI * 2;
        const r = 11.5;
        const baseHp = 2 + Math.floor(ds.wave * 0.8);
        const maxHp = isElite ? Math.round(baseHp * 2.4) : baseHp;
        const d = dronePool.acquire();
        d.angle = angle;
        d.radius = r;
        d.hp = maxHp;
        d.maxHp = maxHp;
        d.isElite = isElite;
        d.speed = (1.55 + Math.min(1.5, ds.wave * 0.12)) * (isElite ? 0.78 : 1.0);
        d.mesh.scale.setScalar(isElite ? 1.65 : 1.0);
        d.mesh.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
        d.mesh.visible = true;
      }

      // Smart Turret AI: prioritize highest-threat drone closest to reactor core within firing range
      for (const slot of slotsRef.current) {
        if (slot.level <= 0) continue;
        slot.cooldown -= dt;

        let target: InvaderDrone3D | null = null;
        let lowestCoreRadius = Infinity;
        for (const d of activeDrones) {
          const dx = d.mesh.position.x - slot.x;
          const dz = d.mesh.position.z - slot.z;
          const distToTurret = Math.hypot(dx, dz);
          if (distToTurret < 9.8 && d.radius < lowestCoreRadius) {
            lowestCoreRadius = d.radius;
            target = d;
          }
        }

        if (target) {
          slot.head.lookAt(target.mesh.position.x, 0.35, target.mesh.position.z);
          if (slot.cooldown <= 0) {
            slot.cooldown = Math.max(0.22, 0.65 - slot.level * 0.14);
            target.hp -= slot.level;
            triggerMeshHitFlash(target.mesh, 0.07, 0xffffff);
            const beamColor = slot.level === 3 ? 0xf59e0b : slot.level === 2 ? 0xa855f7 : 0x38bdf8;
            laserBeams.fire(
              [slot.x, 0.48, slot.z],
              [target.mesh.position.x, 0.7, target.mesh.position.z],
              beamColor,
              0.12
            );
            stage.particles.burst(
              target.mesh.position.x,
              0.7,
              target.mesh.position.z,
              6,
              beamColor,
              4.5
            );
            audioController.playSpatialSfx('laser', slot.x / 10, 1.0 + slot.level * 0.08);
          }
        }
      }

      // Update drones
      for (let i = activeDrones.length - 1; i >= 0; i--) {
        const d = activeDrones[i];
        if (d.hp <= 0) {
          const dx = d.mesh.position.x;
          const dz = d.mesh.position.z;
          const wasElite = d.isElite;
          const styleSnap = stage.registerStyleAction(
            wasElite ? 160 : 50,
            wasElite ? 22 : 7,
            wasElite ? 'ELITE DREADNOUGHT!' : 'DRONE DOWN'
          );
          const pts = Math.round((wasElite ? 80 : 25) * styleSnap.multiplier);
          stage.particles.burst(dx, 0.7, dz, wasElite ? 32 : 18, wasElite ? 0xf43f5e : 0xf59e0b, 7.5);
          if (wasElite) {
            stage.triggerFinisherSlowMo(dx, 0.85, dz, 0xf59e0b);
          } else {
            stage.triggerImpactJuice({
              x: dx,
              y: 0.7,
              z: dz,
              colorHex: 0xf59e0b,
              trauma: 0.18,
              shockwaveRadius: 2.6,
              debrisCount: 8,
            });
          }
          stage.spawnFloatingText(
            wasElite ? `ELITE +${pts}!` : `+${pts}`,
            dx,
            1.4,
            dz,
            wasElite ? '#fde047' : '#facc15',
            { scale: wasElite ? 1.35 : 1.05 }
          );
          dronePool.release(i);
          ds.energy += wasElite ? 35 : 15;
          setEnergy(ds.energy);
          addScore(pts);
          audioController.playSpatialSfx(wasElite ? 'explosion' : 'score', dx / 11, wasElite ? 0.9 : 1.08);
          ds.kills += 1;
          if (ds.kills >= 8 + ds.wave * 3) {
            ds.kills = 0;
            ds.wave += 1;
            setWave(ds.wave);
            stage.registerStyleAction(180, 25, `WAVE ${ds.wave} CLEAR`);
            stage.triggerImpactJuice({
              x: 0,
              y: 1.2,
              z: 0,
              colorHex: 0x22d3ee,
              fovKick: 5,
              chromatic: 0.5,
              shockwaveRadius: 8.5,
              debrisCount: 12,
            });
            stage.spawnFloatingText(`WAVE ${ds.wave}!`, 0, 2.2, 0, '#22d3ee', { scale: 1.4 });
            audioController.playSpatialSfx('powerup', 0, 1.2);
          }
          continue;
        }

        d.angle += dt * 0.55;
        d.radius -= d.speed * dt;
        const wx = Math.cos(d.angle) * d.radius;
        const wz = Math.sin(d.angle) * d.radius;
        d.mesh.position.set(wx, 0, wz);
        d.mesh.rotation.y = -d.angle;

        if (d.radius < 1.45) {
          dronePool.release(i);
          recordMistake();
          ds.coreHp = Math.max(0, ds.coreHp - 20);
          setCoreHp(ds.coreHp);
          stage.particles.burst(0, 1.2, 0, 30, 0xef4444, 9);
          stage.triggerImpactJuice({
            x: 0,
            y: 1.1,
            z: 0,
            colorHex: 0xef4444,
            hitStopSec: 0.055,
            trauma: 0.72,
            chromatic: 0.9,
            shockwaveRadius: 6.0,
            debrisCount: 16,
          });
          if (ds.coreHp <= 0) {
            stage.triggerFinisherSlowMo(0, 1.2, 0, 0xef4444);
            audioController.playGameOver();
            triggerGameOver(scoreRef.current);
            return;
          }
          audioController.playSpatialSfx('explosion', 0, 0.88);
        }
      }
    });

    return () => {
      dronePool.releaseAll();
      dronePoolRef.current = null;
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordMistake, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-sky-500/20">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-sky-400">
            <Cpu className="w-3.5 h-3.5" /> WAVE {wave}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-400 font-semibold">ENERGI: {energy}</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={upgradeNextTurret}
            disabled={energy < 40}
            className="pointer-events-auto flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span className="sm:hidden">Turret (40E)</span>
            <span className="hidden sm:inline">Bangun / Upgrade Turret (40 Energi)</span>
          </button>
          <div className="rounded-xl border border-white/10 bg-slate-950/85 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
            <Shield className="inline w-3.5 h-3.5 mr-1" /> INTI: {coreHp}%
          </div>
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-sky-400" /> Bangun Turret 3D untuk Melindungi Inti Reaktor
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
        title="Orbital Defense 3D"
        description="Bangun dan tingkatkan menara pertahanan orbit 3D untuk menghancurkan invasi drone sebelum menembus reaktor!"
        themeColor="sky"
      />
    </div>
  );
}
