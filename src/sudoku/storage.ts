import type { SudokuActiveSession, SudokuProgress } from './types';

const STORAGE_KEY = 'playtogether_sudoku_progress';

export function createDefaultProgress(): SudokuProgress {
  return {
    highestUnlockedLevel: 1,
    currentLevel: 1,
    totalSolved: 0,
    streak: 0,
    tutorialSeen: false,
    records: {},
    activeSession: null,
  };
}

function isValidGrid(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length === 9 &&
    value.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 9 &&
        row.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 9),
    )
  );
}

function isValidSession(raw: unknown): raw is SudokuActiveSession {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<SudokuActiveSession>;
  return (
    typeof s.level === 'number' &&
    s.level >= 1 &&
    isValidGrid(s.puzzle) &&
    isValidGrid(s.solution) &&
    isValidGrid(s.board) &&
    Array.isArray(s.notes) &&
    s.notes.length === 9 &&
    typeof s.mistakes === 'number' &&
    typeof s.hintsUsed === 'number' &&
    typeof s.elapsedSec === 'number' &&
    typeof s.clueCount === 'number' &&
    Boolean(s.grade && typeof s.grade.difficultyScore === 'number')
  );
}

export function loadSudokuProgress(): SudokuProgress {
  if (typeof window === 'undefined') return createDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<SudokuProgress>;
    return {
      highestUnlockedLevel:
        typeof parsed.highestUnlockedLevel === 'number' && parsed.highestUnlockedLevel >= 1
          ? Math.floor(parsed.highestUnlockedLevel)
          : 1,
      currentLevel:
        typeof parsed.currentLevel === 'number' && parsed.currentLevel >= 1
          ? Math.floor(parsed.currentLevel)
          : 1,
      totalSolved:
        typeof parsed.totalSolved === 'number' && parsed.totalSolved >= 0
          ? Math.floor(parsed.totalSolved)
          : 0,
      streak:
        typeof parsed.streak === 'number' && parsed.streak >= 0
          ? Math.floor(parsed.streak)
          : 0,
      tutorialSeen: Boolean(parsed.tutorialSeen),
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      activeSession: isValidSession(parsed.activeSession) ? parsed.activeSession : null,
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveSudokuProgress(progress: SudokuProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore quota / private mode storage errors
  }
}
