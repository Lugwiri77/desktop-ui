/**
 * Chat WebSocket client
 *
 * Backend: backend/src/spreang_chat/websocket.rs, route `GET /api/spreang-chat/ws`.
 *
 * Added for scheduled sessions (§17), which cannot work over REST alone: a mesh call
 * needs SDP offers and ICE candidates pushed to a named peer the moment they are
 * produced, and polling would add seconds to every connection attempt.
 *
 * ---------------------------------------------------------------------------
 * Authentication is the first message, not a header
 * ---------------------------------------------------------------------------
 *
 * Browsers cannot set headers on a WebSocket handshake, so the server authenticates from
 * a `Connect` frame instead. Nothing is delivered until that frame is accepted, which is
 * why `connect()` resolves on `connected` rather than on `onopen`.
 *
 * ---------------------------------------------------------------------------
 * One connection per page, shared
 * ---------------------------------------------------------------------------
 *
 * `getChatSocket` returns a singleton. An earlier version of the iOS client opened a
 * socket per call site and processed every message three times; a module-level instance
 * makes that impossible here.
 */

import API_CONFIG from './config';
import { getAuthToken } from './api';

/** Every server frame carries a `type`; the rest varies by event. */
export interface ChatSocketEvent {
  type: string;
  [key: string]: unknown;
}

type Handler = (event: ChatSocketEvent) => void;

export type AccountTypeWire = 'personal' | 'business' | 'institution';

class ChatSocket {
  private ws: WebSocket | null = null;
  private handlers = new Set<Handler>();
  private authenticated = false;
  private closing = false;
  private reconnectAttempts = 0;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private pendingConnect: Promise<void> | null = null;

  private userId: string | null = null;
  private userType: AccountTypeWire = 'personal';

  /**
   * Opens the socket and authenticates.
   *
   * Idempotent: a second call while already connected, or while a connection is in
   * flight, returns the same promise rather than opening another socket.
   */
  connect(userId: string, userType: AccountTypeWire): Promise<void> {
    this.userId = userId;
    this.userType = userType;
    this.closing = false;

    if (this.authenticated && this.ws?.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.pendingConnect) return this.pendingConnect;

    this.pendingConnect = new Promise<void>((resolve, reject) => {
      const token = getAuthToken();
      if (!token) {
        this.pendingConnect = null;
        reject(new Error('Not signed in'));
        return;
      }

      const url = `${API_CONFIG.BASE_URL.replace(/^http/, 'ws')}/api/spreang-chat/ws`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (e) {
        this.pendingConnect = null;
        reject(e as Error);
        return;
      }
      this.ws = ws;

      // The handshake succeeding says nothing about being authorised, so the Connect
      // frame goes out immediately and the promise waits for the server's answer.
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'Connect',
            user_id: userId,
            user_type: userType,
            auth_token: token,
            secondary_password_provided: false,
          })
        );
      };

      ws.onmessage = (event) => {
        let payload: ChatSocketEvent;
        try {
          payload = JSON.parse(event.data);
        } catch {
          // Heartbeat replies and other non-JSON frames are not errors.
          return;
        }

        if (payload.type === 'connected') {
          this.authenticated = true;
          this.reconnectAttempts = 0;
          this.pendingConnect = null;
          this.startHeartbeat();
          resolve();
        }

        if (payload.type === 'error' && !this.authenticated) {
          this.pendingConnect = null;
          reject(new Error(String(payload.message ?? 'WebSocket rejected the connection')));
          return;
        }

        // Handlers are copied before iterating: a handler that unsubscribes itself, which
        // the session view does when a call ends, would otherwise mutate the live set.
        for (const handler of Array.from(this.handlers)) {
          try {
            handler(payload);
          } catch (e) {
            console.error('Chat socket handler threw:', e);
          }
        }
      };

      ws.onerror = () => {
        if (!this.authenticated) {
          this.pendingConnect = null;
          reject(new Error('Could not reach the chat server'));
        }
      };

      ws.onclose = () => {
        this.authenticated = false;
        this.pendingConnect = null;
        this.stopHeartbeat();
        if (!this.closing) this.scheduleReconnect();
      };
    });

    return this.pendingConnect;
  }

  /** Returns an unsubscribe function, so callers cannot leak a handler. */
  on(handler: Handler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  send(payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.authenticated) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  get isConnected(): boolean {
    return this.authenticated && this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * Closes for good.
   *
   * Only for signing out. Individual views unsubscribe with the function `on` returns;
   * closing the shared socket because one view unmounted would cut off the others.
   */
  disconnect(): void {
    this.closing = true;
    this.stopHeartbeat();
    this.handlers.clear();
    this.ws?.close();
    this.ws = null;
    this.authenticated = false;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'Ping' }));
      }
    }, 30_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  /** Backed off and capped: a server that is down should not be hammered. */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= 6 || !this.userId) return;
    const delay = Math.min(2000 * 2 ** this.reconnectAttempts, 30_000);
    this.reconnectAttempts += 1;
    setTimeout(() => {
      if (!this.closing && this.userId) {
        this.connect(this.userId, this.userType).catch(() => {
          /* the next close will schedule another attempt */
        });
      }
    }, delay);
  }
}

let instance: ChatSocket | null = null;

export function getChatSocket(): ChatSocket {
  if (!instance) instance = new ChatSocket();
  return instance;
}
