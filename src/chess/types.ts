export type Color = 'w' | 'b';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  color: Color;
  type: PieceType;
}

/**
 * 8x8 board indexed [row][col]:
 * - row 0 = rank 8 (Black back rank), row 7 = rank 1 (White back rank)
 * - col 0 = file 'a', col 7 = file 'h'
 */
export type Board = (Piece | null)[][];

export interface Square {
  row: number;
  col: number;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMove {
  from: Square;
  to: Square;
  piece: Piece;
  captured?: Piece;
  promotion?: PromotionPiece;
  isEnPassant?: boolean;
  isCastle?: 'K' | 'Q';
  san?: string;
}

export type ChessGameStatus =
  | 'playing'
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'draw-50'
  | 'draw-insufficient'
  | 'draw-repetition';

export interface ChessState {
  board: Board;
  turn: Color;
  castling: CastlingRights;
  enPassantTarget: Square | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  positionCounts: Record<string, number>;
  moveHistory: ChessMove[];
  lastMove: ChessMove | null;
}

export type ChessDifficulty = 'easy' | 'medium' | 'hard' | 'master';

export type ChessMode = 'learn' | 'ai' | 'local' | 'puzzle';

export type ChessThemeId = 'classic' | 'pastel' | 'wood';

export interface ChessHint {
  move: ChessMove;
  reason: string;
}

export type CoachGrade = 'brilliant' | 'good' | 'inaccuracy' | 'blunder';

export interface CoachFeedback {
  grade: CoachGrade;
  title: string;
  message: string;
  tip?: string;
  suggestedMove?: { from: Square; to: Square };
  canUndoRetry?: boolean;
}

export interface ChessGuidedStep {
  id: string;
  conceptTitle: string;
  pieceRule: string;
  prompt: string;
  targetFrom: string;
  targetTo: string;
  promotion?: PromotionPiece;
  successText: string;
  aiReply?: {
    from: string;
    to: string;
    promotion?: PromotionPiece;
    note: string;
  };
}

export interface ChessLearningMatch {
  id: 'learn-1' | 'learn-2';
  matchNumber: 1 | 2;
  title: string;
  shortTitle: string;
  subtitle: string;
  summary: string;
  initialFen: string;
  playerColor: Color;
  aiLevel: 1 | 2;
  guidedSteps: ChessGuidedStep[];
  freePlayIntro: string;
  completionTips: string[];
}

export interface ChessPuzzleMove {
  from: string;
  to: string;
  promotion?: PromotionPiece;
}

export interface ChessPuzzle {
  id: string;
  title: string;
  difficultyLabel: string;
  categoryLabel: string;
  fen: string;
  description: string;
  hintText: string;
  goal: 'mate-in-1' | 'exact-move';
  solution: ChessPuzzleMove[];
}

export interface ChessStats {
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  solvedPuzzleIds: string[];
  completedLessonIds: string[];
  learnIntroDismissed: boolean;
  theme: ChessThemeId;
  tutorialSeen: boolean;
}

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<Exclude<PieceType, 'k'>, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};
