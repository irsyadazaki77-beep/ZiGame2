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
  QualityLevel3D
} from '../../utils/threeStage';
import { Brain, Sparkles, Zap } from 'lucide-react';

const PAD_COLORS = [0x06b6d4, 0xec4899, 0xfacc15, 0x22c55e];
const PAD_POSITIONS: [number, number][] = [
  [-1.65, -1.65],
  [1.65, -1.65],
  [-1.65, 1.65],
  [1.65, 1.65]
];

export default function CyberSimonGame({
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
    scoreRef
  } = useGameEngine({
    gameId: 'cyber-simon',
    onGameOver,
    onScoreUpdate
  });

  const [seqLength, setSeqLength] = useState(1);
  const [statusText, setStatusText] = useState('PERHATIKAN URUTAN');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('isometric');
  const [quality, setQuality] = useState<QualityLevel3D>('ultra');

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const simonRef = useRef({
    sequence: [0] as number[],
    playerStep: 0,
    showingSeq: true,
    showIdx: 0,
    showTimer: 0.65,
    litPad: -1,
    litTimer: 0
  });

  const handlePadInput = useCallback(
    (padIdx: number) => {
      if (gameStateRef.current !== 'playing') return;
      const st = simonRef.current;
      if (st.showingSeq) return;

      st.litPad = padIdx;
      st.litTimer = 0.28;
      audioController.playCombo(padIdx + 1);

      const stage = stageRef.current;
      const [px, pz] = PAD_POSITIONS[padIdx];
      stage?.particles.burst(px, 0.65, pz, 16, PAD_COLORS[padIdx], 6.5);

      if (st.sequence[st.playerStep] === padIdx) {
        st.playerStep += 1;
        addScore(20);
        stage?.spawnFloatingText('+20', px, 1.35, pz, PAD_COLORS[padIdx], { scale: 0.95 });
        if (st.playerStep >= st.sequence.length) {
          addScore(50);
          stage?.spawnFloatingText(`ROUND ${st.sequence.length} CLEAR! +50`, 0, 1.8, 0, '#facc15', { scale: 1.3 });
          audioController.playScore();
          stage?.kickFov(3.5);
          st.sequence.push(Math.floor(Math.random() * 4));
          setSeqLength(st.sequence.length);
          st.playerStep = 0;
          st.showingSeq = true;
          st.showIdx = 0;
          st.showTimer = 0.75;
          setStatusText('PERHATIKAN URUTAN 3D');
        }
      } else {
        stage?.particles.burst(0, 0.8, 0, 36, 0xef4444, 9.5);
        stage?.triggerTrauma(0.75);
        audioController.playExplosion();
        audioController.playGameOver();
        triggerGameOver(scoreRef.current);
      }
    },
    [addScore, scoreRef, triggerGameOver]
  );

  const handleStart = useCallback(() => {
    simonRef.current = {
      sequence: [Math.floor(Math.random() * 4)],
      playerStep: 0,
      showingSeq: true,
      showIdx: 0,
      showTimer: 0.75,
      litPad: -1,
      litTimer: 0
    };
    setSeqLength(1);
    setStatusText('PERHATIKAN URUTAN 3D');
    startWithCountdown();
  }, [startWithCountdown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1') handlePadInput(0);
      else if (e.key === '2') handlePadInput(1);
      else if (e.key === '3') handlePadInput(2);
      else if (e.key === '4') handlePadInput(3);
    };
    window.addEventListener('keydown', onKeyDown);

    const unsub = inputManager.subscribe({
      onActionDown: (action) => {
        if (action === 'UP') handlePadInput(0);
        else if (action === 'RIGHT') handlePadInput(1);
        else if (action === 'LEFT') handlePadInput(2);
        else if (action === 'DOWN') handlePadInput(3);
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, [handlePadInput]);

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
        backgroundColor: 0x080514,
        fogColor: 0x080514,
        fogDensity: 0.016,
        initialPreset: 'isometric',
        gridPrimaryColor: '#a855f7',
        gridSecondaryColor: '#110922',
        cameraPresets: {
          isometric: { position: [6.8, 9.5, 6.8], lookAt: [0, 0.3, 0], fov: 45 },
          chase: { position: [0, 7.2, 8.8], lookAt: [0, 0.3, 0], fov: 48 },
          diorama: { position: [0, 11.8, 1.2], lookAt: [0, 0, 0], fov: 45 }
        }
      });
    } catch {
      return;
    }

    stageRef.current = stage;
    setQuality(stage.getQualityLevel());

    // Build Central Synthesizer Base Chassis + Central Resonator Core + 4 Quartz Crystal Pads
    const baseHub = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.1, 0.38, 32),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        metalness: 0.85,
        roughness: 0.22,
        clearcoat: 0.9
      })
    );
    baseHub.position.y = 0.19;
    stage.scene.add(baseHub);

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 0.85,
      roughness: 0.15
    });
    const centerCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), coreMat);
    centerCrystal.position.y = 1.15;
    const centerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.055, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xa855f7 })
    );
    centerRing.rotation.x = Math.PI / 2;
    centerCrystal.add(centerRing);
    stage.scene.add(centerCrystal);

    const padMeshes: THREE.Mesh[] = [];
    const beamMeshes: THREE.Mesh[] = [];
    const padGeo = new THREE.CylinderGeometry(1.18, 1.28, 0.45, 24);
    const beamGeo = new THREE.CylinderGeometry(0.85, 1.05, 3.2, 18, 1, true);

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: PAD_COLORS[i],
        emissive: PAD_COLORS[i],
        emissiveIntensity: 0.22,
        roughness: 0.15,
        metalness: 0.3,
        clearcoat: 0.95
      });
      const mesh = new THREE.Mesh(padGeo, mat);
      mesh.position.set(PAD_POSITIONS[i][0], 0.48, PAD_POSITIONS[i][1]);
      mesh.castShadow = true;
      mesh.userData.padIdx = i;
      stage.scene.add(mesh);
      padMeshes.push(mesh);

      const bMesh = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color: PAD_COLORS[i],
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      bMesh.position.set(PAD_POSITIONS[i][0], 2.1, PAD_POSITIONS[i][1]);
      bMesh.visible = false;
      stage.scene.add(bMesh);
      beamMeshes.push(bMesh);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      if (gameStateRef.current !== 'playing') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      raycaster.setFromCamera(pointer, stage.camera);
      const hits = raycaster.intersectObjects(padMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.padIdx as number | undefined;
        if (typeof idx === 'number') handlePadInput(idx);
      }
    };

    container.addEventListener('pointerdown', onPointerDown);

    stage.setOverdriveHandler(() => {
      if (gameStateRef.current !== 'playing') return;
      const st = simonRef.current;
      const targetPad = st.sequence[st.playerStep] ?? 0;
      st.litPad = targetPad;
      st.litTimer = 0.65;
      const [px, pz] = PAD_POSITIONS[targetPad];
      stage.particles.burst(px, 0.75, pz, 28, PAD_COLORS[targetPad], 8);
      addScore(120);
      stage.spawnFloatingText('NEURAL SYNC +120!', 0, 1.85, 0, '#a855f7', { scale: 1.25 });
    });

    stage.startLoop((dt) => {
      const st = simonRef.current;

      if (gameStateRef.current === 'playing') {
        if (st.litTimer > 0) {
          st.litTimer -= dt;
          if (st.litTimer <= 0) st.litPad = -1;
        }

        if (st.showingSeq) {
          st.showTimer -= dt;
          if (st.showTimer <= 0) {
            if (st.showIdx < st.sequence.length) {
              const pIdx = st.sequence[st.showIdx];
              st.litPad = pIdx;
              st.litTimer = 0.38;
              st.showIdx += 1;
              st.showTimer = 0.58;
              audioController.playCombo(pIdx + 1);
            } else {
              st.showingSeq = false;
              setStatusText('GILIRAN ANDA!');
            }
          }
        }
      }

      centerCrystal.rotation.y += dt * 2.2;
      if (st.litPad >= 0) {
        coreMat.color.setHex(PAD_COLORS[st.litPad]);
        coreMat.emissive.setHex(PAD_COLORS[st.litPad]);
      } else {
        coreMat.color.setHex(0xa855f7);
        coreMat.emissive.setHex(0x9333ea);
      }

      for (let i = 0; i < 4; i++) {
        const m = padMeshes[i];
        const mat = m.material as THREE.MeshPhysicalMaterial;
        const isLit = st.litPad === i;
        beamMeshes[i].visible = isLit;
        mat.emissiveIntensity = THREE.MathUtils.damp(
          mat.emissiveIntensity,
          isLit ? 1.35 : 0.22,
          14,
          dt
        );
        m.position.y = THREE.MathUtils.damp(m.position.y, isLit ? 0.62 : 0.45, 14, dt);
      }
    });

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      stage.dispose();
      stageRef.current = null;
    };
  }, [handlePadInput]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-slate-950 overflow-hidden rounded-2xl border border-purple-500/20 touch-none select-none">
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-pointer touch-none" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5 pr-28 sm:pr-32">
        <div className="flex items-center gap-2 sm:gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs text-slate-200 tabular-nums">
          <span className="flex items-center gap-1 font-semibold text-purple-400">
            <Brain className="w-3.5 h-3.5" /> PANJANG NADA: {seqLength}
          </span>
          <span aria-hidden="true">·</span>
          <span>SKOR: <strong className="text-white">{score}</strong></span>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-amber-400">
          <Sparkles className="w-3.5 h-3.5" /> {statusText}
        </div>
      </div>

      <ThreeDockOverlay
        cameraPreset={cameraPreset}
        onSelectPreset={handleSelectPreset}
        quality={quality}
        onCycleQuality={handleCycleQuality}
        extraControls={
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-2 whitespace-nowrap shrink-0">
            <Zap className="w-3 h-3 text-purple-400" /> Klik Kristal 3D atau Tekan 1–4 Sesuai Urutan Cahaya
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
        title="Cyber Simon 3D"
        description="Hafalkan dan ulangi urutan pendaran kristal kuarsa 3D di atas konsol sintetis!"
        themeColor="purple"
      />
    </div>
  );
}
