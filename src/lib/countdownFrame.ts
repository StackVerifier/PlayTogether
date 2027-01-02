export type CountdownStage = 'calm' | 'warning' | 'urgent';

export interface CountdownProgressResult {
  remainingMs: number;
  remainingSec: number;
  progress: number;
}

export function computeCountdownProgress(
  nowMs: number,
  endsAtMs: number | null,
  totalDurationMs: number,
): CountdownProgressResult {
  if (
    endsAtMs === null ||
    !Number.isFinite(endsAtMs) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(totalDurationMs) ||
    totalDurationMs <= 0
  ) {
    return { remainingMs: 0, remainingSec: 0, progress: 0 };
  }

  const remainingMs = Math.max(0, endsAtMs - nowMs);
  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const progress = Math.max(0, Math.min(1, remainingMs / totalDurationMs));

  return { remainingMs, remainingSec, progress };
}

export function getCountdownStage(
  remainingSec: number,
  progress: number,
  urgentThresholdSec = 10,
): CountdownStage {
  if (remainingSec <= urgentThresholdSec || progress <= 0.18) {
    return 'urgent';
  }
  if (progress <= 0.45) {
    return 'warning';
  }
  return 'calm';
}

export function computePerimeterDashOffset(progress: number, pathLength = 1000): number {
  if (!Number.isFinite(progress) || !Number.isFinite(pathLength) || pathLength <= 0) {
    return -Math.max(0, pathLength || 0);
  }
  const clamped = Math.max(0, Math.min(1, progress));
  return -(pathLength * (1 - clamped));
}

export function buildPerimeterPath(
  width: number,
  height: number,
  inset: number,
  radius: number,
): string {
  const safeInset = Math.max(0, inset);
  const w = Math.max(safeInset * 2 + 4, width);
  const h = Math.max(safeInset * 2 + 4, height);
  const maxR = Math.min((w - safeInset * 2) / 2, (h - safeInset * 2) / 2);
  const r = Math.max(0, Math.min(radius, maxR));

  const left = safeInset;
  const top = safeInset;
  const right = w - safeInset;
  const bottom = h - safeInset;
  const cx = w / 2;

  const fmt = (n: number) => Number(n.toFixed(2));

  return [
    `M ${fmt(cx)} ${fmt(top)}`,
    `H ${fmt(right - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(right)} ${fmt(top + r)}`,
    `V ${fmt(bottom - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(right - r)} ${fmt(bottom)}`,
    `H ${fmt(left + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(left)} ${fmt(bottom - r)}`,
    `V ${fmt(top + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(left + r)} ${fmt(top)}`,
    `H ${fmt(cx)}`,
  ].join(' ');
}

export interface PerimeterPoint {
  x: number;
  y: number;
}

/**
 * Computes the exact (x, y) coordinates along the clockwise rounded-rect perimeter
 * defined by `buildPerimeterPath`, starting at top-center (fraction = 0 or 1).
 */
export function getPointOnPerimeter(
  width: number,
  height: number,
  inset: number,
  radius: number,
  fraction: number,
): PerimeterPoint {
  const safeInset = Math.max(0, inset);
  const w = Math.max(safeInset * 2 + 4, width);
  const h = Math.max(safeInset * 2 + 4, height);
  const maxR = Math.min((w - safeInset * 2) / 2, (h - safeInset * 2) / 2);
  const r = Math.max(0, Math.min(radius, maxR));

  const left = safeInset;
  const top = safeInset;
  const right = w - safeInset;
  const bottom = h - safeInset;
  const cx = w / 2;

  const clamped = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  if (clamped === 0 || clamped === 1) {
    return { x: cx, y: top };
  }

  const topHalf = Math.max(0, cx - left - r);
  const straightH = Math.max(0, right - left - 2 * r);
  const straightV = Math.max(0, bottom - top - 2 * r);
  const arcLen = (Math.PI * r) / 2;

  const lengths = [
    topHalf, // 0: top-right straight
    arcLen, // 1: top-right corner
    straightV, // 2: right vertical
    arcLen, // 3: bottom-right corner
    straightH, // 4: bottom horizontal
    arcLen, // 5: bottom-left corner
    straightV, // 6: left vertical
    arcLen, // 7: top-left corner
    topHalf, // 8: top-left straight
  ];
  const totalLen = lengths.reduce((sum, len) => sum + len, 0);
  if (totalLen <= 0) {
    return { x: cx, y: top };
  }

  let dist = clamped * totalLen;

  // 0: top-right straight (cx, top) -> (right - r, top)
  if (dist <= lengths[0]) {
    return { x: cx + dist, y: top };
  }
  dist -= lengths[0];

  // 1: top-right corner arc centered at (right - r, top + r), angle -PI/2 -> 0
  if (dist <= lengths[1] && r > 0) {
    const a = -Math.PI / 2 + (dist / lengths[1]) * (Math.PI / 2);
    return { x: right - r + r * Math.cos(a), y: top + r + r * Math.sin(a) };
  }
  dist -= lengths[1];

  // 2: right vertical (right, top + r) -> (right, bottom - r)
  if (dist <= lengths[2]) {
    return { x: right, y: top + r + dist };
  }
  dist -= lengths[2];

  // 3: bottom-right corner arc centered at (right - r, bottom - r), angle 0 -> PI/2
  if (dist <= lengths[3] && r > 0) {
    const a = (dist / lengths[3]) * (Math.PI / 2);
    return { x: right - r + r * Math.cos(a), y: bottom - r + r * Math.sin(a) };
  }
  dist -= lengths[3];

  // 4: bottom horizontal (right - r, bottom) -> (left + r, bottom)
  if (dist <= lengths[4]) {
    return { x: right - r - dist, y: bottom };
  }
  dist -= lengths[4];

  // 5: bottom-left corner arc centered at (left + r, bottom - r), angle PI/2 -> PI
  if (dist <= lengths[5] && r > 0) {
    const a = Math.PI / 2 + (dist / lengths[5]) * (Math.PI / 2);
    return { x: left + r + r * Math.cos(a), y: bottom - r + r * Math.sin(a) };
  }
  dist -= lengths[5];

  // 6: left vertical (left, bottom - r) -> (left, top + r)
  if (dist <= lengths[6]) {
    return { x: left, y: bottom - r - dist };
  }
  dist -= lengths[6];

  // 7: top-left corner arc centered at (left + r, top + r), angle PI -> 3*PI/2
  if (dist <= lengths[7] && r > 0) {
    const a = Math.PI + (dist / lengths[7]) * (Math.PI / 2);
    return { x: left + r + r * Math.cos(a), y: top + r + r * Math.sin(a) };
  }
  dist -= lengths[7];

  // 8: top-left straight (left + r, top) -> (cx, top)
  const finalDist = Math.min(lengths[8], Math.max(0, dist));
  return { x: left + r + finalDist, y: top };
}
