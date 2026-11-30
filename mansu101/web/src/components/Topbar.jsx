import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store.jsx';
import { Refresh, ChevronDown, LogOut, Settings, Sun, Moon } from './Icons.jsx';

const PAGE_TITLES = {
  dashboard: { title: 'Dashboard', subtitle: 'Multi-account Rumble playback overview' },
  accounts: { title: 'Account Manager', subtitle: 'Configure isolated Rumble accounts' },
  proxies: { title: 'Proxy Manager', subtitle: 'Validate and assign proxies' },
  live: { title: 'Live Screens', subtitle: 'Monitor browser sessions' },
  videos: { title: 'Video Library', subtitle: 'Manage Rumble video targets' },
  analytics: { title: 'Playback Analytics', subtitle: 'Local playback test measurements' },
  ai: { title: 'Gemini AI', subtitle: 'Draft and review comments' },
  logs: { title: 'Session Logs', subtitle: 'Activity and errors' },
  settings: { title: 'Settings', subtitle: 'Application configuration' },
  diagnostics: { title: 'System Diagnostics', subtitle: 'Health and compatibility' },
  network: { title: 'Network Diagnostics', subtitle: 'Connectivity and service status' },
};

export default function Topbar({ page, onNavigate, onOpenMobileNav }) {
  const { boot, theme, toggleTheme, logout, refreshBoot, toast } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [menuOpen]);

  const meta = PAGE_TITLES[page] ?? { title: 'Mansuh101V2', subtitle: '' };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshBoot();
      window.dispatchEvent(new CustomEvent('visitor:data-changed'));
      toast('Dashboard refreshed', 'success');
    } catch (error) {
      toast(error.message, 'error', 6000);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-md">
      <div className="flex h-14 items-center gap-3 px-3 sm:px-4 lg:px-6">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="btn-icon lg:hidden"
          aria-label="Open navigation"
        >
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[14.5px] font-semibold tracking-tight text-ink">{meta.title}</h1>
          <p className="hidden truncate text-[11px] text-muted sm:block">{meta.subtitle}</p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="btn-secondary btn-sm"
            title="Refresh dashboard data"
          >
            <Refresh size={13} className={refreshing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="btn-icon"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="btn-icon gap-1"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-500/12 text-[10px] font-semibold text-brand-600 dark:text-brand-400">
                {(boot?.app?.name ?? 'M').slice(0, 1)}
              </span>
              <ChevronDown size={11} className="hidden text-faint sm:block" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-40 w-64 animate-rise overflow-hidden rounded-xl border border-line bg-elevated shadow-pop"
              >
                <div className="border-b border-line px-3.5 py-2.5">
                  <p className="text-[12px] font-semibold text-ink">{boot?.app?.name ?? 'Mansuh101V2'} {boot?.app?.version}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    {boot?.app?.authDisabled ? 'Authentication disabled' : 'Signed in as administrator'}
                  </p>
                </div>
                <div className="space-y-2 px-3.5 py-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">Environment</span>
                    <span className="text-ink">{boot?.app?.env ?? '—'}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">Session limit</span>
                    <span className="text-ink">{boot?.limits?.maxSessions ?? '—'}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">Retention</span>
                    <span className="text-ink">{boot?.app?.retentionDays ?? '—'} days</span>
                  </div>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); onNavigate('settings'); }}
                  className="flex w-full items-center gap-2 border-t border-line px-3.5 py-2.5 text-[12px] text-muted transition hover:bg-sunken hover:text-ink"
                >
                  <Settings size={13} /> Settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={logout}
                  className="flex w-full items-center gap-2 border-t border-line px-3.5 py-2.5 text-[12px] text-muted transition hover:bg-sunken hover:text-ink"
                >
                  <LogOut size={13} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
