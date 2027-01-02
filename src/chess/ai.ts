import {
  applyMove,
  getGameStatus,
  getLegalMoves,
  isInCheck,
  isInsufficientMaterial,
  otherColor,
  squareToAlgebraic,
  toPositionKey,
} from './engine';
import type {
  ChessDifficulty,
  ChessHint,
  ChessMove,
  ChessState,
  CoachFeedback,
  PieceType,
} from './types';

const MAT_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const MATE_SCORE = 100000;

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PST_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const PST_KNIGHT = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const PST_BISHOP = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 10, 10, 5, 0, -10],
  [-10, 5, 5, 10, 10, 5, 5, -10],
  [-10, 0, 10, 10, 10, 10, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 5, 0, 0, 0, 0, 5, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const PST_ROOK = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 0, 5, 5, 0, 0, 0],
];

const PST_QUEEN = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const PST_KING_MID = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const PST_KING_END = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

function evaluateBoard(state: ChessState): number {
  let score = 0;
  let nonKingMaterial = 0;
  let whiteKingSq: [number, number] | null = null;
  let blackKingSq: [number, number] | null = null;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = state.board[r][c];
      if (!piece) continue;
      const pstRow = piece.color === 'w' ? r : 7 - r;
      const sign = piece.color === 'w' ? 1 : -1;

      if (piece.type === 'k') {
        if (piece.color === 'w') whiteKingSq = [r, c];
        else blackKingSq = [r, c];
        continue;
      }

      nonKingMaterial += MAT_VALUE[piece.type];
      let val = MAT_VALUE[piece.type];
      switch (piece.type) {
        case 'p':
          val += PST_PAWN[pstRow][c];
          break;
        case 'n':
          val += PST_KNIGHT[pstRow][c];
          break;
        case 'b':
          val += PST_BISHOP[pstRow][c];
          break;
        case 'r':
          val += PST_ROOK[pstRow][c];
          break;
        case 'q':
          val += PST_QUEEN[pstRow][c];
          break;
      }
      score += sign * val;
    }
  }

  // Blend middlegame / endgame king tables smoothly based on remaining material
  const endgameRatio = Math.max(0, Math.min(1, 1 - nonKingMaterial / 6200));
  if (whiteKingSq) {
    const [r, c] = whiteKingSq;
    const mid = PST_KING_MID[r][c];
    const end = PST_KING_END[r][c];
    score += mid * (1 - endgameRatio) + end * endgameRatio;
  }
  if (blackKingSq) {
    const [r, c] = blackKingSq;
    const pstRow = 7 - r;
    const mid = PST_KING_MID[pstRow][c];
    const end = PST_KING_END[pstRow][c];
    score -= mid * (1 - endgameRatio) + end * endgameRatio;
  }

  return state.turn === 'w' ? score : -score;
}

function scoreMoveForOrder(move: ChessMove): number {
  let s = 0;
  if (move.captured) {
    // MVV-LVA (Most Valuable Victim - Least Valuable Attacker)
    s += 10000 + MAT_VALUE[move.captured.type] * 10 - MAT_VALUE[move.piece.type];
  }
  if (move.promotion) {
    s += 8000 + MAT_VALUE[move.promotion];
  }
  if (move.isCastle) {
    s += 500;
  }
  // Slight bonus for central destination squares
  const centerDist = Math.abs(move.to.row - 3.5) + Math.abs(move.to.col - 3.5);
  s += Math.round((7 - centerDist) * 8);
  return s;
}

function orderMoves(moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => scoreMoveForOrder(b) - scoreMoveForOrder(a));
}

function isDrawState(state: ChessState): boolean {
  if (state.halfmoveClock >= 100) return true;
  const key = toPositionKey(state.board, state.turn, state.castling, state.enPassantTarget);
  if ((state.positionCounts[key] ?? 0) >= 3) return true;
  return isInsufficientMaterial(state.board);
}

interface SearchContext {
  deadline: number;
  aborted: boolean;
  nodes: number;
}

function quiesce(
  state: ChessState,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const standPat = evaluateBoard(state);
  if (qDepth === 0) return standPat;
  if (standPat >= beta) return beta;

  let a = alpha;
  if (standPat > a) a = standPat;

  const tactical = orderMoves(
    getLegalMoves(state).filter((m) => Boolean(m.captured || m.promotion)),
  );

  for (const move of tactical) {
    const next = applyMove(state, move, { computeSan: false });
    const score = -quiesce(next, -beta, -a, qDepth - 1, ctx);
    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > a) a = score;
  }

  return a;
}

