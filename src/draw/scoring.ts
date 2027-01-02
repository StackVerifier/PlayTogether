/**
 * Calculates points awarded to a player who guesses the word correctly.
 * Scales smoothly with remaining time and gives a small speed bonus to the first two guessers.
 */
export function calculateGuesserPoints(
  remainingMs: number,
  totalMs: number,
  guessOrderIndex: number,
): number {
  const ratio = Math.max(0, Math.min(1, remainingMs / Math.max(1, totalMs)));
  const speedBonus = guessOrderIndex === 0 ? 40 : guessOrderIndex === 1 ? 20 : 0;
  return 100 + Math.round(ratio * 160) + speedBonus;
}

/**
 * Calculates incremental score awarded to the active drawer when another player guesses correctly.
 * Includes a completion bonus when every guesser in a multi-guesser room gets the word.
 */
export function calculateDrawerIncrement(
  guessedCount: number,
  totalGuessers: number,
): number {
  let inc = 35;
  if (totalGuessers >= 2 && guessedCount >= totalGuessers) {
    inc += 35;
  }
  return inc;
}
