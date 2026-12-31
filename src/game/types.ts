export type Language = 'tr' | 'en';

export type MultiplierType = 'NONE' | 'DL' | 'TL' | 'DW' | 'TW' | 'CENTER';

export interface LetterSpec {
  letter: string;
  points: number;
  count: number;
  isBlank?: boolean;
}

export interface Tile {
  id: string;
  letter: string;
  points: number;
  isBlank?: boolean;
}

export interface PlacedTile {
  row: number;
  col: number;
  tile: Tile;
  assignedLetter?: string;
}

export interface BoardCell {
  row: number;
  col: number;
  multiplier: MultiplierType;
  tile: Tile | null;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  rack: Tile[];
}

export interface WordCellRef {
  row: number;
  col: number;
  tile: Tile;
  isNew: boolean;
}

export interface ExtractedWord {
  word: string;
  direction: 'horizontal' | 'vertical';
  cells: WordCellRef[];
}

export interface WordTileScore {
  letter: string;
  points: number;
  letterMultiplier: number;
  isNew: boolean;
}

export interface WordScoreDetail {
  word: string;
  basePoints: number;
  wordMultiplier: number;
  totalPoints: number;
  tiles: WordTileScore[];
}

export interface MoveScoreBreakdown {
  words: WordScoreDetail[];
  bingoBonus: number;
  totalScore: number;
}

export type GameErrorCode =
  | 'OUT_OF_TURN'
  | 'CONNECTION_LOST'
  | 'GAME_OVER'
  | 'NO_TILES_PLACED'
  | 'OUT_OF_BOUNDS'
  | 'CELL_OCCUPIED'
  | 'DUPLICATE_CELL'
  | 'TILE_NOT_IN_RACK'
  | 'BLANK_LETTER_REQUIRED'
  | 'FIRST_MOVE_TOO_SHORT'
  | 'MUST_COVER_CENTER'
  | 'NOT_IN_LINE'
  | 'GAP_IN_WORD'
  | 'NOT_CONNECTED'
  | 'INVALID_WORD'
  | 'INSUFFICIENT_BAG_TILES'
  | 'INVALID_PLAYER_COUNT';

export interface ValidationSuccess {
  valid: true;
  formedWords: ExtractedWord[];
}

export interface ValidationFailure {
  valid: false;
  errorCode: GameErrorCode;
  message: string;
  invalidWords?: string[];
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export interface MoveRecord {
  id: string;
  turn: number;
  playerId: string;
  playerName: string;
  type: 'play' | 'pass' | 'swap' | 'timeout';
  words?: string[];
  score: number;
  timestamp: number;
}

export interface StartingDrawEntry {
  playerId: string;
  playerName: string;
  letter: string;
  isBlank: boolean;
}

export interface EndGameAdjustment {
  playerId: string;
  playerName: string;
  remainingRackPoints: number;
  delta: number;
}

export interface GameState {
  id: string;
  language: Language;
  board: BoardCell[][];
  bag: Tile[];
  players: Player[];
  currentPlayerIndex: number;
  turnNumber: number;
  turnDurationSec: number;
  consecutivePasses: number;
  isFirstMove: boolean;
  status: 'playing' | 'finished';
  winnerIds: string[];
  history: MoveRecord[];
  startingDraw?: StartingDrawEntry[];
  endAdjustments?: EndGameAdjustment[];
}

export interface MoveOptions {
  isConnected?: boolean;
  rng?: () => number;
  timestamp?: number;
}

export interface ActionSuccess {
  ok: true;
  state: GameState;
  breakdown?: MoveScoreBreakdown;
}

export interface ActionFailure {
  ok: false;
  errorCode: GameErrorCode;
  message: string;
  invalidWords?: string[];
}

export type ActionResult = ActionSuccess | ActionFailure;

export interface PlayerSetupInput {
  id?: string;
  name: string;
  avatar?: string;
  color?: string;
}

export interface CreateGameOptions {
  players: PlayerSetupInput[];
  language: Language;
  turnDurationSec?: number;
  rng?: () => number;
  gameId?: string;
  skipStartingDraw?: boolean;
}
