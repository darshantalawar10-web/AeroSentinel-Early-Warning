import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudLightning,
  GitBranch,
  LayoutDashboard,
  Menu,
  Moon,
  PlaneTakeoff,
  Radar,
  Settings,
  ShieldAlert,
  SquareKanban,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { AirportCode, DateRangeWindow } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { OperatorLoginModal } from '@/src/components/domain/OperatorLoginModal';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

const NAV_ITEMS = [
  { to: '/', label: 'Overview Dashboard', icon: LayoutDashboard, end: true },
  { to: '/risks', label: 'Risk Intelligence', icon: ShieldAlert },
  { to: '/flights', label: 'Flight Network', icon: PlaneTakeoff },
  { to: '/gates', label: 'Gate Management', icon: SquareKanban },
  { to: '/weather', label: 'Weather Monitoring', icon: CloudLightning },
  { to: '/correlation', label: 'Event Correlation', icon: GitBranch },
  { to: '/impact', label: 'Impact Analysis', icon: Activity },
  { to: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    apiMode,
    dataMode,
    setDataMode,
    airports,
    airportsLoading,
    airportsError,
    selectedAirport,
    setSelectedAirport,
    selectedDate,
    setSelectedDate,
    dateRangeWindow,
    setDateRangeWindow,
    theme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    operator,
    authRequired,
    logout,
    notifications,
    unreadNotificationsCount,
    acknowledgeAlert,
  } = useAeroStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const airportListStatus =
    airports.length > 0
      ? null
      : airportsLoading
        ? 'Loading airports...'
        : airportsError
          ? airportsError.startsWith('Sign in')
            ? 'Sign in to load airports'
            : 'Airport list unavailable'
          : 'No airports returned';

  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentTitle =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === '/' : location.pathname.startsWith(item.to)
    )?.label || 'Operations Control';

  return (
    <div className="control-room-shell min-h-screen flex bg-slate-50 dark:bg-[#071028] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="menu-backdrop-enter fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col bg-white dark:bg-[#091432] border-r border-slate-200 dark:border-slate-800/90 transition-[width,transform,background-color] duration-300 ease-out shrink-0 ${
          sidebarCollapsed ? 'lg:w-[74px]' : 'lg:w-[252px]'
        } ${mobileMenuOpen ? 'translate-x-0 w-[260px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-500 shrink-0">
              <Radar className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            {!sidebarCollapsed && (
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                AeroSentinel
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={sidebarCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px hover:border-sky-500/25 hover:shadow-[0_0_16px_rgba(56,189,248,0.10)] whitespace-nowrap ${
                    isActive
                      ? 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border border-sky-500/25 shadow-[0_0_18px_rgba(56,189,248,0.12)]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80">
          {!sidebarCollapsed ? (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
              {dataMode === 'demo'
                ? 'DEMO SCENARIO · SIMULATED DATA'
                : 'LIVE DATA · PROVIDER RESPONSES ONLY'}
            </div>
          ) : (
            <div
              title={dataMode === 'demo' ? 'DEMO SCENARIO · SIMULATED DATA' : 'LIVE DATA · PROVIDER RESPONSES ONLY'}
              className={`text-center text-[10px] font-semibold py-1 ${
                dataMode === 'demo'
                  ? 'text-amber-600 dark:text-amber-300'
                  : 'text-emerald-600 dark:text-emerald-300'
              }`}
            >
              {dataMode === 'demo' ? 'DEMO' : 'LIVE'}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Control Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#091432]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800/90 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-3">
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {currentTitle}
              </h1>
              <span className="hidden xl:inline-flex">
                <SimulatedBadge />
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div
              role="group"
              aria-label="Data mode"
              className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-[#112046] p-0.5"
            >
              <button
                type="button"
                aria-pressed={dataMode === 'live'}
                onClick={() => setDataMode('live')}
                className={`h-8 px-2 sm:px-2.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  dataMode === 'live'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Live Data
              </button>
              <button
                type="button"
                aria-pressed={dataMode === 'demo'}
                onClick={() => setDataMode('demo')}
                className={`h-8 px-2 sm:px-2.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  dataMode === 'demo'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Demo Scenario
              </button>
            </div>

            {/* Airport Selector */}
            <label htmlFor="global-airport-select" className="sr-only">
              Filter by Airport Hub
            </label>
            <select
              id="global-airport-select"
              value={selectedAirport}
              onChange={(e) => setSelectedAirport(e.target.value as AirportCode)}
              disabled={airports.length === 0}
              aria-busy={airportsLoading}
              title={airportsError || undefined}
              className="h-9 px-2.5 text-xs font-mono-tabular font-medium rounded-lg bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-500 cursor-pointer"
            >
              {airportListStatus ? (
                <option value="ALL" disabled>
                  {airportListStatus}
                </option>
              ) : (
                <>
                  <option value="ALL">ALL HUBS ({airports.length})</option>
                  {airports.map((airport) => (
                    <option key={airport.code} value={airport.code}>
                      {airport.code} · {airport.city}
                    </option>
                  ))}
                </>
              )}
            </select>

            {/* Date & Window Picker */}
            <div
              className="hidden md:flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700/80"
              title="Dashboard windows use UTC and begin at 00:00 on the selected date."
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <label htmlFor="global-date-input" className="sr-only">
                Reference Operations Date (UTC)
              </label>
              <input
                id="global-date-input"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
              />
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <label htmlFor="global-window-select" className="sr-only">
                Time Window
              </label>
              <select
                id="global-window-select"
                value={dateRangeWindow}
                onChange={(e) => setDateRangeWindow(e.target.value as DateRangeWindow)}
                className="bg-transparent text-xs font-medium text-sky-600 dark:text-sky-400 focus:outline-none cursor-pointer"
              >
                <option value="6h">Next 6h</option>
                <option value="24h">24h Window</option>
                <option value="7d">7 Days</option>
              </select>
            </div>

            {/* Data Mode Indicator */}
            <div
              className="hidden xl:flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"
              title="Connection configured via VITE_API_MODE; this is separate from the selected data mode."
            >
              <span>Connection:</span>
              <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
                {apiMode === 'api' ? 'REST API' : 'Mock JSON'}
              </span>
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label={`Notifications (${unreadNotificationsCount} unacknowledged)`}
                aria-expanded={notifOpen}
                className="relative h-9 w-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EB5757] text-white text-[10px] font-mono-tabular font-semibold flex items-center justify-center">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="popover-enter absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Operational Alerts ({unreadNotificationsCount} unacknowledged)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/risks');
                      }}
                      className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      View All Risks
                    </button>
                  </div>
                  <div className="notification-list max-h-96 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                        No alerts for this hub selection.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white">
                              {n.title}
                            </p>
                            <RiskChip severity={n.severity} />
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {n.message}
                          </p>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                            <span className="font-mono-tabular">
                              {formatIstDateTime(n.createdAt)}
                            </span>
                            {n.acknowledgedAt ? (
                              <span className="inline-flex items-center gap-1 text-[#27AE60] font-medium">
                                <Check className="w-3 h-3" /> Ack by {n.acknowledgedBy?.split(' ')[0]}
                              </span>
                            ) : (
                              <div className="flex items-center gap-2">
                                {n.linkedRiskId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNotifOpen(false);
                                      navigate(`/risks/${n.linkedRiskId}`);
                                    }}
                                    className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                                  >
                                    Inspect
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => acknowledgeAlert(n.id)}
                                  className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 font-medium cursor-pointer"
                                >
                                  Acknowledge
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-label="Operator profile menu"
                aria-expanded={profileOpen}
                className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700/80 hover:border-sky-500/40 transition-colors cursor-pointer"
              >
                {!avatarError ? (
                  <img
                    src={operator.avatarUrl}
                    alt={operator.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-6 h-6 rounded-md object-cover"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-md bg-sky-500/20 text-sky-500 flex items-center justify-center">
                    <User className="w-3.5 h-3.5" />
                  </div>
                )}
                <span className="hidden sm:inline text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {operator.name.split(' ')[0]}
                </span>
              </button>

              {profileOpen && (
                <div className="popover-enter absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-700 shadow-2xl p-4 space-y-3 z-50">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {operator.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{operator.role}</p>
                    <p className="text-[11px] font-mono-tabular text-sky-600 dark:text-sky-400 mt-1">
                      {operator.desk}
                    </p>
                  </div>
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Control Center Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        toggleTheme();
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Switch to {theme === 'dark' ? 'Light' : 'Dark'} Theme
                    </button>
                    {apiMode === 'api' && !authRequired && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void logout();
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[#EB5757] hover:bg-[#EB5757]/10 cursor-pointer"
                      >
                        Sign Out Session
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <div key={location.pathname} className="page-enter">
            {children}
          </div>
        </main>
      </div>

      <OperatorLoginModal />
    </div>
  );
};
