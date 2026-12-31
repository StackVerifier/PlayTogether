import { describe, expect, it } from 'vitest';
import { CENTER_POS, getLetterPoints } from '../config';
import { createDictionary } from '../dictionary';
import { createGame } from '../engine';
import type { GameState, Language, PlacedTile, Tile } from '../types';
import { validateMove } from '../validation';

function makeTiles(letters: string, language: Language, prefix = 't'): Tile[] {
  return [...letters].map((letter, idx) => ({
    id: `${prefix}-${idx}-${letter}`,
    letter,
    points: getLetterPoints(letter, language),
  }));
}

function makeBlank(id = 'blank-1'): Tile {
  return { id, letter: '', points: 0, isBlank: true };
}

function withActiveRack(state: GameState, tiles: Tile[]): GameState {
  return {
    ...state,
    players: state.players.map((p, idx) =>
      idx === state.currentPlayerIndex ? { ...p, rack: tiles } : p,
    ),
  };
}

function placeHorizontal(row: number, startCol: number, tiles: Tile[]): PlacedTile[] {
  return tiles.map((tile, i) => ({ row, col: startCol + i, tile }));
}

function placeVertical(startRow: number, col: number, tiles: Tile[]): PlacedTile[] {
  return tiles.map((tile, i) => ({ row: startRow + i, col, tile }));
}

