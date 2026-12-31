import { describe, expect, it } from 'vitest';
import { CENTER_POS, RACK_SIZE, getLetterPoints, getTotalBagCount } from '../config';
import { createDictionary } from '../dictionary';
import {
  createGame,
  determineStartingPlayer,
  handleTurnTimeout,
  passTurn,
  playMove,
  swapTiles,
} from '../engine';
import type { GameState, Language, Tile } from '../types';

function makeTiles(letters: string, language: Language, prefix = 'e'): Tile[] {
  return [...letters].map((letter, idx) => ({
    id: `${prefix}-${idx}-${letter}`,
    letter,
    points: getLetterPoints(letter, language),
  }));
}

function deterministicRng(seed = 0.42): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function setPlayerRack(state: GameState, playerIndex: number, tiles: Tile[]): GameState {
  return {
    ...state,
    players: state.players.map((p, idx) => (idx === playerIndex ? { ...p, rack: tiles } : p)),
  };
}

describe('word game engine (100 tiles, starting draw & end-game adjustments)', () => {
  const trDict = createDictionary('tr');

  it('has exactly 100 tiles for both Turkish and English (including 2 blank jokers)', () => {
    expect(getTotalBagCount('tr')).toBe(100);
    expect(getTotalBagCount('en')).toBe(100);

    const gTr = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'tr',
      rng: deterministicRng(),
    });
    expect(gTr.bag.length).toBe(100 - 2 * RACK_SIZE);
    const allTrTiles = [...gTr.bag, ...gTr.players.flatMap((p) => p.rack)];
    expect(allTrTiles.filter((t) => t.isBlank)).toHaveLength(2);
    expect(gTr.startingDraw).toHaveLength(2);
  });

  it('selects starter closest to A, with BOŞ/blank joker winning immediately', () => {
    const players = [
      { id: 'p1', name: 'Ayşe' },
      { id: 'p2', name: 'Mehmet' },
      { id: 'p3', name: 'Zeynep' },
    ];
    // rng returning 0 preserves array order in shuffleArray reverse loop? Let's just pass deterministic non-shuffling rng:
    const identityRng = () => 0.999999; // j = i, so order stays unchanged

    const bagAZ: Tile[] = [
      { id: '1', letter: 'Z', points: 4 },
      { id: '2', letter: 'A', points: 1 },
      { id: '3', letter: 'M', points: 2 },
    ];
    const drawA = determineStartingPlayer(players, bagAZ, 'tr', identityRng);
    expect(drawA.starterIndex).toBe(1); // Mehmet drew A

    const bagBlank: Tile[] = [
      { id: '1', letter: 'A', points: 1 },
      { id: '2', letter: 'B', points: 3 },
      { id: '3', letter: '', points: 0, isBlank: true },
    ];
    const drawBlank = determineStartingPlayer(players, bagBlank, 'tr', identityRng);
    expect(drawBlank.starterIndex).toBe(2); // Zeynep drew BOŞ
    expect(drawBlank.startingDraw[2].isBlank).toBe(true);
  });

  it('creates 2, 3, and 4 player games and rejects invalid player counts', () => {
    const g2 = createGame({
      players: [{ name: 'A' }, { name: 'B' }],
      language: 'tr',
      rng: deterministicRng(),
    });
    expect(g2.players).toHaveLength(2);

    const g3 = createGame({
      players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      language: 'en',
      rng: deterministicRng(),
    });
    expect(g3.players).toHaveLength(3);
    expect(g3.bag.length).toBe(100 - 3 * RACK_SIZE);

    const g4 = createGame({
      players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }],
      language: 'tr',
      rng: deterministicRng(),
    });
    expect(g4.players).toHaveLength(4);
    expect(g4.players.every((p) => p.rack.length === RACK_SIZE)).toBe(true);

    expect(() => createGame({ players: [{ name: 'Solo' }], language: 'tr' })).toThrow();
    expect(() =>
      createGame({
        players: [{ name: '1' }, { name: '2' }, { name: '3' }, { name: '4' }, { name: '5' }],
        language: 'tr',
      }),
    ).toThrow();
  });

  it('commits a valid move, updates score, refills rack, and rotates turns', () => {
    const tiles = [...makeTiles('OYUN', 'tr'), ...makeTiles('ABC', 'tr', 'extra')];
    const initial = setPlayerRack(
      createGame({
        players: [{ name: 'Ayşe' }, { name: 'Mehmet' }, { name: 'Zeynep' }],
        language: 'tr',
        skipStartingDraw: true,
        rng: deterministicRng(),
      }),
      0,
      tiles,
    );

    const placements = tiles.slice(0, 4).map((tile, i) => ({
      row: CENTER_POS,
      col: CENTER_POS - 2 + i,
      tile,
    }));

    const result = playMove(initial, initial.players[0].id, placements, trDict, { timestamp: 1000 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.players[0].score).toBe(16);
    expect(result.state.players[0].rack).toHaveLength(RACK_SIZE);
    expect(result.state.bag.length).toBe(initial.bag.length - 4);
    expect(result.state.currentPlayerIndex).toBe(1);
    expect(result.state.isFirstMove).toBe(false);
    expect(result.state.history[0].words).toEqual(['OYUN']);
    expect(result.state.history[0].score).toBe(16);
  });

  it('applies exact rule-sheet end-of-game rack adjustment when a player empties their rack', () => {
    const p1Tiles = makeTiles('EV', 'tr', 'p1'); // E(1) + V(7) = 8 * 2(H8) = 16
    const p2Leftover = makeTiles('AE', 'tr', 'p2'); // A(1) + E(1) = 2 remaining

    let initial = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    initial = {
      ...initial,
      bag: [],
      players: [
        { ...initial.players[0], score: 20, rack: p1Tiles },
        { ...initial.players[1], score: 30, rack: p2Leftover },
      ],
    };

    const placements = p1Tiles.map((tile, i) => ({ row: CENTER_POS, col: CENTER_POS + i, tile }));
    const res = playMove(initial, initial.players[0].id, placements, trDict);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.state.status).toBe('finished');
    // Ayşe: 20 + 16(EV) + 2(Mehmet's A+E) = 38
    // Mehmet: 30 - 2(remaining A+E) = 28
    expect(res.state.players[0].score).toBe(38);
    expect(res.state.players[1].score).toBe(28);
    expect(res.state.endAdjustments?.[0].delta).toBe(2);
    expect(res.state.endAdjustments?.[1].delta).toBe(-2);
    expect(res.state.winnerIds).toEqual([initial.players[0].id]);
  });

  it('ends the game after consecutive passes reach 2x player count and deducts leftover tiles', () => {
    let state = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    state = {
      ...state,
      players: [
        { ...state.players[0], score: 25, rack: makeTiles('AE', 'tr', 'a') }, // -2 -> 23
        { ...state.players[1], score: 40, rack: makeTiles('Z', 'tr', 'b') }, // -4 -> 36
      ],
    };

    for (let i = 0; i < 4; i++) {
      const active = state.players[state.currentPlayerIndex];
      const res = passTurn(state, active.id);
      expect(res.ok).toBe(true);
      if (res.ok) state = res.state;
    }

    expect(state.status).toBe('finished');
    expect(state.players[0].score).toBe(23);
    expect(state.players[1].score).toBe(36);
    expect(state.winnerIds).toEqual([state.players[1].id]);
  });

  it('swaps tiles when bag has enough tiles and errors when bag is insufficient', () => {
    const state = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
      rng: deterministicRng(),
    });
    const active = state.players[0];
    const swapIds = active.rack.slice(0, 2).map((t) => t.id);

    const swapped = swapTiles(state, active.id, swapIds, { rng: deterministicRng(0.91) });
    expect(swapped.ok).toBe(true);
    if (swapped.ok) {
      expect(swapped.state.currentPlayerIndex).toBe(1);
      expect(swapped.state.players[0].rack).toHaveLength(RACK_SIZE);
      expect(swapped.state.bag.length).toBe(state.bag.length);
      expect(swapped.state.history[0].type).toBe('swap');
    }

    const emptyBagState = { ...state, bag: [] };
    const failed = swapTiles(emptyBagState, active.id, swapIds);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.errorCode).toBe('INSUFFICIENT_BAG_TILES');
    }
  });

  it('records timeout as an automatic pass and rotates turn', () => {
    const state = createGame({
      players: [{ name: 'Ayşe' }, { name: 'Mehmet' }],
      language: 'tr',
      skipStartingDraw: true,
    });
    const res = handleTurnTimeout(state);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.state.currentPlayerIndex).toBe(1);
    expect(res.state.history[0].type).toBe('timeout');
  });
});
