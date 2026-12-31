import {
  BarChart3,
  CalendarCheck2,
  CalendarRange,
  ClipboardList,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  QrCode,
  Settings,
  Shield,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { AdminNavTab } from '../../types/workforce';

interface AdminShellProps {
  activeTab: AdminNavTab;
  onSelectTab: (tab: AdminNavTab) => void;
  userEmail: string;
  pendingLeavesCount: number;
  openQueriesCount: number;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AdminNavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'employees', label: 'Employee Management', shortLabel: 'Staff', icon: Users },
  { id: 'attendance', label: 'Attendance Management', shortLabel: 'Mark', icon: CalendarCheck2 },
  { id: 'qr-desk', label: 'QR Punch Desk', shortLabel: 'QR Desk', icon: QrCode },
  { id: 'shifts', label: 'Weekly Shift Roster', shortLabel: 'Shifts', icon: Clock },
  { id: 'leaves', label: 'Leave Requests', shortLabel: 'Leaves', icon: ClipboardList },
  { id: 'queries', label: 'Employee Queries', shortLabel: 'Queries', icon: MessageSquare },
  { id: 'daily-reports', label: 'Attendance Reports', shortLabel: 'Reports', icon: CalendarRange },
  { id: 'monthly-reports', label: 'Monthly Reports', shortLabel: 'Monthly', icon: BarChart3 },
  { id: 'users', label: 'User / Password', shortLabel: 'Users', icon: UserCog },
  { id: 'audit-logs', label: 'Activity Logs', shortLabel: 'Logs', icon: Shield },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_TABS: AdminNavTab[] = ['dashboard', 'attendance', 'qr-desk', 'queries'];

export function AdminShell({
  activeTab,
  onSelectTab,
  userEmail,
  pendingLeavesCount,
  openQueriesCount,
  onLogout,
  children,
}: AdminShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const handleSelect = (tab: AdminNavTab) => {
    onSelectTab(tab);
    setDrawerOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#131921] text-white">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#FF9900] text-[#131921] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
            A
          </div>
          <div className="min-w-0">
            <p className="font-display text-xl font-extrabold tracking-tight leading-none truncate">
              AMAZON <span className="text-[#FF9900]">NOW</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-1 truncate">TMK6 Admin Portal</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Admin sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#FF9900] text-[#131921]'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'leaves' && pendingLeavesCount > 0 && (
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                    isActive ? 'bg-[#131921] text-[#FF9900]' : 'bg-[#FF9900] text-[#131921]'
                  }`}
                >
                  {pendingLeavesCount}
                </span>
              )}
              {item.id === 'queries' && openQueriesCount > 0 && (
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                    isActive ? 'bg-[#131921] text-[#FF9900]' : 'bg-[#FF9900] text-[#131921]'
                  }`}
                >
                  {openQueriesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-white/10 space-y-3">
        <div className="px-3 py-2 rounded-xl bg-[#232F3E]">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Signed in Admin
          </p>
          <p className="text-xs text-white font-medium truncate mt-0.5">{userEmail || 'Administrator'}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-200 bg-red-500/15 hover:bg-red-500/25 border border-red-400/20 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 lg:fixed lg:inset-y-0 lg:left-0 z-30 print:hidden">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64 xl:pl-72">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 print:hidden">
          <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open admin menu"
                className="lg:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#131921] tracking-tight leading-none truncate">
                  {activeMeta.label}
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                  Amazon Now – TMK6 Employee Management Portal
                </p>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="text-xs font-semibold text-[#232F3E] bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg">
                Admin Access
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-24 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-2 pt-1.5 pb-safe print:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {MOBILE_BOTTOM_TABS.map((tabId) => {
            const meta = NAV_ITEMS.find((n) => n.id === tabId)!;
            const Icon = meta.icon;
            const isActive = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => handleSelect(tabId)}
                className={`min-h-[50px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer relative ${
                  isActive ? 'text-[#c26d00] bg-amber-50' : 'text-slate-600'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="leading-none">{meta.shortLabel}</span>
                {(tabId === 'leaves' && pendingLeavesCount > 0) ||
                (tabId === 'queries' && openQueriesCount > 0) ? (
                  <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-[#FF9900]" />
                ) : null}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="min-h-[50px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-slate-600 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
