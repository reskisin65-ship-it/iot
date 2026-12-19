import { Router } from "express";

import { databasePool } from "../../db/pool.js";
import { requireAuth } from "../../middleware/auth.js";

export const telemetryRouter = Router();
telemetryRouter.use(requireAuth);

telemetryRouter.get(
  "/devices/:deviceId/telemetry/latest",
  async (request, response) => {
    const result = await databasePool.query(
      `SELECT DISTINCT ON (t.datastream_id)
       t.datastream_id, d.stream_key, d.name, d.data_type, d.unit,
       t.numeric_value, t.boolean_value, t.string_value, t.recorded_at
     FROM telemetry t
     JOIN datastreams d ON d.id=t.datastream_id
     JOIN devices dev ON dev.id=t.device_id
     WHERE t.device_id=$1 AND dev.user_id=$2
     ORDER BY t.datastream_id,t.recorded_at DESC`,
      [request.params.deviceId, request.authUser!.id],
    );
    response.json({ success: true, data: result.rows });
  },
);

telemetryRouter.get(
  "/devices/:deviceId/telemetry",
  async (request, response) => {
    const limit = Math.min(Number(request.query.limit ?? 100), 1000);
    const from =
      typeof request.query.from === "string" ? request.query.from : null;
    const to = typeof request.query.to === "string" ? request.query.to : null;
    const result = await databasePool.query(
      `SELECT t.*, d.stream_key, d.name, d.data_type, d.unit
     FROM telemetry t
     JOIN datastreams d ON d.id=t.datastream_id
     JOIN devices dev ON dev.id=t.device_id
     WHERE t.device_id=$1 AND dev.user_id=$2
       AND ($3::TIMESTAMPTZ IS NULL OR t.recorded_at >= $3)
       AND ($4::TIMESTAMPTZ IS NULL OR t.recorded_at <= $4)
     ORDER BY t.recorded_at DESC
     LIMIT $5`,
      [
        request.params.deviceId,
        request.authUser!.id,
        from,
        to,
        Math.max(limit, 1),
      ],
    );
    response.json({
      success: true,
      data: result.rows,
      meta: { limit: Math.max(limit, 1) },
    });
  },
);

telemetryRouter.get("/datastreams/:id/telemetry", async (request, response) => {
  const limit = Math.min(Number(request.query.limit ?? 100), 1000);
  const result = await databasePool.query(
    `SELECT t.*, d.stream_key, d.name, d.data_type, d.unit
     FROM telemetry t
     JOIN datastreams d ON d.id=t.datastream_id
     JOIN devices dev ON dev.id=d.device_id
     WHERE d.id=$1 AND dev.user_id=$2
     ORDER BY t.recorded_at DESC LIMIT $3`,
    [request.params.id, request.authUser!.id, Math.max(limit, 1)],
  );
  response.json({ success: true, data: result.rows });
});