function negamax(
  state: ChessState,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  if (ply > 0 && isDrawState(state)) {
    return 0;
  }

  const legalMoves = getLegalMoves(state);
  if (legalMoves.length === 0) {
    if (isInCheck(state.board, state.turn)) {
      return -MATE_SCORE + ply;
    }
    return 0;
  }

  if (depth <= 0) {
    return quiesce(state, alpha, beta, 3, ctx);
  }

  const ordered = orderMoves(legalMoves);
  let a = alpha;
  let best = -Infinity;

  for (const move of ordered) {
    const next = applyMove(state, move, { computeSan: false });
    const score = -negamax(next, depth - 1, -beta, -a, ply + 1, ctx);
    if (ctx.aborted) return 0;
    if (score > best) {
      best = score;
    }
    if (score > a) {
      a = score;
    }
    if (a >= beta) {
      break;
    }
  }

  return best;
}

const DIFFICULTY_CONFIG: Record<ChessDifficulty, { maxDepth: number; budgetMs: number }> = {
  easy: { maxDepth: 1, budgetMs: 60 },
  medium: { maxDepth: 2, budgetMs: 120 },
  hard: { maxDepth: 3, budgetMs: 220 },
  master: { maxDepth: 4, budgetMs: 380 },
};

function searchRootMoves(
  state: ChessState,
  maxDepth: number,
  budgetMs: number,
): Array<{ move: ChessMove; score: number }> {
  const legal = orderMoves(getLegalMoves(state));
  if (legal.length === 0) return [];
  if (legal.length === 1) {
    return [{ move: legal[0], score: 0 }];
  }

  const deadline = Date.now() + budgetMs;
  let bestResults: Array<{ move: ChessMove; score: number }> = legal.map((move) => ({
    move,
    score: 0,
  }));

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const ctx: SearchContext = { deadline, aborted: false, nodes: 0 };
    const currentResults: Array<{ move: ChessMove; score: number }> = [];

    for (const entry of bestResults) {
      const next = applyMove(state, entry.move, { computeSan: false });
      const score = -negamax(next, depth - 1, -MATE_SCORE - 10, MATE_SCORE + 10, 1, ctx);
      if (ctx.aborted) {
        break;
      }
      currentResults.push({ move: entry.move, score });
      // Instant stop when a forced mate-in-1 is found
      if (score >= MATE_SCORE - 2) {
        break;
      }
    }

    if (!ctx.aborted && currentResults.length === bestResults.length) {
      currentResults.sort((a, b) => b.score - a.score);
      bestResults = currentResults;
      if (bestResults[0].score >= MATE_SCORE - 2) {
        break;
      }
    } else if (!ctx.aborted && currentResults.length > 0) {
      const bestFound = currentResults.reduce((acc, cur) => (cur.score > acc.score ? cur : acc));
      if (bestFound.score >= MATE_SCORE - 2) {
        bestResults = [
          bestFound,
          ...bestResults.filter((r) => r.move !== bestFound.move),
        ];
        break;
      }
    } else {
      break;
    }

    if (Date.now() > deadline) {
      break;
    }
  }

  return bestResults;
}

export function chooseBestMove(
  state: ChessState,
  difficulty: ChessDifficulty,
  rng: () => number = Math.random,
): ChessMove | null {
  const { maxDepth, budgetMs } = DIFFICULTY_CONFIG[difficulty];
  const ranked = searchRootMoves(state, maxDepth, budgetMs);
  if (ranked.length === 0) return null;

  if (difficulty === 'easy') {
    // Always grab an immediate mate-in-1 if spotted; otherwise add gentle beginner variance
    if (ranked[0].score >= MATE_SCORE - 2) {
      return ranked[0].move;
    }
    const jittered = ranked.map((entry) => ({
      move: entry.move,
      score: entry.score + (rng() - 0.5) * 180,
    }));
    jittered.sort((a, b) => b.score - a.score);
    return jittered[0].move;
  }

  return ranked[0].move;
}

const PIECE_NAME_ACCUSATIVE: Record<PieceType, string> = {
  p: 'piyonu',
  n: 'atı',
  b: 'fili',
  r: 'kaleyi',
  q: 'veziri',
  k: 'şahı',
};

const PIECE_NAME_NOMINATIVE: Record<PieceType, string> = {
  p: 'Piyon',
  n: 'At',
  b: 'Fil',
  r: 'Kale',
  q: 'Vezir',
  k: 'Şah',
};

