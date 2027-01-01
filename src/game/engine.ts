import {
  ALPHABET_ORDER,
  BOARD_MULTIPLIERS,
  BOARD_SIZE,
  DEFAULT_PLAYER_PRESETS,
  DEFAULT_TURN_DURATION_SEC,
  LETTER_TABLES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RACK_SIZE,
} from './config';
import type { WordDictionary } from './dictionary';
import { normalizeWord } from './normalize';
import { calculateMoveScore } from './scoring';
import type {
  ActionResult,
  BoardCell,
  CreateGameOptions,
  EndGameAdjustment,
  GameState,
  Language,
  MoveOptions,
  MoveRecord,
  PlacedTile,
  Player,
  StartingDrawEntry,
  Tile,
} from './types';
import { validateMove } from './validation';

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createEmptyBoard(): BoardCell[][] {
  const board: BoardCell[][] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    const line: BoardCell[] = [];
    for (let col = 0; col < BOARD_SIZE; col++) {
      line.push({
        row,
        col,
        multiplier: BOARD_MULTIPLIERS[row][col],
        tile: null,
      });
    }
    board.push(line);
  }
  return board;
}

function createTileBag(language: Language, rng: () => number): Tile[] {
  const tiles: Tile[] = [];
  let seq = 1;
  for (const spec of LETTER_TABLES[language]) {
    for (let i = 0; i < spec.count; i++) {
      tiles.push({
        id: `${language}-${spec.isBlank ? 'BLANK' : spec.letter}-${seq++}`,
        letter: spec.isBlank ? '' : spec.letter,
        points: spec.points,
        ...(spec.isBlank ? { isBlank: true } : {}),
      });
    }
  }
  return shuffleArray(tiles, rng);
}

function makeAvatar(name: string): string {
  const clean = name.trim();
  if (!clean) return 'OY';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toLocaleUpperCase('tr-TR');
  }
  return clean.slice(0, 2).toLocaleUpperCase('tr-TR');
}

function computeWinners(players: Player[]): string[] {
  const maxScore = Math.max(...players.map((p) => p.score));
  return players.filter((p) => p.score === maxScore).map((p) => p.id);
}

