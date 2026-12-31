import { BOARD_SIZE } from './config';
import type { GameState } from './types';

const STORAGE_KEY = 'playtogether.wordgame.state.v2';

function isValidGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<GameState>;
  if (candidate.language !== 'tr' && candidate.language !== 'en') return false;
  if (!Array.isArray(candidate.board) || candidate.board.length !== BOARD_SIZE) return false;
  if (!Array.isArray(candidate.players) || candidate.players.length < 2 || candidate.players.length > 4) {
    return false;
  }
  if (!Array.isArray(candidate.bag)) return false;
  if (typeof candidate.currentPlayerIndex !== 'number') return false;
  if (candidate.currentPlayerIndex < 0 || candidate.currentPlayerIndex >= candidate.players.length) {
    return false;
  }
  if (candidate.status !== 'playing' && candidate.status !== 'finished') return false;
  return true;
}

export function saveGameState(state: GameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Depolama kotası dolu veya gizli modda erişim kapalı olabilir; sessizce devam edilir.
  }
}

export function loadGameState(): { state: GameState | null; corrupted: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: null, corrupted: false };
    const parsed: unknown = JSON.parse(raw);
    if (!isValidGameState(parsed)) {
      localStorage.removeItem(STORAGE_KEY);
      return { state: null, corrupted: true };
    }
    return { state: parsed, corrupted: false };
  } catch {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    return { state: null, corrupted: true };
  }
}

export function clearGameState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
