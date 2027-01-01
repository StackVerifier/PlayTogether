import { describe, expect, it } from 'vitest';
import {
  createGuestToken,
  generateGuestUid,
  GUEST_TOKEN_TTL_MS,
  GUEST_UID_PATTERN,
  isGuestToken,
  verifyGuestToken,
} from '../../../server/guestAuth';

describe('guestAuth (HMAC-SHA256 signed guest session tokens)', () => {
  const secret = 'test-secret-0123456789abcdef0123456789abcdef';

  it('mints valid guest UIDs and roundtrips signed tokens', () => {
    const uid = generateGuestUid();
    expect(GUEST_UID_PATTERN.test(uid)).toBe(true);

    const now = 1_700_000_000_000;
    const { token, expiresAt } = createGuestToken({ uid, displayName: 'Deneme Oyuncu' }, secret, now);
    expect(isGuestToken(token)).toBe(true);
    expect(expiresAt).toBe(now + GUEST_TOKEN_TTL_MS);

    const verified = verifyGuestToken(token, secret, now + 1000);
    expect(verified).toEqual({
      uid,
      displayName: 'Deneme Oyuncu',
      expiresAt,
    });
  });

  it('rejects tampered payloads, wrong secrets, expired tokens, and malformed UIDs', () => {
    const uid = generateGuestUid();
    const now = 1_700_000_000_000;
    const { token } = createGuestToken({ uid, displayName: 'Oyuncu' }, secret, now);

    // Wrong secret
    expect(verifyGuestToken(token, 'other-secret-00000000000000000000000000', now)).toBeNull();

    // Tampered payload
    const [prefix, , sig] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ uid: generateGuestUid(), displayName: 'Hacker', expiresAt: now + 999999 }),
      'utf8',
    ).toString('base64url');
    expect(verifyGuestToken(`${prefix}.${forgedPayload}.${sig}`, secret, now)).toBeNull();

    // Expired
    expect(verifyGuestToken(token, secret, now + GUEST_TOKEN_TTL_MS + 1)).toBeNull();

    // Bad UID inside signed token
    const badUidToken = createGuestToken({ uid: 'not-a-guest-uid', displayName: 'X' }, secret, now);
    expect(verifyGuestToken(badUidToken.token, secret, now)).toBeNull();

    // Non-guest token prefix
    expect(isGuestToken('eyJhbGciOiJSUzI1NiJ9.foo.bar')).toBe(false);
    expect(verifyGuestToken('eyJhbGciOiJSUzI1NiJ9.foo.bar', secret, now)).toBeNull();
  });
});
