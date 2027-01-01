import type { Language, LetterSpec, MultiplierType } from './types';

export const BOARD_SIZE = 15;
export const CENTER_POS = 7; // H8
export const RACK_SIZE = 7;
export const BINGO_BONUS = 50; // 7 taş birden kullanıldığında +50 puan
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const DEFAULT_TURN_DURATION_SEC = 105; // 01:45

export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
export const COL_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String(i + 1));

export const ALPHABET_ORDER: Record<Language, string[]> = {
  tr: [
    'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'Ğ', 'H', 'I', 'İ', 'J', 'K', 'L',
    'M', 'N', 'O', 'Ö', 'P', 'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
  ],
  en: [
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
    'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  ],
};

function buildStandard15x15Multipliers(): MultiplierType[][] {
  const grid: MultiplierType[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => 'NONE' as MultiplierType),
  );

  // Kelimenin Üç Katı (TW - 8 kare)
  const twCoords: Array<[number, number]> = [
    [0, 0], [0, 7], [0, 14],
    [7, 0], [7, 14],
    [14, 0], [14, 7], [14, 14],
  ];
  // Kelimenin İki Katı (DW - 16 kare)
  const dwCoords: Array<[number, number]> = [
    [1, 1], [2, 2], [3, 3], [4, 4],
    [1, 13], [2, 12], [3, 11], [4, 10],
    [10, 4], [11, 3], [12, 2], [13, 1],
    [10, 10], [11, 11], [12, 12], [13, 13],
  ];
  // Harfin Üç Katı (TL - 12 kare)
  const tlCoords: Array<[number, number]> = [
    [1, 5], [1, 9],
    [5, 1], [5, 5], [5, 9], [5, 13],
    [9, 1], [9, 5], [9, 9], [9, 13],
    [13, 5], [13, 9],
  ];
  // Harfin İki Katı (DL - 24 kare)
  const dlCoords: Array<[number, number]> = [
    [0, 3], [0, 11],
    [2, 6], [2, 8],
    [3, 0], [3, 7], [3, 14],
    [6, 2], [6, 6], [6, 8], [6, 12],
    [7, 3], [7, 11],
    [8, 2], [8, 6], [8, 8], [8, 12],
    [11, 0], [11, 7], [11, 14],
    [12, 6], [12, 8],
    [14, 3], [14, 11],
  ];

  for (const [r, c] of twCoords) grid[r][c] = 'TW';
  for (const [r, c] of dwCoords) grid[r][c] = 'DW';
  for (const [r, c] of tlCoords) grid[r][c] = 'TL';
  for (const [r, c] of dlCoords) grid[r][c] = 'DL';
  grid[CENTER_POS][CENTER_POS] = 'CENTER';

  return grid;
}

/**
 * Standart 15×15 (A–O × 1–15) simetrik tahta çarpan matrisi.
 * Referans alınan fiziksel "Kelime Oyunu — Word Derivation" tablasıyla birebir uyumludur.
 */
export const BOARD_MULTIPLIERS: MultiplierType[][] = buildStandard15x15Multipliers();

/**
 * Türkçe (100 taş: 29 harf + 2 BOŞ joker) ve
 * İngilizce (100 taş: 26 harf + 2 BLANK joker) için ayrı harf puan tabloları.
 */
