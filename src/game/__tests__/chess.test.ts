import { describe, expect, it, vi } from 'vitest';
import {
  analyzeLearningMove,
  chooseBestMove,
  chooseLearningAiMove,
  getBestMoveHint,
} from '../../chess/ai';
import {
  algebraicToSquare,
  applyMove,
  createInitialState,
  getCapturedAndMaterial,
  getGameStatus,
  getLegalMoves,
  getLegalMovesFrom,
  isInCheck,
  isInsufficientMaterial,
  isSquareAttacked,
  parseFen,
  squareToAlgebraic,
} from '../../chess/engine';
import { CHESS_LEARNING_MATCHES, getMoveMatchingAlg } from '../../chess/lessons';
import { CHESS_PUZZLES } from '../../chess/puzzles';
import { CHESS_STORAGE_KEY, loadChessStats } from '../../chess/storage';
import type { ChessState, PromotionPiece } from '../../chess/types';

function playAlg(
  state: ChessState,
  from: string,
  to: string,
  promotion?: PromotionPiece,
): ChessState {
  const f = algebraicToSquare(from);
  const t = algebraicToSquare(to);
  const legal = getLegalMovesFrom(state, f.row, f.col);
  const move = legal.find(
    (m) => m.to.row === t.row && m.to.col === t.col && (!promotion || m.promotion === promotion),
  );
  expect(move, `Expected legal move ${from}->${to}${promotion ?? ''}`).toBeDefined();
  return applyMove(state, move!);
}

