import { useCallback, useEffect, useRef, useState } from 'react';

export type WSStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface UseWebSocketReturn {
  status: WSStatus;
  connect: (ip: string) => void;
  disconnect: () => void;
  sendJSON: (obj: object) => void;
  lastMessage: string | null;
}

const RECONNECT_DELAY_MS = 2000;

function formatWebSocketUrl(input: string): string {
  let clean = input.trim();
  clean = clean.replace(/^ws:\/\//i, '').replace(/^http:\/\//i, '');
  clean = clean.replace(/\/.*$/, '');
  if (!clean.includes(':')) {
    clean = `${clean}:81`;
  }
  return `ws://${clean}`;
}

export function useWebSocket(): UseWebSocketReturn {
  const [status, setStatus] = useState<WSStatus>('disconnected');
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const ipRef = useRef<string>('');
  const shouldReconnectRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const connectInternal = useCallback((ip: string) => {
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    const url = formatWebSocketUrl(ip);
    setStatus('connecting');

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus('connected');
      };

      ws.onmessage = (event: { data?: any }) => {
        setLastMessage(typeof event.data === 'string' ? event.data : '');
      };



      ws.onerror = () => {
        setStatus('error');
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
        if (shouldReconnectRef.current) {
          reconnectTimerRef.current = setTimeout(() => {
            connectInternal(ipRef.current);
          }, RECONNECT_DELAY_MS);
        }
      };
    } catch {
      setStatus('error');
    }
  }, []);

  const connect = useCallback(
    (ip: string) => {
      clearReconnectTimer();
      ipRef.current = ip;
      shouldReconnectRef.current = true;
      connectInternal(ip);
    },
    [clearReconnectTimer, connectInternal],
  );

  const disconnect = useCallback(() => {
    clearReconnectTimer();
    shouldReconnectRef.current = false;
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setStatus('disconnected');
  }, [clearReconnectTimer]);

  const sendJSON = useCallback((obj: object) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify(obj));
      } catch (err) {
        console.warn('[WS] Send failed:', err);
      }
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearReconnectTimer();
      shouldReconnectRef.current = false;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [clearReconnectTimer]);

  return { status, connect, disconnect, sendJSON, lastMessage };
}

