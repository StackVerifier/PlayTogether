import { describe, expect, it } from 'vitest';
import {
  buildPerimeterPath,
  computeCountdownProgress,
  computePerimeterDashOffset,
  getCountdownStage,
} from '../../lib/countdownFrame';

describe('countdownFrame pure helpers', () => {
  it('computes remainingMs, remainingSec, and clamped progress accurately', () => {
    const start = 1_000_000;
    const total = 60_000;
    const endsAt = start + total;

    expect(computeCountdownProgress(start, endsAt, total)).toEqual({
      remainingMs: 60_000,
      remainingSec: 60,
      progress: 1,
    });

    expect(computeCountdownProgress(start + 30_000, endsAt, total)).toEqual({
      remainingMs: 30_000,
      remainingSec: 30,
      progress: 0.5,
    });

    expect(computeCountdownProgress(start + 59_100, endsAt, total)).toEqual({
      remainingMs: 900,
      remainingSec: 1,
      progress: 900 / 60_000,
    });

    expect(computeCountdownProgress(endsAt + 2_500, endsAt, total)).toEqual({
      remainingMs: 0,
      remainingSec: 0,
      progress: 0,
    });

    expect(computeCountdownProgress(start - 5_000, endsAt, total)).toEqual({
      remainingMs: 65_000,
      remainingSec: 65,
      progress: 1,
    });

    expect(computeCountdownProgress(start, null, total)).toEqual({
      remainingMs: 0,
      remainingSec: 0,
      progress: 0,
    });

    expect(computeCountdownProgress(start, endsAt, 0)).toEqual({
      remainingMs: 0,
      remainingSec: 0,
      progress: 0,
    });
  });

  it('transitions cleanly across calm, warning, and urgent stages', () => {
    // 10s default threshold (Draw Game)
    expect(getCountdownStage(50, 0.83, 10)).toBe('calm');
    expect(getCountdownStage(25, 0.42, 10)).toBe('warning');
    expect(getCountdownStage(10, 0.25, 10)).toBe('urgent');
    expect(getCountdownStage(14, 0.16, 10)).toBe('urgent');

    // 15s threshold (Word Game)
    expect(getCountdownStage(80, 0.76, 15)).toBe('calm');
    expect(getCountdownStage(40, 0.38, 15)).toBe('warning');
    expect(getCountdownStage(15, 0.22, 15)).toBe('urgent');
  });

  it('maps progress to clockwise perimeter stroke-dashoffset', () => {
    expect(computePerimeterDashOffset(1, 1000)).toBeCloseTo(0);
    expect(computePerimeterDashOffset(0.5, 1000)).toBe(-500);
    expect(computePerimeterDashOffset(0, 1000)).toBe(-1000);
    expect(computePerimeterDashOffset(1.4, 1000)).toBeCloseTo(0);
    expect(computePerimeterDashOffset(-0.2, 1000)).toBe(-1000);
  });

  it('builds closed rounded-rect SVG perimeter paths for desktop, mobile, and keyboard-open viewports', () => {
    const cases: Array<[number, number, number, number]> = [
      [1440, 900, 4, 20],
      [390, 844, 3, 16],
      [390, 460, 3, 16],
    ];

    for (const [w, h, inset, radius] of cases) {
      const d = buildPerimeterPath(w, h, inset, radius);
      const cx = w / 2;
      expect(d.startsWith(`M ${cx} ${inset} `)).toBe(true);
      expect(d.endsWith(`H ${cx}`)).toBe(true);
      expect(d).not.toContain('NaN');
      expect((d.match(/A /g) ?? []).length).toBe(4);
    }
  });
});
