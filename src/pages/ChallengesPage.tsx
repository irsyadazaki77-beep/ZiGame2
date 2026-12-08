import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Challenge, PlayerProfile, DailyMission, GameStats } from '../types';
import { challengeService } from '../services/challengeService';
import { progressionService } from '../services/progressionService';
import { audio } from '../utils/audio';
import Quests from './Quests';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  Target, Clock, Calendar, Sparkles, Check, Gift, ShieldAlert, Award, Star, Trophy, 
  HelpCircle, ArrowUpRight, ArrowDownRight, RefreshCw, Sparkle, Swords, Users, Play, Copy, Share2 
} from "lucide-react";
import { friendChallengeService, FriendChallenge } from '../services/friendChallengeService';
import { CreateFriendChallengeModal } from '../components/gamepage/CreateFriendChallengeModal';
import { BattlePassTrack } from '../components/rewards/BattlePassTrack';
import { GridLevelEditor } from '../components/gameplay/GridLevelEditor';
import { CyberCampaignPanel } from '../components/campaign/CyberCampaignPanel';
import { TournamentAndGuildsPanel } from '../components/competitive/TournamentAndGuildsPanel';
import { BossRaidTrackerPanel } from '../components/competitive/BossRaidTrackerPanel';
import { economyService } from '../services/economyService';

