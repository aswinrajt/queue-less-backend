import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { prisma } from "../../db/prisma.js";
import { verifyAccessToken } from "../../lib/jwt.js";
import { log } from "../../lib/log.js";

type Channel = "queue" | "token" | "business";
type Client = { socket: WebSocket; channel: Channel; id: string };

const clients = new Set<Client>();

export function publish(channel: Channel, id: string, event: { type: string; [key: string]: unknown }) {
  const payload = JSON.stringify({ channel, id, ...event });
  for (const client of clients) {
    if (client.channel === channel && client.id === id && client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(payload);
    }
  }
}

async function authorize(message: {
  channel: Channel;
  id: string;
  accessToken?: string;
  ticketToken?: string;
}) {
  if (message.channel === "token") {
    const token = message.ticketToken ?? message.id;
    const ticket = await prisma.ticket.findFirst({ where: { token } });
    if (!ticket) return false;
    return true;
  }
  if (!message.accessToken) return false;
  try {
    const payload = verifyAccessToken(message.accessToken);
    if (message.channel === "business") return payload.businessId === message.id;
    if (message.channel === "queue") {
      const queue = await prisma.queue.findFirst({ where: { id: message.id, businessId: payload.businessId } });
      return Boolean(queue);
    }
    return false;
  } catch {
    return false;
  }
}

export function attachRealtime(server: { on: (event: "upgrade", listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => void }) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    if (!url.startsWith("/api/v1/realtime")) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (socket) => {
    socket.on("message", async (raw) => {
      try {
        const message = JSON.parse(String(raw)) as {
          action?: string;
          channel?: Channel;
          id?: string;
          accessToken?: string;
          ticketToken?: string;
        };
        if (message.action !== "subscribe" || !message.channel || !message.id) {
          socket.send(JSON.stringify({ type: "error", message: "Invalid subscribe payload" }));
          return;
        }
        const allowed = await authorize({
          channel: message.channel,
          id: message.id,
          accessToken: message.accessToken,
          ticketToken: message.ticketToken,
        });
        if (!allowed) {
          socket.send(JSON.stringify({ type: "error", message: "Unauthorized" }));
          socket.close();
          return;
        }
        const client: Client = { socket, channel: message.channel, id: message.id };
        clients.add(client);
        socket.send(JSON.stringify({ type: "subscribed", channel: message.channel, id: message.id }));
        socket.on("close", () => clients.delete(client));
      } catch (error) {
        log("warn", "realtime message failed", { error: String(error) });
      }
    });
  });
}
