import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Bookmark,
  Compass,
  Film,
  Home,
  Search,
  Settings,
  Shuffle,
  X,
} from 'lucide-react';
import { REGIONS, type ActiveView, type UserRecord } from '../types';

interface NavbarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onSearchSubmit: (val: string) => void;
  onSurpriseMe: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  user: UserRecord | null;
  watchlistCount: number;
  region: string;
  onRegionChange: (region: string) => void;
}

export function Navbar({
  activeView,
  onNavigate,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onSurpriseMe,
  onOpenSettings,
  onOpenAuth,
  user,
  watchlistCount,
  region,
  onRegionChange,
}: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearchSubmit(searchQuery);
  };

  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'WQ';

  return (
    <>
      <header className={`navbar${scrolled ? ' scrolled' : ''}`}>
        <button
          type="button"
          className="brand"
          onClick={() => onNavigate('home')}
          aria-label="WatchIQ Home"
        >
          <span className="brand-mark" aria-hidden="true">
            <Film size={18} strokeWidth={2.4} />
          </span>
          <span className="brand-text">
            Watch<span className="iq">IQ</span>
          </span>
        </button>

        <nav className="nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-link${activeView === 'home' ? ' active' : ''}`}
            onClick={() => onNavigate('home')}
          >
            Home
          </button>
          <button
            type="button"
            className={`nav-link${activeView === 'discover' ? ' active' : ''}`}
            onClick={() => onNavigate('discover')}
          >
            Discover
          </button>
          <button
            type="button"
            className={`nav-link${activeView === 'watchlist' ? ' active' : ''}`}
            onClick={() => onNavigate('watchlist')}
          >
            Watchlist{watchlistCount > 0 ? ` (${watchlistCount})` : ''}
          </button>
          <button
            type="button"
            className={`nav-link${activeView === 'stats' ? ' active' : ''}`}
            onClick={() => onNavigate('stats')}
          >
            Stats
          </button>
        </nav>

        <form className="nav-search" onSubmit={handleSubmit} role="search">
          <Search size={16} className="nav-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="nav-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder='Try "dark Korean thriller after 2018" or actor…'
            aria-label="Search movies by title, actor, director, mood, or natural language"
          />
          {searchQuery && (
            <button
              type="button"
              className="nav-search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </form>

        <div className="nav-actions">
          <select
            className="nav-region-select"
            value={region}
            onChange={(e) => onRegionChange(e.target.value)}
            aria-label="Select content region"
            title="Prioritize movies from selected region"
          >
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.short || r.code}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-icon"
            onClick={onSurpriseMe}
            title="Surprise Me — Smart Movie Pick"
            aria-label="Surprise Me movie recommendation"
          >
            <Shuffle size={17} />
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={onOpenSettings}
            title="API Keys, Region & Taste Settings"
            aria-label="Open settings"
          >
            <Settings size={17} />
          </button>
          <button
            type="button"
            className="avatar-btn"
            onClick={onOpenAuth}
            aria-label={user?.isGuest ? 'Sign in or create account' : `Account: ${user?.displayName}`}
          >
            <span className="avatar-circle" aria-hidden="true">
              {initials}
            </span>
            <span className="avatar-name">
              {user?.isGuest ? 'Sign In' : user?.displayName?.split(' ')[0] || 'Account'}
            </span>
          </button>
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-item${activeView === 'home' ? ' active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <Home size={20} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item${activeView === 'discover' ? ' active' : ''}`}
          onClick={() => onNavigate('discover')}
        >
          <Compass size={20} />
          <span>Discover</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item${activeView === 'watchlist' ? ' active' : ''}`}
          onClick={() => onNavigate('watchlist')}
        >
          <Bookmark size={20} />
          <span>List</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item${activeView === 'stats' ? ' active' : ''}`}
          onClick={() => onNavigate('stats')}
        >
          <BarChart3 size={20} />
          <span>Stats</span>
        </button>
      </nav>
    </>
  );
}
