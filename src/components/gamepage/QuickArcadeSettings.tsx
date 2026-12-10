import React from 'react';
import { 
  X, 
  Volume2, 
  VolumeX, 
  Music, 
  Tv, 
  Maximize, 
  HelpCircle, 
  Compass, 
  Eye, 
  EyeOff, 
  Gamepad2,
  ChevronRight,
  Vibrate,
  Activity,
  Swords,
  Cpu
} from 'lucide-react';
import { GameStats } from '../../types';
import { audioController } from '../../sdk/audioController';
import { BGM_TRACKS, BgmIntensity, BgmTrackId } from '../../sdk/synthBgmController';
import { GamepadIndicator } from './GamepadIndicator';
import { screenShake } from '../../utils/screenShake';
import { haptics } from '../../utils/haptics';
import { performanceService } from '../../services/performanceService';

export interface BackgroundAmbient {
  id: string;
  name: string;
  class: string;
  color: string;
}

interface QuickArcadeSettingsProps {
  isOpen: boolean;
  onClose: () => void;
  activeGame: GameStats;
  games: GameStats[];
  recentlyPlayedIds: string[];
  onSelectGame: (id: string) => void;
  onOpenTutorial: () => void;
  onOpenChallengeModal?: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isBgmOn: boolean;
  setIsBgmOn: (on: boolean) => void;
  isCrtFilter: boolean;
  setIsCrtFilter: (on: boolean) => void;
  bgAmbient: string;
  setBgAmbient: (id: string) => void;
  backgroundAmbients: BackgroundAmbient[];
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  isFocusMode: boolean;
  setIsFocusMode: (on: boolean) => void;
}

