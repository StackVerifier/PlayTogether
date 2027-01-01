import {
  applyDrop,
  applyPopOut,
  countMoves,
  detectImmediateWinningCols,
  findWinningLine,
  getValidDropCols,
  getValidPopCols,
  isBoardFull,
  isGivingOpponentWinAbove,
  otherPlayer,
} from './engine';
import {
  COLS,
  ROWS,
  type Connect4Difficulty,
  type Connect4Grid,
  type Connect4Hint,
  type Connect4Variant,
  type PlayerId,
} from './types';

export interface Connect4Action {
  type: 'drop' | 'pop';
  col: number;
}

// Center-first move ordering dramatically boosts alpha-beta cutoffs
// (aligns with Allen & Allis 1988 theorem: center column is strongest).
const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];
const WIN_SCORE = 100_000;
const MAX_TT_ENTRIES = 60_000;

interface TTEntry {
  depth: number;
  score: number;
  flag: 'exact' | 'lower' | 'upper';
}

function boardKey(board: Connect4Grid, player: PlayerId, variant: Connect4Variant): string {
  let key = `${player}${variant === 'popout' ? 'p' : 'c'}`;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      key += board[r][c];
    }
  }
  return key;
}

function scoreWindow(
  a: number,
  b: number,
  c: number,
  d: number,
  player: PlayerId,
  opp: PlayerId,
): number {
  let selfCount = 0;
  let oppCount = 0;
  if (a === player) selfCount += 1;
  else if (a === opp) oppCount += 1;
  if (b === player) selfCount += 1;
  else if (b === opp) oppCount += 1;
  if (c === player) selfCount += 1;
  else if (c === opp) oppCount += 1;
  if (d === player) selfCount += 1;
  else if (d === opp) oppCount += 1;

  if (selfCount > 0 && oppCount > 0) return 0;
  if (selfCount === 3) return 18;
  if (selfCount === 2) return 4;
  if (selfCount === 1) return 1;
  if (oppCount === 3) return -22;
  if (oppCount === 2) return -4;
  if (oppCount === 1) return -1;
  return 0;
}

function evaluateBoard(board: Connect4Grid, player: PlayerId): number {
  const opp = otherPlayer(player);
  let score = 0;

  // Center control heuristic
  for (let r = 0; r < ROWS; r += 1) {
    if (board[r][3] === player) score += 5;
    else if (board[r][3] === opp) score -= 5;
    if (board[r][2] === player) score += 2;
    else if (board[r][2] === opp) score -= 2;
    if (board[r][4] === player) score += 2;
    else if (board[r][4] === opp) score -= 2;
  }

  // Horizontal windows
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c <= COLS - 4; c += 1) {
      score += scoreWindow(
        board[r][c],
        board[r][c + 1],
        board[r][c + 2],
        board[r][c + 3],
        player,
        opp,
      );
    }
  }

  // Vertical windows
  for (let r = 0; r <= ROWS - 4; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      score += scoreWindow(
        board[r][c],
        board[r + 1][c],
        board[r + 2][c],
        board[r + 3][c],
        player,
        opp,
      );
    }
  }

  // Diagonal down-right windows
  for (let r = 0; r <= ROWS - 4; r += 1) {
    for (let c = 0; c <= COLS - 4; c += 1) {
      score += scoreWindow(
        board[r][c],
        board[r + 1][c + 1],
        board[r + 2][c + 2],
        board[r + 3][c + 3],
        player,
        opp,
      );
    }
  }

  // Diagonal up-right windows
  for (let r = 3; r < ROWS; r += 1) {
    for (let c = 0; c <= COLS - 4; c += 1) {
      score += scoreWindow(
        board[r][c],
        board[r - 1][c + 1],
        board[r - 2][c + 2],
        board[r - 3][c + 3],
        player,
        opp,
      );
    }
  }

  return score;
}

function listOrderedActions(
  board: Connect4Grid,
  player: PlayerId,
  variant: Connect4Variant,
): Connect4Action[] {
  const actions: Connect4Action[] = [];
  const dropCols = new Set(getValidDropCols(board));
  for (const col of COL_ORDER) {
    if (dropCols.has(col)) actions.push({ type: 'drop', col });
  }
  if (variant === 'popout') {
    const popCols = new Set(getValidPopCols(board, player));
    for (const col of COL_ORDER) {
      if (popCols.has(col)) actions.push({ type: 'pop', col });
    }
  }
  return actions;
}

