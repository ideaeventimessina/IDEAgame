/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";

// Singleton socket shared across the entire app
let _socket: Socket | null = null;
// Vero dal momento in cui una pagina ha chiesto davvero il collegamento.
let _richiesto = false;

/**
 * Il socket condiviso, creato ma NON collegato: serve a chi vuole solo mettersi
 * in ascolto (AudioOrchestrator, montato alla radice su ogni pagina). Così home,
 * vetrina, login e admin non aprono un collegamento che tiene sveglio il server.
 */
export function socketSenzaCollegare(): Socket {
  if (!_socket) {
    _socket = io(window.location.origin, {
      path: "/socket.io",
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: Infinity,
      transports: ["websocket", "polling"],
    });
  }
  return _socket;
}

/** Access the shared Socket.IO singleton — connect-on-demand. */
export function getSocket(): Socket {
  const socket = socketSenzaCollegare();
  // Si collega alla prima richiesta di una pagina di gioco/TV/regia, come prima
  // faceva da solo alla creazione. Una volta sola: non deve riaprire un socket
  // che la pausa delle schede nascoste ha appena staccato.
  if (!_richiesto) {
    _richiesto = true;
    socket.connect();
  }
  return socket;
}

/** Per la pausa delle schede nascoste: agiscono solo se una pagina ha chiesto il collegamento. */
export function scollegaSocket(): void { if (_richiesto) _socket?.disconnect(); }
export function ricollegaSocket(): void { if (_richiesto) _socket?.connect(); }

// Track which rooms we are currently subscribed to so we can re-join on reconnect
const _rooms = new Set<string>();

export type SocketEventHandler<T = unknown> = (data: T) => void;

export interface UseEventSocketReturn {
  connected: boolean;
  joinedRoom: boolean;
  /** Subscribe to a socket event. Returns an unsub function. */
  on: <T = unknown>(event: string, handler: SocketEventHandler<T>) => () => void;
  /** Emit a socket event */
  emit: (event: string, data?: unknown) => void;
}

/**
 * Connect to the Socket.IO server and join the room for `eventId`.
 * Returns `connected` state and `on`/`emit` helpers.
 */
export function useEventSocket(eventId: string | null | undefined): UseEventSocketReturn {
  const [connected, setConnected] = useState(false);
  const [joinedRoom, setJoinedRoom] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;

    const roomKey = eventId ? `event:${eventId}` : null;

    const joinRoom = () => {
      if (eventId) {
        socket.emit("join:event", eventId);
        _rooms.add(eventId);
        setJoinedRoom(true);
      }
    };

    const onConnect = () => {
      setConnected(true);
      // Re-join all rooms (including current one) on reconnect
      _rooms.forEach((id) => socket.emit("join:event", id));
      if (eventId) setJoinedRoom(true);
    };

    const onDisconnect = () => {
      setConnected(false);
      setJoinedRoom(false);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    if (socket.connected) {
      setConnected(true);
      joinRoom();
    } else {
      socket.connect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      if (eventId) {
        _rooms.delete(eventId);
        socket.emit("leave:event", eventId);
      }
      if (roomKey) setJoinedRoom(false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  const on = useCallback(<T = unknown>(event: string, handler: SocketEventHandler<T>) => {
    const socket = getSocket();
    socket.on(event, handler as (...args: unknown[]) => void);
    return () => socket.off(event, handler as (...args: unknown[]) => void);
  }, []);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { connected, joinedRoom, on, emit };
}
