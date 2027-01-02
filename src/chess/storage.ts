import type { ChessStats } from './types';

export const CHESS_STORAGE_KEY = 'playtogether_chess_stats';

export const DEFAULT_CHESS_STATS: ChessStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  streak: 0,
  bestStreak: 0,
  solvedPuzzleIds: [],
  completedLessonIds: [],
  learnIntroDismissed: false,
  theme: 'classic',
  tutorialSeen: false,
};

export function loadChessStats(): ChessStats {
  if (typeof window === 'undefined') return { ...DEFAULT_CHESS_STATS };
  try {
    const raw = window.localStorage.getItem(CHESS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHESS_STATS };
    const parsed = JSON.parse(raw) as Partial<ChessStats>;
    const theme =
      parsed.theme === 'classic' || parsed.theme === 'pastel' || parsed.theme === 'wood'
        ? parsed.theme
        : 'classic';
    return {
      wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? parsed.losses : 0,
      draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? parsed.draws : 0,
      streak: typeof parsed.streak === 'number' && parsed.streak >= 0 ? parsed.streak : 0,
      bestStreak:
        typeof parsed.bestStreak === 'number' && parsed.bestStreak >= 0 ? parsed.bestStreak : 0,
      solvedPuzzleIds: Array.isArray(parsed.solvedPuzzleIds)
        ? parsed.solvedPuzzleIds.filter((id): id is string => typeof id === 'string')
        : [],
      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? parsed.completedLessonIds.filter((id): id is string => typeof id === 'string')
        : [],
      learnIntroDismissed: Boolean(parsed.learnIntroDismissed),
      theme,
      tutorialSeen: Boolean(parsed.tutorialSeen),
    };
  } catch {
    return { ...DEFAULT_CHESS_STATS };
  }
}

export function saveChessStats(stats: ChessStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHESS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}
