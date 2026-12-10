import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Play, CircleDot, Disc3, Grid2X2, Zap } from 'lucide-react';
import { audioController } from '../../sdk/audioController';
import { inputManager } from '../../services/inputService';
import { InputAction } from '../../types';
import { haptics } from '../../utils/haptics';
import { ThreeStageController } from '../../utils/threeStage';
import { AnalogVirtualJoystick } from './AnalogVirtualJoystick';

interface MobileTouchControlsProps {
  visible: boolean;
  controlType?: string;
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({ visible, controlType = 'directional-action' }) => {
  const [stickMode, setStickMode] = useState<'dpad' | 'joystick'>(() => {
    try {
      return (localStorage.getItem('zigame_mobile_control_mode') as 'dpad' | 'joystick') || 'dpad';
    } catch {
      return 'dpad';
    }
  });
  const [skillState, setSkillState] = useState<{
    charge: number;
    ready: boolean;
    active: boolean;
    label: string;
  }>({
    charge: 0,
    ready: false,
    active: false,
    label: 'SKILL',
  });

  const pressedActionsRef = useRef<Set<InputAction>>(new Set());
  const dpadTouchActionRef = useRef<InputAction | null>(null);
  const lastSkillTouchMsRef = useRef<number>(0);

  const releaseAllPressed = useCallback(() => {
    dpadTouchActionRef.current = null;
    if (pressedActionsRef.current.size === 0) return;
    const toRelease = Array.from(pressedActionsRef.current);
    pressedActionsRef.current.clear();
    toRelease.forEach((action) => {
      inputManager.dispatchAction(action, false, 'touch');
    });
  }, []);

  // Poll active 3D stage for Overdrive / Active Skill charge on mobile
  useEffect(() => {
    if (!visible) return;
    const syncSkill = () => {
      const stage = ThreeStageController.getActiveStage();
      if (!stage) return;
      const snap = stage.getStyleSnapshot();
      setSkillState((prev) =>
        prev.charge === snap.overdriveCharge &&
        prev.ready === snap.overdriveReady &&
        prev.active === snap.overdriveActive &&
        prev.label === (snap.activeSkillLabel || 'SKILL')
          ? prev
          : {
              charge: snap.overdriveCharge,
              ready: snap.overdriveReady,
              active: snap.overdriveActive,
              label: snap.activeSkillLabel || 'SKILL',
            }
      );
    };
    syncSkill();
    const id = window.setInterval(syncSkill, 220);
    return () => window.clearInterval(id);
  }, [visible]);

  // Release any held buttons if controls hide, mode switches, window blurs, or component unmounts
  useEffect(() => {
    if (!visible) {
      releaseAllPressed();
    }
  }, [visible, controlType, stickMode, releaseAllPressed]);

  useEffect(() => {
    const onBlur = () => releaseAllPressed();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      releaseAllPressed();
    };
  }, [releaseAllPressed]);

  if (!visible) return null;

  const showDPad = controlType === 'directional' || controlType === 'directional-action' || controlType === 'dpad' || controlType === 'dpad-action' || controlType === 'joystick' || controlType === 'joystick-action';
  const showHorizontalOnly = controlType === 'horizontal' || controlType === 'leftright';
  const showVerticalOnly = controlType === 'vertical' || controlType === 'updown';
  const showAction = controlType === 'action' || controlType === 'actiononly' || controlType === 'action-only' || controlType === 'directional-action' || controlType === 'dpad-action' || controlType === 'joystick-action';

  if (!showDPad && !showHorizontalOnly && !showVerticalOnly && !showAction) return null;

  const toggleStickMode = () => {
    releaseAllPressed();
    const next = stickMode === 'dpad' ? 'joystick' : 'dpad';
    setStickMode(next);
    haptics.trigger('selection');
    try {
      localStorage.setItem('zigame_mobile_control_mode', next);
    } catch {}
  };

  const handleActivateSkill = (e: React.TouchEvent | React.MouseEvent) => {
    if (e.cancelable) e.preventDefault();
    const now = Date.now();
    if ('touches' in e) {
      lastSkillTouchMsRef.current = now;
    } else if (now - lastSkillTouchMsRef.current < 450) {
      // Ignore synthetic click immediately following touchstart on Android/iOS
      return;
    }
    const stage = ThreeStageController.getActiveStage();
    if (stage && stage.activateOverdrive()) {
      haptics.trigger('heavy');
    } else {
      audioController.playClick();
      haptics.trigger('light');
    }
  };

