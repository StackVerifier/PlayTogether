import { useCallback, useEffect, useRef, useState } from 'react';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface ConnectionState {
  status: ConnectionStatus;
  retryCount: number;
  simulatedOffline: boolean;
  isConnected: boolean;
  simulateDisconnect: () => void;
  reconnect: () => void;
}

/**
 * Tarayıcı online/offline olaylarını dinler ve test/demo amacıyla
 * manuel bağlantı kopma simülasyonu ile otomatik yeniden bağlanma akışı sunar.
 */
export function useConnectionManager(): ConnectionState {
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      setReconnecting(false);
      setRetryCount(0);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setReconnecting(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearTimer();
    };
  }, [clearTimer]);

  const simulateDisconnect = useCallback(() => {
    clearTimer();
    setSimulatedOffline(true);
    setReconnecting(false);
    setRetryCount((prev) => prev + 1);
  }, [clearTimer]);

  const reconnect = useCallback(() => {
    clearTimer();
    setReconnecting(true);
    setRetryCount((prev) => prev + 1);
    timerRef.current = window.setTimeout(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        setSimulatedOffline(false);
        setBrowserOnline(true);
        setReconnecting(false);
      } else {
        setReconnecting(false);
      }
    }, 900);
  }, [clearTimer]);

  const isConnected = browserOnline && !simulatedOffline && !reconnecting;
  const status: ConnectionStatus = reconnecting
    ? 'reconnecting'
    : isConnected
      ? 'connected'
      : 'disconnected';

  return {
    status,
    retryCount,
    simulatedOffline,
    isConnected,
    simulateDisconnect,
    reconnect,
  };
}
