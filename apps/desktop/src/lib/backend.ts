// WebSocket client for the protocol in /protocol.
export const BACKEND_URL = "ws://127.0.0.1:8765/ws";

export type ServerEvent =
  | { type: "answer.delta"; text: string }
  | { type: "audio.chunk"; data: string; format: "wav" | "pcm16" }
  | { type: "callout"; n: number; box: { x: number; y: number; w: number; h: number }; label?: string }
  | { type: "note"; markdown: string }
  | { type: "answer.done" }
  | { type: "error"; message: string };

export function connect(onEvent: (event: ServerEvent) => void): WebSocket {
  const socket = new WebSocket(BACKEND_URL);
  socket.onmessage = (msg) => onEvent(JSON.parse(msg.data) as ServerEvent);
  return socket;
}
