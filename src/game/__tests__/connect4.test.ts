import { describe, expect, it } from 'vitest';
import { chooseBestMove, getBestMoveHint } from '../../connect4/ai';
import {
  applyDrop,
  applyPopOut,
  canPopOut,
  createEmptyBoard,
  detectImmediateWinningCols,
  findWinningLine,
  getDropRow,
  isBoardFull,
  isGivingOpponentWinAbove,
} from '../../connect4/engine';
import { CONNECT4_PUZZLES } from '../../connect4/puzzles';
import { COLS, ROWS } from '../../connect4/types';

describe('4 Taş (Connect Four) engine, Negamax AI, PopOut & tactical puzzles', () => {
  it('handles gravity drops, full columns, and horizontal/vertical/diagonal win detection', () => {
    let board = createEmptyBoard();
    expect(getDropRow(board, 3)).toBe(ROWS - 1);

    // Fill column 0 to test full column rejection
    for (let i = 0; i < ROWS; i += 1) {
      const res = applyDrop(board, 0, i % 2 === 0 ? 1 : 2);
      expect(res).not.toBeNull();
      board = res!.board;
    }
    expect(getDropRow(board, 0)).toBe(-1);
    expect(applyDrop(board, 0, 1)).toBeNull();

    // Horizontal win for player 1
    let hBoard = createEmptyBoard();
    for (const c of [1, 2, 3, 4]) {
      hBoard = applyDrop(hBoard, c, 1)!.board;
    }
    const hWin = findWinningLine(hBoard);
    expect(hWin?.winner).toBe(1);
    expect(hWin?.cells).toHaveLength(4);

    // Vertical win for player 2
    let vBoard = createEmptyBoard();
    for (let i = 0; i < 4; i += 1) {
      vBoard = applyDrop(vBoard, 5, 2)!.board;
    }
    expect(findWinningLine(vBoard)?.winner).toBe(2);

    // Diagonal up-right win for player 1: (5,0)-(4,1)-(3,2)-(2,3)
    let dBoard = createEmptyBoard();
    dBoard = applyDrop(dBoard, 0, 1)!.board;
    dBoard = applyDrop(dBoard, 1, 2)!.board;
    dBoard = applyDrop(dBoard, 1, 1)!.board;
    dBoard = applyDrop(dBoard, 2, 2)!.board;
    dBoard = applyDrop(dBoard, 2, 2)!.board;
    dBoard = applyDrop(dBoard, 2, 1)!.board;
    dBoard = applyDrop(dBoard, 3, 2)!.board;
    dBoard = applyDrop(dBoard, 3, 2)!.board;
    dBoard = applyDrop(dBoard, 3, 2)!.board;
    dBoard = applyDrop(dBoard, 3, 1)!.board;
    expect(findWinningLine(dBoard)?.winner).toBe(1);
    expect(isBoardFull(dBoard)).toBe(false);
  });

  it('supports PopOut extraction, shifting discs down and honoring active-player priority', () => {
    const board = createEmptyBoard();
    board[5] = [2, 1, 2, 1, 2, 0, 0];
    board[4] = [1, 1, 1, 2, 0, 0, 0];
    board[3] = [0, 0, 0, 1, 0, 0, 0];

    expect(canPopOut(board, 3, 1)).toBe(true);
    expect(canPopOut(board, 3, 2)).toBe(false);
    expect(canPopOut(board, 5, 1)).toBe(false);
    expect(applyPopOut(board, 3, 2)).toBeNull();

    const popped = applyPopOut(board, 3, 1)!;
    expect(popped.board[5][3]).toBe(2);
    expect(popped.board[4][3]).toBe(1);
    expect(popped.board[3][3]).toBe(0);
    expect(findWinningLine(popped.board, 1)?.winner).toBe(1);

    // Simultaneous win favors the active player who executed the pop
    const sim = createEmptyBoard();
    sim[5] = [2, 2, 2, 1, 0, 0, 0];
    sim[4] = [1, 1, 1, 2, 0, 0, 0];
    sim[3] = [0, 0, 0, 1, 0, 0, 0];
    const simPop = applyPopOut(sim, 3, 1)!;
    expect(findWinningLine(simPop.board, 1)?.winner).toBe(1);
  });

  it('Negamax AI opens center column, takes immediate wins, and blocks immediate losses', () => {
    const empty = createEmptyBoard();
    expect(chooseBestMove(empty, 1, 'master', 'classic')).toEqual({ type: 'drop', col: 3 });
    expect(getBestMoveHint(empty, 1, 'classic')?.col).toBe(3);

    // Immediate winning move for player 2
    const winBoard = createEmptyBoard();
    winBoard[5] = [2, 2, 2, 0, 1, 1, 0];
    expect(chooseBestMove(winBoard, 2, 'medium', 'classic')).toEqual({ type: 'drop', col: 3 });

    // Immediate block for player 2 against player 1
    const blockBoard = createEmptyBoard();
    blockBoard[5] = [1, 1, 1, 0, 2, 0, 0];
    expect(chooseBestMove(blockBoard, 2, 'hard', 'classic')).toEqual({ type: 'drop', col: 3 });

    // Detects giving opponent an immediate win directly above
    const trapBoard = createEmptyBoard();
    trapBoard[5] = [0, 0, 2, 1, 1, 1, 0];
    trapBoard[4] = [0, 0, 2, 2, 2, 0, 0];
    expect(isGivingOpponentWinAbove(trapBoard, 1, 2)).toBe(true);
    expect(detectImmediateWinningCols(trapBoard, 1)).toEqual([6]);
  });

  it('validates all 8 tactical puzzles (dimensions, gravity, unique un-won start, working solution)', () => {
    expect(CONNECT4_PUZZLES).toHaveLength(8);

    for (const p of CONNECT4_PUZZLES) {
      expect(p.board).toHaveLength(ROWS);
      for (const row of p.board) {
        expect(row).toHaveLength(COLS);
      }

      // Gravity check: no floating discs above an empty cell
      for (let c = 0; c < COLS; c += 1) {
        let seenEmptyAbove = false;
        for (let r = ROWS - 1; r >= 0; r -= 1) {
          if (p.board[r][c] === 0) seenEmptyAbove = true;
          else expect(seenEmptyAbove).toBe(false);
        }
      }

      // Starting position must not already be won
      expect(findWinningLine(p.board)).toBeNull();
      expect(p.solutionCols.length).toBeGreaterThan(0);

      for (const col of p.solutionCols) {
        const type = p.solutionType ?? 'drop';
        if (type === 'pop') {
          const popped = applyPopOut(p.board, col, p.playerToMove);
          expect(popped).not.toBeNull();
          expect(findWinningLine(popped!.board, p.playerToMove)?.winner).toBe(p.playerToMove);
        } else {
          const dropped = applyDrop(p.board, col, p.playerToMove);
          expect(dropped).not.toBeNull();
          const win = findWinningLine(dropped!.board, p.playerToMove);
          const opp = p.playerToMove === 1 ? 2 : 1;
          const hadThreat = detectImmediateWinningCols(p.board, opp);
          const nextForks = detectImmediateWinningCols(dropped!.board, p.playerToMove);

          // Valid tactical solution must either win immediately, block an opponent win, or create a fork (>=2 threats)
          const isValidTactic =
            win?.winner === p.playerToMove ||
            (hadThreat.length > 0 && hadThreat.includes(col)) ||
            nextForks.length >= 2;
          expect(isValidTactic).toBe(true);
        }
      }
    }
  });
});