interface ChallengesPageProps {
  profile: PlayerProfile;
  games: GameStats[];
  dailyMissions: DailyMission[];
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

type ChallengesTab = 'daily' | 'weekly' | 'missions' | 'special' | 'quests' | 'friends' | 'battlepass' | 'ugc' | 'campaign' | 'league' | 'bossraid';

const VALID_CHALLENGES_TABS: ChallengesTab[] = [
  'daily',
  'weekly',
  'missions',
  'special',
  'quests',
  'friends',
  'battlepass',
  'ugc',
  'campaign',
  'league',
  'bossraid',
];

export default function ChallengesPage({
  profile,
  games,
  dailyMissions,
  onUpdateProfile
}: ChallengesPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab') as ChallengesTab | null;
  const [tab, setTabState] = useState<ChallengesTab>(
    initialTabParam && VALID_CHALLENGES_TABS.includes(initialTabParam) ? initialTabParam : 'daily'
  );
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [friendSubTab, setFriendSubTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedGameForChallenge, setSelectedGameForChallenge] = useState<GameStats>(() => games[0]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const setTab = (nextTab: ChallengesTab) => {
    setTabState(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  useEffect(() => {
    const param = searchParams.get('tab') as ChallengesTab | null;
    if (param && VALID_CHALLENGES_TABS.includes(param) && param !== tab) {
      setTabState(param);
    }
  }, [searchParams]);

  const incomingChallenges = friendChallengeService.getIncomingChallenges();
  const outgoingChallenges = friendChallengeService.getOutgoingChallenges();

  // Initialize and synchronize challenges on load
  useEffect(() => {
    const loaded = challengeService.generateChallengesIfOutdated(games);
    setChallenges(loaded);
  }, [games]);

  const filteredChallenges = challenges.filter(c => c.frequency === (tab === 'missions' ? 'daily' : tab));

  const handleClaim = (challenge: Challenge) => {
    if (!challenge.completed || challenge.claimed || claimingId === challenge.id) return;

    setClaimingId(challenge.id);
    economyService.claimReward(challenge.id, 'challenge', profile.name).then(res => {
      if (res.success && res.newBalance !== undefined) {
        audio.playLevelUp();
        
        const result = challengeService.claimChallenge(challenge.id);
        if (result.success) {
          const earnedXp = result.xp || 0;
          onUpdateProfile(prev => {
            const currentXp = prev.xp || 0;
            const nextXp = currentXp + earnedXp;
            const nextLevel = progressionService.calculateLevel(nextXp).level;
            return {
              ...prev,
              coins: res.newBalance,
              xp: nextXp,
              level: nextLevel
            };
          });
          
          setChallenges(challengeService.getStoredChallenges());
        }
      }
    }).finally(() => {
      setClaimingId(null);
    });
  };

  // Computes progress summary
  const completedCount = challenges.filter(c => c.completed && !c.claimed).length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-6 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-6"
    >
      {/* Visual Header Banner */}
      <section className="relative rounded-3xl overflow-hidden border border-cyan-500/25 bg-surface-card flex flex-col justify-center px-6 md:px-10 py-8 shadow-sm">
        <div className="absolute inset-0 bg-gradient-to-r from-surface-card via-surface-card/90 to-transparent z-10" />
        <div className="absolute inset-0 z-0 bg-gradient-to-r from-cyan-500/8 to-indigo-500/8" style={{ backgroundImage: 'radial-gradient(circle at 100% 50%, rgba(34, 211, 238, 0.10), transparent 50%), radial-gradient(circle at 0% 100%, rgba(99, 102, 241, 0.08), transparent 50%)' }} />

        <div className="relative z-20 max-w-2xl space-y-2">
          <div className="text-cyan-400 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5">
            <Trophy size={13} className="text-cyan-400" />
            <span>Musim 3: Neon Ascension · Arena Kompetitif</span>
          </div>
          <h1 className="text-xl md:text-3xl font-black tracking-wider text-text-primary font-display uppercase">
            TANTANGAN &amp; <span className="text-cyan-400">KOMPETISI NEON AA</span>
          </h1>
          <p className="text-text-secondary text-xs sm:text-sm leading-relaxed font-sans max-w-lg">
            Selesaikan misi harian, taklukkan Boss Raid 3D, panjat Liga Turnamen Mingguan, dan buka 50 tier hadiah Battle Pass Season 3.
          </p>
        </div>
      </section>

      {/* Filter Tabs Navigation */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar snap-x flex-nowrap pb-2 border-b border-border-subtle">
        <button
          onClick={() => { audio.playHit(); setTab('daily'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'daily' ? 'bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/30' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Clock size={13} /> Tantangan Harian
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('weekly'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'weekly' ? 'bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/30' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Calendar size={13} /> Mingguan
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('missions'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'missions' ? 'bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/30' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Target size={13} /> Misi Harian
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('special'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'special' ? 'bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/30' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Sparkles size={13} /> Spesial Season
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('quests'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'quests' ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Gift size={13} /> Pas Tantangan
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('friends'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'friends' ? 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 border border-indigo-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
        >
          <Swords size={13} className="text-indigo-400" /> Tantangan Teman
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('campaign'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'campaign' ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
          data-testid="tab-campaign"
        >
          <Award size={13} className="text-cyan-400" /> Campaign 3D
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('league'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition whitespace-nowrap shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'league' ? 'bg-purple-500/15 text-purple-400 border border-purple-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
          data-testid="tab-league-guilds"
        >
          <Users size={13} className="text-purple-400" /> Turnamen &amp; Guild
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('bossraid'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition whitespace-nowrap shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'bossraid' ? 'bg-rose-500/15 text-rose-400 border border-rose-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
          data-testid="tab-boss-raid"
        >
          <ShieldAlert size={13} className="text-rose-400" /> Boss Raid 3D
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('battlepass'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition whitespace-nowrap shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'battlepass' ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
          data-testid="tab-battlepass"
        >
          <Trophy size={13} className="text-cyan-400" /> Battle Pass S3
        </button>
        <button
          onClick={() => { audio.playHit(); setTab('ugc'); }}
          className={`px-4 py-2.5 rounded-xl text-xs font-mono font-bold uppercase transition whitespace-nowrap shrink-0 snap-start cursor-pointer flex items-center gap-1.5 ${
            tab === 'ugc' ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/35 font-black shadow-xs' : 'text-text-muted hover:text-text-primary border border-transparent'
          }`}
          data-testid="tab-ugc-editor"
        >
          <Sparkles size={13} className="text-emerald-400" /> Level Creator
        </button>
      </div>

      {/* Claim Indicator Notification if any claim is pending */}
      {completedCount > 0 && (
        <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-2xl flex items-center justify-between">
          <span className="text-[11px] font-mono text-amber-400 uppercase tracking-wide flex items-center gap-2">
            <Sparkle size={13} className="text-amber-400 animate-spin" />
            Ada {completedCount} tantangan selesai yang siap diklaim!
          </span>
        </div>
      )}

      {/* Main Grid View */}
      <div className="pt-2">
        {tab === 'campaign' ? (
          <CyberCampaignPanel profile={profile} games={games} onUpdateProfile={onUpdateProfile} />
        ) : tab === 'league' ? (
          <TournamentAndGuildsPanel profile={profile} games={games} onUpdateProfile={onUpdateProfile} />
        ) : tab === 'bossraid' ? (
          <BossRaidTrackerPanel profile={profile} onUpdateProfile={onUpdateProfile} />
        ) : tab === 'battlepass' ? (
          <BattlePassTrack profile={profile} onUpdateProfile={onUpdateProfile} />
        ) : tab === 'ugc' ? (
          <GridLevelEditor
            authorName={profile.name}
            onPlayLevel={(lvl) => navigate(`/game/${lvl.gameId}?ugc=${encodeURIComponent(lvl.id)}`)}
          />
        ) : tab === 'quests' ? (
          <Quests 
            dailyMissions={dailyMissions} 
            profile={profile} 
            onUpdateProfile={onUpdateProfile} 
            totalPlays={games.reduce((acc, g) => acc + g.plays, 0)} 
          />
        ) : tab === 'friends' ? (
          <div className="space-y-4">
            {/* Top Action Bar */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-5 rounded-3xl bg-surface-card border border-border-subtle shadow-xs">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-text-primary flex items-center gap-2">
                  <Swords size={18} className="text-indigo-500" />
                  Duel Skor Asinkron Bersama Teman
                </h2>
                <p className="text-xs text-text-muted mt-1">
                  Kirim tautan tantangan dengan target skor tertentu dan rebut hadiah koin!
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                {/* Game select dropdown for quick challenge creation */}
                <select
                  value={selectedGameForChallenge.id}
                  onChange={(e) => {
                    const found = games.find(g => g.id === e.target.value);
                    if (found) setSelectedGameForChallenge(found);
                  }}
                  className="px-3 py-2 bg-surface-subtle border border-border-subtle rounded-xl text-xs text-text-primary focus:outline-none"
                >
                  {games.slice(0, 15).map(g => (
                    <option key={g.id} value={g.id}>{g.title}</option>
                  ))}
                </select>

                <button
                  onClick={() => {
                    audio.playCoin();
                    setIsCreateModalOpen(true);
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-indigo-600/20 shrink-0"
                >
                  <Swords size={14} />
                  <span>Buat Tantangan</span>
                </button>
              </div>
            </div>

            {/* Sub-tab selection: Masuk vs Terkirim */}
            <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
              <button
                onClick={() => setFriendSubTab('incoming')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition cursor-pointer ${
                  friendSubTab === 'incoming'
                    ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 font-bold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Tantangan Masuk ({incomingChallenges.length})
              </button>
              <button
                onClick={() => setFriendSubTab('outgoing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition cursor-pointer ${
                  friendSubTab === 'outgoing'
                    ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 font-bold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Tantangan Terkirim ({outgoingChallenges.length})
              </button>
            </div>

            {/* Cards Display */}
            {friendSubTab === 'incoming' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {incomingChallenges.length > 0 ? (
                  incomingChallenges.map((ch) => {
                    const isWin = ch.status === 'completed';
                    const isFail = ch.status === 'failed';
                    const shareUrl = friendChallengeService.generateShareUrl(ch);

                    return (
                      <div
                        key={ch.id}
                        className={`p-5 rounded-3xl border transition flex flex-col justify-between gap-4 ${
                          isWin 
                            ? 'bg-emerald-500/5 border-emerald-500/25'
                            : isFail
                            ? 'bg-rose-500/5 border-rose-500/25'
                            : 'bg-surface-card border-border-subtle hover:border-border-medium'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-[10px] font-mono text-text-muted uppercase">
                              Dari: <span className="text-text-primary font-bold">{ch.challengerName}</span>
                            </span>
                            <h3 className="font-black text-sm text-text-primary mt-0.5">{ch.gameTitle}</h3>
                            {ch.message && (
                              <p className="text-xs text-text-muted italic mt-1 font-sans">
                                "{ch.message}"
                              </p>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[10px] text-text-muted font-mono block">TARGET</span>
                            <span className="text-base font-mono font-black text-amber-500">
                              {ch.targetScore.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-border-subtle">
                          <div className="text-xs font-mono">
                            {isWin ? (
                              <span className="text-emerald-500 font-bold flex items-center gap-1">
                                <Check size={13} /> Berhasil Ditaklukkan
                              </span>
                            ) : isFail ? (
                              <span className="text-rose-400 font-bold">
                                Skor Terakhir: {ch.achievedScore?.toLocaleString() || 0}
                              </span>
                            ) : (
                              <span className="text-indigo-400 font-medium">
                                Bounty: +{ch.bountyCoins} Koin
                              </span>
                            )}
                          </div>

                          <button
                            onClick={() => {
                              audio.playCoin();
                              navigate(`/game/${ch.gameId}?challenge=${friendChallengeService.encodeChallenge(ch)}`);
                            }}
                            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer active:scale-95"
                          >
                            <Play size={12} />
                            <span>{isWin ? 'Main Lagi' : 'Mainkan'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full text-center py-12 text-text-muted text-xs italic font-mono bg-surface-card rounded-3xl border border-border-subtle">
                    Belum ada tantangan masuk dari teman. Minta temanmu mengirimkan tautan tantangan atau buat tantangan baru untuk mereka!
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {outgoingChallenges.length > 0 ? (
                  outgoingChallenges.map((ch) => {
                    const shareUrl = friendChallengeService.generateShareUrl(ch);
                    const isCopied = copiedId === ch.id;

                    return (
                      <div
                        key={ch.id}
                        className="p-5 rounded-3xl border bg-surface-card border-border-subtle hover:border-border-medium transition flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-[10px] font-mono text-text-muted uppercase">Tantangan Kamu</span>
                            <h3 className="font-black text-sm text-text-primary mt-0.5">{ch.gameTitle}</h3>
                            <p className="text-xs text-text-muted italic mt-1 font-sans">"{ch.message}"</p>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[10px] text-text-muted font-mono block">TARGET</span>
                            <span className="text-base font-mono font-black text-amber-500">
                              {ch.targetScore.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-border-subtle">
                          <span className="text-xs font-mono text-emerald-400">
                            Bounty: +{ch.bountyCoins} Koin
                          </span>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(shareUrl);
                                  setCopiedId(ch.id);
                                  audio.playScore();
                                  setTimeout(() => setCopiedId(null), 2000);
                                } catch {}
                              }}
                              className="px-3 py-1.5 bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-text-primary rounded-xl text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                            >
                              <Copy size={12} />
                              <span>{isCopied ? 'Tersalin!' : 'Salin Link'}</span>
                            </button>

                            <a
                              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                                `🕹️ *TANTANGAN ZIGAME*\nCoba kalahkan skor *${ch.targetScore.toLocaleString()}* di *${ch.gameTitle}*!\n\nLink main:\n${shareUrl}`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center justify-center"
                            >
                              WA
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full text-center py-12 text-text-muted text-xs italic font-mono bg-surface-card rounded-3xl border border-border-subtle">
                    Kamu belum membuat tantangan keluar. Klik tombol "+ Buat Tantangan" untuk menantang temanmu sekarang!
                  </div>
                )}
              </div>
            )}

            {/* Create Challenge Modal */}
            {isCreateModalOpen && (
              <CreateFriendChallengeModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                activeGame={selectedGameForChallenge}
                profile={profile}
              />
            )}
          </div>
        ) : tab !== 'missions' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredChallenges.length > 0 ? (
              filteredChallenges.map((ch) => {
                const percent = Math.min(100, Math.round((ch.progress / ch.target) * 100));

                return (
                  <div
                    key={ch.id}
                    className={`p-4 rounded-3xl border transition flex flex-col justify-between gap-4 ${
                      ch.claimed
                        ? 'bg-surface-subtle/50 border-border-subtle opacity-60'
                        : ch.completed
                        ? 'bg-amber-500/5 border-amber-500/30 shadow-xs'
                        : 'bg-surface-card border-border-subtle hover:border-border-medium'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="text-2xl w-11 h-11 bg-surface-subtle border border-border-subtle rounded-xl flex items-center justify-center shrink-0">
                          {ch.icon}
                        </span>
                        <div>
                          <div className="flex items-center flex-wrap gap-1.5">
                            <h3 className="font-black text-xs sm:text-sm text-text-primary uppercase tracking-wide">{ch.title}</h3>
                            <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-surface-subtle text-text-muted uppercase">
                              {ch.category}
                            </span>
                          </div>
                          <p className="text-xs text-text-muted mt-1 leading-normal font-sans">{ch.description}</p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono font-black text-amber-500">+{ch.rewardCoins} 🪙</div>
                        <div className="text-[9px] font-mono text-indigo-500">+{ch.rewardXp} XP</div>
                      </div>
                    </div>

                    {/* Progress Bar & Actions */}
                    <div className="flex items-center justify-between gap-4 pt-3 border-t border-border-subtle">
                      <div className="flex-1 space-y-1">
                        <div className="flex justify-between text-[10px] font-mono text-text-muted">
                          <span>PROGRES: {ch.progress.toLocaleString()} / {ch.target.toLocaleString()}</span>
                          <span>{percent}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-surface-sunken rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              ch.completed ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      {ch.claimed ? (
                        <span className="text-[10px] font-mono font-black text-text-muted px-3 py-1.5 rounded-xl bg-surface-subtle border border-border-subtle flex items-center gap-1 uppercase select-none">
                          <Check size={11} /> Diklaim
                        </span>
                      ) : ch.completed ? (
                        <button
                          onClick={() => handleClaim(ch)}
                          disabled={claimingId === ch.id}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-mono font-black text-xs uppercase tracking-wider transition cursor-pointer shadow-xs flex items-center gap-1"
                        >
                          {claimingId === ch.id ? <RefreshCw size={11} className="animate-spin shrink-0" /> : null}
                          <span>{claimingId === ch.id ? 'Klaim...' : 'Klaim'}</span>
                        </button>
                      ) : (
                        <span className="text-[10px] font-mono text-text-muted px-3 py-1.5 uppercase select-none font-bold">
                          Aktif
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-12 text-text-muted text-xs italic font-mono bg-surface-card rounded-3xl border border-border-subtle">
                Tidak ada tantangan aktif dalam kategori ini.
              </div>
            )}
          </div>
        ) : (
          /* TAB 3: DAILY MISSIONS (PLAY TARGETS) */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {dailyMissions.length > 0 ? (
              dailyMissions.map((mission) => {
                const progressPercent = Math.min(100, Math.max(0, (mission.progress / mission.target) * 100));
                return (
                  <div 
                    key={mission.id}
                    className={`p-4 rounded-3xl border transition-all duration-300 flex flex-col justify-between gap-4 ${
                      mission.completed 
                        ? 'bg-surface-subtle/50 border-border-subtle opacity-60' 
                        : 'bg-surface-card border-border-subtle hover:border-border-medium'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="text-2xl w-11 h-11 bg-surface-subtle border border-border-subtle rounded-xl flex items-center justify-center shrink-0">
                          🎯
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h3 className="font-black text-xs sm:text-sm text-text-primary uppercase tracking-wide">{mission.description}</h3>
                            {mission.completed && (
                              <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 uppercase font-black">
                                Selesai
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-muted mt-1 leading-normal font-sans">Selesaikan sesi game harian untuk meraih coin bonus.</p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono font-black text-amber-500">+{mission.rewardCoins} 🪙</div>
                        <div className="text-[10px] font-mono text-text-muted uppercase tracking-widest">Coin</div>
                      </div>
                    </div>
                    
                    {/* Progress Bar & Info */}
                    <div className="flex items-center justify-between gap-4 pt-3 border-t border-border-subtle">
                      <div className="flex-1 space-y-1">
                        <div className="flex justify-between text-[10px] font-mono text-text-muted">
                          <span>PROGRES: {mission.progress} / {mission.target}</span>
                          <span>{Math.round(progressPercent)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-surface-sunken rounded-full overflow-hidden">
                          <div 
                            className="h-full rounded-full transition-all duration-800"
                            style={{ 
                              width: `${progressPercent}%`,
                              backgroundColor: mission.completed ? '#10b981' : '#6366f1'
                            }}
                          />
                        </div>
                      </div>

                      {mission.completed ? (
                        <span className="text-[10px] font-mono font-black text-emerald-600 dark:text-emerald-400 px-3 py-1.5 rounded-xl bg-emerald-500/5 border border-emerald-500/10 flex items-center gap-1 uppercase select-none">
                          <Check size={11} /> Selesai
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-text-muted px-3 py-1.5 uppercase select-none font-bold">
                          Hari ini
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full text-center py-12 text-text-muted text-xs italic font-mono bg-surface-card rounded-3xl border border-border-subtle">
                Tidak ada misi harian aktif saat ini.
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
