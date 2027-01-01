import { describe, expect, it } from 'vitest';
import { computeBackoffDelayMs, MAX_AUTO_RECONNECT_ATTEMPTS } from '../connection';

describe('connection backoff & retry bounds', () => {
  it('computes exponential delays with cap and default ±20% jitter', () => {
    // Neutral jitter (rng = 0.5 -> delta = 0)
    expect(computeBackoffDelayMs(0, () => 0.5)).toBe(1000);
    expect(computeBackoffDelayMs(1, () => 0.5)).toBe(2000);
    expect(computeBackoffDelayMs(2, () => 0.5)).toBe(4000);
    expect(computeBackoffDelayMs(3, () => 0.5)).toBe(8000);
    // Capped at 15s
    expect(computeBackoffDelayMs(4, () => 0.5)).toBe(15_000);
    expect(computeBackoffDelayMs(10, () => 0.5)).toBe(15_000);
  });

  it('applies bounded minimum and maximum jitter correctly', () => {
    expect(computeBackoffDelayMs(0, () => 0)).toBe(800);
    expect(computeBackoffDelayMs(0, () => 1)).toBe(1200);
    expect(computeBackoffDelayMs(4, () => 0)).toBe(12_000);
    expect(computeBackoffDelayMs(4, () => 1)).toBe(18_000);
  });

  it('clamps negative attempts and guarantees bounded retry ceiling', () => {
    expect(computeBackoffDelayMs(-3, () => 0.5)).toBe(1000);
    expect(MAX_AUTO_RECONNECT_ATTEMPTS).toBeGreaterThanOrEqual(3);
    expect(MAX_AUTO_RECONNECT_ATTEMPTS).toBeLessThanOrEqual(10);
  });
});
