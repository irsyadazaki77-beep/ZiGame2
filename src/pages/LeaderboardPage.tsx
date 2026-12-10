import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { GameStats, LeaderboardCategory, RivalryInsight } from '../types';
import { audio } from '../utils/audio';
import { logger } from '../utils/logger';
import { Trophy, Calendar, Sparkles, CheckCircle, ChevronLeft, ChevronRight, ShieldCheck, RefreshCw, AlertCircle, Play } from "lucide-react";

interface LeaderboardPageProps {
  games: GameStats[];
  currentUsername: string;
}

export default function LeaderboardPage({ games, currentUsername }: LeaderboardPageProps) {
  const navigate = useNavigate();
  const [selectedGameId, setSelectedGameId] = useState(games[0]?.id || 'snake');
  const [category, setCategory] = useState<LeaderboardCategory>('global');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [userRank, setUserRank] = useState<number | null>(null);
  const [userEntry, setUserEntry] = useState<any | null>(null);
  const [rivalryInsight, setRivalryInsight] = useState<RivalryInsight | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const handleRetry = useCallback(() => {
    audio.playClick();
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!selectedGameId) return;
    let isCancelled = false;
    const fetchLeaderboard = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        let url = `/api/leaderboard/${selectedGameId}?category=${category}&page=${page}&limit=10&username=${encodeURIComponent(currentUsername)}`;

        if (category === 'ranked') {
          url = `/api/competitive/leaderboard/${selectedGameId}?limit=50`;
        }

        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`Gagal memuat papan peringkat (${res.status})`);
        }
        const data = await res.json();
        if (isCancelled) return;

        if (data.success) {
          if (category === 'ranked') {
            setLeaderboard(data.entries || []);
            setUserRank(data.userRank || null);
            setUserEntry(data.userEntry || null);
            setTotalPages(1);
          } else {
            setLeaderboard(data.leaderboard || []);
            setTotalPages(data.totalPages || 1);
            setUserRank(null);
            setUserEntry(null);
          }
          setRivalryInsight(data.rivalryInsight || null);
        } else {
          setErrorMessage(data.message || 'Gagal memuat data papan peringkat.');
        }
      } catch (e) {
        if (!isCancelled) {
          logger.error('Failed to fetch leaderboard', { error: e as Error });
          setErrorMessage('Tidak dapat terhubung ke server papan peringkat. Periksa koneksi Anda lalu coba lagi.');
        }
      }
      if (!isCancelled) {
        setLoading(false);
      }
    };
    fetchLeaderboard();
    return () => {
      isCancelled = true;
    };
  }, [selectedGameId, category, page, currentUsername, retryToken]);

  const selectedGame = games.find((g) => g.id === selectedGameId);
  const topThree = leaderboard.slice(0, 3);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="space-y-6 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-white/[0.07] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-text-primary">
            Papan Peringkat
          </h1>
          <p className="text-sm text-text-muted">
            Skor terverifikasi di seluruh arena 3D
          </p>
        </div>

        {selectedGame && (
          <button
            onClick={() => {
              audio.playCoin();
              navigate(`/game/${selectedGame.id}`);
            }}
            className="self-start md:self-auto px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play size={13} className="fill-current" /> Mainkan {selectedGame.title}
          </button>
        )}
      </div>

      {/* Primary Configuration Row */}
      <div className="flex flex-col gap-3">
        {/* Category selector row */}
        <div className="grid grid-cols-2 sm:flex bg-surface-card p-1 rounded-xl border border-border-subtle gap-1 w-full sm:w-fit">
          {[
            { id: 'global' as const, label: 'Global', icon: Trophy },
            { id: 'weekly' as const, label: 'Mingguan', icon: Calendar },
            { id: 'seasonal' as const, label: 'Musim', icon: Sparkles },
            { id: 'ranked' as const, label: 'Ranked', icon: ShieldCheck },
          ].map((item) => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { audio.playCoin(); setCategory(item.id); setPage(1); }}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  active ? 'bg-white text-zinc-950 font-semibold' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Icon size={13} /> {item.label}
              </button>
            );
          })}
        </div>

        {/* Game Selector horizontal list */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar">
          {games.map((g) => (
            <button
              key={g.id}
              onClick={() => { audio.playHit(); setSelectedGameId(g.id); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer border select-none whitespace-nowrap ${
                selectedGameId === g.id
                  ? 'bg-white/[0.12] text-white border-white/25'
                  : 'bg-surface-card border-border-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="truncate max-w-[130px]">{g.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Rivalry Insight Notification Banner */}
      {rivalryInsight && (
        <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs font-mono text-indigo-600 dark:text-indigo-300">
          <span className="text-sm">⚔️</span>
          <div>
            <span className="font-bold mr-1.5">Informasi Rival:</span>
            <span>{rivalryInsight.message}</span>
          </div>
        </div>
      )}

      {/* Loading, Error, Empty, or Leaderboard Data */}
      {loading ? (
        <div className="p-12 text-center text-text-secondary text-xs font-mono border border-border-subtle border-dashed rounded-3xl bg-surface-card flex flex-col items-center gap-3" aria-live="polite">
          <RefreshCw size={20} className="animate-spin text-indigo-500" />
          <span>Mengambil data skor terverifikasi dari cloud...</span>
        </div>
      ) : errorMessage ? (
        <div className="p-10 text-center border border-rose-500/30 rounded-3xl bg-surface-card flex flex-col items-center gap-3" role="alert">
          <AlertCircle size={26} className="text-rose-500" />
          <p className="text-xs sm:text-sm text-text-primary font-medium max-w-md">{errorMessage}</p>
          <button
            onClick={handleRetry}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold uppercase flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <RefreshCw size={13} /> Coba Lagi
          </button>
        </div>
      ) : leaderboard.length === 0 ? (
        <div className="p-12 text-center border border-border-subtle border-dashed rounded-3xl bg-surface-card flex flex-col items-center gap-4" aria-live="polite">
          <p className="text-text-secondary text-xs sm:text-sm">
            Belum ada data skor terekam untuk game &ldquo;{selectedGame?.title || 'ini'}&rdquo; di kategori ini. Jadilah juara pertama!
          </p>
          <button
            onClick={() => {
              audio.playCoin();
              navigate(`/game/${selectedGameId}`);
            }}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold uppercase flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Play size={13} /> Mainkan Sekarang
          </button>
        </div>
      ) : (
        <div className="space-y-6" aria-live="polite">
          {/* Podium for Top 3 (Rendered only on page 1) */}
          {page === 1 && topThree.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 xs:gap-2 sm:gap-4 pt-2 pb-2 px-1 max-w-lg sm:max-w-2xl mx-auto items-end">
              {/* 2nd Place */}
              {topThree[1] ? (
                <div className="flex flex-col items-center order-1">
                  <div className="relative mb-1 sm:mb-2">
                    <span className="text-xl xs:text-2xl sm:text-3xl p-1 sm:p-2 bg-surface-card border border-border-subtle rounded-xl sm:rounded-2xl block relative">
                      {topThree[1].playerAvatar || '👾'}
                    </span>
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 xs:w-5 xs:h-5 sm:w-6 sm:h-6 bg-zinc-400 text-zinc-950 font-black text-[9px] xs:text-[10px] sm:text-xs font-mono rounded-full flex items-center justify-center border border-zinc-500 shadow">
                      2
                    </span>
                  </div>
                  <div className="text-center w-full min-w-0">
                    <h3 className="font-bold text-[10px] xs:text-[11px] sm:text-xs text-text-primary truncate max-w-[65px] xs:max-w-[85px] sm:max-w-[140px] mx-auto">{topThree[1].playerName}</h3>
                    <p className="font-mono text-[9px] xs:text-[10px] sm:text-[11px] text-amber-500 font-bold mt-0.5 tabular-nums">{topThree[1].score.toLocaleString()}</p>
                  </div>
                  <div className="w-full h-8 sm:h-12 bg-surface-subtle border-t border-border-subtle rounded-t-lg mt-1.5"></div>
                </div>
              ) : <div className="order-1" />}

              {/* 1st Place */}
              {topThree[0] && (
                <div className="flex flex-col items-center order-2">
                  <div className="relative mb-1 sm:mb-2">
                    <span className="text-2xl xs:text-3xl sm:text-4xl p-1.5 sm:p-2.5 bg-surface-card border-2 border-amber-500 rounded-2xl sm:rounded-3xl block relative shadow-lg shadow-amber-500/15">
                      {topThree[0].playerAvatar || '👑'}
                    </span>
                    <span className="absolute -top-2 -right-2 w-5 h-5 xs:w-6 xs:h-6 sm:w-7 sm:h-7 bg-amber-500 text-zinc-950 font-black text-[10px] xs:text-xs sm:text-sm font-mono rounded-full flex items-center justify-center border border-amber-400 shadow">
                      1
                    </span>
                  </div>
                  <div className="text-center w-full min-w-0">
                    <h3 className="font-bold text-[11px] xs:text-xs sm:text-sm text-text-primary truncate max-w-[75px] xs:max-w-[100px] sm:max-w-[150px] mx-auto flex items-center justify-center gap-0.5">
                      <span className="truncate">{topThree[0].playerName}</span>
                      <CheckCircle size={11} className="text-amber-500 shrink-0" />
                    </h3>
                    <p className="font-mono text-[10px] xs:text-xs text-amber-500 font-black mt-0.5 tabular-nums">{topThree[0].score.toLocaleString()} pts</p>
                  </div>
                  <div className="w-full h-12 sm:h-16 bg-amber-500/15 border-t-2 border-amber-500/40 rounded-t-lg mt-1.5"></div>
                </div>
              )}

              {/* 3rd Place */}
              {topThree[2] ? (
                <div className="flex flex-col items-center order-3">
                  <div className="relative mb-1 sm:mb-2">
                    <span className="text-xl xs:text-2xl sm:text-3xl p-1 sm:p-2 bg-surface-card border border-border-subtle rounded-xl sm:rounded-2xl block relative">
                      {topThree[2].playerAvatar || '👾'}
                    </span>
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 xs:w-5 xs:h-5 sm:w-6 sm:h-6 bg-amber-700 text-white font-black text-[9px] xs:text-[10px] sm:text-xs font-mono rounded-full flex items-center justify-center border border-amber-600 shadow">
                      3
                    </span>
                  </div>
                  <div className="text-center w-full min-w-0">
                    <h3 className="font-bold text-[10px] xs:text-[11px] sm:text-xs text-text-secondary truncate max-w-[65px] xs:max-w-[85px] sm:max-w-[140px] mx-auto">{topThree[2].playerName}</h3>
                    <p className="font-mono text-[9px] xs:text-[10px] sm:text-[11px] text-amber-500 font-bold mt-0.5 tabular-nums">{topThree[2].score.toLocaleString()}</p>
                  </div>
                  <div className="w-full h-6 sm:h-8 bg-amber-500/10 border-t border-amber-600/30 rounded-t-lg mt-1.5"></div>
                </div>
              ) : <div className="order-3" />}
            </div>
          )}

          {/* List for remainder ranks */}
          <div className="space-y-1.5 max-w-3xl mx-auto">
            {leaderboard.map((entry, index) => {
              const globalRank = (page - 1) * 10 + index + 1;
              if (page === 1 && globalRank <= 3) return null;
              const isUser = entry.playerName.toUpperCase() === currentUsername.toUpperCase();

              return (
                <div
                  key={index}
                  className={`p-3 rounded-xl border flex items-center justify-between transition ${
                    isUser
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-surface-card border-border-subtle'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-black w-6 text-center text-text-muted tabular-nums">
                      #{globalRank}
                    </span>
                    <span className="text-xl p-1 bg-surface-subtle border border-border-subtle rounded-xl">
                      {entry.playerAvatar || '👾'}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-text-primary uppercase">{entry.playerName}</span>
                        <CheckCircle size={11} className="text-emerald-500" />
                        {entry.tier && (
                          <span className="text-[9px] px-1.5 py-0.5 bg-surface-subtle text-text-secondary border border-border-subtle rounded font-bold">
                            {entry.tier}
                          </span>
                        )}
                        {isUser && (
                          <span className="text-[8px] font-mono px-1 bg-amber-500 text-zinc-950 rounded font-black uppercase">
                            Anda
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-text-muted">
                        {entry.submittedAt ? new Date(entry.submittedAt).toLocaleDateString() : 'Terverifikasi'}
                      </span>
                    </div>
                  </div>

                  <div className="text-right tabular-nums">
                    <span className={`text-xs sm:text-sm font-mono font-black ${category === 'ranked' ? 'text-rose-500 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {category === 'ranked' ? (entry.rating || 1000) : entry.score.toLocaleString()}
                    </span>
                    <span className="text-[9px] font-mono text-text-muted block uppercase">
                      {category === 'ranked' ? 'RP' : 'pts'}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* My Position context if not in top list */}
            {userRank && userRank > leaderboard.length && userEntry && (
              <div className="mt-4 pt-4 border-t border-border-subtle">
                <div className="p-3 rounded-xl border bg-rose-500/10 border-rose-500/40 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-black w-6 text-center text-rose-500 dark:text-rose-400 tabular-nums">
                      #{userRank}
                    </span>
                    <span className="text-xl p-1 bg-surface-subtle border border-border-subtle rounded-xl">
                      {userEntry.playerAvatar || '👤'}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-text-primary uppercase">{userEntry.playerName}</span>
                        <CheckCircle size={11} className="text-emerald-500" />
                        <span className="text-[9px] px-1.5 py-0.5 bg-surface-subtle text-text-secondary border border-border-subtle rounded font-bold uppercase">
                          {userEntry.tier || 'BRONZE'}
                        </span>
                        <span className="text-[8px] font-mono px-1 bg-rose-500 text-white rounded font-black uppercase">
                          POSISI ANDA
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-text-muted italic">
                        Terus bermain untuk masuk ke TOP 50!
                      </span>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-xs sm:text-sm font-mono font-black text-rose-500 dark:text-rose-400">
                      {userEntry.rating || 1000}
                    </span>
                    <span className="text-[9px] font-mono text-text-muted block uppercase">RP</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pagination */}
          <div className="max-w-3xl mx-auto flex items-center justify-between bg-surface-card p-3.5 rounded-2xl border border-border-subtle">
            <button
              onClick={() => { audio.playHit(); setPage((p) => Math.max(1, p - 1)); }}
              disabled={page <= 1}
              className="px-3.5 py-2 rounded-xl bg-surface-subtle border border-border-subtle hover:bg-surface-elevated text-text-primary text-xs font-mono font-bold transition flex items-center gap-1 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft size={14} /> Sblm
            </button>

            <span className="text-xs font-mono text-text-secondary uppercase tabular-nums">
              Halaman {page} dari {totalPages}
            </span>

            <button
              onClick={() => { audio.playHit(); setPage((p) => Math.min(totalPages, p + 1)); }}
              disabled={page >= totalPages}
              className="px-3.5 py-2 rounded-xl bg-surface-subtle border border-border-subtle hover:bg-surface-elevated text-text-primary text-xs font-mono font-bold transition flex items-center gap-1 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Lanjut <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
