import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GameComponentProps } from '../../types';
import { audioController } from '../../sdk';
import { useGameEngine } from '../../hooks/useGameEngine';
import { inputManager } from '../../services/inputService';
import { GameOverlay } from '../gameplay/GameOverlay';
import { ThreeDockOverlay } from '../gameplay/ThreeDockOverlay';
import {
  ThreeStageController,
  CameraPreset3D,
  QualityLevel3D,
  triggerMeshHitFlash
} from '../../utils/threeStage';
import { buildHoverPaddle3D, createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { gameFx } from '../../utils/gameFx';
import { Zap, Trophy } from 'lucide-react';

const TABLE_HALF_W = 6.2;
const TABLE_HALF_Z = 7.2;
const _unitScale = new THREE.Vector3(1, 1, 1);

export default function NeonPongGame({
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
    gameId: 'neon-pong',
    onGameOver,
    onScoreUpdate
  });

  const [playerGoals, setPlayerGoals] = useState(0);
  const [aiGoals, setAiGoals] = useState(0);
  const [rally, setRally] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('chase');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const pongRef = useRef({
    playerX: 0,
    prevPlayerX: 0,
    aiX: 0,
    aiTargetX: 0,
    puckX: 0,
    puckZ: 0,
    vx: 6.5,
    vz: -10.5,
    rally: 0,
    playerGoals: 0,
    aiGoals: 0
  });

  const moveDirRef = useRef({ left: false, right: false });

  const handleStart = useCallback(() => {
    pongRef.current = {
      playerX: 0,
      prevPlayerX: 0,
      aiX: 0,
      aiTargetX: 0,
      puckX: 0,
      puckZ: 0,
      vx: 6.5 * (Math.random() > 0.5 ? 1 : -1),
      vz: -10.5,
      rally: 0,
      playerGoals: 0,
      aiGoals: 0
    };
    moveDirRef.current = { left: false, right: false };
    setPlayerGoals(0);
    setAiGoals(0);
    setRally(0);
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
    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'LEFT') moveDirRef.current.left = true;
        if (action === 'RIGHT') moveDirRef.current.right = true;
      },
      onActionUp: (action) => {
        if (action === 'LEFT') moveDirRef.current.left = false;
        if (action === 'RIGHT') moveDirRef.current.right = false;
      }
    });

    return () => {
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
        backgroundColor: 0x0a0d16,
        fogColor: 0x0a0d16,
        fogDensity: 0.013,
        initialPreset: 'chase',
        gridPrimaryColor: '#38bdf8',
        gridSecondaryColor: '#111622',
        cameraPresets: {
          chase: { position: [0, 8.6, 13.0], lookAt: [0, 0.2, 0], fov: 46 },
          isometric: { position: [9.8, 12.2, 9.8], lookAt: [0, 0.2, 0], fov: 44 },
          diorama: { position: [0, 16.8, 1.5], lookAt: [0, 0, 0], fov: 44 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Satin Dark Slate Table Surface (clear figure-ground contrast for paddles & puck)
    const tableDeck = new THREE.Mesh(
      createRoundedBoxGeometry(TABLE_HALF_W * 2 + 0.16, 0.22, TABLE_HALF_Z * 2 + 0.16, 3, 0.06),
      new THREE.MeshPhysicalMaterial({
        color: 0x131926,
        metalness: 0.42,
        roughness: 0.36,
        clearcoat: 0.55,
        clearcoatRoughness: 0.22
      })
    );
    tableDeck.position.y = -0.1;
    tableDeck.receiveShadow = true;

    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x1e2536,
      metalness: 0.65,
      roughness: 0.42
    });
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      roughness: 0.2
    });
    const wallL = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.52, TABLE_HALF_Z * 2 + 0.8, 3, 0.08), curbMat);
    wallL.position.set(-TABLE_HALF_W - 0.2, 0.24, 0);
    wallL.castShadow = true;
    const wallR = wallL.clone();
    wallR.position.x = TABLE_HALF_W + 0.2;

    const guideL = new THREE.Mesh(createRoundedBoxGeometry(0.06, 0.06, TABLE_HALF_Z * 2 + 0.4, 2, 0.02), stripMat);
    guideL.position.set(-TABLE_HALF_W - 0.01, 0.34, 0);
    const guideR = guideL.clone();
    guideR.position.x = TABLE_HALF_W + 0.01;

    const courtMarkMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.28
    });
    const centerLine = new THREE.Mesh(createRoundedBoxGeometry(TABLE_HALF_W * 2 - 0.2, 0.02, 0.08, 2, 0.008), courtMarkMat);
    centerLine.position.y = 0.02;

    const centerRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.04, 10, 48), courtMarkMat);
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.025;

    const postGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.68, 16);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, curbMat);
        post.position.set(sx * (TABLE_HALF_W + 0.2), 0.34, sz * TABLE_HALF_Z);
        post.castShadow = true;
        stage.scene.add(post);
      }
    }

    stage.scene.add(tableDeck, wallL, wallR, guideL, guideR, centerLine, centerRing);

    const playerPaddle = buildHoverPaddle3D(2.35).group;
    playerPaddle.position.set(0, 0, TABLE_HALF_Z - 0.5);

    const aiPaddle = buildHoverPaddle3D(2.35, 0xfb7185, 0xf43f5e).group;
    aiPaddle.position.set(0, 0, -(TABLE_HALF_Z - 0.5));

    const puck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.41, 0.24, 28),
      new THREE.MeshPhysicalMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.14,
        metalness: 0.45,
        clearcoat: 1.0
      })
    );
    puck.position.set(0, 0.16, 0);
    puck.castShadow = true;

    // 10-Segment Instanced Puck Motion Trail
    const trailCount = 10;
    const trailInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.38
      }),
      trailCount
    );
    trailInst.frustumCulled = false;
    const trailPts: { x: number; z: number }[] = Array.from({ length: trailCount }, () => ({
      x: 0,
      z: 0
    }));
    const dummyMat = new THREE.Matrix4();

    stage.scene.add(playerPaddle, aiPaddle, puck, trailInst);

    const updatePaddleFromPointer = (e: PointerEvent) => {
      if (gameStateRef.current !== 'playing') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pongRef.current.playerX = THREE.MathUtils.clamp(
        nx * (TABLE_HALF_W - 1.15),
        -(TABLE_HALF_W - 1.15),
        TABLE_HALF_W - 1.15
      );
    };
    container.addEventListener('pointerdown', updatePaddleFromPointer);
    container.addEventListener('pointermove', updatePaddleFromPointer);

    // Register AA Overdrive Ultimate: Hyper Smash Launch + Score Surge
    stage.setOverdriveHandler(() => {
      const p = pongRef.current;
      p.vz = -19.5;
      p.vx = (Math.random() > 0.5 ? 1 : -1) * 9.5;
      addScore(120);
      stage.debris.spawn(p.puckX, 0.35, p.puckZ, 16, 0xfacc15, 9.0);
      stage.spawnFloatingText('HYPER SMASH +120!', p.puckX, 1.5, p.puckZ, '#fde047', { scale: 1.35 });
    });

    stage.startLoop((dt) => {
      if (dt <= 0) return;
      if (gameStateRef.current !== 'playing') return;

      director.tick(dt);
      const p = pongRef.current;
      const prevPlayerX = p.playerX;
      if (moveDirRef.current.left) p.playerX -= 13.0 * dt;
      if (moveDirRef.current.right) p.playerX += 13.0 * dt;
      p.playerX = THREE.MathUtils.clamp(p.playerX, -(TABLE_HALF_W - 1.18), TABLE_HALF_W - 1.18);
      const playerVelX = (p.playerX - prevPlayerX) / Math.max(0.008, dt);

      // Predictive AI with human reaction damping & progressive skill curve
      const aiSkill = director.getAiSkillLevel(p.playerGoals + 1);
      const aZ = -(TABLE_HALF_Z - 0.5);
      let desiredAiX = 0;
      if (p.vz < -0.5) {
        const timeToAi = Math.max(0, (aZ - p.puckZ) / p.vz);
        const predictedX = p.puckX + p.vx * timeToAi * (0.45 + aiSkill * 0.45);
        desiredAiX = THREE.MathUtils.clamp(predictedX, -(TABLE_HALF_W - 1.18), TABLE_HALF_W - 1.18);
      } else {
        desiredAiX = p.puckX * 0.32;
      }
      p.aiTargetX = THREE.MathUtils.damp(p.aiTargetX, desiredAiX, 6.5 + aiSkill * 4.5, dt);
      const aiMaxStep = (7.4 + aiSkill * 3.8) * dt;
      const aiDiff = p.aiTargetX - p.aiX;
      p.aiX += THREE.MathUtils.clamp(aiDiff, -aiMaxStep, aiMaxStep);
      p.aiX = THREE.MathUtils.clamp(p.aiX, -(TABLE_HALF_W - 1.18), TABLE_HALF_W - 1.18);

      playerPaddle.position.x = p.playerX;
      aiPaddle.position.x = p.aiX;
      stage.setFollowTarget(p.playerX, 0, 0, 0.22);

      const prevPuckX = p.puckX;
      const prevPuckZ = p.puckZ;
      p.puckX += p.vx * dt;
      p.puckZ += p.vz * dt;

      if (p.puckX < -TABLE_HALF_W + 0.4) {
        p.puckX = -TABLE_HALF_W + 0.4;
        p.vx = Math.abs(p.vx);
        stage.particles.burst(p.puckX, 0.25, p.puckZ, 8, 0x3b82f6, 4.5);
        stage.debris.spawn(p.puckX, 0.25, p.puckZ, 4, 0x3b82f6, 4.8);
        audioController.playSpatialSfx('bounce', -0.85, 1.0);
      } else if (p.puckX > TABLE_HALF_W - 0.4) {
        p.puckX = TABLE_HALF_W - 0.4;
        p.vx = -Math.abs(p.vx);
        stage.particles.burst(p.puckX, 0.25, p.puckZ, 8, 0x3b82f6, 4.5);
        stage.debris.spawn(p.puckX, 0.25, p.puckZ, 4, 0x3b82f6, 4.8);
        audioController.playSpatialSfx('bounce', 0.85, 1.0);
      }

      // Swept Player Paddle Deflection (anti-tunneling + paddle English spin)
      const pZ = TABLE_HALF_Z - 0.5;
      const crossedPlayerZ = p.vz > 0 && prevPuckZ <= pZ + 0.35 && p.puckZ >= pZ - 0.45;
      if (crossedPlayerZ) {
        const tHit = Math.abs(p.puckZ - prevPuckZ) > 0.001
          ? THREE.MathUtils.clamp((pZ - prevPuckZ) / (p.puckZ - prevPuckZ), 0, 1)
          : 1;
        const hitX = THREE.MathUtils.lerp(prevPuckX, p.puckX, tHit);
        if (Math.abs(hitX - p.playerX) < 1.46) {
          p.puckX = hitX;
          p.puckZ = pZ - 0.46;
          const offset = THREE.MathUtils.clamp((hitX - p.playerX) / 1.2, -1, 1);
          const englishSpin = THREE.MathUtils.clamp(playerVelX * 0.22, -3.5, 3.5);
          p.vz = -Math.min(19.5, Math.abs(p.vz) * 1.055);
          p.vx = THREE.MathUtils.clamp(offset * 10.8 + englishSpin, -13.5, 13.5);
          p.rally += 1;
          setRally(p.rally);
          director.recordSuccess(0.8);
          const styleSnap = stage.registerStyleAction(
            65 + Math.min(80, p.rally * 10),
            12,
            p.rally >= 4 ? `RALLY CHAIN x${p.rally}` : 'NEON DEFLECT'
          );
          const rallyPts = Math.round((15 + p.rally * 2) * styleSnap.multiplier);
          addScore(rallyPts);
          playerPaddle.scale.set(1.16, 1.25, 0.78);
          triggerMeshHitFlash(playerPaddle, 0.09, 0x22d3ee);
          stage.particles.burst(p.puckX, 0.3, pZ, 18, 0x22d3ee, 6.8);
          stage.triggerImpactJuice({
            x: p.puckX,
            y: 0.25,
            z: pZ,
            colorHex: 0x22d3ee,
            hitStopSec: p.rally >= 4 ? 0.028 : 0,
            trauma: 0.22,
            chromatic: p.rally >= 4 ? 0.45 : 0.22,
            shockwaveRadius: 2.6,
            debrisCount: 8,
          });
          stage.spawnFloatingText(
            p.rally >= 3 ? `RALLY x${p.rally}! +${rallyPts}` : `+${rallyPts}`,
            p.puckX,
            1.15,
            pZ - 0.3,
            p.rally >= 3 ? '#facc15' : '#22d3ee',
            { scale: p.rally >= 3 ? 1.05 : 0.82 }
          );
          audioController.playSpatialSfx('bounce', p.puckX / TABLE_HALF_W, 1.0 + Math.min(0.4, p.rally * 0.04));
        }
      }

      // Swept AI Paddle Deflection
      const crossedAiZ = p.vz < 0 && prevPuckZ >= aZ - 0.35 && p.puckZ <= aZ + 0.45;
      if (crossedAiZ) {
        const tHit = Math.abs(p.puckZ - prevPuckZ) > 0.001
          ? THREE.MathUtils.clamp((aZ - prevPuckZ) / (p.puckZ - prevPuckZ), 0, 1)
          : 1;
        const hitX = THREE.MathUtils.lerp(prevPuckX, p.puckX, tHit);
        if (Math.abs(hitX - p.aiX) < 1.38) {
          p.puckX = hitX;
          p.puckZ = aZ + 0.46;
          const offset = THREE.MathUtils.clamp((hitX - p.aiX) / 1.15, -1, 1);
          p.vz = Math.min(18.5, Math.abs(p.vz) * 1.04);
          p.vx = offset * 9.5;
          aiPaddle.scale.set(1.16, 1.25, 0.78);
          triggerMeshHitFlash(aiPaddle, 0.09, 0xf43f5e);
          stage.particles.burst(p.puckX, 0.3, aZ, 16, 0xf43f5e, 6.5);
          stage.triggerImpactJuice({
            x: p.puckX,
            y: 0.25,
            z: aZ,
            colorHex: 0xf43f5e,
            shockwaveRadius: 2.5,
            debrisCount: 6,
          });
          audioController.playSpatialSfx('bounce', p.puckX / TABLE_HALF_W, 0.92);
        }
      }

      playerPaddle.scale.lerp(_unitScale, Math.min(1, dt * 14));
      aiPaddle.scale.lerp(_unitScale, Math.min(1, dt * 14));

      if (p.puckZ < -TABLE_HALF_Z - 0.6) {
        p.playerGoals += 1;
        setPlayerGoals(p.playerGoals);
        const styleSnap = stage.registerStyleAction(210, 26, 'NEON GOAL!');
        const goalPts = Math.round(100 * styleSnap.multiplier);
        addScore(goalPts);
        stage.triggerFinisherSlowMo(p.puckX, 0.5, -TABLE_HALF_Z, 0x22d3ee);
        stage.spawnFloatingText(`GOAL! +${goalPts}`, p.puckX, 1.5, -TABLE_HALF_Z + 1.0, '#22d3ee', { scale: 1.4 });
        gameFx.triggerImpact('milestone');
        audioController.playSpatialSfx('powerup', p.puckX / TABLE_HALF_W, 1.25);
        p.puckX = 0;
        p.puckZ = 0;
        p.vz = 10.5;
        p.vx = (Math.random() - 0.5) * 8;
      }

      if (p.puckZ > TABLE_HALF_Z + 0.6) {
        recordMistake();
        p.aiGoals += 1;
        setAiGoals(p.aiGoals);
        p.rally = 0;
        setRally(0);
        stage.particles.burst(p.puckX, 0.5, TABLE_HALF_Z, 34, 0xef4444, 9.5);
        stage.triggerImpactJuice({
          x: p.puckX,
          y: 0.4,
          z: TABLE_HALF_Z,
          colorHex: 0xef4444,
          hitStopSec: 0.055,
          trauma: 0.72,
          chromatic: 0.9,
          shockwaveRadius: 5.0,
          debrisCount: 16,
        });
        stage.spawnFloatingText('AI GOAL!', p.puckX, 1.5, TABLE_HALF_Z - 1.0, '#ef4444', { scale: 1.3 });
        gameFx.triggerImpact('damage');
        audioController.playSpatialSfx('explosion', p.puckX / TABLE_HALF_W, 0.85);
        if (p.aiGoals >= 5) {
          stage.triggerFinisherSlowMo(p.puckX, 0.5, TABLE_HALF_Z, 0xef4444);
          audioController.playGameOver();
          triggerGameOver(scoreRef.current);
          return;
        }
        p.puckX = 0;
        p.puckZ = 0;
        p.vz = -10.5;
        p.vx = (Math.random() - 0.5) * 8;
      }

      puck.position.set(p.puckX, 0.16, p.puckZ);

      // Update Puck Motion Trail
      trailPts.pop();
      trailPts.unshift({ x: p.puckX, z: p.puckZ });
      for (let tIdx = 0; tIdx < trailCount; tIdx++) {
        const pt = trailPts[tIdx];
        const s = Math.max(0.18, 1 - tIdx / trailCount) * 0.85;
        dummyMat.makeScale(s, 1, s);
        dummyMat.setPosition(pt.x, 0.08, pt.z);
        trailInst.setMatrixAt(tIdx, dummyMat);
      }
      trailInst.instanceMatrix.needsUpdate = true;
    });

    return () => {
      container.removeEventListener('pointerdown', updatePaddleFromPointer);
      container.removeEventListener('pointermove', updatePaddleFromPointer);
      stage.dispose();
      stageRef.current = null;
    };
  }, [addScore, director, recordMistake, scoreRef, triggerGameOver]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-blue-500/20 touch-none select-none">
      <div ref={mountRef} className="absolute inset-0 w-full h-full touch-none" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 pr-28 sm:p-3.5 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-cyan-400">
            <Trophy className="w-3.5 h-3.5" /> ANDA {playerGoals} - {aiGoals} AI
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-amber-400 font-semibold tabular-nums">
          RALLY: {rally}x
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-blue-400" /> Geser Mouse / Sentuh / Panah Kiri-Kanan untuk Paddle 3D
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
        title="Neon Pong 3D"
        description="Adu refleks di meja Air-Hockey Neon 3D melawan AI taktis! Cetak gol dan pertahankan reli pantulan."
        themeColor="blue"
      />
    </div>
  );
}
