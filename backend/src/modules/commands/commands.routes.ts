import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { config } from "../../config/env.js";
import { requireAuth } from "../../middleware/auth.js";
import { connectMqtt } from "../../mqtt/client.js";
import { emitToUser } from "../../sockets/socket-server.js";

export const commandsRouter = Router();
commandsRouter.use(requireAuth);

commandsRouter.post(
  "/devices/:deviceId/commands",
  async (request, response) => {
    const parsed = z
      .object({
        actuator: z.string().min(1).max(64),
        value: z.union([z.boolean(), z.number(), z.string()]),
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

    const device = await databasePool.query(
      `SELECT d.id,d.device_code,d.status,d.user_id,a.id AS actuator_id,a.actuator_type
     FROM devices d JOIN actuators a ON a.device_id=d.id
     WHERE d.id=$1 AND d.user_id=$2 AND a.actuator_key=$3`,
      [request.params.deviceId, request.authUser!.id, parsed.data.actuator],
    );
    if (!device.rows[0]) {
      response.status(404).json({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Perangkat atau aktuator tidak ditemukan",
        },
      });
      return;
    }
    if (device.rows[0].status !== "online") {
      response.status(409).json({
        success: false,
        error: {
          code: "DEVICE_OFFLINE",
          message: "Perangkat sedang offline",
        },
      });
      return;
    }
    const actuatorType = device.rows[0].actuator_type as
      "switch" | "button" | "slider";
    if (
      (actuatorType === "switch" && typeof parsed.data.value !== "boolean") ||
      (actuatorType === "slider" &&
        (typeof parsed.data.value !== "number" ||
          !Number.isFinite(parsed.data.value))) ||
      (actuatorType === "button" && parsed.data.value !== true)
    ) {
      response.status(400).json({
        success: false,
        error: {
          code: "INVALID_ACTUATOR_VALUE",
          message: "Nilai tidak sesuai dengan tipe aktuator",
        },
      });
      return;
    }

    const commandId = randomUUID();
    const issuedAt = new Date();
    const expiresAt = new Date(
      issuedAt.getTime() + config.COMMAND_TIMEOUT_SECONDS * 1000,
    );
    const payload = {
      command_id: commandId,
      schema_version: 1,
      actuator: parsed.data.actuator,
      value: parsed.data.value,
      issued_at: issuedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
    };

    const inserted = await databasePool.query(
      `INSERT INTO commands(id,device_id,actuator_id,requested_by,payload,status)
     VALUES($1,$2,$3,$4,$5,'queued') RETURNING *`,
      [
        commandId,
        device.rows[0].id,
        device.rows[0].actuator_id,
        request.authUser!.id,
        payload,
      ],
    );

    const mqtt = connectMqtt();
    mqtt.publish(
      `iot/v1/devices/${device.rows[0].device_code}/commands`,
      JSON.stringify(payload),
      { qos: 1, retain: false },
      async (error) => {
        if (error) {
          await databasePool.query(
            "UPDATE commands SET status='failed',error_message=$2 WHERE id=$1 AND status='queued'",
            [commandId, "MQTT publish failed"],
          );
          return;
        }
        const published = await databasePool.query(
          "UPDATE commands SET status='published',published_at=NOW() WHERE id=$1 AND status='queued'",
          [commandId],
        );
        if (!published.rowCount) return;
        const updated = await databasePool.query(
          "SELECT * FROM commands WHERE id=$1",
          [commandId],
        );
        emitToUser(request.authUser!.id, "command:update", updated.rows[0]);
      },
    );

    response.status(202).json({ success: true, data: inserted.rows[0] });
  },
);

commandsRouter.get("/devices/:deviceId/commands", async (request, response) => {
  const limit = Math.min(Number(request.query.limit ?? 50), 200);
  const result = await databasePool.query(
    `SELECT c.* FROM commands c JOIN devices d ON d.id=c.device_id
     WHERE c.device_id=$1 AND d.user_id=$2 ORDER BY c.created_at DESC LIMIT $3`,
    [request.params.deviceId, request.authUser!.id, Math.max(limit, 1)],
  );
  response.json({ success: true, data: result.rows });
});

commandsRouter.get("/commands/:commandId", async (request, response) => {
  const result = await databasePool.query(
    `SELECT c.* FROM commands c JOIN devices d ON d.id=c.device_id
     WHERE c.id=$1 AND d.user_id=$2`,
    [request.params.commandId, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Command tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});
