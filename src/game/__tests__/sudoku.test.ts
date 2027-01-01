import { describe, expect, it } from 'vitest';
import { generateSudokuForLevel } from '../../sudoku/generator';
import { getLevelConfig, SUDOKU_TIER_GUIDE } from '../../sudoku/levels';
import {
  cleanNotesAroundPlacement,
  cloneGrid,
  countClues,
  countSolutions,
  createEmptyNotes,
  findConflicts,
  getLogicalHint,
  gradeSudoku,
  isBoardSolved,
  solveGrid,
} from '../../sudoku/solver';
import type { SudokuGrid } from '../../sudoku/types';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function assertValidCompleteGrid(grid: SudokuGrid): void {
  expect(grid).toHaveLength(9);
  for (let r = 0; r < 9; r += 1) {
    expect(grid[r]).toHaveLength(9);
    expect(new Set(grid[r]).size).toBe(9);
    for (let c = 0; c < 9; c += 1) {
      expect(grid[r][c]).toBeGreaterThanOrEqual(1);
      expect(grid[r][c]).toBeLessThanOrEqual(9);
    }
  }
  for (let c = 0; c < 9; c += 1) {
    expect(new Set(grid.map((row) => row[c])).size).toBe(9);
  }
  for (let br = 0; br < 9; br += 3) {
    for (let bc = 0; bc < 9; bc += 3) {
      const box = new Set<number>();
      for (let r = br; r < br + 3; r += 1) {
        for (let c = bc; c < bc + 3; c += 1) {
          box.add(grid[r][c]);
        }
      }
      expect(box.size).toBe(9);
    }
  }
}

describe('Sudoku progressive level engine (research-verified)', () => {
  it('escalates difficulty monotonically from level 1 through level 30 while respecting >=17 clue bound', () => {
    let prevClues = Number.POSITIVE_INFINITY;
    let prevScore = 0;
    let prevMistakes = Number.POSITIVE_INFINITY;

    for (let level = 1; level <= 30; level += 1) {
      const cfg = getLevelConfig(level);
      expect(cfg.targetClues).toBeGreaterThanOrEqual(17);
      expect(cfg.minClues).toBeGreaterThanOrEqual(17);
      expect(cfg.targetClues).toBeLessThanOrEqual(prevClues);
      expect(cfg.minLogicScore).toBeGreaterThan(prevScore);
      expect(cfg.maxMistakes).toBeLessThanOrEqual(prevMistakes);
      prevClues = cfg.targetClues;
      prevScore = cfg.minLogicScore;
      prevMistakes = cfg.maxMistakes;
    }

    expect(SUDOKU_TIER_GUIDE).toHaveLength(6);
    expect(getLevelConfig(1).tier).toBe('beginner');
    expect(getLevelConfig(4).tier).toBe('easy');
    expect(getLevelConfig(7).tier).toBe('medium');
    expect(getLevelConfig(12).tier).toBe('hard');
    expect(getLevelConfig(17).tier).toBe('expert');
    expect(getLevelConfig(25).tier).toBe('master');
  });

  it('generates valid unique-solution puzzles consistent with solutions across tiers', () => {
    const levels = [1, 3, 6, 10, 15, 22];
    const rng = makeSeededRng(42);

    for (const level of levels) {
      const generated = generateSudokuForLevel(level, rng);
      expect(generated.level).toBe(level);
      assertValidCompleteGrid(generated.solution);

      const clues = countClues(generated.puzzle);
      expect(clues).toBe(generated.clueCount);
      expect(clues).toBeGreaterThanOrEqual(17);
      expect(countSolutions(generated.puzzle, 2)).toBe(1);

      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const val = generated.puzzle[r][c];
          if (val !== 0) {
            expect(val).toBe(generated.solution[r][c]);
          }
        }
      }
    }
  });

  it('detects conflicts, cleans peer pencil marks, and validates solved boards', () => {
    const generated = generateSudokuForLevel(1, makeSeededRng(7));
    expect(isBoardSolved(generated.solution, generated.solution)).toBe(true);
    expect(isBoardSolved(generated.puzzle, generated.solution)).toBe(false);

    // Introduce duplicate conflict in row 0
    const bad = cloneGrid(generated.solution);
    bad[0][0] = bad[0][1];
    const conflicts = findConflicts(bad);
    expect(conflicts.has('0,0')).toBe(true);
    expect(conflicts.has('0,1')).toBe(true);
    expect(isBoardSolved(bad)).toBe(false);

    // Auto-clean notes across row, column, and 3x3 box
    const notes = createEmptyNotes();
    notes[0][0] = [3, 5];
    notes[0][4] = [3, 8]; // same row
    notes[5][0] = [3, 7]; // same col
    notes[2][2] = [3, 9]; // same 3x3 box
    notes[8][8] = [3, 4]; // unrelated peer
    const cleaned = cleanNotesAroundPlacement(notes, 0, 0, 3);
    expect(cleaned[0][0]).toEqual([]);
    expect(cleaned[0][4]).toEqual([8]);
    expect(cleaned[5][0]).toEqual([7]);
    expect(cleaned[2][2]).toEqual([9]);
    expect(cleaned[8][8]).toEqual([3, 4]);
  });

  it('grades classic techniques accurately and generates accurate Turkish logical hints', () => {
    // Classic easy puzzle solvable purely via singles
    const easyPuzzle: SudokuGrid = [
      [5, 3, 0, 0, 7, 0, 0, 0, 0],
      [6, 0, 0, 1, 9, 5, 0, 0, 0],
      [0, 9, 8, 0, 0, 0, 0, 6, 0],
      [8, 0, 0, 0, 6, 0, 0, 0, 3],
      [4, 0, 0, 8, 0, 3, 0, 0, 1],
      [7, 0, 0, 0, 2, 0, 0, 0, 6],
      [0, 6, 0, 0, 0, 0, 2, 8, 0],
      [0, 0, 0, 4, 1, 9, 0, 0, 5],
      [0, 0, 0, 0, 8, 0, 0, 7, 9],
    ];
    const solved = solveGrid(easyPuzzle)!;
    assertValidCompleteGrid(solved);
    expect(countSolutions(easyPuzzle, 2)).toBe(1);

    const grade = gradeSudoku(easyPuzzle);
    expect(grade.solvableLogically).toBe(true);
    expect(grade.difficultyScore).toBeGreaterThan(0);
    expect(grade.counts.fullHouse + grade.counts.nakedSingle + grade.counts.hiddenSingle).toBeGreaterThan(0);

    // Hint on a board missing exactly 1 cell must report fullHouse ("Son Rakam")
    const oneMissing = cloneGrid(solved);
    const expectedDigit = oneMissing[4][4];
    oneMissing[4][4] = 0;
    const hint = getLogicalHint(oneMissing, solved);
    expect(hint).not.toBeNull();
    expect(hint?.row).toBe(4);
    expect(hint?.col).toBe(4);
    expect(hint?.digit).toBe(expectedDigit);
    expect(hint?.technique).toBe('fullHouse');
    expect(hint?.explanation).toContain('Satır 5, Sütun 5');
  });
});
