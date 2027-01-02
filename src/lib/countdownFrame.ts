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
