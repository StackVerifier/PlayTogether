import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import {
  buildPerimeterPath,
  computeCountdownProgress,
  computePerimeterDashOffset,
  getCountdownStage,
  getPointOnPerimeter,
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
  const rawId = useId();
  const uid = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, ''), [rawId]);
  const calmGradId = `${uid}-grad-calm`;
  const warnGradId = `${uid}-grad-warning`;
  const urgentGradId = `${uid}-grad-urgent`;
  const sheenPatternId = `${uid}-sheen`;

  const vv = useVisualViewport();
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1280 : Math.round(window.visualViewport?.width ?? window.innerWidth),
  );
  const [stage, setStage] = useState<CountdownStage>('calm');

  const progressPathRef = useRef<SVGPathElement | null>(null);
  const sheenPathRef = useRef<SVGPathElement | null>(null);
  const glossPathRef = useRef<SVGPathElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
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
  const inset = isMobile ? 4.5 : 6;
  const radius = isMobile ? 14 : 18;
  const anchorX = width / 2;
  const anchorY = inset;

  const isRunning = active && endsAtMs !== null && totalDurationMs > 0;

  const perimeterPath = useMemo(
    () => buildPerimeterPath(width, safeHeight, inset, radius),
    [width, safeHeight, inset, radius],
  );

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

      const offsetStr = String(computePerimeterDashOffset(progress, PATH_LENGTH));
      progressPathRef.current?.setAttribute('stroke-dashoffset', offsetStr);
      sheenPathRef.current?.setAttribute('stroke-dashoffset', offsetStr);
      glossPathRef.current?.setAttribute('stroke-dashoffset', offsetStr);

      if (headGroupRef.current) {
        const tip = getPointOnPerimeter(width, safeHeight, inset, radius, 1 - progress);
        headGroupRef.current.setAttribute(
          'transform',
          `translate(${tip.x.toFixed(2)}, ${tip.y.toFixed(2)})`,
        );
        headGroupRef.current.style.opacity = progress <= 0.005 ? '0' : '1';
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
  }, [
    isRunning,
    endsAtMs,
    totalDurationMs,
    serverOffsetMs,
    urgentThresholdSec,
    width,
    safeHeight,
    inset,
    radius,
  ]);

  if (!isRunning) return null;

  const activeGradientId =
    stage === 'urgent' ? urgentGradId : stage === 'warning' ? warnGradId : calmGradId;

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
        <defs>
          <linearGradient id={calmGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6b63c2" />
            <stop offset="35%" stopColor="#4277a1" />
            <stop offset="70%" stopColor="#2c7d6a" />
            <stop offset="100%" stopColor="#4fb093" />
          </linearGradient>

          <linearGradient id={warnGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0a73b" />
            <stop offset="50%" stopColor="#d1852a" />
            <stop offset="100%" stopColor="#e27d4b" />
          </linearGradient>

          <linearGradient id={urgentGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef7b6a" />
            <stop offset="52%" stopColor="#d64550" />
            <stop offset="100%" stopColor="#9f3948" />
          </linearGradient>

          <pattern
            id={sheenPatternId}
            width="18"
            height="18"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <g className="screen-countdown-stripe">
              <rect x="-18" y="0" width="7" height="18" />
              <rect x="0" y="0" width="7" height="18" />
            </g>
          </pattern>
        </defs>

        {/* Tactile recessed channel */}
        <path className="screen-countdown-bezel" d={perimeterPath} pathLength={PATH_LENGTH} />
        <path className="screen-countdown-groove" d={perimeterPath} pathLength={PATH_LENGTH} />
        <path className="screen-countdown-ticks" d={perimeterPath} pathLength={PATH_LENGTH} />

        {/* 3-layer synchronized progress bar */}
        <path
          ref={progressPathRef}
          className="screen-countdown-progress"
          d={perimeterPath}
          pathLength={PATH_LENGTH}
          stroke={`url(#${activeGradientId})`}
          strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
          strokeDashoffset={0}
        />
        <path
          ref={sheenPathRef}
          className="screen-countdown-sheen"
          d={perimeterPath}
          pathLength={PATH_LENGTH}
          stroke={`url(#${sheenPatternId})`}
          strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
          strokeDashoffset={0}
        />
        <path
          ref={glossPathRef}
          className="screen-countdown-gloss"
          d={perimeterPath}
          pathLength={PATH_LENGTH}
          strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
          strokeDashoffset={0}
        />

        {/* 12-o'clock start/end diamond anchor */}
        <polygon
          className="screen-countdown-anchor"
          points={`${anchorX},${anchorY - 5} ${anchorX + 5},${anchorY} ${anchorX},${anchorY + 5} ${anchorX - 5},${anchorY}`}
        />

        {/* Glowing leading head orb riding the retreating tip */}
        <g
          ref={headGroupRef}
          className="screen-countdown-head"
          transform={`translate(${anchorX.toFixed(2)}, ${anchorY.toFixed(2)})`}
          style={{ opacity: 0 }}
        >
          <circle className="screen-countdown-head-halo" r={isMobile ? 9 : 11} />
          <circle className="screen-countdown-head-ring" r={isMobile ? 4.8 : 5.6} />
          <circle className="screen-countdown-head-core" r={isMobile ? 2.2 : 2.6} />
        </g>
      </svg>
    </div>
  );
}
