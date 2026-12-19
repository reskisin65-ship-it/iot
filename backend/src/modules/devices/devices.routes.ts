import bcrypt from "bcryptjs";
import { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";

export const devicesRouter = Router();

function validationError(
  response: import("express").Response,
  issues: unknown,
) {
  response.status(400).json({
    success: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Request tidak valid",
      details: issues,
    },
  });
}

devicesRouter.use(requireAuth);

devicesRouter.get("/devices", async (request, response) => {
  const result = await databasePool.query(
    `SELECT id, device_code, name, description, status, last_seen, created_at, updated_at
     FROM devices WHERE user_id = $1 ORDER BY created_at DESC`,
    [request.authUser?.id],
  );
  response.json({ success: true, data: result.rows });
});

devicesRouter.post("/devices", async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(120),
      description: z.string().trim().max(2000).optional(),
    })
    .safeParse(request.body);
  if (!parsed.success) {
    validationError(response, parsed.error.issues);
    return;
  }

  let deviceCode: string;
  for (;;) {
    deviceCode = `ESP32-${randomBytes(4).toString("hex").toUpperCase()}`;
    const exists = await databasePool.query(
      "SELECT 1 FROM devices WHERE device_code = $1",
      [deviceCode],
    );
    if (!exists.rowCount) break;
  }
  const credential = randomBytes(32).toString("base64url");
  const credentialHash = await bcrypt.hash(credential, 12);
  const id = randomUUID();
  const result = await databasePool.query(
    `INSERT INTO devices(id, user_id, device_code, name, description, credential_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, device_code, name, description, status, last_seen, created_at, updated_at`,
    [
      id,
      request.authUser?.id,
      deviceCode,
      parsed.data.name,
      parsed.data.description ?? null,
      credentialHash,
    ],
  );
  response.status(201).json({
    success: true,
    data: {
      device: result.rows[0],
      credential,
      credential_warning: "Credential ini hanya ditampilkan sekali.",
    },
  });
});

devicesRouter.get("/devices/:deviceId", async (request, response) => {
  const result = await databasePool.query(
    `SELECT id, device_code, name, description, status, last_seen, created_at, updated_at
     FROM devices WHERE id = $1 AND user_id = $2`,
    [request.params.deviceId, request.authUser?.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

devicesRouter.patch("/devices/:deviceId", async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      description: z.string().trim().max(2000).optional(),
    })
    .safeParse(request.body);
  if (!parsed.success) {
    validationError(response, parsed.error.issues);
    return;
  }
  const result = await databasePool.query(
    `UPDATE devices
     SET name = COALESCE($3, name), description = COALESCE($4, description), updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING id, device_code, name, description, status, last_seen, created_at, updated_at`,
    [
      request.params.deviceId,
      request.authUser?.id,
      parsed.data.name ?? null,
      parsed.data.description ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

devicesRouter.delete("/devices/:deviceId", async (request, response) => {
  const result = await databasePool.query(
    "DELETE FROM devices WHERE id = $1 AND user_id = $2 RETURNING id",
    [request.params.deviceId, request.authUser?.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});

devicesRouter.post(
  "/devices/:deviceId/rotate-credential",
  async (request, response) => {
    const credential = randomBytes(32).toString("base64url");
    const credentialHash = await bcrypt.hash(credential, 12);
    const result = await databasePool.query(
      `UPDATE devices SET credential_hash = $3, updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING id, device_code`,
      [request.params.deviceId, request.authUser?.id, credentialHash],
    );
    if (!result.rows[0]) {
      response.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
      });
      return;
    }
    response.json({
      success: true,
      data: {
        device: result.rows[0],
        credential,
        credential_warning: "Credential baru hanya ditampilkan sekali.",
      },
    });
  },
);
