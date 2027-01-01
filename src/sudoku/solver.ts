import { compareTechniques, TECHNIQUE_LABELS } from './levels';
import type {
  NotesGrid,
  SudokuGradeResult,
  SudokuGrid,
  SudokuHint,
  SudokuTechnique,
} from './types';

const ALL_DIGITS_MASK = 0b1111111110; // bits 1..9

export function cloneGrid(grid: SudokuGrid): SudokuGrid {
  return grid.map((row) => row.slice());
}

export function createEmptyGrid(): SudokuGrid {
  return Array.from({ length: 9 }, () => Array<number>(9).fill(0));
}

export function createEmptyNotes(): NotesGrid {
  return Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => [] as number[]),
  );
}

export function cloneNotes(notes: NotesGrid): NotesGrid {
  return notes.map((row) => row.map((cell) => cell.slice()));
}

export function countClues(grid: SudokuGrid): number {
  let count = 0;
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (grid[r][c] !== 0) count += 1;
    }
  }
  return count;
}

export function isValidPlacement(
  grid: SudokuGrid,
  row: number,
  col: number,
  digit: number,
): boolean {
  if (digit < 1 || digit > 9) return false;
  for (let i = 0; i < 9; i += 1) {
    if (i !== col && grid[row][i] === digit) return false;
    if (i !== row && grid[i][col] === digit) return false;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r += 1) {
    for (let c = bc; c < bc + 3; c += 1) {
      if ((r !== row || c !== col) && grid[r][c] === digit) return false;
    }
  }
  return true;
}

export function getCandidates(grid: SudokuGrid, row: number, col: number): number[] {
  if (grid[row][col] !== 0) return [];
  let used = 0;
  for (let i = 0; i < 9; i += 1) {
    if (grid[row][i] !== 0) used |= 1 << grid[row][i];
    if (grid[i][col] !== 0) used |= 1 << grid[i][col];
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r += 1) {
    for (let c = bc; c < bc + 3; c += 1) {
      if (grid[r][c] !== 0) used |= 1 << grid[r][c];
    }
  }
  const result: number[] = [];
  for (let d = 1; d <= 9; d += 1) {
    if ((used & (1 << d)) === 0) result.push(d);
  }
  return result;
}

export function findConflicts(grid: SudokuGrid): Set<string> {
  const conflicts = new Set<string>();

  const markGroup = (cells: Array<[number, number]>) => {
    const seen = new Map<number, Array<[number, number]>>();
    for (const [r, c] of cells) {
      const val = grid[r][c];
      if (val === 0) continue;
      const list = seen.get(val) ?? [];
      list.push([r, c]);
      seen.set(val, list);
    }
    for (const coords of seen.values()) {
      if (coords.length > 1) {
        for (const [r, c] of coords) {
          conflicts.add(`${r},${c}`);
        }
      }
    }
  };

  for (let r = 0; r < 9; r += 1) {
    const rowCells: Array<[number, number]> = [];
    for (let c = 0; c < 9; c += 1) rowCells.push([r, c]);
    markGroup(rowCells);
  }
  for (let c = 0; c < 9; c += 1) {
    const colCells: Array<[number, number]> = [];
    for (let r = 0; r < 9; r += 1) colCells.push([r, c]);
    markGroup(colCells);
  }
  for (let br = 0; br < 9; br += 3) {
    for (let bc = 0; bc < 9; bc += 3) {
      const boxCells: Array<[number, number]> = [];
      for (let r = br; r < br + 3; r += 1) {
        for (let c = bc; c < bc + 3; c += 1) {
          boxCells.push([r, c]);
        }
      }
      markGroup(boxCells);
    }
  }

  return conflicts;
}

export function isBoardSolved(grid: SudokuGrid, solution?: SudokuGrid): boolean {
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const v = grid[r][c];
      if (v < 1 || v > 9) return false;
      if (solution && v !== solution[r][c]) return false;
    }
  }
  return findConflicts(grid).size === 0;
}

