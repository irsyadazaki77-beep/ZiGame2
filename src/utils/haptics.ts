/**
 * Haptic Vibration Feedback Utility for Mobile Gamepad & Touch Interactions
 * Supports Android Web Vibration API + iOS Safari 17.4+/18+ Taptic Engine switch fallback.
 */

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error';

let iosHapticLabel: HTMLLabelElement | null = null;

function triggerIosTapticFallback(): void {
  if (typeof document === 'undefined' || !document.body) return;
  try {
    if (!iosHapticLabel) {
      const id = 'zigame-ios-taptic-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.setAttribute('switch', '');
      input.style.cssText =
        'position:fixed;top:-100px;left:-100px;width:1px;height:1px;opacity:0;pointer-events:none;';
      const label = document.createElement('label');
      label.htmlFor = id;
      label.style.cssText =
        'position:fixed;top:-100px;left:-100px;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(input);
      document.body.appendChild(label);
      iosHapticLabel = label;
    }
    iosHapticLabel.click();
  } catch {
    // Ignore if DOM or browser blocks synthetic click
  }
}

export const haptics = {
  isEnabled(): boolean {
    try {
      const val = localStorage.getItem('zigame_haptics_enabled');
      return val !== null ? val === 'true' : true;
    } catch {
      return true;
    }
  },

  setEnabled(enabled: boolean): void {
    try {
      localStorage.setItem('zigame_haptics_enabled', String(enabled));
    } catch {
      // Safe fallback
    }
  },

  trigger(style: HapticStyle = 'light'): void {
    if (!this.isEnabled()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        switch (style) {
          case 'selection':
          case 'light':
            navigator.vibrate(10);
            break;
          case 'medium':
            navigator.vibrate(22);
            break;
          case 'heavy':
            navigator.vibrate(40);
            break;
          case 'success':
            navigator.vibrate([15, 40, 25]);
            break;
          case 'warning':
            navigator.vibrate([25, 30, 25]);
            break;
          case 'error':
            navigator.vibrate([50, 40, 70]);
            break;
        }
        return;
      } catch {
        // Fallback below
      }
    }

    // iOS / iPadOS Taptic Engine fallback
    if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      triggerIosTapticFallback();
    }
  }
};
