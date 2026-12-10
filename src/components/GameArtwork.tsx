import React from 'react';
import { GameStats } from '../types';

import keyartRacing from '../assets/images/studio_keyart_racing_1796774413057.jpg';
import keyartScifi from '../assets/images/studio_keyart_scifi_action_1796774415370.jpg';
import keyartArcade from '../assets/images/studio_keyart_arcade_arena_1796774414267.jpg';
import keyartRunner from '../assets/images/studio_keyart_cyber_runner_1796774416089.jpg';
import keyartStrategy from '../assets/images/studio_keyart_strategy_puzzle_1796774416716.jpg';
import keyartBoss from '../assets/images/studio_keyart_boss_titan_1796774416282.jpg';

interface GameArtworkProps {
  game: GameStats;
  className?: string;
}

type StudioArtworkVariant = {
  image: string;
  objectPosition?: string;
  scrim: string;
  accentHue: string;
};

const STUDIO_ARTWORK_BY_ID: Record<string, StudioArtworkVariant> = {
  // Flagship Boss / Action / RPG
  'boss-raid': {
    image: keyartBoss,
    objectPosition: 'center 25%',
    scrim: 'from-black/55 via-black/15 to-transparent',
    accentHue: 'rgba(244, 63, 94, 0.14)',
  },
  'void-survivor': {
    image: keyartBoss,
    objectPosition: 'center 35%',
    scrim: 'from-slate-950/60 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.14)',
  },
  'dungeon-crawler': {
    image: keyartBoss,
    objectPosition: 'center 42%',
    scrim: 'from-stone-950/60 via-transparent to-transparent',
    accentHue: 'rgba(245, 158, 11, 0.14)',
  },
  'cyber-slicer': {
    image: keyartBoss,
    objectPosition: 'center 22%',
    scrim: 'from-slate-950/55 via-transparent to-transparent',
    accentHue: 'rgba(99, 102, 241, 0.15)',
  },

  // Racing & Driving
  'vaporwave-racer': {
    image: keyartRacing,
    objectPosition: 'center 52%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.14)',
  },
  'desk-racer': {
    image: keyartRacing,
    objectPosition: '35% 55%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(251, 191, 36, 0.12)',
  },
  'neon-drift': {
    image: keyartRacing,
    objectPosition: '60% 48%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(129, 140, 248, 0.14)',
  },
  'space-drift': {
    image: keyartRacing,
    objectPosition: '50% 42%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(34, 211, 238, 0.14)',
  },

  // Sci-Fi Shooters & Space
  'space-defender': {
    image: keyartScifi,
    objectPosition: 'center 45%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  },
  'orbital-defense': {
    image: keyartScifi,
    objectPosition: 'center 58%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(245, 158, 11, 0.14)',
  },
  'cosmic-dodge': {
    image: keyartScifi,
    objectPosition: '42% 38%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(167, 139, 250, 0.14)',
  },
  'quantum-turret': {
    image: keyartScifi,
    objectPosition: '58% 50%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(52, 211, 153, 0.12)',
  },
  'neon-aim': {
    image: keyartScifi,
    objectPosition: '50% 40%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(244, 63, 94, 0.12)',
  },
  'meteor-typer': {
    image: keyartScifi,
    objectPosition: '46% 35%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  },
  'cyber-tower': {
    image: keyartScifi,
    objectPosition: '50% 62%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(14, 165, 233, 0.14)',
  },

  // Runners, Platformers & Reflex
  'cyber-runner': {
    image: keyartRunner,
    objectPosition: 'center 45%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  },
  'pixel-dino': {
    image: keyartRunner,
    objectPosition: '45% 52%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(16, 185, 129, 0.12)',
  },
  'flappy': {
    image: keyartRunner,
    objectPosition: '55% 36%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(251, 191, 36, 0.12)',
  },
  'gravity-flip': {
    image: keyartRunner,
    objectPosition: '50% 30%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(168, 85, 247, 0.14)',
  },
  'sky-hop': {
    image: keyartRunner,
    objectPosition: '48% 40%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.14)',
  },
  'pulse-rhythm': {
    image: keyartRunner,
    objectPosition: '52% 48%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(244, 114, 182, 0.14)',
  },
  'reaction-rush': {
    image: keyartRunner,
    objectPosition: '40% 45%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(251, 146, 60, 0.12)',
  },

  // Strategy, Board, Puzzle & Sandbox
  'wizard-chess': {
    image: keyartStrategy,
    objectPosition: 'center 48%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(245, 158, 11, 0.12)',
  },
  'neon-2048': {
    image: keyartStrategy,
    objectPosition: '60% 50%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(251, 191, 36, 0.14)',
  },
  'cyber-tetris': {
    image: keyartStrategy,
    objectPosition: '55% 44%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  },
  'maze-runner': {
    image: keyartStrategy,
    objectPosition: '45% 56%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(16, 185, 129, 0.12)',
  },
  'memory-match': {
    image: keyartStrategy,
    objectPosition: '52% 46%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(129, 140, 248, 0.14)',
  },
  'cyber-minesweeper': {
    image: keyartStrategy,
    objectPosition: '40% 52%',
    scrim: 'from-black/55 via-transparent to-transparent',
    accentHue: 'rgba(244, 63, 94, 0.12)',
  },
  'sudoku-cyber': {
    image: keyartStrategy,
    objectPosition: '58% 48%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  },
  'color-flood': {
    image: keyartStrategy,
    objectPosition: '62% 52%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(192, 132, 252, 0.14)',
  },
  'word-scramble': {
    image: keyartStrategy,
    objectPosition: '48% 44%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(52, 211, 153, 0.12)',
  },
  'math-blitz': {
    image: keyartStrategy,
    objectPosition: '54% 54%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(250, 204, 21, 0.12)',
  },
  'tic-tac-toe': {
    image: keyartStrategy,
    objectPosition: '38% 50%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(99, 102, 241, 0.12)',
  },
  'world-box': {
    image: keyartStrategy,
    objectPosition: '50% 42%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(34, 197, 94, 0.14)',
  },
  'cyber-pet': {
    image: keyartArcade,
    objectPosition: '50% 48%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.14)',
  },

  // Classic & Geometric Arcade Arenas
  'snake': {
    image: keyartArcade,
    objectPosition: 'center 48%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(16, 185, 129, 0.15)',
  },
  'brick-breaker': {
    image: keyartArcade,
    objectPosition: '42% 52%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.14)',
  },
  'neon-pong': {
    image: keyartArcade,
    objectPosition: '58% 46%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(99, 102, 241, 0.14)',
  },
  'neon-stacker': {
    image: keyartArcade,
    objectPosition: '48% 44%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(245, 158, 11, 0.14)',
  },
  'orbit-dash': {
    image: keyartArcade,
    objectPosition: '50% 50%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(34, 211, 238, 0.15)',
  },
  'arcade-hoops': {
    image: keyartArcade,
    objectPosition: '54% 46%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(249, 115, 22, 0.14)',
  },
  'neon-fishing': {
    image: keyartArcade,
    objectPosition: '46% 54%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(14, 165, 233, 0.16)',
  },
  'whack-a-bot': {
    image: keyartArcade,
    objectPosition: '56% 52%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(244, 63, 94, 0.14)',
  },
  'cyber-clicker': {
    image: keyartArcade,
    objectPosition: '50% 46%',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(168, 85, 247, 0.14)',
  },
};

function resolveVariant(game: GameStats): StudioArtworkVariant {
  if (STUDIO_ARTWORK_BY_ID[game.id]) {
    return STUDIO_ARTWORK_BY_ID[game.id];
  }

  const genre = (game.genre || '').toLowerCase();
  if (genre.includes('racing') || genre.includes('balap')) {
    return { image: keyartRacing, objectPosition: 'center', scrim: 'from-black/50 via-transparent to-transparent', accentHue: 'rgba(56, 189, 248, 0.12)' };
  }
  if (genre.includes('shoot') || genre.includes('space') || genre.includes('defense')) {
    return { image: keyartScifi, objectPosition: 'center', scrim: 'from-black/50 via-transparent to-transparent', accentHue: 'rgba(56, 189, 248, 0.12)' };
  }
  if (genre.includes('action') || genre.includes('boss') || genre.includes('rpg')) {
    return { image: keyartBoss, objectPosition: 'center 30%', scrim: 'from-black/55 via-transparent to-transparent', accentHue: 'rgba(244, 63, 94, 0.12)' };
  }
  if (genre.includes('puzzle') || genre.includes('strategy') || genre.includes('board') || genre.includes('sandbox')) {
    return { image: keyartStrategy, objectPosition: 'center', scrim: 'from-black/50 via-transparent to-transparent', accentHue: 'rgba(245, 158, 11, 0.12)' };
  }
  if (genre.includes('runner') || genre.includes('platform') || genre.includes('reflex') || genre.includes('rhythm')) {
    return { image: keyartRunner, objectPosition: 'center', scrim: 'from-black/50 via-transparent to-transparent', accentHue: 'rgba(129, 140, 248, 0.12)' };
  }

  return {
    image: keyartArcade,
    objectPosition: 'center',
    scrim: 'from-black/50 via-transparent to-transparent',
    accentHue: 'rgba(56, 189, 248, 0.12)',
  };
}

export const GameArtwork: React.FC<GameArtworkProps> = ({ game, className = '' }) => {
  const variant = resolveVariant(game);

  return (
    <div className={`relative w-full h-full overflow-hidden select-none bg-[#0d1017] ${className}`}>
      <img
        src={variant.image}
        alt={game.title}
        loading="eager"
        decoding="async"
        style={{ objectPosition: variant.objectPosition || 'center' }}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
      />

      {/* Subtle studio color wash for visual identity across titles */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 80% 18%, ${variant.accentHue}, transparent 60%)`,
        }}
      />

      {/* Quiet studio bottom vignette */}
      <div className={`absolute inset-0 bg-gradient-to-t ${variant.scrim} pointer-events-none`} />
    </div>
  );
};
