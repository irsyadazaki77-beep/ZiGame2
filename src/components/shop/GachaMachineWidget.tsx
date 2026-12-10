import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, RefreshCw } from 'lucide-react';
import { ShopItem } from '../../types';
import { audio } from '../../utils/audio';

interface GachaMachineWidgetProps {
  coins: number;
  unlockedAvatars: string[];
  unlockedThemes: string[];
  onSpinGacha: () => void;
  onSkipGacha?: () => void;
  gachaState: 'idle' | 'spinning' | 'revealed';
  gachaReward: ShopItem | null;
  gachaPreviewItem: ShopItem | null;
  onCloseReward: () => void;
}

export const GachaMachineWidget: React.FC<GachaMachineWidgetProps> = ({
  coins,
  onSpinGacha,
  onSkipGacha,
  gachaState,
  gachaReward,
  gachaPreviewItem,
  onCloseReward,
}) => {
  const [leverPulled, setLeverPulled] = useState(false);
  const leverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (leverTimerRef.current) clearTimeout(leverTimerRef.current);
    };
  }, []);

  const handlePullLever = () => {
    if (gachaState !== 'idle' || leverPulled) return;
    setLeverPulled(true);
    audio.playCoin();
    leverTimerRef.current = setTimeout(() => {
      setLeverPulled(false);
      onSpinGacha();
    }, 300);
  };

  return (
    <div className="bg-surface-card border border-indigo-500/30 rounded-2xl p-5 md:p-6 shadow-sm relative overflow-hidden select-none">
      <div className="flex flex-col md:flex-row items-center justify-between gap-5 relative z-10">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-3xl shrink-0">
            🎰
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-mono font-bold">
              <span className="text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                GACHA LUCKY SPIN
              </span>
              <span className="text-text-muted">•</span>
              <span className="text-amber-600 dark:text-amber-400 tabular-nums">
                50🪙 / Tarik
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black font-display text-text-primary mt-1 uppercase tracking-wider">
              Mesin Hadiah Kosmetik Acak
            </h3>
            <p className="text-xs text-text-secondary font-sans mt-0.5 max-w-md">
              Uji keberuntungan Anda untuk memenangkan Avatar &amp; Tema Premium acak dengan biaya hemat!
            </p>
          </div>
        </div>

        {/* Spin Mechanism Lever */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 shrink-0">
          <button
            onClick={handlePullLever}
            disabled={gachaState !== 'idle' || coins < 50 || leverPulled}
            className={`px-5 py-3 rounded-xl font-display font-black text-xs uppercase tracking-wider transition-all duration-200 flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap ${
              coins < 50
                ? 'bg-surface-subtle text-text-muted border border-border-subtle cursor-not-allowed'
                : gachaState === 'spinning'
                ? 'bg-indigo-600/70 text-white border border-indigo-400'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 active:scale-95'
            }`}
          >
            {gachaState === 'spinning' ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                MEMUTAR...
              </>
            ) : (
              <>
                <Sparkles size={15} className="text-yellow-300" />
                TARIK GACHA (50🪙)
              </>
            )}
          </button>

          {gachaState === 'spinning' && onSkipGacha && (
            <button
              onClick={onSkipGacha}
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/40 text-xs font-mono font-bold transition cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap"
              title="Lewati animasi putaran"
              aria-label="Lewati animasi gacha"
            >
              <span>Lewati</span>
            </button>
          )}
        </div>
      </div>

      {/* Preview Rolling Box during spin */}
      {gachaState === 'spinning' && gachaPreviewItem && (
        <div className="mt-4 p-4 bg-surface-subtle border border-indigo-500/30 rounded-xl flex items-center justify-center gap-3">
          <span className="text-3xl">{gachaPreviewItem.value}</span>
          <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-300 uppercase tracking-widest">
            {gachaPreviewItem.name}...
          </span>
        </div>
      )}

      {/* Reveal Reward Modal */}
      {gachaState === 'revealed' && gachaReward && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-surface-card border-2 border-indigo-500 p-6 md:p-8 rounded-3xl max-w-md w-full text-center relative shadow-2xl">
            <div className="w-20 h-20 mx-auto rounded-full bg-indigo-500/15 border border-indigo-400 flex items-center justify-center text-4xl mb-4">
              {gachaReward.value}
            </div>
            <div className="text-amber-600 dark:text-amber-400 text-xs font-mono font-black uppercase tracking-widest mb-2">
              🎉 HADIAH GACHA DIBUKA
            </div>
            <h3 className="text-xl font-black font-display text-text-primary uppercase mb-1">
              {gachaReward.name}
            </h3>
            <p className="text-xs text-text-secondary font-sans mb-6">
              {gachaReward.description}
            </p>
            <button
              onClick={onCloseReward}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-mono font-bold text-xs rounded-xl shadow-sm transition cursor-pointer"
            >
              SIMPAN HADIAH KE PROFIL
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
