import type { Response } from "express";

const clients = new Set<Response>();

export function subscribe(res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
  clients.add(res);
  const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
  res.on("close", () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

export type EventType =
  | "capture.created"
  | "mission.updated"
  | "chat.updated"
  | "review.started"
  | "review.finished"
  | "bridge.seen"
  | "state.changed";

export function broadcast(type: EventType, payload: Record<string, unknown> = {}) {
  const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(frame);
}
