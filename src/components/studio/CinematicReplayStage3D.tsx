import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import {
  Camera,
  FastForward,
  Ghost,
  Pause,
  Play,
  RotateCcw,
  Swords,
} from 'lucide-react';
import { GameStats, GhostRunData } from '../../types';
import { replayService } from '../../services/replayService';
import { disposeThreeScene } from '../../utils/threeCleanup';
import { createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { performanceService } from '../../services/performanceService';

interface CinematicReplayStage3DProps {
  games: GameStats[];
}

type ReplayCameraMode = 'chase' | 'orbital' | 'top';

function buildShowcaseGhostRun(): GhostRunData {
  const points = [];
  const totalMs = 14000;
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    const angle = ratio * Math.PI * 3.5;
    const radius = 2.6 + Math.sin(ratio * Math.PI * 4) * 1.15;
    points.push({
      t: Math.round(ratio * totalMs),
      x: Math.round(Math.cos(angle) * radius * 10) / 10,
      y: Math.round(Math.sin(angle) * radius * 10) / 10,
      s: Math.round(ratio * 2450),
      a: i % 15 === 0 ? 'boost' : undefined,
    });
  }
  return {
    gameId: 'vaporwave-racer',
    score: 2450,
    durationMs: totalMs,
    recordedAt: Date.now(),
    points,
    encoding: 'delta',
    sampleIntervalMs: 100,
    gameVersion: '4.0.0',
    checksum: 'showcase',
  };
}

