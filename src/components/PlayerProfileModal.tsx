import { Check, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  AVATAR_PRESETS,
  MAX_PLAYER_NAME_LENGTH,
  MIN_PLAYER_NAME_LENGTH,
} from '../shared/roomContracts';
import {
  isValidPlayerName,
  normalizePlayerName,
  type PlayerProfile,
} from '../lib/playerProfile';

interface PlayerProfileModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  allowClose?: boolean;
  initialProfile: PlayerProfile;
  busy?: boolean;
  onSave: (input: { displayName: string; avatar: string; color: string }) => Promise<void> | void;
  onClose?: () => void;
}

export function PlayerProfileModal({
  open,
  title = 'Profilini Düzenle',
  subtitle = 'Odada ve skor tablosunda görünecek oyuncu adını ve avatarını seç.',
  submitLabel = 'Kaydet',
  allowClose = true,
  initialProfile,
  busy = false,
  onSave,
  onClose,
}: PlayerProfileModalProps) {
  const [name, setName] = useState(initialProfile.displayName);
  const [avatar, setAvatar] = useState(initialProfile.avatar);
  const [color, setColor] = useState(initialProfile.color);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialProfile.displayName);
    setAvatar(initialProfile.avatar);
    setColor(initialProfile.color);
    setError(null);
  }, [open, initialProfile.displayName, initialProfile.avatar, initialProfile.color]);

  useEffect(() => {
    if (!open || !allowClose || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, allowClose, onClose, busy]);

  if (!open) return null;

  const previewName = normalizePlayerName(name) || 'Adın';
  const selectedPreset = AVATAR_PRESETS.find((p) => p.icon === avatar);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePlayerName(name);
    if (!isValidPlayerName(cleaned)) {
      if (cleaned.toLocaleLowerCase('tr-TR') === 'oyuncu') {
        setError('Lütfen "Oyuncu" dışında sana özel bir ad gir.');
      } else {
        setError(
          `Oyuncu adı en az ${MIN_PLAYER_NAME_LENGTH}, en fazla ${MAX_PLAYER_NAME_LENGTH} karakter olmalı.`,
        );
      }
      return;
    }
    setError(null);
    await onSave({ displayName: cleaned, avatar, color });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-profile-modal-title"
      onClick={() => {
        if (allowClose && !busy && onClose) onClose();
      }}
    >
      <div className="modal-card profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="profile-modal-header">
          <div>
            <h2 id="player-profile-modal-title" className="profile-modal-title">
              {title}
            </h2>
            <p className="profile-modal-subtitle">{subtitle}</p>
          </div>
          {allowClose && onClose && (
            <button
              type="button"
              className="profile-modal-close"
              onClick={onClose}
              disabled={busy}
              aria-label="Kapat"
            >
              <X size={20} />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="profile-preview-row">
            <span
              className="profile-preview-avatar"
              style={{ backgroundColor: color }}
              aria-hidden="true"
            >
              {avatar}
            </span>
            <div className="profile-preview-meta">
              <strong className="profile-preview-name">{previewName}</strong>
              <span className="profile-preview-hint">
                {selectedPreset ? `${selectedPreset.label} avatarı seçili` : 'Avatar seç'}
              </span>
            </div>
          </div>

          <div className="setup-group" style={{ marginBottom: 14 }}>
            <label htmlFor="profile-modal-name-input" className="setup-label">
              Oyuncu Adın
            </label>
            <div className="player-name-field">
              <input
                id="profile-modal-name-input"
                type="text"
                maxLength={MAX_PLAYER_NAME_LENGTH}
                placeholder="Örn: Deniz, Mert, Zeynep..."
                value={name}
                autoFocus
                autoComplete="nickname"
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={Boolean(error)}
              />
            </div>
            <div className="profile-name-helper">
              <span className={error ? 'profile-name-error' : 'profile-name-note'}>
                {error || `${MIN_PLAYER_NAME_LENGTH}–${MAX_PLAYER_NAME_LENGTH} karakter`}
              </span>
              <span className="profile-name-count">
                {normalizePlayerName(name).length}/{MAX_PLAYER_NAME_LENGTH}
              </span>
            </div>
          </div>

          <div className="setup-group" style={{ marginBottom: 18 }}>
            <span className="setup-label">Avatarını Seç</span>
            <div className="avatar-picker-grid" role="group" aria-label="Avatar seçenekleri">
              {AVATAR_PRESETS.map((preset) => {
                const isSelected = avatar === preset.icon;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`avatar-option-btn ${isSelected ? 'selected' : ''}`}
                    style={{
                      backgroundColor: preset.color,
                      ...(isSelected ? { outlineColor: preset.color } : {}),
                    }}
                    title={preset.label}
                    aria-label={preset.label}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setAvatar(preset.icon);
                      setColor(preset.color);
                    }}
                  >
                    <span className="avatar-option-emoji" aria-hidden="true">
                      {preset.icon}
                    </span>
                    {isSelected && (
                      <span className="avatar-option-check" aria-hidden="true">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="profile-modal-actions">
            {allowClose && onClose && (
              <button
                type="button"
                className="btn btn-soft"
                onClick={onClose}
                disabled={busy}
              >
                Vazgeç
              </button>
            )}
            <button
              id="profile-modal-submit-btn"
              type="submit"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={busy}
            >
              {busy ? 'Kaydediliyor...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
