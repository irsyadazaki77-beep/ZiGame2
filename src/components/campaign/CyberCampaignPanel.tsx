import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Check, Trophy, Sparkles, Shield, Flame, ChevronRight, Award } from 'lucide-react';
import { GameStats, PlayerProfile } from '../../types';
import {
  CAMPAIGN_CHAPTERS,
  CampaignChapter,
  CampaignMission,
  campaignAndGuildService,
} from '../../services/campaignAndGuildService';
import { progressionService } from '../../services/progressionService';
import { audioController } from '../../sdk/audioController';
import { useToast } from '../../utils/ToastContext';

interface CyberCampaignPanelProps {
  profile: PlayerProfile;
  games: GameStats[];
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

export const CyberCampaignPanel: React.FC<CyberCampaignPanelProps> = ({
  profile,
  games,
  onUpdateProfile,
}) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [activeChapterId, setActiveChapterId] = useState<string>(CAMPAIGN_CHAPTERS[0].id);
  const [claimedIds, setClaimedIds] = useState<string[]>(() =>
    campaignAndGuildService.getClaimedCampaignIds()
  );

  const activeChapter =
    CAMPAIGN_CHAPTERS.find((c) => c.id === activeChapterId) || CAMPAIGN_CHAPTERS[0];

  const handleClaimMission = (mission: CampaignMission) => {
    if (claimedIds.includes(mission.id)) return;
    const isDone = campaignAndGuildService.isMissionCompleted(mission, games);
    if (!isDone) {
      audioController.playHit();
      showToast(
        'Misi Belum Selesai',
        `Mainkan ${mission.gameTitle} dan capai skor ${mission.targetScore} terlebih dahulu!`,
        'info'
      );
      return;
    }

    if (campaignAndGuildService.claimCampaignReward(mission.id)) {
      audioController.playLevelUp();
      setClaimedIds(campaignAndGuildService.getClaimedCampaignIds());
      onUpdateProfile((prev) => {
        const nextXp = (prev.xp || 0) + mission.rewardXp;
        const nextLevel = progressionService.calculateLevel(nextXp).level;
        return {
          ...prev,
          coins: (prev.coins || 0) + mission.rewardCoins,
          xp: nextXp,
          level: nextLevel,
        };
      });
      showToast(
        'Hadiah Misi Campaign Diklaim!',
        `+${mission.rewardCoins} Koin & +${mission.rewardXp} XP dari "${mission.title}"`,
        'success',
        '⚡'
      );
    }
  };

  const handleClaimChapterBonus = (chapter: CampaignChapter) => {
    const bonusKey = `bonus_${chapter.id}`;
    if (claimedIds.includes(bonusKey)) return;
    const allMissionsCompleted = chapter.missions.every((m) =>
      campaignAndGuildService.isMissionCompleted(m, games)
    );
    if (!allMissionsCompleted) {
      audioController.playHit();
      showToast(
        'Bab Belum Lengkap',
        'Selesaikan ketiga misi di bab ini untuk membuka peti bonus bab!',
        'info'
      );
      return;
    }

    if (campaignAndGuildService.claimCampaignReward(bonusKey)) {
      audioController.playWin();
      setClaimedIds(campaignAndGuildService.getClaimedCampaignIds());
      onUpdateProfile((prev) => {
        const nextXp = (prev.xp || 0) + chapter.completionBonusXp;
        const nextLevel = progressionService.calculateLevel(nextXp).level;
        return {
          ...prev,
          coins: (prev.coins || 0) + chapter.completionBonusCoins,
          xp: nextXp,
          level: nextLevel,
        };
      });
      showToast(
        `${chapter.title} Ditaklukkan!`,
        `Bonus Bab +${chapter.completionBonusCoins} Koin & +${chapter.completionBonusXp} XP ditambahkan!`,
        'success',
        '👑'
      );
    }
  };

  const totalMissions = CAMPAIGN_CHAPTERS.reduce((acc, c) => acc + c.missions.length, 0);
  const completedMissionsCount = CAMPAIGN_CHAPTERS.reduce(
    (acc, c) =>
      acc +
      c.missions.filter((m) => campaignAndGuildService.isMissionCompleted(m, games)).length,
    0
  );

