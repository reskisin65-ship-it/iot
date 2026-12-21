import bcrypt from "bcryptjs";
import { Router } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";
import { applySmartRoomPreset } from "../../presets/smart-room.js";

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
    `SELECT id, device_code, name, description, template, status, last_seen, created_at, updated_at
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
      template: z.enum(["generic", "smart_room"]).optional(),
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
  const template = parsed.data.template ?? "generic";
  const client = await databasePool.connect();
  let device;
  let preset;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO devices(
         id, user_id, device_code, name, description, credential_hash, template
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, device_code, name, description, template, status,
                 last_seen, created_at, updated_at`,
      [
        id,
        request.authUser?.id,
        deviceCode,
        parsed.data.name,
        parsed.data.description ?? null,
        credentialHash,
        template,
      ],
    );
    device = result.rows[0];
    if (template === "smart_room") {
      preset = await applySmartRoomPreset(client, id);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  response.status(201).json({
    success: true,
    data: {
      device,
      credential,
      credential_warning: "Credential ini hanya ditampilkan sekali.",
      ...(preset ? { preset } : {}),
    },
  });
});

devicesRouter.get("/devices/:deviceId", async (request, response) => {
  const result = await databasePool.query(
    `SELECT id, device_code, name, description, template, status, last_seen, created_at, updated_at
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
     RETURNING id, device_code, name, description, template, status, last_seen, created_at, updated_at`,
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

devicesRouter.post(
  "/devices/:deviceId/apply-smart-room-preset",
  async (request, response) => {
    const client = await databasePool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT id, device_code, name, description, template, status,
                last_seen, created_at, updated_at
         FROM devices
         WHERE id=$1 AND user_id=$2
         FOR UPDATE`,
        [request.params.deviceId, request.authUser?.id],
      );
      if (!owned.rows[0]) {
        await client.query("ROLLBACK");
        response.status(404).json({
          success: false,
          error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
        });
        return;
      }

      const preset = await applySmartRoomPreset(
        client,
        request.params.deviceId,
      );
      const updated = await client.query(
        `UPDATE devices
         SET template='smart_room', updated_at=NOW()
         WHERE id=$1
         RETURNING id, device_code, name, description, template, status,
                   last_seen, created_at, updated_at`,
        [request.params.deviceId],
      );
      await client.query("COMMIT");
      response.json({
        success: true,
        data: { device: updated.rows[0], preset },
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },
);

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
