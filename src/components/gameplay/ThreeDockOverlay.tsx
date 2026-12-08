import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  CameraPreset3D,
  QualityLevel3D,
  STUDIO_ATMOSPHERES_3D,
  StudioAtmosphere3D,
  GameDifficultyMode3D,
  DIFFICULTY_MODES_3D,
  ArenaWeather3D,
  ARENA_WEATHERS_3D,
  StyleSnapshot3D,
  ThreeStageController,
} from '../../utils/threeStage';
import {
  Eye,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Palette,
  Gauge,
  Flame,
  CloudRain,
  Headphones,
  HelpCircle,
  X,
  Camera,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Zap,
  FastForward,
  Download,
} from 'lucide-react';
import { audioController } from '../../sdk/audioController';

interface ThreeDockOverlayProps {
  cameraPreset: CameraPreset3D;
  onSelectPreset: (preset: CameraPreset3D) => void;
  quality?: QualityLevel3D;
  onCycleQuality?: () => void;
  extraControls?: React.ReactNode;
  presetLabels?: Partial<Record<CameraPreset3D, string>>;
}

const DEFAULT_STYLE_SNAPSHOT: StyleSnapshot3D = {
  rank: 'D',
  points: 0,
  nextRankPoints: 100,
  progress: 0,
  multiplier: 1.0,
  colorCss: '#94a3b8',
  label: 'Dismal',
  lastAction: '',
  overdriveCharge: 0,
  overdriveReady: false,
  overdriveActive: false,
};

