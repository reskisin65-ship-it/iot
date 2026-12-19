import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";

import { config } from "../../config/env.js";
import { databasePool } from "../../db/pool.js";
import { requireAuth, signSession } from "../../middleware/auth.js";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().toLowerCase(),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(8).max(128),
});

function sessionCookie(response: import("express").Response, token: string) {
  response.cookie("icc_session", token, {
    httpOnly: true,
    secure: config.COOKIE_SECURE === "true",
    sameSite: "lax",
    maxAge: 12 * 60 * 60 * 1000,
    path: "/",
  });
}

authRouter.post("/auth/register", async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request tidak valid",
        details: parsed.error.issues,
      },
    });
    return;
  }

  const existing = await databasePool.query(
    "SELECT id FROM users WHERE email = $1",
    [parsed.data.email],
  );
  if (existing.rowCount) {
    response.status(409).json({
      success: false,
      error: {
        code: "AUTH_UNAVAILABLE",
        message: "Tidak dapat menyelesaikan pendaftaran",
      },
    });
    return;
  }

  const id = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const result = await databasePool.query(
    `INSERT INTO users(id, name, email, password_hash)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, timezone`,
    [id, parsed.data.name, parsed.data.email, passwordHash],
  );
  const user = result.rows[0];
  const token = signSession({
    id: user.id,
    name: user.name,
    email: user.email,
  });
  sessionCookie(response, token);
  response.status(201).json({
    success: true,
    data: {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
      },
    },
  });
});

authRouter.post("/auth/login", async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request tidak valid",
        details: parsed.error.issues,
      },
    });
    return;
  }

  const result = await databasePool.query(
    "SELECT id, name, email, password_hash, timezone FROM users WHERE email = $1",
    [parsed.data.email],
  );
  const user = result.rows[0];
  if (
    !user ||
    !(await bcrypt.compare(parsed.data.password, user.password_hash))
  ) {
    response.status(401).json({
      success: false,
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email atau password tidak valid",
      },
    });
    return;
  }

  const token = signSession({
    id: user.id,
    name: user.name,
    email: user.email,
  });
  sessionCookie(response, token);
  response.json({
    success: true,
    data: {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
      },
    },
  });
});

authRouter.post("/auth/logout", (_request, response) => {
  response.clearCookie("icc_session", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  response.json({ success: true, data: { logged_out: true } });
});

authRouter.get("/auth/me", requireAuth, async (request, response) => {
  const result = await databasePool.query(
    "SELECT id, name, email, timezone FROM users WHERE id = $1",
    [request.authUser?.id],
  );
  if (!result.rows[0]) {
    response.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Sesi tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

authRouter.patch("/auth/me", requireAuth, async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      timezone: z.string().trim().min(1).max(64).optional(),
    })
    .safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request tidak valid",
        details: parsed.error.issues,
      },
    });
    return;
  }
  const result = await databasePool.query(
    `UPDATE users
     SET name = COALESCE($2, name), timezone = COALESCE($3, timezone), updated_at = NOW()
     WHERE id = $1
     RETURNING id, name, email, timezone`,
    [
      request.authUser?.id,
      parsed.data.name ?? null,
      parsed.data.timezone ?? null,
    ],
  );
  response.json({ success: true, data: result.rows[0] });
});

authRouter.post(
  "/auth/change-password",
  requireAuth,
  async (request, response) => {
    const parsed = z
      .object({
        current_password: z.string().min(8).max(128),
        new_password: z.string().min(8).max(128),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request tidak valid",
          details: parsed.error.issues,
        },
      });
      return;
    }
    const result = await databasePool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [request.authUser?.id],
    );
    if (
      !result.rows[0] ||
      !(await bcrypt.compare(
        parsed.data.current_password,
        result.rows[0].password_hash,
      ))
    ) {
      response.status(401).json({
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Password saat ini tidak valid",
        },
      });
      return;
    }
    const passwordHash = await bcrypt.hash(parsed.data.new_password, 12);
    await databasePool.query(
      "UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1",
      [request.authUser?.id, passwordHash],
    );
    response.json({ success: true, data: { changed: true } });
  },
);
