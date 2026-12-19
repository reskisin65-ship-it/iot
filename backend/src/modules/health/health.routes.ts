import { Router } from "express";

import { databasePool } from "../../db/pool.js";
import { isMqttConnected } from "../../mqtt/client.js";

export const healthRouter = Router();

healthRouter.get("/health", (_request, response) => {
  response.status(200).json({
    success: true,
    data: { status: "ok" },
  });
});

healthRouter.get("/ready", async (_request, response) => {
  let databaseReady = false;

  try {
    await databasePool.query("SELECT 1");
    databaseReady = true;
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: "warn",
        message: "Readiness database check failed",
        error:
          error instanceof Error ? error.message : "Unknown database error",
      }),
    );
  }

  const mqttReady = isMqttConnected();
  const ready = databaseReady && mqttReady;

  response.status(ready ? 200 : 503).json({
    success: ready,
    data: {
      status: ready ? "ready" : "not_ready",
      dependencies: {
        database: databaseReady ? "connected" : "unavailable",
        mqtt: mqttReady ? "connected" : "unavailable",
      },
    },
    ...(ready
      ? {}
      : {
          error: {
            code: "DEPENDENCY_UNAVAILABLE",
            message: "One or more required services are unavailable",
          },
        }),
  });
});