  return (
    <div className="space-y-6" data-testid="cyber-campaign-panel">
      {/* Campaign Overview Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-surface-card border border-border-subtle flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 text-[10px] font-mono font-bold uppercase tracking-wider">
            <Flame size={12} /> 5-Chapter Story &amp; Tactical Progression
          </div>
          <h2 className="text-lg sm:text-xl font-display font-black text-text-primary uppercase tracking-wide">
            CYBER CAMPAIGN: <span className="text-cyan-400">SENTINEL PROTOCOL</span>
          </h2>
          <p className="text-xs text-text-secondary max-w-2xl">
            Jelajahi 5 bab ekspedisi lintas game 3D. Taklukkan target skor pada mode Normal, Hardcore, hingga Boss Rush untuk membuka hadiah koin dan XP besar.
          </p>
        </div>

        <div className="flex items-center gap-3 bg-surface-subtle border border-border-subtle px-4 py-3 rounded-2xl shrink-0">
          <Trophy size={20} className="text-amber-400" />
          <div className="font-mono">
            <div className="text-[10px] text-text-muted uppercase">PROGRES CAMPAIGN</div>
            <div className="text-sm font-black text-text-primary tabular-nums">
              {completedMissionsCount} / {totalMissions} MISI SELESAI
            </div>
          </div>
        </div>
      </div>

      {/* Chapter Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        {CAMPAIGN_CHAPTERS.map((chap) => {
          const isSelected = chap.id === activeChapter.id;
          const doneCount = chap.missions.filter((m) =>
            campaignAndGuildService.isMissionCompleted(m, games)
          ).length;
          const allDone = doneCount === chap.missions.length;

          return (
            <button
              key={chap.id}
              onClick={() => {
                audioController.playClick();
                setActiveChapterId(chap.id);
              }}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'bg-indigo-600/15 border-indigo-400 shadow-sm'
                  : 'bg-surface-card border-border-subtle hover:border-border-medium'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xl">{chap.badgeIcon}</span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded tabular-nums ${
                    allDone
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-surface-subtle text-text-muted'
                  }`}
                >
                  {doneCount}/{chap.missions.length}
                </span>
              </div>
              <div>
                <div className="text-xs font-display font-black text-text-primary uppercase truncate">
                  Bab {chap.chapterNumber}
                </div>
                <div className="text-[11px] text-text-secondary truncate">{chap.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Chapter Lore & Missions */}
      <div className="p-5 sm:p-6 rounded-3xl bg-surface-card border border-border-subtle space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl">{activeChapter.badgeIcon}</span>
              <h3 className="text-base sm:text-lg font-display font-black text-text-primary uppercase">
                {activeChapter.title} — {activeChapter.subtitle}
              </h3>
            </div>
            <p className="text-xs text-text-secondary leading-relaxed max-w-2xl">
              {activeChapter.lore}
            </p>
          </div>

          {/* Chapter Completion Chest */}
          {(() => {
            const bonusKey = `bonus_${activeChapter.id}`;
            const bonusClaimed = claimedIds.includes(bonusKey);
            const allCompleted = activeChapter.missions.every((m) =>
              campaignAndGuildService.isMissionCompleted(m, games)
            );
            return (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface-subtle border border-border-subtle shrink-0">
                <div className="text-right font-mono">
                  <div className="text-[10px] text-text-muted uppercase">BONUS PENAKLUKAN BAB</div>
                  <div className="text-xs font-black text-amber-400 tabular-nums">
                    +{activeChapter.completionBonusCoins} 🪙 · +{activeChapter.completionBonusXp} XP
                  </div>
                </div>
                {bonusClaimed ? (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono font-bold flex items-center gap-1">
                    <Check size={12} /> Diklaim
                  </span>
                ) : (
                  <button
                    onClick={() => handleClaimChapterBonus(activeChapter)}
                    disabled={!allCompleted}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold uppercase transition flex items-center gap-1 ${
                      allCompleted
                        ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer shadow-sm'
                        : 'bg-surface-card text-text-muted border border-border-subtle opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <Award size={13} /> Klaim Bab
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* 3 Missions Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {activeChapter.missions.map((mission, idx) => {
            const stat = games.find((g) => g.id === mission.gameId);
            const currentScore = stat?.highScore || 0;
            const currentPlays = stat?.plays || 0;
            const isDone = campaignAndGuildService.isMissionCompleted(mission, games);
            const isClaimed = claimedIds.includes(mission.id);
            const progressPct = isDone
              ? 100
              : Math.min(99, Math.round((currentScore / mission.targetScore) * 100));

            return (
              <div
                key={mission.id}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-4 transition ${
                  isClaimed
                    ? 'bg-surface-subtle/50 border-border-subtle opacity-75'
                    : isDone
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : 'bg-surface-subtle border-border-subtle hover:border-border-medium'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-surface-card border border-border-subtle text-text-secondary uppercase">
                      MISI {activeChapter.chapterNumber}.{idx + 1} · {mission.recommendedMode}
                    </span>
                    <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                      +{mission.rewardCoins} 🪙 · +{mission.rewardXp} XP
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-display font-black text-text-primary uppercase">
                      {mission.title}
                    </h4>
                    <div className="text-[11px] font-mono text-indigo-400 font-semibold">
                      Arena: {mission.gameTitle}
                    </div>
                    <p className="text-xs text-text-secondary mt-1 leading-relaxed">
                      {mission.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-border-subtle">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] font-mono text-text-muted tabular-nums">
                      <span>
                        REKOR SKOR: {currentScore.toLocaleString()} / {mission.targetScore.toLocaleString()}
                      </span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-surface-card overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isDone ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        audioController.playClick();
                        navigate(`/game/${mission.gameId}`);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Play size={12} /> Mainkan 3D
                    </button>

                    {isClaimed ? (
                      <span className="px-3 py-1.5 rounded-xl bg-surface-card border border-border-subtle text-text-muted text-xs font-mono font-bold flex items-center gap-1">
                        <Check size={12} /> Diklaim
                      </span>
                    ) : isDone ? (
                      <button
                        onClick={() => handleClaimMission(mission)}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-mono font-black uppercase cursor-pointer transition"
                      >
                        Klaim Hadiah
                      </button>
                    ) : (
                      <span className="text-[11px] font-mono text-text-muted">
                        Sesi: {currentPlays}/{mission.targetPlays}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
