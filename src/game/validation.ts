import { BOARD_SIZE, CENTER_POS } from './config';
import type { WordDictionary } from './dictionary';
import { isValidAlphabet, normalizeWord } from './normalize';
import type {
  BoardCell,
  ExtractedWord,
  GameState,
  PlacedTile,
  Tile,
  ValidationResult,
  WordCellRef,
} from './types';

function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

function getTileAt(
  board: BoardCell[][],
  placementMap: Map<string, Tile>,
  row: number,
  col: number,
): { tile: Tile; isNew: boolean } | null {
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
  const placed = placementMap.get(cellKey(row, col));
  if (placed) return { tile: placed, isNew: true };
  const existing = board[row][col].tile;
  if (existing) return { tile: existing, isNew: false };
  return null;
}

function extractLineWord(
  board: BoardCell[][],
  placementMap: Map<string, Tile>,
  startRow: number,
  startCol: number,
  dRow: number,
  dCol: number,
  direction: 'horizontal' | 'vertical',
): ExtractedWord | null {
  let r = startRow;
  let c = startCol;

  while (getTileAt(board, placementMap, r - dRow, c - dCol) !== null) {
    r -= dRow;
    c -= dCol;
  }

  const cells: WordCellRef[] = [];
  let word = '';
  let current = getTileAt(board, placementMap, r, c);

  while (current !== null) {
    cells.push({ row: r, col: c, tile: current.tile, isNew: current.isNew });
    word += current.tile.letter;
    r += dRow;
    c += dCol;
    current = getTileAt(board, placementMap, r, c);
  }

  if (cells.length < 2) return null;
  return { word, direction, cells };
}

/**
 * Verilen hamle sonucunda tahtada oluşan tüm kelimeleri (ana kelime ve
 * dikey/yatay kesişen çapraz kelimeler) çıkarır.
 */
export function extractFormedWords(
  board: BoardCell[][],
  placements: PlacedTile[],
): ExtractedWord[] {
  if (placements.length === 0) return [];

  const placementMap = new Map<string, Tile>();
  for (const p of placements) {
    const resolvedTile: Tile =
      p.tile.isBlank && p.assignedLetter
        ? { ...p.tile, letter: p.assignedLetter, points: 0 }
        : p.tile;
    placementMap.set(cellKey(p.row, p.col), resolvedTile);
  }

  const sameRow = placements.every((p) => p.row === placements[0].row);
  const sameCol = placements.every((p) => p.col === placements[0].col);

  const primaryDir: 'horizontal' | 'vertical' =
    placements.length === 1
      ? 'horizontal'
      : sameRow
        ? 'horizontal'
        : sameCol
          ? 'vertical'
          : 'horizontal';

  const seen = new Set<string>();
  const words: ExtractedWord[] = [];

  const addUnique = (extracted: ExtractedWord | null) => {
    if (!extracted) return;
    const first = extracted.cells[0];
    const key = `${extracted.direction}:${first.row},${first.col}:${extracted.word}`;
    if (!seen.has(key)) {
      seen.add(key);
      words.push(extracted);
    }
  };

  if (primaryDir === 'horizontal') {
    addUnique(extractLineWord(board, placementMap, placements[0].row, placements[0].col, 0, 1, 'horizontal'));
    for (const p of placements) {
      addUnique(extractLineWord(board, placementMap, p.row, p.col, 1, 0, 'vertical'));
    }
  } else {
    addUnique(extractLineWord(board, placementMap, placements[0].row, placements[0].col, 1, 0, 'vertical'));
    for (const p of placements) {
      addUnique(extractLineWord(board, placementMap, p.row, p.col, 0, 1, 'horizontal'));
    }
  }

  return words;
}

/**
 * Bir hamleyi bağlantı durumu, sıra kontrolü, tahta kuralları ve sözlük
 * geçerliliği açısından öncelik sırasıyla doğrular.
 */