export const QuickArcadeSettings: React.FC<QuickArcadeSettingsProps> = React.memo(({
  isOpen,
  onClose,
  activeGame,
  games,
  recentlyPlayedIds,
  onSelectGame,
  onOpenTutorial,
  onOpenChallengeModal,
  isMuted,
  onToggleMute,
  isBgmOn,
  setIsBgmOn,
  isCrtFilter,
  setIsCrtFilter,
  bgAmbient,
  setBgAmbient,
  backgroundAmbients,
  isFullscreen,
  toggleFullscreen,
  isFocusMode,
  setIsFocusMode,
}) => {
  const [isShakeEnabled, setIsShakeEnabled] = React.useState(() => screenShake.getEnabled());
  const [isHapticEnabled, setIsHapticEnabled] = React.useState(() => haptics.isEnabled());
  const [perfSettings, setPerfSettings] = React.useState(() => performanceService.getFastSettings());
  const [masterVol, setMasterVol] = React.useState(() => audioController.getMasterVolume());
  const [sfxVol, setSfxVol] = React.useState(() => audioController.getSfxVolume());
  const [bgmTrack, setBgmTrack] = React.useState<BgmTrackId>(() => audioController.getBgmTrack());
  const [bgmIntensity, setBgmIntensity] = React.useState<BgmIntensity>(() => audioController.getBgmIntensity());

  React.useEffect(() => {
    const unsubPerf = performanceService.subscribe((s) => setPerfSettings(s));
    const unsubAudio = audioController.subscribe(() => {
      setMasterVol(audioController.getMasterVolume());
      setSfxVol(audioController.getSfxVolume());
      setBgmTrack(audioController.getBgmTrack());
      setBgmIntensity(audioController.getBgmIntensity());
    });
    return () => {
      unsubPerf();
      unsubAudio();
    };
  }, []);

  if (!isOpen) return null;

  // Filter out current game from game lists
  const otherGames = games.filter(g => g.id !== activeGame.id);

  return (
    <div 
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
      id="quick-arcade-settings-overlay"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-sm h-full bg-[#080a0f] border-l border-white/[0.08] shadow-2xl flex flex-col relative select-none animate-in slide-in-from-right duration-200"
        id="quick-arcade-settings-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3.5 pt-[max(1rem,env(safe-area-inset-top,0px))] border-b border-white/[0.06] bg-[#0c0f17]">
          <div className="flex items-center gap-2">
            <Gamepad2 className="text-indigo-400" size={18} />
            <span className="font-bold font-mono text-sm tracking-wider text-zinc-100">KONTROL CABINET</span>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            id="close-arcade-settings-btn"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5 scrollbar-thin">
          
          {/* Audio Section */}
          <div className="space-y-2.5">
            <h3 className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-widest">AUDIO & EFEK</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  audioController.playClick();
                  onToggleMute();
                }}
                aria-label={isMuted ? "Aktifkan Suara Audio" : "Bisukan Suara Audio"}
                aria-pressed={isMuted}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  isMuted 
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-400' 
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                <span className="text-xs font-medium">{isMuted ? 'Mute On' : 'Mute Off'}</span>
              </button>

              <button
                onClick={() => {
                  audioController.playClick();
                  setIsBgmOn(!isBgmOn);
                }}
                aria-label="Toggle Musik Latar BGM"
                aria-pressed={isBgmOn}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  isBgmOn 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:bg-white/[0.06]'
                }`}
              >
                <Music size={18} />
                <span className="text-xs font-medium">BGM {isBgmOn ? 'Aktif' : 'Mati'}</span>
              </button>
            </div>
            <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                  <span>Volume Master</span>
                  <span className="text-zinc-400">{Math.round(masterVol * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={masterVol}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    setMasterVol(next);
                    audioController.setMasterVolume(next);
                  }}
                  aria-label="Volume Master"
                  className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                  <span>Efek Suara (SFX)</span>
                  <span className="text-zinc-400">{Math.round(sfxVol * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={sfxVol}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    setSfxVol(next);
                    audioController.setSfxVolume(next);
                  }}
                  aria-label="Efek Suara SFX"
                  className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
              </div>

              {/* Procedural Chiptune BGM Synth Selector */}
              <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span>CHIPTUNE SYNTH TRACK</span>
                  <span className="text-indigo-400 font-bold">{BGM_TRACKS[bgmTrack]?.bpm || 125} BPM</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(BGM_TRACKS) as BgmTrackId[]).map((trackKey) => {
                    const t = BGM_TRACKS[trackKey];
                    const active = bgmTrack === trackKey;
                    return (
                      <button
                        key={trackKey}
                        onClick={() => {
                          audioController.playClick();
                          audioController.setBgmTrack(trackKey);
                          setBgmTrack(trackKey);
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer truncate ${
                          active
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] font-mono text-zinc-400">Tempo Intensitas</span>
                  <div className="flex gap-1">
                    {(['normal', 'high', 'critical'] as BgmIntensity[]).map((lvl) => (
                      <button
                        key={lvl}
                        onClick={() => {
                          audioController.playClick();
                          audioController.setBgmIntensity(lvl);
                          setBgmIntensity(lvl);
                        }}
                        className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase transition cursor-pointer ${
                          bgmIntensity === lvl
                            ? 'bg-emerald-500 text-zinc-950'
                            : 'bg-white/[0.04] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {lvl === 'normal' ? '1.0x' : lvl === 'high' ? '1.15x' : '1.32x'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Hardware Gamepad Diagnostics */}
          <GamepadIndicator compact={false} />

          {/* Video & Theme Section */}
          <div className="space-y-3">
            <h3 className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-widest">TAMPILAN & GRAFIS</h3>
            <div className="space-y-2.5">
              
              {/* Dynamic Adaptive Performance Mode */}
              <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Cpu size={15} className="text-cyan-400" />
                    <span className="text-xs font-medium text-zinc-200">Mode Kinerja Grafis</span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400 uppercase">
                    {perfSettings.autoDetect ? `Adaptif (${perfSettings.tier})` : perfSettings.tier}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 pt-1">
                  <button
                    onClick={() => {
                      audioController.playCoin();
                      performanceService.updateCustomSetting({ autoDetect: true });
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition cursor-pointer ${
                      perfSettings.autoDetect
                        ? 'bg-cyan-500 text-zinc-950 font-black shadow-xs'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => {
                      audioController.playCoin();
                      performanceService.setTier('low', false);
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition cursor-pointer ${
                      !perfSettings.autoDetect && perfSettings.tier === 'low'
                        ? 'bg-cyan-500 text-zinc-950 font-black shadow-xs'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    Low
                  </button>
                  <button
                    onClick={() => {
                      audioController.playCoin();
                      performanceService.setTier('medium', false);
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition cursor-pointer ${
                      !perfSettings.autoDetect && perfSettings.tier === 'medium'
                        ? 'bg-cyan-500 text-zinc-950 font-black shadow-xs'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    Med
                  </button>
                  <button
                    onClick={() => {
                      audioController.playCoin();
                      performanceService.setTier('high', false);
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition cursor-pointer ${
                      !perfSettings.autoDetect && perfSettings.tier === 'high'
                        ? 'bg-cyan-500 text-zinc-950 font-black shadow-xs'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                    }`}
                  >
                    Ultra
                  </button>
                </div>
              </div>
              
              {/* CRT Toggle */}
              <div className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Tv size={16} className="text-cyan-400" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-zinc-200">CRT Retro Filter</span>
                    <span className="text-[10px] text-zinc-500">Efek layar kaca jadul</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    audioController.playCoin();
                    setIsCrtFilter(!isCrtFilter);
                  }}
                  aria-label="Toggle filter CRT retro"
                  aria-pressed={isCrtFilter}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    isCrtFilter ? 'bg-indigo-600' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      isCrtFilter ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Screen Shake Toggle */}
              <div className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Activity size={16} className="text-amber-400" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-zinc-200">Screen Shake Kinetik</span>
                    <span className="text-[10px] text-zinc-500">Getaran kanvas saat benturan</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    audioController.playCoin();
                    const next = !isShakeEnabled;
                    setIsShakeEnabled(next);
                    screenShake.setEnabled(next);
                    if (next) screenShake.trigger('medium');
                  }}
                  aria-label="Toggle getaran screen shake kinetik"
                  aria-pressed={isShakeEnabled}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    isShakeEnabled ? 'bg-indigo-600' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      isShakeEnabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Haptic Feedback Toggle */}
              <div className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Vibrate size={16} className="text-emerald-400" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-zinc-200">Getaran Haptic Mobile</span>
                    <span className="text-[10px] text-zinc-500">Umpan balik sentuhan HP</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    audioController.playCoin();
                    const next = !isHapticEnabled;
                    setIsHapticEnabled(next);
                    haptics.setEnabled(next);
                    if (next) haptics.trigger('medium');
                  }}
                  aria-label="Toggle getaran haptic mobile"
                  aria-pressed={isHapticEnabled}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    isHapticEnabled ? 'bg-indigo-600' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      isHapticEnabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Theater Mode Toggle */}
              <div className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
                <div className="flex items-center gap-2.5">
                  {isFocusMode ? <EyeOff size={16} className="text-amber-400" /> : <Eye size={16} className="text-indigo-400" />}
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-zinc-200">Focus Mode</span>
                    <span className="text-[10px] text-zinc-500">Hanya tampilkan game</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    audioController.playCoin();
                    setIsFocusMode(!isFocusMode);
                  }}
                  aria-label="Toggle Mode Fokus Viewport"
                  aria-pressed={isFocusMode}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    isFocusMode ? 'bg-indigo-600' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      isFocusMode ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Fullscreen Toggle */}
              <div className="flex items-center justify-between p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Maximize size={16} className="text-teal-400" />
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-zinc-200">Layar Penuh</span>
                    <span className="text-[10px] text-zinc-500">Gunakan seluruh layar</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    audioController.playCoin();
                    toggleFullscreen();
                  }}
                  aria-label={isFullscreen ? "Keluar dari Layar Penuh" : "Masuk Layar Penuh"}
                  aria-pressed={isFullscreen}
                  className={`px-3 py-1 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg text-xs font-medium text-zinc-200 active:scale-95 transition-all cursor-pointer`}
                >
                  {isFullscreen ? 'Keluar' : 'Aktifkan'}
                </button>
              </div>

              {/* Background Ambient Selector */}
              <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <Compass size={15} className="text-indigo-400" />
                  <span className="text-xs font-medium text-zinc-200">Glow Ambient Cabinet</span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {backgroundAmbients.map((amb) => (
                    <button
                      key={amb.id}
                      onClick={() => {
                        audioController.playCoin();
                        setBgAmbient(amb.id);
                      }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                        bgAmbient === amb.id 
                          ? 'border-white scale-110 ring-2 ring-indigo-500/50' 
                          : 'border-white/10 hover:border-white/40'
                      }`}
                      style={{ backgroundColor: amb.color }}
                      title={amb.name}
                      aria-label={amb.name}
                    />
                  ))}
                </div>
              </div>

            </div>
          </div>

          {/* Social Challenges */}
          {onOpenChallengeModal && (
            <div className="space-y-2">
              <h3 className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-widest">KOMPETISI TEMAN</h3>
              <button
                onClick={() => {
                  audioController.playCoin();
                  onClose();
                  onOpenChallengeModal();
                }}
                className="w-full p-3 bg-gradient-to-r from-indigo-900/30 to-purple-900/30 hover:from-indigo-900/45 hover:to-purple-900/45 border border-indigo-500/30 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Swords size={15} className="text-indigo-400" />
                <span>Tantang Teman di {activeGame.title}</span>
              </button>
            </div>
          )}

          {/* Play Guide */}
          <div className="space-y-2">
            <h3 className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-widest">PANDUAN</h3>
            <button
              onClick={() => {
                audioController.playCoin();
                onOpenTutorial();
                onClose();
              }}
              className="w-full p-3 bg-indigo-600/10 hover:bg-indigo-600/15 border border-indigo-500/20 rounded-xl text-xs font-medium text-indigo-300 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <HelpCircle size={15} />
              <span>Cara Bermain & Kontrol Tombol</span>
            </button>

            {/* Desktop Keyboard Shortcuts Cheatsheet */}
            <div className="hidden md:block p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-2">
              <div className="text-[10px] font-bold font-mono text-zinc-400 uppercase tracking-wider">
                Pintasan Keyboard Desktop
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-300">
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Sidebar</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">[</kbd>
                </div>
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Focus Mode</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">F</kbd>
                </div>
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Kamera 3D</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">C</kbd>
                </div>
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Atmosfer 3D</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">V</kbd>
                </div>
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Dock 3D</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">H</kbd>
                </div>
                <div className="flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Mute Audio</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">M</kbd>
                </div>
                <div className="col-span-2 flex items-center justify-between bg-white/[0.02] px-2 py-1 rounded-md">
                  <span className="text-zinc-400">Mulai / Replay Cepat</span>
                  <div className="flex items-center gap-1">
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">Space</kbd>
                    <span className="text-zinc-500 text-[10px]">/</span>
                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-200">R</kbd>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Game Switcher */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-widest">KABIN GAME LAINNYA</h3>
            </div>
            <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1 scrollbar-thin">
              {otherGames.map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    audioController.playCoin();
                    onSelectGame(g.id);
                    onClose();
                  }}
                  className="w-full p-2 bg-white/[0.01] hover:bg-white/[0.04] border border-white/[0.04] hover:border-white/[0.08] rounded-lg flex items-center justify-between transition-all cursor-pointer text-left group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">{g.icon}</span>
                    <div className="min-w-0 flex flex-col">
                      <span className="text-xs font-semibold text-zinc-200 truncate group-hover:text-white">{g.title}</span>
                      <span className="text-[9px] text-zinc-500 truncate">{g.genre}</span>
                    </div>
                  </div>
                  <ChevronRight size={13} className="text-zinc-600 group-hover:text-zinc-400 group-hover:translate-x-0.5 transition-all" />
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t border-white/[0.06] bg-[#0c0f17] flex items-center justify-between">
          <span className="text-[9px] font-mono text-zinc-500 uppercase">ZiGame Cabinet OS v3.0</span>
          <span className="text-[9px] font-mono text-cyan-400/80 font-bold uppercase tracking-wider">SEASON 3 NEON AA</span>
        </div>
      </div>
    </div>
  );
});
