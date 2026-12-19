import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

import { config } from "../config/env.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
};

declare module "express-serve-static-core" {
  interface Request {
    authUser?: AuthUser;
  }
}

export function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const cookieToken = request.cookies?.icc_session as string | undefined;
  const bearerToken = request.headers.authorization?.startsWith("Bearer ")
    ? request.headers.authorization.slice(7)
    : undefined;
  const token = cookieToken ?? bearerToken;

  if (!token) {
    response.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
    return;
  }

  try {
    const payload = jwt.verify(token, config.SESSION_SECRET);
    if (
      typeof payload !== "object" ||
      typeof payload.sub !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string"
    ) {
      throw new Error("Invalid session payload");
    }
    request.authUser = {
      id: payload.sub,
      name: payload.name,
      email: payload.email,
    };
    next();
  } catch {
    response.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Session is invalid or expired" },
    });
  }
}

export function signSession(user: AuthUser): string {
  return jwt.sign(
    { name: user.name, email: user.email },
    config.SESSION_SECRET,
    { subject: user.id, expiresIn: "12h" },
  );
}
