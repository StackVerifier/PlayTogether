import crypto from 'node:crypto';
import {
  MAX_PLAYER_NAME_LENGTH,
  VALID_AVATAR_COLORS,
  VALID_AVATAR_ICONS,
} from '../src/shared/roomContracts';

export const GUEST_UID_PATTERN = /^guest_[a-zA-Z0-9_-]{16,40}$/;
export const GUEST_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface GuestTokenPayload {
  uid: string;
  displayName: string;
  expiresAt: number;
  avatar?: string;
  color?: string;
}

export function isGuestToken(token: string): boolean {
  return typeof token === 'string' && token.startsWith('gt.');
}

export function generateGuestUid(): string {
  return `guest_${crypto.randomBytes(16).toString('base64url')}`;
}

function sign(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data, 'utf8').digest('base64url');
}

export function createGuestToken(
  input: { uid: string; displayName: string; avatar?: string; color?: string },
  secret: string,
  now: number = Date.now(),
): { token: string; expiresAt: number } {
  const expiresAt = now + GUEST_TOKEN_TTL_MS;
  const avatar =
    typeof input.avatar === 'string' && VALID_AVATAR_ICONS.has(input.avatar)
      ? input.avatar
      : undefined;
  const color =
    typeof input.color === 'string' && VALID_AVATAR_COLORS.has(input.color)
      ? input.color
      : undefined;

  const payload: GuestTokenPayload = {
    uid: input.uid,
    displayName: input.displayName.trim().slice(0, MAX_PLAYER_NAME_LENGTH) || 'Oyuncu',
    expiresAt,
    ...(avatar ? { avatar } : {}),
    ...(color ? { color } : {}),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = sign(encodedPayload, secret);
  return {
    token: `gt.${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifyGuestToken(
  token: string,
  secret: string,
  now: number = Date.now(),
): GuestTokenPayload | null {
  if (!isGuestToken(token) || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [prefix, encodedPayload, providedSig] = parts;
  if (prefix !== 'gt' || !encodedPayload || !providedSig) return null;

  const expectedSig = sign(encodedPayload, secret);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<GuestTokenPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      !GUEST_UID_PATTERN.test(parsed.uid) ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt) ||
      parsed.expiresAt <= now
    ) {
      return null;
    }

    const avatar =
      typeof parsed.avatar === 'string' && VALID_AVATAR_ICONS.has(parsed.avatar)
        ? parsed.avatar
        : undefined;
    const color =
      typeof parsed.color === 'string' && VALID_AVATAR_COLORS.has(parsed.color)
        ? parsed.color
        : undefined;

    return {
      uid: parsed.uid,
      displayName: parsed.displayName.trim().slice(0, MAX_PLAYER_NAME_LENGTH) || 'Oyuncu',
      expiresAt: parsed.expiresAt,
      ...(avatar ? { avatar } : {}),
      ...(color ? { color } : {}),
    };
  } catch {
    return null;
  }
}