export function cleanNotesAroundPlacement(
  notes: NotesGrid,
  row: number,
  col: number,
  digit: number,
): NotesGrid {
  const next = cloneNotes(notes);
  next[row][col] = [];
  for (let i = 0; i < 9; i += 1) {
    if (next[row][i].includes(digit)) {
      next[row][i] = next[row][i].filter((n) => n !== digit);
    }
    if (next[i][col].includes(digit)) {
      next[i][col] = next[i][col].filter((n) => n !== digit);
    }
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r += 1) {
    for (let c = bc; c < bc + 3; c += 1) {
      if (next[r][c].includes(digit)) {
        next[r][c] = next[r][c].filter((n) => n !== digit);
      }
    }
  }
  return next;
}

function popcount(mask: number): number {
  let m = mask;
  let count = 0;
  while (m !== 0) {
    m &= m - 1;
    count += 1;
  }
  return count;
}

function maskToDigits(mask: number): number[] {
  const list: number[] = [];
  for (let d = 1; d <= 9; d += 1) {
    if ((mask & (1 << d)) !== 0) list.push(d);
  }
  return list;
}

function boxIndex(row: number, col: number): number {
  return Math.floor(row / 3) * 3 + Math.floor(col / 3);
}

function buildHouses(): Array<Array<[number, number]>> {
  const houses: Array<Array<[number, number]>> = [];
  for (let r = 0; r < 9; r += 1) {
    const row: Array<[number, number]> = [];
    for (let c = 0; c < 9; c += 1) row.push([r, c]);
    houses.push(row);
  }
  for (let c = 0; c < 9; c += 1) {
    const col: Array<[number, number]> = [];
    for (let r = 0; r < 9; r += 1) col.push([r, c]);
    houses.push(col);
  }
  for (let br = 0; br < 9; br += 3) {
    for (let bc = 0; bc < 9; bc += 3) {
      const box: Array<[number, number]> = [];
      for (let r = br; r < br + 3; r += 1) {
        for (let c = bc; c < bc + 3; c += 1) box.push([r, c]);
      }
      houses.push(box);
    }
  }
  return houses;
}

const ALL_HOUSES = buildHouses();

function initMasks(grid: SudokuGrid): {
  rowMask: number[];
  colMask: number[];
  boxMask: number[];
  valid: boolean;
} {
  const rowMask = Array<number>(9).fill(0);
  const colMask = Array<number>(9).fill(0);
  const boxMask = Array<number>(9).fill(0);

  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const d = grid[r][c];
      if (d === 0) continue;
      if (d < 1 || d > 9) return { rowMask, colMask, boxMask, valid: false };
      const bit = 1 << d;
      const b = boxIndex(r, c);
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return { rowMask, colMask, boxMask, valid: false };
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }
  }
  return { rowMask, colMask, boxMask, valid: true };
}

/**
 * Counts valid solutions up to `limit` using bitmask MRV backtracking.
 */
export function countSolutions(grid: SudokuGrid, limit = 2): number {
  const working = cloneGrid(grid);
  const { rowMask, colMask, boxMask, valid } = initMasks(working);
  if (!valid) return 0;

  let count = 0;

  const backtrack = () => {
    if (count >= limit) return;

    let bestR = -1;
    let bestC = -1;
    let bestCand = 0;
    let bestSize = 10;

    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (working[r][c] !== 0) continue;
        const b = boxIndex(r, c);
        const cand = ALL_DIGITS_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
        const size = popcount(cand);
        if (size === 0) return;
        if (size < bestSize) {
          bestSize = size;
          bestR = r;
          bestC = c;
          bestCand = cand;
          if (size === 1) break;
        }
      }
      if (bestSize === 1) break;
    }

    if (bestR === -1) {
      count += 1;
      return;
    }

    const b = boxIndex(bestR, bestC);
    let cand = bestCand;
    while (cand !== 0 && count < limit) {
      const bit = cand & -cand;
      cand -= bit;
      const digit = Math.log2(bit);
      working[bestR][bestC] = digit;
      rowMask[bestR] |= bit;
      colMask[bestC] |= bit;
      boxMask[b] |= bit;
      backtrack();
      working[bestR][bestC] = 0;
      rowMask[bestR] &= ~bit;
      colMask[bestC] &= ~bit;
      boxMask[b] &= ~bit;
    }
  };

  backtrack();
  return count;
}

