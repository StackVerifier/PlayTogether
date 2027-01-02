import { useEffect, useMemo, useRef, useState } from 'react';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import {
  buildPerimeterPath,
  computeCountdownProgress,
  computePerimeterDashOffset,
  getCountdownStage,
  type CountdownStage,
} from '../../lib/countdownFrame';

const PATH_LENGTH = 1000;

export interface ScreenCountdownFrameProps {
  active: boolean;
  endsAtMs: number | null;
  totalDurationMs: number;
  serverOffsetMs?: number;
  viewportTop?: number;
  viewportHeight?: number;
  urgentThresholdSec?: number;
  emphasis?: 'primary' | 'passive';
}

export function ScreenCountdownFrame({
  active,
  endsAtMs,
  totalDurationMs,
  serverOffsetMs = 0,
  viewportTop,
  viewportHeight,
  urgentThresholdSec = 10,
  emphasis = 'primary',
}: ScreenCountdownFrameProps) {
  const vv = useVisualViewport();
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1280 : Math.round(window.visualViewport?.width ?? window.innerWidth),
  );
  const [stage, setStage] = useState<CountdownStage>('calm');

  const progressPathRef = useRef<SVGPathElement | null>(null);
  const stageRef = useRef<CountdownStage>('calm');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;

    const updateWidth = () => {
      const nextWidth = Math.round(window.visualViewport?.width ?? window.innerWidth);
      setViewportWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };

    const scheduleWidth = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateWidth);
    };

    scheduleWidth();
    window.addEventListener('resize', scheduleWidth);
    window.visualViewport?.addEventListener('resize', scheduleWidth);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleWidth);
      window.visualViewport?.removeEventListener('resize', scheduleWidth);
    };
  }, []);

  const top = viewportTop ?? vv.offsetTop;
  const height = viewportHeight ?? vv.viewportHeight;
  const width = Math.max(120, viewportWidth);
  const safeHeight = Math.max(120, height);
  const isMobile = width < 768;

  const isRunning = active && endsAtMs !== null && totalDurationMs > 0;

  const perimeterPath = useMemo(() => {
    const inset = isMobile ? 3 : 4;
    const radius = isMobile ? 16 : 20;
    return buildPerimeterPath(width, safeHeight, inset, radius);
  }, [width, safeHeight, isMobile]);

  useEffect(() => {
    if (!isRunning || endsAtMs === null) return;

    let rafId = 0;

    const frame = () => {
      const nowServer = Date.now() + serverOffsetMs;
      const { remainingSec, progress } = computeCountdownProgress(
        nowServer,
        endsAtMs,
        totalDurationMs,
      );

      if (progressPathRef.current) {
        const offset = computePerimeterDashOffset(progress, PATH_LENGTH);
        progressPathRef.current.setAttribute('stroke-dashoffset', String(offset));
      }

      const nextStage = getCountdownStage(remainingSec, progress, urgentThresholdSec);
      if (stageRef.current !== nextStage) {
        stageRef.current = nextStage;
        setStage(nextStage);
      }

      if (progress > 0) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isRunning, endsAtMs, totalDurationMs, serverOffsetMs, urgentThresholdSec]);

  if (!isRunning) return null;

  const initialProgress = computeCountdownProgress(
    Date.now() + serverOffsetMs,
    endsAtMs,
    totalDurationMs,
  ).progress;
  const initialDashOffset = computePerimeterDashOffset(initialProgress, PATH_LENGTH);

  return (
    <div
      className={`screen-countdown-frame is-${stage} is-${emphasis}`}
      style={{ top: `${top}px`, height: `${safeHeight}px` }}
      aria-hidden="true"
      data-countdown-stage={stage}
    >
      <div className="screen-countdown-vignette" />
      <svg
        className="screen-countdown-svg"
        viewBox={`0 0 ${width} ${safeHeight}`}
        preserveAspectRatio="none"
      >
        <path className="screen-countdown-track" d={perimeterPath} pathLength={PATH_LENGTH} />
        <path
          ref={progressPathRef}
          className="screen-countdown-progress"
          d={perimeterPath}
          pathLength={PATH_LENGTH}
          strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
          strokeDashoffset={initialDashOffset}
        />
      </svg>
    </div>
  );
}
