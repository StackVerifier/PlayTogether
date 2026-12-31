import { ArrowRight, ChevronRight, Flame, Globe2, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { GAME_CATALOG } from '../data/games';
import type { AppRoute } from './Navbar';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

const AVATAR_BADGES = [
  { initials: 'AY', bg: '#8B5CF6' },
  { initials: 'ME', bg: '#0EA5E9' },
  { initials: 'ZE', bg: '#EC4899' },
  { initials: 'CA', bg: '#10B981' },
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
                Arkadaşlarınla bir araya gel, renkli ve eğlenceli oyunları tarayıcında hemen oyna.
                İlk oyunumuz Türkçe &amp; İngilizce destekli Kelime Oyunu ile rekabete başla!
              </p>

              <div className="hero-cta-row">
                <button
                  id="hero-start-btn"
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigate('word-game')}
                >
                  Hemen Başla
                  <ArrowRight size={20} />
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
                  <span className="social-proof-sub">aramıza katıldı!</span>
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
                <Flame size={20} color="#F97316" fill="#FDBA74" />
                <span>Popüler Oyunlar</span>
              </div>

              <div className="popular-list">
                {GAME_CATALOG.map((game) => (
                  <button
                    key={game.id}
                    id={`popular-${game.id}`}
                    type="button"
                    className="popular-item"
                    onClick={() => onNavigate(game.playable ? 'word-game' : 'library')}
                  >
                    <span className="popular-thumb">
                      <img src={game.image} alt={`${game.title} kapak görseli`} />
                    </span>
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
                      <ChevronRight size={16} />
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

      {/* Oyun Tanıtım Bölümü */}
      <section className="section-block">
        <div className="container">
          <div className="section-heading-row">
            <div>
              <h2 className="section-title">Öne Çıkan Oyun</h2>
              <p className="section-subtitle">
                Platformun ilk oynanabilir oyunuyla 2–4 kişi aynı anda kelime yarışına katıl.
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
                  <Users size={16} color="#6D4AFF" /> 2–4 Oyuncu
                </span>
                <span className="feature-pill">
                  <Globe2 size={16} color="#EC4899" /> Türkçe &amp; English
                </span>
                <span className="feature-pill">
                  <Sparkles size={16} color="#F59E0B" /> x2 / x3 Çarpanlar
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
              <span className="highlight-icon" style={{ background: '#EFEAFF', color: '#6D4AFF' }}>
                <Users size={22} />
              </span>
              <h3>Sıra Tabanlı Rekabet</h3>
              <p>
                2, 3 veya 4 oyuncu seç, aktif oyuncu vurgusunu ve kalan tur süresini her an net biçimde takip et.
              </p>
            </article>

            <article className="highlight-card">
              <span className="highlight-icon" style={{ background: '#FCE7F3', color: '#DB2777' }}>
                <Globe2 size={22} />
              </span>
              <h3>Ayrı Dil &amp; Harf Puanları</h3>
              <p>
                Türkçe (İ/I duyarlı) ve İngilizce için ayrı sözlük doğrulaması ve ayrı harf değer tabloları sunulur.
              </p>
            </article>

            <article className="highlight-card">
              <span className="highlight-icon" style={{ background: '#D1FAE5', color: '#059669' }}>
                <ShieldCheck size={22} />
              </span>
              <h3>Güvenilir Hata Yönetimi</h3>
              <p>
                Geçersiz kelime, sıra dışı hamle, boşluklu dizilim ve bağlantı kopması durumlarında açık yönlendirme alın.
              </p>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
