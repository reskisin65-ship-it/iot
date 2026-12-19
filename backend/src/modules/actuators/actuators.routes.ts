import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";

export const actuatorsRouter = Router();
actuatorsRouter.use(requireAuth);

actuatorsRouter.get(
  "/devices/:deviceId/actuators",
  async (request, response) => {
    const result = await databasePool.query(
      `SELECT a.* FROM actuators a
     JOIN devices d ON d.id=a.device_id
     WHERE a.device_id=$1 AND d.user_id=$2 ORDER BY a.created_at`,
      [request.params.deviceId, request.authUser!.id],
    );
    response.json({ success: true, data: result.rows });
  },
);

actuatorsRouter.post(
  "/devices/:deviceId/actuators",
  async (request, response) => {
    const parsed = z
      .object({
        actuator_key: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .regex(/^[a-zA-Z0-9_-]+$/),
        name: z.string().trim().min(1).max(120),
        actuator_type: z.enum(["switch", "button", "slider"]),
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
    const owner = await databasePool.query(
      "SELECT id FROM devices WHERE id=$1 AND user_id=$2",
      [request.params.deviceId, request.authUser!.id],
    );
    if (!owner.rows[0]) {
      response.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
      });
      return;
    }
    try {
      const result = await databasePool.query(
        `INSERT INTO actuators(id,device_id,actuator_key,name,actuator_type,state)
       VALUES ($1,$2,$3,$4,$5,'{}') RETURNING *`,
        [
          randomUUID(),
          request.params.deviceId,
          parsed.data.actuator_key,
          parsed.data.name,
          parsed.data.actuator_type,
        ],
      );
      response.status(201).json({ success: true, data: result.rows[0] });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "23505") {
        response.status(409).json({
          success: false,
          error: {
            code: "CONFLICT",
            message: "Actuator key sudah digunakan",
          },
        });
        return;
      }
      throw error;
    }
  },
);

actuatorsRouter.patch("/actuators/:id", async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      actuator_type: z.enum(["switch", "button", "slider"]).optional(),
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
    `UPDATE actuators a SET name=COALESCE($3,a.name), actuator_type=COALESCE($4,a.actuator_type), updated_at=NOW()
     FROM devices d WHERE a.id=$1 AND a.device_id=d.id AND d.user_id=$2 RETURNING a.*`,
    [
      request.params.id,
      request.authUser!.id,
      parsed.data.name ?? null,
      parsed.data.actuator_type ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Aktuator tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

actuatorsRouter.delete("/actuators/:id", async (request, response) => {
  const result = await databasePool.query(
    `DELETE FROM actuators a USING devices d
     WHERE a.id=$1 AND a.device_id=d.id AND d.user_id=$2 RETURNING a.id`,
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Aktuator tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});
