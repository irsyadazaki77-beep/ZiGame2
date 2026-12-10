import { useState, useCallback, useEffect } from 'react';
import { PlayerProfile, GameStats, GameMastery } from '../types';
import { progressionService } from '../services/progressionService';
import { useToast } from '../utils/ToastContext';
import { audio } from '../utils/audio';
import { storageService } from '../services/storageService';
import { getPlayerXpMultiplier } from '../config/prestigeConfig';
import { campaignAndGuildService } from '../services/campaignAndGuildService';

export function useProgressionManager(
  profile: PlayerProfile,
  onUpdateProfile: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void,
  games: GameStats[]
) {
  const { showToast } = useToast();
  
  // Load masteries from local storage or initialize empty
  const [masteries, setMasteries] = useState<Record<string, GameMastery>>(() => {
    try {
      const saved = localStorage.getItem('zigame_masteries');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Persist masteries when changed
  useEffect(() => {
    try {
      localStorage.setItem('zigame_masteries', JSON.stringify(masteries));
    } catch {
      // Ignore storage quota errors
    }
  }, [masteries]);

  const processGameSession = useCallback((
    gameId: string, 
    score: number, 
    durationMs: number
  ) => {
    const durationSec = Math.floor(durationMs / 1000);
    const game = games.find(g => g.id === gameId);
    
    // Calculate XP payload with Prestige multiplier
    const xpResult = progressionService.calculateSessionXp(gameId, score, durationSec);
    const prestigeMult = getPlayerXpMultiplier(profile);
    const earnedXp = Math.max(0, Math.round(xpResult.earnedXp * prestigeMult));
    
    if (earnedXp <= 0) return;

    // --- 1. GLOBAL PROFILE PROGRESSION ---
    const currentTotalXp = profile.xp || 0;
    const newTotalXp = currentTotalXp + earnedXp;
    
    const currentLevelData = progressionService.calculateLevel(currentTotalXp);
    const newLevelData = progressionService.calculateLevel(newTotalXp);
    
    const leveledUp = newLevelData.level > currentLevelData.level;
    
    if (leveledUp) {
      showToast('LEVEL UP!', `Kamu mencapai Level ${newLevelData.level}! (+${earnedXp} XP)`, 'success', '⭐');
      audio.playLevelUp();
    }

    // --- 2. PER-GAME MASTERY PROGRESSION ---
    const currentMastery = masteries[gameId] || profile.mastery?.[gameId] || {
      gameId,
      xp: 0,
      level: 1,
      milestonesUnlocked: [],
      highestScore: 0,
      totalPlays: 0
    };

    const isPB = score > currentMastery.highestScore;
    let masteryEarned = 25; // base per play
    if (durationSec > 30) masteryEarned += 25; // valid play
    if (isPB) masteryEarned += 150; // PB bonus
    masteryEarned += Math.floor(earnedXp * 0.5); // 50% of account XP goes to mastery

    const newMasteryXp = currentMastery.xp + masteryEarned;
    const masteryLvlData = progressionService.calculateMasteryLevel(newMasteryXp);
    const masteryLeveledUp = masteryLvlData.level > currentMastery.level;

    const updatedMastery: GameMastery = {
      ...currentMastery,
      xp: newMasteryXp,
      level: masteryLvlData.level,
      highestScore: Math.max(currentMastery.highestScore, score),
      totalPlays: currentMastery.totalPlays + 1,
      lastEarnedAt: Date.now()
    };

    if (masteryLeveledUp && !masteryLvlData.maxLevel) {
      setTimeout(() => {
        showToast('Mastery Up!', `Mastery ${game?.title || gameId} naik ke Lv.${masteryLvlData.level} (${masteryLvlData.title})!`, 'success', '🔥');
      }, 1500);
    }

    setMasteries(prev => ({
      ...prev,
      [gameId]: updatedMastery
    }));

    const updatedGuild = campaignAndGuildService.recordGameplayForGuild(earnedXp);

    onUpdateProfile(prev => ({
      ...prev,
      xp: (prev.xp || 0) + earnedXp,
      level: progressionService.calculateLevel((prev.xp || 0) + earnedXp).level,
      totalPlaytimeSec: (prev.totalPlaytimeSec || 0) + durationSec,
      guildId: updatedGuild.guildId || prev.guildId,
      guildContributedXp: Math.max(prev.guildContributedXp || 0, updatedGuild.contributedXp),
      mastery: {
        ...(prev.mastery || {}),
        [gameId]: updatedMastery
      }
    }));

    return {
      ...xpResult,
      earnedXp,
      masteryLevel: masteryLvlData.level
    };

  }, [profile, masteries, onUpdateProfile, games, showToast]);

  return {
    masteries,
    processGameSession,
    getLevelInfo: progressionService.calculateLevel
  };
}
