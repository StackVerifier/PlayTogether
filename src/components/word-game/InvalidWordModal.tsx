import { AlertCircle, RotateCcw, X } from 'lucide-react';
import { useEffect } from 'react';
import { LANGUAGE_LABELS } from '../../game/config';
import type { Language } from '../../game/types';

interface InvalidWordModalProps {
  language: Language;
  invalidWords: string[];
  onClose: () => void;
  onRecallAll: () => void;
}

export function InvalidWordModal({
  language,
  invalidWords,
  onClose,
  onRecallAll,
}: InvalidWordModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const langName = LANGUAGE_LABELS[language];

  return (
    <div
      id="invalid-word-backdrop"
      className="modal-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="invalid-word-title"
      aria-describedby="invalid-word-desc"
      onClick={onClose}
    >
      <div
        id="invalid-word-modal"
        className="modal-card modal-card-compact invalid-word-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ alignItems: 'center', marginBottom: 12 }}>
          <span className="invalid-word-icon" aria-hidden="true">
            <AlertCircle size={24} />
          </span>
          <button
            id="invalid-word-close-x"
            type="button"
            className="modal-close"
            aria-label="Kapat"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <h2 id="invalid-word-title" className="invalid-word-title">
          Kelime Sözlükte Bulunamadı
        </h2>

        <p id="invalid-word-desc" className="invalid-word-desc">
          Aşağıdaki {invalidWords.length > 1 ? 'kelimeler' : 'kelime'} aktif{' '}
          <strong>{langName}</strong> sözlüğünde yer almıyor:
        </p>

        <div className="invalid-words-list">
          {invalidWords.map((word) => (
            <span key={word} className="invalid-word-chip">
              {word}
            </span>
          ))}
        </div>

        <p className="invalid-word-hint">
          Özel isimler, kısaltmalar ve seçili dilde bulunmayan kelimeler kabul edilmez. Taşlarını
          düzenleyip tekrar deneyebilirsin.
        </p>

        <div className="invalid-word-actions">
          <button
            id="invalid-word-edit-btn"
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            onClick={onClose}
          >
            Tamam, Düzenle
          </button>
          <button
            id="invalid-word-recall-btn"
            type="button"
            className="btn btn-white"
            style={{ width: '100%' }}
            onClick={() => {
              onRecallAll();
              onClose();
            }}
          >
            <RotateCcw size={16} />
            Taşları Geri Al
          </button>
        </div>
      </div>
    </div>
  );
}
