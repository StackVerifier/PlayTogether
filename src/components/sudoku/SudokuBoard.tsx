import type { NotesGrid, SudokuGrid } from '../../sudoku/types';

interface SudokuBoardProps {
  puzzle: SudokuGrid;
  board: SudokuGrid;
  solution: SudokuGrid;
  notes: NotesGrid;
  conflicts: Set<string>;
  selected: { row: number; col: number } | null;
  hintCell: { row: number; col: number } | null;
  paused: boolean;
  onSelect: (row: number, col: number) => void;
}

export function SudokuBoard({
  puzzle,
  board,
  solution,
  notes,
  conflicts,
  selected,
  hintCell,
  paused,
  onSelect,
}: SudokuBoardProps) {
  const selectedDigit = selected ? board[selected.row][selected.col] : 0;
  const selectedBoxR = selected ? Math.floor(selected.row / 3) : -1;
  const selectedBoxC = selected ? Math.floor(selected.col / 3) : -1;

  return (
    <div className={`sudoku-board-wrap ${paused ? 'is-paused' : ''}`}>
      <div className="sudoku-grid" role="grid" aria-label="9×9 Sudoku tahtası">
        {board.map((rowValues, r) => (
          <div key={r} className="sudoku-row" role="row">
            {rowValues.map((value, c) => {
              const isGiven = puzzle[r][c] !== 0;
              const isSelected = selected?.row === r && selected?.col === c;
              const isPeer =
                !isSelected &&
                selected !== null &&
                (selected.row === r ||
                  selected.col === c ||
                  (Math.floor(r / 3) === selectedBoxR && Math.floor(c / 3) === selectedBoxC));
              const isSameDigit =
                !isSelected && selectedDigit !== 0 && value !== 0 && value === selectedDigit;
              const isWrong = value !== 0 && !isGiven && value !== solution[r][c];
              const hasConflict = conflicts.has(`${r},${c}`) || isWrong;
              const isHint = hintCell?.row === r && hintCell?.col === c;
              const cellNotes = notes[r][c];

              const classes = ['sudoku-cell'];
              if (c === 2 || c === 5) classes.push('box-right');
              if (r === 2 || r === 5) classes.push('box-bottom');
              if (isGiven) classes.push('is-given');
              else if (value !== 0) classes.push('is-user');
              if (isPeer) classes.push('is-peer');
              if (isSameDigit) classes.push('is-same');
              if (isSelected) classes.push('is-selected');
              if (hasConflict) classes.push('is-conflict');
              if (isHint) classes.push('is-hint');

              const statusText = isGiven
                ? `sabit ipucu ${value}`
                : value !== 0
                  ? hasConflict
                    ? `hatalı değer ${value}`
                    : `değer ${value}`
                  : cellNotes.length > 0
                    ? `boş, notlar ${cellNotes.join(' ')}`
                    : 'boş';

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  role="gridcell"
                  className={classes.join(' ')}
                  aria-label={`Satır ${r + 1}, Sütun ${c + 1}, ${statusText}`}
                  aria-selected={isSelected}
                  onClick={() => onSelect(r, c)}
                >
                  {paused ? null : value !== 0 ? (
                    <span className="sudoku-digit">{value}</span>
                  ) : cellNotes.length > 0 ? (
                    <span className="sudoku-notes" aria-hidden="true">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                        <span key={n} className="sudoku-note-slot">
                          {cellNotes.includes(n) ? n : ''}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {paused && (
        <div className="sudoku-pause-overlay" aria-live="polite">
          <span>Oyun Duraklatıldı</span>
        </div>
      )}
    </div>
  );
}
