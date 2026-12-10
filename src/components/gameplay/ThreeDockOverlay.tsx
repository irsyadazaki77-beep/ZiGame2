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
  SlidersHorizontal,
  Sparkles,
  Palette,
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
  Cpu,
  Smartphone,
} from 'lucide-react';
import { audioController } from '../../sdk/audioController';
import { getResolvedHangarVisuals } from '../../utils/hangarRuntime3D';
import { haptics } from '../../utils/haptics';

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
  presetLabels,
}) => {
  // Always start collapsed so 95%+ of the 3D viewport stays clean & unobstructed
  const [collapsed, setCollapsed] = useState<boolean>(true);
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
  const [spatialAudio, setSpatialAudio] = useState<boolean>(() => audioController.isSpatialAudioEnabled());
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() => haptics.isEnabled());
  const [showQuickHelp, setShowQuickHelp] = useState<boolean>(false);
  const [photoMode, setPhotoMode] = useState<boolean>(false);
  const [photoSavedFeedback, setPhotoSavedFeedback] = useState<boolean>(false);
  const [introActive, setIntroActive] = useState<boolean>(false);
  const [styleSnap, setStyleSnap] = useState<StyleSnapshot3D>(DEFAULT_STYLE_SNAPSHOT);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const hangarVisuals = !collapsed ? getResolvedHangarVisuals() : null;

  const handleCycleAtmosphere = useCallback(() => {
    audioController.playClick();
    const active = ThreeStageController.getActiveStage();
    if (active) {
      const next = active.cycleAtmosphere();
      active.triggerShockwave(0, 0.08, 0, STUDIO_ATMOSPHERES_3D[next].accentColor, 5.2, 0.42);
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
      const shockColor = next === 'boss-rush' ? 0xf43f5e : next === 'hardcore' ? 0xf59e0b : 0x38bdf8;
      active.triggerShockwave(0, 0.08, 0, shockColor, 5.5, 0.45);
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
      active.triggerShockwave(0, 0.08, 0, ARENA_WEATHERS_3D[next].colorHex, 4.8, 0.38);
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
    if (next) {
      setShowQuickHelp(false);
      setCollapsed(true);
    }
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
      const styleKey = `${snap.rank}|${snap.points}|${snap.overdriveCharge}|${snap.overdriveActive}|${snap.overdriveReady}|${snap.activeSkillLabel}|${snap.overdriveRemainingSec}|${snap.lastAction}`;
      if (styleKey !== prevStyleKey) {
        prevStyleKey = styleKey;
        setStyleSnap(snap);
      }

      if (tickCount % 4 === 0) {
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
    }, 200);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (photoMode) {
          const active = ThreeStageController.getActiveStage();
          if (active) {
            active.setPhotoMode(false);
            setPhotoMode(false);
          }
          return;
        }
        if (!collapsed) {
          setCollapsed(true);
          return;
        }
      }
      if (k === 'p') {
        handleTogglePhotoMode();
      } else if (k === 'q' || (e.key === 'Shift' && !e.repeat)) {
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
    collapsed,
    photoMode,
    onSelectPreset,
    handleCycleAtmosphere,
    handleCycleDifficulty,
    handleCycleWeather,
    handleTogglePhotoMode,
    handleActivateOverdrive,
  ]);

  const labels: Record<CameraPreset3D, string> = {
    chase: presetLabels?.chase || 'Chase',
    isometric: presetLabels?.isometric || 'Isometric',
    diorama: presetLabels?.diorama || 'Top View',
  };

  const qualityLabel =
    quality === 'ultra' ? 'Ultra' : quality === 'balanced' ? 'Seimbang' : 'Ringan';

  const activeAtmosLabel = STUDIO_ATMOSPHERES_3D[atmosphere]?.label || 'Studio Gelap';
  const activeDiffLabel = DIFFICULTY_MODES_3D[difficultyMode]?.label || 'Normal';
  const activeWeatherLabel = ARENA_WEATHERS_3D[weather]?.label || 'Cerah';

  const showStyleHud =
    !photoMode && (styleSnap.points > 0 || styleSnap.overdriveCharge > 0 || styleSnap.overdriveActive);

  // Interactive 3D Photo Mode Full-Viewport Free Orbit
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
        <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-black/70 border border-white/10 px-3.5 py-1.5 text-xs font-medium text-zinc-200">
          Mode Foto 3D · Geser untuk putar · Scroll untuk zoom
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 bottom-5 flex justify-center px-3"
        >
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0d1017]/95 px-3.5 py-2.5 shadow-2xl">
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(-0.35, 0, 0)}
              className="rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              Putar Kiri
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0.35, 0, 0)}
              className="rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              Putar Kanan
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0, 0, -2.0)}
              className="rounded-lg bg-white/[0.06] hover:bg-white/[0.12] p-1.5 text-zinc-200 cursor-pointer"
              title="Perdekat Kamera"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.adjustPhotoOrbit(0, 0, 2.0)}
              className="rounded-lg bg-white/[0.06] hover:bg-white/[0.12] p-1.5 text-zinc-200 cursor-pointer"
              title="Perjauh Kamera"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => ThreeStageController.getActiveStage()?.resetPhotoCamera()}
              className="flex items-center gap-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleCapturePhoto}
              className="flex items-center gap-1.5 rounded-full bg-white hover:bg-zinc-200 px-4 py-1.5 text-xs font-semibold text-zinc-950 cursor-pointer"
              data-testid="three-photo-capture-btn"
            >
              <Download className="h-3.5 w-3.5" />
              {photoSavedFeedback ? 'Tersimpan!' : 'Simpan PNG'}
            </button>
            <button
              type="button"
              onClick={handleTogglePhotoMode}
              className="flex items-center gap-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] px-3 py-1.5 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Tutup
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Quiet Top-Right 3D Controls Trigger & Minimal Popover */}
      <div
        className="pointer-events-none absolute right-3 top-3 z-20 flex flex-col items-end gap-2"
        aria-label="Kontrol Kamera dan Visual 3D"
      >
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setCollapsed((c) => !c);
          }}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#0d1017]/85 hover:bg-[#141925] border border-white/10 px-3 py-1.5 text-[11px] font-medium text-zinc-200 transition cursor-pointer shadow-lg"
          title="Opsi Kamera & Visual 3D (Shortcut: H)"
        >
          {collapsed ? (
            <>
              <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
              <span>{labels[cameraPreset]}</span>
            </>
          ) : (
            <>
              <X className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
              <span>Tutup</span>
            </>
          )}
        </button>

        {!collapsed && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto w-[272px] max-w-[90vw] rounded-2xl border border-white/10 bg-[#0d1017]/95 p-3.5 shadow-2xl space-y-3"
          >
            {/* Camera Segmented Selector */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-zinc-400">Sudut Kamera</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.04] p-1">
                {(['chase', 'isometric', 'diorama'] as CameraPreset3D[]).map((preset) => {
                  const active = cameraPreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        audioController.playClick();
                        onSelectPreset(preset);
                      }}
                      className={`rounded-lg py-1.5 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-white text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {labels[preset]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean 2-Column Scene Options */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleCycleAtmosphere}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer truncate"
                title="Atmosfer Pencahayaan (V)"
                data-testid="three-atmosphere-btn"
              >
                <Palette className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span className="truncate">{activeAtmosLabel}</span>
              </button>

              <button
                type="button"
                onClick={handleCycleWeather}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer truncate"
                title="Efek Cuaca (W)"
                data-testid="three-weather-btn"
              >
                <CloudRain className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span className="truncate">{activeWeatherLabel}</span>
              </button>

              <button
                type="button"
                onClick={handleCycleDifficulty}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer truncate"
                title="Tingkat Kesulitan (M)"
                data-testid="three-difficulty-btn"
              >
                <Flame className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span className="truncate">{activeDiffLabel}</span>
              </button>

              {onCycleQuality && (
                <button
                  type="button"
                  onClick={onCycleQuality}
                  className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer truncate"
                  title="Kualitas Grafis 3D"
                >
                  <Sparkles className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  <span className="truncate">Grafis {qualityLabel}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleTogglePhotoMode}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer"
                title="Mode Foto 3D (P)"
                data-testid="three-photo-mode-btn"
              >
                <Camera className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span>Foto 3D</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !spatialAudio;
                  setSpatialAudio(next);
                  audioController.setSpatialAudioEnabled(next);
                  audioController.playSpatialSfx('combo', next ? 0.5 : 0, 1.15);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer"
                title="Audio Spasial 3D"
                data-testid="three-spatial-audio-btn"
              >
                <Headphones className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span>{spatialAudio ? '3D Audio' : 'Mono'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !hapticsEnabled;
                  setHapticsEnabled(next);
                  haptics.setEnabled(next);
                  if (next) haptics.trigger('medium');
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition cursor-pointer"
                title="Umpan Balik Getar (Android & iOS)"
                data-testid="three-haptics-toggle-btn"
              >
                <Smartphone className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span>{hapticsEnabled ? 'Getar ON' : 'Getar OFF'}</span>
              </button>
            </div>

            {hangarVisuals && (
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-zinc-300 font-medium truncate">
                  <Cpu className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">{hangarVisuals.skill.shortLabel}</span>
                </span>
                <span className="font-mono text-[10px] font-semibold text-cyan-300 tabular-nums shrink-0">
                  Skill Lv.{hangarVisuals.modifiers.totalTiers}/27
                </span>
              </div>
            )}

            {extraControls && <div className="pt-1 border-t border-white/[0.07]">{extraControls}</div>}

            <button
              type="button"
              onClick={() => {
                audioController.playClick();
                setShowQuickHelp((prev) => !prev);
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] py-1.5 text-[11px] font-medium text-zinc-400 hover:text-white transition cursor-pointer"
              aria-label="Panduan Kontrol Cepat"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Pintasan Keyboard (?)</span>
            </button>
          </div>
        )}

        {showQuickHelp && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto w-[272px] max-w-[90vw] rounded-2xl border border-white/10 bg-[#0d1017]/95 p-3.5 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/[0.08]">
              <span className="text-xs font-semibold text-white">Pintasan Arena 3D</span>
              <button
                type="button"
                onClick={() => setShowQuickHelp(false)}
                className="p-1 rounded-md text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Tutup panduan kontrol"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 text-[11px] text-zinc-300">
              <div className="flex justify-between"><span>Gerak / Arah</span><span className="text-zinc-400 font-mono">WASD / Panah</span></div>
              <div className="flex justify-between"><span>Aksi Utama</span><span className="text-zinc-400 font-mono">Spasi / Klik</span></div>
              <div className="flex justify-between"><span>Skill Aktif</span><span className="text-zinc-400 font-mono">Q / Shift</span></div>
              <div className="flex justify-between"><span>Ganti Kamera</span><span className="text-zinc-400 font-mono">C</span></div>
              <div className="flex justify-between"><span>Atmosfer / Cuaca</span><span className="text-zinc-400 font-mono">V / W</span></div>
              <div className="flex justify-between"><span>Mode Foto 3D</span><span className="text-zinc-400 font-mono">P</span></div>
            </div>
          </div>
        )}
      </div>

      {/* Minimalist Style Rank & Overdrive Indicator (Only visible during active combos) */}
      {showStyleHud && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute right-3 top-14 z-10 w-36 rounded-2xl border border-white/10 bg-[#0d1017]/88 px-3 py-2 shadow-xl"
          data-testid="three-style-rank-hud"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span
                className="font-mono text-xl font-bold leading-none"
                style={{ color: styleSnap.colorCss }}
              >
                {styleSnap.rank}
              </span>
              <span className="text-[10px] font-medium text-zinc-300">
                {styleSnap.label}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-zinc-200 tabular-nums">
              {styleSnap.multiplier.toFixed(1)}x
            </span>
          </div>

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${Math.round(styleSnap.progress * 100)}%`,
                backgroundColor: styleSnap.colorCss,
              }}
            />
          </div>

          {styleSnap.overdriveReady ? (
            <button
              type="button"
              onClick={handleActivateOverdrive}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-full bg-white py-1 text-[10px] font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
              data-testid="three-overdrive-btn"
            >
              <Zap className="h-3 w-3 fill-zinc-950" />
              {styleSnap.activeSkillLabel || 'Overdrive'} [Q]
            </button>
          ) : styleSnap.overdriveActive ? (
            <div className="mt-2 flex items-center justify-between text-[10px] font-medium text-amber-300 tabular-nums">
              <span>{styleSnap.activeSkillLabel || 'Skill'} Aktif</span>
              <span>{styleSnap.overdriveRemainingSec?.toFixed(1)}s</span>
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-between gap-2 text-[9px] text-zinc-400 tabular-nums">
              <span className="truncate">{styleSnap.activeSkillLabel || 'Skill'}</span>
              <span>{styleSnap.overdriveCharge}%</span>
            </div>
          )}
        </div>
      )}

      {/* Clean Skippable Intro Camera Prompt */}
      {introActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <button
            type="button"
            onClick={() => ThreeStageController.getActiveStage()?.skipIntroFlyIn()}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-black cursor-pointer"
            data-testid="three-skip-intro-btn"
          >
            <FastForward className="h-3.5 w-3.5" />
            <span>Lewati Intro</span>
          </button>
        </div>
      )}
    </>
  );
};