function createMoveId(turn: number, timestamp: number): string {
  return `m-${turn}-${timestamp}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Fiziksel oyun kılavuzundaki başlangıç çekilişi kuralı:
 * Her oyuncu torbadan bir taş çeker; BOŞ (joker) taş doğrudan ilk başlama hakkı verir.
 * Aksi halde alfabede "A" harfine en yakın olan oyuncu oyuna ilk başlar.
 * Çekilen taşlar ardından torbaya geri bırakılıp karıştırılır.
 */
export function determineStartingPlayer(
  players: Array<{ id: string; name: string }>,
  bag: Tile[],
  language: Language,
  rng: () => number,
): { starterIndex: number; startingDraw: StartingDrawEntry[] } {
  const pool = shuffleArray(bag, rng);
  const alphabet = ALPHABET_ORDER[language];
  const blankLabel = language === 'tr' ? 'BOŞ' : 'BLANK';

  const startingDraw: StartingDrawEntry[] = players.map((player, idx) => {
    const drawn = pool[idx];
    return {
      playerId: player.id,
      playerName: player.name,
      letter: drawn.isBlank ? blankLabel : drawn.letter,
      isBlank: Boolean(drawn.isBlank),
    };
  });

  let bestIndex = 0;
  let bestRank = Infinity;

  startingDraw.forEach((entry, idx) => {
    const rank = entry.isBlank ? -1 : alphabet.indexOf(entry.letter);
    const normalizedRank = rank === -1 && !entry.isBlank ? alphabet.length : rank;
    if (normalizedRank < bestRank) {
      bestRank = normalizedRank;
      bestIndex = idx;
    }
  });

  return { starterIndex: bestIndex, startingDraw };
}

/**
 * Fiziksel oyun kılavuzundaki oyun sonu puan ayarlaması:
 * - Elinde taş kalan her oyuncudan, kalan taşlarının puan toplamı düşülür.
 * - Tüm taşlarını bitirmiş (rafı boş) oyuncu varsa, diğer oyuncuların elinde
 *   kalan taşların toplam puanı bu oyuncuya eklenir.
 */
function finalizeGameScores(players: Player[]): {
  adjustedPlayers: Player[];
  endAdjustments: EndGameAdjustment[];
  winnerIds: string[];
} {
  const remainingTotals = players.map((p) =>
    p.rack.reduce((sum, tile) => sum + (tile.isBlank ? 0 : tile.points), 0),
  );
  const totalLeftoverAll = remainingTotals.reduce((a, b) => a + b, 0);
  const finishers = players.map((p) => p.rack.length === 0);
  const finisherCount = finishers.filter(Boolean).length;

  const endAdjustments: EndGameAdjustment[] = players.map((p, idx) => {
    const remaining = remainingTotals[idx];
    let delta = -remaining;
    if (finishers[idx] && finisherCount > 0) {
      delta = Math.floor(totalLeftoverAll / finisherCount);
    }
    return {
      playerId: p.id,
      playerName: p.name,
      remainingRackPoints: remaining,
      delta,
    };
  });

  const adjustedPlayers = players.map((p, idx) => ({
    ...p,
    score: p.score + endAdjustments[idx].delta,
  }));

  return {
    adjustedPlayers,
    endAdjustments,
    winnerIds: computeWinners(adjustedPlayers),
  };
}

/**
 * 2–4 oyunculu yeni bir kelime oyunu durumu oluşturur.
 */
export function createGame(options: CreateGameOptions): GameState {
  const { players: playerInputs, language, turnDurationSec = DEFAULT_TURN_DURATION_SEC } = options;
  const rng = options.rng ?? Math.random;

  if (playerInputs.length < MIN_PLAYERS || playerInputs.length > MAX_PLAYERS) {
    throw new Error(`Oyuncu sayısı ${MIN_PLAYERS} ile ${MAX_PLAYERS} arasında olmalıdır.`);
  }

  const basePlayers = playerInputs.map((input, idx) => {
    const preset = DEFAULT_PLAYER_PRESETS[idx % DEFAULT_PLAYER_PRESETS.length];
    const name = input.name.trim() || preset.name;
    return {
      id: input.id ?? `player-${idx + 1}`,
      name,
      avatar: input.avatar ?? makeAvatar(name),
      color: input.color ?? preset.color,
    };
  });

  let bag = createTileBag(language, rng);
  let starterIndex = 0;
  let startingDraw: StartingDrawEntry[] | undefined;

  if (!options.skipStartingDraw) {
    const draw = determineStartingPlayer(basePlayers, bag, language, rng);
    starterIndex = draw.starterIndex;
    startingDraw = draw.startingDraw;
    // Çekilen taşlar torbaya geri bırakılıp yeniden karıştırılır.
    bag = shuffleArray(bag, rng);
  }

  const players: Player[] = basePlayers.map((bp) => ({
    ...bp,
    score: 0,
    rack: bag.splice(0, RACK_SIZE),
  }));

  return {
    id: options.gameId ?? `pt-${Date.now()}`,
    language,
    board: createEmptyBoard(),
    bag,
    players,
    currentPlayerIndex: starterIndex,
    turnNumber: 1,
    turnDurationSec,
    consecutivePasses: 0,
    isFirstMove: true,
    status: 'playing',
    winnerIds: [],
    history: [],
    ...(startingDraw ? { startingDraw } : {}),
  };
}

/**
 * Aktif oyuncunun hamlesini doğrular, puanlar, tahtaya işler ve sırayı ilerletir.
 */
export function playMove(
  state: GameState,
  playerId: string,
  placements: PlacedTile[],
  dictionary: WordDictionary,
  options?: MoveOptions,
): ActionResult {
  const validation = validateMove(state, playerId, placements, dictionary, {
    isConnected: options?.isConnected,
  });

  if (!validation.valid) {
    return {
      ok: false,
      errorCode: validation.errorCode,
      message: validation.message,
      invalidWords: validation.invalidWords,
    };
  }

  const breakdown = calculateMoveScore(state.board, placements, validation.formedWords);
  const timestamp = options?.timestamp ?? Date.now();

  const nextBoard = state.board.map((row) => row.map((cell) => ({ ...cell })));
  const usedIds = new Set<string>();
  const activePlayer = state.players[state.currentPlayerIndex];

  for (const p of placements) {
    const rackTile = activePlayer.rack.find((t) => t.id === p.tile.id)!;
    const placedTile: Tile = rackTile.isBlank
      ? {
          ...rackTile,
          letter: normalizeWord(p.assignedLetter ?? '', state.language),
          points: 0,
          isBlank: true,
        }
      : rackTile;
    nextBoard[p.row][p.col].tile = placedTile;
    usedIds.add(rackTile.id);
  }

  const nextBag = [...state.bag];
  const remainingRack = activePlayer.rack.filter((t) => !usedIds.has(t.id));
  const needed = Math.max(0, RACK_SIZE - remainingRack.length);
  const drawn = nextBag.splice(0, needed);

  let nextPlayers = state.players.map((player, idx) => {
    if (idx !== state.currentPlayerIndex) return player;
    return {
      ...player,
      score: player.score + breakdown.totalScore,
      rack: [...remainingRack, ...drawn],
    };
  });

  const record: MoveRecord = {
    id: createMoveId(state.turnNumber, timestamp),
    turn: state.turnNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: 'play',
    words: breakdown.words.map((w) => w.word),
    score: breakdown.totalScore,
    timestamp,
  };

  const emptiedRack = nextPlayers[state.currentPlayerIndex].rack.length === 0 && nextBag.length === 0;
  let nextWinnerIds: string[] = [];
  let endAdjustments: EndGameAdjustment[] | undefined;

  if (emptiedRack) {
    const finalized = finalizeGameScores(nextPlayers);
    nextPlayers = finalized.adjustedPlayers;
    nextWinnerIds = finalized.winnerIds;
    endAdjustments = finalized.endAdjustments;
  }

  return {
    ok: true,
    breakdown,
    state: {
      ...state,
      board: nextBoard,
      bag: nextBag,
      players: nextPlayers,
      currentPlayerIndex: emptiedRack
        ? state.currentPlayerIndex
        : (state.currentPlayerIndex + 1) % state.players.length,
      turnNumber: state.turnNumber + 1,
      consecutivePasses: 0,
      isFirstMove: false,
      status: emptiedRack ? 'finished' : 'playing',
      winnerIds: nextWinnerIds,
      ...(endAdjustments ? { endAdjustments } : {}),
      history: [record, ...state.history],
    },
  };
}

/**
 * Aktif oyuncu sırasını pas geçer. Tüm oyuncular art arda 2 kez pas geçerse oyun biter
 * ve kalan taş puanları skorlardan düşülür.
 */
export function passTurn(
  state: GameState,
  playerId: string,
  options?: MoveOptions & { isTimeout?: boolean },
): ActionResult {
  if (options?.isConnected === false) {
    return {
      ok: false,
      errorCode: 'CONNECTION_LOST',
      message: 'Bağlantı koptu. Pas hamlesi gönderilemedi.',
    };
  }

  if (state.status !== 'playing') {
    return {
      ok: false,
      errorCode: 'GAME_OVER',
      message: 'Oyun zaten sona erdi.',
    };
  }

  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer || activePlayer.id !== playerId) {
    return {
      ok: false,
      errorCode: 'OUT_OF_TURN',
      message: `Sıra sende değil! Şu an ${activePlayer?.name ?? 'diğer oyuncu'} oynuyor.`,
    };
  }

  const timestamp = options?.timestamp ?? Date.now();
  const nextConsecutive = state.consecutivePasses + 1;
  const shouldEnd = nextConsecutive >= state.players.length * 2;

  const record: MoveRecord = {
    id: createMoveId(state.turnNumber, timestamp),
    turn: state.turnNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: options?.isTimeout ? 'timeout' : 'pass',
    score: 0,
    timestamp,
  };

  let nextPlayers = state.players;
  let nextWinnerIds: string[] = [];
  let endAdjustments: EndGameAdjustment[] | undefined;

  if (shouldEnd) {
    const finalized = finalizeGameScores(state.players);
    nextPlayers = finalized.adjustedPlayers;
    nextWinnerIds = finalized.winnerIds;
    endAdjustments = finalized.endAdjustments;
  }

  return {
    ok: true,
    state: {
      ...state,
      players: nextPlayers,
      currentPlayerIndex: shouldEnd
        ? state.currentPlayerIndex
        : (state.currentPlayerIndex + 1) % state.players.length,
      turnNumber: state.turnNumber + 1,
      consecutivePasses: nextConsecutive,
      status: shouldEnd ? 'finished' : 'playing',
      winnerIds: nextWinnerIds,
      ...(endAdjustments ? { endAdjustments } : {}),
      history: [record, ...state.history],
    },
  };
}

/**
 * Süre dolduğunda aktif oyuncunun turunu otomatik pas geçirir.
 */
export function handleTurnTimeout(state: GameState, options?: MoveOptions): ActionResult {
  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer) {
    return {
      ok: false,
      errorCode: 'GAME_OVER',
      message: 'Aktif oyuncu bulunamadı.',
    };
  }
  return passTurn(state, activePlayer.id, { ...options, isTimeout: true });
}

/**
 * Seçilen harf taşlarını torbadaki taşlarla değiştirir ve sırayı sonraki oyuncuya geçirir.
 */
export function swapTiles(
  state: GameState,
  playerId: string,
  tileIds: string[],
  options?: MoveOptions,
): ActionResult {
  if (options?.isConnected === false) {
    return {
      ok: false,
      errorCode: 'CONNECTION_LOST',
      message: 'Bağlantı koptu. Taş değişimi yapılamadı.',
    };
  }

  if (state.status !== 'playing') {
    return {
      ok: false,
      errorCode: 'GAME_OVER',
      message: 'Oyun sona erdi.',
    };
  }

  const activePlayer = state.players[state.currentPlayerIndex];
  if (!activePlayer || activePlayer.id !== playerId) {
    return {
      ok: false,
      errorCode: 'OUT_OF_TURN',
      message: `Sıra sende değil! Şu an ${activePlayer?.name ?? 'diğer oyuncu'} oynuyor.`,
    };
  }

  if (tileIds.length === 0) {
    return {
      ok: false,
      errorCode: 'NO_TILES_PLACED',
      message: 'Değiştirmek için en az bir harf taşı seçmelisin.',
    };
  }

  const uniqueIds = Array.from(new Set(tileIds));
  const toSwap = activePlayer.rack.filter((t) => uniqueIds.includes(t.id));
  if (toSwap.length !== uniqueIds.length) {
    return {
      ok: false,
      errorCode: 'TILE_NOT_IN_RACK',
      message: 'Değiştirilmek istenen taşlar rafında bulunamadı.',
    };
  }

  if (state.bag.length < toSwap.length) {
    return {
      ok: false,
      errorCode: 'INSUFFICIENT_BAG_TILES',
      message: `Torbada yeterli taş yok (kalan: ${state.bag.length}).`,
    };
  }

  const rng = options?.rng ?? Math.random;
  const timestamp = options?.timestamp ?? Date.now();
  const nextBag = [...state.bag];
  const drawn = nextBag.splice(0, toSwap.length);
  const reshuffledBag = shuffleArray([...nextBag, ...toSwap], rng);

  const keptRack = activePlayer.rack.filter((t) => !uniqueIds.includes(t.id));
  const nextPlayers = state.players.map((p, idx) =>
    idx === state.currentPlayerIndex ? { ...p, rack: [...keptRack, ...drawn] } : p,
  );

  const record: MoveRecord = {
    id: createMoveId(state.turnNumber, timestamp),
    turn: state.turnNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    type: 'swap',
    score: 0,
    timestamp,
  };

  return {
    ok: true,
    state: {
      ...state,
      bag: reshuffledBag,
      players: nextPlayers,
      currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
      turnNumber: state.turnNumber + 1,
      consecutivePasses: 0,
      history: [record, ...state.history],
    },
  };
}

/**
 * Oyuncunun rafındaki harfleri tur hakkını harcamadan karıştırır.
 */
export function shufflePlayerRack(
  state: GameState,
  playerId: string,
  rng: () => number = Math.random,
): GameState {
  return {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, rack: shuffleArray(player.rack, rng) } : player,
    ),
  };
}
