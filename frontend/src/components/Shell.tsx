import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';

const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  leaders: 'M3 20V10h6v10M9 20V4h6v16M15 20v-7h6v7M2 20h20',
  compare: 'M4 7h16l-4-4M20 17H4l4 4M4 7l4 4m12 6-4-4',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  next: 'M9 5l7 7-7 7',
  teams: 'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z',
  players: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 3a4 4 0 0 1 0 8m2 3q4 1 4 7',
  pairs: 'M9 9l6 6M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M4 15v5h5M20 9V4h-5',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    const title = pathname === '/' ? 'Overview' : pathname.startsWith('/teams/') ? 'Team network'
      : pathname === '/leaderboard' ? 'Leaderboard' : 'Compare duos';
    document.title = title + ' · NBA Synergy Stats';
  }, [pathname]);
  return (
    <header className="site-header">
      <div className="wrap masthead">
        <Link className="brand" to="/"><img src="/favicon.svg" alt="" width="34" height="34" />
          <span>NBA Synergy <em>Stats</em></span>
        </Link>
        <nav aria-label="Main">
          <NavLink to="/" className={pathname.startsWith('/teams/') ? 'active' : undefined}>
            <Icon name="overview" />Overview
          </NavLink>
          <NavLink to="/leaderboard"><Icon name="leaders" />Leaderboard</NavLink>
          <NavLink to="/compare"><Icon name="compare" />Compare</NavLink>
        </nav>
        <div className="season"><Icon name="calendar" size={16} />2025–26 <span>Regular season</span></div>
      </div>
    </header>
  );
}
