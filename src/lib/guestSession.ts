import type { GuestSessionResponse } from '../shared/roomContracts';

const GUEST_STORAGE_KEY = 'playtogether_guest_session';
const REFRESH_MARGIN_MS = 60_000;

export function loadCachedGuestSession(): GuestSessionResponse | null {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestSessionResponse>;
    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.token !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now() + REFRESH_MARGIN_MS
    ) {
      window.localStorage.removeItem(GUEST_STORAGE_KEY);
      return null;
    }
    return {
      uid: parsed.uid,
      displayName: parsed.displayName,
      token: parsed.token,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedGuestSession(session: GuestSessionResponse): void {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota / private-browsing storage errors
  }
}

export function clearCachedGuestSession(): void {
  try {
    window.localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

let inFlightSession: Promise<GuestSessionResponse> | null = null;

export async function ensureGuestSession(
  preferredDisplayName?: string,
): Promise<GuestSessionResponse> {
  const cleanName = preferredDisplayName?.trim().slice(0, 32) || '';
  const cached = loadCachedGuestSession();

  if (cached && (!cleanName || cached.displayName === cleanName)) {
    return cached;
  }

  if (inFlightSession) {
    return inFlightSession;
  }

  inFlightSession = (async () => {
    const res = await fetch('/api/guest/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cached ? { Authorization: `Bearer ${cached.token}` } : {}),
      },
      body: JSON.stringify(cleanName ? { displayName: cleanName } : {}),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(data.message || 'Misafir oturumu oluşturulamadı.');
    }

    const session = (await res.json()) as GuestSessionResponse;
    saveCachedGuestSession(session);
    return session;
  })().finally(() => {
    inFlightSession = null;
  });

  return inFlightSession;
}
