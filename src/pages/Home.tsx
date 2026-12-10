import React, { useMemo, useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { GameStats, DailyMission, Achievement, PlayerProfile, RecentlyPlayedEntry } from '../types';
import { dailyStreakService } from '../services/dailyStreakService';
import { getRecommendedGames } from '../utils/recommendationEngine';
import { audioController } from '../sdk/audioController';
import { useNavigate } from 'react-router-dom';
import { getGameQualityInfo } from '../config/qualityTiers';
import GameCard from '../components/GameCard';
import { SeasonalLiveHub } from '../components/home/SeasonalLiveHub';
import { LiveArenaSpotlightStrip } from '../components/home/LiveArenaSpotlightStrip';

const NewPlayerOnboardingModal = lazy(() =>
  import('../components/onboarding/NewPlayerOnboardingModal').then((m) => ({ default: m.NewPlayerOnboardingModal }))
);
const DailyStreakModal = lazy(() =>
  import('../components/rewards/DailyStreakModal').then((m) => ({ default: m.DailyStreakModal }))
);

interface HomeProps {
  games: GameStats[];
  dailyMissions: DailyMission[];
  achievements: Achievement[];
  profile: PlayerProfile;
  totalPlays: number;
  recentlyPlayed: RecentlyPlayedEntry[];
  onClearRecentlyPlayed: () => void;
  onSelectGame: (id: string) => void;
  onUpdateProfile: (updates: any) => void;
}

export default function Home({
  games,
  profile,
  totalPlays,
  recentlyPlayed,
  onSelectGame,
  onUpdateProfile,
}: HomeProps) {
  const navigate = useNavigate();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showDailyStreakModal, setShowDailyStreakModal] = useState(false);
  const streakInfo = useMemo(() => dailyStreakService.getStreakInfo(), [profile.streak, profile.lastPlayDate]);

  useEffect(() => {
    try {
      const isCompleted = localStorage.getItem('zigame_onboarding_completed') === 'true';
      if (!isCompleted && totalPlays === 0 && (!recentlyPlayed || recentlyPlayed.length === 0)) {
        setShowOnboarding(true);
      }
    } catch {}
  }, [totalPlays, recentlyPlayed]);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('arcade_favorite_games');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleFavorite = useCallback((e: React.MouseEvent, gameId: string) => {
    e.stopPropagation();
    audioController.playCoin();
    setFavorites((prev) => {
      const updated = prev.includes(gameId)
        ? prev.filter((id) => id !== gameId)
        : [...prev, gameId];
      try {
        localStorage.setItem('arcade_favorite_games', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const flagshipGames = useMemo(() => {
    const bossRaid = games.find((g) => g.id === 'boss-raid');
    const featured = games.filter((g) => g.featured && g.id !== 'boss-raid');
    const ordered = bossRaid ? [bossRaid, ...featured] : featured;
    if (ordered.length > 0) return ordered.slice(0, 8);
    return games.slice(0, 8);
  }, [games]);

  const recommendedGames = useMemo(() => {
    return getRecommendedGames(games, profile, recentlyPlayed).slice(0, 4);
  }, [games, profile, recentlyPlayed]);

  const quickPlayGames = useMemo(() => {
    const quick = games.filter((g) => getGameQualityInfo(g.id).estimatedDuration === 'quick');
    return (quick.length >= 4 ? quick : games.slice(8, 12)).slice(0, 4);
  }, [games]);

  const lastPlayedGameEntry = recentlyPlayed[0];
  const lastPlayedGame = lastPlayedGameEntry ? games.find((g) => g.id === lastPlayedGameEntry.gameId) : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-12 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-16"
    >
      {/* First-Run Onboarding Modal */}
      {showOnboarding && (
        <Suspense fallback={null}>
          <NewPlayerOnboardingModal
            games={games}
            profile={profile}
            onComplete={(favoriteGenres, selectedGameId) => {
              try {
                localStorage.setItem('zigame_onboarding_completed', 'true');
              } catch {}
              setShowOnboarding(false);
              if (favoriteGenres.length > 0) {
                onUpdateProfile({ favoriteGenre: favoriteGenres[0], hasCompletedOnboarding: true });
              } else {
                onUpdateProfile({ hasCompletedOnboarding: true });
              }
              if (selectedGameId) {
                onSelectGame(selectedGameId);
              }
            }}
            onSkip={() => {
              try {
                localStorage.setItem('zigame_onboarding_completed', 'true');
              } catch {}
              setShowOnboarding(false);
            }}
          />
        </Suspense>
      )}

      {/* Daily Login Streak Modal */}
      {showDailyStreakModal && (
        <Suspense fallback={null}>
          <DailyStreakModal
            isOpen={showDailyStreakModal}
            onClose={() => setShowDailyStreakModal(false)}
            profile={profile}
            onUpdateProfile={onUpdateProfile}
          />
        </Suspense>
      )}

      {/* 1. Single Cinematic Hero Anchor */}
      <SeasonalLiveHub
        profile={profile}
        games={games}
        onSelectGame={onSelectGame}
        streakDays={streakInfo.currentStreak}
        canClaimStreak={streakInfo.canClaimToday}
        onOpenStreak={() => setShowDailyStreakModal(true)}
      />

      {/* 2. Quiet 4-Card Studio Quick Access Rail */}
      <LiveArenaSpotlightStrip
        lastPlayedGame={lastPlayedGame}
        onSelectGame={onSelectGame}
        profile={profile}
      />

      {/* 3. Pilihan Studio */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-text-primary">
            Pilihan Studio
          </h2>
          <button
            type="button"
            onClick={() => {
              audioController.playClick();
              navigate('/games');
            }}
            className="text-xs font-medium text-text-secondary hover:text-white transition inline-flex items-center gap-0.5 cursor-pointer"
          >
            Lihat semua
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible gap-5 -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 sm:pb-0">
          {flagshipGames.map((game) => (
            <div key={game.id} className="snap-start shrink-0 w-[250px] sm:w-auto">
              <GameCard
                game={game}
                isFavorite={favorites.includes(game.id)}
                onToggleFavorite={toggleFavorite}
                onSelect={onSelectGame}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 4. Untuk Anda */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-text-primary">
            Untuk Anda
          </h2>
          <button
            type="button"
            onClick={() => {
              audioController.playClick();
              navigate('/games');
            }}
            className="text-xs font-medium text-text-secondary hover:text-white transition inline-flex items-center gap-0.5 cursor-pointer"
          >
            Semua game
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible gap-5 -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 sm:pb-0">
          {recommendedGames.map((game) => (
            <div key={game.id} className="snap-start shrink-0 w-[250px] sm:w-auto">
              <GameCard
                game={game}
                isFavorite={favorites.includes(game.id)}
                onToggleFavorite={toggleFavorite}
                onSelect={onSelectGame}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 5. Sesi Singkat */}
      {quickPlayGames.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-text-primary">
              Sesi Singkat
            </h2>
            <span className="text-xs text-text-muted">Ringan &amp; cepat dimainkan</span>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible gap-5 -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 sm:pb-0">
            {quickPlayGames.map((game) => (
              <div key={game.id} className="snap-start shrink-0 w-[250px] sm:w-auto">
                <GameCard
                  game={game}
                  isFavorite={favorites.includes(game.id)}
                  onToggleFavorite={toggleFavorite}
                  onSelect={onSelectGame}
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
}
