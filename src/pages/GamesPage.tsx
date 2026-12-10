import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import { GameStats } from '../types';
import { Search, Gamepad2, SlidersHorizontal, Star, Flame, Trophy, Award, Smartphone, Zap, Clock, Shield, Sparkles, Filter, X } from 'lucide-react';
import GameCard from '../components/GameCard';
import { Button, SearchInput, Select, EmptyState } from '../components/UI';
import { audioController } from '../sdk/audioController';
import { getGameQualityInfo } from '../config/qualityTiers';

interface GamesPageProps {
  games: GameStats[];
  onSelectGame: (id: string) => void;
}

export default function GamesPage({ games, onSelectGame }: GamesPageProps) {
  const [searchQuery, setSearchQuery] = useState(() => sessionStorage.getItem('zigame_search_query') || '');
  const [categoryTab, setCategoryTab] = useState<'all' | 'classic' | 'action' | 'puzzle' | 'reflex' | 'fav'>('all');
  const [sortOption, setSortOption] = useState<'popular' | 'highScore' | 'title' | 'newest'>('popular');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'Easy' | 'Medium' | 'Hard'>('all');
  const [inputFilter, setInputFilter] = useState<'all' | 'gamepad' | 'mobile' | 'keyboard'>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | 'quick' | 'standard' | 'deep'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'flagship' | 'competitive'>('all');
  const [showFilters, setShowFilters] = useState(false);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  // Debounce syncing searchQuery to sessionStorage
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem('zigame_search_query', searchQuery);
      } catch {}
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Keyboard shortcut '/' to focus search input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest?.('[role="dialog"]')
        )
      ) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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
        ? prev.filter(id => id !== gameId)
        : [...prev, gameId];
      try {
        localStorage.setItem('arcade_favorite_games', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const getCategoryFromGenre = (genre?: string) => {
    if (!genre) return 'action';
    const g = genre.toLowerCase();
    if (g.includes('classic') || g.includes('retro')) return 'classic';
    if (g.includes('action') || g.includes('shooter') || g.includes('endless') || g.includes('arcade')) return 'action';
    if (g.includes('puzzle') || g.includes('logic') || g.includes('math')) return 'puzzle';
    return 'reflex';
  };

  const isFuzzyMatch = (title: string, desc: string, query: string) => {
    if (!query.trim()) return true;
    const cleanQuery = query.toLowerCase().trim();
    const cleanTitle = title.toLowerCase();
    const cleanDesc = desc.toLowerCase();

    if (cleanTitle.includes(cleanQuery) || cleanDesc.includes(cleanQuery)) return true;

    const tokens = cleanQuery.split(/\s+/);
    return tokens.every(token => cleanTitle.includes(token) || cleanDesc.includes(token));
  };

  const featuredGames = useMemo(() => {
    return games.filter(g => g.featured).slice(0, 4);
  }, [games]);

  const filteredGames = useMemo(() => {
    const list = games.filter(g => {
      const matchesSearch = isFuzzyMatch(g.title, g.description, searchQuery);
      const isFav = favorites.includes(g.id);
      const quality = getGameQualityInfo(g.id);

      if (categoryTab === 'fav' && !isFav) return false;
      if (categoryTab !== 'all' && categoryTab !== 'fav' && getCategoryFromGenre(g.genre) !== categoryTab) return false;
      if (difficultyFilter !== 'all' && g.difficulty !== difficultyFilter) return false;

      if (inputFilter === 'gamepad' && !quality.gamepadOptimized) return false;
      if (inputFilter === 'mobile' && !quality.mobileOptimized) return false;

      if (durationFilter !== 'all' && quality.estimatedDuration !== durationFilter) return false;
      if (tierFilter === 'flagship' && quality.tier !== 'flagship') return false;
      if (tierFilter === 'competitive' && !quality.competitiveSupported) return false;

      return matchesSearch;
    });

    return list.sort((a, b) => {
      if (sortOption === 'popular') return b.plays - a.plays;
      if (sortOption === 'highScore') return b.highScore - a.highScore;
      if (sortOption === 'title') return a.title.localeCompare(b.title);
      if (sortOption === 'newest') {
        const newIds = [
          'boss-raid',
          'world-box',
          'desk-racer',
          'wizard-chess',
          'neon-drift',
          'jump-rope',
          'whack-a-drone',
          'cyber-mines',
          'neon-2048',
          'cyber-tetris'
        ];
        const aIndex = newIds.indexOf(a.id);
        const bIndex = newIds.indexOf(b.id);
        if (aIndex !== -1 && bIndex === -1) return -1;
        if (aIndex === -1 && bIndex !== -1) return 1;
        if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
        return 0;
      }
      return 0;
    });
  }, [games, searchQuery, categoryTab, sortOption, difficultyFilter, inputFilter, durationFilter, tierFilter, favorites]);

  const categories = [
    { value: 'all', label: 'Semua' },
    { value: 'classic', label: 'Klasik' },
    { value: 'action', label: 'Aksi' },
    { value: 'puzzle', label: 'Teka-Teki' },
    { value: 'reflex', label: 'Refleks' },
    { value: 'fav', label: 'Favorit' }
  ];

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (categoryTab !== 'all') count++;
    if (difficultyFilter !== 'all') count++;
    if (inputFilter !== 'all') count++;
    if (durationFilter !== 'all') count++;
    if (tierFilter !== 'all') count++;
    if (sortOption !== 'popular') count++;
    if (searchQuery.trim() !== '') count++;
    return count;
  }, [categoryTab, difficultyFilter, inputFilter, durationFilter, tierFilter, sortOption, searchQuery]);

  const hasActiveCustomFilters = activeFilterCount > 0;

  const resetAllFilters = () => {
    audioController.playCoin();
    setSearchQuery('');
    setCategoryTab('all');
    setDifficultyFilter('all');
    setInputFilter('all');
    setDurationFilter('all');
    setTierFilter('all');
    setSortOption('popular');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
      className="space-y-8 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      {/* Minimalist Page Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-white/[0.07] pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-text-primary">
            Katalog Game
          </h1>
          <p className="text-sm text-text-muted mt-1">
            {filteredGames.length} dari {games.length} permainan 3D tersedia
          </p>
        </div>

        {/* Clean Search & Filter Trigger */}
        <div className="flex items-center gap-2 w-full md:w-auto md:min-w-[360px]">
          <div className="flex-1 relative">
            <SearchInput
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari game..."
              className="w-full pr-8"
            />
            <kbd className="hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-text-muted px-1.5 py-0.5 rounded bg-surface-subtle border border-border-subtle pointer-events-none">
              /
            </kbd>
          </div>
          <button
            type="button"
            onClick={() => {
              audioController.playCoin();
              setShowFilters(!showFilters);
            }}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
              showFilters || hasActiveCustomFilters
                ? 'bg-white text-zinc-950 border-white'
                : 'bg-surface-card border-border-subtle text-text-secondary hover:text-text-primary'
            }`}
          >
            <SlidersHorizontal size={14} />
            <span className="hidden sm:inline">Filter</span>
            {hasActiveCustomFilters && (
              <span className="text-[11px] font-semibold tabular-nums">({activeFilterCount})</span>
            )}
          </button>
          {hasActiveCustomFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[40px] px-3 rounded-xl border border-border-subtle bg-surface-card text-xs font-medium text-text-muted hover:text-text-primary inline-flex items-center gap-1 cursor-pointer shrink-0"
              aria-label="Reset filter"
            >
              <X size={13} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs & Optional Filters */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {categories.map((cat) => {
              const isActive = categoryTab === cat.value;
              return (
                <button
                  key={cat.value}
                  onClick={() => {
                    audioController.playHit();
                    setCategoryTab(cat.value as typeof categoryTab);
                  }}
                  className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer select-none ${
                    isActive
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'bg-surface-card text-text-secondary hover:text-text-primary border border-border-subtle'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                audioController.playHit();
                setDurationFilter(durationFilter === 'quick' ? 'all' : 'quick');
              }}
              className={`min-h-[34px] px-3 rounded-full text-xs font-medium transition-colors cursor-pointer border ${
                durationFilter === 'quick'
                  ? 'bg-white/[0.12] border-white/25 text-white'
                  : 'bg-transparent border-border-subtle text-text-muted hover:text-text-primary'
              }`}
            >
              Sesi Singkat
            </button>
            <button
              type="button"
              onClick={() => {
                audioController.playHit();
                setTierFilter(tierFilter === 'flagship' ? 'all' : 'flagship');
              }}
              className={`min-h-[34px] px-3 rounded-full text-xs font-medium transition-colors cursor-pointer border ${
                tierFilter === 'flagship'
                  ? 'bg-white/[0.12] border-white/25 text-white'
                  : 'bg-transparent border-border-subtle text-text-muted hover:text-text-primary'
              }`}
            >
              Unggulan
            </button>
          </div>
        </div>

        {showFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="p-4 bg-surface-card border border-border-subtle rounded-2xl grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4"
          >
            <Select
              label="Tingkat Kesulitan"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
              options={[
                { value: 'all', label: 'Semua Kesulitan' },
                { value: 'Easy', label: 'Mudah' },
                { value: 'Medium', label: 'Sedang' },
                { value: 'Hard', label: 'Sulit' }
              ]}
            />
            <Select
              label="Kontrol"
              value={inputFilter}
              onChange={(e) => setInputFilter(e.target.value as typeof inputFilter)}
              options={[
                { value: 'all', label: 'Semua Kontrol' },
                { value: 'gamepad', label: 'Gamepad' },
                { value: 'mobile', label: 'Layar Sentuh' }
              ]}
            />
            <Select
              label="Durasi"
              value={durationFilter}
              onChange={(e) => setDurationFilter(e.target.value as typeof durationFilter)}
              options={[
                { value: 'all', label: 'Semua Durasi' },
                { value: 'quick', label: '< 3 Menit' },
                { value: 'standard', label: '3-5 Menit' },
                { value: 'deep', label: '5+ Menit' }
              ]}
            />
            <Select
              label="Urutkan"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as typeof sortOption)}
              options={[
                { value: 'popular', label: 'Terpopuler' },
                { value: 'newest', label: 'Terbaru' },
                { value: 'highScore', label: 'Skor Tertinggi' },
                { value: 'title', label: 'Nama A-Z' }
              ]}
            />
          </motion.div>
        )}
      </div>

      {/* Airy Full-Bleed Gallery Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filteredGames.length > 0 ? (
          filteredGames.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              onSelect={onSelectGame}
              isFavorite={favorites.includes(game.id)}
              onToggleFavorite={toggleFavorite}
            />
          ))
        ) : (
          <div className="col-span-full py-10">
            <EmptyState
              icon={<Search size={30} className="text-zinc-600" />}
              title="Tidak ada game ditemukan"
              description="Coba ubah kata kunci pencarian atau pilih kategori lain."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetAllFilters}
                  className="rounded-full"
                >
                  Reset Filter
                </Button>
              }
            />
          </div>
        )}
      </div>
    </motion.div>
  );
}
