import { ArrowRight, Search, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GAME_CATALOG, GAME_CATEGORIES, type GameCatalogItem, type GameCategory } from '../data/games';
import type { AppRoute } from './Navbar';

interface LibraryPageProps {
  initialQuery?: string;
  onNavigate: (route: AppRoute) => void;
}

export function LibraryPage({ initialQuery = '', onNavigate }: LibraryPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<GameCategory>('Tümü');
  const [query, setQuery] = useState(initialQuery);
  const [previewGame, setPreviewGame] = useState<GameCatalogItem | null>(null);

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

  const handlePlayClick = (game: GameCatalogItem) => {
    if (game.playable) {
      onNavigate('word-game');
    } else {
      setPreviewGame(game);
    }
  };

  return (
    <main className="main-content library-page">
      <div className="container">
        <section className="library-header-card">
          <div className="library-top-row">
            <div>
              <h1 className="library-title">Oyun Kütüphanesi</h1>
              <p className="library-subtitle">
                Favori oyununu seç, arkadaşlarınla hemen oyna!
              </p>
            </div>

            <div className="library-search-box" role="search">
              <Search size={18} color="#8580a6" />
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
                className={`game-card ${game.playable ? 'featured-playable' : ''}`}
              >
                <div className="game-card-media">
                  <img src={game.image} alt={`${game.title} illüstrasyonu`} />
                  <span
                    className={`badge game-card-badge ${game.playable ? 'badge-live' : 'badge-soon'}`}
                  >
                    {game.playable ? 'Oynamaya Hazır' : 'Yakında'}
                  </span>
                </div>

                <div className="game-card-body">
                  <h2 className="game-card-title">{game.title}</h2>
                  <p className="game-card-meta">
                    {game.category} • {game.players}
                    {game.languages ? ` • ${game.languages}` : ''}
                  </p>
                  <p className="game-card-desc">{game.description}</p>
                  <button
                    id={`play-btn-${game.id}`}
                    type="button"
                    className={`btn game-card-cta ${game.playable ? 'btn-violet' : 'btn-soft'}`}
                    onClick={() => handlePlayClick(game)}
                  >
                    Oyna
                    <ArrowRight size={17} />
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>

      {previewGame && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          onClick={() => setPreviewGame(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="preview-modal-title">{previewGame.title}</h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Önizlemeyi kapat"
                onClick={() => setPreviewGame(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="preview-modal-art">
              <img src={previewGame.image} alt={previewGame.title} />
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <span className="badge badge-soon">Yakında Yayında</span>
              <span className="badge badge-warm">
                <Users size={12} /> {previewGame.players}
              </span>
            </div>

            <p style={{ color: 'var(--ink-500)', fontWeight: 600, marginBottom: 20 }}>
              {previewGame.description} Bu sürümün kapsamı kapsamında şu an <strong>Kelime Oyunu</strong> aktif olarak oynanabilir.
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setPreviewGame(null);
                  onNavigate('word-game');
                }}
              >
                Kelime Oyununu Oyna
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => setPreviewGame(null)}
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
