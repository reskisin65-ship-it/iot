import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";
import { isSmartRoomAutomationForbidden } from "../../presets/smart-room.js";

export const automationsRouter = Router();
automationsRouter.use(requireAuth);

const conditionSchema = z.object({
  datastream_key: z.string().min(1).max(64),
  operator: z.enum([">", ">=", "<", "<=", "==", "!="]),
  value: z.union([z.number(), z.boolean(), z.string()]),
});
const actionSchema = z.object({
  actuator_key: z.string().min(1).max(64),
  value: z.union([z.number(), z.boolean(), z.string()]),
});
const ruleSchema = z.object({
  device_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  condition_config: conditionSchema,
  action_config: actionSchema,
  enabled: z.boolean().optional(),
  cooldown_seconds: z.number().int().min(1).max(86400).optional(),
});

automationsRouter.get("/", async (request, response) => {
  const result = await databasePool.query(
    "SELECT * FROM automation_rules WHERE user_id=$1 ORDER BY created_at DESC",
    [request.authUser!.id],
  );
  response.json({ success: true, data: result.rows });
});

automationsRouter.post("/", async (request, response) => {
  const parsed = ruleSchema.safeParse(request.body);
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
    "SELECT id, template FROM devices WHERE id=$1 AND user_id=$2",
    [parsed.data.device_id, request.authUser!.id],
  );
  if (!owner.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Perangkat tidak ditemukan" },
    });
    return;
  }
  if (
    isSmartRoomAutomationForbidden(
      owner.rows[0].template as string,
      parsed.data.action_config.actuator_key,
    )
  ) {
    response.status(400).json({
      success: false,
      error: {
        code: "SMART_ROOM_AUTOMATION_FORBIDDEN",
        message:
          "Automation server tidak dapat mengontrol led atau auto_mode pada device Smart Room",
      },
    });
    return;
  }
  const streams = await databasePool.query(
    "SELECT data_type FROM datastreams WHERE device_id=$1 AND stream_key=$2",
    [parsed.data.device_id, parsed.data.condition_config.datastream_key],
  );
  if (!streams.rows[0]) {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_RESOURCE",
        message: "Datastream tidak ditemukan pada perangkat",
      },
    });
    return;
  }
  const conditionType = streams.rows[0].data_type as
    "number" | "boolean" | "string";
  const conditionValue = parsed.data.condition_config.value;
  const validConditionValue =
    (conditionType === "number" && typeof conditionValue === "number") ||
    (conditionType === "boolean" && typeof conditionValue === "boolean") ||
    (conditionType === "string" && typeof conditionValue === "string");
  if (
    !validConditionValue ||
    (conditionType !== "number" &&
      !["==", "!="].includes(parsed.data.condition_config.operator))
  ) {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_CONDITION",
        message: "Tipe nilai atau operator tidak sesuai dengan datastream",
      },
    });
    return;
  }
  const actuator = await databasePool.query(
    "SELECT id, actuator_type FROM actuators WHERE device_id=$1 AND actuator_key=$2",
    [parsed.data.device_id, parsed.data.action_config.actuator_key],
  );
  if (!actuator.rows[0]) {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_RESOURCE",
        message: "Actuator tidak ditemukan pada perangkat",
      },
    });
    return;
  }
  const actuatorType = actuator.rows[0].actuator_type as
    "switch" | "button" | "slider";
  const actionValue = parsed.data.action_config.value;
  if (
    (actuatorType === "switch" && typeof actionValue !== "boolean") ||
    (actuatorType === "button" && actionValue !== true) ||
    (actuatorType === "slider" &&
      (typeof actionValue !== "number" || !Number.isFinite(actionValue)))
  ) {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_ACTION",
        message: "Nilai aksi tidak sesuai dengan tipe aktuator",
      },
    });
    return;
  }
  const id = randomUUID();
  const result = await databasePool.query(
    "INSERT INTO automation_rules(id,device_id,user_id,name,condition_config,action_config,enabled,cooldown_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [
      id,
      parsed.data.device_id,
      request.authUser!.id,
      parsed.data.name,
      parsed.data.condition_config,
      parsed.data.action_config,
      parsed.data.enabled ?? true,
      parsed.data.cooldown_seconds ?? 60,
    ],
  );
  response.status(201).json({ success: true, data: result.rows[0] });
});

automationsRouter.get("/:id", async (request, response) => {
  const result = await databasePool.query(
    "SELECT * FROM automation_rules WHERE id=$1 AND user_id=$2",
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Automation tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

automationsRouter.patch("/:id", async (request, response) => {
  const parsed = ruleSchema.partial().safeParse(request.body);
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
  const automation = await databasePool.query(
    `SELECT r.id, d.template
     FROM automation_rules r
     JOIN devices d ON d.id=r.device_id
     WHERE r.id=$1 AND r.user_id=$2`,
    [request.params.id, request.authUser!.id],
  );
  if (!automation.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Automation tidak ditemukan" },
    });
    return;
  }
  if (
    parsed.data.action_config &&
    isSmartRoomAutomationForbidden(
      automation.rows[0].template as string,
      parsed.data.action_config.actuator_key,
    )
  ) {
    response.status(400).json({
      success: false,
      error: {
        code: "SMART_ROOM_AUTOMATION_FORBIDDEN",
        message:
          "Automation server tidak dapat mengontrol led atau auto_mode pada device Smart Room",
      },
    });
    return;
  }
  const result = await databasePool.query(
    "UPDATE automation_rules SET name=COALESCE($3,name),condition_config=COALESCE($4,condition_config),action_config=COALESCE($5,action_config),enabled=COALESCE($6,enabled),cooldown_seconds=COALESCE($7,cooldown_seconds),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *",
    [
      request.params.id,
      request.authUser!.id,
      parsed.data.name ?? null,
      parsed.data.condition_config ?? null,
      parsed.data.action_config ?? null,
      parsed.data.enabled ?? null,
      parsed.data.cooldown_seconds ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Automation tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

automationsRouter.delete("/:id", async (request, response) => {
  const result = await databasePool.query(
    "DELETE FROM automation_rules WHERE id=$1 AND user_id=$2 RETURNING id",
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Automation tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});

automationsRouter.get("/:id/executions", async (request, response) => {
  const result = await databasePool.query(
    "SELECT e.* FROM automation_executions e JOIN automation_rules r ON r.id=e.rule_id WHERE e.rule_id=$1 AND r.user_id=$2 ORDER BY e.created_at DESC LIMIT 200",
    [request.params.id, request.authUser!.id],
  );
  response.json({ success: true, data: result.rows });
});
