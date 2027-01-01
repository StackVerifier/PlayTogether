import { useCallback, useEffect, useRef, useState } from 'react';

export type ConnectionStatus = 'loading' | 'connected' | 'reconnecting' | 'offline' | 'room-closed';

export const MAX_AUTO_RECONNECT_ATTEMPTS = 5;

export interface BackoffOptions {
  baseMs?: number;
  capMs?: number;
  jitterRatio?: number;
}

/**
 * Computes capped exponential backoff delay with +/- jitter (default ±20%).
 */
export function computeBackoffDelayMs(
  attempt: number,
  rng: () => number = Math.random,
  options: BackoffOptions = {},
): number {
  const { baseMs = 1000, capMs = 15_000, jitterRatio = 0.2 } = options;
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = Math.min(capMs, baseMs * 2 ** safeAttempt);
  const jitterSpan = raw * jitterRatio;
  const delta = (rng() * 2 - 1) * jitterSpan;
  return Math.max(250, Math.round(raw + delta));
}

export interface RoomConnectionOptions {
  enabled: boolean;
  heartbeatIntervalMs?: number;
  probe: () => Promise<'ok' | 'room-closed'>;
}

export interface RoomConnectionState {
  status: ConnectionStatus;
  isConnected: boolean;
  retryCount: number;
  lastSyncedAt: number | null;
  reconnectNow: () => void;
}

/**
 * Tracks real room transport health via server snapshot probes,
 * browser online/offline transitions, tab visibility recovery,
 * and capped exponential backoff retries.
 */
export function useRoomConnection({
  enabled,
  heartbeatIntervalMs = 25_000,
  probe,
}: RoomConnectionOptions): RoomConnectionState {
  const [status, setStatus] = useState<ConnectionStatus>(enabled ? 'loading' : 'offline');
  const [retryCount, setRetryCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const probeRef = useRef(probe);
  const retryTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const closedRef = useRef(false);
  const attemptRef = useRef(0);

  useEffect(() => {
    probeRef.current = probe;
  }, [probe]);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const runProbeRef = useRef<(isManual?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    runProbeRef.current = async (isManual = false) => {
      if (!enabled || !mountedRef.current || closedRef.current || inFlightRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        clearRetryTimer();
        setStatus('offline');
        return;
      }

      if (isManual) {
        clearRetryTimer();
        attemptRef.current = 0;
        setRetryCount(0);
      }

      inFlightRef.current = true;
      try {
        const result = await probeRef.current();
        if (!mountedRef.current) return;

        if (result === 'room-closed') {
          closedRef.current = true;
          clearRetryTimer();
          setStatus('room-closed');
          return;
        }

        clearRetryTimer();
        attemptRef.current = 0;
        setRetryCount(0);
        setLastSyncedAt(Date.now());
        setStatus('connected');
      } catch {
        if (!mountedRef.current || closedRef.current) return;

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setStatus('offline');
          return;
        }

        const nextAttempt = attemptRef.current + 1;
        attemptRef.current = nextAttempt;
        setRetryCount(nextAttempt);

        if (nextAttempt <= MAX_AUTO_RECONNECT_ATTEMPTS) {
          setStatus('reconnecting');
          const delay = computeBackoffDelayMs(nextAttempt - 1);
          clearRetryTimer();
          retryTimerRef.current = window.setTimeout(() => {
            void runProbeRef.current(false);
          }, delay);
        } else {
          setStatus('offline');
        }
      } finally {
        inFlightRef.current = false;
      }
    };
  }, [enabled, clearRetryTimer]);

  const reconnectNow = useCallback(() => {
    void runProbeRef.current(true);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    closedRef.current = false;
    attemptRef.current = 0;

    if (!enabled) {
      return () => {
        mountedRef.current = false;
        clearRetryTimer();
      };
    }

    const initTimer = window.setTimeout(() => {
      void runProbeRef.current(true);
    }, 0);

    const handleOnline = () => {
      void runProbeRef.current(true);
    };
    const handleOffline = () => {
      clearRetryTimer();
      if (!closedRef.current) {
        setStatus('offline');
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !closedRef.current) {
        void runProbeRef.current(false);
      }
    };

    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !closedRef.current) {
        void runProbeRef.current(false);
      }
    }, heartbeatIntervalMs);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initTimer);
      window.clearInterval(heartbeatId);
      clearRetryTimer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, heartbeatIntervalMs, clearRetryTimer]);

  return {
    status: enabled ? status : 'offline',
    isConnected: enabled && status === 'connected',
    retryCount,
    lastSyncedAt,
    reconnectNow,
  };
}