  const handleTouchStart = (action: InputAction, e: React.TouchEvent | React.MouseEvent) => {
    if (e.cancelable) e.preventDefault();
    if (!pressedActionsRef.current.has(action)) {
      pressedActionsRef.current.add(action);
      audioController.playClick();
      haptics.trigger('light');
      inputManager.dispatchAction(action, true, 'touch');
    }
  };

  const handleTouchEnd = (action: InputAction, e: React.TouchEvent | React.MouseEvent) => {
    if (e.cancelable) e.preventDefault();
    if (pressedActionsRef.current.has(action)) {
      pressedActionsRef.current.delete(action);
      inputManager.dispatchAction(action, false, 'touch');
    }
  };

  // Slide-across D-Pad handler: allows thumb sliding smoothly across UP/DOWN/LEFT/RIGHT on Android & iOS
  const handleDpadClusterTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.cancelable) e.preventDefault();
    const touch = e.targetTouches[0] || e.touches[0];
    if (!touch || typeof document === 'undefined') return;
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const btn = el?.closest?.('[data-dpad-action]') as HTMLElement | null;
    const hoveredAction = (btn?.getAttribute('data-dpad-action') as InputAction | null) || null;
    const prevAction = dpadTouchActionRef.current;

    if (hoveredAction && hoveredAction !== prevAction) {
      if (prevAction && pressedActionsRef.current.has(prevAction)) {
        pressedActionsRef.current.delete(prevAction);
        inputManager.dispatchAction(prevAction, false, 'touch');
      }
      dpadTouchActionRef.current = hoveredAction;
      if (!pressedActionsRef.current.has(hoveredAction)) {
        pressedActionsRef.current.add(hoveredAction);
        haptics.trigger('selection');
        inputManager.dispatchAction(hoveredAction, true, 'touch');
      }
    }
  };

  const bindActionHandlers = (action: InputAction, isDpadDir = false) => ({
    ...(isDpadDir ? { 'data-dpad-action': action } : {}),
    onTouchStart: (e: React.TouchEvent) => {
      if (isDpadDir) dpadTouchActionRef.current = action;
      handleTouchStart(action, e);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (isDpadDir && dpadTouchActionRef.current && dpadTouchActionRef.current !== action) {
        handleTouchEnd(dpadTouchActionRef.current, e);
      }
      if (isDpadDir) dpadTouchActionRef.current = null;
      handleTouchEnd(action, e);
    },
    onTouchCancel: (e: React.TouchEvent) => {
      if (isDpadDir && dpadTouchActionRef.current && dpadTouchActionRef.current !== action) {
        handleTouchEnd(dpadTouchActionRef.current, e);
      }
      if (isDpadDir) dpadTouchActionRef.current = null;
      handleTouchEnd(action, e);
    },
    onMouseDown: (e: React.MouseEvent) => handleTouchStart(action, e),
    onMouseUp: (e: React.MouseEvent) => handleTouchEnd(action, e),
    onMouseLeave: (e: React.MouseEvent) => handleTouchEnd(action, e),
  });

  return (
    <>
      {/* PORTRAIT MODE DECK (Super compact bottom bar to maximize game canvas height) */}
      <div 
        className="lg:hidden landscape:hidden flex-none pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom,0px))] pl-[max(0.85rem,env(safe-area-inset-left,0px))] pr-[max(0.85rem,env(safe-area-inset-right,0px))] sm:px-6 bg-zinc-950/80 backdrop-blur-none border-t border-white/[0.06] flex items-center justify-between select-none touch-none w-full max-w-md mx-auto"
        id="virtual-mobile-gamepad-deck-portrait"
      >
        {/* Left Control Group (D-Pad or Analog Joystick) */}
        {showDPad ? (
          <div className="relative flex items-center gap-2">
            {stickMode === 'joystick' ? (
              <AnalogVirtualJoystick size={108} />
            ) : (
              <div
                onTouchMove={handleDpadClusterTouchMove}
                className="relative w-28 h-28 sm:w-32 sm:h-32 bg-zinc-900/90 rounded-full border border-white/[0.06] p-0.5 flex items-center justify-center shadow-lg shrink-0 backdrop-blur-none touch-none select-none"
              >
                {/* UP BUTTON */}
                <button
                  {...bindActionHandlers('UP', true)}
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 w-10 h-10 sm:w-11 sm:h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Atas"
                >
                  <ArrowUp size={17} />
                </button>
     
                {/* LEFT BUTTON */}
                <button
                  {...bindActionHandlers('LEFT', true)}
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-11 sm:h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Kiri"
                >
                  <ArrowLeft size={17} />
                </button>
     
                {/* Center Cap */}
                <div className="w-7 h-7 rounded-full bg-zinc-950/80 border border-white/[0.04] flex items-center justify-center z-10 shadow-inner select-none touch-none">
                  <CircleDot size={11} className="text-zinc-600" />
                </div>
     
                {/* RIGHT BUTTON */}
                <button
                  {...bindActionHandlers('RIGHT', true)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-11 sm:h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Kanan"
                >
                  <ArrowRight size={17} />
                </button>
     
                {/* DOWN BUTTON */}
                <button
                  {...bindActionHandlers('DOWN', true)}
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-10 h-10 sm:w-11 sm:h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Bawah"
                >
                  <ArrowDown size={17} />
                </button>
              </div>
            )}

            {/* Quick Switcher between D-Pad & Joystick */}
            <button
              onClick={toggleStickMode}
              className="w-10 h-10 rounded-xl bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title={stickMode === 'dpad' ? 'Ganti ke Analog Joystick' : 'Ganti ke D-Pad'}
              aria-label="Toggle D-Pad / Joystick"
            >
              {stickMode === 'dpad' ? <Disc3 size={16} className="text-indigo-400" /> : <Grid2X2 size={16} className="text-emerald-400" />}
            </button>
          </div>
        ) : showHorizontalOnly ? (
          <div className="flex items-center gap-3 touch-none select-none">
            <button
              {...bindActionHandlers('LEFT')}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Kiri"
            >
              <ArrowLeft size={20} />
            </button>
            <button
              {...bindActionHandlers('RIGHT')}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Kanan"
            >
              <ArrowRight size={20} />
            </button>
          </div>
        ) : showVerticalOnly ? (
          <div className="flex items-center gap-3 touch-none select-none">
            <button
              {...bindActionHandlers('UP')}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Atas"
            >
              <ArrowUp size={20} />
            </button>
            <button
              {...bindActionHandlers('DOWN')}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Bawah"
            >
              <ArrowDown size={20} />
            </button>
          </div>
        ) : <div />}

        {/* Right Thumb Cluster: Active Skill [Q] + Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0 touch-none select-none">
          <button
            onTouchStart={handleActivateSkill}
            onClick={handleActivateSkill}
            className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 cursor-pointer touch-none select-none ${
              skillState.active
                ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-lg shadow-amber-500/25'
                : skillState.ready
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 shadow-lg shadow-cyan-500/25 animate-pulse'
                  : 'bg-zinc-900/90 border-white/[0.08] text-zinc-400'
            }`}
            aria-label="Aktifkan Skill Overdrive (Q)"
            data-testid="mobile-skill-btn"
          >
            <Zap size={14} className={skillState.ready || skillState.active ? 'text-cyan-300' : 'text-zinc-500'} />
            <span className="text-[8px] font-mono font-bold tracking-tight uppercase">
              {skillState.active ? 'AKTIF' : skillState.ready ? 'SKILL' : `${skillState.charge}%`}
            </span>
          </button>

          {showAction && (
            <button
              {...bindActionHandlers('PRIMARY')}
              className="w-15 h-15 sm:w-16 sm:h-16 rounded-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden text-white font-sans font-bold text-xs border border-indigo-500/20 shadow-lg shadow-indigo-600/20 flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
              aria-label="Aksi / Tembak / Lompat"
            >
              <Play size={18} className="rotate-[-90deg]" />
              <span className="text-[9px] tracking-wider font-extrabold text-indigo-100 uppercase">ACTION</span>
            </button>
          )}
        </div>
      </div>

      {/* LANDSCAPE MODE OVERLAY */}
      <div 
        className="hidden max-lg:landscape:block pointer-events-none fixed inset-0 z-40 select-none"
        id="virtual-mobile-gamepad-deck-landscape"
      >
        {/* Floating Left Overlay */}
        {showDPad && (
          <div className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] left-[max(0.75rem,env(safe-area-inset-left,0px))] flex items-end gap-2">
            {stickMode === 'joystick' ? (
              <AnalogVirtualJoystick size={108} />
            ) : (
              <div
                onTouchMove={handleDpadClusterTouchMove}
                className="w-28 h-28 bg-zinc-950/70 backdrop-blur-none rounded-full border border-white/[0.06] p-0.5 flex items-center justify-center shadow-2xl opacity-85 hover:opacity-100 transition-opacity select-none touch-none"
              >
                <button
                  {...bindActionHandlers('UP', true)}
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 w-10 h-10 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Atas"
                >
                  <ArrowUp size={17} />
                </button>
                <button
                  {...bindActionHandlers('LEFT', true)}
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 w-10 h-10 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Kiri"
                >
                  <ArrowLeft size={17} />
                </button>
                <div className="w-6 h-6 rounded-full bg-zinc-950/60 border border-white/[0.04] select-none touch-none" />
                <button
                  {...bindActionHandlers('RIGHT', true)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-10 h-10 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Kanan"
                >
                  <ArrowRight size={17} />
                </button>
                <button
                  {...bindActionHandlers('DOWN', true)}
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-10 h-10 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Bawah"
                >
                  <ArrowDown size={17} />
                </button>
              </div>
            )}
            <button
              onClick={toggleStickMode}
              className="w-10 h-10 rounded-xl bg-zinc-900/90 border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title="Toggle Joystick"
              aria-label="Toggle D-Pad / Joystick"
            >
              {stickMode === 'dpad' ? <Disc3 size={16} className="text-indigo-400" /> : <Grid2X2 size={16} className="text-emerald-400" />}
            </button>
          </div>
        )}

        {/* Floating Left Overlay: Horizontal-Only */}
        {showHorizontalOnly && (
          <div className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] left-[max(0.75rem,env(safe-area-inset-left,0px))] flex items-center gap-3 select-none touch-none">
            <button
              {...bindActionHandlers('LEFT')}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Kiri"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              {...bindActionHandlers('RIGHT')}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Kanan"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        )}

        {/* Floating Left Overlay: Vertical-Only */}
        {showVerticalOnly && (
          <div className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] left-[max(0.75rem,env(safe-area-inset-left,0px))] flex items-center gap-3 select-none touch-none">
            <button
              {...bindActionHandlers('UP')}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Atas"
            >
              <ArrowUp size={18} />
            </button>
            <button
              {...bindActionHandlers('DOWN')}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Bawah"
            >
              <ArrowDown size={18} />
            </button>
          </div>
        )}

        {/* Floating Right Overlay: Active Skill [Q] + Action Button */}
        <div className="pointer-events-auto absolute bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] flex items-end gap-2.5 opacity-85 hover:opacity-100 transition-opacity select-none touch-none">
          <button
            onTouchStart={handleActivateSkill}
            onClick={handleActivateSkill}
            className={`w-11 h-11 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 cursor-pointer touch-none select-none ${
              skillState.active
                ? 'bg-amber-500/30 border-amber-400 text-amber-200 shadow-lg'
                : skillState.ready
                  ? 'bg-cyan-500/30 border-cyan-400 text-cyan-200 shadow-lg animate-pulse'
                  : 'bg-zinc-900/90 border-white/[0.08] text-zinc-400'
            }`}
            aria-label="Aktifkan Skill Overdrive (Q)"
          >
            <Zap size={13} className={skillState.ready || skillState.active ? 'text-cyan-300' : 'text-zinc-500'} />
            <span className="text-[7px] font-mono font-bold tracking-tight uppercase">
              {skillState.active ? 'AKTIF' : skillState.ready ? 'SKILL' : `${skillState.charge}%`}
            </span>
          </button>

          {showAction && (
            <button
              {...bindActionHandlers('PRIMARY')}
              className="w-14 h-14 rounded-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-400 text-white font-sans font-bold text-xs border border-indigo-500/20 shadow-2xl backdrop-blur-none flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
              aria-label="Aksi / Tembak / Lompat"
            >
              <Play size={16} className="rotate-[-90deg]" />
              <span className="text-[8px] tracking-wider text-indigo-100 font-extrabold uppercase">ACTION</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
};
