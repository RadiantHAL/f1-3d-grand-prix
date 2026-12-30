/**
 * Cloudflare Durable Object Real-Time WebSocket Room Relay (20–30 Hz quantized sync).
 * Falls back gracefully to existing D1 HTTP polling in local dev when DO binding is absent.
 */

interface WebSocketPairLike {
  0: WebSocket;
  1: WebSocket & { accept(): void };
}

declare const WebSocketPair: {
  new (): WebSocketPairLike;
};

export interface QuantizedRoomPacket {
  type: "state" | "join" | "leave" | "rulebook";
  user: string;
  x?: number;
  z?: number;
  yaw?: number;
  spd?: number;
  rulebookId?: string;
  ts: number;
}

export class RoomRealtimeDO {
  private readonly sockets = new Set<WebSocket>();

  public async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response(JSON.stringify({ ok: true, clients: this.sockets.size }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    this.sockets.add(server);

    server.addEventListener("message", (event) => {
      const payload = typeof event.data === "string" ? event.data : "";
      if (!payload || payload.length > 1024) return;
      for (const peer of this.sockets) {
        if (peer !== server) {
          try {
            peer.send(payload);
          } catch {
            this.sockets.delete(peer);
          }
        }
      }
    });
    const cleanup = () => this.sockets.delete(server);
    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);

    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
}

export async function onRequest(ctx: {
  request: Request;
  env: { ROOM_WS?: { idFromName(n: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } } };
}): Promise<Response> {
  const url = new URL(ctx.request.url);
  const code = (url.searchParams.get("code") ?? "").trim().toUpperCase();
  if (!code) return new Response("Missing room code", { status: 400 });
  if (!ctx.env.ROOM_WS) {
    return new Response(
      JSON.stringify({ fallback: "polling", message: "Durable Object ROOM_WS binding not active; using D1 polling." }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
  const id = ctx.env.ROOM_WS.idFromName(code);
  return ctx.env.ROOM_WS.get(id).fetch(ctx.request);
}
