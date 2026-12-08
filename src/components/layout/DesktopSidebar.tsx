import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Gamepad2, Trophy, Target, Award, User, Store, Shield, ChevronLeft, ChevronRight } from 'lucide-react';
import { useGameContext } from '../../contexts/GameContext';
import { APP_VERSION } from '../../config/version';

export interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Beranda', icon: Gamepad2 },
  { path: '/games', label: 'Eksplorasi', icon: Trophy },
  { path: '/challenges', label: 'Tantangan', icon: Target },
  { path: '/leaderboard', label: 'Peringkat', icon: Award },
  { path: '/shop', label: 'Toko', icon: Store },
  { path: '/profile', label: 'Profil', icon: User },
];

export interface DesktopSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = React.memo(({ 
  collapsed = false, 
  onToggleCollapse 
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useGameContext();

  return (
    <aside 
      className={`hidden md:flex flex-col h-screen fixed left-0 top-0 bg-surface-base/95 backdrop-blur-xl border-r border-border-subtle z-50 transition-all duration-200 ease-in-out ${
        collapsed ? 'w-[72px]' : 'w-[208px]'
      }`}
      aria-label="Sidebar Navigasi"
    >
      <div className="p-3 flex flex-col h-full">
        {/* Logo & Collapse Toggle */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} mb-6 px-1`}>
          <div 
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 cursor-pointer select-none group"
            title="ZiGame Home"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center shadow-md shadow-cyan-500/20 ring-1 ring-white/15 shrink-0 group-hover:scale-105 transition-transform">
              <Gamepad2 className="w-4 h-4 text-white" />
            </div>
            {!collapsed && (
              <div className="overflow-hidden">
                <div className="font-display font-black tracking-wider text-sm text-text-primary leading-none">
                  ZIGAME
                </div>
                <span className="text-[9px] font-mono text-cyan-400 tracking-wider uppercase block mt-0.5">
                  NEON AA · 3.0
                </span>
              </div>
            )}
          </div>

          {onToggleCollapse && !collapsed && (
            <button
              onClick={onToggleCollapse}
              className="px-1.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-hover text-text-secondary hover:text-text-primary flex items-center justify-center transition cursor-pointer gap-1"
              title="Kecilkan Sidebar ([)"
              aria-label="Kecilkan Sidebar ([)"
              aria-expanded={!collapsed}
            >
              <ChevronLeft size={14} />
              <kbd className="text-[9px] font-mono text-text-muted opacity-70">[</kbd>
            </button>
          )}
        </div>

        {/* Navigation List */}
        <div className="space-y-1 flex-1">
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.path;
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} py-2.5 rounded-xl text-xs font-semibold tracking-normal transition-all duration-150 cursor-pointer group relative ${
                  isActive 
                    ? 'bg-indigo-600 text-white font-bold shadow-md shadow-indigo-600/20' 
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${isActive ? 'text-white' : 'text-text-secondary'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}

                {/* Floating Tooltip in Collapsed Mode */}
                {collapsed && (
                  <div className="absolute left-full ml-2.5 px-2.5 py-1 bg-surface-elevated text-text-primary text-xs rounded-lg shadow-xl border border-border-medium opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity z-50 whitespace-nowrap">
                    {item.label}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Expand Button for Collapsed Mode */}
        {onToggleCollapse && collapsed && (
          <div className="my-2 flex justify-center">
            <button
              onClick={onToggleCollapse}
              className="px-2 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover text-text-secondary hover:text-text-primary flex items-center justify-center transition cursor-pointer gap-1"
              title="Perluas Sidebar ([)"
              aria-label="Perluas Sidebar ([)"
              aria-expanded={!collapsed}
            >
              <ChevronRight size={14} />
              <kbd className="text-[9px] font-mono text-text-muted opacity-70">[</kbd>
            </button>
          </div>
        )}

        {/* User Level Card & Quick Access Footer */}
        <div className="mt-auto pt-3 space-y-2.5">
          {/* Level Progress Widget */}
          <div 
            onClick={() => navigate('/profile')}
            className={`bg-surface-card hover:bg-surface-card-hover border border-border-subtle rounded-xl transition-colors cursor-pointer group ${
              collapsed ? 'p-2 flex flex-col items-center' : 'p-2.5'
            }`}
            title={`Level ${profile.level || 1} • ${profile.xp || 0} XP`}
          >
            {collapsed ? (
              <div className="text-center">
                <span className="text-[10px] font-mono font-bold text-indigo-500 block">
                  L{profile.level || 1}
                </span>
                <div className="w-8 h-1 bg-surface-sunken rounded-full mt-1 overflow-hidden">
                  <div 
                    className="h-full bg-indigo-500 rounded-full"
                    style={{ width: `${Math.min(100, (((profile.xp || 0) % 100) / 100) * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-mono font-bold text-text-primary group-hover:text-indigo-500">
                    LVL {profile.level || 1}
                  </span>
                  <span className="text-[9px] font-mono text-indigo-500 font-semibold">
                    {profile.xp || 0} XP
                  </span>
                </div>
                <div className="w-full h-1.5 bg-surface-sunken rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (((profile.xp || 0) % 100) / 100) * 100)}%` }}
                  />
                </div>
              </>
            )}
          </div>

          {/* Version & Security Tag */}
          {!collapsed ? (
            <div className="flex items-center justify-between px-1 text-[9px] font-mono text-text-muted">
              <span className="flex items-center gap-1">
                <Shield size={10} className="text-emerald-500 shrink-0" />
                Anti-Cheat
              </span>
              <span>v{APP_VERSION}</span>
            </div>
          ) : (
            <div className="flex justify-center text-text-muted" title={`Anti-Cheat v2 • v${APP_VERSION}`}>
              <Shield size={12} className="text-emerald-500" />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
});
