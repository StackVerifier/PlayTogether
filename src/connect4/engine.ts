import {
  COLS,
  CONNECT_N,
  ROWS,
  type CellValue,
  type Connect4Grid,
  type Connect4WinInfo,
  type PlayerId,
} from './types';

export function otherPlayer(player: PlayerId): PlayerId {
  return player === 1 ? 2 : 1;
}

export function createEmptyBoard(): Connect4Grid {
  return Array.from({ length: ROWS }, () => Array<CellValue>(COLS).fill(0));
}

export function cloneBoard(board: Connect4Grid): Connect4Grid {
  return board.map((row) => row.slice());
}

export function getDropRow(board: Connect4Grid, col: number): number {
  if (col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

export function getValidDropCols(board: Connect4Grid): number[] {
  const cols: number[] = [];
  for (let c = 0; c < COLS; c += 1) {
    if (board[0][c] === 0) cols.push(c);
  }
  return cols;
}

export function canPopOut(board: Connect4Grid, col: number, player: PlayerId): boolean {
  if (col < 0 || col >= COLS) return false;
  return board[ROWS - 1][col] === player;
}

export function getValidPopCols(board: Connect4Grid, player: PlayerId): number[] {
  const cols: number[] = [];
  for (let c = 0; c < COLS; c += 1) {
    if (board[ROWS - 1][c] === player) cols.push(c);
  }
  return cols;
}

export function applyDrop(
  board: Connect4Grid,
  col: number,
  player: PlayerId,
): { board: Connect4Grid; row: number } | null {
  const row = getDropRow(board, col);
  if (row === -1) return null;
  const next = cloneBoard(board);
  next[row][col] = player;
  return { board: next, row };
}

export function applyPopOut(
  board: Connect4Grid,
  col: number,
  player: PlayerId,
): { board: Connect4Grid } | null {
  if (!canPopOut(board, col, player)) return null;
  const next = cloneBoard(board);
  for (let r = ROWS - 1; r > 0; r -= 1) {
    next[r][col] = next[r - 1][col];
  }
  next[0][col] = 0;
  return { board: next };
}

const DIRECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1],  // horizontal
  [1, 0],  // vertical
  [1, 1],  // diagonal down-right
  [-1, 1], // diagonal up-right
];

function collectWinningCellsForPlayer(
  board: Connect4Grid,
  player: PlayerId,
): Array<[number, number]> {
  const marked = new Set<string>();
  const cells: Array<[number, number]> = [];

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (board[r][c] !== player) continue;
      for (const [dr, dc] of DIRECTIONS) {
        // Only start from the beginning of a run to avoid redundant sub-checks
        const pr = r - dr;
        const pc = c - dc;
        if (pr >= 0 && pr < ROWS && pc >= 0 && pc < COLS && board[pr][pc] === player) {
          continue;
        }
        const run: Array<[number, number]> = [];
        let cr = r;
        let cc = c;
        while (cr >= 0 && cr < ROWS && cc >= 0 && cc < COLS && board[cr][cc] === player) {
          run.push([cr, cc]);
          cr += dr;
          cc += dc;
        }
        if (run.length >= CONNECT_N) {
          for (const [wr, wc] of run) {
            const key = `${wr},${wc}`;
            if (!marked.has(key)) {
              marked.add(key);
              cells.push([wr, wc]);
            }
          }
        }
      }
    }
  }

  return cells;
}

/**
 * Checks for 4-in-a-row wins. If both players win simultaneously after a PopOut
 * extraction, prefers `preferredWinner` (the player who executed the move).
 */
export function findWinningLine(
  board: Connect4Grid,
  preferredWinner?: PlayerId,
): Connect4WinInfo | null {
  const order: PlayerId[] =
    preferredWinner === 2 ? [2, 1] : [1, 2];

  for (const player of order) {
    const cells = collectWinningCellsForPlayer(board, player);
    if (cells.length > 0) {
      return { winner: player, cells };
    }
  }
  return null;
}

export function isBoardFull(board: Connect4Grid): boolean {
  for (let c = 0; c < COLS; c += 1) {
    if (board[0][c] === 0) return false;
  }
  return true;
}

export function countMoves(board: Connect4Grid): number {
  let count = 0;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (board[r][c] !== 0) count += 1;
    }
  }
  return count;
}

export function detectImmediateWinningCols(
  board: Connect4Grid,
  player: PlayerId,
): number[] {
  const wins: number[] = [];
  for (const col of getValidDropCols(board)) {
    const res = applyDrop(board, col, player);
    if (res && findWinningLine(res.board, player)?.winner === player) {
      wins.push(col);
    }
  }
  return wins;
}

/**
 * True if dropping in `col` creates an immediate winning spot directly above
 * for `opponent` on the very next turn (one of the most common tactical blunders).
 */
export function isGivingOpponentWinAbove(
  board: Connect4Grid,
  col: number,
  opponent: PlayerId,
): boolean {
  const player = otherPlayer(opponent);
  const res = applyDrop(board, col, player);
  if (!res) return false;
  if (findWinningLine(res.board, player)?.winner === player) return false;
  const oppReply = applyDrop(res.board, col, opponent);
  if (!oppReply) return false;
  return findWinningLine(oppReply.board, opponent)?.winner === opponent;
}
