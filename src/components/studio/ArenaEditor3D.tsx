import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CheckCircle2,
  Copy,
  Eraser,
  Flag,
  Layers,
  Play,
  Redo2,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Square,
  Undo2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  UgcArenaTheme,
  UgcCustomLevel,
  ugcLevelService,
  UgcTileType,
} from '../../services/ugcLevelService';
import { disposeObject3D, disposeThreeScene } from '../../utils/threeCleanup';
import { createRoundedBoxGeometry } from '../../utils/proceduralModels3D';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { audioController } from '../../sdk/audioController';
import { performanceService } from '../../services/performanceService';
import { useToast } from '../../utils/ToastContext';

interface ArenaEditor3DProps {
  authorName: string;
  initialArena?: UgcCustomLevel | null;
  onPublished?: (level: UgcCustomLevel) => void;
}

const GRID_SIZE = 8;

const PALETTE: Array<{
  type: UgcTileType;
  label: string;
  color: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { type: 1, label: 'Dinding', color: '#38bdf8', icon: Square },
  { type: 2, label: 'Energy Orb', color: '#f59e0b', icon: Sparkles },
  { type: 3, label: 'Laser Hazard', color: '#f43f5e', icon: ShieldAlert },
  { type: 5, label: 'Jump Pad', color: '#10b981', icon: Zap },
  { type: 6, label: 'Start Pad', color: '#a855f7', icon: Play },
  { type: 4, label: 'Goal Portal', color: '#22d3ee', icon: Flag },
  { type: 0, label: 'Hapus', color: '#52525b', icon: Eraser },
];

const THEME_PALETTES: Record<
  UgcArenaTheme,
  { bg: string; floor: string; grid: string; wall: string; wallEmissive: string }
> = {
  'cyber-grid': {
    bg: '#090d16',
    floor: '#0f172a',
    grid: '#1e293b',
    wall: '#1e3a5f',
    wallEmissive: '#0ea5e9',
  },
  'solar-citadel': {
    bg: '#120d08',
    floor: '#1c140d',
    grid: '#3b2612',
    wall: '#5c3317',
    wallEmissive: '#f59e0b',
  },
  'void-obsidian': {
    bg: '#0b0814',
    floor: '#140f24',
    grid: '#2b1e4a',
    wall: '#311a54',
    wallEmissive: '#a855f7',
  },
};

function createStarterTiles(): UgcTileType[] {
  const tiles = Array<UgcTileType>(GRID_SIZE * GRID_SIZE).fill(0);
  tiles[0] = 6; // Start
  tiles[GRID_SIZE * GRID_SIZE - 1] = 4; // Goal
  tiles[9] = 1;
  tiles[10] = 1;
  tiles[18] = 2;
  tiles[27] = 5;
  tiles[36] = 3;
  tiles[45] = 2;
  tiles[52] = 1;
  return tiles;
}