export function validateMove(
  state: GameState,
  playerId: string,
  placements: PlacedTile[],
  dictionary: WordDictionary,
  options?: { isConnected?: boolean },
): ValidationResult {
  // 1. Bağlantı kontrolü
  if (options?.isConnected === false) {
    return {
      valid: false,
      errorCode: 'CONNECTION_LOST',
      message: 'Bağlantı koptu. Hamle gönderilemiyor, lütfen yeniden bağlanmayı bekleyin.',
    };
  }

  // 2. Oyun durumu kontrolü
  if (state.status !== 'playing') {
    return {
      valid: false,
      errorCode: 'GAME_OVER',
      message: 'Oyun sona erdi. Yeni bir oyun başlatabilirsiniz.',
    };
  }

  // 3. Sıra kontrolü
  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer || activePlayer.id !== playerId) {
    return {
      valid: false,
      errorCode: 'OUT_OF_TURN',
      message: `Sıra sende değil! Şu an ${activePlayer?.name ?? 'diğer oyuncu'} oynuyor.`,
    };
  }

  // 4. Taş yerleşimi var mı?
  if (placements.length === 0) {
    return {
      valid: false,
      errorCode: 'NO_TILES_PLACED',
      message: 'Onaylamak için tahtaya en az bir harf taşı yerleştirmelisin.',
    };
  }

  // 5. Tahta sınırları, çakışma ve eldeki taş sahipliği kontrolü
  const seenCells = new Set<string>();
  const usedTileIds = new Set<string>();
  const rackIds = new Set(activePlayer.rack.map((t) => t.id));
  const placementMap = new Map<string, Tile>();
  const resolvedPlacements: PlacedTile[] = [];

  for (const p of placements) {
    if (p.row < 0 || p.row >= BOARD_SIZE || p.col < 0 || p.col >= BOARD_SIZE) {
      return {
        valid: false,
        errorCode: 'OUT_OF_BOUNDS',
        message: 'Harf taşları tahta sınırları içinde olmalıdır.',
      };
    }

    const key = cellKey(p.row, p.col);
    if (seenCells.has(key)) {
      return {
        valid: false,
        errorCode: 'DUPLICATE_CELL',
        message: 'Aynı kareye birden fazla taş yerleştirilemez.',
      };
    }
    seenCells.add(key);

    if (state.board[p.row][p.col].tile !== null) {
      return {
        valid: false,
        errorCode: 'CELL_OCCUPIED',
        message: 'Dolu bir karenin üzerine yeni taş konulamaz.',
      };
    }

    if (!rackIds.has(p.tile.id) || usedTileIds.has(p.tile.id)) {
      return {
        valid: false,
        errorCode: 'TILE_NOT_IN_RACK',
        message: 'Yalnızca kendi rafındaki harf taşlarını kullanabilirsin.',
      };
    }

    const rackTile = activePlayer.rack.find((t) => t.id === p.tile.id);
    if (!rackTile || (!rackTile.isBlank && rackTile.letter !== p.tile.letter)) {
      return {
        valid: false,
        errorCode: 'TILE_NOT_IN_RACK',
        message: 'Taş bilgisi oyuncu rafıyla uyuşmuyor.',
      };
    }

    let resolvedTile: Tile = rackTile;
    let assignedLetter: string | undefined;

    if (rackTile.isBlank) {
      const normalized = normalizeWord(p.assignedLetter ?? '', dictionary.language);
      if (normalized.length !== 1 || !isValidAlphabet(normalized, dictionary.language)) {
        return {
          valid: false,
          errorCode: 'BLANK_LETTER_REQUIRED',
          message: 'BOŞ (joker) taş için geçerli bir harf seçmelisin.',
        };
      }
      assignedLetter = normalized;
      resolvedTile = { ...rackTile, letter: normalized, points: 0, isBlank: true };
    }

    usedTileIds.add(p.tile.id);
    placementMap.set(key, resolvedTile);
    resolvedPlacements.push({ row: p.row, col: p.col, tile: resolvedTile, assignedLetter });
  }

  // 6. Hizalama (aynı satır veya aynı sütun)
  const sameRow = placements.every((p) => p.row === placements[0].row);
  const sameCol = placements.every((p) => p.col === placements[0].col);

  if (!sameRow && !sameCol) {
    return {
      valid: false,
      errorCode: 'NOT_IN_LINE',
      message: 'Yerleştirilen tüm taşlar aynı satırda veya aynı sütunda olmalıdır.',
    };
  }

  // 7. Süreklilik (boşluk kontrolü)
  if (sameRow) {
    const row = placements[0].row;
    const cols = placements.map((p) => p.col);
    const minCol = Math.min(...cols);
    const maxCol = Math.max(...cols);
    for (let c = minCol; c <= maxCol; c++) {
      if (getTileAt(state.board, placementMap, row, c) === null) {
        return {
          valid: false,
          errorCode: 'GAP_IN_WORD',
          message: 'Taşlar arasında boş kare bırakılamaz.',
        };
      }
    }
  } else {
    const col = placements[0].col;
    const rows = placements.map((p) => p.row);
    const minRow = Math.min(...rows);
    const maxRow = Math.max(...rows);
    for (let r = minRow; r <= maxRow; r++) {
      if (getTileAt(state.board, placementMap, r, col) === null) {
        return {
          valid: false,
          errorCode: 'GAP_IN_WORD',
          message: 'Taşlar arasında boş kare bırakılamaz.',
        };
      }
    }
  }

  // 8. İlk hamle kuralları
  if (state.isFirstMove) {
    const coversCenter = placements.some((p) => p.row === CENTER_POS && p.col === CENTER_POS);
    if (!coversCenter) {
      return {
        valid: false,
        errorCode: 'MUST_COVER_CENTER',
        message: 'İlk hamlede kelimen merkezdeki yıldızlı (★) kareden geçmelidir.',
      };
    }
    if (placements.length < 2) {
      return {
        valid: false,
        errorCode: 'FIRST_MOVE_TOO_SHORT',
        message: 'İlk hamlede en az 2 harfli bir kelime oluşturmalısın.',
      };
    }
  } else {
    // 9. Sonraki hamlelerde mevcut taşlara temas zorunluluğu
    const isConnectedToBoard = placements.some((p) => {
      const neighbors = [
        [p.row - 1, p.col],
        [p.row + 1, p.col],
        [p.row, p.col - 1],
        [p.row, p.col + 1],
      ];
      return neighbors.some(
        ([nr, nc]) =>
          nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE && state.board[nr][nc].tile !== null,
      );
    });

    if (!isConnectedToBoard) {
      return {
        valid: false,
        errorCode: 'NOT_CONNECTED',
        message: 'Yeni taşlar tahtadaki mevcut harflerden en az birine bitişik olmalıdır.',
      };
    }
  }

  // 10. Oluşan tüm kelimeleri çıkar
  const formedWords = extractFormedWords(state.board, resolvedPlacements);
  if (formedWords.length === 0) {
    return {
      valid: false,
      errorCode: 'FIRST_MOVE_TOO_SHORT',
      message: 'En az 2 harfli geçerli bir kelime oluşturmalısın.',
    };
  }

  // 11. Sözlük doğrulaması
  const invalidWords: string[] = [];
  for (const fw of formedWords) {
    if (!dictionary.has(fw.word)) {
      invalidWords.push(fw.word);
    }
  }

  if (invalidWords.length > 0) {
    const langLabel = dictionary.language === 'tr' ? 'Türkçe' : 'İngilizce';
    return {
      valid: false,
      errorCode: 'INVALID_WORD',
      invalidWords,
      message: `Geçersiz kelime (${langLabel} sözlüğünde bulunamadı): ${invalidWords.join(', ')}`,
    };
  }

  return { valid: true, formedWords };
}
