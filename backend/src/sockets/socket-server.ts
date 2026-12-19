import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";

import { config } from "../config/env.js";

let io: Server | undefined;

export function createSocketServer(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: config.FRONTEND_ORIGIN, credentials: true },
  });

  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ??
      socket.handshake.headers.authorization?.replace("Bearer ", "") ??
      parseCookie(socket.handshake.headers.cookie)?.icc_session;
    if (!token) {
      next(new Error("Authentication required"));
      return;
    }
    try {
      const payload = jwt.verify(token, config.SESSION_SECRET);
      if (typeof payload !== "object" || typeof payload.sub !== "string") {
        throw new Error("Invalid session");
      }
      socket.data.userId = payload.sub;
      socket.join(`user:${payload.sub}`);
      next();
    } catch {
      next(new Error("Invalid session"));
    }
  });

  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

function parseCookie(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  return Object.fromEntries(
    cookieHeader
      .split(";")
      .map((part) => part.trim().split("=", 2))
      .filter(([key, value]) => key && value)
      .map(([key, value]) => [key, decodeURIComponent(value)]),
  );
}
