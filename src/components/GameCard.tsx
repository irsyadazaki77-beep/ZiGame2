import React from 'react';
import { Play, Star } from 'lucide-react';
import { GameStats } from '../types';
import { audioController } from '../sdk/audioController';
import { GameArtwork } from './GameArtwork';

interface GameCardProps {
  game: GameStats;
  isFavorite: boolean;
  onToggleFavorite: (e: React.MouseEvent, id: string) => void;
  onSelect: (id: string) => void;
}

const GameCard: React.FC<GameCardProps> = React.memo(({ game, isFavorite, onToggleFavorite, onSelect }) => {
  const hasHighScore = (game.highScore || 0) > 0;

  return (
    <div
      onClick={() => {
        audioController.playCoin();
        onSelect(game.id);
      }}
      className="group relative flex flex-col cursor-pointer select-none focus:outline-none"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          audioController.playCoin();
          onSelect(game.id);
        }
      }}
      aria-label={`Mainkan ${game.title}`}
    >
      {/* Pure 16:10 Full-Bleed Studio Artwork */}
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#121620] ring-1 ring-white/[0.08] transition-all duration-300 group-hover:ring-white/25 group-hover:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)]">
        <GameArtwork game={game} />

        {/* Subtle Favorite Toggle (visible on hover or if favorited) */}
        <button
          onClick={(e) => onToggleFavorite(e, game.id)}
          aria-label={isFavorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}
          className={`absolute top-2.5 right-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 backdrop-blur-md transition-all duration-200 cursor-pointer ${
            isFavorite
              ? 'opacity-100 text-amber-400'
              : 'opacity-0 group-hover:opacity-100 text-white/75 hover:text-white'
          }`}
        >
          <Star size={14} className={isFavorite ? 'fill-amber-400 text-amber-400' : ''} />
        </button>

        {/* Quiet Apple Arcade / PS5 Play Indicator on Hover */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-zinc-950 shadow-xl transition-transform duration-200 group-hover:scale-100 scale-90">
            <Play size={16} fill="currentColor" className="ml-0.5" />
          </div>
        </div>
      </div>

      {/* Minimal Typography Below Card — Zero Borders, Zero Pills */}
      <div className="mt-3 px-0.5 space-y-0.5">
        <h3 className="truncate text-[15px] font-semibold tracking-tight text-text-primary transition-colors group-hover:text-white">
          {game.title}
        </h3>
        <div className="flex items-center gap-1.5 text-xs text-text-muted tabular-nums">
          <span className="truncate">{game.genre || 'Arcade'}</span>
          {hasHighScore ? (
            <>
              <span className="opacity-40">·</span>
              <span className="text-text-secondary font-medium">
                PB {game.highScore.toLocaleString()}
              </span>
            </>
          ) : game.difficulty ? (
            <>
              <span className="opacity-40">·</span>
              <span>{game.difficulty}</span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
});

export default GameCard;
