import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";

export const dashboardsRouter = Router();
dashboardsRouter.use(requireAuth);

dashboardsRouter.get("/", async (request, response) => {
  const result = await databasePool.query(
    "SELECT * FROM dashboards WHERE user_id=$1 ORDER BY created_at",
    [request.authUser!.id],
  );
  response.json({ success: true, data: result.rows });
});

dashboardsRouter.post("/", async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120),
      is_default: z.boolean().optional(),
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
  const id = randomUUID();
  const result = await databasePool.query(
    "INSERT INTO dashboards(id,user_id,name,is_default) VALUES($1,$2,$3,$4) RETURNING *",
    [
      id,
      request.authUser!.id,
      parsed.data.name,
      parsed.data.is_default ?? false,
    ],
  );
  response.status(201).json({ success: true, data: result.rows[0] });
});

dashboardsRouter.get("/:id", async (request, response) => {
  const dashboard = await databasePool.query(
    "SELECT * FROM dashboards WHERE id=$1 AND user_id=$2",
    [request.params.id, request.authUser!.id],
  );
  if (!dashboard.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Dashboard tidak ditemukan" },
    });
    return;
  }
  const widgets = await databasePool.query(
    "SELECT * FROM widgets WHERE dashboard_id=$1 ORDER BY created_at",
    [request.params.id],
  );
  response.json({
    success: true,
    data: { ...dashboard.rows[0], widgets: widgets.rows },
  });
});

dashboardsRouter.patch("/:id", async (request, response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      is_default: z.boolean().optional(),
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
    "UPDATE dashboards SET name=COALESCE($3,name),is_default=COALESCE($4,is_default),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *",
    [
      request.params.id,
      request.authUser!.id,
      parsed.data.name ?? null,
      parsed.data.is_default ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Dashboard tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

dashboardsRouter.delete("/:id", async (request, response) => {
  const result = await databasePool.query(
    "DELETE FROM dashboards WHERE id=$1 AND user_id=$2 RETURNING id",
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Dashboard tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});

dashboardsRouter.post("/:id/widgets", async (request, response) => {
  const parsed = z
    .object({
      datastream_id: z.string().uuid().nullable().optional(),
      actuator_id: z.string().uuid().nullable().optional(),
      widget_type: z.enum(["value", "gauge", "line_chart", "switch", "status"]),
      title: z.string().trim().min(1).max(120),
      layout: z.record(z.string(), z.any()).optional(),
      config: z.record(z.string(), z.any()).optional(),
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
  const dashboard = await databasePool.query(
    "SELECT id FROM dashboards WHERE id=$1 AND user_id=$2",
    [request.params.id, request.authUser!.id],
  );
  if (!dashboard.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Dashboard tidak ditemukan" },
    });
    return;
  }
  if (parsed.data.datastream_id) {
    const owned = await databasePool.query(
      "SELECT d.id FROM datastreams ds JOIN devices d ON d.id=ds.device_id WHERE ds.id=$1 AND d.user_id=$2",
      [parsed.data.datastream_id, request.authUser!.id],
    );
    if (!owned.rows[0]) {
      response.status(400).json({
        success: false,
        error: {
          code: "INVALID_RESOURCE",
          message: "Datastream tidak dimiliki pengguna",
        },
      });
      return;
    }
  }
  if (parsed.data.actuator_id) {
    const owned = await databasePool.query(
      "SELECT d.id FROM actuators a JOIN devices d ON d.id=a.device_id WHERE a.id=$1 AND d.user_id=$2",
      [parsed.data.actuator_id, request.authUser!.id],
    );
    if (!owned.rows[0]) {
      response.status(400).json({
        success: false,
        error: {
          code: "INVALID_RESOURCE",
          message: "Actuator tidak dimiliki pengguna",
        },
      });
      return;
    }
  }
  const id = randomUUID();
  const result = await databasePool.query(
    "INSERT INTO widgets(id,dashboard_id,datastream_id,actuator_id,widget_type,title,layout,config) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [
      id,
      request.params.id,
      parsed.data.datastream_id ?? null,
      parsed.data.actuator_id ?? null,
      parsed.data.widget_type,
      parsed.data.title,
      parsed.data.layout ?? {},
      parsed.data.config ?? {},
    ],
  );
  response.status(201).json({ success: true, data: result.rows[0] });
});

dashboardsRouter.patch("/widgets/:id", async (request, response) => {
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      layout: z.record(z.string(), z.any()).optional(),
      config: z.record(z.string(), z.any()).optional(),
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
    "UPDATE widgets w SET title=COALESCE($3,w.title),layout=COALESCE($4,w.layout),config=COALESCE($5,w.config),updated_at=NOW() FROM dashboards db WHERE w.id=$1 AND w.dashboard_id=db.id AND db.user_id=$2 RETURNING w.*",
    [
      request.params.id,
      request.authUser!.id,
      parsed.data.title ?? null,
      parsed.data.layout ?? null,
      parsed.data.config ?? null,
    ],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Widget tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: result.rows[0] });
});

dashboardsRouter.delete("/widgets/:id", async (request, response) => {
  const result = await databasePool.query(
    "DELETE FROM widgets w USING dashboards db WHERE w.id=$1 AND w.dashboard_id=db.id AND db.user_id=$2 RETURNING w.id",
    [request.params.id, request.authUser!.id],
  );
  if (!result.rows[0]) {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Widget tidak ditemukan" },
    });
    return;
  }
  response.json({ success: true, data: { deleted: true } });
});
