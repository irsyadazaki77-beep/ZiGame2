import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Gamepad2,
  Compass,
  Target,
  Award,
  User,
  Store,
  ChevronLeft,
  ChevronRight,
  Swords,
  Wrench,
  Boxes,
} from 'lucide-react';
import { useGameContext } from '../../contexts/GameContext';

export interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'main' | 'create' | 'account';
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Beranda', icon: Gamepad2, section: 'main' },
  { path: '/games', label: 'Eksplorasi', icon: Compass, section: 'main' },
  { path: '/arena', label: 'Arena Live', icon: Swords, section: 'main' },
  { path: '/hangar', label: 'Hangar 3D', icon: Wrench, section: 'create' },
  { path: '/studio', label: 'Studio 3D', icon: Boxes, section: 'create' },
  { path: '/challenges', label: 'Tantangan', icon: Target, section: 'account' },
  { path: '/leaderboard', label: 'Peringkat', icon: Award, section: 'account' },
  { path: '/shop', label: 'Toko', icon: Store, section: 'account' },
  { path: '/profile', label: 'Profil', icon: User, section: 'account' },
];

export interface DesktopSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = React.memo(({
  collapsed = false,
  onToggleCollapse,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useGameContext();

  const renderGroup = (section: NavItem['section']) => {
    const items = NAV_ITEMS.filter((i) => i.section === section);
    return (
      <div className="space-y-0.5">
        {items.map((item) => {
          const isActive =
            location.pathname === item.path ||
            (item.path === '/games' && location.pathname.startsWith('/game/'));
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-0' : 'gap-3 px-3'
              } py-2.5 rounded-xl text-[13px] transition-colors duration-150 cursor-pointer group relative ${
                isActive
                  ? 'bg-surface-elevated text-text-primary font-semibold'
                  : 'text-text-secondary hover:text-text-primary hover:bg-surface-elevated/60 font-medium'
              }`}
            >
              <Icon
                className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                  isActive ? 'text-text-primary' : 'text-text-muted group-hover:text-text-primary'
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}

              {collapsed && (
                <div className="absolute left-full ml-3 px-2.5 py-1.5 bg-[#181d29] text-white text-xs font-medium rounded-lg shadow-xl border border-white/10 opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 whitespace-nowrap">
                  {item.label}
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const xpPercent = Math.min(100, (((profile.xp || 0) % 100) / 100) * 100);

  return (
    <aside
      className={`hidden md:flex flex-col h-screen fixed left-0 top-0 bg-surface-base border-r border-border-subtle z-50 transition-all duration-200 ease-in-out ${
        collapsed ? 'w-[72px]' : 'w-[216px]'
      }`}
      aria-label="Sidebar Navigasi"
    >
      <div className="px-3.5 py-5 flex flex-col h-full">
        {/* Clean Brand Header */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} mb-7 px-1.5`}>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 cursor-pointer select-none group text-left"
            title="ZiGame Beranda"
          >
            <div className="w-8 h-8 rounded-xl bg-text-primary text-bg-base flex items-center justify-center shrink-0 transition-transform group-hover:scale-[1.03]">
              <Gamepad2 className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="font-semibold tracking-[0.14em] text-[15px] text-text-primary leading-none">
                ZIGAME
              </span>
            )}
          </button>

          {onToggleCollapse && !collapsed && (
            <button
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-elevated/60 transition cursor-pointer"
              title="Kecilkan Sidebar ([)"
              aria-label="Kecilkan Sidebar ([)"
              aria-expanded={!collapsed}
            >
              <ChevronLeft size={15} />
            </button>
          )}
        </div>

        {/* Grouped Navigation with Generous Breathing Room */}
        <div className="flex-1 space-y-6 overflow-y-auto no-scrollbar">
          {renderGroup('main')}
          <div className="h-px bg-border-subtle mx-2" />
          {renderGroup('create')}
          <div className="h-px bg-border-subtle mx-2" />
          {renderGroup('account')}
        </div>

        {/* Expand Trigger in Collapsed Mode */}
        {onToggleCollapse && collapsed && (
          <div className="my-2 flex justify-center">
            <button
              onClick={onToggleCollapse}
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-elevated/60 transition cursor-pointer"
              title="Perluas Sidebar ([)"
              aria-label="Perluas Sidebar ([)"
              aria-expanded={!collapsed}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        )}

        {/* Quiet Player Level Footer */}
        <div className="mt-auto pt-4 border-t border-border-subtle">
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className={`w-full text-left rounded-xl hover:bg-surface-elevated/60 transition-colors cursor-pointer ${
              collapsed ? 'p-2 flex flex-col items-center' : 'px-2.5 py-2'
            }`}
            title={`Level ${profile.level || 1} · ${profile.xp || 0} XP`}
          >
            {collapsed ? (
              <span className="text-[11px] font-medium text-text-secondary tabular-nums">
                L{profile.level || 1}
              </span>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-text-primary">Level {profile.level || 1}</span>
                  <span className="text-text-muted tabular-nums">{profile.xp || 0} XP</span>
                </div>
                <div className="w-full h-1 bg-surface-elevated rounded-full overflow-hidden">
                  <div
                    className="h-full bg-text-primary/80 rounded-full transition-all duration-300"
                    style={{ width: `${xpPercent}%` }}
                  />
                </div>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
});
