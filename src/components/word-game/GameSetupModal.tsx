import { Globe2, Play, RotateCcw, Users, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_PLAYER_PRESETS } from '../../game/config';
import type { Language, PlayerSetupInput } from '../../game/types';

interface GameSetupModalProps {
  hasSavedGame: boolean;
  canClose: boolean;
  defaultLanguage: Language;
  defaultPlayerCount: number;
  onStart: (config: {
    language: Language;
    players: PlayerSetupInput[];
    turnDurationSec: number;
  }) => void;
  onResumeSaved: () => void;
  onClose?: () => void;
}

const TIMER_OPTIONS = [
  { label: '60 sn', value: 60 },
  { label: '105 sn', value: 105 },
  { label: '120 sn', value: 120 },
  { label: 'Süresiz', value: 0 },
];

export function GameSetupModal({
  hasSavedGame,
  canClose,
  defaultLanguage,
  defaultPlayerCount,
  onStart,
  onResumeSaved,
  onClose,
}: GameSetupModalProps) {
  const [playerCount, setPlayerCount] = useState(defaultPlayerCount);
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [turnDurationSec, setTurnDurationSec] = useState(105);
  const [names, setNames] = useState<string[]>(DEFAULT_PLAYER_PRESETS.map((p) => p.name));

  const handleNameChange = (idx: number, value: string) => {
    setNames((prev) => prev.map((name, i) => (i === idx ? value : name)));
  };

  const handleSubmit = () => {
    const players: PlayerSetupInput[] = Array.from({ length: playerCount }, (_, idx) => {
      const preset = DEFAULT_PLAYER_PRESETS[idx];
      return {
        id: `player-${idx + 1}`,
        name: names[idx].trim() || preset.name,
        color: preset.color,
      };
    });
    onStart({ language, players, turnDurationSec });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-modal-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="setup-modal-title" style={{ fontSize: '1.55rem' }}>
              Kelime Oyunu Kurulumu
            </h2>
            <p style={{ color: 'var(--ink-500)', fontWeight: 600, fontSize: '0.9rem' }}>
              Oyuncu sayısını, dil seçeneğini ve süreyi belirleyip başla.
            </p>
          </div>
          {canClose && onClose && (
            <button type="button" className="modal-close" aria-label="Kapat" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        {/* Oyuncu Sayısı */}
        <div className="setup-group">
          <span className="setup-label">
            <Users size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />
            Oyuncu Sayısı
          </span>
          <div className="segmented-row">
            {[2, 3, 4].map((count) => (
              <button
                key={count}
                id={`setup-players-${count}`}
                type="button"
                className={`seg-btn ${playerCount === count ? 'active' : ''}`}
                onClick={() => setPlayerCount(count)}
              >
                {count} Oyuncu
              </button>
            ))}
          </div>
        </div>

        {/* Dil Seçeneği */}
        <div className="setup-group">
          <span className="setup-label">
            <Globe2 size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />
            Kelime Dili ve Harf Puan Tablosu
          </span>
          <div className="segmented-row">
            <button
              id="setup-lang-tr"
              type="button"
              className={`seg-btn ${language === 'tr' ? 'active' : ''}`}
              onClick={() => setLanguage('tr')}
            >
              Türkçe (TR)
            </button>
            <button
              id="setup-lang-en"
              type="button"
              className={`seg-btn ${language === 'en' ? 'active' : ''}`}
              onClick={() => setLanguage('en')}
            >
              English (EN)
            </button>
          </div>
        </div>

        {/* Tur Süresi */}
        <div className="setup-group">
          <span className="setup-label">Tur Süresi</span>
          <div className="segmented-row">
            {TIMER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                id={`setup-timer-${opt.value}`}
                type="button"
                className={`seg-btn ${turnDurationSec === opt.value ? 'active' : ''}`}
                onClick={() => setTurnDurationSec(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Oyuncu İsimleri */}
        <div className="setup-group">
          <span className="setup-label">Oyuncu İsimleri</span>
          <div className="player-inputs-grid">
            {Array.from({ length: playerCount }, (_, idx) => {
              const preset = DEFAULT_PLAYER_PRESETS[idx];
              return (
                <label key={idx} className="player-name-field">
                  <span
                    className="player-avatar"
                    style={{ width: 28, height: 28, fontSize: '0.7rem', background: preset.color }}
                  >
                    {idx + 1}
                  </span>
                  <input
                    id={`setup-player-name-${idx + 1}`}
                    type="text"
                    maxLength={18}
                    value={names[idx]}
                    placeholder={preset.name}
                    onChange={(e) => handleNameChange(idx, e.target.value)}
                    aria-label={`${idx + 1}. oyuncu adı`}
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="setup-actions">
          <button
            id="setup-start-game-btn"
            type="button"
            className="btn btn-primary btn-lg"
            onClick={handleSubmit}
          >
            <Play size={19} />
            Oyunu Başlat
          </button>

          {hasSavedGame && (
            <button
              id="setup-resume-game-btn"
              type="button"
              className="btn btn-soft"
              onClick={onResumeSaved}
            >
              <RotateCcw size={17} />
              Kaydedilmiş Oyuna Devam Et
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
