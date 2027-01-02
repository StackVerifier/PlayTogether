import { ArrowRight, Clock, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GAME_CATALOG, GAME_CATEGORIES, type GameCategory } from '../data/games';
import { GameIcon } from './GameIcon';
import type { AppRoute } from './Navbar';

interface LibraryPageProps {
  initialQuery?: string;
  onNavigate: (route: AppRoute) => void;
}

export function LibraryPage({ initialQuery = '', onNavigate }: LibraryPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<GameCategory>('Tümü');
  const [query, setQuery] = useState(initialQuery);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const filteredGames = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('tr-TR');
    return GAME_CATALOG.filter((game) => {
      const categoryMatch = selectedCategory === 'Tümü' || game.category === selectedCategory;
      if (!categoryMatch) return false;
      if (!normalized) return true;
      return (
        game.title.toLocaleLowerCase('tr-TR').includes(normalized) ||
        game.description.toLocaleLowerCase('tr-TR').includes(normalized) ||
        game.category.toLocaleLowerCase('tr-TR').includes(normalized)
      );
    });
  }, [selectedCategory, query]);

  return (
    <main className="main-content library-page">
      <div className="container">
        <section className="library-header-card">
          <div className="library-top-row">
            <div>
              <h1 className="library-title">Oyun Kütüphanesi</h1>
              <p className="library-subtitle">
                Aktif oyunları hemen başlatabilir, yaklaşan oyunları takip edebilirsin.
              </p>
            </div>

            <div className="library-search-box" role="search">
              <Search size={18} color="#667080" />
              <input
                id="library-search-input"
                type="search"
                placeholder="Oyun veya kategori ara..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Oyun kütüphanesinde ara"
              />
            </div>
          </div>

          <div className="category-pills" role="tablist" aria-label="Oyun kategorileri">
            {GAME_CATEGORIES.map((category) => (
              <button
                key={category}
                id={`category-pill-${category.toLocaleLowerCase('tr-TR')}`}
                type="button"
                role="tab"
                aria-selected={selectedCategory === category}
                className={`category-pill ${selectedCategory === category ? 'active' : ''}`}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </section>

        {filteredGames.length === 0 ? (
          <div className="empty-state">
            <h2>Aradığın oyun bulunamadı</h2>
            <p className="section-subtitle">
              Farklı bir anahtar kelime deneyebilir veya filtreleri sıfırlayabilirsin.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setSelectedCategory('Tümü');
                setQuery('');
              }}
            >
              Filtreleri Temizle
            </button>
          </div>
        ) : (
          <section className="games-grid" aria-label="Oyun kartları">
            {filteredGames.map((game) => (
              <article
                key={game.id}
                id={`game-card-${game.id}`}
                className={`game-card ${game.playable ? 'featured-playable' : 'is-upcoming'}`}
              >
                <div className="game-card-media">
                  <img src={game.image} alt={`${game.title} illüstrasyonu`} />
                  <span
                    className={`badge game-card-badge ${game.playable ? 'badge-live' : 'badge-soon'}`}
                  >
                    {game.playable ? 'Aktif' : 'Yakında'}
                  </span>
                </div>

                <div className="game-card-body">
                  <div className="game-card-title-row">
                    <GameIcon
                      icon={game.icon}
                      bg={game.iconBg}
                      color={game.iconColor}
                      size="sm"
                    />
                    <h2 className="game-card-title">{game.title}</h2>
                  </div>

                  <p className="game-card-meta">
                    {game.category} • {game.players}
                    {game.languages ? ` • ${game.languages}` : ''}
                  </p>
                  <p className="game-card-desc">{game.description}</p>

                  {game.playable ? (
                    <button
                      id={`play-btn-${game.id}`}
                      type="button"
                      className="btn btn-violet game-card-cta"
                      onClick={() => {
                        if (game.id === 'sudoku') onNavigate('sudoku');
                        else if (game.id === 'connect4') onNavigate('connect4');
                        else if (game.id === 'chess') onNavigate('chess');
                        else if (game.id === 'draw-guess') onNavigate('draw');
                        else onNavigate('rooms');
                      }}
                    >
                      Oyna
                      <ArrowRight size={17} />
                    </button>
                  ) : (
                    <button
                      id={`play-btn-${game.id}`}
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="btn btn-disabled game-card-cta"
                    >
                      <Clock size={16} />
                      Yakında
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
