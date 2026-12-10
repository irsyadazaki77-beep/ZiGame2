import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk';
import { useGameEngine } from '../../hooks/useGameEngine';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D
} from '../../utils/threeStage';
import { buildCyberDrone3D, type CompositeCyberDrone3D } from '../../utils/proceduralModels3D';
import { Hammer, Timer, Zap } from 'lucide-react';

interface DronePod3D {
  index: number;
  x: number;
  z: number;
  active: boolean;
  isGolden: boolean;
  timer: number;
  yOffset: number;
  droneGroup: THREE.Group;
  droneRig: CompositeCyberDrone3D;
  hitCollider: THREE.Mesh;
}

const POD_STEP = 2.6;

export default function WhackADroneGame({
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
    gameId: 'whack-a-drone',
    onGameOver,
    onScoreUpdate
  });

  const [timeLeft, setTimeLeft] = useState(45);
  const [combo, setCombo] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const stateRef = useRef({
    timeLeft: 45,
    combo: 0,
    spawnTimer: 0.4
  });

  const lastTimeShownRef = useRef(45);
  const podsRef = useRef<DronePod3D[]>([]);

  const whackPod = useCallback(
    (pod: DronePod3D) => {
      if (gameStateRef.current !== 'playing' || !pod.active) return;
      pod.active = false;
      pod.timer = 0;
      stateRef.current.combo += 1;
      setCombo(stateRef.current.combo);
      const stage = stageRef.current;
      const snap = stage?.registerStyleAction(
        pod.isGolden ? 145 : 75,
        pod.isGolden ? 20 : 12,
        pod.isGolden ? 'GOLD DRONE SMASH' : 'DRONE WHACKED'
      );
      const pts = Math.round(((pod.isGolden ? 50 : 20) + Math.min(30, stateRef.current.combo * 2)) * (snap?.multiplier ?? 1));
      addScore(pts);
      const pan = Math.max(-0.9, Math.min(0.9, pod.x / 3.5));
      if (pod.isGolden) {
        audioController.playSpatialSfx('powerup', pan, 1.18);
      } else {
        audioController.playSpatialSfx('score', pan, 1.0 + Math.min(0.35, stateRef.current.combo * 0.025));
      }
      if (stage) {
        stage.particles.burst(
          pod.x,
          0.95,
          pod.z,
          pod.isGolden ? 28 : 18,
          pod.isGolden ? 0xfacc15 : 0xd946ef,
          7.5
        );
        stage.triggerImpactJuice({
          x: pod.x,
          y: 0.9,
          z: pod.z,
          colorHex: pod.isGolden ? 0xfacc15 : 0xd946ef,
          hitStopSec: pod.isGolden ? 0.04 : 0.02,
          trauma: pod.isGolden ? 0.36 : 0.22,
          chromatic: pod.isGolden ? 0.45 : 0.18,
          fovKick: pod.isGolden ? 3.5 : 1.5,
          shockwaveRadius: pod.isGolden ? 3.4 : 2.2,
          debrisCount: pod.isGolden ? 14 : 8
        });
        stage.spawnFloatingText(
          pod.isGolden ? `GOLD +${pts}!` : `+${pts}`,
          pod.x,
          1.45,
          pod.z,
          pod.isGolden ? '#facc15' : '#e879f9',
          { scale: pod.isGolden ? 1.3 : 1.05 }
        );
      }
    },
    [addScore]
  );

  const handleStart = useCallback(() => {
    podsRef.current.forEach((p) => {
      p.active = false;
      p.timer = 0;
      p.yOffset = -0.45;
    });
    stateRef.current = {
      timeLeft: 45,
      combo: 0,
      spawnTimer: 0.4
    };
    lastTimeShownRef.current = 45;
    setTimeLeft(45);
    setCombo(0);
    stageRef.current?.resetStyleRank();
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
        backgroundColor: 0x0b0514,
        fogColor: 0x0b0514,
        fogDensity: 0.016,
        initialPreset: 'isometric',
        gridPrimaryColor: '#d946ef',
        gridSecondaryColor: '#130821',
        cameraPresets: {
          isometric: { position: [8.5, 11.5, 8.5], lookAt: [0, 0.3, 0], fov: 45 },
          chase: { position: [0, 8.2, 10.8], lookAt: [0, 0.3, 0], fov: 50 },
          diorama: { position: [0, 14.8, 1.5], lookAt: [0, 0, 0], fov: 46 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    const siloMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.82,
      roughness: 0.25,
      clearcoat: 0.8
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd946ef,
      emissive: 0xc026d3,
      emissiveIntensity: 0.65
    });

    const createdPods: DronePod3D[] = [];
    let idx = 0;
    for (let rz = -1; rz <= 1; rz++) {
      for (let rx = -1; rx <= 1; rx++) {
        const px = rx * POD_STEP;
        const pz = rz * POD_STEP;

        // Silo Base Cylinder + Glowing Rim
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.45, 16), siloMat);
        silo.position.set(px, 0.225, pz);
        silo.receiveShadow = true;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.06, 8, 24), rimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(px, 0.45, pz);
        stage.scene.add(silo, rim);

        // Composite PBR 3D Hacker Drone inside Silo
        const droneRig = buildCyberDrone3D('striker');
        const droneGroup = droneRig.group;
        droneGroup.position.set(px, -0.45, pz);
        stage.scene.add(droneGroup);

        // Invisible generous raycast hit box
        const hitCollider = new THREE.Mesh(
          new THREE.CylinderGeometry(1.02, 1.02, 1.9, 12),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitCollider.position.set(px, 0.8, pz);
        stage.scene.add(hitCollider);

        const pod: DronePod3D = {
          index: idx++,
          x: px,
          z: pz,
          active: false,
          isGolden: false,
          timer: 0,
          yOffset: -0.45,
          droneGroup,
          droneRig,
          hitCollider
        };
        hitCollider.userData.pod = pod;
        createdPods.push(pod);
      }
    }
    podsRef.current = createdPods;

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      let zapped = 0;
      createdPods.forEach((p) => {
        if (p.active) {
          whackPod(p);
          zapped++;
        }
      });
      stateRef.current.timeLeft = Math.min(45, stateRef.current.timeLeft + 4);
      const bonus = 120 + zapped * 35;
      addScore(bonus);
      stage.spawnFloatingText(`EMP SWARM SWEEP +${bonus}! (+4s)`, 0, 2.0, 0, '#38bdf8', { scale: 1.35 });
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      if (gameStateRef.current !== 'playing') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      raycaster.setFromCamera(pointer, stage.camera);
      const hits = raycaster.intersectObjects(
        createdPods.map((p) => p.hitCollider),
        false
      );
      if (hits.length > 0) {
        const hitPod = hits[0].object.userData.pod as DronePod3D | undefined;
        if (hitPod && hitPod.active) {
          whackPod(hitPod);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (gameStateRef.current !== 'playing') return;
      // Number keys 1-9 or Space whack active drone
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) {
        const pod = createdPods[n - 1];
        if (pod && pod.active) whackPod(pod);
      } else if (e.key === ' ') {
        const activePod = createdPods.find((p) => p.active);
        if (activePod) whackPod(activePod);
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    stage.startLoop((dt) => {
      if (gameStateRef.current !== 'playing') return;

      const st = stateRef.current;
      director.step(dt);
      st.timeLeft -= dt;
      const nextTime = Math.max(0, Math.ceil(st.timeLeft));
      if (nextTime !== lastTimeShownRef.current) {
        lastTimeShownRef.current = nextTime;
        setTimeLeft(nextTime);
      }
      if (st.timeLeft <= 0) {
        audioController.playGameOver();
        triggerGameOver(scoreRef.current);
        return;
      }

      st.spawnTimer -= dt;
      if (st.spawnTimer <= 0) {
        st.spawnTimer = Math.max(0.28, (0.45 + Math.random() * 0.3) * director.getSpawnIntervalScale());
        const inactive = createdPods.filter((p) => !p.active);
        if (inactive.length > 0) {
          const pick = inactive[Math.floor(Math.random() * inactive.length)];
          pick.active = true;
          pick.isGolden = Math.random() < 0.22;
          pick.timer = Math.max(0.75, (1.05 + Math.random() * 0.4) / Math.max(0.85, director.getPaceMultiplier()));
          const shellMesh = pick.droneRig.group.children[0] as THREE.Mesh | undefined;
          if (shellMesh && shellMesh.material instanceof THREE.MeshPhysicalMaterial) {
            shellMesh.material.color.setHex(pick.isGolden ? 0xfacc15 : 0xd946ef);
            shellMesh.material.emissive.setHex(pick.isGolden ? 0xeab308 : 0xa21caf);
          }
        }
      }

      for (const p of createdPods) {
        p.droneRig.rotorL.rotation.z += dt * 18;
        p.droneRig.rotorR.rotation.z -= dt * 18;
        if (p.active) {
          p.timer -= dt;
          if (p.timer <= 0) {
            p.active = false;
            st.combo = 0;
            setCombo(0);
            recordMistake(0.45);
          }
        }
        const targetY = p.active ? 0.55 : -0.65;
        p.yOffset = THREE.MathUtils.damp(p.yOffset, targetY, 15, dt);
        p.droneGroup.position.y = p.yOffset;
      }
    });

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordMistake, scoreRef, triggerGameOver, whackPod]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-fuchsia-500/20 touch-none select-none">
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-pointer touch-none" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-fuchsia-400">
            <Hammer className="w-3.5 h-3.5" /> SKOR: {score}
          </span>
          {combo > 1 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-semibold">{combo}x COMBO</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-cyan-400 font-semibold tabular-nums">
          <Timer className="w-3.5 h-3.5" /> {timeLeft}s
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-fuchsia-400" /> Klik Drone 3D atau Tekan Angka 1–9 / Space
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
        title="Whack-a-Drone 3D"
        description="Hantam drone peretas 3D yang menyembul dari silo server sebelum mereka melarikan diri!"
        themeColor="fuchsia"
      />
    </div>
  );
}
