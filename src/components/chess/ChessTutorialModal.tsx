import { CheckCircle2, ChevronLeft, ChevronRight, GraduationCap, RotateCcw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { applyMove, getGameStatus, getLegalMovesFrom, parseFen } from '../../chess/engine';
import { CHESS_PUZZLES } from '../../chess/puzzles';
import type { ChessThemeId, PieceType, Square } from '../../chess/types';
import { ChessBoard } from './ChessBoard';
import { ChessPieceSvg, PIECE_NAMES_TR } from './ChessPieces';

interface ChessTutorialModalProps {
  open: boolean;
  theme: ChessThemeId;
  onClose: () => void;
  onStartLearningMode?: () => void;
}

const PIECE_GUIDE: Array<{ type: PieceType; value: string; note: string }> = [
  { type: 'p', value: '1 puan', note: 'Düz ilerler, çapraz alır. İlk hamlede 2 kare çıkabilir.' },
  { type: 'n', value: '3 puan', note: 'L şeklinde hareket eder, taşların üzerinden atlar.' },
  { type: 'b', value: '3 puan', note: 'Kendi rengindeki çaprazlarda sınırsız hareket eder.' },
  { type: 'r', value: '5 puan', note: 'Yatay ve dikey hatlarda sınırsız ilerler.' },
  { type: 'q', value: '9 puan', note: 'Kale ve filin gücünü birleştirir; en güçlü taş.' },
  { type: 'k', value: 'Oyunun özü', note: 'Her yöne 1 kare gider. Mat olursa oyun biter.' },
];

const TUTORIAL_PUZZLE = CHESS_PUZZLES[0];

export function ChessTutorialModal({
  open,
  theme,
  onClose,
  onStartLearningMode,
}: ChessTutorialModalProps) {
  const [step, setStep] = useState(0);
  const [practiceState, setPracticeState] = useState(() => parseFen(TUTORIAL_PUZZLE.fen));
  const [selected, setSelected] = useState<Square | null>(null);
  const [solved, setSolved] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const legalTargets = useMemo(
    () => (selected ? getLegalMovesFrom(practiceState, selected.row, selected.col) : []),
    [practiceState, selected],
  );

  if (!open) return null;

  const resetPractice = () => {
    setPracticeState(parseFen(TUTORIAL_PUZZLE.fen));
    setSelected(null);
    setSolved(false);
    setFeedback(null);
  };

  const handlePracticeSquareClick = (row: number, col: number) => {
    if (solved) return;
    const targetMove = legalTargets.find((m) => m.to.row === row && m.to.col === col);
    if (targetMove) {
      const next = applyMove(practiceState, targetMove);
      const status = getGameStatus(next);
      if (status === 'checkmate') {
        setPracticeState(next);
        setSelected(null);
        setSolved(true);
        setFeedback('Harika! Arka sıra matını başarıyla uyguladın (Kd8#).');
      } else {
        setFeedback('Güzel hamle ama bu tek hamlede mat etmiyor. Kaleyi d8 karesine götür!');
        setSelected(null);
      }
      return;
    }

    const clickedPiece = practiceState.board[row][col];
    if (clickedPiece && clickedPiece.color === 'w') {
      setSelected({ row, col });
      setFeedback(null);
    } else {
      setSelected(null);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Satranç Öğreticisi">
      <div className="modal-card chess-tutorial-modal">
        <div className="modal-header">
          <div className="c4-title-wrap">
            <GraduationCap size={20} color="#4E47A8" />
            <h2 className="modal-title">Satranç Öğreticisi</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Öğreticiyi kapat"
          >
            <X size={18} />
          </button>
        </div>

        <div className="chess-tut-steps" aria-label="Öğretici adımları">
          {[0, 1, 2, 3].map((idx) => (
            <button
              key={idx}
              type="button"
              className={`chess-tut-dot ${step === idx ? 'active' : ''}`}
              onClick={() => setStep(idx)}
              aria-label={`Adım ${idx + 1}`}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        {step === 0 && (
          <div className="chess-tut-body">
            <h3>1. Taşlar ve Değerleri</h3>
            <p className="chess-tut-lead">
              Her taş farklı hareket eder. Taş değişimlerinde puan değerlerini bilmek büyük avantaj sağlar.
            </p>
            {onStartLearningMode && (
              <div className="chess-tut-learn-cta">
                <p>
                  Satrancı oynayarak öğrenmek ister misin? YZ’ye karşı 2 rehberli maç seni adım adım
                  yönlendirir.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onStartLearningMode}
                >
                  <GraduationCap size={15} />
                  <span>YZ ile 2 Öğrenme Maçını Başlat</span>
                </button>
              </div>
            )}
            <div className="chess-piece-guide-grid">
              {PIECE_GUIDE.map((item) => (
                <div key={item.type} className="chess-piece-guide-item">
                  <ChessPieceSvg piece={{ color: 'w', type: item.type }} size={36} />
                  <div>
                    <strong>
                      {PIECE_NAMES_TR[item.type]}{' '}
                      <span className="chess-value-pill">{item.value}</span>
                    </strong>
                    <p>{item.note}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="chess-tut-body">
            <h3>2. Özel FIDE Kuralları</h3>
            <div className="chess-rule-list">
              <div className="chess-rule-item">
                <strong>Rok (O-O / O-O-O)</strong>
                <p>
                  Şah ve kale henüz oynamadıysa, araları boşsa ve şah tehdit altından geçmiyorsa şahı
                  2 kare kaleye doğru kaydırabilirsin.
                </p>
              </div>
              <div className="chess-rule-item">
                <strong>Geçerken Alma (En Passant)</strong>
                <p>
                  Rakip piyon 2 kare çıkıp piyonunun yanına gelirse, sadece hemen bir sonraki hamlede
                  çaprazına geçerek o piyonu alabilirsin.
                </p>
              </div>
              <div className="chess-rule-item">
                <strong>Piyon Terfisi</strong>
                <p>
                  Son yataya ulaşan piyon anında Vezir, Kale, Fil veya At taşlarından birine dönüşür.
                </p>
              </div>
              <div className="chess-rule-item">
                <strong>Şah Mat &amp; Pat</strong>
                <p>
                  Şah tehdit altındaysa ve kaçış/blok/alma yoksa <strong>Mat</strong> (kazanç);
                  tehdit yokken yasal hamle kalmamışsa <strong>Pat</strong> (beraberlik) olur.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="chess-tut-body">
            <h3>3. Kazanma Stratejileri</h3>
            <ul className="chess-tips-list">
              <li>
                <strong>Merkezi Kontrol Et:</strong> Açılışta d4, e4, d5 ve e5 karelerine piyon ve
                hafif taşlarla baskı kur.
              </li>
              <li>
                <strong>Taşlarını Erken Geliştir:</strong> Veziri erkenden çıkarmak yerine önce
                atlarını ve fillerini oyuna sok.
              </li>
              <li>
                <strong>Şahını Güvene Al:</strong> İlk 10 hamle içinde rok atarak şahını kenara çek
                ve kalelerini bağla.
              </li>
              <li>
                <strong>Taşlarını Koru:</strong> Hamle yapmadan önce rakibin son hamlesinin neyi
                tehdit ettiğini kontrol et.
              </li>
            </ul>
          </div>
        )}

        {step === 3 && (
          <div className="chess-tut-body">
            <h3>4. Canlı Alıştırma: Arka Sıra Matı</h3>
            <p className="chess-tut-lead">
              Beyaz sıra sende! <strong>d1</strong> kalesini seçip <strong>d8</strong> karesine
              götürerek tek hamlede şah mat yap.
            </p>
            <div className="chess-tut-board-shell">
              <ChessBoard
                board={practiceState.board}
                flipped={false}
                theme={theme}
                selectedSquare={selected}
                legalTargets={legalTargets}
                lastMove={practiceState.lastMove}
                checkedKingSquare={null}
                disabled={solved}
                compact
                onSquareClick={handlePracticeSquareClick}
              />
            </div>
            {feedback && (
              <div className={`chess-tut-feedback ${solved ? 'is-ok' : 'is-warn'}`}>
                {solved && <CheckCircle2 size={16} />}
                <span>{feedback}</span>
                {!solved && (
                  <button type="button" className="btn btn-soft btn-sm" onClick={resetPractice}>
                    <RotateCcw size={13} /> Sıfırla
                  </button>
                )}
              </div>
            )}
          </div>
        )}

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

          <div className="chess-tut-right-actions">
            {onStartLearningMode && step > 0 && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={onStartLearningMode}
              >
                <GraduationCap size={15} />
                Öğrenme Maçı
              </button>
            )}
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setStep((s) => Math.min(3, s + 1))}
              >
                İleri
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                id="chess-tut-finish-btn"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onClose}
              >
                Oyuna Başla
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