describe('validateMove (15x15 board & blank/joker tiles)', () => {
  const trDict = createDictionary('tr');
  const enDict = createDictionary('en');

  it('accepts a valid Turkish first move crossing H8 center star (7,7)', () => {
    const tiles = makeTiles('OYUN', 'tr');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      tiles,
    );
    const placements = placeHorizontal(CENTER_POS, CENTER_POS - 2, tiles); // H6..H9
    const result = validateMove(state, state.players[0].id, placements, trDict);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.formedWords.map((w) => w.word)).toEqual(['OYUN']);
    }
  });

  it('accepts ADET and BAHAR and rejects abbreviations like TDK', () => {
    expect(trDict.has('ADET')).toBe(true);
    expect(trDict.has('BAHAR')).toBe(true);
    expect(trDict.has('TDK')).toBe(false);
  });

  it('accepts a valid English first move crossing center star', () => {
    const tiles = makeTiles('PLAY', 'en');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Alice' }, { name: 'Bob' }],
        language: 'en',
        skipStartingDraw: true,
      }),
      tiles,
    );
    const placements = placeVertical(CENTER_POS - 1, CENTER_POS, tiles);
    const result = validateMove(state, state.players[0].id, placements, enDict);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.formedWords.map((w) => w.word)).toEqual(['PLAY']);
    }
  });

  it('supports placing a BOŞ/blank joker tile with assignedLetter and rejects missing letter', () => {
    const o = makeTiles('O', 'tr', 'o')[0];
    const blank = makeBlank('tr-blank-1'); // stands in for 'Y'
    const u = makeTiles('U', 'tr', 'u')[0];
    const n = makeTiles('N', 'tr', 'n')[0];

    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      [o, blank, u, n],
    );

    // Without assignedLetter -> BLANK_LETTER_REQUIRED
    const missingLetter = validateMove(
      state,
      state.players[0].id,
      [
        { row: CENTER_POS, col: CENTER_POS - 1, tile: o },
        { row: CENTER_POS, col: CENTER_POS, tile: blank },
        { row: CENTER_POS, col: CENTER_POS + 1, tile: u },
        { row: CENTER_POS, col: CENTER_POS + 2, tile: n },
      ],
      trDict,
    );
    expect(missingLetter.valid).toBe(false);
    if (!missingLetter.valid) {
      expect(missingLetter.errorCode).toBe('BLANK_LETTER_REQUIRED');
    }

    // With assignedLetter = 'y' (lowercase Turkish) -> normalized to 'Y', forms 'OYUN'
    const withLetter = validateMove(
      state,
      state.players[0].id,
      [
        { row: CENTER_POS, col: CENTER_POS - 1, tile: o },
        { row: CENTER_POS, col: CENTER_POS, tile: blank, assignedLetter: 'y' },
        { row: CENTER_POS, col: CENTER_POS + 1, tile: u },
        { row: CENTER_POS, col: CENTER_POS + 2, tile: n },
      ],
      trDict,
    );
    expect(withLetter.valid).toBe(true);
    if (withLetter.valid) {
      expect(withLetter.formedWords.map((w) => w.word)).toEqual(['OYUN']);
    }
  });

  it('rejects first move that does not cover H8 center star', () => {
    const tiles = makeTiles('OYUN', 'tr');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      tiles,
    );
    const result = validateMove(state, state.players[0].id, placeHorizontal(0, 0, tiles), trDict);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.errorCode).toBe('MUST_COVER_CENTER');
  });

  it('rejects a 1-letter first move', () => {
    const tiles = makeTiles('A', 'tr');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      tiles,
    );
    const result = validateMove(
      state,
      state.players[0].id,
      [{ row: CENTER_POS, col: CENTER_POS, tile: tiles[0] }],
      trDict,
    );
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.errorCode).toBe('FIRST_MOVE_TOO_SHORT');
  });

  it('rejects diagonal placements and gaps inside a word', () => {
    const tiles = makeTiles('OYUN', 'tr');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      tiles,
    );

    const diagonal: PlacedTile[] = [
      { row: 7, col: 7, tile: tiles[0] },
      { row: 8, col: 8, tile: tiles[1] },
    ];
    const diagRes = validateMove(state, state.players[0].id, diagonal, trDict);
    expect(diagRes.valid).toBe(false);
    if (!diagRes.valid) expect(diagRes.errorCode).toBe('NOT_IN_LINE');

    const gapped: PlacedTile[] = [
      { row: 7, col: 6, tile: tiles[0] },
      { row: 7, col: 7, tile: tiles[1] },
      { row: 7, col: 9, tile: tiles[2] }, // gap at col 8
    ];
    const gapRes = validateMove(state, state.players[0].id, gapped, trDict);
    expect(gapRes.valid).toBe(false);
    if (!gapRes.valid) expect(gapRes.errorCode).toBe('GAP_IN_WORD');
  });

  it('rejects out-of-turn moves and disconnected moves', () => {
    const tiles = makeTiles('OYUN', 'tr');
    const state = withActiveRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
        language: 'tr',
        skipStartingDraw: true,
      }),
      tiles,
    );
    const placements = placeHorizontal(CENTER_POS, CENTER_POS - 2, tiles);

    const outOfTurn = validateMove(state, state.players[1].id, placements, trDict);
    expect(outOfTurn.valid).toBe(false);
    if (!outOfTurn.valid) expect(outOfTurn.errorCode).toBe('OUT_OF_TURN');

    const offline = validateMove(state, state.players[0].id, placements, trDict, {
      isConnected: false,
    });
    expect(offline.valid).toBe(false);
    if (!offline.valid) expect(offline.errorCode).toBe('CONNECTION_LOST');
  });

  it('rejects occupied cells and tiles not in the active player rack', () => {
    const first = makeTiles('OYUN', 'tr', 'f');
    const state = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    state.isFirstMove = false;
    state.board[CENTER_POS][CENTER_POS].tile = first[2];

    const rack = makeTiles('AY', 'tr', 'r');
    const prepared = withActiveRack(state, rack);

    const occupiedRes = validateMove(
      prepared,
      prepared.players[0].id,
      [{ row: CENTER_POS, col: CENTER_POS, tile: rack[0] }],
      trDict,
    );
    expect(occupiedRes.valid).toBe(false);
    if (!occupiedRes.valid) expect(occupiedRes.errorCode).toBe('CELL_OCCUPIED');

    const foreignTile = { id: 'fake-1', letter: 'Z', points: 4 };
    const fakeRes = validateMove(
      prepared,
      prepared.players[0].id,
      [{ row: CENTER_POS, col: CENTER_POS + 1, tile: foreignTile }],
      trDict,
    );
    expect(fakeRes.valid).toBe(false);
    if (!fakeRes.valid) expect(fakeRes.errorCode).toBe('TILE_NOT_IN_RACK');
  });

  it('requires subsequent moves to connect to existing tiles and validates cross-words', () => {
    const baseState = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    const oyun = makeTiles('OYUN', 'tr', 'b');
    oyun.forEach((tile, i) => {
      baseState.board[CENTER_POS][5 + i].tile = tile; // H6..H9 (N at H9)
    });
    baseState.isFirstMove = false;

    const detachedTiles = makeTiles('EV', 'tr', 'd');
    const detachedState = withActiveRack(baseState, detachedTiles);
    const detachedRes = validateMove(
      detachedState,
      detachedState.players[0].id,
      placeHorizontal(0, 0, detachedTiles),
      trDict,
    );
    expect(detachedRes.valid).toBe(false);
    if (!detachedRes.valid) expect(detachedRes.errorCode).toBe('NOT_CONNECTED');

    // Valid vertical cross-word forming NE using existing N at (7,8)
    const eTile = makeTiles('E', 'tr', 'e');
    const validState = withActiveRack(baseState, eTile);
    const validCross = validateMove(
      validState,
      validState.players[0].id,
      [{ row: CENTER_POS + 1, col: 8, tile: eTile[0] }],
      trDict,
    );
    expect(validCross.valid).toBe(true);
    if (validCross.valid) {
      expect(validCross.formedWords.map((w) => w.word)).toEqual(['NE']);
    }

    // Invalid word crossing existing board
    const badTiles = makeTiles('ĞJĞ', 'tr', 'x');
    const badState = withActiveRack(baseState, badTiles);
    const badRes = validateMove(
      badState,
      badState.players[0].id,
      placeVertical(CENTER_POS + 1, 8, badTiles),
      trDict,
    );
    expect(badRes.valid).toBe(false);
    if (!badRes.valid) {
      expect(badRes.errorCode).toBe('INVALID_WORD');
      expect(badRes.invalidWords?.length).toBeGreaterThan(0);
    }
  });
});
