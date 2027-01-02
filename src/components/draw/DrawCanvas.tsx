import { forwardRef, useEffect, useImperativeHandle, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  clearCanvasWhite,
  drawStrokeOp,
  exportCanvasToPng,
  floodFillCanvas,
  replayDrawOps,
} from '../../draw/canvasEngine';
import {
  DRAW_CANVAS_HEIGHT,
  DRAW_CANVAS_WIDTH,
  type DrawOp,
  type DrawReaction,
  type DrawStrokeOp,
  type DrawTool,
} from '../../draw/types';

export interface DrawCanvasHandle {
  exportPng: (filename: string) => void;
  getCanvas: () => HTMLCanvasElement | null;
}

interface DrawCanvasProps {
  ops: DrawOp[];
  canDraw: boolean;
  tool: DrawTool;
  color: string;
  brushSize: number;
  reactions?: DrawReaction[];
  toastText?: string | null;
  onEmitOps: (newOps: DrawOp[]) => void;
}

function makeOpId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const DrawCanvas = forwardRef<DrawCanvasHandle, DrawCanvasProps>(function DrawCanvas(
  { ops, canDraw, tool, color, brushSize, reactions = [], toastText = null, onEmitOps },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<{
    id: string;
    pointerId: number;
    tool: 'pen' | 'eraser';
    color: string;
    widthNorm: number;
    lastPoint: [number, number];
    pendingPoints: number[];
    flushTimer: number | null;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    exportPng(filename: string) {
      if (canvasRef.current) {
        exportCanvasToPng(canvasRef.current, filename);
      }
    },
    getCanvas() {
      return canvasRef.current;
    },
  }));

  // Replay canonical draw ops whenever ops array changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (ops.length === 0) {
      clearCanvasWhite(ctx, DRAW_CANVAS_WIDTH, DRAW_CANVAS_HEIGHT);
      return;
    }
    replayDrawOps(ctx, DRAW_CANVAS_WIDTH, DRAW_CANVAS_HEIGHT, ops);
  }, [ops]);

  useEffect(() => {
    return () => {
      if (activeStrokeRef.current?.flushTimer) {
        window.clearTimeout(activeStrokeRef.current.flushTimer);
      }
    };
  }, []);

  const toNormCoords = (clientX: number, clientY: number): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  };

  const flushPendingPoints = () => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    if (stroke.flushTimer) {
      window.clearTimeout(stroke.flushTimer);
      stroke.flushTimer = null;
    }
    if (stroke.pendingPoints.length < 2) return;
    const batch: DrawStrokeOp = {
      kind: 'stroke',
      id: stroke.id,
      tool: stroke.tool,
      color: stroke.color,
      widthNorm: stroke.widthNorm,
      points: stroke.pendingPoints,
    };
    stroke.pendingPoints = [];
    onEmitOps([batch]);
  };

  const scheduleFlush = () => {
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.flushTimer !== null) return;
    stroke.flushTimer = window.setTimeout(() => {
      flushPendingPoints();
    }, 65);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !e.isPrimary) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = toNormCoords(e.clientX, e.clientY);
    if (!pt) return;

    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues on older browsers
    }

    if (tool === 'fill') {
      const fillOp: DrawOp = {
        kind: 'fill',
        id: makeOpId('f'),
        color,
        x: pt[0],
        y: pt[1],
      };
      floodFillCanvas(ctx, DRAW_CANVAS_WIDTH, DRAW_CANVAS_HEIGHT, pt[0], pt[1], color);
      onEmitOps([fillOp]);
      return;
    }

    const strokeId = makeOpId('s');
    const strokeTool = tool === 'eraser' ? 'eraser' : 'pen';
    activeStrokeRef.current = {
      id: strokeId,
      pointerId: e.pointerId,
      tool: strokeTool,
      color,
      widthNorm: brushSize,
      lastPoint: pt,
      pendingPoints: [pt[0], pt[1]],
      flushTimer: null,
    };

    // Immediate local ink feedback
    drawStrokeOp(ctx, DRAW_CANVAS_WIDTH, DRAW_CANVAS_HEIGHT, {
      kind: 'stroke',
      id: strokeId,
      tool: strokeTool,
      color,
      widthNorm: brushSize,
      points: [pt[0], pt[1]],
    });
    scheduleFlush();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== e.pointerId || !canDraw) return;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    const native = e.nativeEvent;
    const events =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];

    const segmentPts: number[] = [stroke.lastPoint[0], stroke.lastPoint[1]];
    for (const ev of events) {
      const pt = toNormCoords(ev.clientX, ev.clientY);
      if (!pt) continue;
      const dx = pt[0] - stroke.lastPoint[0];
      const dy = pt[1] - stroke.lastPoint[1];
      if (dx * dx + dy * dy < 0.000004) continue;
      stroke.pendingPoints.push(pt[0], pt[1]);
      segmentPts.push(pt[0], pt[1]);
      stroke.lastPoint = pt;
    }

    if (segmentPts.length >= 4) {
      drawStrokeOp(ctx, DRAW_CANVAS_WIDTH, DRAW_CANVAS_HEIGHT, {
        kind: 'stroke',
        id: stroke.id,
        tool: stroke.tool,
        color: stroke.color,
        widthNorm: stroke.widthNorm,
        points: segmentPts,
      });
      if (stroke.pendingPoints.length >= 24) {
        flushPendingPoints();
      } else {
        scheduleFlush();
      }
    }
  };

  const finishStroke = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== e.pointerId) return;
    flushPendingPoints();
    activeStrokeRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignored
    }
  };

  return (
    <div className="draw-canvas-frame">
      <canvas
        ref={canvasRef}
        width={DRAW_CANVAS_WIDTH}
        height={DRAW_CANVAS_HEIGHT}
        className={`draw-canvas-el ${canDraw ? 'is-drawable' : ''} ${tool === 'fill' && canDraw ? 'is-fill-cursor' : ''}`}
        aria-label={canDraw ? 'Çizim tuvali — parmağın veya farenle çiz' : 'Canlı çizim tuvali'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />

      {toastText && (
        <div className="draw-canvas-toast" role="status" aria-live="polite">
          {toastText}
        </div>
      )}

      {reactions.length > 0 && (
        <div className="draw-reactions-layer" aria-hidden="true">
          {reactions.map((r) => (
            <span key={r.id} className="draw-floating-reaction">
              {r.emoji}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});