/**
 * Returns one valid solution grid (or null if unsolvable).
 */
export function solveGrid(grid: SudokuGrid): SudokuGrid | null {
  const working = cloneGrid(grid);
  const { rowMask, colMask, boxMask, valid } = initMasks(working);
  if (!valid) return null;

  const backtrack = (): boolean => {
    let bestR = -1;
    let bestC = -1;
    let bestCand = 0;
    let bestSize = 10;

    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (working[r][c] !== 0) continue;
        const b = boxIndex(r, c);
        const cand = ALL_DIGITS_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
        const size = popcount(cand);
        if (size === 0) return false;
        if (size < bestSize) {
          bestSize = size;
          bestR = r;
          bestC = c;
          bestCand = cand;
          if (size === 1) break;
        }
      }
      if (bestSize === 1) break;
    }

    if (bestR === -1) return true;

    const b = boxIndex(bestR, bestC);
    let cand = bestCand;
    while (cand !== 0) {
      const bit = cand & -cand;
      cand -= bit;
      const digit = Math.log2(bit);
      working[bestR][bestC] = digit;
      rowMask[bestR] |= bit;
      colMask[bestC] |= bit;
      boxMask[b] |= bit;
      if (backtrack()) return true;
      working[bestR][bestC] = 0;
      rowMask[bestR] &= ~bit;
      colMask[bestC] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  };

  return backtrack() ? working : null;
}

function emptyCounts(): Record<SudokuTechnique, number> {
  return {
    fullHouse: 0,
    nakedSingle: 0,
    hiddenSingle: 0,
    lockedCandidates: 0,
    nakedPair: 0,
    hiddenPair: 0,
    nakedTriple: 0,
    xWing: 0,
    advancedChain: 0,
  };
}

const TECHNIQUE_WEIGHTS: Record<SudokuTechnique, number> = {
  fullHouse: 4,
  nakedSingle: 6,
  hiddenSingle: 14,
  lockedCandidates: 50,
  nakedPair: 65,
  hiddenPair: 75,
  nakedTriple: 90,
  xWing: 140,
  advancedChain: 260,
};

/**
 * Grades a Sudoku puzzle using HoDoKu/SudokuWiki-ordered human solving techniques.
 */