export const LETTER_TABLES: Record<Language, LetterSpec[]> = {
  tr: [
    // 0 Puan (Joker / BOŞ)
    { letter: 'BOŞ', points: 0, count: 2, isBlank: true },
    // 1 Puan
    { letter: 'A', points: 1, count: 12 },
    { letter: 'E', points: 1, count: 8 },
    { letter: 'İ', points: 1, count: 7 },
    { letter: 'K', points: 1, count: 7 },
    { letter: 'L', points: 1, count: 7 },
    { letter: 'R', points: 1, count: 6 },
    { letter: 'N', points: 1, count: 5 },
    { letter: 'T', points: 1, count: 5 },
    // 2 Puan
    { letter: 'I', points: 2, count: 4 },
    { letter: 'M', points: 2, count: 4 },
    { letter: 'O', points: 2, count: 3 },
    { letter: 'S', points: 2, count: 3 },
    { letter: 'U', points: 2, count: 3 },
    // 3 Puan
    { letter: 'B', points: 3, count: 2 },
    { letter: 'D', points: 3, count: 2 },
    { letter: 'Ü', points: 3, count: 2 },
    { letter: 'Y', points: 3, count: 2 },
    // 4 Puan
    { letter: 'C', points: 4, count: 2 },
    { letter: 'Ç', points: 4, count: 2 },
    { letter: 'Ş', points: 4, count: 2 },
    { letter: 'Z', points: 4, count: 2 },
    // 5 Puan
    { letter: 'G', points: 5, count: 1 },
    { letter: 'H', points: 5, count: 1 },
    { letter: 'P', points: 5, count: 1 },
    // 7 Puan
    { letter: 'F', points: 7, count: 1 },
    { letter: 'Ö', points: 7, count: 1 },
    { letter: 'V', points: 7, count: 1 },
    // 8 Puan
    { letter: 'Ğ', points: 8, count: 1 },
    // 10 Puan
    { letter: 'J', points: 10, count: 1 },
  ],
  en: [
    // 0 Points (Blank / Joker)
    { letter: 'BLANK', points: 0, count: 2, isBlank: true },
    // 1 Point
    { letter: 'E', points: 1, count: 12 },
    { letter: 'A', points: 1, count: 9 },
    { letter: 'I', points: 1, count: 9 },
    { letter: 'O', points: 1, count: 8 },
    { letter: 'N', points: 1, count: 6 },
    { letter: 'R', points: 1, count: 6 },
    { letter: 'T', points: 1, count: 6 },
    { letter: 'L', points: 1, count: 4 },
    { letter: 'S', points: 1, count: 4 },
    { letter: 'U', points: 1, count: 4 },
    // 2 Points
    { letter: 'D', points: 2, count: 4 },
    { letter: 'G', points: 2, count: 3 },
    // 3 Points
    { letter: 'B', points: 3, count: 2 },
    { letter: 'C', points: 3, count: 2 },
    { letter: 'M', points: 3, count: 2 },
    { letter: 'P', points: 3, count: 2 },
    // 4 Points
    { letter: 'F', points: 4, count: 2 },
    { letter: 'H', points: 4, count: 2 },
    { letter: 'V', points: 4, count: 2 },
    { letter: 'W', points: 4, count: 2 },
    { letter: 'Y', points: 4, count: 2 },
    // 5 Points
    { letter: 'K', points: 5, count: 1 },
    // 8 Points
    { letter: 'J', points: 8, count: 1 },
    { letter: 'X', points: 8, count: 1 },
    // 10 Points
    { letter: 'Q', points: 10, count: 1 },
    { letter: 'Z', points: 10, count: 1 },
  ],
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  tr: 'Türkçe',
  en: 'English',
};

export const DEFAULT_PLAYER_PRESETS = [
  { name: 'Oyuncu 1', avatar: 'O1', color: '#4E47A8' },
  { name: 'Oyuncu 2', avatar: 'O2', color: '#4277A1' },
  { name: 'Oyuncu 3', avatar: 'O3', color: '#BE4E5D' },
  { name: 'Oyuncu 4', avatar: 'O4', color: '#2C7D6A' },
];

export const MULTIPLIER_LABELS: Record<
  MultiplierType,
  { top: string; bottom: string; fullTitle: string }
> = {
  NONE: { top: '', bottom: '', fullTitle: '' },
  DL: { top: '2H', bottom: 'HARF', fullTitle: 'Harfin İki Katı (x2 Harf)' },
  TL: { top: '3H', bottom: 'HARF', fullTitle: 'Harfin Üç Katı (x3 Harf)' },
  DW: { top: '2K', bottom: 'KELİME', fullTitle: 'Kelimenin İki Katı (x2 Kelime)' },
  TW: { top: '3K', bottom: 'KELİME', fullTitle: 'Kelimenin Üç Katı (x3 Kelime)' },
  CENTER: { top: '★', bottom: '', fullTitle: 'Başlangıç Yıldızı H8 (İlk hamlede x2 Kelime)' },
};

export function getLetterPoints(letter: string, language: Language): number {
  const entry = LETTER_TABLES[language].find((item) => item.letter === letter);
  return entry ? entry.points : 0;
}

export function getTotalBagCount(language: Language): number {
  return LETTER_TABLES[language].reduce((sum, item) => sum + item.count, 0);
}
