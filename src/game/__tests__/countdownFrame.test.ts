import { describe, expect, it } from 'vitest';
import {
  buildPerimeterPath,
  computeCountdownProgress,
  computePerimeterDashOffset,
  getCountdownStage,
  getPointOnPerimeter,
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

  it('computes exact perimeter coordinates for the leading orb across corners and viewports', () => {
    // Square viewport: 0/1 -> top center, 0.25 -> right center, 0.5 -> bottom center, 0.75 -> left center
    const sqW = 400;
    const sqH = 400;
    const sqInset = 6;
    const sqRadius = 18;

    const p0 = getPointOnPerimeter(sqW, sqH, sqInset, sqRadius, 0);
    const p1 = getPointOnPerimeter(sqW, sqH, sqInset, sqRadius, 1);
    const p25 = getPointOnPerimeter(sqW, sqH, sqInset, sqRadius, 0.25);
    const p50 = getPointOnPerimeter(sqW, sqH, sqInset, sqRadius, 0.5);
    const p75 = getPointOnPerimeter(sqW, sqH, sqInset, sqRadius, 0.75);

    expect(p0.x).toBeCloseTo(200, 1);
    expect(p0.y).toBeCloseTo(sqInset, 1);
    expect(p1.x).toBeCloseTo(200, 1);
    expect(p1.y).toBeCloseTo(sqInset, 1);

    expect(p25.x).toBeCloseTo(sqW - sqInset, 1);
    expect(p25.y).toBeCloseTo(200, 1);

    expect(p50.x).toBeCloseTo(200, 1);
    expect(p50.y).toBeCloseTo(sqH - sqInset, 1);

    expect(p75.x).toBeCloseTo(sqInset, 1);
    expect(p75.y).toBeCloseTo(200, 1);

    // Mobile & keyboard-open viewports: all fractions remain bounded and finite
    const viewports: Array<[number, number, number, number]> = [
      [390, 844, 4.5, 14],
      [390, 460, 4.5, 14],
      [1440, 900, 6, 18],
    ];
    for (const [w, h, inset, r] of viewports) {
      const top0 = getPointOnPerimeter(w, h, inset, r, 0);
      const bot50 = getPointOnPerimeter(w, h, inset, r, 0.5);
      expect(top0.x).toBeCloseTo(w / 2, 1);
      expect(top0.y).toBeCloseTo(inset, 1);
      expect(bot50.x).toBeCloseTo(w / 2, 1);
      expect(bot50.y).toBeCloseTo(h - inset, 1);

      for (let i = 0; i <= 10; i += 1) {
        const pt = getPointOnPerimeter(w, h, inset, r, i / 10);
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(pt.x).toBeGreaterThanOrEqual(inset - 0.01);
        expect(pt.x).toBeLessThanOrEqual(w - inset + 0.01);
        expect(pt.y).toBeGreaterThanOrEqual(inset - 0.01);
        expect(pt.y).toBeLessThanOrEqual(h - inset + 0.01);
      }
    }
  });
});
