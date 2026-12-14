// WebSocket client for the protocol in /protocol. Reconnects on its own, because the app
// starts the backend at the same time as the window and it takes a few seconds to be ready.
import type { ClientMessage, ServerMessage } from "./protocol";

export const BACKEND_URL = "ws://127.0.0.1:8765/ws";

export class BackendClient {
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    private onMessage: (message: ServerMessage) => void,
    private onConnected: (connected: boolean) => void,
    private url = BACKEND_URL,
  ) {
    this.open();
  }

  private open() {
    if (this.closed) return;
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => this.onConnected(true);
    socket.onmessage = (event) => this.onMessage(JSON.parse(event.data) as ServerMessage);
    socket.onclose = () => {
      this.onConnected(false);
      if (!this.closed) this.retry = setTimeout(() => this.open(), 1000);
    };
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  close() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.close();
  }
}