export function getBestMoveHint(state: ChessState): ChessHint | null {
  const ranked = searchRootMoves(state, 3, 200);
  if (ranked.length === 0) return null;

  const { move, score } = ranked[0];
  const fromAlg = squareToAlgebraic(move.from);
  const toAlg = squareToAlgebraic(move.to);
  const next = applyMove(state, move, { computeSan: false });
  const givesCheck = isInCheck(next.board, next.turn);
  const givesMate = givesCheck && getLegalMoves(next).length === 0;
  const currentlyInCheck = isInCheck(state.board, state.turn);

  let reason = `${PIECE_NAME_NOMINATIVE[move.piece.type]} ile ${fromAlg} → ${toAlg} hamlesi konumsal üstünlük sağlar.`;

  if (givesMate) {
    reason = `Harika fırsat! ${fromAlg} → ${toAlg} hamlesiyle tek hamlede şah mat yapabilirsin.`;
  } else if (score >= MATE_SCORE - 10) {
    reason = `${fromAlg} → ${toAlg} zorunlu şah mat ağı kurar.`;
  } else if (move.promotion) {
    reason = `Piyonunu ${toAlg} karesinde terfi ettirerek büyük taş üstünlüğü elde edersin.`;
  } else if (currentlyInCheck) {
    reason = `Şah tehdidinden güvenli biçimde çıkmak için ${fromAlg} → ${toAlg} hamlesini oyna.`;
  } else if (move.isCastle === 'K') {
    reason = 'Kısa rok (O-O) yaparak şahını güvene al ve kaleni oyuna sok.';
  } else if (move.isCastle === 'Q') {
    reason = 'Uzun rok (O-O-O) yaparak şahını koru ve kaleni merkeze bağla.';
  } else if (move.captured) {
    const victim = PIECE_NAME_ACCUSATIVE[move.captured.type];
    reason = `${fromAlg} → ${toAlg} ile rakibin ${victim} alarak taş kazancı sağlayabilirsin${givesCheck ? ' (aynı zamanda şah çekiyor!).' : '.'}`;
  } else if (givesCheck) {
    reason = `${fromAlg} → ${toAlg} hamlesi şah çekerek rakibi savunmaya zorlar.`;
  } else if (
    (move.to.row === 3 || move.to.row === 4) &&
    (move.to.col === 3 || move.to.col === 4)
  ) {
    reason = `Merkezi kontrol etmek için ${PIECE_NAME_NOMINATIVE[move.piece.type]} taşını ${toAlg} karesine geliştir.`;
  } else if (
    otherColor(state.turn) === 'b' &&
    state.fullmoveNumber <= 8 &&
    (move.piece.type === 'n' || move.piece.type === 'b')
  ) {
    reason = `Açılışta ${PIECE_NAME_NOMINATIVE[move.piece.type]} taşını ${toAlg} karesine geliştirerek aktif oyun kur.`;
  }

  return { move, reason };
}

export function chooseLearningAiMove(
  state: ChessState,
  level: 1 | 2,
  rng: () => number = Math.random,
): ChessMove | null {
  const budgetMs = level === 1 ? 60 : 70;
  const jitter = level === 1 ? 240 : 110;
  const ranked = searchRootMoves(state, 1, budgetMs);
  if (ranked.length === 0) return null;

  if (level === 2 && ranked[0].score >= MATE_SCORE - 2) {
    return ranked[0].move;
  }

  const jittered = ranked.map((entry) => ({
    move: entry.move,
    score: entry.score + (rng() - 0.5) * jitter,
  }));
  jittered.sort((a, b) => b.score - a.score);
  return jittered[0].move;
}

function sameMoveKey(a: ChessMove, b: ChessMove): boolean {
  return (
    a.from.row === b.from.row &&
    a.from.col === b.from.col &&
    a.to.row === b.to.row &&
    a.to.col === b.to.col &&
    (a.promotion ?? '') === (b.promotion ?? '')
  );
}

