import React, { useState, useRef, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { audio } from '../../utils/audio';

interface CoinGambleWidgetProps {
  coins: number;
  onGamble: (bet: number, choice: 'heads' | 'tails') => Promise<{ success: boolean; won?: boolean; outcomeSide?: 'heads' | 'tails'; changeCoins?: number; message?: string }>;
}

export const CoinGambleWidget: React.FC<CoinGambleWidgetProps> = ({ coins, onGamble }) => {
  const [bet, setBet] = useState(20);
  const [choice, setChoice] = useState<'heads' | 'tails'>('heads');
  const [isFlipping, setIsFlipping] = useState(false);
  const [resultSide, setResultSide] = useState<'heads' | 'tails' | null>(null);
  const flipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
    };
  }, []);

  const handleFlip = async () => {
    if (isFlipping) return;
    if (coins < bet) {
      audio.playHit();
      return;
    }

    setIsFlipping(true);
    setResultSide(null);
    audio.playCoin();

    const res = await onGamble(bet, choice);

    flipTimerRef.current = setTimeout(() => {
      setIsFlipping(false);

      if (!res.success) {
        audio.playHit();
        return;
      }

      setResultSide(res.outcomeSide || null);

      if (res.won) {
        audio.playScore();
      } else {
        audio.playHit();
      }
    }, 1200);
  };

  return (
    <div className="bg-surface-card border border-amber-500/30 rounded-2xl p-5 md:p-6 shadow-sm relative overflow-hidden select-none">
      <div className="flex flex-col md:flex-row items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-3xl shrink-0">
            🪙
          </div>
          <div>
            <div className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-0.5">
              DOUBLE OR NOTHING · 50/50
            </div>
            <h3 className="text-base font-black font-display text-text-primary uppercase tracking-wider">
              Lempar Koin Keberuntungan
            </h3>
            <p className="text-xs text-text-secondary font-sans mt-0.5">
              Pilih Kepala (HEADS) atau Ekor (TAILS). Tebakan benar menggandakan taruhan Anda.
              {resultSide && (
                <span className="ml-1.5 font-mono font-bold text-amber-600 dark:text-amber-400">
                  Hasil terakhir: {resultSide.toUpperCase()}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Gamble Controls */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Bet Picker */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-border-subtle">
            {[10, 20, 50, 100].map((val) => (
              <button
                key={val}
                onClick={() => setBet(val)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer tabular-nums whitespace-nowrap ${
                  bet === val
                    ? 'bg-amber-500 text-zinc-950 shadow-xs'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface-card'
                }`}
              >
                {val}🪙
              </button>
            ))}
          </div>

          {/* Heads or Tails Switch */}
          <div className="flex items-center bg-surface-subtle p-1 rounded-xl border border-border-subtle">
            <button
              onClick={() => setChoice('heads')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap ${
                choice === 'heads' ? 'bg-indigo-600 text-white' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              👑 HEADS
            </button>
            <button
              onClick={() => setChoice('tails')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap ${
                choice === 'tails' ? 'bg-indigo-600 text-white' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              ⭐ TAILS
            </button>
          </div>

          {/* Flip Action Button */}
          <button
            onClick={handleFlip}
            disabled={isFlipping || coins < bet}
            className={`px-4 py-2.5 rounded-xl font-display font-black text-xs uppercase tracking-wider transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap tabular-nums ${
              coins < bet
                ? 'bg-surface-subtle text-text-muted border border-border-subtle cursor-not-allowed'
                : isFlipping
                ? 'bg-amber-500/70 text-zinc-950'
                : 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-sm active:scale-95'
            }`}
          >
            {isFlipping ? (
              <>
                <RefreshCw size={13} className="animate-spin" />
                LEMPAR...
              </>
            ) : (
              `LEMPAR KOIN (${bet}🪙)`
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
