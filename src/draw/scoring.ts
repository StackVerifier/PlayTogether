export const DRAW_MIN_PLAYERS = 2;
export const DRAW_MAX_PLAYERS = 30;
export const DRAW_MAX_PLAYERS_PRESETS = [4, 8, 12, 20, 30] as const;

export const MIN_TARGET_SCORE = 40;
export const MAX_TARGET_SCORE = 1000;
export const TARGET_SCORE_PRESETS = [80, 120, 150, 200] as const;

export interface DrawScoreScale {
  targetScore: number;
  maxGuesserPoints: number;
  minGuesserPoints: number;
  maxDrawerPoints: number;
  estimatedTurnsMin: number;
  estimatedTurnsMax: number;
}

export interface GuesserPointsInput {
  remainingMs: number;
  totalMs: number;
  guessOrderIndex: number;
  targetScore: number;
  playerCount: number;
}

export interface DrawerIncrementInput {
  guessedCount: number;
  totalGuessers: number;
  targetScore: number;
  playerCount: number;
}

/**
 * Sanitizes a room maxPlayers value to the supported [2, 30] range.
 * Defaults to 6 when omitted or invalid.
 */
export function sanitizeMaxPlayers(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') {
    return 6;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return 6;
  }
  return Math.max(DRAW_MIN_PLAYERS, Math.min(DRAW_MAX_PLAYERS, Math.round(num)));
}

/**
 * Selects a balanced automatic target score based on room player count
 * so matches stay fun and brisk across 2–30 players.
 */
export function getAutoTargetScore(playerCount: number): number {
  const n = Math.max(
    DRAW_MIN_PLAYERS,
    Math.min(DRAW_MAX_PLAYERS, Math.round(Number.isFinite(playerCount) ? playerCount : 2)),
  );
  if (n <= 2) return 100;
  if (n === 3) return 120;
  if (n === 4) return 140;
  if (n === 5) return 160;
  if (n === 6) return 180;
  if (n === 7) return 190;
  if (n === 8) return 200;
  if (n <= 12) return 200 + (n - 8) * 15;
  if (n <= 20) return 260 + (n - 12) * 10;
  return 340 + (n - 20) * 8;
}

/**
 * Parses an optional user target score input.
 * Returns null when automatic mode should be used.
 */
export function sanitizeTargetScore(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '' || raw === 'auto') {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Math.max(MIN_TARGET_SCORE, Math.min(MAX_TARGET_SCORE, Math.round(num)));
}

/**
 * Computes proportional per-turn gain caps for a given target score and player count
 * so setting e.g. 130 points scales both guesser and drawer rewards harmoniously.
 */
export function getScoreScale(targetScore: number, playerCount: number): DrawScoreScale {
  const safeTarget = Math.max(
    MIN_TARGET_SCORE,
    Math.round(Number.isFinite(targetScore) ? targetScore : 120),
  );
  const safePlayers = Math.max(
    DRAW_MIN_PLAYERS,
    Math.min(DRAW_MAX_PLAYERS, Math.round(Number.isFinite(playerCount) ? playerCount : 2)),
  );
  const pacingDivisor =
    safePlayers <= 8
      ? Math.min(10, 6.5 + safePlayers * 0.45)
      : Math.min(14.5, 10 + (safePlayers - 8) * 0.2);
  const maxGuesserPoints = Math.max(5, Math.round(safeTarget / pacingDivisor));
  const minGuesserPoints = Math.max(2, Math.round(maxGuesserPoints * 0.45));
  const maxDrawerPoints = Math.max(4, Math.round(maxGuesserPoints * 0.85));
  const estimatedTurnsMin = Math.max(5, Math.round(pacingDivisor - 1));
  const estimatedTurnsMax = Math.round(pacingDivisor + 3);

  return {
    targetScore: safeTarget,
    maxGuesserPoints,
    minGuesserPoints,
    maxDrawerPoints,
    estimatedTurnsMin,
    estimatedTurnsMax,
  };
}

/**
 * Calculates points awarded to a player who guesses the word correctly,
 * scaled proportionally to the room's target score and player count.
 */
export function calculateGuesserPoints({
  remainingMs,
  totalMs,
  guessOrderIndex,
  targetScore,
  playerCount,
}: GuesserPointsInput): number {
  const scale = getScoreScale(targetScore, playerCount);
  const ratio = Math.max(0, Math.min(1, remainingMs / Math.max(1, totalMs)));
  const orderWeight =
    guessOrderIndex === 0
      ? 0.2
      : guessOrderIndex === 1
        ? 0.12
        : guessOrderIndex === 2
          ? 0.06
          : playerCount >= 12 && guessOrderIndex <= 4
            ? 0.03
            : 0;
  const raw = scale.maxGuesserPoints * (0.45 + 0.35 * ratio + orderWeight);
  return Math.max(scale.minGuesserPoints, Math.min(scale.maxGuesserPoints, Math.round(raw)));
}

/**
 * Calculates incremental score awarded to the active drawer when a guesser solves the word.
 * Uses an exact cumulative curve ending at `maxDrawerPoints` with a completion bonus on the last guesser,
 * never overflowing `maxDrawerPoints` even in 30-player rooms.
 */
export function calculateDrawerIncrement({
  guessedCount,
  totalGuessers,
  targetScore,
  playerCount,
}: DrawerIncrementInput): number {
  const safeTotal = Math.max(1, Math.round(totalGuessers));
  const safeGuessed = Math.max(1, Math.min(safeTotal, Math.round(guessedCount)));
  const drawerCap = getScoreScale(targetScore, playerCount).maxDrawerPoints;

  const cum = (k: number): number => {
    if (k <= 0) return 0;
    if (k >= safeTotal) return drawerCap;
    return Math.min(drawerCap, Math.max(1, Math.round((drawerCap * 0.82 * k) / safeTotal)));
  };

  return Math.max(0, cum(safeGuessed) - cum(safeGuessed - 1));
}