export const ArenaEditor3D: React.FC<ArenaEditor3DProps> = ({
  authorName,
  initialArena,
  onPublished,
}) => {
  const { showToast } = useToast();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [title, setTitle] = useState(initialArena?.title || 'Neon Gauntlet 3D');
  const [theme, setTheme] = useState<UgcArenaTheme>(initialArena?.theme || 'cyber-grid');
  const [tiles, setTiles] = useState<UgcTileType[]>(
    () => (initialArena?.tiles ? [...initialArena.tiles] : createStarterTiles())
  );
  const [heights, setHeights] = useState<number[]>(
    () => (initialArena?.heights ? [...initialArena.heights] : Array(GRID_SIZE * GRID_SIZE).fill(1))
  );
  const [selectedBrush, setSelectedBrush] = useState<UgcTileType>(1);
  const [brushHeight, setBrushHeight] = useState<number>(1);
  const [topDownView, setTopDownView] = useState(false);

  // Undo / Redo history
  const [history, setHistory] = useState<Array<{ tiles: UgcTileType[]; heights: number[] }>>([]);
  const [future, setFuture] = useState<Array<{ tiles: UgcTileType[]; heights: number[] }>>([]);

  // Live 3D Test-Play State
  const [isTesting, setIsTesting] = useState(false);
  const [verifiedClear, setVerifiedClear] = useState<boolean>(Boolean(initialArena?.verifiedClear));
  const [testOrbsCollected, setTestOrbsCollected] = useState(0);
  const [testStatus, setTestStatus] = useState<string>('Klik ubin 3D untuk membangun arena.');
  const [isPublishing, setIsPublishing] = useState(false);

  // Sync if user loads a community arena from Gallery tab
  useEffect(() => {
    if (!initialArena) return;
    setTitle(initialArena.title);
    setTheme(initialArena.theme || 'cyber-grid');
    setTiles([...initialArena.tiles]);
    setHeights(
      initialArena.heights && initialArena.heights.length === initialArena.tiles.length
        ? [...initialArena.heights]
        : Array(initialArena.tiles.length).fill(1)
    );
    setVerifiedClear(Boolean(initialArena.verifiedClear));
    setIsTesting(false);
  }, [initialArena]);

  const validation = useMemo(
    () => ugcLevelService.validateArena3D({ gridSize: GRID_SIZE, tiles }),
    [tiles]
  );

  // Mutable refs for Three.js loop & click painting
  const tilesRef = useRef(tiles);
  tilesRef.current = tiles;
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  const brushRef = useRef(selectedBrush);
  brushRef.current = selectedBrush;
  const brushHeightRef = useRef(brushHeight);
  brushHeightRef.current = brushHeight;
  const isTestingRef = useRef(isTesting);
  isTestingRef.current = isTesting;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const blocksGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const playerMeshRef = useRef<THREE.Mesh | null>(null);
  const playerPosRef = useRef({ r: 0, c: 0, jumpT: 0 });
  const collectedOrbsRef = useRef<Set<number>>(new Set());

  const applyTileAt = useCallback((idx: number) => {
    if (isTestingRef.current) return;
    if (idx < 0 || idx >= GRID_SIZE * GRID_SIZE) return;
    const brush = brushRef.current;
    const h = brushHeightRef.current;

    setHistory((prev) => [...prev.slice(-19), { tiles: [...tilesRef.current], heights: [...heightsRef.current] }]);
    setFuture([]);
    setVerifiedClear(false);

    setTiles((prev) => {
      const next = [...prev];
      // Ensure only 1 Start Pad exists for clean gameplay
      if (brush === 6) {
        for (let i = 0; i < next.length; i++) {
          if (next[i] === 6) next[i] = 0;
        }
      }
      next[idx] = brush;
      return next;
    });
    setHeights((prev) => {
      const next = [...prev];
      next[idx] = brush === 1 ? h : 1;
      return next;
    });
    audioController.playClick();
  }, []);

  // Build 3D Arena Scene Graph
  const rebuildBlocks = useCallback(() => {
    const group = blocksGroupRef.current;
    const scene = sceneRef.current;
    if (!group || !scene) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject3D(child);
    }

    const pal = THEME_PALETTES[theme];
    scene.background = new THREE.Color(pal.bg);

    const offset = (GRID_SIZE - 1) / 2;

    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const r = Math.floor(i / GRID_SIZE);
      const c = i % GRID_SIZE;
      const wx = c - offset;
      const wz = r - offset;
      const t = tiles[i];
      const h = heights[i] || 1;

      if (t === 1) {
        const wallH = 0.55 * h + 0.25;
        const mesh = new THREE.Mesh(
          createRoundedBoxGeometry(0.9, wallH, 0.9, 2, 0.06),
          new THREE.MeshStandardMaterial({
            color: pal.wall,
            emissive: pal.wallEmissive,
            emissiveIntensity: 0.25 + h * 0.1,
            metalness: 0.65,
            roughness: 0.3,
          })
        );
        mesh.position.set(wx, wallH / 2, wz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      } else if (t === 2 && !collectedOrbsRef.current.has(i)) {
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.26, 1),
          new THREE.MeshStandardMaterial({
            color: '#fbbf24',
            emissive: '#f59e0b',
            emissiveIntensity: 1.4,
            metalness: 0.2,
            roughness: 0.15,
          })
        );
        orb.position.set(wx, 0.52, wz);
        orb.userData.spin = true;
        group.add(orb);
      } else if (t === 3) {
        const hazard = new THREE.Mesh(
          new THREE.ConeGeometry(0.32, 0.72, 4),
          new THREE.MeshStandardMaterial({
            color: '#fb7185',
            emissive: '#f43f5e',
            emissiveIntensity: 1.5,
            roughness: 0.2,
          })
        );
        hazard.position.set(wx, 0.36, wz);
        group.add(hazard);
      } else if (t === 4) {
        const portal = new THREE.Mesh(
          new THREE.TorusGeometry(0.36, 0.08, 12, 24),
          new THREE.MeshStandardMaterial({
            color: '#22d3ee',
            emissive: '#22d3ee',
            emissiveIntensity: 2.0,
            roughness: 0.1,
          })
        );
        portal.position.set(wx, 0.56, wz);
        portal.userData.spin = true;
        group.add(portal);
      } else if (t === 5) {
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.42, 0.14, 18),
          new THREE.MeshStandardMaterial({
            color: '#34d399',
            emissive: '#10b981',
            emissiveIntensity: 1.2,
            roughness: 0.2,
          })
        );
        pad.position.set(wx, 0.07, wz);
        group.add(pad);
      } else if (t === 6) {
        const startPad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.4, 0.44, 0.12, 6),
          new THREE.MeshStandardMaterial({
            color: '#c084fc',
            emissive: '#a855f7',
            emissiveIntensity: 1.1,
            roughness: 0.25,
          })
        );
        startPad.position.set(wx, 0.06, wz);
        group.add(startPad);
      }
    }
  }, [tiles, heights, theme]);

  // Mount Three.js Editor Viewport
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d16');
    sceneRef.current = scene;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(320, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
    camera.position.set(6.8, 7.2, 7.6);
    cameraRef.current = camera;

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

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.2, 0);
    controls.minDistance = 5.5;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.46;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#e0f2fe', '#0f172a', 0.9));
    const dirLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    dirLight.position.set(6, 10, 5);
    scene.add(dirLight);
    const rim = new THREE.DirectionalLight('#38bdf8', 1.1);
    rim.position.set(-6, 5, -6);
    scene.add(rim);

    // Interactive Clickable Base Board
    const board = new THREE.Mesh(
      createRoundedBoxGeometry(GRID_SIZE, 0.24, GRID_SIZE, 3, 0.06),
      new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.45, roughness: 0.65 })
    );
    board.position.y = -0.12;
    scene.add(board);

    const gridHelper = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, '#334155', '#1e293b');
    gridHelper.position.y = 0.01;
    scene.add(gridHelper);

    const pickPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    pickPlane.rotation.x = -Math.PI / 2;
    pickPlane.position.y = 0.02;
    scene.add(pickPlane);

    const blocksGroup = new THREE.Group();
    scene.add(blocksGroup);
    blocksGroupRef.current = blocksGroup;

    // Live Test-Play Avatar Mesh skinned with equipped Hangar 3D colors
    const hangarVis = getResolvedHangarVisuals();
    const playerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 20, 16),
      new THREE.MeshStandardMaterial({
        color: hangarVis.primaryHex,
        emissive: hangarVis.accentHex,
        emissiveIntensity: 1.5,
        metalness: hangarVis.metalness,
        roughness: hangarVis.roughness,
      })
    );
    playerMesh.visible = false;
    scene.add(playerMesh);
    playerMeshRef.current = playerMesh;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (isTestingRef.current) return;
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(pickPlane);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const c = Math.floor(pt.x + GRID_SIZE / 2);
        const r = Math.floor(pt.z + GRID_SIZE / 2);
        if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
          applyTileAt(r * GRID_SIZE + c);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = (t: number) => {
      rafId = requestAnimationFrame(animate);
      if (typeof document !== 'undefined' && document.hidden) return;
      blocksGroup.children.forEach((child) => {
        if (child.userData.spin) {
          child.rotation.y = t * 0.0022;
        }
      });

      if (playerMesh.visible) {
        const offset = (GRID_SIZE - 1) / 2;
        const targetX = playerPosRef.current.c - offset;
        const targetZ = playerPosRef.current.r - offset;
        playerMesh.position.x += (targetX - playerMesh.position.x) * 0.28;
        playerMesh.position.z += (targetZ - playerMesh.position.z) * 0.28;
        if (playerPosRef.current.jumpT > 0) {
          playerPosRef.current.jumpT = Math.max(0, playerPosRef.current.jumpT - 0.06);
        }
        const hop = Math.sin(playerPosRef.current.jumpT * Math.PI) * 1.1;
        playerMesh.position.y = 0.42 + hop;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeThreeScene(scene, renderer);
      sceneRef.current = null;
      blocksGroupRef.current = null;
    };
  }, [applyTileAt]);

  useEffect(() => {
    rebuildBlocks();
  }, [rebuildBlocks]);

  // Camera view preset switch
  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (topDownView) {
      cam.position.set(0.01, 12.2, 0.01);
    } else {
      cam.position.set(6.8, 7.2, 7.6);
    }
    ctrl.target.set(0, 0.2, 0);
    ctrl.update();
  }, [topDownView]);

  const startTestPlay = () => {
    if (!validation.hasGoal) {
      showToast('Goal Portal Diperlukan', validation.message, 'error');
      return;
    }
    const startIdx = tiles.findIndex((t) => t === 6);
    const origin = startIdx >= 0 ? startIdx : 0;
    const r = Math.floor(origin / GRID_SIZE);
    const c = origin % GRID_SIZE;
    playerPosRef.current = { r, c, jumpT: 0 };
    collectedOrbsRef.current = new Set();
    setTestOrbsCollected(0);
    setIsTesting(true);
    setTestStatus('Mode Uji 3D Aktif! Gunakan WASD / Panah untuk mencapai Goal Portal.');
    if (playerMeshRef.current) {
      const offset = (GRID_SIZE - 1) / 2;
      playerMeshRef.current.position.set(c - offset, 0.42, r - offset);
      playerMeshRef.current.visible = true;
    }
    rebuildBlocks();
    audioController.announce('round-start');
  };

  const stopTestPlay = () => {
    setIsTesting(false);
    collectedOrbsRef.current = new Set();
    if (playerMeshRef.current) playerMeshRef.current.visible = false;
    setTestStatus('Kembali ke Mode Editor. Klik ubin 3D untuk mengubah desain.');
    rebuildBlocks();
  };

  const moveTestPlayer = useCallback(
    (dr: number, dc: number) => {
      if (!isTestingRef.current) return;
      const curR = playerPosRef.current.r;
      const curC = playerPosRef.current.c;
      const curTile = tilesRef.current[curR * GRID_SIZE + curC];
      const step = curTile === 5 ? 2 : 1;

      const nr = curR + dr * step;
      const nc = curC + dc * step;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) return;
      const nextIdx = nr * GRID_SIZE + nc;
      const nextTile = tilesRef.current[nextIdx];
      if (nextTile === 1) {
        audioController.playSpatial3DSfx('hit', nc - 3.5, nr - 3.5, 0.7);
        return;
      }

      playerPosRef.current = { r: nr, c: nc, jumpT: step === 2 ? 1 : 0.25 };
      if (step === 2) {
        audioController.playSpatial3DSfx('jump', nc - 3.5, nr - 3.5, 1.2);
      }

      if (nextTile === 3) {
        // Hazard resets player to start
        const startIdx = tilesRef.current.findIndex((t) => t === 6);
        const origin = startIdx >= 0 ? startIdx : 0;
        playerPosRef.current = { r: Math.floor(origin / GRID_SIZE), c: origin % GRID_SIZE, jumpT: 0 };
        audioController.playSpatial3DSfx('hit', nc - 3.5, nr - 3.5, 0.5);
        setTestStatus('Terkena Laser Hazard! Dikembalikan ke titik Start.');
        return;
      }

      if (nextTile === 2 && !collectedOrbsRef.current.has(nextIdx)) {
        collectedOrbsRef.current.add(nextIdx);
        setTestOrbsCollected(collectedOrbsRef.current.size);
        audioController.playSpatial3DSfx('score', nc - 3.5, nr - 3.5, 1.15);
        rebuildBlocks();
      }

      if (nextTile === 4) {
        setVerifiedClear(true);
        audioController.playPowerup();
        audioController.announce('victory');
        setTestStatus('Goal Portal tercapai! Arena terverifikasi siap dipublikasikan.');
        showToast('Arena Terverifikasi!', 'Kamu berhasil menaklukkan arena 3D buatanmu sendiri!', 'success');
        setIsTesting(false);
        if (playerMeshRef.current) playerMeshRef.current.visible = false;
        collectedOrbsRef.current = new Set();
        rebuildBlocks();
      }
    },
    [rebuildBlocks, showToast]
  );

  // Keyboard listener for Live Test-Play
  useEffect(() => {
    if (!isTesting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        moveTestPlayer(-1, 0);
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        moveTestPlayer(1, 0);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        moveTestPlayer(0, -1);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        moveTestPlayer(0, 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTesting, moveTestPlayer]);

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [{ tiles: [...tiles], heights: [...heights] }, ...f.slice(0, 19)]);
    setHistory((h) => h.slice(0, -1));
    setTiles(prev.tiles);
    setHeights(prev.heights);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setHistory((h) => [...h.slice(-19), { tiles: [...tiles], heights: [...heights] }]);
    setFuture((f) => f.slice(1));
    setTiles(next.tiles);
    setHeights(next.heights);
  };

  const handleCopyShareCode = async () => {
    const code = ugcLevelService.encodeLevelCode({
      title,
      author: authorName,
      gameId: 'maze-runner',
      theme,
      gridSize: GRID_SIZE,
      tiles,
      heights,
    });
    try {
      await navigator.clipboard.writeText(code);
      showToast('Kode Arena Disalin', 'Tempel kode ZGLVL-... di Galeri Komunitas untuk berbagi.', 'success');
    } catch {
      showToast('Kode Arena Siap', code.slice(0, 42) + '...', 'info');
    }
  };

  const handlePublish = async () => {
    if (!validation.valid) {
      showToast('Arena Belum Valid', validation.message, 'error');
      return;
    }
    setIsPublishing(true);
    try {
      const { saved, syncedToCloud } = await ugcLevelService.publishArena({
        id: `arena_${Date.now()}`,
        title,
        author: authorName || 'Commander',
        gameId: 'maze-runner',
        theme,
        gridSize: GRID_SIZE,
        tiles,
        heights,
        isPublic: true,
        verifiedClear,
        createdAt: Date.now(),
      });
      audioController.playPowerup();
      showToast(
        'Arena Dipublikasikan!',
        syncedToCloud
          ? `${saved.title} tersimpan ke Galeri Cloud Komunitas.`
          : `${saved.title} tersimpan ke Galeri Lokal & siap dibagikan dengan kode.`,
        'success'
      );
      onPublished?.(saved);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="arena-editor-3d">
      {/* Top Toolbar */}
      <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <input
            type="text"
            maxLength={48}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Judul Arena 3D..."
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-cyan-500 w-56"
          />
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as UgcArenaTheme)}
            className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200"
          >
            <option value="cyber-grid">Tema: Cyber Grid</option>
            <option value="solar-citadel">Tema: Solar Citadel</option>
            <option value="void-obsidian">Tema: Void Obsidian</option>
          </select>
          <button
            onClick={() => setTopDownView((v) => !v)}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
          >
            Kamera: {topDownView ? 'Top-Down' : '3D Orbit'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-35 cursor-pointer"
            title="Undo"
          >
            <Undo2 size={14} />
          </button>
          <button
            onClick={handleRedo}
            disabled={future.length === 0}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-35 cursor-pointer"
            title="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            onClick={() => {
              setTiles(createStarterTiles());
              setHeights(Array(GRID_SIZE * GRID_SIZE).fill(1));
              setVerifiedClear(false);
            }}
            className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
            title="Reset Template"
          >
            <RotateCcw size={14} />
          </button>

          {!isTesting ? (
            <button
              onClick={startTestPlay}
              data-testid="editor-test-play-btn"
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play size={13} />
              Uji Main 3D
            </button>
          ) : (
            <button
              onClick={stopTestPlay}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black cursor-pointer"
            >
              Selesai Uji
            </button>
          )}

          <button
            onClick={handleCopyShareCode}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs font-bold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy size={13} />
            Kode
          </button>

          <button
            onClick={handlePublish}
            disabled={isPublishing}
            data-testid="editor-publish-btn"
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload size={13} />
            {isPublishing ? 'Menyimpan...' : 'Publikasi Arena'}
          </button>
        </div>
      </div>

      {/* Interactive 3D Viewport + Bottom Palette */}
      <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden">
        <div className="relative h-[400px] sm:h-[440px] w-full">
          <div ref={mountRef} className="w-full h-full" />

          {/* Status Readout (Solid surface, no backdrop-blur) */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto bg-zinc-950/95 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200">
              {testStatus}
            </div>
            <div className="pointer-events-auto flex items-center gap-2 bg-zinc-950/95 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono">
              {verifiedClear ? (
                <span className="text-emerald-400 inline-flex items-center gap-1 font-bold">
                  <CheckCircle2 size={13} /> TERVERIFIKASI
                </span>
              ) : (
                <span className={validation.valid ? 'text-cyan-400' : 'text-amber-400'}>
                  {validation.valid ? 'Jalur Valid' : 'Butuh Jalur'}
                </span>
              )}
              {isTesting && (
                <span className="text-amber-300 tabular-nums">· Orb: {testOrbsCollected}</span>
              )}
            </div>
          </div>

          {/* Mobile / Quick D-Pad during Live Test-Play */}
          {isTesting && (
            <div className="absolute bottom-3 right-3 bg-zinc-950/95 border border-zinc-700 rounded-xl p-2 grid grid-cols-3 gap-1 w-28">
              <div />
              <button
                onClick={() => moveTestPlayer(-1, 0)}
                className="h-8 rounded bg-zinc-800 hover:bg-cyan-500 hover:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                ▲
              </button>
              <div />
              <button
                onClick={() => moveTestPlayer(0, -1)}
                className="h-8 rounded bg-zinc-800 hover:bg-cyan-500 hover:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                ◀
              </button>
              <button
                onClick={() => moveTestPlayer(1, 0)}
                className="h-8 rounded bg-zinc-800 hover:bg-cyan-500 hover:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                ▼
              </button>
              <button
                onClick={() => moveTestPlayer(0, 1)}
                className="h-8 rounded bg-zinc-800 hover:bg-cyan-500 hover:text-zinc-950 text-xs font-bold cursor-pointer"
              >
                ▶
              </button>
            </div>
          )}
        </div>

        {/* Bottom Tile Palette & Elevation Bar */}
        <div className="border-t border-zinc-800 bg-zinc-900/95 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PALETTE.map((item) => {
              const Icon = item.icon;
              const active = selectedBrush === item.type;
              return (
                <button
                  key={item.type}
                  onClick={() => setSelectedBrush(item.type)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500 text-zinc-950 border-cyan-400'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: active ? '#09090b' : item.color }}
                  />
                  <Icon size={12} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-400 inline-flex items-center gap-1 font-mono">
              <Layers size={13} /> Tinggi Dinding:
            </span>
            {[1, 2, 3].map((lvl) => (
              <button
                key={lvl}
                onClick={() => setBrushHeight(lvl)}
                className={`w-7 h-7 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                  brushHeight === lvl
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Validation Footer */}
      <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
        <span>{validation.message}</span>
        <span className="font-mono text-zinc-500">Grid 8x8 · Klik ubin untuk cat · Drag untuk orbit 3D</span>
      </div>
    </div>
  );
};
