import { z } from "zod";
import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  MQTT_URL: z
    .string()
    .url()
    .refine(
      (value) =>
        ["mqtt:", "mqtts:", "ws:", "wss:"].includes(new URL(value).protocol),
      {
        message: "Must use an MQTT or WebSocket MQTT URL",
      },
    ),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  SESSION_SECRET: z
    .string()
    .min(32)
    .default("development_only_secret_replace_before_production"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  COMMAND_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(3_600_000)
    .default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(10_000).default(300),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  const missingOrInvalid = parsedEnvironment.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${missingOrInvalid}`);
}

export const config = parsedEnvironment.data;
