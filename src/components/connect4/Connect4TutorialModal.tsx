import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Gamepad2,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';

interface Connect4TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}

const TOTAL_STEPS = 4;

// Mini 3x4 interactive practice grid: row 2 has [1, 1, 0, 1] -> tap col 2 to win!
const PRACTICE_ROWS: Array<Array<0 | 1 | 2>> = [
  [0, 0, 0, 0],
  [0, 2, 2, 0],
  [1, 1, 0, 1],
];

export function Connect4TutorialModal({
  open,
  onClose,
  onComplete,
}: Connect4TutorialModalProps) {
  const [step, setStep] = useState(0);
  const [pickedCol, setPickedCol] = useState<number | null>(null);

  if (!open) return null;

  const isSolved = pickedCol === 2;

  const handleClose = () => {
    setStep(0);
    setPickedCol(null);
    onClose();
  };

  const handleFinish = () => {
    setStep(0);
    setPickedCol(null);
    onComplete();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="c4-tutorial-title"
      onClick={handleClose}
    >
      <div
        className="modal-card c4-tutorial-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="profile-modal-header">
          <div>
            <span className="badge badge-warm" style={{ marginBottom: 6 }}>
              Adım {step + 1} / {TOTAL_STEPS}
            </span>
            <h2 id="c4-tutorial-title" className="profile-modal-title">
              {step === 0 && 'Yerçekimi & Mini Alıştırma'}
              {step === 1 && 'Merkez Sütun & Çifte Tehdit'}
              {step === 2 && 'Tuzak Kuralı & PopOut Modu'}
              {step === 3 && 'Modlar ve Kontroller'}
            </h2>
          </div>
          <button
            type="button"
            className="profile-modal-close"
            onClick={handleClose}
            aria-label="Öğreticiyi kapat"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sudoku-tutorial-dots" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }, (_, idx) => (
            <span
              key={idx}
              className={`sudoku-tutorial-dot ${
                idx === step ? 'active' : idx < step ? 'done' : ''
              }`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              Taşlar yerçekimiyle sütunun <strong>en alt boş karesine</strong> düşer. Yatay, dikey
              veya çapraz <strong>4 taş</strong> sıralayan kazanır. Hangi sütuna bırakırsan hemen
              kazanırsın?
            </p>

            <div className="c4-practice-wrap">
              <div className="c4-mini-board" aria-label="4 sütunlu örnek tahta">
                {PRACTICE_ROWS.map((row, r) => (
                  <div key={r} className="c4-mini-row">
                    {row.map((val, c) => {
                      const showWin = r === 2 && c === 2 && isSolved;
                      const displayVal = showWin ? 1 : val;
                      return (
                        <button
                          key={`${r}-${c}`}
                          type="button"
                          className={`c4-mini-cell ${
                            c === 2 && !isSolved ? 'is-target-col' : ''
                          }`}
                          aria-label={`${c + 1}. sütuna taş bırak`}
                          onClick={() => setPickedCol(c)}
                        >
                          <span className="c4-mini-hole">
                            {displayVal !== 0 && (
                              <span
                                className={`c4-mini-disc p${displayVal} ${
                                  showWin ? 'just-dropped' : ''
                                }`}
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <p className="sudoku-practice-feedback" role="status" style={{ textAlign: 'center' }}>
                {pickedCol === null && 'Doğru sütuna tıkla veya dokun!'}
                {isSolved && (
                  <span className="ok">
                    <CheckCircle2 size={15} /> Harika! 3. sütuna düşen taş yatay 4’lüyü tamamladı.
                  </span>
                )}
                {pickedCol !== null && !isSolved && (
                  <span className="warn">
                    Alt sırada boş kalan kare 3. sütunda; oraya tıklayıp 4’lüyü tamamla!
                  </span>
                )}
              </p>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              1988’de James Dow Allen ve Victor Allis, 4 Taş’ı matematiksel olarak çözdü:
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box">
                <strong>★ Merkez Sütun Teoremi (4. Sütun)</strong>
                <p>
                  İlk oyuncu <strong>merkez sütunla (4★)</strong> başlarsa mükemmel oyunda
                  galibiyeti zorlayabilir. Çünkü merkezdeki her taş daha fazla yatay ve çapraz 4’lü
                  hatta ortak olur.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>Çifte Tehdit (Fork)</strong>
                <p>
                  Aynı anda <strong>iki farklı kazanma karesi</strong> oluşturduğunda rakip her turda
                  yalnızca birini kapatabilir; diğeriyle kesin galibiyet alırsın.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              İleri seviye oyunlarda en sık yapılan hatayı bilmek ve varyant kurallarını tanımak
              büyük avantaj sağlar:
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box">
                <strong>Tuzak Kuralı: Rakibin Üstünü Açma</strong>
                <p>
                  Taşlar üst üste dizildiği için rakibin kazanma karesinin{' '}
                  <strong>hemen altına</strong> taş bırakırsan bir sonraki turda ona ücretsiz
                  galibiyet hediye edersin.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>PopOut Varyantı (Alttan Çıkar)</strong>
                <p>
                  Bu modda üstten taş bırakmak yerine en alt sırada bulunan{' '}
                  <strong>kendi taşını alttan çıkararak</strong> üstteki taşları kaydırabilir ve
                  yeni 4’lüler oluşturabilirsin!
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              En iyi 4 Taş uygulamalarından ilham alan tüm modlar elinin altında:
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <Gamepad2 size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  3 Farklı Oyun Modu
                </strong>
                <p>
                  <strong>Yapay Zekâ</strong> (Başlangıç → Usta Negamax motoru),{' '}
                  <strong>2 Oyuncu (Aynı Cihaz)</strong> ve <strong>8 Taktik Bulmaca</strong>.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <Lightbulb size={15} color="#8A5A12" style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Açıklamalı İpucu, Geri Al &amp; Temalar
                </strong>
                <p>
                  İpucu en güçlü sütunu Türkçe açıklar. Klavyede <strong>1–7</strong> tuşlarıyla
                  hızlı hamle yapabilir, <strong>Klasik / Pastel / Ahşap</strong> tahta teması
                  seçebilirsin.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <Sparkles size={15} color="var(--violet-500)" style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Yeniden Başla &amp; Oyundan Çık
                </strong>
                <p>
                  İstediğin an oyunu yeniden başlatabilir veya güvenli çıkışla kütüphane / ana
                  sayfaya dönebilirsin. İstatistiklerin otomatik saklanır.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="sudoku-tutorial-footer">
          {step === 0 ? (
            <button type="button" className="btn btn-soft btn-sm" onClick={handleFinish}>
              Atla
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ArrowLeft size={15} />
              Önceki
            </button>
          )}

          {step < TOTAL_STEPS - 1 ? (
            <button
              id="c4-tutorial-next-btn"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
            >
              İleri
              <ArrowRight size={15} />
            </button>
          ) : (
            <button
              id="c4-tutorial-start-btn"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleFinish}
            >
              Oyuna Başla
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
