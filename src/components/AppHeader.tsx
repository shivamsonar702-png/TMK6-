import {
  BarChart3,
  CheckSquare,
  Cloud,
  LayoutDashboard,
  UserCircle2,
  Users,
} from 'lucide-react';
import { getFirstName } from '../lib/staffAuth';
import { NavTab } from '../types/attendance';

interface AppHeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isLoggedIn: boolean;
  isCloudAdmin: boolean;
  userDisplayName: string | null;
  onAccountClick: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: CheckSquare },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export function AppHeader({
  activeTab,
  onSelectTab,
  isLoggedIn,
  isCloudAdmin,
  userDisplayName,
  onAccountClick,
}: AppHeaderProps) {
  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-element bold wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="font-display text-[26px] sm:text-[32px] font-extrabold tracking-tight leading-none text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
          >
            AMAZON TMK6
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          {isLoggedIn && (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 lg:gap-8"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative h-16 px-1 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isActive
                        ? 'text-slate-900'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-0 right-0 h-[3px] bg-amber-500 rounded-t-full"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Single profile action */}
          <div className="flex items-center shrink-0">
            {isLoggedIn && (
              <button
                type="button"
                onClick={onAccountClick}
                aria-label="Open account and role settings"
                className="min-h-[40px] sm:min-h-[42px] inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                {isCloudAdmin ? (
                  <Cloud className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <UserCircle2 className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
                )}
                <span className="max-w-[110px] sm:max-w-[140px] truncate">
                  {getFirstName(userDisplayName)}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile fixed bottom navigation bar */}
      {isLoggedIn && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        >
          <div className="grid grid-cols-4 h-15">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 ${
                    isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${isActive ? 'text-amber-600' : 'text-slate-400'}`}
                    strokeWidth={isActive ? 2.4 : 2}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}