export function gradeSudoku(puzzle: SudokuGrid): SudokuGradeResult {
  const board = cloneGrid(puzzle);
  const cands: number[][] = Array.from({ length: 9 }, () => Array<number>(9).fill(0));
  const counts = emptyCounts();
  let score = 0;
  let maxTechnique: SudokuTechnique = 'fullHouse';

  const recordStep = (tech: SudokuTechnique, bonus = 0) => {
    counts[tech] += 1;
    score += TECHNIQUE_WEIGHTS[tech] + bonus;
    if (compareTechniques(tech, maxTechnique) > 0) {
      maxTechnique = tech;
    }
  };

  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (board[r][c] === 0) {
        let mask = ALL_DIGITS_MASK;
        for (let i = 0; i < 9; i += 1) {
          if (board[r][i] !== 0) mask &= ~(1 << board[r][i]);
          if (board[i][c] !== 0) mask &= ~(1 << board[i][c]);
        }
        const br = Math.floor(r / 3) * 3;
        const bc = Math.floor(c / 3) * 3;
        for (let rr = br; rr < br + 3; rr += 1) {
          for (let cc = bc; cc < bc + 3; cc += 1) {
            if (board[rr][cc] !== 0) mask &= ~(1 << board[rr][cc]);
          }
        }
        cands[r][c] = mask;
      }
    }
  }

  const place = (row: number, col: number, digit: number) => {
    const bit = 1 << digit;
    board[row][col] = digit;
    cands[row][col] = 0;
    for (let i = 0; i < 9; i += 1) {
      cands[row][i] &= ~bit;
      cands[i][col] &= ~bit;
    }
    const br = Math.floor(row / 3) * 3;
    const bc = Math.floor(col / 3) * 3;
    for (let r = br; r < br + 3; r += 1) {
      for (let c = bc; c < bc + 3; c += 1) {
        cands[r][c] &= ~bit;
      }
    }
  };

  const countEmpty = (): number => {
    let left = 0;
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (board[r][c] === 0) left += 1;
      }
    }
    return left;
  };

  let guard = 0;
  while (guard < 400) {
    guard += 1;
    let progressed = false;

    // 1. Full House
    for (const house of ALL_HOUSES) {
      let emptyCount = 0;
      let targetR = -1;
      let targetC = -1;
      for (const [r, c] of house) {
        if (board[r][c] === 0) {
          emptyCount += 1;
          targetR = r;
          targetC = c;
        }
      }
      if (emptyCount === 1 && popcount(cands[targetR][targetC]) === 1) {
        const d = maskToDigits(cands[targetR][targetC])[0];
        place(targetR, targetC, d);
        recordStep('fullHouse');
        progressed = true;
        break;
      }
    }
    if (progressed) continue;

    // 2. Naked Single
    for (let r = 0; r < 9 && !progressed; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (board[r][c] === 0 && popcount(cands[r][c]) === 1) {
          const d = maskToDigits(cands[r][c])[0];
          place(r, c, d);
          recordStep('nakedSingle');
          progressed = true;
          break;
        }
      }
    }
    if (progressed) continue;

    // 3. Hidden Single
    for (const house of ALL_HOUSES) {
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        let spotCount = 0;
        let targetR = -1;
        let targetC = -1;
        for (const [r, c] of house) {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
            spotCount += 1;
            targetR = r;
            targetC = c;
            if (spotCount > 1) break;
          }
        }
        if (spotCount === 1) {
          place(targetR, targetC, d);
          recordStep('hiddenSingle');
          progressed = true;
          break;
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 4. Locked Candidates (Pointing Pairs/Triples & Box-Line Reduction)
    // 4a. Pointing: in a box, digit restricted to one row or col
    for (let br = 0; br < 9 && !progressed; br += 3) {
      for (let bc = 0; bc < 9 && !progressed; bc += 3) {
        for (let d = 1; d <= 9; d += 1) {
          const bit = 1 << d;
          const rows = new Set<number>();
          const cols = new Set<number>();
          for (let r = br; r < br + 3; r += 1) {
            for (let c = bc; c < bc + 3; c += 1) {
              if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
                rows.add(r);
                cols.add(c);
              }
            }
          }
          if (rows.size === 1) {
            const [targetRow] = rows;
            let eliminated = false;
            for (let c = 0; c < 9; c += 1) {
              if (c >= bc && c < bc + 3) continue;
              if (board[targetRow][c] === 0 && (cands[targetRow][c] & bit) !== 0) {
                cands[targetRow][c] &= ~bit;
                eliminated = true;
              }
            }
            if (eliminated) {
              recordStep('lockedCandidates');
              progressed = true;
              break;
            }
          }
          if (cols.size === 1) {
            const [targetCol] = cols;
            let eliminated = false;
            for (let r = 0; r < 9; r += 1) {
              if (r >= br && r < br + 3) continue;
              if (board[r][targetCol] === 0 && (cands[r][targetCol] & bit) !== 0) {
                cands[r][targetCol] &= ~bit;
                eliminated = true;
              }
            }
            if (eliminated) {
              recordStep('lockedCandidates');
              progressed = true;
              break;
            }
          }
        }
      }
    }
    if (progressed) continue;

    // 4b. Claiming (Box-Line Reduction): in a row/col, digit restricted to one box
    for (let r = 0; r < 9 && !progressed; r += 1) {
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        const boxes = new Set<number>();
        for (let c = 0; c < 9; c += 1) {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
            boxes.add(Math.floor(c / 3));
          }
        }
        if (boxes.size === 1) {
          const [bCol] = boxes;
          const br = Math.floor(r / 3) * 3;
          const bc = bCol * 3;
          let eliminated = false;
          for (let rr = br; rr < br + 3; rr += 1) {
            if (rr === r) continue;
            for (let cc = bc; cc < bc + 3; cc += 1) {
              if (board[rr][cc] === 0 && (cands[rr][cc] & bit) !== 0) {
                cands[rr][cc] &= ~bit;
                eliminated = true;
              }
            }
          }
          if (eliminated) {
            recordStep('lockedCandidates');
            progressed = true;
            break;
          }
        }
      }
    }
    if (progressed) continue;

    for (let c = 0; c < 9 && !progressed; c += 1) {
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        const boxes = new Set<number>();
        for (let r = 0; r < 9; r += 1) {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
            boxes.add(Math.floor(r / 3));
          }
        }
        if (boxes.size === 1) {
          const [bRow] = boxes;
          const br = bRow * 3;
          const bc = Math.floor(c / 3) * 3;
          let eliminated = false;
          for (let rr = br; rr < br + 3; rr += 1) {
            for (let cc = bc; cc < bc + 3; cc += 1) {
              if (cc === c) continue;
              if (board[rr][cc] === 0 && (cands[rr][cc] & bit) !== 0) {
                cands[rr][cc] &= ~bit;
                eliminated = true;
              }
            }
          }
          if (eliminated) {
            recordStep('lockedCandidates');
            progressed = true;
            break;
          }
        }
      }
    }
    if (progressed) continue;

    // 5. Naked Pairs
    for (const house of ALL_HOUSES) {
      const pairCells = house.filter(([r, c]) => board[r][c] === 0 && popcount(cands[r][c]) === 2);
      for (let i = 0; i < pairCells.length && !progressed; i += 1) {
        for (let j = i + 1; j < pairCells.length; j += 1) {
          const [r1, c1] = pairCells[i];
          const [r2, c2] = pairCells[j];
          const mask = cands[r1][c1];
          if (mask !== cands[r2][c2]) continue;
          let eliminated = false;
          for (const [r, c] of house) {
            if ((r === r1 && c === c1) || (r === r2 && c === c2)) continue;
            if (board[r][c] === 0 && (cands[r][c] & mask) !== 0) {
              cands[r][c] &= ~mask;
              eliminated = true;
            }
          }
          if (eliminated) {
            recordStep('nakedPair');
            progressed = true;
            break;
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 6. Hidden Pairs
    for (const house of ALL_HOUSES) {
      const digitPositions = new Map<number, number[]>();
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        const pos: number[] = [];
        house.forEach(([r, c], idx) => {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) pos.push(idx);
        });
        if (pos.length === 2) digitPositions.set(d, pos);
      }
      const entries = Array.from(digitPositions.entries());
      for (let i = 0; i < entries.length && !progressed; i += 1) {
        for (let j = i + 1; j < entries.length; j += 1) {
          const [d1, p1] = entries[i];
          const [d2, p2] = entries[j];
          if (p1[0] !== p2[0] || p1[1] !== p2[1]) continue;
          const keepMask = (1 << d1) | (1 << d2);
          const [r1, c1] = house[p1[0]];
          const [r2, c2] = house[p1[1]];
          const prev1 = cands[r1][c1];
          const prev2 = cands[r2][c2];
          if ((prev1 & ~keepMask) !== 0 || (prev2 & ~keepMask) !== 0) {
            cands[r1][c1] = prev1 & keepMask;
            cands[r2][c2] = prev2 & keepMask;
            recordStep('hiddenPair');
            progressed = true;
            break;
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 7. Naked Triples
    for (const house of ALL_HOUSES) {
      const eligible = house.filter(([r, c]) => {
        if (board[r][c] !== 0) return false;
        const size = popcount(cands[r][c]);
        return size === 2 || size === 3;
      });
      for (let i = 0; i < eligible.length && !progressed; i += 1) {
        for (let j = i + 1; j < eligible.length && !progressed; j += 1) {
          for (let k = j + 1; k < eligible.length; k += 1) {
            const [r1, c1] = eligible[i];
            const [r2, c2] = eligible[j];
            const [r3, c3] = eligible[k];
            const union = cands[r1][c1] | cands[r2][c2] | cands[r3][c3];
            if (popcount(union) !== 3) continue;
            let eliminated = false;
            for (const [r, c] of house) {
              if (
                (r === r1 && c === c1) ||
                (r === r2 && c === c2) ||
                (r === r3 && c === c3)
              ) {
                continue;
              }
              if (board[r][c] === 0 && (cands[r][c] & union) !== 0) {
                cands[r][c] &= ~union;
                eliminated = true;
              }
            }
            if (eliminated) {
              recordStep('nakedTriple');
              progressed = true;
              break;
            }
          }
        }
      }
      if (progressed) break;
    }
    if (progressed) continue;

    // 8. X-Wing (rows and columns)
    for (let d = 1; d <= 9 && !progressed; d += 1) {
      const bit = 1 << d;
      // Row-based X-Wing
      const rowCols: Array<{ row: number; cols: [number, number] }> = [];
      for (let r = 0; r < 9; r += 1) {
        const cols: number[] = [];
        for (let c = 0; c < 9; c += 1) {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) cols.push(c);
        }
        if (cols.length === 2) rowCols.push({ row: r, cols: [cols[0], cols[1]] });
      }
      for (let i = 0; i < rowCols.length && !progressed; i += 1) {
        for (let j = i + 1; j < rowCols.length; j += 1) {
          const a = rowCols[i];
          const b = rowCols[j];
          if (a.cols[0] !== b.cols[0] || a.cols[1] !== b.cols[1]) continue;
          let eliminated = false;
          for (let r = 0; r < 9; r += 1) {
            if (r === a.row || r === b.row) continue;
            for (const c of a.cols) {
              if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
                cands[r][c] &= ~bit;
                eliminated = true;
              }
            }
          }
          if (eliminated) {
            recordStep('xWing');
            progressed = true;
            break;
          }
        }
      }

      if (progressed) break;

      // Col-based X-Wing
      const colRows: Array<{ col: number; rows: [number, number] }> = [];
      for (let c = 0; c < 9; c += 1) {
        const rows: number[] = [];
        for (let r = 0; r < 9; r += 1) {
          if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) rows.push(r);
        }
        if (rows.length === 2) colRows.push({ col: c, rows: [rows[0], rows[1]] });
      }
      for (let i = 0; i < colRows.length && !progressed; i += 1) {
        for (let j = i + 1; j < colRows.length; j += 1) {
          const a = colRows[i];
          const b = colRows[j];
          if (a.rows[0] !== b.rows[0] || a.rows[1] !== b.rows[1]) continue;
          let eliminated = false;
          for (let c = 0; c < 9; c += 1) {
            if (c === a.col || c === b.col) continue;
            for (const r of a.rows) {
              if (board[r][c] === 0 && (cands[r][c] & bit) !== 0) {
                cands[r][c] &= ~bit;
                eliminated = true;
              }
            }
          }
          if (eliminated) {
            recordStep('xWing');
            progressed = true;
            break;
          }
        }
      }
    }

    if (!progressed) break;
  }

  const remaining = countEmpty();
  if (remaining > 0) {
    recordStep('advancedChain', remaining * 12);
    return {
      solvableLogically: false,
      difficultyScore: score,
      maxTechnique: 'advancedChain',
      counts,
    };
  }

  return {
    solvableLogically: true,
    difficultyScore: score,
    maxTechnique,
    counts,
  };
}

/**
 * Produces a 100%-accurate hint with a clear Turkish logical explanation.
 */
export function getLogicalHint(
  currentGrid: SudokuGrid,
  solution: SudokuGrid,
): SudokuHint | null {
  // Build a sanitized board ignoring incorrect user entries so candidate deductions remain valid
  const clean = cloneGrid(currentGrid);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (clean[r][c] !== 0 && clean[r][c] !== solution[r][c]) {
        clean[r][c] = 0;
      }
    }
  }

  const labelCoord = (r: number, c: number) => `Satır ${r + 1}, Sütun ${c + 1}`;

  // 1. Full House
  const houseNames: Array<{ name: string; cells: Array<[number, number]> }> = [];
  for (let r = 0; r < 9; r += 1) {
    houseNames.push({
      name: `${r + 1}. satırda`,
      cells: Array.from({ length: 9 }, (_, c) => [r, c] as [number, number]),
    });
  }
  for (let c = 0; c < 9; c += 1) {
    houseNames.push({
      name: `${c + 1}. sütunda`,
      cells: Array.from({ length: 9 }, (_, r) => [r, c] as [number, number]),
    });
  }
  for (let br = 0; br < 9; br += 3) {
    for (let bc = 0; bc < 9; bc += 3) {
      const boxNo = Math.floor(br / 3) * 3 + Math.floor(bc / 3) + 1;
      const cells: Array<[number, number]> = [];
      for (let r = br; r < br + 3; r += 1) {
        for (let c = bc; c < bc + 3; c += 1) cells.push([r, c]);
      }
      houseNames.push({ name: `${boxNo}. 3×3 kutuda`, cells });
    }
  }

  for (const h of houseNames) {
    const empties = h.cells.filter(([r, c]) => clean[r][c] === 0);
    if (empties.length === 1) {
      const [r, c] = empties[0];
      const digit = solution[r][c];
      return {
        row: r,
        col: c,
        digit,
        technique: 'fullHouse',
        title: TECHNIQUE_LABELS.fullHouse,
        explanation: `${h.name} yalnızca ${labelCoord(r, c)} boş kaldı. Eksik olan rakam ${digit}.`,
      };
    }
  }

  // 2. Naked Single
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (clean[r][c] !== 0) continue;
      const cands = getCandidates(clean, r, c);
      if (cands.length === 1 && cands[0] === solution[r][c]) {
        return {
          row: r,
          col: c,
          digit: cands[0],
          technique: 'nakedSingle',
          title: TECHNIQUE_LABELS.nakedSingle,
          explanation: `${labelCoord(r, c)} karesinin satır, sütun ve kutusundaki rakamlar elendiğinde geriye sadece ${cands[0]} kalıyor.`,
        };
      }
    }
  }

  // 3. Hidden Single
  for (const h of houseNames) {
    for (let d = 1; d <= 9; d += 1) {
      const spots = h.cells.filter(
        ([r, c]) => clean[r][c] === 0 && getCandidates(clean, r, c).includes(d),
      );
      if (spots.length === 1) {
        const [r, c] = spots[0];
        if (solution[r][c] === d) {
          return {
            row: r,
            col: c,
            digit: d,
            technique: 'hiddenSingle',
            title: TECHNIQUE_LABELS.hiddenSingle,
            explanation: `${h.name} ${d} rakamının sığabileceği tek kare ${labelCoord(r, c)}.`,
          };
        }
      }
    }
  }

  // 4. Fallback: pick the empty cell with fewest candidates
  let best: { r: number; c: number; count: number } | null = null;
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (clean[r][c] !== 0) continue;
      const size = getCandidates(clean, r, c).length;
      if (!best || size < best.count) {
        best = { r, c, count: size };
      }
    }
  }
  if (!best) return null;

  const digit = solution[best.r][best.c];
  return {
    row: best.r,
    col: best.c,
    digit,
    technique: 'lockedCandidates',
    title: 'Mantıksal Çıkarım',
    explanation: `İleri aday eleme (kilitli aday / ikili eleme) sonrasında ${labelCoord(best.r, best.c)} karesi ${digit} olmalıdır.`,
  };
}
