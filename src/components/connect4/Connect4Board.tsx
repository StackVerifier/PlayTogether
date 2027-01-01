import { ArrowDown } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { canPopOut, getDropRow } from '../../connect4/engine';
import {
  COLS,
  type Connect4Grid,
  type Connect4Hint,
  type Connect4Move,
  type Connect4ThemeId,
  type Connect4Variant,
  type Connect4WinInfo,
  type PlayerId,
} from '../../connect4/types';

interface Connect4BoardProps {
  board: Connect4Grid;
  currentPlayer: PlayerId;
  variant: Connect4Variant;
  theme: Connect4ThemeId;
  disabled: boolean;
  lastMove: Connect4Move | null;
  winInfo: Connect4WinInfo | null;
  hint: Connect4Hint | null;
  onDrop: (col: number) => void;
  onPopOut: (col: number) => void;
}

export function Connect4Board({
  board,
  currentPlayer,
  variant,
  theme,
  disabled,
  lastMove,
  winInfo,
  hint,
  onDrop,
  onPopOut,
}: Connect4BoardProps) {
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  const winSet = new Set(winInfo ? winInfo.cells.map(([r, c]) => `${r},${c}`) : []);

  return (
    <div className={`c4-board-shell theme-${theme}`}>
      {/* Column Preview / Drop Row */}
      <div className="c4-preview-row" aria-hidden="true">
        {Array.from({ length: COLS }, (_, col) => {
          const playable = !disabled && getDropRow(board, col) !== -1;
          const isHovered = playable && hoverCol === col;
          const isHintDrop = hint && hint.type === 'drop' && hint.col === col;
          return (
            <div key={col} className="c4-preview-slot">
              <span
                className={`c4-ghost-disc p${currentPlayer} ${isHovered ? 'visible' : ''} ${
                  isHintDrop ? 'hint-active' : ''
                }`}
              >
                {isHintDrop && <ArrowDown size={15} strokeWidth={3} />}
              </span>
              <span className="c4-col-label">
                {col + 1}
                {col === 3 ? '★' : ''}
              </span>
            </div>
          );
        })}
      </div>

      {/* Main 7x6 Board */}
      <div
        className="c4-grid"
        role="grid"
        aria-label="7 sütun, 6 satır 4 Taş oyun tahtası"
        onMouseLeave={() => setHoverCol(null)}
      >
        {board.map((rowValues, r) => (
          <div key={r} className="c4-row" role="row">
            {rowValues.map((cell, c) => {
              const dropTarget = getDropRow(board, c);
              const playable = !disabled && dropTarget !== -1;
              const isWinCell = winSet.has(`${r},${c}`);
              const isLastMove =
                lastMove !== null &&
                lastMove.type === 'drop' &&
                lastMove.row === r &&
                lastMove.col === c;
              const isPreviewCell = playable && hoverCol === c && dropTarget === r;
              const discStyle: CSSProperties | undefined = isLastMove
                ? ({ '--drop-rows': r + 1 } as CSSProperties)
                : undefined;

              const label =
                cell === 0
                  ? `Sütun ${c + 1}, Satır ${r + 1}, boş`
                  : `Sütun ${c + 1}, Satır ${r + 1}, ${cell === 1 ? '1. Oyuncu taşı' : '2. Oyuncu taşı'}`;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  className={`c4-slot ${playable ? 'is-clickable' : ''} ${
                    isPreviewCell ? `is-drop-preview p${currentPlayer}` : ''
                  }`}
                  aria-label={label}
                  disabled={!playable}
                  onMouseEnter={() => setHoverCol(c)}
                  onFocus={() => setHoverCol(c)}
                  onClick={() => {
                    if (playable) onDrop(c);
                  }}
                >
                  <span className="c4-hole">
                    {cell !== 0 && (
                      <span
                        className={`c4-disc p${cell} ${isLastMove ? 'just-dropped' : ''} ${
                          isWinCell ? 'is-winner' : ''
                        }`}
                        style={discStyle}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* PopOut Extraction Row (only visible in PopOut variant) */}
      {variant === 'popout' && (
        <div className="c4-popout-row" aria-label="Alttan taş çıkarma butonları">
          {Array.from({ length: COLS }, (_, col) => {
            const allowed = !disabled && canPopOut(board, col, currentPlayer);
            const isHintPop = hint && hint.type === 'pop' && hint.col === col;
            return (
              <button
                key={col}
                id={`c4-pop-${col}`}
                type="button"
                className={`c4-pop-btn ${allowed ? 'allowed' : ''} ${
                  isHintPop ? 'is-hint' : ''
                }`}
                disabled={!allowed}
                aria-label={`${col + 1}. sütundan kendi taşını çıkar`}
                onClick={() => onPopOut(col)}
              >
                Çıkar ↓
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