export const ThreeDockOverlay: React.FC<ThreeDockOverlayProps> = ({
  cameraPreset,
  onSelectPreset,
  quality = 'ultra',
  onCycleQuality,
  extraControls,
  presetLabels
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 640;
    }
    return false;
  });
  const [atmosphere, setAtmosphere] = useState<StudioAtmosphere3D>(() => {
    const active = ThreeStageController.getActiveStage();
    if (active) return active.getAtmosphere();
    try {
      const saved = localStorage.getItem('zigame_3d_atmosphere') as StudioAtmosphere3D | null;
      if (saved && STUDIO_ATMOSPHERES_3D[saved]) return saved;
    } catch {}
    return 'cyber-neon';
  });
  const [difficultyMode, setDifficultyMode] = useState<GameDifficultyMode3D>(() => {
    const active = ThreeStageController.getActiveStage();
    if (active) return active.getDifficultyMode();
    try {
      const saved = localStorage.getItem('zigame_3d_difficulty') as GameDifficultyMode3D | null;
      if (saved && DIFFICULTY_MODES_3D[saved]) return saved;
    } catch {}
    return 'normal';
  });
  const [weather, setWeather] = useState<ArenaWeather3D>(() => {
    const active = ThreeStageController.getActiveStage();
    if (active) return active.getWeather();
    try {
      const saved = localStorage.getItem('zigame_3d_weather') as ArenaWeather3D | null;
      if (saved && ARENA_WEATHERS_3D[saved]) return saved;
    } catch {}
    return 'clear';
  });
  const [fps, setFps] = useState<number>(60);
  const [drsScale, setDrsScale] = useState<number>(1.0);
  const [spatialAudio, setSpatialAudio] = useState<boolean>(() => audioController.isSpatialAudioEnabled());
  const [showQuickHelp, setShowQuickHelp] = useState<boolean>(false);
  const [photoMode, setPhotoMode] = useState<boolean>(false);
  const [photoSavedFeedback, setPhotoSavedFeedback] = useState<boolean>(false);
  const [introActive, setIntroActive] = useState<boolean>(false);
  const [styleSnap, setStyleSnap] = useState<StyleSnapshot3D>(DEFAULT_STYLE_SNAPSHOT);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  const handleCycleAtmosphere = useCallback(() => {
    audioController.playClick();
    const active = ThreeStageController.getActiveStage();
    if (active) {
      const next = active.cycleAtmosphere();
      active.triggerShockwave(0, 0.08, 0, STUDIO_ATMOSPHERES_3D[next].accentColor, 6.0, 0.48);
      setAtmosphere(next);
    } else {
      const keys = Object.keys(STUDIO_ATMOSPHERES_3D) as StudioAtmosphere3D[];
      const next = keys[(keys.indexOf(atmosphere) + 1) % keys.length];
      setAtmosphere(next);
    }
  }, [atmosphere]);

  const handleCycleDifficulty = useCallback(() => {
    audioController.playPowerup();
    const active = ThreeStageController.getActiveStage();
    let next: GameDifficultyMode3D;
    if (active) {
      next = active.cycleDifficultyMode();
      const shockColor = next === 'boss-rush' ? 0xf43f5e : next === 'hardcore' ? 0xf59e0b : 0x22d3ee;
      active.triggerShockwave(0, 0.08, 0, shockColor, 6.5, 0.5);
    } else {
      const keys = Object.keys(DIFFICULTY_MODES_3D) as GameDifficultyMode3D[];
      next = keys[(keys.indexOf(difficultyMode) + 1) % keys.length];
    }
    setDifficultyMode(next);
    if (next === 'boss-rush') {
      audioController.setBgmTrack('boss-battle');
      audioController.setBgmIntensity('critical');
    } else if (next === 'hardcore') {
      audioController.setBgmIntensity('high');
    } else {
      audioController.setBgmIntensity('normal');
    }
  }, [difficultyMode]);

  const handleCycleWeather = useCallback(() => {
    audioController.playClick();
    const active = ThreeStageController.getActiveStage();
    if (active) {
      const next = active.cycleWeather();
      active.triggerShockwave(0, 0.08, 0, ARENA_WEATHERS_3D[next].colorHex, 5.2, 0.42);
      setWeather(next);
    } else {
      const keys = Object.keys(ARENA_WEATHERS_3D) as ArenaWeather3D[];
      const next = keys[(keys.indexOf(weather) + 1) % keys.length];
      setWeather(next);
    }
  }, [weather]);

  const handleTogglePhotoMode = useCallback(() => {
    const active = ThreeStageController.getActiveStage();
    if (!active) return;
    audioController.playClick();
    const next = active.togglePhotoMode();
    setPhotoMode(next);
    if (next) setShowQuickHelp(false);
  }, []);

  const handleActivateOverdrive = useCallback(() => {
    const active = ThreeStageController.getActiveStage();
    if (!active) return;
    if (active.activateOverdrive()) {
      setStyleSnap(active.getStyleSnapshot());
    }
  }, []);

  const handleCapturePhoto = useCallback(() => {
    const active = ThreeStageController.getActiveStage();
    if (!active) return;
    audioController.playClick();
    const data = active.capturePhotoSnapshot();
    if (data) {
      setPhotoSavedFeedback(true);
      window.setTimeout(() => setPhotoSavedFeedback(false), 1800);
    }
  }, []);

  useEffect(() => {
    let tickCount = 0;
    let prevIntro: boolean | null = null;
    let prevPhoto: boolean | null = null;
    let prevStyleKey = '';
    let prevFps = -1;
    let prevDrs = -1;
    let prevAtmo: StudioAtmosphere3D | null = null;
    let prevDiff: GameDifficultyMode3D | null = null;
    let prevWeather: ArenaWeather3D | null = null;

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const active = ThreeStageController.getActiveStage();
      if (!active) return;
      tickCount++;

      const nextIntro = active.isIntroActive();
      if (nextIntro !== prevIntro) {
        prevIntro = nextIntro;
        setIntroActive(nextIntro);
      }

      const nextPhoto = active.isPhotoModeActive();
      if (nextPhoto !== prevPhoto) {
        prevPhoto = nextPhoto;
        setPhotoMode(nextPhoto);
      }

      const snap = active.getStyleSnapshot();
      const styleKey = `${snap.rank}|${snap.points}|${snap.overdriveCharge}|${snap.overdriveActive}|${snap.overdriveReady}|${snap.lastAction}`;
      if (styleKey !== prevStyleKey) {
        prevStyleKey = styleKey;
        setStyleSnap(snap);
      }

      if (tickCount % 4 === 0) {
        const nextFps = active.getCurrentFps();
        if (nextFps !== prevFps) {
          prevFps = nextFps;
          setFps(nextFps);
        }
        const nextDrs = active.getDrsScale();
        if (nextDrs !== prevDrs) {
          prevDrs = nextDrs;
          setDrsScale(nextDrs);
        }
        const nextAtmo = active.getAtmosphere();
        if (nextAtmo !== prevAtmo) {
          prevAtmo = nextAtmo;
          setAtmosphere(nextAtmo);
        }
        const nextDiff = active.getDifficultyMode();
        if (nextDiff !== prevDiff) {
          prevDiff = nextDiff;
          setDifficultyMode(nextDiff);
        }
        const nextWeather = active.getWeather();
        if (nextWeather !== prevWeather) {
          prevWeather = nextWeather;
          setWeather(nextWeather);
        }
      }
    }, 180);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape' && photoMode) {
        const active = ThreeStageController.getActiveStage();
        if (active) {
          active.setPhotoMode(false);
          setPhotoMode(false);
        }
        return;
      }
      if (k === 'p') {
        handleTogglePhotoMode();
      } else if (k === 'q') {
        handleActivateOverdrive();
      } else if (k === 'h') {
        setCollapsed((prev) => !prev);
      } else if (k === 'c') {
        const order: CameraPreset3D[] = ['chase', 'isometric', 'diorama'];
        const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
        audioController.playClick();
        onSelectPreset(next);
      } else if (k === 'v') {
        handleCycleAtmosphere();
      } else if (k === 'm') {
        handleCycleDifficulty();
      } else if (k === 'w') {
        handleCycleWeather();
      } else if (e.key === '?' || (k === '/' && e.shiftKey)) {
        setShowQuickHelp((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cameraPreset,
    photoMode,
    onSelectPreset,
    handleCycleAtmosphere,
    handleCycleDifficulty,
    handleCycleWeather,
    handleTogglePhotoMode,
    handleActivateOverdrive,
  ]);

  const labels: Record<CameraPreset3D, string> = {
    chase: presetLabels?.chase || 'Chase 3D',
    isometric: presetLabels?.isometric || 'Isometric 3D',
    diorama: presetLabels?.diorama || 'Top Diorama'
  };

  const qualityLabel =
    quality === 'ultra' ? 'PBR Ultra' : quality === 'balanced' ? 'Balanced 60FPS' : 'Perf Mode';

  const activeAtmosLabel = STUDIO_ATMOSPHERES_3D[atmosphere]?.label || 'Cyber Neon';
  const activeDiffLabel = DIFFICULTY_MODES_3D[difficultyMode]?.label || 'Normal 1.0x';
  const activeWeatherLabel = ARENA_WEATHERS_3D[weather]?.label || 'Clear Studio';

  const difficultyToneClass =
    difficultyMode === 'boss-rush'
      ? 'border-rose-500/40 bg-rose-950/60 text-rose-300'
      : difficultyMode === 'hardcore'
        ? 'border-amber-500/40 bg-amber-950/60 text-amber-300'
        : 'border-white/10 bg-slate-900 text-slate-200';

  const showStyleHud =
    !photoMode && (styleSnap.points > 0 || styleSnap.overdriveCharge > 0 || styleSnap.overdriveActive);

  // Interactive 3D Photo Mode Full-Viewport Free Orbit + Clean Bar
  if (photoMode) {
    return (
      <div
        className="absolute inset-0 z-30 select-none touch-none cursor-grab active:cursor-grabbing"
        aria-label="Mode Foto 3D Interaktif"
        onPointerDown={(e) => {
          dragRef.current = { active: true, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current.x = e.clientX;
          dragRef.current.y = e.clientY;
          ThreeStageController.getActiveStage()?.adjustPhotoOrbit(-dx * 0.0085, dy * 0.0065, 0);
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
        onWheel={(e) => {
          ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0, 0, e.deltaY * 0.012);
        }}
      >
        {/* Minimal Corner Caption */}
        <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-cyan-400/30 bg-slate-950/88 px-3 py-1.5 text-[11px] font-mono text-cyan-300 shadow-lg">
          PHOTO MODE 3D · Geser untuk putar orbit · Scroll untuk zoom
        </div>

        {/* Bottom Studio Control Bar */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 bottom-5 flex justify-center px-3"
        >
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-950/92 px-3.5 py-2.5 shadow-2xl">
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(-0.35, 0, 0)}
              className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Putar Orbit Kiri"
            >
              Putar Kiri
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0.35, 0, 0)}
              className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Putar Orbit Kanan"
            >
              Putar Kanan
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0, 0, -2.0)}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Perdekat Kamera"
            >
              <ZoomIn className="h-3.5 w-3.5 text-cyan-400" />
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0, 0, 2.0)}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Perjauh Kamera"
            >
              <ZoomOut className="h-3.5 w-3.5 text-cyan-400" />
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.resetPhotoCamera()}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              title="Reset Sudut Kamera"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleCapturePhoto}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 cursor-pointer shadow-md"
              data-testid="three-photo-capture-btn"
            >
              <Download className="h-3.5 w-3.5" />
              {photoSavedFeedback ? 'Tersimpan PNG!' : 'Ambil Foto PNG'}
            </button>
            <button
              type="button"
              onClick={handleTogglePhotoMode}
              className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/70 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Keluar (P)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        className="pointer-events-none absolute inset-x-0 top-11 sm:top-2.5 z-20 flex flex-col items-center px-2 sm:px-3"
        aria-label="Kontrol Kamera dan Visual 3D"
      >
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setCollapsed((c) => !c);
          }}
          className={`pointer-events-auto min-h-[30px] sm:min-h-0 flex items-center gap-1.5 border border-white/10 bg-slate-950/88 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-900 hover:text-white whitespace-nowrap shrink-0 shadow-md ${
            collapsed ? 'rounded-full' : 'rounded-t-lg'
          }`}
          title="Sembunyikan atau tampilkan dock kontrol 3D (Shortcut: H)"
        >
          {collapsed ? (
            <>
              <Eye className="h-3 w-3 text-cyan-400 shrink-0" />
              <span className="font-semibold text-white">{labels[cameraPreset]}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-[10px] text-amber-300 font-bold">{activeDiffLabel}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-[10px] text-emerald-400 font-bold tabular-nums">{fps} FPS</span>
              <span className="hidden sm:inline text-slate-500">·</span>
              <span className="hidden sm:inline-flex items-center gap-1 text-cyan-300">
                <Palette className="h-3 w-3" />
                {activeAtmosLabel}
              </span>
              <ChevronDown className="h-3 w-3 text-slate-400 ml-0.5 shrink-0" />
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Tutup Kontrol 3D (H)</span>
            </>
          )}
        </button>

        {!collapsed && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-white/10 bg-slate-950/92 px-3 py-2 shadow-xl max-w-[94vw]"
          >
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-900 p-1">
              <span className="flex items-center gap-1 px-2 text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                <Eye className="h-3.5 w-3.5 text-cyan-400" />
                Kamera
              </span>
              {(['chase', 'isometric', 'diorama'] as CameraPreset3D[]).map((preset) => {
                const active = cameraPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    className={`min-h-[44px] sm:min-h-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-cyan-500 text-slate-950 shadow-sm font-semibold'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {labels[preset]}
                  </button>
                );
              })}
            </div>

            {/* Adaptive Difficulty Mode Switcher (Normal / Hardcore / Boss Rush) */}
            <button
              type="button"
              onClick={handleCycleDifficulty}
              className={`min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer ${difficultyToneClass}`}
              title="Ubah Mode Kesulitan & Bonus Skor (Normal / Hardcore / Boss Rush - Shortcut: M)"
              data-testid="three-difficulty-btn"
            >
              <Flame className="h-3.5 w-3.5 text-rose-400" />
              <span>{activeDiffLabel}</span>
            </button>

            {onCycleQuality && (
              <button
                type="button"
                onClick={onCycleQuality}
                className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                title="Ubah tingkat kualitas grafis 3D"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>{qualityLabel}</span>
              </button>
            )}

            {/* 3D Studio Atmosphere & Lighting Switcher (Shortcut: V) */}
            <button
              type="button"
              onClick={handleCycleAtmosphere}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              title="Ganti Atmosfer Pencahayaan & Bloom 3D (Shortcut: V)"
              data-testid="three-atmosphere-btn"
            >
              <Palette className="h-3.5 w-3.5 text-cyan-400" />
              <span>{activeAtmosLabel}</span>
            </button>

            {/* 3D Arena Weather Particle Switcher (Shortcut: W) */}
            <button
              type="button"
              onClick={handleCycleWeather}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border border-indigo-500/25 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-indigo-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              title="Ganti Efek Cuaca Partikel Arena 3D (Shortcut: W)"
              data-testid="three-weather-btn"
            >
              <CloudRain className="h-3.5 w-3.5 text-indigo-400" />
              <span>{activeWeatherLabel}</span>
            </button>

            {/* Interactive 3D Photo Mode Toggle (Shortcut: P) */}
            <button
              type="button"
              onClick={handleTogglePhotoMode}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border border-fuchsia-500/30 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-fuchsia-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              title="Buka Mode Foto 3D Interaktif: Jeda, Orbit Bebas & Unduh PNG (Shortcut: P)"
              data-testid="three-photo-mode-btn"
            >
              <Camera className="h-3.5 w-3.5 text-fuchsia-400" />
              <span className="hidden sm:inline">Foto 3D</span>
            </button>

            {/* Spatial 3D Stereo Audio Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !spatialAudio;
                setSpatialAudio(next);
                audioController.setSpatialAudioEnabled(next);
                audioController.playSpatialSfx('combo', next ? 0.5 : 0, 1.15);
              }}
              className={`min-h-[44px] sm:min-h-0 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                spatialAudio
                  ? 'border-emerald-500/30 bg-emerald-950/50 text-emerald-300'
                  : 'border-white/10 bg-slate-900 text-slate-400'
              }`}
              title="Aktifkan atau nonaktifkan Audio Spasial 3D Stereo"
              data-testid="three-spatial-audio-btn"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>{spatialAudio ? '3D Audio' : 'Mono'}</span>
            </button>

            {/* Interactive Quick Controls Guide Toggle (Shortcut: ?) */}
            <button
              type="button"
              onClick={() => {
                audioController.playClick();
                setShowQuickHelp((prev) => !prev);
              }}
              className={`min-h-[44px] sm:min-h-0 flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showQuickHelp
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              title="Tampilkan pintasan keyboard, sentuh & gamepad (?)"
              aria-label="Panduan Kontrol Cepat"
            >
              <HelpCircle className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Kontrol</span>
            </button>

            {/* Live 3D FPS + Adaptive DRS Telemetry */}
            <span
              className="hidden md:inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/90 px-2 py-1 text-[11px] font-mono font-bold text-emerald-400 tabular-nums shrink-0 whitespace-nowrap"
              title="Frame Rate WebGL 3D Real-Time & Skala Resolusi Adaptif (DRS)"
            >
              <Gauge className="h-3 w-3" />
              {fps} FPS{drsScale < 0.99 ? ` · ${Math.round(drsScale * 100)}%` : ''}
            </span>

            {extraControls}
          </div>
        )}

        {showQuickHelp && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto mt-2 w-full max-w-md rounded-xl border border-cyan-500/30 bg-slate-950/95 p-3.5 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
              <span className="text-xs font-semibold text-white">Panduan Pintasan Studio 3D AA</span>
              <button
                type="button"
                onClick={() => setShowQuickHelp(false)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup panduan kontrol"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] font-mono text-slate-300">
              <div><span className="text-cyan-400 font-bold">WASD / Panah</span> · Gerak / Arah</div>
              <div><span className="text-cyan-400 font-bold">Spasi / Klik</span> · Aksi Utama</div>
              <div><span className="text-amber-300 font-bold">Q</span> · Aktifkan Overdrive (100%)</div>
              <div><span className="text-fuchsia-300 font-bold">P</span> · Mode Foto 3D &amp; PNG</div>
              <div><span className="text-amber-300 font-bold">C</span> · Ganti Sudut Kamera 3D</div>
              <div><span className="text-amber-300 font-bold">V</span> · Ganti Atmosfer &amp; Langit</div>
              <div><span className="text-indigo-300 font-bold">W</span> · Ganti Cuaca Partikel 3D</div>
              <div><span className="text-rose-300 font-bold">M</span> · Normal / Hardcore / Boss</div>
              <div><span className="text-emerald-300 font-bold">H</span> · Sembunyikan Dock (Zen)</div>
              <div><span className="text-slate-400 font-bold">Gamepad / Touch</span> · Otomatis Aktif</div>
            </div>
          </div>
        )}
      </div>

      {/* AA Style Combo Rank (D -> SSS) & Overdrive Ultimate Gauge */}
      {showStyleHud && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute right-3 top-20 sm:top-16 z-20 w-40 rounded-xl border border-white/15 bg-slate-950/92 px-3 py-2 shadow-xl"
          data-testid="three-style-rank-hud"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span
                className="font-mono text-2xl font-black leading-none tracking-tight"
                style={{ color: styleSnap.colorCss }}
              >
                {styleSnap.rank}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {styleSnap.label}
              </span>
            </div>
            <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
              {styleSnap.multiplier.toFixed(1)}x
            </span>
          </div>

          {styleSnap.lastAction && (
            <div className="mt-0.5 truncate text-[10px] font-medium text-cyan-300">
              {styleSnap.lastAction}
            </div>
          )}

          {/* Style Rank Progress Bar */}
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${Math.round(styleSnap.progress * 100)}%`,
                backgroundColor: styleSnap.colorCss,
              }}
            />
          </div>

          {/* Overdrive Ultimate Gauge / Trigger */}
          <div className="mt-2">
            {styleSnap.overdriveReady ? (
              <button
                type="button"
                onClick={handleActivateOverdrive}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950 hover:bg-amber-300 cursor-pointer shadow-md"
                data-testid="three-overdrive-btn"
              >
                <Zap className="h-3.5 w-3.5 fill-slate-950" />
                OVERDRIVE [Q]
              </button>
            ) : styleSnap.overdriveActive ? (
              <div className="flex items-center justify-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Zap className="h-3 w-3 text-amber-300" />
                OVERDRIVE AKTIF
              </div>
            ) : (
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span className="flex items-center gap-1">
                    <Zap className="h-2.5 w-2.5 text-amber-400" />
                    OVERDRIVE
                  </span>
                  <span className="tabular-nums text-slate-200">{styleSnap.overdriveCharge}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all duration-150"
                    style={{ width: `${styleSnap.overdriveCharge}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fast 1.5s Skippable Cinematic Intro Fly-In Prompt */}
      {introActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-4">
          <button
            type="button"
            onClick={() => ThreeStageController.getActiveStage()?.skipIntroFlyIn()}
            className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-slate-950/90 px-3.5 py-1.5 text-xs font-medium text-cyan-200 shadow-xl hover:bg-slate-900 cursor-pointer"
            data-testid="three-skip-intro-btn"
          >
            <FastForward className="h-3.5 w-3.5 text-cyan-400" />
            <span>Intro Kamera 3D · Klik / Tekan tombol untuk lewati</span>
          </button>
        </div>
      )}
    </>
  );
};
