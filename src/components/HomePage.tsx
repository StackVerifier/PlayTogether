import {
  ArrowRight,
  ChevronRight,
  Clock,
  Flame,
  Globe2,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { GAME_CATALOG } from '../data/games';
import { GameIcon } from './GameIcon';
import type { AppRoute } from './Navbar';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

const AVATAR_BADGES = [
  { initials: 'AY', bg: '#4E47A8' },
  { initials: 'ME', bg: '#4277A1' },
  { initials: 'ZE', bg: '#BE4E5D' },
  { initials: 'CA', bg: '#2C7D6A' },
];

export function HomePage({ onNavigate }: HomePageProps) {
  const wordGame = GAME_CATALOG[0];

  return (
    <main className="main-content">
      {/* Hero Banner */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-shell">
            <div className="hero-copy">
              <h1 className="hero-title">
                Oyna. Paylaş.
                <span className="hero-title-accent">Eğlen!</span>
              </h1>
              <p className="hero-subtitle">
                Göz yormayan, sade ve erişilebilir oyun platformu. Türkçe &amp; İngilizce destekli
                2–4 oyunculu Kelime Oyunu ile arkadaşlarınla hemen yarışmaya başla.
              </p>

              <div className="hero-cta-row">
                <button
                  id="hero-start-btn"
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigate('word-game')}
                >
                  Hemen Başla
                  <ArrowRight size={19} />
                </button>
                <button
                  id="hero-library-btn"
                  type="button"
                  className="btn btn-white btn-lg"
                  onClick={() => onNavigate('library')}
                >
                  Oyun Kütüphanesi
                </button>
              </div>

              <div className="hero-social-proof">
                <div className="avatar-stack" aria-hidden="true">
                  {AVATAR_BADGES.map((a) => (
                    <span key={a.initials} className="avatar-dot" style={{ background: a.bg }}>
                      {a.initials}
                    </span>
                  ))}
                </div>
                <div className="social-proof-text">
                  100.000+ oyuncu
                  <span className="social-proof-sub">aramıza katıldı</span>
                </div>
              </div>
            </div>

            <div className="hero-visual">
              <div className="hero-image-frame">
                <img
                  src="/images/hero_friends.jpg"
                  alt="Oyun kumandası etrafında neşeyle oynayan dört arkadaş illüstrasyonu"
                />
              </div>
            </div>

            <aside className="popular-panel" aria-label="Popüler Oyunlar">
              <div className="popular-header">
                <Flame size={19} color="#C4842C" />
                <span>Popüler Oyunlar</span>
              </div>

              <div className="popular-list">
                {GAME_CATALOG.map((game) => (
                  <button
                    key={game.id}
                    id={`popular-${game.id}`}
                    type="button"
                    disabled={!game.playable}
                    aria-disabled={!game.playable}
                    className={`popular-item ${!game.playable ? 'is-disabled' : ''}`}
                    onClick={() => {
                      if (game.playable) onNavigate('word-game');
                    }}
                  >
                    <GameIcon
                      icon={game.icon}
                      bg={game.iconBg}
                      color={game.iconColor}
                      size="md"
                    />
                    <span className="popular-info">
                      <span className="popular-name">
                        {game.title}
                        {game.playable ? (
                          <span className="badge badge-live">Oyna</span>
                        ) : (
                          <span className="badge badge-soon">Yakında</span>
                        )}
                      </span>
                      <span className="popular-tagline">{game.tagline}</span>
                    </span>
                    <span className="popular-arrow" aria-hidden="true">
                      {game.playable ? <ChevronRight size={16} /> : <Clock size={14} />}
                    </span>
                  </button>
                ))}
              </div>

              <button
                id="popular-see-all-btn"
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => onNavigate('library')}
              >
                Tüm Oyunları Gör
                <ChevronRight size={16} />
              </button>
            </aside>
          </div>
        </div>
      </section>

      {/* Öne Çıkan Oyun */}
      <section className="section-block">
        <div className="container">
          <div className="section-heading-row">
            <div>
              <h2 className="section-title">Öne Çıkan Oyun</h2>
              <p className="section-subtitle">
                Platformun ilk aktif oyunuyla 2–4 kişi aynı anda kelime yarışına katıl.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => onNavigate('library')}
            >
              Kütüphaneye Git
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="spotlight-card">
            <div className="spotlight-art">
              <img src={wordGame.image} alt="Kelime Oyunu ahşap harf taşları illüstrasyonu" />
            </div>

            <div className="spotlight-body">
              <span className="badge badge-live">İlk Oyun • Oynamaya Hazır</span>
              <h3>{wordGame.title}</h3>
              <p>{wordGame.description}</p>

              <div className="spotlight-tags">
                <span className="feature-pill">
                  <Users size={16} color="#4E47A8" /> 2–4 Oyuncu
                </span>
                <span className="feature-pill">
                  <Globe2 size={16} color="#2C7D6A" /> Türkçe &amp; English
                </span>
                <span className="feature-pill">
                  <Sparkles size={16} color="#C4842C" /> 15×15 Çarpanlı Tahta
                </span>
              </div>

              <div className="hero-cta-row" style={{ marginBottom: 0 }}>
                <button
                  id="spotlight-play-btn"
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigate('word-game')}
                >
                  Kelime Oyununu Başlat
                  <ArrowRight size={18} />
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => onNavigate('library')}
                >
                  Tüm Kartları İncele
                </button>
              </div>
            </div>
          </div>

          <div className="highlights-grid">
            <article className="highlight-card">
              <span className="highlight-icon" style={{ background: '#ECEAF9', color: '#4E47A8' }}>
                <Users size={22} />
              </span>
              <h3>Sıra Tabanlı Rekabet</h3>
              <p>
                2, 3 veya 4 oyuncu seç; aktif oyuncu vurgusunu, kalan süreyi ve skorları tek bakışta takip et.
              </p>
            </article>

            <article className="highlight-card">
              <span className="highlight-icon" style={{ background: '#E4EEF6', color: '#305D82' }}>
                <Globe2 size={22} />
              </span>
              <h3>Ayrı Dil &amp; Harf Puanları</h3>
              <p>
                Türkçe (İ/I duyarlı) ve İngilizce için ayrı sözlük doğrulaması ve hizalı harf puan tabloları sunulur.
              </p>
            </article>

            <article className="highlight-card">
              <span className="highlight-icon" style={{ background: '#E3F1EC', color: '#1E5B4C' }}>
                <ShieldCheck size={22} />
              </span>
              <h3>Göz Dostu &amp; Erişilebilir</h3>
              <p>
                Okunaklı tipografi, sakin pastel kontrast ve mobil başparmak bölgesine uygun kontrollerle yorulmadan oyna.
              </p>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
