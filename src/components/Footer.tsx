import { Gamepad2 } from 'lucide-react';
import type { AppRoute } from './Navbar';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="brand-link" style={{ fontSize: '1.1rem' }}>
          <span className="brand-badge" style={{ width: 32, height: 32, borderRadius: 10 }}>
            <Gamepad2 size={18} />
          </span>
          <span>PlayTogether</span>
        </div>

        <p className="footer-note">
          Arkadaşlarınla çevrimiçi oyun keyfi — Türkçe &amp; English destekli kelime oyunu platformu.
        </p>

        <div className="footer-links">
          <button type="button" onClick={() => onNavigate('home')}>
            Ana Sayfa
          </button>
          <button type="button" onClick={() => onNavigate('library')}>
            Oyun Kütüphanesi
          </button>
          <button type="button" onClick={() => onNavigate('word-game')}>
            Kelime Oyunu
          </button>
        </div>
      </div>
    </footer>
  );
}