describe('Satranç FIDE engine, AI, and puzzles', () => {
  it('starts with exactly 20 legal moves and playing status', () => {
    const state = createInitialState();
    expect(getLegalMoves(state)).toHaveLength(20);
    expect(getGameStatus(state)).toBe('playing');
    const mat = getCapturedAndMaterial(state);
    expect(mat.capturedByWhite).toEqual([]);
    expect(mat.capturedByBlack).toEqual([]);
    expect(mat.whiteAdvantage).toBe(0);
  });

  it("detects Fool's Mate checkmate with # in SAN", () => {
    let state = createInitialState();
    state = playAlg(state, 'f2', 'f3');
    state = playAlg(state, 'e7', 'e5');
    state = playAlg(state, 'g2', 'g4');
    state = playAlg(state, 'd8', 'h4');

    expect(getGameStatus(state)).toBe('checkmate');
    expect(isInCheck(state.board, 'w')).toBe(true);
    expect(state.lastMove?.san).toMatch(/#$/);
  });

  it('detects stalemate accurately', () => {
    const state = parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(isInCheck(state.board, 'b')).toBe(false);
    expect(getLegalMoves(state)).toHaveLength(0);
    expect(getGameStatus(state)).toBe('stalemate');
  });

  it('supports kingside and queenside castling and blocks illegal castling', () => {
    const clear = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const wMoves = getLegalMovesFrom(clear, 7, 4);
    expect(wMoves.some((m) => m.isCastle === 'K' && squareToAlgebraic(m.to) === 'g1')).toBe(true);
    expect(wMoves.some((m) => m.isCastle === 'Q' && squareToAlgebraic(m.to) === 'c1')).toBe(true);

    const afterK = playAlg(clear, 'e1', 'g1');
    expect(afterK.board[7][6]?.type).toBe('k');
    expect(afterK.board[7][5]?.type).toBe('r');
    expect(afterK.lastMove?.san).toBe('O-O');
    expect(afterK.castling.wK).toBe(false);
    expect(afterK.castling.wQ).toBe(false);

    const afterQ = playAlg(clear, 'e1', 'c1');
    expect(afterQ.board[7][2]?.type).toBe('k');
    expect(afterQ.board[7][3]?.type).toBe('r');
    expect(afterQ.lastMove?.san).toBe('O-O-O');

    // Blocked when king is in check
    const inCheck = parseFen('4r3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(getLegalMovesFrom(inCheck, 7, 4).some((m) => Boolean(m.isCastle))).toBe(false);

    // Blocked when king passes through attacked square (f1 attacked by rook on f8)
    const passAttack = parseFen('5r2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    const paMoves = getLegalMovesFrom(passAttack, 7, 4);
    expect(paMoves.some((m) => m.isCastle === 'K')).toBe(false);
    expect(paMoves.some((m) => m.isCastle === 'Q')).toBe(true);

    // Castling right cleared when corner rook is captured
    const captureRook = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const afterRookCap = playAlg(captureRook, 'h1', 'h8');
    expect(afterRookCap.castling.bK).toBe(false);
    expect(afterRookCap.castling.wK).toBe(false);
    expect(afterRookCap.castling.bQ).toBe(true);
  });

  it('handles en passant capture and horizontal-pin legality', () => {
    const ep = parseFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const afterEp = playAlg(ep, 'e5', 'd6');
    expect(afterEp.board[3][3]).toBeNull(); // captured pawn on d5 removed
    expect(afterEp.board[2][3]?.type).toBe('p');
    expect(afterEp.lastMove?.isEnPassant).toBe(true);

    // Horizontal pin: capturing en passant exposes White king on e5 to Black rook on a5
    const pinnedEp = parseFen('4k3/8/8/r2pPK2/8/8/8/8 w - d6 0 1');
    const pinnedMoves = getLegalMovesFrom(pinnedEp, 3, 4);
    expect(pinnedMoves.some((m) => m.isEnPassant)).toBe(false);
  });

  it('generates all 4 promotion moves and supports underpromotion to knight', () => {
    const promo = parseFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const moves = getLegalMovesFrom(promo, 1, 0).filter((m) => m.to.row === 0 && m.to.col === 0);
    expect(moves.map((m) => m.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);

    const afterKnight = playAlg(promo, 'a7', 'a8', 'n');
    expect(afterKnight.board[0][0]).toEqual({ color: 'w', type: 'n' });
    expect(afterKnight.lastMove?.san).toBe('a8=A');
  });

  it('detects insufficient material, 50-move draw, and threefold repetition', () => {
    expect(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1').board)).toBe(true);
    expect(isInsufficientMaterial(parseFen('4k3/8/8/8/8/8/2B5/4K3 w - - 0 1').board)).toBe(true);
    // Same-colored bishops: c2 is (row 6, col 2) even, f5 is (row 3, col 5) even
    expect(isInsufficientMaterial(parseFen('4k3/8/8/5b2/8/8/2B5/4K3 w - - 0 1').board)).toBe(true);
    // Opposite-colored bishops: c2 is (row 6, col 2) even, f6 is (row 2, col 5) odd
    expect(isInsufficientMaterial(parseFen('4k3/8/5b2/8/8/8/2B5/4K3 w - - 0 1').board)).toBe(false);

    const draw50 = parseFen('4k3/8/8/8/8/8/4R3/4K3 w - - 100 60');
    expect(getGameStatus(draw50)).toBe('draw-50');

    let rep = createInitialState();
    for (let i = 0; i < 2; i += 1) {
      rep = playAlg(rep, 'g1', 'f3');
      rep = playAlg(rep, 'g8', 'f6');
      rep = playAlg(rep, 'f3', 'g1');
      rep = playAlg(rep, 'f6', 'g8');
    }
    expect(getGameStatus(rep)).toBe('draw-repetition');
  });

  it('AI finds immediate mate-in-1 and captures an undefended queen', () => {
    const matePos = parseFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    for (const diff of ['easy', 'medium', 'hard', 'master'] as const) {
      const move = chooseBestMove(matePos, diff, () => 0.5);
      expect(move).not.toBeNull();
      const next = applyMove(matePos, move!);
      expect(getGameStatus(next), `AI (${diff}) should find mate-in-1`).toBe('checkmate');
    }

    const freeQueen = parseFen('4k3/8/8/8/3qR3/8/8/4K3 w - - 0 1');
    const best = chooseBestMove(freeQueen, 'medium', () => 0.5);
    expect(best).not.toBeNull();
    expect(squareToAlgebraic(best!.to)).toBe('d4');
  });

  it('getBestMoveHint returns a legal move with a Turkish explanation', () => {
    const state = parseFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    const hint = getBestMoveHint(state);
    expect(hint).not.toBeNull();
    expect(squareToAlgebraic(hint!.move.from)).toBe('d1');
    expect(squareToAlgebraic(hint!.move.to)).toBe('d8');
    expect(hint!.reason.length).toBeGreaterThan(10);
  });

  it('verifies all 8 tactical CHESS_PUZZLES', () => {
    expect(CHESS_PUZZLES).toHaveLength(8);

    for (const puzzle of CHESS_PUZZLES) {
      const state = parseFen(puzzle.fen);
      expect(puzzle.solution.length, `${puzzle.id} needs a solution`).toBeGreaterThan(0);

      for (const sol of puzzle.solution) {
        const after = playAlg(state, sol.from, sol.to, sol.promotion);
        if (puzzle.goal === 'mate-in-1') {
          expect(
            getGameStatus(after),
            `${puzzle.id} (${sol.from}->${sol.to}) must be checkmate`,
          ).toBe('checkmate');
        } else if (puzzle.id === 'chess-p5') {
          // Royal fork: checks Black king on e8 and attacks Black queen on c8
          expect(isInCheck(after.board, 'b')).toBe(true);
          expect(isSquareAttacked(after.board, 0, 2, 'w')).toBe(true);
        } else if (puzzle.id === 'chess-p6') {
          // En passant discovered check
          expect(after.lastMove?.isEnPassant).toBe(true);
          expect(isInCheck(after.board, 'b')).toBe(true);
        }
      }
    }
  });

  it('verifies every guided step and AI reply in both CHESS_LEARNING_MATCHES', () => {
    expect(CHESS_LEARNING_MATCHES).toHaveLength(2);

    for (const match of CHESS_LEARNING_MATCHES) {
      let state = parseFen(match.initialFen);
      expect(state.turn).toBe(match.playerColor);

      for (const step of match.guidedSteps) {
        const playerMove = getMoveMatchingAlg(state, step.targetFrom, step.targetTo, step.promotion);
        expect(
          playerMove,
          `${match.id}/${step.id}: illegal player move ${step.targetFrom}->${step.targetTo}`,
        ).not.toBeNull();
        state = applyMove(state, playerMove!);

        if (step.aiReply) {
          const replyMove = getMoveMatchingAlg(
            state,
            step.aiReply.from,
            step.aiReply.to,
            step.aiReply.promotion,
          );
          expect(
            replyMove,
            `${match.id}/${step.id}: illegal AI reply ${step.aiReply.from}->${step.aiReply.to}`,
          ).not.toBeNull();
          state = applyMove(state, replyMove!);
        }
      }

      expect(getGameStatus(state), `${match.id} should end guided phase in playing status`).toBe(
        'playing',
      );
      expect(state.turn, `${match.id} should leave turn on playerColor`).toBe(match.playerColor);
    }
  });

  it('chooseLearningAiMove produces legal moves for both coaching levels', () => {
    const start = createInitialState();
    for (const level of [1, 2] as const) {
      const move = chooseLearningAiMove(start, level, () => 0.42);
      expect(move).not.toBeNull();
      const legal = getLegalMoves(start);
      expect(
        legal.some(
          (m) =>
            m.from.row === move!.from.row &&
            m.from.col === move!.from.col &&
            m.to.row === move!.to.row &&
            m.to.col === move!.to.col,
        ),
      ).toBe(true);
    }
  });

  it('analyzeLearningMove grades mate-in-1 as brilliant, hanging queen as blunder, and e2-e4 as good/brilliant', () => {
    const matePos = parseFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    const mateMove = getMoveMatchingAlg(matePos, 'd1', 'd8');
    expect(mateMove).not.toBeNull();
    const mateFeedback = analyzeLearningMove(matePos, mateMove!);
    expect(mateFeedback.grade).toBe('brilliant');

    // Blunder: moving White queen from d1 to d5 where Black rook on d8 captures it for free
    const queenHangPos = parseFen('3rk3/8/8/8/8/8/8/3QK3 w - - 0 1');
    const blunderMove = getMoveMatchingAlg(queenHangPos, 'd1', 'd5');
    expect(blunderMove).not.toBeNull();
    const blunderFeedback = analyzeLearningMove(queenHangPos, blunderMove!);
    expect(blunderFeedback.grade).toBe('blunder');
    expect(blunderFeedback.canUndoRetry).toBe(true);
    expect(blunderFeedback.suggestedMove).toBeDefined();

    // Solid opening move e2 -> e4
    const opening = createInitialState();
    const e4 = getMoveMatchingAlg(opening, 'e2', 'e4');
    expect(e4).not.toBeNull();
    const openingFeedback = analyzeLearningMove(opening, e4!);
    expect(['good', 'brilliant']).toContain(openingFeedback.grade);
  });

  it('loadChessStats provides defaults for legacy localStorage payloads', () => {
    const legacy = JSON.stringify({
      wins: 3,
      losses: 1,
      draws: 0,
      streak: 2,
      bestStreak: 2,
      solvedPuzzleIds: ['chess-p1'],
      theme: 'pastel',
      tutorialSeen: true,
    });
    const fakeStorage = {
      getItem: vi.fn((key: string) => (key === CHESS_STORAGE_KEY ? legacy : null)),
      setItem: vi.fn(),
    };
    const origWindow = globalThis.window;
    vi.stubGlobal('window', { localStorage: fakeStorage });
    try {
      const loaded = loadChessStats();
      expect(loaded.wins).toBe(3);
      expect(loaded.theme).toBe('pastel');
      expect(loaded.completedLessonIds).toEqual([]);
      expect(loaded.learnIntroDismissed).toBe(false);
    } finally {
      if (origWindow === undefined) {
        vi.unstubAllGlobals();
      } else {
        vi.stubGlobal('window', origWindow);
      }
    }
  });
});
