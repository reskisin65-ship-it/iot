import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";

export const datastreamsRouter = Router();
datastreamsRouter.use(requireAuth);

const datastreamSchema = z.object({
  stream_key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(120),
  data_type: z.enum(["number", "boolean", "string"]),
  unit: z.string().trim().max(24).optional(),
  min_value: z.number().finite().optional(),
  max_value: z.number().finite().optional(),
});

async function ownsDevice(userId: string, deviceId: string) {
  const result = await databasePool.query(
    "SELECT id FROM devices WHERE id = $1 AND user_id = $2",
    [deviceId, userId],
  );
  return Boolean(result.rows[0]);
}

datastreamsRouter.get(
  "/devices/:deviceId/datastreams",
  async (request, response) => {
    if (!(await ownsDevice(request.authUser!.id, request.params.deviceId))) {
      response.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
      });
      return;
    }
    const result = await databasePool.query(
      "SELECT * FROM datastreams WHERE device_id = $1 ORDER BY created_at",
      [request.params.deviceId],
    );
    response.json({ success: true, data: result.rows });
  },
);

datastreamsRouter.post(
  "/devices/:deviceId/datastreams",
  async (request, response) => {
    const parsed = datastreamSchema.safeParse(request.body);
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
    if (!(await ownsDevice(request.authUser!.id, request.params.deviceId))) {
      response.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
      });
      return;
    }
    try {
      const id = randomUUID();
      const result = await databasePool.query(
        `INSERT INTO datastreams(id, device_id, stream_key, name, data_type, unit, min_value, max_value)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
        [
          id,
          request.params.deviceId,
          parsed.data.stream_key,
          parsed.data.name,
          parsed.data.data_type,
          parsed.data.unit ?? null,
          parsed.data.min_value ?? null,
          parsed.data.max_value ?? null,
        ],
      );
      response.status(201).json({ success: true, data: result.rows[0] });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "23505") {
        response.status(409).json({
          success: false,
          error: { code: "CONFLICT", message: "Stream key sudah digunakan" },
        });
        return;
      }
      throw error;
    }
  },
);

datastreamsRouter.patch("/datastreams/:id", async (request, response) => {
  const parsed = datastreamSchema.partial().safeParse(request.body);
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
    `UPDATE datastreams d
     SET stream_key=COALESCE($3, d.stream_key), name=COALESCE($4,d.name),
         data_type=COALESCE($5,d.data_type), unit=COALESCE($6,d.unit),
         min_value=COALESCE($7,d.min_value), max_value=COALESCE($8,d.max_value)
     FROM devices dev
     WHERE d.id=$1 AND d.device_id=dev.id AND dev.user_id=$2
     RETURNING d.*`,
    [
      request.params.id,
      request.authUser!.id,
      parsed.data.stream_key ?? null,
      parsed.data.name ?? null,
      parsed.data.data_type ?? null,
      parsed.data.unit ?? null,
      parsed.data.min_value ?? null,
      parsed.data.max_value ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Datastream tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

datastreamsRouter.delete("/datastreams/:id", async (request, response) => {
  const result = await databasePool.query(
    `DELETE FROM datastreams d USING devices dev
     WHERE d.id=$1 AND d.device_id=dev.id AND dev.user_id=$2 RETURNING d.id`,
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Datastream tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});
