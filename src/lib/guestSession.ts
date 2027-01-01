import type { GuestSessionResponse } from '../shared/roomContracts';

const GUEST_STORAGE_KEY = 'playtogether_guest_session';
const ROOM_TOKENS_KEY = 'playtogether_room_tokens';
const REFRESH_MARGIN_MS = 60_000;

// In-memory fallbacks protect active sessions on iOS Safari / WebViews when storage is restricted or transient
let memorySession: GuestSessionResponse | null = null;
const memoryRoomTokens = new Map<string, string>();

function parseSession(raw: string | null): GuestSessionResponse | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GuestSessionResponse>;
    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.token !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      displayName: parsed.displayName,
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      ...(typeof parsed.avatar === 'string' && parsed.avatar ? { avatar: parsed.avatar } : {}),
      ...(typeof parsed.color === 'string' && parsed.color ? { color: parsed.color } : {}),
    };
  } catch {
    return null;
  }
}

function readRaw(storage: Storage | undefined, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeRaw(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // ignore quota / private-mode storage errors
  }
}

function removeRaw(storage: Storage | undefined, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function getLocal(): Storage | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function getSession(): Storage | undefined {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined;
}

function readRoomTokenMap(): Record<string, string> {
  const fromLocal = readRaw(getLocal(), ROOM_TOKENS_KEY);
  const fromSession = readRaw(getSession(), ROOM_TOKENS_KEY);
  const merged: Record<string, string> = {};

  for (const raw of [fromLocal, fromSession]) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.startsWith('gt.')) {
          merged[k] = v;
        }
      }
    } catch {
      // ignore corrupted entry
    }
  }

  for (const [k, v] of memoryRoomTokens.entries()) {
    merged[k] = v;
  }
  return merged;
}

export function rememberRoomToken(roomId: string, token: string): void {
  if (!roomId || !token.startsWith('gt.')) return;
  memoryRoomTokens.set(roomId, token);
  const map = readRoomTokenMap();
  map[roomId] = token;
  // Cap persisted entries to the 10 most recent rooms
  const keys = Object.keys(map);
  if (keys.length > 10) {
    for (const oldKey of keys.slice(0, keys.length - 10)) {
      delete map[oldKey];
      memoryRoomTokens.delete(oldKey);
    }
  }
  const serialized = JSON.stringify(map);
  writeRaw(getLocal(), ROOM_TOKENS_KEY, serialized);
  writeRaw(getSession(), ROOM_TOKENS_KEY, serialized);
}

export function getRememberedRoomToken(roomId?: string): string | null {
  if (!roomId) return null;
  const fromMem = memoryRoomTokens.get(roomId);
  if (fromMem) return fromMem;
  const map = readRoomTokenMap();
  return map[roomId] ?? null;
}

export function forgetRoomToken(roomId: string): void {
  if (!roomId) return;
  memoryRoomTokens.delete(roomId);
  const map = readRoomTokenMap();
  if (!(roomId in map)) return;
  delete map[roomId];
  const serialized = JSON.stringify(map);
  writeRaw(getLocal(), ROOM_TOKENS_KEY, serialized);
  writeRaw(getSession(), ROOM_TOKENS_KEY, serialized);
}

/**
 * Returns the cached guest session without prematurely discarding near-expiry tokens,
 * so ensureGuestSession can refresh while preserving the exact same guest UID.
 */
export function loadCachedGuestSession(): GuestSessionResponse | null {
  if (memorySession) return memorySession;

  const fromLocal = parseSession(readRaw(getLocal(), GUEST_STORAGE_KEY));
  if (fromLocal) {
    memorySession = fromLocal;
    writeRaw(getSession(), GUEST_STORAGE_KEY, JSON.stringify(fromLocal));
    return fromLocal;
  }

  const fromSession = parseSession(readRaw(getSession(), GUEST_STORAGE_KEY));
  if (fromSession) {
    memorySession = fromSession;
    writeRaw(getLocal(), GUEST_STORAGE_KEY, JSON.stringify(fromSession));
    return fromSession;
  }

  return null;
}

export function saveCachedGuestSession(session: GuestSessionResponse): void {
  memorySession = session;
  const serialized = JSON.stringify(session);
  writeRaw(getLocal(), GUEST_STORAGE_KEY, serialized);
  writeRaw(getSession(), GUEST_STORAGE_KEY, serialized);
}

export function clearCachedGuestSession(): void {
  memorySession = null;
  removeRaw(getLocal(), GUEST_STORAGE_KEY);
  removeRaw(getSession(), GUEST_STORAGE_KEY);
}

let inFlightSession: Promise<GuestSessionResponse> | null = null;

export async function ensureGuestSession(
  preferredDisplayName?: string,
  roomId?: string,
  profile?: { avatar?: string; color?: string },
): Promise<GuestSessionResponse> {
  const cleanName = preferredDisplayName?.replace(/\s+/g, ' ').trim().slice(0, 24) || '';
  const cleanAvatar = profile?.avatar?.trim() || '';
  const cleanColor = profile?.color?.trim() || '';
  const rememberedRoomToken = getRememberedRoomToken(roomId);
  const cached = loadCachedGuestSession();

  const isFresh =
    cached !== null && cached.expiresAt > Date.now() + REFRESH_MARGIN_MS;

  if (
    isFresh &&
    (!cleanName || cached.displayName === cleanName) &&
    (!cleanAvatar || cached.avatar === cleanAvatar) &&
    (!cleanColor || cached.color === cleanColor)
  ) {
    return cached;
  }

  if (inFlightSession) {
    return inFlightSession;
  }

  const refreshBearer = cached?.token ?? rememberedRoomToken ?? null;
  const bodyPayload: Record<string, string> = {};
  if (cleanName) bodyPayload.displayName = cleanName;
  if (cleanAvatar) bodyPayload.avatar = cleanAvatar;
  if (cleanColor) bodyPayload.color = cleanColor;

  inFlightSession = (async () => {
    const res = await fetch('/api/guest/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(refreshBearer ? { Authorization: `Bearer ${refreshBearer}` } : {}),
      },
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(data.message || 'Misafir oturumu oluşturulamadı.');
    }

    const session = (await res.json()) as GuestSessionResponse;
    saveCachedGuestSession(session);
    if (roomId) {
      rememberRoomToken(roomId, session.token);
    }
    return session;
  })().finally(() => {
    inFlightSession = null;
  });

  return inFlightSession;
}

/**
 * Returns the best guest token for a specific room, preferring the room's remembered
 * token if the general session cache was lost or replaced on mobile.
 */
export async function getGuestTokenForRoom(
  preferredDisplayName?: string,
  roomId?: string,
  profile?: { avatar?: string; color?: string },
): Promise<string> {
  const remembered = getRememberedRoomToken(roomId);
  if (remembered) {
    return remembered;
  }
  const session = await ensureGuestSession(preferredDisplayName, roomId, profile);
  return session.token;
}
