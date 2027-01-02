import { ChevronLeft, ChevronRight, GraduationCap, MessageSquare, Palette, Smartphone, X } from 'lucide-react';
import { useState } from 'react';

interface DrawTutorialModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: Palette,
    title: '1. Sıra Sende Çiz',
    body: 'Tur başladığında 3 kelimeden (Kolay, Orta, Zor) birini seç. Kalem, silgi, kova doldurma ve 20 adımlı geri al/ileri al araçlarıyla hızlıca çizimini tamamla.',
    note: 'İpucu: Küçük detaylar yerine ana hatları çizmek oyuncuların daha hızlı bilmesini sağlar.',
  },
  {
    icon: MessageSquare,
    title: '2. Tahmin Et & "Çok Yaklaştın!"',
    body: 'Türkçe karakter fark etmeksizin (kopek → köpek) tahminini yaz. Doğru kelimeye çok yaklaşırsan yalnızca sana görünen özel bir uyarı alırsın.',
    note: 'Hedef Puan: Oda hedefi seçildiğinde (veya otomatik kişi sayısına göre belirlendiğinde) tahmin ve çizim puanları hedefe orantılı ölçeklenir.',
  },
  {
    icon: Smartphone,
    title: '3. Mobilde Tek Ekran Konforu',
    body: 'Telefonunda kaydırma yapmadan oyna! Sıra sende çizim araçları görünür; tahmin ederken klavye açılsa bile tuval görünür kalır ve giriş kutusu tam klavyenin üstüne oturur.',
    note: 'Tur sonunda bitmiş çizimi tek dokunuşla PNG olarak indirebilirsin.',
  },
];

export function DrawTutorialModal({ open, onClose }: DrawTutorialModalProps) {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const current = STEPS[step];
  const Icon = current.icon;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Çiz ve Tahmin Öğretici">
      <div className="modal-card draw-tut-modal">
        <div className="modal-header">
          <div className="c4-title-wrap">
            <GraduationCap size={20} color="#4E47A8" />
            <h2 className="modal-title">Çiz &amp; Tahmin Rehberi</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Kapat"
          >
            <X size={18} />
          </button>
        </div>

        <div className="chess-tut-steps" aria-label="Rehber adımları">
          {STEPS.map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`chess-tut-dot ${step === idx ? 'active' : ''}`}
              onClick={() => setStep(idx)}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        <div className="draw-tut-card">
          <span className="draw-tut-icon">
            <Icon size={28} color="#4E47A8" />
          </span>
          <h3>{current.title}</h3>
          <p>{current.body}</p>
          <div className="draw-tut-note">{current.note}</div>
        </div>

        <div className="modal-actions chess-tut-actions">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ChevronLeft size={16} />
            Geri
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            >
              İleri
              <ChevronRight size={16} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Başlayalım
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
