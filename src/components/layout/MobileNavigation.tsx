import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Gamepad2, Compass, Swords, Wrench, User } from 'lucide-react';

export interface MobileNavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const MOBILE_NAV_ITEMS: MobileNavItem[] = [
  { path: '/', label: 'Beranda', icon: Gamepad2 },
  { path: '/arena', label: 'Arena', icon: Swords },
  { path: '/games', label: 'Game', icon: Compass },
  { path: '/hangar', label: 'Hangar', icon: Wrench },
  { path: '/profile', label: 'Profil', icon: User },
];

export const MobileNavigation: React.FC = React.memo(() => {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <nav
      aria-label="Navigasi Bawah Mobile"
      className="md:hidden fixed bottom-0 left-0 right-0 h-[calc(3.6rem+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[max(0.5rem,env(safe-area-inset-left,0px))] pr-[max(0.5rem,env(safe-area-inset-right,0px))] bg-bg-base/95 backdrop-blur-xl border-t border-border-subtle z-50 flex items-center justify-around"
    >
      {MOBILE_NAV_ITEMS.map((item) => {
        const isActive =
          location.pathname === item.path ||
          (item.path !== '/' && location.pathname.startsWith(item.path)) ||
          (item.path === '/games' && location.pathname.startsWith('/game/'));
        const Icon = item.icon;
        return (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className="flex flex-col items-center justify-center flex-1 min-h-[44px] h-full py-1 cursor-pointer min-w-0 select-none active:scale-95 transition-colors"
            aria-label={item.label}
          >
            <Icon
              className={`w-[18px] h-[18px] transition-colors shrink-0 ${
                isActive ? 'text-white' : 'text-text-muted'
              }`}
            />
            <span
              className={`text-[10px] mt-1 tracking-tight truncate max-w-full leading-none ${
                isActive ? 'text-white font-semibold' : 'text-text-muted font-medium'
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
});
