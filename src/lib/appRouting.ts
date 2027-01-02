export type AppRoute = 'home' | 'library' | 'rooms' | 'word-game' | 'sudoku' | 'connect4' | 'chess' | 'draw';

export const ACTIVE_ROOM_STORAGE_KEY = 'playtogether_active_room';

export interface StoredActiveRoom {
  roomId: string;
  inviteToken: string | null;
  inRoom: boolean;
}

export interface InitialRouteState {
  route: AppRoute;
  initialInvite: { roomId: string; inviteToken: string | null } | null;
}

/**
 * Maps an internal app route to a clean browser URL.
 * Never exposes secret invite tokens in the address bar.
 */
export function routeToUrl(route: AppRoute, activeRoomId?: string | null): string {
  switch (route) {
    case 'library':
      return '/library';
    case 'rooms':
      return '/rooms';
    case 'sudoku':
      return '/sudoku';
    case 'connect4':
      return '/connect4';
    case 'chess':
      return '/chess';
    case 'draw': {
      const cleanId = activeRoomId?.trim();
      return cleanId ? `/draw?room=${encodeURIComponent(cleanId)}` : '/draw';
    }
    case 'word-game': {
      const cleanId = activeRoomId?.trim();
      return cleanId ? `/?room=${encodeURIComponent(cleanId)}` : '/rooms';
    }
    case 'home':
    default:
      return '/';
  }
}

/**
 * Resolves the initial app route and optional invite/reconnect target from
 * the current URL and stored active-room session metadata.
 */
export function parseInitialRouteState(
  pathname: string,
  search: string,
  stored: StoredActiveRoom | null,
): InitialRouteState {
  const params = new URLSearchParams(search);
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  const roomId = params.get('room')?.trim();

  if (normalizedPath === '/draw') {
    const queryInvite = params.get('invite')?.trim() || null;
    return {
      route: 'draw',
      initialInvite: roomId ? { roomId, inviteToken: queryInvite } : null,
    };
  }

  if (roomId) {
    const queryInvite = params.get('invite')?.trim() || null;
    const storedInvite = stored && stored.roomId === roomId ? stored.inviteToken : null;
    return {
      route: 'rooms',
      initialInvite: {
        roomId,
        inviteToken: queryInvite || storedInvite,
      },
    };
  }

  if (normalizedPath === '/sudoku') {
    return { route: 'sudoku', initialInvite: null };
  }
  if (normalizedPath === '/connect4') {
    return { route: 'connect4', initialInvite: null };
  }
  if (normalizedPath === '/chess') {
    return { route: 'chess', initialInvite: null };
  }
  if (normalizedPath === '/library') {
    return { route: 'library', initialInvite: null };
  }
  if (normalizedPath === '/rooms') {
    return { route: 'rooms', initialInvite: null };
  }

  if (stored && stored.inRoom && stored.roomId) {
    return {
      route: 'rooms',
      initialInvite: {
        roomId: stored.roomId,
        inviteToken: stored.inviteToken,
      },
    };
  }

  return { route: 'home', initialInvite: null };
}

export function loadStoredActiveRoom(): StoredActiveRoom | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      roomId?: unknown;
      inviteToken?: unknown;
      inRoom?: unknown;
    };
    if (typeof parsed.roomId !== 'string' || !parsed.roomId.trim()) return null;
    return {
      roomId: parsed.roomId.trim(),
      inviteToken:
        typeof parsed.inviteToken === 'string' ? parsed.inviteToken.trim() || null : null,
      // Backward compatibility for sessions stored before the inRoom flag existed
      inRoom: typeof parsed.inRoom === 'boolean' ? parsed.inRoom : true,
    };
  } catch {
    return null;
  }
}

export function storeActiveRoom(
  roomId: string,
  inviteToken: string | null,
  inRoom = true,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_ROOM_STORAGE_KEY,
      JSON.stringify({
        roomId: roomId.trim(),
        inviteToken: inviteToken?.trim() || null,
        inRoom,
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function setStoredActiveRoomInRoom(inRoom: boolean): void {
  const existing = loadStoredActiveRoom();
  if (!existing) return;
  storeActiveRoom(existing.roomId, existing.inviteToken, inRoom);
}

export function clearStoredActiveRoom(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