function applyAction(
  board: Connect4Grid,
  action: Connect4Action,
  player: PlayerId,
): Connect4Grid | null {
  if (action.type === 'drop') {
    return applyDrop(board, action.col, player)?.board ?? null;
  }
  return applyPopOut(board, action.col, player)?.board ?? null;
}

function negamax(
  board: Connect4Grid,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  player: PlayerId,
  variant: Connect4Variant,
  tt: Map<string, TTEntry>,
): number {
  const key = boardKey(board, player, variant);
  const cached = tt.get(key);
  if (cached && cached.depth >= depth) {
    if (cached.flag === 'exact') return cached.score;
    if (cached.flag === 'lower' && cached.score > alpha) alpha = cached.score;
    else if (cached.flag === 'upper' && cached.score < beta) beta = cached.score;
    if (alpha >= beta) return cached.score;
  }

  const actions = listOrderedActions(board, player, variant);
  if (actions.length === 0 || (variant === 'classic' && isBoardFull(board))) {
    return 0;
  }

  // Immediate winning check for speed & tactical precision
  for (const act of actions) {
    const next = applyAction(board, act, player);
    if (!next) continue;
    const win = findWinningLine(next, player);
    if (win?.winner === player) {
      return WIN_SCORE - ply;
    }
  }

  if (depth === 0) {
    return evaluateBoard(board, player);
  }

  const origAlpha = alpha;
  let best = Number.NEGATIVE_INFINITY;
  const opp = otherPlayer(player);

  for (const act of actions) {
    const next = applyAction(board, act, player);
    if (!next) continue;
    const win = findWinningLine(next, player);
    let score: number;
    if (win) {
      score = win.winner === player ? WIN_SCORE - ply : -(WIN_SCORE - ply);
    } else {
      score = -negamax(next, depth - 1, ply + 1, -beta, -alpha, opp, variant, tt);
    }
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }

  if (tt.size < MAX_TT_ENTRIES) {
    const flag: TTEntry['flag'] =
      best <= origAlpha ? 'upper' : best >= beta ? 'lower' : 'exact';
    tt.set(key, { depth, score: best, flag });
  }

  return best;
}

const DEPTH_BY_DIFFICULTY: Record<Connect4Difficulty, number> = {
  easy: 2,
  medium: 4,
  hard: 5,
  master: 6,
};

