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
    <div className="bg-surface-card border border-border-subtle rounded-2xl overflow-hidden">
      {/* Banner Background Hero */}
      <div
        className="p-6 sm:p-7 relative"
        style={{ backgroundImage: banner.gradientCss }}
      >
        <div className="absolute inset-0 bg-[#090b10]/70" />
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl flex items-center justify-center text-3xl sm:text-4xl border border-white/15 bg-[#0d1017]/80 shrink-0"
              style={{ borderColor: `${profile.colorTheme}50` }}
            >
              {profile.avatar}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {activeGuild && (
                  <span className="text-xs font-medium text-zinc-300">
                    [{activeGuild.tag}]
                  </span>
                )}
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white truncate">
                  {profile.name}
                </h1>
                {prestigeLevel > 0 && (
                  <span className="text-xs font-medium text-amber-300 inline-flex items-center gap-1">
                    <span>{prestigeMeta.badgeIcon}</span>
                    <span>P{prestigeLevel}</span>
                  </span>
                )}
                {loggedInUser && (
                  <span className="text-xs text-zinc-400">
                    · Terverifikasi
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-zinc-300">
                <span className="font-medium text-white">{playerRank.title}</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="tabular-nums">Level {profile.level || 1}</span>
                {profile.selectedTitle && (
                  <>
                    <span aria-hidden="true" className="text-zinc-500">·</span>
                    <span className="text-zinc-300">{profile.selectedTitle}</span>
                  </>
                )}
              </div>

              {badgeIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-zinc-300">
                  {badgeIds.map((id) => {
                    const def = getRareBadgeDefinition(id);
                    if (!def) return null;
                    return (
                      <span
                        key={id}
                        title={def.description}
                        className="inline-flex items-center gap-1 text-[11px] bg-black/40 border border-white/10 px-2 py-0.5 rounded-md"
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
            <div className="px-4 py-2 bg-black/45 border border-white/10 rounded-xl flex items-center gap-2">
              <span className="text-amber-400 text-sm">🪙</span>
              <span className="font-semibold text-sm text-white tabular-nums">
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
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x flex-nowrap px-4 sm:px-6 py-3 border-t border-white/[0.07]"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`profile-tabpanel-${tab.id}`}
            id={`profile-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 snap-start cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-zinc-950 font-semibold'
                : 'text-text-secondary hover:text-text-primary hover:bg-white/[0.05]'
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
