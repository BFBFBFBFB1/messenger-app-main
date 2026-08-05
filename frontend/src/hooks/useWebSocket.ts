import { useCallback, useEffect, useRef, useState } from "react";
import type { WSConnectionStatus, WSEvent } from "../types/chat";

type WSEventHandler = (event: WSEvent) => void;
type WSConnectHandler = () => void;

const MAX_RECONNECT_DELAY = 30000;
const BASE_RECONNECT_DELAY = 1000;
const MAX_OUTBOX = 200;

async function refreshSession(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchWsToken(): Promise<string | null> {
  try {
    let res = await fetch("/api/auth/ws-token", { credentials: "include" });
    if (res.status === 401) {
      const ok = await refreshSession();
      if (!ok) return null;
      res = await fetch("/api/auth/ws-token", { credentials: "include" });
    }
    if (!res.ok) return null;
    const data = await res.json();
    return data.token ?? null;
  } catch {
    return null;
  }
}

export function useWebSocket(
  onEvent: WSEventHandler,
  enabled: boolean,
  onReconnect?: WSConnectHandler,
) {
  const wsRef = useRef<WebSocket | null>(null);
  const enabledRef = useRef(enabled);
  const hasConnectedRef = useRef(false);
  const onEventRef = useRef(onEvent);
  const onReconnectRef = useRef(onReconnect);
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outboxRef = useRef<object[]>([]);
  const [status, setStatus] = useState<WSConnectionStatus>("connecting");

  enabledRef.current = enabled;
  onEventRef.current = onEvent;
  onReconnectRef.current = onReconnect;

  const flushOutbox = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const pending = outboxRef.current;
    outboxRef.current = [];
    for (const data of pending) {
      try {
        ws.send(JSON.stringify(data));
      } catch {
        outboxRef.current.push(data);
        break;
      }
    }
  }, []);

  const enqueue = useCallback((data: object) => {
    if (outboxRef.current.length >= MAX_OUTBOX) {
      outboxRef.current.shift();
    }
    outboxRef.current.push(data);
  }, []);

  /** Returns true if the payload was sent or queued for delivery. */
  const send = useCallback(
    (data: object): boolean => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(data));
          return true;
        } catch {
          enqueue(data);
          return true;
        }
      }
      if (enabledRef.current) {
        enqueue(data);
        return true;
      }
      return false;
    },
    [enqueue],
  );

  const connect = useCallback(async () => {
    if (!enabledRef.current) return;

    setStatus("connecting");

    const token = await fetchWsToken();
    if (!enabledRef.current) return;

    // Without a token WS is rejected with 403 — wait and retry instead of spamming.
    if (!token) {
      setStatus("disconnected");
      const delay = Math.min(
        BASE_RECONNECT_DELAY * 2 ** reconnectAttempt.current + Math.random() * 500,
        MAX_RECONNECT_DELAY,
      );
      reconnectAttempt.current += 1;
      reconnectTimer.current = setTimeout(connect, delay);
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const tokenParam = `?token=${encodeURIComponent(token)}`;

    // In dev, connect via Vite proxy (same origin as the page)
    const wsUrl = `${protocol}//${window.location.host}/ws${tokenParam}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      hasConnectedRef.current = true;
      setStatus("connected");
      reconnectAttempt.current = 0;
      onReconnectRef.current?.();
      flushOutbox();
    };

    ws.onmessage = (e) => {
      try {
        onEventRef.current(JSON.parse(e.data) as WSEvent);
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      // onclose will handle reconnect
    };

    ws.onclose = () => {
      wsRef.current = null;
      if (!enabledRef.current) {
        setStatus("disconnected");
        return;
      }

      setStatus("disconnected");
      const delay = Math.min(
        BASE_RECONNECT_DELAY * 2 ** reconnectAttempt.current + Math.random() * 500,
        MAX_RECONNECT_DELAY,
      );
      reconnectAttempt.current += 1;
      reconnectTimer.current = setTimeout(connect, delay);
    };
  }, [flushOutbox]);

  useEffect(() => {
    if (!enabled) {
      setStatus("disconnected");
      outboxRef.current = [];
      return;
    }

    enabledRef.current = true;
    connect();
    const pingInterval = setInterval(() => send({ type: "ping" }), 30000);

    return () => {
      enabledRef.current = false;
      clearInterval(pingInterval);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [enabled, connect, send]);

  return { send, status };
}
