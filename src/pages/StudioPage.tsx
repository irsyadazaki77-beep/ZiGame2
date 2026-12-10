import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Boxes,
  CheckCircle2,
  Compass,
  Film,
  Heart,
  Play,
  Search,
  Sparkles,
  Trophy,
  Download,
} from 'lucide-react';
import { GameStats, PlayerProfile } from '../types';
import {
  UgcArenaTheme,
  UgcCustomLevel,
  ugcLevelService,
} from '../services/ugcLevelService';
import {
  CAMPAIGN_CHAPTERS,
  campaignAndGuildService,
} from '../services/campaignAndGuildService';
import { economyService } from '../services/economyService';
import { progressionService } from '../services/progressionService';
import { audioController } from '../sdk/audioController';
import { useToast } from '../utils/ToastContext';
import { ArenaEditor3D } from '../components/studio/ArenaEditor3D';
import { CinematicReplayStage3D } from '../components/studio/CinematicReplayStage3D';
import { DynamicAudioMixer } from '../components/audio/DynamicAudioMixer';

interface StudioPageProps {
  games: GameStats[];
  profile: PlayerProfile;
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

type StudioTab = 'editor' | 'gallery' | 'campaign' | 'replays';

export default function StudioPage({ games, profile, onUpdateProfile }: StudioPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    const q = searchParams.get('tab');
    if (q === 'gallery' || q === 'campaign' || q === 'replays' || q === 'editor') return q;
    return 'editor';
  });

  // Gallery state
  const [communityArenas, setCommunityArenas] = useState<UgcCustomLevel[]>(() =>
    ugcLevelService.getSavedLevels()
  );
  const [gallerySearch, setGallerySearch] = useState('');
  const [themeFilter, setThemeFilter] = useState<'all' | UgcArenaTheme>('all');
  const [importCode, setImportCode] = useState('');
  const [loadedEditorArena, setLoadedEditorArena] = useState<UgcCustomLevel | null>(null);

  // Campaign claims state
  const [claimedCampaignIds, setClaimedCampaignIds] = useState<string[]>(() =>
    campaignAndGuildService.getClaimedCampaignIds()
  );

  useEffect(() => {
    let active = true;
    ugcLevelService.fetchCommunityArenas().then((arenas) => {
      if (active) setCommunityArenas(arenas);
    });
    return () => {
      active = false;
    };
  }, []);

  const switchTab = (tab: StudioTab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const filteredArenas = useMemo(() => {
    const q = gallerySearch.trim().toLowerCase();
    return communityArenas.filter((a) => {
      if (themeFilter !== 'all' && (a.theme || 'cyber-grid') !== themeFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.author.toLowerCase().includes(q)
      );
    });
  }, [communityArenas, gallerySearch, themeFilter]);

  const handleImportCode = () => {
    const decoded = ugcLevelService.decodeLevelCode(importCode);
    if (!decoded) {
      showToast('Kode Tidak Valid', 'Pastikan kode diawali dengan ZGLVL- dan lengkap.', 'error');
      return;
    }
    const updated = ugcLevelService.saveLevel(decoded);
    setCommunityArenas(updated);
    setLoadedEditorArena(decoded);
    setImportCode('');
    switchTab('editor');
    showToast('Arena Diimpor!', `${decoded.title} berhasil dimuat ke Editor 3D.`, 'success');
  };

  const handleLikeArena = async (arena: UgcCustomLevel) => {
    if (ugcLevelService.hasLikedArena(arena.id)) {
      showToast('Sudah Disukai', 'Kamu sudah menyukai arena ini.', 'info');
      return;
    }
    const nextLikes = await ugcLevelService.likeArena(arena);
    setCommunityArenas((prev) =>
      prev.map((item) => (item.id === arena.id ? { ...item, likesCount: nextLikes } : item))
    );
    audioController.playClick();
  };

  const handleClaimCampaign = async (rewardId: string, coins: number, xp: number, label: string) => {
    if (claimedCampaignIds.includes(rewardId)) return;
    const res = await economyService.claimReward(rewardId, 'campaign', profile.name);
    const awardedCoins = res.success && typeof res.amount === 'number' ? res.amount : coins;
    const awardedXp = res.success && typeof res.xp === 'number' ? res.xp : xp;

    campaignAndGuildService.claimCampaignReward(rewardId);
    setClaimedCampaignIds(campaignAndGuildService.getClaimedCampaignIds());

    onUpdateProfile((prev) => {
      const nextXp = (prev.xp || 0) + awardedXp;
      return {
        ...prev,
        coins: (prev.coins || 0) + awardedCoins,
        xp: nextXp,
        level: progressionService.calculateLevel(nextXp).level,
      };
    });

    audioController.playPowerup();
    showToast('Hadiah Kampanye Diklaim!', `${label}: +${awardedCoins} Koin & +${awardedXp} XP`, 'success');
  };

  return (
    <div
      className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 space-y-6"
      data-testid="studio-hub-page"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.07] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Studio 3D
          </h1>
          <p className="text-sm text-zinc-400 max-w-xl">
            Rancang arena 3D, jelajahi karya komunitas, selesaikan kampanye, dan putar ulang replay Ghost 3D.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-[#121620] p-1 rounded-xl border border-white/[0.07] self-start md:self-auto">
          {[
            { id: 'editor' as const, label: 'Editor 3D', icon: Boxes },
            { id: 'gallery' as const, label: 'Galeri', icon: Compass },
            { id: 'campaign' as const, label: 'Kampanye', icon: BookOpen },
            { id: 'replays' as const, label: 'Replay', icon: Film },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => switchTab(tab.id)}
                data-testid={`studio-tab-${tab.id}`}
                className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon size={13} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: 3D ARENA EDITOR */}
      {activeTab === 'editor' && (
        <ArenaEditor3D
          authorName={profile.name || 'Commander'}
          initialArena={loadedEditorArena}
          onPublished={(lvl) => {
            setCommunityArenas((prev) => [lvl, ...prev.filter((i) => i.id !== lvl.id)]);
          }}
        />
      )}

      {/* TAB 2: COMMUNITY UGC GALLERY */}
      {activeTab === 'gallery' && (
        <div className="space-y-5" data-testid="ugc-gallery-panel">
          <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={gallerySearch}
                  onChange={(e) => setGallerySearch(e.target.value)}
                  placeholder="Cari judul arena atau kreator..."
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <select
                value={themeFilter}
                onChange={(e) => setThemeFilter(e.target.value as 'all' | UgcArenaTheme)}
                className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-200"
              >
                <option value="all">Semua Tema</option>
                <option value="cyber-grid">Cyber Grid</option>
                <option value="solar-citadel">Solar Citadel</option>
                <option value="void-obsidian">Void Obsidian</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="Tempel kode ZGLVL-..."
                className="w-48 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-cyan-500"
              />
              <button
                onClick={handleImportCode}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={13} />
                Impor
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredArenas.map((arena) => {
              const liked = ugcLevelService.hasLikedArena(arena.id);
              const orbCount = arena.tiles.filter((t) => t === 2).length;
              return (
                <div
                  key={arena.id}
                  className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span className="uppercase text-cyan-400">{arena.theme || 'cyber-grid'}</span>
                      {arena.verifiedClear && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                          <CheckCircle2 size={11} /> VERIFIED
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-white">{arena.title}</h3>
                    <div className="text-xs text-zinc-400 font-mono">
                      Kreator: <span className="text-zinc-200">{arena.author}</span> · {orbCount} Energy Orb
                    </div>

                    {/* Crisp Mini Grid Preview */}
                    <div className="grid grid-cols-8 gap-0.5 p-2 rounded-xl bg-zinc-950 border border-zinc-800/80 w-fit">
                      {arena.tiles.slice(0, 64).map((t, i) => {
                        const cellColor =
                          t === 1
                            ? 'bg-sky-500/80'
                            : t === 2
                            ? 'bg-amber-400'
                            : t === 3
                            ? 'bg-rose-500'
                            : t === 4
                            ? 'bg-cyan-300'
                            : t === 5
                            ? 'bg-emerald-400'
                            : t === 6
                            ? 'bg-purple-400'
                            : 'bg-zinc-900';
                        return <div key={i} className={`w-2.5 h-2.5 rounded-[2px] ${cellColor}`} />;
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                    <button
                      onClick={() => handleLikeArena(arena)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                        liked
                          ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Heart size={12} />
                      {arena.likesCount || 0}
                    </button>

                    <button
                      onClick={() => {
                        setLoadedEditorArena(arena);
                        switchTab('editor');
                        showToast('Arena Dimuat', 'Klik "Uji Main 3D" untuk langsung bermain!', 'info');
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play size={12} />
                      Mainkan 3D
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: 3D STORY CAMPAIGN */}
      {activeTab === 'campaign' && (
        <div className="space-y-5" data-testid="campaign-3d-panel">
          {CAMPAIGN_CHAPTERS.map((chapter) => {
            const completedCount = chapter.missions.filter((m) =>
              campaignAndGuildService.isMissionCompleted(m, games)
            ).length;
            const allDone = completedCount === chapter.missions.length;
            const chapterClaimed = claimedCampaignIds.includes(chapter.id);

            return (
              <div
                key={chapter.id}
                className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                      {chapter.badgeIcon} {chapter.subtitle} · {completedCount}/{chapter.missions.length} Misi Selesai
                    </div>
                    <h2 className="text-lg font-black text-white mt-0.5">{chapter.title}</h2>
                    <p className="text-xs text-zinc-400 mt-1 max-w-2xl">{chapter.lore}</p>
                  </div>

                  <button
                    disabled={!allDone || chapterClaimed}
                    onClick={() =>
                      handleClaimCampaign(
                        chapter.id,
                        chapter.completionBonusCoins,
                        chapter.completionBonusXp,
                        chapter.title
                      )
                    }
                    className={`px-4 py-2 rounded-xl text-xs font-black shrink-0 inline-flex items-center gap-1.5 ${
                      chapterClaimed
                        ? 'bg-zinc-950 border border-emerald-500/30 text-emerald-400'
                        : allDone
                        ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 cursor-pointer'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    <Trophy size={13} />
                    {chapterClaimed
                      ? 'Bonus Bab Diklaim'
                      : `Bonus Bab: +${chapter.completionBonusCoins} Koin`}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {chapter.missions.map((mission) => {
                    const done = campaignAndGuildService.isMissionCompleted(mission, games);
                    const claimed = claimedCampaignIds.includes(mission.id);
                    const stat = games.find((g) => g.id === mission.gameId);

                    return (
                      <div
                        key={mission.id}
                        className="rounded-xl bg-zinc-950 border border-zinc-800 p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="text-cyan-400">{mission.gameTitle}</span>
                            <span className="text-zinc-500">{mission.recommendedMode}</span>
                          </div>
                          <div className="text-sm font-bold text-white">{mission.title}</div>
                          <p className="text-xs text-zinc-400">{mission.description}</p>
                          <div className="text-[11px] font-mono text-zinc-500 tabular-nums pt-1">
                            PB Kamu: {(stat?.highScore || 0).toLocaleString()} / {mission.targetScore.toLocaleString()}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-900">
                          {done && !claimed ? (
                            <button
                              onClick={() =>
                                handleClaimCampaign(
                                  mission.id,
                                  mission.rewardCoins,
                                  mission.rewardXp,
                                  mission.title
                                )
                              }
                              className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black cursor-pointer"
                            >
                              Klaim +{mission.rewardCoins} Koin
                            </button>
                          ) : claimed ? (
                            <span className="text-xs font-mono text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 size={13} /> Selesai & Diklaim
                            </span>
                          ) : (
                            <button
                              onClick={() => navigate(`/game/${mission.gameId}`)}
                              className="w-full py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-white cursor-pointer"
                            >
                              Mainkan Misi
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 4: CINEMATIC REPLAY THEATER & DYNAMIC AUDIO MIXER */}
      {activeTab === 'replays' && (
        <div className="space-y-6">
          <CinematicReplayStage3D games={games} />
          <DynamicAudioMixer />
        </div>
      )}
    </div>
  );
}
