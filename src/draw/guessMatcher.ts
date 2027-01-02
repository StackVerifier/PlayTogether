import type { Language } from '../game/types';

export function normalizeGuessText(raw: string, language: Language): string {
  const lowered = raw.toLocaleLowerCase(language === 'tr' ? 'tr-TR' : 'en-US');
  return lowered
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

export function evaluateGuess(
  rawGuess: string,
  secretWord: string,
  language: Language,
): 'exact' | 'close' | 'miss' {
  const g = normalizeGuessText(rawGuess, language);
  const target = normalizeGuessText(secretWord, language);

  if (!g || !target) return 'miss';
  if (g === target) return 'exact';

  const dist = levenshteinDistance(g, target);
  if (target.length >= 7 && dist <= 2) return 'close';
  if (target.length >= 4 && dist === 1) return 'close';
  return 'miss';
}

export function buildMaskedHint(word: string, revealedIndices: number[]): string {
  const revealed = new Set(revealedIndices);
  const chars = Array.from(word);
  return chars
    .map((ch, idx) => {
      if (ch === ' ') return '  ';
      if (revealed.has(idx)) return ch.toLocaleUpperCase('tr-TR');
      return '_';
    })
    .join(' ');
}

export function pickNextRevealIndex(
  word: string,
  revealedIndices: number[],
  rng: () => number = Math.random,
): number | null {
  const chars = Array.from(word);
  const letterIndices: number[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    if (chars[i] !== ' ') {
      letterIndices.push(i);
    }
  }

  const maxReveal = letterIndices.length >= 3 ? Math.max(1, Math.floor(letterIndices.length * 0.4)) : 0;
  if (revealedIndices.length >= maxReveal) return null;

  const revealed = new Set(revealedIndices);
  const candidates = letterIndices.filter((i) => !revealed.has(i));
  if (candidates.length === 0) return null;

  const pick = Math.floor(rng() * candidates.length);
  return candidates[Math.max(0, Math.min(candidates.length - 1, pick))] ?? null;
}
