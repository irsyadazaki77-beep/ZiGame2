import React, { useState } from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Play, CircleDot, Disc3, Grid2X2 } from 'lucide-react';
import { audioController } from '../../sdk/audioController';
import { inputManager } from '../../services/inputService';
import { InputAction } from '../../types';
import { haptics } from '../../utils/haptics';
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

  if (!visible) return null;

  const showDPad = controlType === 'directional' || controlType === 'directional-action' || controlType === 'dpad' || controlType === 'dpad-action' || controlType === 'joystick' || controlType === 'joystick-action';
  const showHorizontalOnly = controlType === 'horizontal' || controlType === 'leftright';
  const showVerticalOnly = controlType === 'vertical' || controlType === 'updown';
  const showAction = controlType === 'action' || controlType === 'actiononly' || controlType === 'action-only' || controlType === 'directional-action' || controlType === 'dpad-action' || controlType === 'joystick-action';

  if (!showDPad && !showHorizontalOnly && !showVerticalOnly && !showAction) return null;

  const toggleStickMode = () => {
    const next = stickMode === 'dpad' ? 'joystick' : 'dpad';
    setStickMode(next);
    haptics.trigger('selection');
    try {
      localStorage.setItem('zigame_mobile_control_mode', next);
    } catch {}
  };

  const handleTouchStart = (action: InputAction, e: React.TouchEvent | React.MouseEvent) => {
    if (e.cancelable) e.preventDefault();
    audioController.playClick();
    haptics.trigger('light');
    inputManager.dispatchAction(action, true, 'touch');
  };

  const handleTouchEnd = (action: InputAction, e: React.TouchEvent | React.MouseEvent) => {
    if (e.cancelable) e.preventDefault();
    inputManager.dispatchAction(action, false, 'touch');
  };

  return (
    <>
      {/* PORTRAIT MODE DECK (Super compact bottom bar to maximize game canvas height) */}
      <div 
        className="lg:hidden landscape:hidden flex-none pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-6 bg-zinc-950/75 backdrop-blur-none border-t border-white/[0.06] flex items-center justify-between select-none touch-none w-full max-w-md mx-auto"
        id="virtual-mobile-gamepad-deck-portrait"
      >
        {/* Left Control Group (D-Pad or Analog Joystick) */}
        {showDPad ? (
          <div className="relative flex items-center gap-2">
            {stickMode === 'joystick' ? (
              <AnalogVirtualJoystick size={114} />
            ) : (
              <div className="relative w-32 h-32 bg-zinc-900/90 rounded-full border border-white/[0.06] p-0.5 flex items-center justify-center shadow-lg shrink-0 backdrop-blur-none touch-none select-none">
                {/* UP BUTTON */}
                <button
                  onTouchStart={(e) => handleTouchStart('UP', e)}
                  onTouchEnd={(e) => handleTouchEnd('UP', e)}
                  onMouseDown={(e) => handleTouchStart('UP', e)}
                  onMouseUp={(e) => handleTouchEnd('UP', e)}
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 w-11 h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Atas"
                >
                  <ArrowUp size={18} />
                </button>
     
                {/* LEFT BUTTON */}
                <button
                  onTouchStart={(e) => handleTouchStart('LEFT', e)}
                  onTouchEnd={(e) => handleTouchEnd('LEFT', e)}
                  onMouseDown={(e) => handleTouchStart('LEFT', e)}
                  onMouseUp={(e) => handleTouchEnd('LEFT', e)}
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 w-11 h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Kiri"
                >
                  <ArrowLeft size={18} />
                </button>
     
                {/* Center Cap */}
                <div className="w-8 h-8 rounded-full bg-zinc-950/80 border border-white/[0.04] flex items-center justify-center z-10 shadow-inner select-none touch-none">
                  <CircleDot size={12} className="text-zinc-600" />
                </div>
     
                {/* RIGHT BUTTON */}
                <button
                  onTouchStart={(e) => handleTouchStart('RIGHT', e)}
                  onTouchEnd={(e) => handleTouchEnd('RIGHT', e)}
                  onMouseDown={(e) => handleTouchStart('RIGHT', e)}
                  onMouseUp={(e) => handleTouchEnd('RIGHT', e)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Kanan"
                >
                  <ArrowRight size={18} />
                </button>
     
                {/* DOWN BUTTON */}
                <button
                  onTouchStart={(e) => handleTouchStart('DOWN', e)}
                  onTouchEnd={(e) => handleTouchEnd('DOWN', e)}
                  onMouseDown={(e) => handleTouchStart('DOWN', e)}
                  onMouseUp={(e) => handleTouchEnd('DOWN', e)}
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-11 h-11 bg-zinc-800/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-lg flex items-center justify-center text-zinc-300 active:text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-xs"
                  aria-label="Bawah"
                >
                  <ArrowDown size={18} />
                </button>
              </div>
            )}

            {/* Quick Switcher between D-Pad & Joystick */}
            <button
              onClick={toggleStickMode}
              className="w-11 h-11 rounded-xl bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title={stickMode === 'dpad' ? 'Ganti ke Analog Joystick' : 'Ganti ke D-Pad'}
              aria-label="Toggle D-Pad / Joystick"
            >
              {stickMode === 'dpad' ? <Disc3 size={16} className="text-indigo-400" /> : <Grid2X2 size={16} className="text-emerald-400" />}
            </button>
          </div>
        ) : showHorizontalOnly ? (
          <div className="flex items-center gap-3 touch-none select-none">
            <button
              onTouchStart={(e) => handleTouchStart('LEFT', e)}
              onTouchEnd={(e) => handleTouchEnd('LEFT', e)}
              onMouseDown={(e) => handleTouchStart('LEFT', e)}
              onMouseUp={(e) => handleTouchEnd('LEFT', e)}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Kiri"
            >
              <ArrowLeft size={20} />
            </button>
            <button
              onTouchStart={(e) => handleTouchStart('RIGHT', e)}
              onTouchEnd={(e) => handleTouchEnd('RIGHT', e)}
              onMouseDown={(e) => handleTouchStart('RIGHT', e)}
              onMouseUp={(e) => handleTouchEnd('RIGHT', e)}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Kanan"
            >
              <ArrowRight size={20} />
            </button>
          </div>
        ) : showVerticalOnly ? (
          <div className="flex items-center gap-3 touch-none select-none">
            <button
              onTouchStart={(e) => handleTouchStart('UP', e)}
              onTouchEnd={(e) => handleTouchEnd('UP', e)}
              onMouseDown={(e) => handleTouchStart('UP', e)}
              onMouseUp={(e) => handleTouchEnd('UP', e)}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Atas"
            >
              <ArrowUp size={20} />
            </button>
            <button
              onTouchStart={(e) => handleTouchStart('DOWN', e)}
              onTouchEnd={(e) => handleTouchEnd('DOWN', e)}
              onMouseDown={(e) => handleTouchStart('DOWN', e)}
              onMouseUp={(e) => handleTouchEnd('DOWN', e)}
              className="w-14 h-14 bg-zinc-900/90 active:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden rounded-xl flex items-center justify-center text-zinc-200 border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md backdrop-blur-none"
              aria-label="Bawah"
            >
              <ArrowDown size={20} />
            </button>
          </div>
        ) : <div />}

        {/* Action Button */}
        {showAction ? (
          <div className="flex items-center shrink-0 touch-none select-none">
            <button
              onTouchStart={(e) => handleTouchStart('PRIMARY', e)}
              onTouchEnd={(e) => handleTouchEnd('PRIMARY', e)}
              onMouseDown={(e) => handleTouchStart('PRIMARY', e)}
              onMouseUp={(e) => handleTouchEnd('PRIMARY', e)}
              className="w-16 h-16 rounded-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-hidden text-white font-sans font-bold text-xs border border-indigo-500/20 shadow-lg shadow-indigo-600/20 flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
              aria-label="Aksi / Tembak / Lompat"
            >
              <Play size={18} className="rotate-[-90deg]" />
              <span className="text-[9px] tracking-wider font-extrabold text-indigo-100 uppercase">ACTION</span>
            </button>
          </div>
        ) : <div />}
      </div>

      {/* LANDSCAPE MODE OVERLAY */}
      <div 
        className="hidden max-lg:landscape:block pointer-events-none fixed inset-0 z-40 select-none"
        id="virtual-mobile-gamepad-deck-landscape"
      >
        {/* Floating Left Overlay */}
        {showDPad && (
          <div className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom,0px))] left-[max(1rem,env(safe-area-inset-left,0px))] flex items-end gap-2">
            {stickMode === 'joystick' ? (
              <AnalogVirtualJoystick size={116} />
            ) : (
              <div className="w-32 h-32 bg-zinc-950/70 backdrop-blur-none rounded-full border border-white/[0.06] p-0.5 flex items-center justify-center shadow-2xl opacity-85 hover:opacity-100 transition-opacity select-none touch-none">
                <button
                  onTouchStart={(e) => handleTouchStart('UP', e)}
                  onTouchEnd={(e) => handleTouchEnd('UP', e)}
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 w-11 h-11 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Atas"
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  onTouchStart={(e) => handleTouchStart('LEFT', e)}
                  onTouchEnd={(e) => handleTouchEnd('LEFT', e)}
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 w-11 h-11 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Kiri"
                >
                  <ArrowLeft size={18} />
                </button>
                <div className="w-6 h-6 rounded-full bg-zinc-950/60 border border-white/[0.04] select-none touch-none" />
                <button
                  onTouchStart={(e) => handleTouchStart('RIGHT', e)}
                  onTouchEnd={(e) => handleTouchEnd('RIGHT', e)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Kanan"
                >
                  <ArrowRight size={18} />
                </button>
                <button
                  onTouchStart={(e) => handleTouchStart('DOWN', e)}
                  onTouchEnd={(e) => handleTouchEnd('DOWN', e)}
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-11 h-11 bg-zinc-900/90 active:bg-indigo-600 rounded-lg flex items-center justify-center text-white border border-white/[0.06] cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
                  aria-label="Bawah"
                >
                  <ArrowDown size={18} />
                </button>
              </div>
            )}
            <button
              onClick={toggleStickMode}
              className="w-11 h-11 rounded-xl bg-zinc-900/90 border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title="Toggle Joystick"
              aria-label="Toggle D-Pad / Joystick"
            >
              {stickMode === 'dpad' ? <Disc3 size={16} className="text-indigo-400" /> : <Grid2X2 size={16} className="text-emerald-400" />}
            </button>
          </div>
        )}

        {/* Floating Left Overlay: Horizontal-Only */}
        {showHorizontalOnly && (
          <div className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom,0px))] left-[max(1rem,env(safe-area-inset-left,0px))] flex items-center gap-3 select-none touch-none">
            <button
              onTouchStart={(e) => handleTouchStart('LEFT', e)}
              onTouchEnd={(e) => handleTouchEnd('LEFT', e)}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Kiri"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              onTouchStart={(e) => handleTouchStart('RIGHT', e)}
              onTouchEnd={(e) => handleTouchEnd('RIGHT', e)}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Kanan"
            >
              <ArrowRight size={18} />
            </button>
          </div>
        )}

        {/* Floating Left Overlay: Vertical-Only */}
        {showVerticalOnly && (
          <div className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom,0px))] left-[max(1rem,env(safe-area-inset-left,0px))] flex items-center gap-3 select-none touch-none">
            <button
              onTouchStart={(e) => handleTouchStart('UP', e)}
              onTouchEnd={(e) => handleTouchEnd('UP', e)}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Atas"
            >
              <ArrowUp size={18} />
            </button>
            <button
              onTouchStart={(e) => handleTouchStart('DOWN', e)}
              onTouchEnd={(e) => handleTouchEnd('DOWN', e)}
              className="w-12 h-12 bg-zinc-900/90 backdrop-blur-none active:bg-indigo-600 rounded-xl flex items-center justify-center text-white border border-white/[0.06] active:scale-95 transition-all duration-150 ease-out touch-none select-none shadow-md opacity-80 hover:opacity-100"
              aria-label="Bawah"
            >
              <ArrowDown size={18} />
            </button>
          </div>
        )}

        {/* Floating Right Overlay: Action Button */}
        {showAction && (
          <div className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom,0px))] right-[max(1rem,env(safe-area-inset-right,0px))] opacity-85 hover:opacity-100 transition-opacity select-none touch-none">
            <button
              onTouchStart={(e) => handleTouchStart('PRIMARY', e)}
              onTouchEnd={(e) => handleTouchEnd('PRIMARY', e)}
              className="w-14 h-14 rounded-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-400 text-white font-sans font-bold text-xs border border-indigo-500/20 shadow-2xl backdrop-blur-none flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-all duration-150 ease-out touch-none select-none"
              aria-label="Aksi / Tembak / Lompat"
            >
              <Play size={16} className="rotate-[-90deg]" />
              <span className="text-[8px] tracking-wider text-indigo-100 font-extrabold uppercase">ACTION</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
};
