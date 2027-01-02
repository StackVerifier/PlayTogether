import { X } from 'lucide-react';
import { squareToAlgebraic } from '../../chess/engine';
import type {
  Board,
  ChessMove,
  ChessThemeId,
  Color,
  PromotionPiece,
  Square,
} from '../../chess/types';
import { ChessPieceSvg, PIECE_NAMES_TR } from './ChessPieces';

const FILES = 'abcdefgh';
const PROMO_OPTIONS: PromotionPiece[] = ['q', 'r', 'b', 'n'];

interface ChessBoardProps {
  board: Board;
  flipped: boolean;
  theme: ChessThemeId;
  selectedSquare: Square | null;
  legalTargets: ChessMove[];
  lastMove: ChessMove | null;
  checkedKingSquare: Square | null;
  hintSquares?: { from: Square; to: Square } | null;
  coachSquares?: { from: Square; to: Square } | null;
  pendingPromotion?: {
    from: Square;
    to: Square;
    color: Color;
  } | null;
  disabled?: boolean;
  onSquareClick: (row: number, col: number) => void;
  onSelectPromotion?: (piece: PromotionPiece) => void;
  onCancelPromotion?: () => void;
  compact?: boolean;
}

export function ChessBoard({
  board,
  flipped,
  theme,
  selectedSquare,
  legalTargets,
  lastMove,
  checkedKingSquare,
  hintSquares = null,
  coachSquares = null,
  pendingPromotion = null,
  disabled = false,
  onSquareClick,
  onSelectPromotion,
  onCancelPromotion,
  compact = false,
}: ChessBoardProps) {
  const rowIndices = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colIndices = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      className={`chess-board-wrap chess-theme-${theme} ${compact ? 'is-compact' : ''}`}
      role="region"
      aria-label="Satranç tahtası"
    >
      <div className="chess-board" role="grid" aria-label="8×8 Satranç tahtası">
        {rowIndices.map((row, displayRowIdx) =>
          colIndices.map((col, displayColIdx) => {
            const piece = board[row][col];
            const isLight = (row + col) % 2 === 0;
            const isSelected = selectedSquare?.row === row && selectedSquare?.col === col;
            const isLastFrom = lastMove?.from.row === row && lastMove?.from.col === col;
            const isLastTo = lastMove?.to.row === row && lastMove?.to.col === col;
            const isCheck = checkedKingSquare?.row === row && checkedKingSquare?.col === col;
            const isHintFrom = hintSquares?.from.row === row && hintSquares?.from.col === col;
            const isHintTo = hintSquares?.to.row === row && hintSquares?.to.col === col;
            const isCoachFrom = coachSquares?.from.row === row && coachSquares?.from.col === col;
            const isCoachTo = coachSquares?.to.row === row && coachSquares?.to.col === col;

            const matchingTarget = legalTargets.find(
              (m) => m.to.row === row && m.to.col === col,
            );
            const isCaptureTarget = Boolean(
              matchingTarget && (matchingTarget.captured || matchingTarget.isEnPassant),
            );

            const sqName = squareToAlgebraic({ row, col });
            const pieceLabel = piece
              ? `${piece.color === 'w' ? 'Beyaz' : 'Siyah'} ${PIECE_NAMES_TR[piece.type]}`
              : 'Boş kare';

            const classes = [
              'chess-sq',
              isLight ? 'is-light' : 'is-dark',
              isSelected ? 'is-selected' : '',
              isLastFrom || isLastTo ? 'is-last-move' : '',
              isHintFrom || isHintTo ? 'is-hint' : '',
              isCoachFrom ? 'is-coach-from' : '',
              isCoachTo ? 'is-coach-to' : '',
              isCheck ? 'is-in-check' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={sqName}
                type="button"
                role="gridcell"
                className={classes}
                disabled={disabled}
                aria-label={`${sqName} — ${pieceLabel}${matchingTarget ? ' (oynanabilir)' : ''}`}
                aria-pressed={isSelected}
                data-square={sqName}
                onClick={() => onSquareClick(row, col)}
              >
                {displayColIdx === 0 && (
                  <span className="chess-coord chess-coord-rank" aria-hidden="true">
                    {8 - row}
                  </span>
                )}
                {displayRowIdx === 7 && (
                  <span className="chess-coord chess-coord-file" aria-hidden="true">
                    {FILES[col]}
                  </span>
                )}

                {piece && (
                  <span className="chess-piece-wrap">
                    <ChessPieceSvg piece={piece} size={compact ? 34 : 46} className="chess-piece-svg" />
                  </span>
                )}

                {matchingTarget && !isCaptureTarget && (
                  <span className="chess-move-dot" aria-hidden="true" />
                )}
                {matchingTarget && isCaptureTarget && (
                  <span className="chess-capture-ring" aria-hidden="true" />
                )}
              </button>
            );
          }),
        )}
      </div>

      {pendingPromotion && onSelectPromotion && onCancelPromotion && (
        <div
          className="chess-promo-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Piyon terfisi seç"
        >
          <div className="chess-promo-card">
            <div className="chess-promo-header">
              <span>Piyon Terfisi</span>
              <button
                type="button"
                className="chess-promo-close"
                onClick={onCancelPromotion}
                aria-label="İptal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="chess-promo-grid">
              {PROMO_OPTIONS.map((type) => (
                <button
                  key={type}
                  type="button"
                  id={`chess-promo-${type}`}
                  className="chess-promo-btn"
                  onClick={() => onSelectPromotion(type)}
                  aria-label={`${PIECE_NAMES_TR[type]} seç`}
                >
                  <ChessPieceSvg
                    piece={{ color: pendingPromotion.color, type }}
                    size={42}
                  />
                  <span>{PIECE_NAMES_TR[type]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
