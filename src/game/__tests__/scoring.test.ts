import { describe, expect, it } from 'vitest';
import { BINGO_BONUS, CENTER_POS, getLetterPoints } from '../config';
import { createGame } from '../engine';
import { calculateMoveScore } from '../scoring';
import type { Language, PlacedTile, Tile } from '../types';
import { extractFormedWords } from '../validation';

function makeTiles(letters: string, language: Language, prefix = 's'): Tile[] {
  return [...letters].map((letter, idx) => ({
    id: `${prefix}-${idx}-${letter}`,
    letter,
    points: getLetterPoints(letter, language),
  }));
}

describe('calculateMoveScore (15x15 rules & +50 bonus)', () => {
  it('applies distinct letter values for Turkish vs English', () => {
    expect(getLetterPoints('K', 'tr')).toBe(1);
    expect(getLetterPoints('K', 'en')).toBe(5);
    expect(getLetterPoints('Ğ', 'tr')).toBe(8);
    expect(getLetterPoints('Q', 'en')).toBe(10);
    expect(getLetterPoints('Z', 'tr')).toBe(4);
    expect(getLetterPoints('Z', 'en')).toBe(10);
    expect(getLetterPoints('BOŞ', 'tr')).toBe(0);
    expect(getLetterPoints('BLANK', 'en')).toBe(0);
  });

  it('doubles first word crossing the H8 center star', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    // OYUN on row H (7), cols 5..8 -> O(2), Y(3), U(2 on H8=2K), N(1) => 8 * 2 = 16
    const tiles = makeTiles('OYUN', 'tr');
    const placements: PlacedTile[] = tiles.map((tile, i) => ({
      row: CENTER_POS,
      col: 5 + i,
      tile,
    }));
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    expect(breakdown.words[0].basePoints).toBe(8);
    expect(breakdown.words[0].wordMultiplier).toBe(2);
    expect(breakdown.words[0].totalPoints).toBe(16);
    expect(breakdown.bingoBonus).toBe(0);
    expect(breakdown.totalScore).toBe(16);
  });

  it('matches the physical rule-sheet ADET example (A on 2H + T on 3K)', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    // Row 0 (A): A(0,3 is DL/2H), D(0,4), E(0,5), T(0,7 is TW/3K) — use cols 0..3 with A on DL(0,3) and T on TW(0,0)
    // Wait: let's place vertically on col 3 (index 3) or horizontally at row 14: A(0,3=2H), D(0,4), E(0,5), T(0,6) — even better:
    // Row 0 has TW at (0,0) and DL at (0,3)! So place T(0,0=TW), E(0,1), D(0,2), A(0,3=DL) (or ADET with A on 0,3? Let's place A(0,11=2H), D(0,12), E(0,13), T(0,14=3K))
    const tiles = makeTiles('ADET', 'tr');
    const placements: PlacedTile[] = [
      { row: 0, col: 11, tile: tiles[0] }, // A(1) on 2H => 2
      { row: 0, col: 12, tile: tiles[1] }, // D(3)
      { row: 0, col: 13, tile: tiles[2] }, // E(1)
      { row: 0, col: 14, tile: tiles[3] }, // T(1) on 3K
    ];
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    // Letter total: (1*2) + 3 + 1 + 1 = 7, * 3K(3) = 21
    expect(breakdown.words[0].basePoints).toBe(7);
    expect(breakdown.words[0].wordMultiplier).toBe(3);
    expect(breakdown.words[0].totalPoints).toBe(21);
  });

  it('scores blank/joker tiles as 0 even on TL while keeping word multipliers active', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'en',
      skipStartingDraw: true,
    });
    const p = makeTiles('P', 'en', 'p')[0]; // 3 on TW(0,0) -> wait let's put on DW(1,1)
    const blank: Tile = { id: 'b-1', letter: '', points: 0, isBlank: true }; // assigned L on (1,5=TL)? Use word PLAY at row 1 col 1..4
    const l = makeTiles('L', 'en', 'l')[0]; // 1
    const a = makeTiles('A', 'en', 'a')[0]; // 1
    const y = makeTiles('Y', 'en', 'y')[0]; // 4

    // Put blank (as 'Y') on (5,5=TL), and place 'PLAY' horizontally at row 5, cols 2..5? No DW there.
    // Put blank (as 'A') at (1,1=DW) -> P(1,0), A-blank(1,1=DW), L(1,2)
    // Better: 'A'(1,4), blank-S(1,5=TL), P(1,6) -> base 1 + 0*3 + 3 = 4
    // And test DW with blank: 'W'(1,1=DW), blank-O(1,2), 'R'(1,3), 'D'(1,4) -> (4+0+1+2)*2 = 14
    const w = makeTiles('W', 'en', 'w')[0];
    const r = makeTiles('R', 'en', 'r')[0];
    const d = makeTiles('D', 'en', 'd')[0];

    const placements: PlacedTile[] = [
      { row: 1, col: 1, tile: w }, // W(4) on 2K
      { row: 1, col: 2, tile: blank, assignedLetter: 'O' }, // 0 pts
      { row: 1, col: 3, tile: r }, // R(1)
      { row: 1, col: 4, tile: d }, // D(2)
    ];
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    expect(breakdown.words[0].word).toBe('WORD');
    expect(breakdown.words[0].basePoints).toBe(7); // 4+0+1+2
    expect(breakdown.words[0].wordMultiplier).toBe(2);
    expect(breakdown.words[0].totalPoints).toBe(14);
    expect(p.points + l.points + a.points + y.points).toBe(9);

    // Blank on TL (5,5) gives 0 points even multiplied by 3
    const tlPlacements: PlacedTile[] = [
      { row: 5, col: 4, tile: p }, // P(3)
      { row: 5, col: 5, tile: blank, assignedLetter: 'A' }, // 0 * 3H = 0
      { row: 5, col: 6, tile: l }, // L(1)
    ];
    const tlWords = extractFormedWords(state.board, tlPlacements);
    const tlBreakdown = calculateMoveScore(state.board, tlPlacements, tlWords);
    expect(tlBreakdown.words[0].basePoints).toBe(4);
    expect(tlBreakdown.words[0].totalPoints).toBe(4);
  });

  it('does not re-trigger multipliers on existing board tiles', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'en',
      skipStartingDraw: true,
    });
    // Existing 'E' on (0,3=DL) must NOT double when extended
    state.board[0][3].tile = makeTiles('E', 'en', 'old')[0]; // 1pt on DL

    const tiles = makeTiles('GAM', 'en');
    const placements: PlacedTile[] = [
      { row: 0, col: 0, tile: tiles[0] }, // G(2) on TW(0,0)
      { row: 0, col: 1, tile: tiles[1] }, // A(1)
      { row: 0, col: 2, tile: tiles[2] }, // M(3)
    ];
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    // Base: 2+1+3+1(old E, NOT doubled) = 7, * 3K(3) = 21
    expect(breakdown.words[0].basePoints).toBe(7);
    expect(breakdown.words[0].wordMultiplier).toBe(3);
    expect(breakdown.words[0].totalPoints).toBe(21);
  });

  it('stacks multiple word multipliers multiplicatively (2K * 2K = 4x)', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'en',
      skipStartingDraw: true,
    });
    // Row 4 (E): DW at (4,4) and DW at (4,10) — distance 6 cols (7 letters!)
    // Use row 4, cols 4..10 -> tests BOTH stacked 2K×2K = 4x AND +50 bingo bonus!
    const tiles = makeTiles('PLAYFUL', 'en');
    // P(3), L(1), A(1), Y(4), F(4), U(1), L(1) => base 15 * (2*2=4) = 60 + 50 = 110
    const placements: PlacedTile[] = tiles.map((tile, i) => ({
      row: 4,
      col: 4 + i,
      tile,
    }));
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    expect(breakdown.words[0].basePoints).toBe(15);
    expect(breakdown.words[0].wordMultiplier).toBe(4);
    expect(breakdown.words[0].totalPoints).toBe(60);
    expect(breakdown.bingoBonus).toBe(BINGO_BONUS);
    expect(BINGO_BONUS).toBe(50);
    expect(breakdown.totalScore).toBe(110);
  });

  it('scores perpendicular cross-words in addition to the main word', () => {
    const state = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'en',
      skipStartingDraw: true,
    });
    state.board[6][6].tile = makeTiles('A', 'en', 'p1')[0];
    state.board[6][8].tile = makeTiles('T', 'en', 'p2')[0];
    state.board[7][7].tile = makeTiles('O', 'en', 'p3')[0];

    // Place 'N' at (6,7) -> horizontal 'ANT', vertical 'NO'
    const nTile = makeTiles('N', 'en', 'new')[0];
    const placements: PlacedTile[] = [{ row: 6, col: 7, tile: nTile }];
    const words = extractFormedWords(state.board, placements);
    const breakdown = calculateMoveScore(state.board, placements, words);

    expect(breakdown.words.map((w) => w.word).sort()).toEqual(['ANT', 'NO']);
    expect(breakdown.totalScore).toBe(5);
  });
});
