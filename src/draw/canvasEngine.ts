import type { DrawFillOp, DrawOp, DrawStrokeOp } from './types';

export type ActiveDrawItem = DrawStrokeOp | DrawFillOp;

/**
 * Resolves a stream of raw drawing ops (including incremental stroke chunks with
 * identical stroke ids, undo, redo, and clear) into the effective render stack.
 */
export function resolveEffectiveOps(ops: DrawOp[]): ActiveDrawItem[] {
  const active: ActiveDrawItem[] = [];
  const undone: ActiveDrawItem[] = [];

  for (const op of ops) {
    if (op.kind === 'clear') {
      if (active.length > 0) {
        active.length = 0;
        undone.length = 0;
      }
      continue;
    }

    if (op.kind === 'undo') {
      const removed = active.pop();
      if (removed) {
        undone.push(removed);
      }
      continue;
    }

    if (op.kind === 'redo') {
      const restored = undone.pop();
      if (restored) {
        active.push(restored);
      }
      continue;
    }

    if (op.kind === 'stroke') {
      const last = active[active.length - 1];
      if (last && last.kind === 'stroke' && last.id === op.id) {
        active[active.length - 1] = {
          ...last,
          points: [...last.points, ...op.points],
        };
      } else {
        active.push({
          ...op,
          points: [...op.points],
        });
        undone.length = 0;
      }
      continue;
    }

    if (op.kind === 'fill') {
      active.push({ ...op });
      undone.length = 0;
    }
  }

  return active;
}

export function drawStrokeOp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  op: DrawStrokeOp,
): void {
  const pts = op.points;
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = op.tool === 'eraser' ? '#FFFFFF' : op.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = Math.max(2, op.widthNorm * width);

  if (pts.length < 4) {
    const x = pts[0] * width;
    const y = pts[1] * height;
    ctx.beginPath();
    ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  let prevX = pts[0] * width;
  let prevY = pts[1] * height;
  ctx.moveTo(prevX, prevY);

  for (let i = 2; i < pts.length; i += 2) {
    const x = pts[i] * width;
    const y = pts[i + 1] * height;
    const midX = (prevX + x) / 2;
    const midY = (prevY + y) / 2;
    ctx.quadraticCurveTo(prevX, prevY, midX, midY);
    prevX = x;
    prevY = y;
  }

  ctx.lineTo(prevX, prevY);
  ctx.stroke();
  ctx.restore();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

/**
 * Fast iterative scanline flood-fill on ImageData with color tolerance
 * to fill drawn shapes cleanly without anti-aliasing edge halos.
 */
export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  normX: number,
  normY: number,
  hexColor: string,
  tolerance = 32,
): void {
  const startX = Math.max(0, Math.min(width - 1, Math.floor(normX * width)));
  const startY = Math.max(0, Math.min(height - 1, Math.floor(normY * height)));

  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const startOffset = (startY * width + startX) * 4;
  const targetR = data[startOffset];
  const targetG = data[startOffset + 1];
  const targetB = data[startOffset + 2];

  const [fillR, fillG, fillB] = hexToRgb(hexColor);
  if (
    Math.abs(targetR - fillR) <= 4 &&
    Math.abs(targetG - fillG) <= 4 &&
    Math.abs(targetB - fillB) <= 4
  ) {
    return;
  }

  const matchesTarget = (offset: number): boolean =>
    Math.abs(data[offset] - targetR) <= tolerance &&
    Math.abs(data[offset + 1] - targetG) <= tolerance &&
    Math.abs(data[offset + 2] - targetB) <= tolerance;

  const visited = new Uint8Array(width * height);
  const stack: number[] = [startX, startY];

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;

    let idx = y * width + x;
    if (visited[idx]) continue;

    while (x >= 0 && !visited[y * width + x] && matchesTarget((y * width + x) * 4)) {
      x -= 1;
    }
    x += 1;

    let spanUp = false;
    let spanDown = false;

    while (x < width) {
      idx = y * width + x;
      const offset = idx * 4;
      if (visited[idx] || !matchesTarget(offset)) break;

      visited[idx] = 1;
      data[offset] = fillR;
      data[offset + 1] = fillG;
      data[offset + 2] = fillB;
      data[offset + 3] = 255;

      if (y > 0) {
        const upIdx = (y - 1) * width + x;
        const upMatch = !visited[upIdx] && matchesTarget(upIdx * 4);
        if (!spanUp && upMatch) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (spanUp && !upMatch) {
          spanUp = false;
        }
      }

      if (y < height - 1) {
        const downIdx = (y + 1) * width + x;
        const downMatch = !visited[downIdx] && matchesTarget(downIdx * 4);
        if (!spanDown && downMatch) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (spanDown && !downMatch) {
          spanDown = false;
        }
      }

      x += 1;
    }
  }

  ctx.putImageData(image, 0, 0);
}

export function clearCanvasWhite(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

export function replayDrawOps(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ops: DrawOp[],
): void {
  clearCanvasWhite(ctx, width, height);
  const items = resolveEffectiveOps(ops);
  for (const item of items) {
    if (item.kind === 'stroke') {
      drawStrokeOp(ctx, width, height, item);
    } else if (item.kind === 'fill') {
      floodFillCanvas(ctx, width, height, item.x, item.y, item.color);
    }
  }
}

export function exportCanvasToPng(canvas: HTMLCanvasElement, filename: string): void {
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    // ignore download errors in restricted environments
  }
}
