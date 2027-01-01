import type { Connect4Stats, Connect4ThemeId } from './types';

const STORAGE_KEY = 'playtogether_connect4_stats';
const VALID_THEMES = new Set<Connect4ThemeId>(['classic', 'pastel', 'wood']);

export function createDefaultConnect4Stats(): Connect4Stats {
  return {
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    bestStreak: 0,
    solvedPuzzleIds: [],
    theme: 'classic',
    tutorialSeen: false,
  };
}

export function loadConnect4Stats(): Connect4Stats {
  if (typeof window === 'undefined') return createDefaultConnect4Stats();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultConnect4Stats();
    const parsed = JSON.parse(raw) as Partial<Connect4Stats>;
    const theme: Connect4ThemeId =
      typeof parsed.theme === 'string' && VALID_THEMES.has(parsed.theme as Connect4ThemeId)
        ? (parsed.theme as Connect4ThemeId)
        : 'classic';
    return {
      wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? Math.floor(parsed.wins) : 0,
      losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? Math.floor(parsed.losses) : 0,
      draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? Math.floor(parsed.draws) : 0,
      streak: typeof parsed.streak === 'number' && parsed.streak >= 0 ? Math.floor(parsed.streak) : 0,
      bestStreak:
        typeof parsed.bestStreak === 'number' && parsed.bestStreak >= 0
          ? Math.floor(parsed.bestStreak)
          : 0,
      solvedPuzzleIds: Array.isArray(parsed.solvedPuzzleIds)
        ? parsed.solvedPuzzleIds.filter((id): id is string => typeof id === 'string')
        : [],
      theme,
      tutorialSeen: Boolean(parsed.tutorialSeen),
    };
  } catch {
    return createDefaultConnect4Stats();
  }
}

export function saveConnect4Stats(stats: Connect4Stats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore quota / private mode storage errors
  }
}
