import { Gamepad2, LogIn, LogOut, Menu, Pencil, Search, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/authContext';
import type { AppRoute } from '../lib/appRouting';
import { PlayerProfileModal } from './PlayerProfileModal';

export type { AppRoute };

interface NavbarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute, searchQuery?: string) => void;
}

export function Navbar({ route, onNavigate }: NavbarProps) {
  const { user, profile, signInWithGoogle, updateProfile, logout } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    onNavigate('library', searchValue.trim());
    setMenuOpen(false);
  };

  const handleLink = (target: AppRoute) => {
    onNavigate(target);
    setMenuOpen(false);
  };

  const displayName = profile.configured
    ? profile.displayName
    : user?.displayName || 'Ad & Avatar Seç';
  const canEditInNavbar = route !== 'word-game';

  const handleSaveProfile = async (input: {
    displayName: string;
    avatar: string;
    color: string;
  }) => {
    setProfileBusy(true);
    try {
      await updateProfile(input);
      setProfileModalOpen(false);
    } finally {
      setProfileBusy(false);
    }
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
            <Gamepad2 size={22} strokeWidth={2.4} />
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
            className={`nav-link ${route === 'library' || route === 'sudoku' || route === 'connect4' || route === 'chess' || route === 'draw' ? 'active' : ''}`}
            onClick={() => handleLink('library')}
          >
            Oyun Kütüphanesi
          </button>
          <button
            id="nav-rooms-btn"
            type="button"
            className={`nav-link ${route === 'rooms' || route === 'word-game' ? 'active' : ''}`}
            onClick={() => handleLink('rooms')}
          >
            Odalar
          </button>
        </nav>

        <div className="nav-actions">
          <form className="nav-search" onSubmit={handleSearch} role="search">
            <Search size={16} color="var(--ink-400)" />
            <input
              id="nav-search-input"
              type="search"
              placeholder="Oyun ara..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              aria-label="Oyun kütüphanesinde ara"
            />
          </form>

          <div className="nav-auth-chip">
            {canEditInNavbar ? (
              <button
                id="nav-profile-btn"
                type="button"
                className="nav-profile-trigger"
                onClick={() => setProfileModalOpen(true)}
                aria-label="Oyuncu adını ve avatarını düzenle"
              >
                {user?.photoURL && !profile.configured ? (
                  <img src={user.photoURL} alt="" className="nav-user-avatar" />
                ) : (
                  <span
                    className="nav-user-avatar"
                    style={{ backgroundColor: profile.color }}
                    aria-hidden="true"
                  >
                    {profile.avatar}
                  </span>
                )}
                <span className="nav-user-name">
                  {displayName}
                  {user?.isGuest && profile.configured && (
                    <small style={{ marginLeft: 5, opacity: 0.7, fontWeight: 600 }}>(Misafir)</small>
                  )}
                </span>
                <Pencil size={13} className="nav-profile-edit-icon" aria-hidden="true" />
              </button>
            ) : (
              <>
                {user?.photoURL && !profile.configured ? (
                  <img src={user.photoURL} alt="" className="nav-user-avatar" />
                ) : (
                  <span
                    className="nav-user-avatar"
                    style={{ backgroundColor: profile.color }}
                    aria-hidden="true"
                  >
                    {profile.avatar}
                  </span>
                )}
                <span className="nav-user-name">{displayName}</span>
              </>
            )}

            {user && !(user.isGuest && route === 'word-game') && (
              <button
                id="nav-logout-btn"
                type="button"
                aria-label={user.isGuest ? 'Misafir oturumunu sıfırla' : 'Çıkış yap'}
                onClick={logout}
                style={{ display: 'grid', placeItems: 'center', padding: 4, color: 'var(--ink-500)' }}
              >
                <LogOut size={16} />
              </button>
            )}
          </div>

          {!user && (
            <button
              id="nav-signin-btn"
              type="button"
              className="btn btn-soft btn-sm desktop-only-btn"
              onClick={signInWithGoogle}
            >
              <LogIn size={16} />
              Google
            </button>
          )}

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
            className={`nav-link ${route === 'library' || route === 'sudoku' || route === 'connect4' || route === 'chess' || route === 'draw' ? 'active' : ''}`}
            onClick={() => handleLink('library')}
          >
            Oyun Kütüphanesi
          </button>
          <button
            type="button"
            className={`nav-link ${route === 'rooms' || route === 'word-game' ? 'active' : ''}`}
            onClick={() => handleLink('rooms')}
          >
            Odalar
          </button>
          <form className="nav-search" onSubmit={handleSearch} role="search">
            <Search size={16} color="var(--ink-400)" />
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

      <PlayerProfileModal
        open={profileModalOpen}
        title="Oyuncu Profilin"
        subtitle="Odada ve skor tablosunda görünecek oyuncu adını ve avatarını seç."
        submitLabel="Profili Kaydet"
        initialProfile={profile}
        busy={profileBusy}
        onSave={handleSaveProfile}
        onClose={() => setProfileModalOpen(false)}
      />
    </header>
  );
}
