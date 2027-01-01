import { compareTechniques, getLevelConfig } from './levels';
import { cloneGrid, countClues, countSolutions, createEmptyGrid, gradeSudoku } from './solver';
import type { SudokuGrid, SudokuPuzzle, SudokuTechnique } from './types';

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Generates a valid randomized 9x9 completed Sudoku solution grid.
 */
export function generateFullSolution(rng: () => number = Math.random): SudokuGrid {
  const grid = createEmptyGrid();

  // Fill the 3 independent diagonal 3x3 boxes randomly for fast diversity
  for (let box = 0; box < 3; box += 1) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    const start = box * 3;
    let idx = 0;
    for (let r = start; r < start + 3; r += 1) {
      for (let c = start; c < start + 3; c += 1) {
        grid[r][c] = digits[idx];
        idx += 1;
      }
    }
  }

  const rowMask = Array<number>(9).fill(0);
  const colMask = Array<number>(9).fill(0);
  const boxMask = Array<number>(9).fill(0);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const d = grid[r][c];
      if (d === 0) continue;
      const bit = 1 << d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= bit;
    }
  }

  const allMask = 0b1111111110;

  const fill = (pos: number): boolean => {
    if (pos === 81) return true;
    const r = Math.floor(pos / 9);
    const c = pos % 9;
    if (grid[r][c] !== 0) return fill(pos + 1);

    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    const availableMask = allMask & ~(rowMask[r] | colMask[c] | boxMask[b]);
    if (availableMask === 0) return false;

    const candidates: number[] = [];
    for (let d = 1; d <= 9; d += 1) {
      if ((availableMask & (1 << d)) !== 0) candidates.push(d);
    }
    const order = shuffle(candidates, rng);
    for (const d of order) {
      const bit = 1 << d;
      grid[r][c] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (fill(pos + 1)) return true;
      grid[r][c] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  };

  fill(0);
  return grid;
}

const TARGET_MAX_TECHNIQUE: Record<string, SudokuTechnique> = {
  beginner: 'nakedSingle',
  easy: 'hiddenSingle',
  medium: 'lockedCandidates',
  hard: 'nakedPair',
  expert: 'xWing',
  master: 'advancedChain',
};

function carveUniquePuzzle(
  solution: SudokuGrid,
  targetClues: number,
  allowAsymmetricFinish: boolean,
  rng: () => number,
): { puzzle: SudokuGrid; clues: number } {
  const puzzle = cloneGrid(solution);
  let clues = 81;

  // Build 180-degree rotationally symmetric pairs (Nikoli convention)
  const pairs: Array<Array<[number, number]>> = [];
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const sr = 8 - r;
      const sc = 8 - c;
      if (r < sr || (r === sr && c < sc)) {
        pairs.push([
          [r, c],
          [sr, sc],
        ]);
      } else if (r === sr && c === sc) {
        pairs.push([[r, c]]);
      }
    }
  }

  for (const group of shuffle(pairs, rng)) {
    if (clues <= targetClues) break;
    if (clues - group.length < Math.max(17, targetClues - 1)) continue;

    const saved = group.map(([r, c]) => ({ r, c, v: puzzle[r][c] }));
    for (const [r, c] of group) puzzle[r][c] = 0;

    if (countSolutions(puzzle, 2) === 1) {
      clues -= group.length;
    } else {
      for (const s of saved) puzzle[s.r][s.c] = s.v;
    }
  }

  // On harder levels, allow single-cell uniqueness-preserving carving if symmetry stopped early
  if (allowAsymmetricFinish && clues > targetClues) {
    const remainingCells: Array<[number, number]> = [];
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (puzzle[r][c] !== 0) remainingCells.push([r, c]);
      }
    }
    for (const [r, c] of shuffle(remainingCells, rng)) {
      if (clues <= targetClues || clues <= 17) break;
      const saved = puzzle[r][c];
      puzzle[r][c] = 0;
      if (countSolutions(puzzle, 2) === 1) {
        clues -= 1;
      } else {
        puzzle[r][c] = saved;
      }
    }
  }

  return { puzzle, clues };
}

/**
 * Generates a unique-solution Sudoku puzzle calibrated to the requested level (1..∞).
 */
export function generateSudokuForLevel(
  level: number,
  rng: () => number = Math.random,
): SudokuPuzzle {
  const config = getLevelConfig(level);
  const attempts = config.level <= 5 ? 4 : config.level <= 14 ? 6 : 8;
  const targetMaxTech = TARGET_MAX_TECHNIQUE[config.tier];
  const allowAsymmetric = config.level >= 15;

  let best: SudokuPuzzle | null = null;
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let i = 0; i < attempts; i += 1) {
    const solution = generateFullSolution(rng);
    const { puzzle, clues } = carveUniquePuzzle(
      solution,
      config.targetClues,
      allowAsymmetric,
      rng,
    );
    const grade = gradeSudoku(puzzle);
    const clueCount = countClues(puzzle);

    let penalty = Math.abs(clueCount - config.targetClues) * 35;

    // Penalize puzzles below minimum logic score (keeps harder levels truly harder)
    if (grade.difficultyScore < config.minLogicScore) {
      penalty += (config.minLogicScore - grade.difficultyScore) * 0.4;
    }

    // Penalize overly advanced techniques on beginner/easy tiers
    if (config.tier === 'beginner' || config.tier === 'easy') {
      const diff = compareTechniques(grade.maxTechnique, targetMaxTech);
      if (diff > 0) penalty += diff * 180;
    }

    // Reward meeting or exceeding technique tier on medium+ levels
    if (config.tier === 'medium' || config.tier === 'hard' || config.tier === 'expert') {
      const diff = compareTechniques(grade.maxTechnique, targetMaxTech);
      if (diff < 0) penalty += Math.abs(diff) * 70;
    }

    const candidate: SudokuPuzzle = {
      level: config.level,
      config,
      puzzle,
      solution,
      clueCount: Math.max(17, Math.min(clues, clueCount)),
      grade,
    };

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      best = candidate;
    }

    if (
      clueCount >= config.minClues &&
      clueCount <= config.maxClues &&
      grade.difficultyScore >= config.minLogicScore &&
      (config.tier !== 'beginner' && config.tier !== 'easy'
        ? true
        : compareTechniques(grade.maxTechnique, targetMaxTech) <= 0)
    ) {
      return candidate;
    }
  }

  return best!;
}
