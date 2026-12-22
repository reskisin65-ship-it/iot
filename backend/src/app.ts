import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

import { config } from "./config/env.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { devicesRouter } from "./modules/devices/devices.routes.js";
import { datastreamsRouter } from "./modules/datastreams/datastreams.routes.js";
import { actuatorsRouter } from "./modules/actuators/actuators.routes.js";
import { telemetryRouter } from "./modules/telemetry/telemetry.routes.js";
import { commandsRouter } from "./modules/commands/commands.routes.js";
import { dashboardsRouter } from "./modules/dashboards/dashboards.routes.js";
import { automationsRouter } from "./modules/automations/automations.routes.js";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: config.FRONTEND_ORIGIN,
    credentials: true,
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use(
  rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.RATE_LIMIT_MAX,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (request) => request.path === "/health" || request.path === "/ready",
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        error: {
          code: "TOO_MANY_REQUESTS",
          message: "Too many requests, please try again later.",
        },
      });
    },
  }),
);

app.use((request, response, next) => {
  const startedAt = Date.now();

  response.on("finish", () => {
    console.log(
      JSON.stringify({
        level: "info",
        method: request.method,
        path: request.path,
        status: response.statusCode,
        duration_ms: Date.now() - startedAt,
      }),
    );
  });

  next();
});

app.use(healthRouter);
app.use("/api/v1", authRouter);
app.use("/api/v1", devicesRouter);
app.use("/api/v1", datastreamsRouter);
app.use("/api/v1", actuatorsRouter);
app.use("/api/v1", telemetryRouter);
app.use("/api/v1", commandsRouter);
app.use("/api/v1/dashboards", dashboardsRouter);
app.use("/api/v1/automations", automationsRouter);
app.use((_request, response) => {
  response.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
    },
  });
});

app.use(
  (
    error: Error,
    _request: express.Request,
    response: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Unhandled request error",
        error: error.message,
      }),
    );
    response.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    });
  },
);