export function rankActions(
  board: Connect4Grid,
  player: PlayerId,
  difficulty: Connect4Difficulty,
  variant: Connect4Variant = 'classic',
): Array<{ action: Connect4Action; score: number }> {
  const depth = variant === 'popout' ? Math.min(4, DEPTH_BY_DIFFICULTY[difficulty]) : DEPTH_BY_DIFFICULTY[difficulty];
  const actions = listOrderedActions(board, player, variant);
  const tt = new Map<string, TTEntry>();
  const opp = otherPlayer(player);
  const scored: Array<{ action: Connect4Action; score: number }> = [];

  for (const action of actions) {
    const next = applyAction(board, action, player);
    if (!next) continue;
    const win = findWinningLine(next, player);
    let score: number;
    if (win?.winner === player) {
      score = WIN_SCORE;
    } else if (win?.winner === opp) {
      score = -WIN_SCORE;
    } else {
      score = -negamax(
        next,
        Math.max(0, depth - 1),
        1,
        Number.NEGATIVE_INFINITY,
        Number.POSITIVE_INFINITY,
        opp,
        variant,
        tt,
      );
    }
    scored.push({ action, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Chooses the best move for the given difficulty using Negamax + alpha-beta pruning.
 * Always starts in the center column (col 3) on an empty board at hard/master levels.
 */
export function chooseBestMove(
  board: Connect4Grid,
  player: PlayerId,
  difficulty: Connect4Difficulty,
  variant: Connect4Variant = 'classic',
  rng: () => number = Math.random,
): Connect4Action {
  if (countMoves(board) === 0 && (difficulty === 'hard' || difficulty === 'master')) {
    return { type: 'drop', col: 3 };
  }

  const ranked = rankActions(board, player, difficulty, variant);
  if (ranked.length === 0) return { type: 'drop', col: 3 };

  if (difficulty === 'easy' && ranked.length > 1) {
    // Take immediate win 70% of the time, otherwise allow occasional natural slip
    if (ranked[0].score >= WIN_SCORE - 5 && rng() < 0.7) {
      return ranked[0].action;
    }
    if (rng() < 0.35) {
      const idx = Math.min(ranked.length - 1, 1 + Math.floor(rng() * Math.min(2, ranked.length - 1)));
      return ranked[idx].action;
    }
  }

  return ranked[0].action;
}

/**
 * Explains the strongest logical move in clear Turkish.
 */
export function getBestMoveHint(
  board: Connect4Grid,
  player: PlayerId,
  variant: Connect4Variant = 'classic',
): Connect4Hint | null {
  const opp = otherPlayer(player);

  // 1. Empty board opening theorem (Allen & Allis 1988)
  if (countMoves(board) === 0) {
    return {
      col: 3,
      type: 'drop',
      title: 'Merkez Sütun Açılışı',
      explanation:
        '4. sütun (merkez), matematiksel olarak (Allen & Allis, 1988) ilk oyuncuya en fazla yatay, dikey ve çapraz bağlantı olanağı sunar.',
    };
  }

  // 2. Immediate drop win
  const immediateWins = detectImmediateWinningCols(board, player);
  if (immediateWins.length > 0) {
    const col = immediateWins[0];
    return {
      col,
      type: 'drop',
      title: 'Kazandıran Hamle',
      explanation: `${col + 1}. sütuna taş bırakarak 4’lü dizilimi tamamlayıp hemen kazanabilirsin!`,
    };
  }

  // 3. Immediate PopOut win
  if (variant === 'popout') {
    for (const col of getValidPopCols(board, player)) {
      const popped = applyPopOut(board, col, player);
      if (popped && findWinningLine(popped.board, player)?.winner === player) {
        return {
          col,
          type: 'pop',
          title: 'PopOut Galibiyeti',
          explanation: `${col + 1}. sütunun en altındaki kendi taşını çıkararak taşları kaydırıp 4’lü yapabilirsin!`,
        };
      }
    }
  }

  // 4. Immediate block against opponent's drop win
  const oppWins = detectImmediateWinningCols(board, opp);
  if (oppWins.length > 0) {
    const col = oppWins[0];
    return {
      col,
      type: 'drop',
      title: 'Zorunlu Savunma',
      explanation: `Rakip bir sonraki hamlede ${col + 1}. sütundan 4’lü yapabilir; önce orayı kapatmalısın.`,
    };
  }

  // 5. Double-threat (Fork) check
  for (const col of COL_ORDER) {
    const drop = applyDrop(board, col, player);
    if (!drop) continue;
    if (isGivingOpponentWinAbove(board, col, opp)) continue;
    const nextWins = detectImmediateWinningCols(drop.board, player);
    if (nextWins.length >= 2) {
      return {
        col,
        type: 'drop',
        title: 'Çifte Tehdit (Tuzak)',
        explanation: `${col + 1}. sütuna oynayarak aynı anda ${nextWins.length} farklı kazanma karesi açabilirsin! Rakip yalnızca birini kapatabilir.`,
      };
    }
  }

  // 6. Negamax engine suggestion
  const ranked = rankActions(board, player, 'hard', variant);
  if (ranked.length === 0) return null;
  const best = ranked[0].action;

  if (best.type === 'pop') {
    return {
      col: best.col,
      type: 'pop',
      title: 'Taktik PopOut Hamlesi',
      explanation: `${best.col + 1}. sütunun altındaki taşını çıkarmak tahtadaki dengeyi lehine çeviriyor.`,
    };
  }

  const avoidsTrap = ranked.some(
    (item) => item.action.type === 'drop' && isGivingOpponentWinAbove(board, item.action.col, opp),
  );

  return {
    col: best.col,
    type: 'drop',
    title: best.col === 3 ? 'Merkez Kontrolü' : 'En Güçlü Hamle',
    explanation: avoidsTrap
      ? `${best.col + 1}. sütuna oyna; rakibe üst karede ücretsiz galibiyet vermeden pozisyonunu güçlendirir.`
      : `${best.col + 1}. sütun hem tehdit oluşturmak hem de rakibin hatlarını daraltmak için en dengeli seçim.`,
  };
}
