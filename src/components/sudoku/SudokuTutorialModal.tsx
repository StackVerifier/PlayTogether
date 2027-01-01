import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  PencilLine,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';

interface SudokuTutorialModalProps {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}

const TOTAL_STEPS = 4;
const PRACTICE_CELLS = [1, 2, 3, 4, 0, 6, 7, 8, 9];

export function SudokuTutorialModal({
  open,
  onClose,
  onComplete,
}: SudokuTutorialModalProps) {
  const [step, setStep] = useState(0);
  const [practiceChoice, setPracticeChoice] = useState<number | null>(null);

  if (!open) return null;

  const isCorrect = practiceChoice === 5;

  const handleFinish = () => {
    setStep(0);
    setPracticeChoice(null);
    onComplete();
  };

  const handleClose = () => {
    setStep(0);
    setPracticeChoice(null);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sudoku-tutorial-title"
      onClick={handleClose}
    >
      <div
        className="modal-card sudoku-tutorial-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="profile-modal-header">
          <div>
            <span className="badge badge-warm" style={{ marginBottom: 6 }}>
              Adım {step + 1} / {TOTAL_STEPS}
            </span>
            <h2 id="sudoku-tutorial-title" className="profile-modal-title">
              {step === 0 && 'Temel Kural & Mini Alıştırma'}
              {step === 1 && 'Tahmin Yok, Saf Mantık'}
              {step === 2 && 'Notlar ve Açıklamalı İpucu'}
              {step === 3 && 'Bölümler ve Kontroller'}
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
              className={`sudoku-tutorial-dot ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              Her satır, her sütun ve her 3×3 kutuda <strong>1’den 9’a</strong> kadar tüm rakamlar{' '}
              <strong>yalnızca bir kez</strong> yer alır. Aşağıdaki kutuda eksik rakam hangisi?
            </p>

            <div className="sudoku-practice-wrap">
              <div className="sudoku-mini-box" aria-label="Örnek 3×3 kutu">
                {PRACTICE_CELLS.map((num, idx) => (
                  <div
                    key={idx}
                    className={`sudoku-mini-cell ${
                      num === 0
                        ? isCorrect
                          ? 'is-solved'
                          : 'is-target'
                        : ''
                    }`}
                  >
                    {num === 0 ? (isCorrect ? '5' : '?') : num}
                  </div>
                ))}
              </div>

              <div className="sudoku-practice-side">
                <div className="sudoku-practice-choices">
                  {[3, 5, 7].map((choice) => (
                    <button
                      key={choice}
                      id={`tutorial-choice-${choice}`}
                      type="button"
                      className={`sudoku-practice-btn ${
                        practiceChoice === choice
                          ? choice === 5
                            ? 'is-correct'
                            : 'is-wrong'
                          : ''
                      }`}
                      onClick={() => setPracticeChoice(choice)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
                <p className="sudoku-practice-feedback" role="status">
                  {practiceChoice === null && 'Eksik rakamı seçerek hemen dene.'}
                  {practiceChoice === 5 && (
                    <span className="ok">
                      <CheckCircle2 size={15} /> Doğru! 5 eksikti. Artık temel kuralı biliyorsun.
                    </span>
                  )}
                  {practiceChoice !== null && practiceChoice !== 5 && (
                    <span className="warn">
                      {practiceChoice} bu kutuda zaten var; 1’den 9’a eksik kalan rakamı bul!
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              PlayTogether’daki her Sudoku bulmacasının <strong>tek bir doğru çözümü</strong> vardır.
              Asla rastgele tahmin etmene gerek yoktur:
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box">
                <strong>1. Açık Tekli (Naked Single)</strong>
                <p>
                  Bir karenin satır, sütun ve 3×3 kutusundaki rakamları elediğinde geriye sadece{' '}
                  <strong>1 aday rakam</strong> kalıyorsa doğru sayı odur.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>2. Gizli Tekli (Hidden Single)</strong>
                <p>
                  Bir rakamın (örneğin <strong>7</strong>) bir satır veya kutuda sığabileceği{' '}
                  <strong>tek bir boş kare</strong> varsa diğer adayları olsa bile oraya yazılır.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              Orta ve ileri bölümlerde aday rakamları takip etmek için <strong>Notlar</strong> modunu
              ve takıldığında Türkçe açıklamalı <strong>İpucu</strong> butonunu kullan:
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box sudoku-tutorial-inline-demo">
                <div className="sudoku-demo-note-cell" aria-hidden="true">
                  <span></span>
                  <span>2</span>
                  <span></span>
                  <span></span>
                  <span>5</span>
                  <span></span>
                  <span></span>
                  <span>8</span>
                  <span></span>
                </div>
                <div>
                  <strong>
                    <PencilLine size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    Notlar Modu (Tuş: N)
                  </strong>
                  <p>
                    Bir kareye aday rakamları küçükçe yaz. Doğru rakamı yerleştirdiğinde satır, sütun
                    ve kutudaki ilgili notlar <strong>otomatik temizlenir</strong>.
                  </p>
                </div>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <Lightbulb size={15} color="#8A5A12" style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Açıklamalı İpucu (Tuş: H)
                </strong>
                <p>
                  İpucu sadece sayıyı vermekle kalmaz; <em>neden</em> o kareye geldiğini mantıksal
                  olarak Türkçe açıklar.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="sudoku-tutorial-body">
            <p className="sudoku-tutorial-text">
              Her bölüm geçildiğinde bir sonraki açılır ve zorluk sürekli yükselir (Başlangıç → Kolay
              → Orta → Zor → Uzman → Usta).
            </p>
            <div className="sudoku-tutorial-cards">
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <RotateCcw size={15} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Yeniden Başla
                </strong>
                <p>
                  Aynı tahtayı temizleyip baştan çözebilir ya da bu bölüm için yeni bir bulmaca
                  üretebilirsin.
                </p>
              </div>
              <div className="sudoku-tutorial-info-box">
                <strong>
                  <Sparkles size={15} color="var(--violet-500)" style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Otomatik Kayıt &amp; Güvenli Çıkış
                </strong>
                <p>
                  İlerlemen cihazında otomatik saklanır. <strong>Oyundan Çık</strong> ile istediğin
                  an kütüphaneye veya ana sayfaya dönüp daha sonra kaldığın yerden devam edebilirsin.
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
              id="sudoku-tutorial-next-btn"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
            >
              İleri
              <ArrowRight size={15} />
            </button>
          ) : (
            <button
              id="sudoku-tutorial-start-btn"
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
