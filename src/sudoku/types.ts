/** 9x9 grid where 0 means empty and 1..9 represent digits. */
export type SudokuGrid = number[][];

/** 9x9 grid of sorted candidate digit arrays (1..9). */
export type NotesGrid = number[][][];

export type SudokuDifficultyTier =
  | 'beginner'
  | 'easy'
  | 'medium'
  | 'hard'
  | 'expert'
  | 'master';

export type SudokuTechnique =
  | 'fullHouse'
  | 'nakedSingle'
  | 'hiddenSingle'
  | 'lockedCandidates'
  | 'nakedPair'
  | 'hiddenPair'
  | 'nakedTriple'
  | 'xWing'
  | 'advancedChain';

export interface SudokuLevelConfig {
  level: number;
  tier: SudokuDifficultyTier;
  tierLabel: string;
  tierColor: string;
  tierBg: string;
  targetClues: number;
  minClues: number;
  maxClues: number;
  minLogicScore: number;
  maxMistakes: number;
  maxHints: number;
  requiredTechniqueLabel: string;
  description: string;
}

export interface SudokuGradeResult {
  solvableLogically: boolean;
  difficultyScore: number;
  maxTechnique: SudokuTechnique;
  counts: Record<SudokuTechnique, number>;
}

export interface SudokuPuzzle {
  level: number;
  config: SudokuLevelConfig;
  puzzle: SudokuGrid;
  solution: SudokuGrid;
  clueCount: number;
  grade: SudokuGradeResult;
}

export interface SudokuHint {
  row: number;
  col: number;
  digit: number;
  technique: SudokuTechnique;
  title: string;
  explanation: string;
}

export interface SudokuTierGuideEntry {
  tier: SudokuDifficultyTier;
  levelsRange: string;
  label: string;
  clueRange: string;
  maxMistakes: string;
  maxHints: string;
  techniques: string;
  summary: string;
  color: string;
  bg: string;
}

export interface SudokuLevelRecord {
  bestTimeSec: number;
  stars: number;
  bestMistakes: number;
}

export interface SudokuActiveSession {
  level: number;
  puzzle: SudokuGrid;
  solution: SudokuGrid;
  board: SudokuGrid;
  notes: NotesGrid;
  mistakes: number;
  hintsUsed: number;
  elapsedSec: number;
  grade: SudokuGradeResult;
  clueCount: number;
}

export interface SudokuProgress {
  highestUnlockedLevel: number;
  currentLevel: number;
  totalSolved: number;
  streak: number;
  tutorialSeen: boolean;
  records: Record<number, SudokuLevelRecord>;
  activeSession: SudokuActiveSession | null;
}
