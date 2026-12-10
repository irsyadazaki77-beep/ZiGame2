import { useState, useEffect, useRef, useCallback } from 'react';
import { logger } from '../utils/logger';

export function useGameDisplayMode() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isBossMode, setIsBossMode] = useState(false);
  const [isCrtFilter, setIsCrtFilter] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Keyboard shortcut listener ('B' for Boss Mode, 'F' for Focus Mode)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'b' || e.key === 'B') {
        setIsBossMode(prev => !prev);
      }
      if (e.key === 'f' || e.key === 'F') {
        setIsFocusMode(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      const isFs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement
      );
      setIsFullscreen(isFs);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  // Prevent Android & iOS screens from dimming/locking during active gameplay via Screen Wake Lock API
  useEffect(() => {
    let wakeLockSentinel: any = null;
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (!nav || !nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;

    const requestWakeLock = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        wakeLockSentinel = await nav.wakeLock.request('screen');
      } catch {
        // Ignore if battery saver or permissions block wake lock
      }
    };

    requestWakeLock();
    const onVisibilityChange = () => {
      if (!document.hidden && !wakeLockSentinel) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (wakeLockSentinel && typeof wakeLockSentinel.release === 'function') {
        wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current || document.documentElement;
    const isDocFs = !!(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement
    );

    if (!isDocFs && !isFullscreen) {
      const rfs =
        el.requestFullscreen ||
        (el as any).webkitRequestFullscreen ||
        (el as any).webkitRequestFullScreen;

      if (rfs) {
        Promise.resolve(rfs.call(el))
          .then(() => setIsFullscreen(true))
          .catch((err) => {
            logger.warn('Fullscreen request failed, falling back to Focus Theater Mode:', { error: err });
            // iOS Safari fallback: activate Focus Theater Mode to maximize game viewport
            setIsFullscreen(true);
            setIsFocusMode(true);
            window.scrollTo?.(0, 1);
          });
      } else {
        // iPhone iOS Safari does not expose Fullscreen API on div elements — use Focus Theater Mode fallback
        setIsFullscreen(true);
        setIsFocusMode(true);
        window.scrollTo?.(0, 1);
      }
    } else {
      const efs =
        document.exitFullscreen ||
        (document as any).webkitExitFullscreen;

      if (isDocFs && efs) {
        Promise.resolve(efs.call(document))
          .then(() => setIsFullscreen(false))
          .catch((err) => {
            logger.warn('Exit fullscreen failed:', { error: err });
            setIsFullscreen(false);
          });
      } else {
        setIsFullscreen(false);
        setIsFocusMode(false);
      }
    }
  }, [isFullscreen]);

  return {
    isFullscreen,
    setIsFullscreen,
    isFocusMode,
    setIsFocusMode,
    isBossMode,
    setIsBossMode,
    isCrtFilter,
    setIsCrtFilter,
    containerRef,
    toggleFullscreen
  };
}