export const CinematicReplayStage3D: React.FC<CinematicReplayStage3DProps> = ({ games }) => {
  const navigate = useNavigate();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const savedRuns = useMemo(() => {
    const list: Array<{ game: GameStats; run: GhostRunData; isShowcase?: boolean }> = [];
    for (const g of games) {
      const ghost = replayService.getGhostRun(g.id);
      if (ghost && ghost.points && ghost.points.length >= 2) {
        list.push({ game: g, run: ghost });
      }
    }
    if (list.length === 0) {
      const fallbackGame = games.find((g) => g.id === 'vaporwave-racer') || games[0];
      if (fallbackGame) {
        list.push({ game: fallbackGame, run: buildShowcaseGhostRun(), isShowcase: true });
      }
    }
    return list;
  }, [games]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [cameraMode, setCameraMode] = useState<ReplayCameraMode>('orbital');
  const [progress, setProgress] = useState(0); // 0..1

  const activeEntry = savedRuns[selectedIndex] || savedRuns[0];
  const activeRun = activeEntry?.run;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const progressRef = useRef(progress);

  // Normalize trajectory points into 3D arena coords [-4.5..4.5]
  const normalizedTrack = useMemo(() => {
    if (!activeRun || !activeRun.points.length) {
      return [] as Array<{ tNorm: number; x: number; z: number; score: number; hasAction: boolean }>;
    }
    const pts = activeRun.points;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    pts.forEach((p, idx) => {
      const px = p.x ?? Math.cos(idx * 0.25) * 3;
      const py = p.y ?? Math.sin(idx * 0.25) * 3;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    });
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const maxT = Math.max(1, activeRun.durationMs || pts[pts.length - 1].t || 1);

    let lastScore = 0;
    return pts.map((p, idx) => {
      const px = p.x ?? Math.cos(idx * 0.25) * 3;
      const py = p.y ?? Math.sin(idx * 0.25) * 3;
      if (typeof p.s === 'number') lastScore = p.s;
      return {
        tNorm: Math.min(1, Math.max(0, p.t / maxT)),
        x: ((px - minX) / spanX - 0.5) * 8.4,
        z: ((py - minY) / spanY - 0.5) * 8.4,
        score: lastScore,
        hasAction: Boolean(p.a),
      };
    });
  }, [activeRun]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || normalizedTrack.length < 2) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070a12');
    scene.fog = new THREE.FogExp2('#070a12', 0.036);

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 80);
    camera.position.set(0, 6.2, 8.8);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(performanceService.getAdaptiveDPR());
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#bae6fd', '#0f172a', 0.8));
    const keyLight = new THREE.DirectionalLight('#fffbeb', 2.0);
    keyLight.position.set(5, 9, 5);
    scene.add(keyLight);

    // Arena Stage Floor & Neon Grid
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ color: '#0c1220', metalness: 0.4, roughness: 0.7 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const grid = new THREE.GridHelper(14, 20, '#1e3a5f', '#111827');
    grid.position.y = 0.01;
    scene.add(grid);

    // Trajectory Ribbon Line
    const vectors = normalizedTrack.map((pt) => new THREE.Vector3(pt.x, 0.35, pt.z));
    const ribbonGeo = new THREE.BufferGeometry().setFromPoints(vectors);
    const ribbonLine = new THREE.Line(
      ribbonGeo,
      new THREE.LineBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.65 })
    );
    scene.add(ribbonLine);

    // Keyframe Milestone Beacons
    normalizedTrack.forEach((pt) => {
      if (!pt.hasAction) return;
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({
          color: '#fbbf24',
          emissive: '#f59e0b',
          emissiveIntensity: 1.5,
        })
      );
      beacon.position.set(pt.x, 0.48, pt.z);
      scene.add(beacon);
    });

    // Ghost Craft Avatar (Composite 4-part holographic runner skinned with player's Hangar 3D loadout)
    const hangarVis = getResolvedHangarVisuals();
    const ghostGroup = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.95, 6),
      new THREE.MeshStandardMaterial({
        color: hangarVis.primaryHex,
        emissive: hangarVis.primaryHex,
        emissiveIntensity: 1.4,
        metalness: hangarVis.metalness,
        roughness: hangarVis.roughness,
        transparent: true,
        opacity: 0.92,
      })
    );
    hull.rotation.x = Math.PI / 2;
    ghostGroup.add(hull);

    const wing = new THREE.Mesh(
      createRoundedBoxGeometry(0.95, 0.08, 0.32, 2, 0.025),
      new THREE.MeshStandardMaterial({
        color: hangarVis.accentHex,
        emissive: hangarVis.accentHex,
        emissiveIntensity: 1.25,
      })
    );
    wing.position.z = -0.15;
    ghostGroup.add(wing);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.035, 10, 24),
      new THREE.MeshStandardMaterial({
        color: hangarVis.trailHex,
        emissive: hangarVis.trailHex,
        emissiveIntensity: 1.8,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.22;
    ghostGroup.add(ring);

    scene.add(ghostGroup);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(300, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const durationSec = Math.max(4, (activeRun?.durationMs || 10000) / 1000);
    let lastNow = performance.now();
    let uiSyncAccum = 0;
    let rafId = 0;

    const sampleAt = (tNorm: number) => {
      const safeT = Number.isFinite(tNorm) ? Math.max(0, Math.min(1, tNorm)) : 0;
      const idxFloat = safeT * (normalizedTrack.length - 1);
      const i0 = Math.max(0, Math.min(normalizedTrack.length - 1, Math.floor(idxFloat)));
      const i1 = Math.max(0, Math.min(normalizedTrack.length - 1, i0 + 1));
      const frac = idxFloat - i0;
      const p0 = normalizedTrack[i0] || normalizedTrack[0];
      const p1 = normalizedTrack[i1] || p0;
      return {
        x: p0.x + (p1.x - p0.x) * frac,
        z: p0.z + (p1.z - p0.z) * frac,
        nextX: p1.x,
        nextZ: p1.z,
      };
    };

    const camTargetPos = new THREE.Vector3();
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (typeof document !== 'undefined' && document.hidden) {
        lastNow = now;
        return;
      }
      const dt = Math.max(0, Math.min(0.05, (now - lastNow) / 1000));
      lastNow = now;

      if (isPlayingRef.current) {
        progressRef.current = (Math.max(0, progressRef.current) + (dt * speedRef.current) / durationSec) % 1;
        uiSyncAccum += dt;
        if (uiSyncAccum >= 0.08) {
          uiSyncAccum = 0;
          setProgress(progressRef.current);
        }
      }

      const cur = sampleAt(progressRef.current);
      ghostGroup.position.set(cur.x, 0.42 + Math.sin(now * 0.006) * 0.06, cur.z);
      const dx = cur.nextX - cur.x;
      const dz = cur.nextZ - cur.z;
      if (Math.hypot(dx, dz) > 0.001) {
        ghostGroup.rotation.y = Math.atan2(dx, dz);
      }

      const mode = cameraModeRef.current;
      if (mode === 'chase') {
        const yaw = ghostGroup.rotation.y;
        const targetCamX = cur.x - Math.sin(yaw) * 3.8;
        const targetCamZ = cur.z - Math.cos(yaw) * 3.8;
        camTargetPos.set(targetCamX, 2.6, targetCamZ);
        camera.position.lerp(camTargetPos, 0.1);
        camera.lookAt(cur.x, 0.4, cur.z);
      } else if (mode === 'top') {
        camTargetPos.set(0, 12.5, 0.2);
        camera.position.lerp(camTargetPos, 0.1);
        camera.lookAt(0, 0, 0);
      } else {
        const orbitAngle = now * 0.00035;
        camTargetPos.set(Math.cos(orbitAngle) * 8.6, 5.4, Math.sin(orbitAngle) * 8.6);
        camera.position.lerp(camTargetPos, 0.08);
        camera.lookAt(cur.x * 0.4, 0.4, cur.z * 0.4);
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      disposeThreeScene(scene, renderer);
    };
  }, [normalizedTrack, activeRun?.durationMs]);

  const currentPlaybackScore = useMemo(() => {
    if (normalizedTrack.length === 0) return 0;
    const idx = Math.min(
      normalizedTrack.length - 1,
      Math.floor(progress * (normalizedTrack.length - 1))
    );
    return normalizedTrack[idx]?.score || 0;
  }, [normalizedTrack, progress]);

  const elapsedSec = ((activeRun?.durationMs || 0) * progress) / 1000;
  const totalSec = (activeRun?.durationMs || 0) / 1000;

  return (
    <div className="space-y-4" data-testid="cinematic-replay-theater">
      <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm">
            <Ghost size={17} />
            Teater Replay Sinematik 3D
          </div>
          <select
            value={selectedIndex}
            onChange={(e) => {
              setSelectedIndex(Number(e.target.value));
              progressRef.current = 0;
              setProgress(0);
            }}
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs font-semibold text-white"
          >
            {savedRuns.map((entry, idx) => (
              <option key={`${entry.game.id}_${idx}`} value={idx}>
                {entry.game.title} — PB {entry.run.score.toLocaleString()}
                {entry.isShowcase ? ' (Demo Pro)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {(['orbital', 'chase', 'top'] as ReplayCameraMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setCameraMode(mode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                cameraMode === mode
                  ? 'bg-cyan-500 text-zinc-950'
                  : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              <Camera size={12} />
              {mode === 'orbital' ? 'Orbital' : mode === 'chase' ? 'Chase Cam' : 'Top-Down'}
            </button>
          ))}
          {activeEntry && (
            <button
              onClick={() => navigate(`/game/${activeEntry.game.id}`)}
              className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Swords size={12} />
              Balap Ghost Ini
            </button>
          )}
        </div>
      </div>

      {/* 3D Replay Stage */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden">
        <div className="relative h-[380px] sm:h-[420px] w-full">
          <div ref={mountRef} className="w-full h-full" />

          {/* Telemetry Readout */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
            <div className="bg-zinc-950/95 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono">
              <span className="text-zinc-400">ARENA: </span>
              <span className="text-white font-bold">{activeEntry?.game.title}</span>
              {activeEntry?.isShowcase && (
                <span className="ml-2 text-amber-400">[SHOWCASE PRO]</span>
              )}
            </div>
            <div className="bg-zinc-950/95 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono tabular-nums">
              <span className="text-zinc-400">SKOR GHOST: </span>
              <span className="text-cyan-300 font-black">
                {currentPlaybackScore.toLocaleString()}
              </span>
              <span className="text-zinc-600 mx-1.5">/</span>
              <span className="text-zinc-300">{(activeRun?.score || 0).toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* Transport Bar */}
        <div className="border-t border-zinc-800 bg-zinc-900/95 px-4 py-3 flex flex-wrap items-center gap-3">
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            {isPlaying ? 'Jeda' : 'Putar'}
          </button>

          <button
            onClick={() => {
              progressRef.current = 0;
              setProgress(0);
              setIsPlaying(true);
            }}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
            title="Ulangi Replay"
          >
            <RotateCcw size={13} />
          </button>

          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => {
              const v = Number(e.target.value) / 1000;
              progressRef.current = v;
              setProgress(v);
            }}
            className="flex-1 min-w-[140px] accent-cyan-400 cursor-pointer"
          />

          <span className="text-xs font-mono text-zinc-400 tabular-nums w-24 text-right">
            {elapsedSec.toFixed(1)}s / {totalSec.toFixed(1)}s
          </span>

          <div className="flex items-center gap-1">
            {([0.5, 1, 2] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded-md font-mono text-[11px] font-bold cursor-pointer ${
                  speed === sp
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
