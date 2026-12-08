import React from 'react';
import { PlayerProfile } from '../../types';
import { Trophy, Users, Settings as SettingsIcon, LogIn, User, Sparkles, Crown } from 'lucide-react';
import { formatNumber } from '../../utils/format';
import {
  DEFAULT_RARE_BADGES,
  getBannerDefinition,
  getPrestigeTierMeta,
  getRareBadgeDefinition,
} from '../../config/prestigeConfig';
import { CYBER_GUILDS } from '../../services/campaignAndGuildService';

export type ProfileTab = 'overview' | 'prestige' | 'mastery' | 'achievements' | 'friends' | 'settings' | 'auth';

interface ProfileHeaderProps {
  profile: PlayerProfile;
  loggedInUser: string | null;
  activeTab: ProfileTab;
  setActiveTab: (tab: ProfileTab) => void;
  playerRank: { title: string; desc: string; color: string; bg: string };
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  profile,
  loggedInUser,
  activeTab,
  setActiveTab,
  playerRank
}) => {
  const tabs: Array<{ id: ProfileTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Ringkasan', icon: <User className="w-4 h-4" /> },
    { id: 'prestige', label: 'Prestige & Banner', icon: <Crown className="w-4 h-4" /> },
    { id: 'mastery', label: 'Mastery', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'achievements', label: 'Prestasi', icon: <Trophy className="w-4 h-4" /> },
    { id: 'friends', label: 'Teman', icon: <Users className="w-4 h-4" /> },
    { id: 'settings', label: 'Pengaturan', icon: <SettingsIcon className="w-4 h-4" /> },
    { id: 'auth', label: loggedInUser ? 'Akun' : 'Masuk', icon: <LogIn className="w-4 h-4" /> }
  ];

  const banner = getBannerDefinition(profile.selectedBanner);
  const prestigeLevel = profile.prestigeLevel || 0;
  const prestigeMeta = getPrestigeTierMeta(prestigeLevel);
  const activeGuild = CYBER_GUILDS.find((g) => g.id === (profile.guildId || 'nova-syndicate'));
  const badgeIds = (
    profile.selectedBadges && profile.selectedBadges.length > 0
      ? profile.selectedBadges
      : profile.rareBadges || DEFAULT_RARE_BADGES
  ).slice(0, 3);

  return (
    <div className="bg-surface-card border border-border-subtle rounded-2xl overflow-hidden shadow-sm">
      {/* Banner Background Hero */}
      <div
        className="p-5 sm:p-6 relative"
        style={{ backgroundImage: banner.gradientCss }}
      >
        <div className="absolute inset-0 bg-slate-950/55" />
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div 
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center text-3xl sm:text-4xl shadow-md border border-white/20 bg-slate-950/60 shrink-0"
              style={{ borderColor: `${profile.colorTheme}60` }}
            >
              {profile.avatar}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {activeGuild && (
                  <span className="text-xs font-mono font-black text-cyan-300">
                    [{activeGuild.tag}]
                  </span>
                )}
                <h1 className="text-xl sm:text-2xl font-display font-black tracking-wide text-white uppercase truncate">
                  {profile.name}
                </h1>
                {prestigeLevel > 0 && (
                  <span className="text-xs font-mono font-bold text-amber-300 inline-flex items-center gap-1">
                    <span>{prestigeMeta.badgeIcon}</span>
                    <span>P{prestigeLevel}</span>
                  </span>
                )}
                {loggedInUser && (
                  <span className="text-[11px] font-mono font-bold text-indigo-300 uppercase">
                    · Verified
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-mono text-slate-200">
                <span className="font-bold text-cyan-300 uppercase">{playerRank.title}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="tabular-nums">Level {profile.level || 1}</span>
                {profile.selectedTitle && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="text-amber-300 font-semibold">{profile.selectedTitle}</span>
                  </>
                )}
              </div>

              {badgeIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-200">
                  {badgeIds.map((id) => {
                    const def = getRareBadgeDefinition(id);
                    if (!def) return null;
                    return (
                      <span
                        key={id}
                        title={def.description}
                        className="inline-flex items-center gap-1 text-[11px] font-mono bg-slate-950/60 border border-white/15 px-2 py-0.5 rounded-lg"
                      >
                        <span>{def.icon}</span>
                        <span>{def.name}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end shrink-0">
            <div className="px-4 py-2 bg-slate-950/75 border border-white/15 rounded-xl flex items-center gap-2">
              <span className="text-amber-400 text-base">🪙</span>
              <span className="font-mono font-bold text-sm text-white tabular-nums">
                {formatNumber(profile.coins)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div 
        role="tablist"
        aria-label="Navigasi Profil"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x flex-nowrap px-4 sm:px-6 py-3 border-t border-border-subtle"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`profile-tabpanel-${tab.id}`}
            id={`profile-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 snap-start cursor-pointer ${
              activeTab === tab.id
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/40'
                : 'text-text-secondary hover:text-text-primary hover:bg-surface-subtle border border-transparent'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
