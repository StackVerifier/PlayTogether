import { Gamepad2, Menu, Search, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

export type AppRoute = 'home' | 'library' | 'word-game';

interface NavbarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute, searchQuery?: string) => void;
}

export function Navbar({ route, onNavigate }: NavbarProps) {
  const [searchValue, setSearchValue] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    onNavigate('library', searchValue.trim());
    setMenuOpen(false);
  };

  const handleLink = (target: AppRoute) => {
    onNavigate(target);
    setMenuOpen(false);
  };

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button
          id="nav-brand-btn"
          type="button"
          className="brand-link"
          onClick={() => handleLink('home')}
          aria-label="PlayTogether Ana Sayfa"
        >
          <span className="brand-badge">
            <Gamepad2 size={24} strokeWidth={2.4} />
          </span>
          <span>PlayTogether</span>
        </button>

        <nav className="nav-links" aria-label="Ana menü">
          <button
            id="nav-home-btn"
            type="button"
            className={`nav-link ${route === 'home' ? 'active' : ''}`}
            onClick={() => handleLink('home')}
          >
            Ana Sayfa
          </button>
          <button
            id="nav-library-btn"
            type="button"
            className={`nav-link ${route === 'library' ? 'active' : ''}`}
            onClick={() => handleLink('library')}
          >
            Oyun Kütüphanesi
          </button>
          <button
            id="nav-word-game-btn"
            type="button"
            className={`nav-link ${route === 'word-game' ? 'active' : ''}`}
            onClick={() => handleLink('word-game')}
          >
            Kelime Oyunu
          </button>
        </nav>

        <div className="nav-actions">
          <form className="nav-search" onSubmit={handleSearch} role="search">
            <Search size={16} color="#8580a6" />
            <input
              id="nav-search-input"
              type="search"
              placeholder="Oyun ara..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              aria-label="Oyun kütüphanesinde ara"
            />
          </form>

          <button
            id="nav-play-cta"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => handleLink('word-game')}
          >
            Oyna
          </button>

          <button
            id="nav-mobile-toggle"
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="mobile-drawer" role="menu">
          <button
            type="button"
            className={`nav-link ${route === 'home' ? 'active' : ''}`}
            onClick={() => handleLink('home')}
          >
            Ana Sayfa
          </button>
          <button
            type="button"
            className={`nav-link ${route === 'library' ? 'active' : ''}`}
            onClick={() => handleLink('library')}
          >
            Oyun Kütüphanesi
          </button>
          <button
            type="button"
            className={`nav-link ${route === 'word-game' ? 'active' : ''}`}
            onClick={() => handleLink('word-game')}
          >
            Kelime Oyunu
          </button>
          <form className="nav-search" onSubmit={handleSearch} role="search">
            <Search size={16} color="#8580a6" />
            <input
              type="search"
              placeholder="Oyun ara..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              aria-label="Mobilde oyun ara"
            />
          </form>
        </div>
      )}
    </header>
  );
}
