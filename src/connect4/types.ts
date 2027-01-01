export const ROWS = 6;
export const COLS = 7;
export const CONNECT_N = 4;

export type CellValue = 0 | 1 | 2;
export type PlayerId = 1 | 2;
export type Connect4Grid = CellValue[][];

export type Connect4Mode = 'ai' | 'local' | 'puzzle';
export type Connect4Variant = 'classic' | 'popout';
export type Connect4Difficulty = 'easy' | 'medium' | 'hard' | 'master';
export type Connect4ThemeId = 'classic' | 'pastel' | 'wood';

export interface Connect4Move {
  type: 'drop' | 'pop';
  col: number;
  row: number;
  player: PlayerId;
}

export interface Connect4WinInfo {
  winner: PlayerId;
  cells: Array<[number, number]>;
}

export interface Connect4Hint {
  col: number;
  type: 'drop' | 'pop';
  title: string;
  explanation: string;
}

export interface Connect4Puzzle {
  id: string;
  level: number;
  title: string;
  subtitle: string;
  goal: string;
  variant: Connect4Variant;
  playerToMove: PlayerId;
  board: Connect4Grid;
  solutionCols: number[];
  solutionType?: 'drop' | 'pop';
  hintText: string;
}

export interface Connect4Stats {
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  solvedPuzzleIds: string[];
  theme: Connect4ThemeId;
  tutorialSeen: boolean;
}