export function analyzeLearningMove(prevState: ChessState, move: ChessMove): CoachFeedback {
  const nextState = applyMove(prevState, move, { computeSan: true });
  const nextStatus = getGameStatus(nextState);
  const fromAlg = squareToAlgebraic(move.from);
  const toAlg = squareToAlgebraic(move.to);
  const pieceName = PIECE_NAME_NOMINATIVE[move.piece.type];

  if (nextStatus === 'checkmate') {
    return {
      grade: 'brilliant',
      title: 'Şah Mat! Mükemmel Hamle!',
      message: `${pieceName} ile ${fromAlg} → ${toAlg} oynayarak oyunu tek hamlede bitirdin.`,
      tip: 'Şahın kaçış karelerini kapatıp rakibe savunma şansı bırakmadın.',
    };
  }

  const ranked = searchRootMoves(prevState, 2, 80);
  if (ranked.length === 0) {
    return {
      grade: 'good',
      title: 'Sağlam Hamle',
      message: `${pieceName} ile ${fromAlg} → ${toAlg} hamlesi oynandı.`,
    };
  }

  const bestEntry = ranked[0];
  const playedEntry = ranked.find((entry) => sameMoveKey(entry.move, move));
  const bestFromAlg = squareToAlgebraic(bestEntry.move.from);
  const bestToAlg = squareToAlgebraic(bestEntry.move.to);

  let delta = 0;
  if (playedEntry) {
    delta = bestEntry.score - playedEntry.score;
  } else {
    // Fallback if move wasn't in ranked list (e.g., partial abort edge case)
    const fallbackCtx: SearchContext = {
      deadline: Date.now() + 40,
      aborted: false,
      nodes: 0,
    };
    const playedScore = -negamax(nextState, 1, -MATE_SCORE - 10, MATE_SCORE + 10, 1, fallbackCtx);
    delta = fallbackCtx.aborted ? 0 : bestEntry.score - playedScore;
  }

  const givesCheck = isInCheck(nextState.board, nextState.turn);
  const sameAsBest = sameMoveKey(bestEntry.move, move);

  if (delta > 230 && !sameAsBest) {
    return {
      grade: 'blunder',
      title: 'Dikkat! Büyük Fırsat / Taş Kaybı',
      message: `${fromAlg} → ${toAlg} hamlesinden sonra rakip ciddi bir üstünlük yakalayabilir.`,
      tip: `Daha güvenli bir seçenek olarak ${bestFromAlg} → ${bestToAlg} hamlesini incele.`,
      suggestedMove: { from: bestEntry.move.from, to: bestEntry.move.to },
      canUndoRetry: true,
    };
  }

  if (delta > 95 && !sameAsBest) {
    return {
      grade: 'inaccuracy',
      title: 'Daha İyisi Vardı',
      message: `${fromAlg} → ${toAlg} yasal bir hamle ancak daha aktif bir seçenek bulunuyor.`,
      tip: `Koç önerisi: ${bestFromAlg} → ${bestToAlg} hamlesi konumunu daha çok güçlendirir.`,
      suggestedMove: { from: bestEntry.move.from, to: bestEntry.move.to },
      canUndoRetry: true,
    };
  }

  if (
    delta <= 40 &&
    (Boolean(move.captured) || Boolean(move.isCastle) || Boolean(move.promotion) || givesCheck)
  ) {
    let reason = `${fromAlg} → ${toAlg} çok güçlü bir hamle.`;
    if (move.promotion) {
      reason = `Piyonunu ${toAlg} karesinde terfi ettirerek büyük güç kazandın!`;
    } else if (move.isCastle === 'K' || move.isCastle === 'Q') {
      reason = 'Rok yaparak şahını güvene aldın ve kaleni oyuna soktun!';
    } else if (move.captured) {
      reason = `${PIECE_NAME_ACCUSATIVE[move.captured.type]} alarak materyal üstünlüğü kazandın${givesCheck ? ' ve şah çektin!' : '.'}`;
    } else if (givesCheck) {
      reason = `${fromAlg} → ${toAlg} ile şah çekerek rakibi savunmaya zorladın!`;
    }
    return {
      grade: 'brilliant',
      title: 'Harika Hamle!',
      message: reason,
      tip: 'İnisiyatifi elinde tutmaya devam et.',
    };
  }

  let goodMessage = `${pieceName} ile ${fromAlg} → ${toAlg} dengeli ve güvenli bir hamle.`;
  if (move.isCastle) {
    goodMessage = 'Rok ile şahını korudun ve kalelerini aktif hale getirdin.';
  } else if (givesCheck) {
    goodMessage = `${fromAlg} → ${toAlg} hamlesi rakip şaha baskı kurdu.`;
  } else if (
    (move.to.row === 3 || move.to.row === 4) &&
    (move.to.col === 3 || move.to.col === 4)
  ) {
    goodMessage = `Merkezi kontrol ederek (${toAlg}) taşlarına daha geniş hareket alanı açtın.`;
  } else if (move.piece.type === 'n' || move.piece.type === 'b') {
    goodMessage = `${pieceName} taşını ${toAlg} karesine geliştirerek oyuna aktif katkı sağladın.`;
  }

  return {
    grade: 'good',
    title: 'İyi Hamle',
    message: goodMessage,
    tip: 'Bir sonraki hamleden önce rakibin yanıtını ve korumasız taşları gözden geçir.',
  };
}
