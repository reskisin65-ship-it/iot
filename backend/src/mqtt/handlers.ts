import bcrypt from "bcryptjs";
import type { MqttClient } from "mqtt";
import { z } from "zod";

import { databasePool } from "../db/pool.js";
import { config } from "../config/env.js";
import { emitToUser } from "../sockets/socket-server.js";
import { randomUUID } from "node:crypto";
import { connectMqtt } from "./client.js";

const optionalTimestampSchema = z.preprocess((value) => {
  if (typeof value !== "string") return undefined;
  return Number.isNaN(new Date(value).getTime()) ? undefined : value;
}, z.string().datetime().optional());

export function resolveTimestamp(timestamp: string | undefined): string {
  return timestamp ?? new Date().toISOString();
}

export const telemetrySchema = z.object({
  device_credential: z.string().min(1).max(128),
  message_id: z.string().min(1).max(100),
  schema_version: z.literal(1),
  timestamp: optionalTimestampSchema,
  values: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])),
});

export const stateSchema = z.object({
  device_credential: z.string().min(1).max(128),
  command_id: z.string().uuid(),
  schema_version: z.literal(1),
  actuator: z.string().min(1).max(64),
  value: z.union([z.boolean(), z.number(), z.string()]),
  success: z.boolean(),
  timestamp: optionalTimestampSchema,
});

export const availabilitySchema = z.object({
  device_credential: z.string().min(1).max(128),
  status: z.enum(["online", "offline"]),
  timestamp: optionalTimestampSchema,
});

export function subscribeDeviceTopics(client: MqttClient): void {
  if (
    (client as MqttClient & { __iccSubscriptionsInstalled?: boolean })
      .__iccSubscriptionsInstalled
  ) {
    return;
  }
  (
    client as MqttClient & { __iccSubscriptionsInstalled?: boolean }
  ).__iccSubscriptionsInstalled = true;
  client.subscribe("iot/v1/devices/+/telemetry", { qos: 1 });
  client.subscribe("iot/v1/devices/+/state", { qos: 1 });
  client.subscribe("iot/v1/devices/+/availability", { qos: 1 });

  client.on("message", (topic, payload) => {
    void handleMessage(topic, payload).catch((error) => {
      console.error(
        JSON.stringify({
          level: "error",
          message: "MQTT message handling failed",
          topic,
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
    });
  });
}

async function handleMessage(topic: string, payload: Buffer): Promise<void> {
  const match =
    /^iot\/v1\/devices\/([^/]+)\/(telemetry|state|availability)$/.exec(topic);
  if (!match) return;
  const [, deviceCode, kind] = match;
  if (payload.length > 64 * 1024) return;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(payload.toString("utf8"));
  } catch {
    return;
  }

  if (kind === "telemetry") {
    await handleTelemetry(deviceCode, parsedJson);
  } else if (kind === "state") {
    await handleState(deviceCode, parsedJson);
  } else {
    await handleAvailability(deviceCode, parsedJson);
  }
}

export async function handleTelemetry(
  deviceCode: string,
  payload: unknown,
): Promise<void> {
  const parsed = telemetrySchema.safeParse(payload);
  if (!parsed.success) return;

  const device = await authenticateDevice(
    deviceCode,
    parsed.data.device_credential,
  );
  if (!device) return;

  const recordedAt = resolveTimestamp(parsed.data.timestamp);
  const client = await databasePool.connect();
  const newReadings: Array<{
    datastream_id: string;
    stream_key: string;
    value: number | boolean | string;
    recorded_at: string;
  }> = [];
  try {
    await client.query("BEGIN");
    for (const [streamKey, value] of Object.entries(parsed.data.values)) {
      const stream = await client.query(
        "SELECT id, data_type, min_value, max_value FROM datastreams WHERE device_id=$1 AND stream_key=$2",
        [device.id, streamKey],
      );
      if (!stream.rows[0]) continue;
      const datastream = stream.rows[0];
      if (datastream.data_type === "number" && typeof value === "number") {
        if (datastream.min_value !== null && value < datastream.min_value)
          continue;
        if (datastream.max_value !== null && value > datastream.max_value)
          continue;
        const inserted = await client.query(
          `INSERT INTO telemetry(device_id,datastream_id,numeric_value,recorded_at,message_id)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT (datastream_id,message_id) WHERE message_id IS NOT NULL DO NOTHING`,
          [device.id, datastream.id, value, recordedAt, parsed.data.message_id],
        );
        if (inserted.rowCount) {
          newReadings.push({
            datastream_id: datastream.id,
            stream_key: streamKey,
            value,
            recorded_at: recordedAt,
          });
        }
      } else if (
        datastream.data_type === "boolean" &&
        typeof value === "boolean"
      ) {
        const inserted = await client.query(
          `INSERT INTO telemetry(device_id,datastream_id,boolean_value,recorded_at,message_id)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT (datastream_id,message_id) WHERE message_id IS NOT NULL DO NOTHING`,
          [device.id, datastream.id, value, recordedAt, parsed.data.message_id],
        );
        if (inserted.rowCount) {
          newReadings.push({
            datastream_id: datastream.id,
            stream_key: streamKey,
            value,
            recorded_at: recordedAt,
          });
        }
      } else if (
        datastream.data_type === "string" &&
        typeof value === "string"
      ) {
        const inserted = await client.query(
          `INSERT INTO telemetry(device_id,datastream_id,string_value,recorded_at,message_id)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT (datastream_id,message_id) WHERE message_id IS NOT NULL DO NOTHING`,
          [device.id, datastream.id, value, recordedAt, parsed.data.message_id],
        );
        if (inserted.rowCount) {
          newReadings.push({
            datastream_id: datastream.id,
            stream_key: streamKey,
            value,
            recorded_at: recordedAt,
          });
        }
      }
    }
    await client.query(
      "UPDATE devices SET status='online', last_seen=NOW(), updated_at=NOW() WHERE id=$1",
      [device.id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  for (const reading of newReadings) {
    emitToUser(device.user_id, "telemetry:update", {
      device_id: device.id,
      datastream_id: reading.datastream_id,
      stream_key: reading.stream_key,
      value: reading.value,
      recorded_at: reading.recorded_at,
    });
    await evaluateAutomations(device.id, reading.stream_key, reading.value);
  }
}

async function handleState(
  deviceCode: string,
  payload: unknown,
): Promise<void> {
  const parsed = stateSchema.safeParse(payload);
  if (!parsed.success) return;
  const device = await authenticateDevice(
    deviceCode,
    parsed.data.device_credential,
  );
  if (!device) return;

  const timestamp = resolveTimestamp(parsed.data.timestamp);
  const client = await databasePool.connect();
  let acknowledged: Record<string, unknown> | undefined;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE commands c SET status=$4, acknowledged_at=NOW(), error_message=$5
     FROM devices d, actuators a
     WHERE c.id=$1 AND c.device_id=d.id AND c.actuator_id=a.id
       AND d.device_code=$2 AND a.actuator_key=$3
       AND c.status IN ('queued','published')
       AND (c.payload->>'expires_at')::timestamptz > NOW()
       AND $6::timestamptz >= (c.payload->>'issued_at')::timestamptz
       AND $6::timestamptz <= (c.payload->>'expires_at')::timestamptz
       AND (NOT $7::boolean OR c.payload->'value'=$8::jsonb)
     RETURNING c.*, d.user_id`,
      [
        parsed.data.command_id,
        deviceCode,
        parsed.data.actuator,
        parsed.data.success ? "acknowledged" : "failed",
        parsed.data.success ? null : "Device reported command failure",
        timestamp,
        parsed.data.success,
        JSON.stringify(parsed.data.value),
      ],
    );
    acknowledged = result.rows[0];
    if (!acknowledged) {
      await client.query("ROLLBACK");
      return;
    }

    await client.query(
      `UPDATE actuators
       SET state=jsonb_build_object('value',$2::jsonb,'updated_at',$3::timestamptz),
           updated_at=NOW()
       WHERE id=$1`,
      [acknowledged.actuator_id, JSON.stringify(parsed.data.value), timestamp],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!acknowledged) return;
  emitToUser(acknowledged.user_id as string, "command:update", acknowledged);
  emitToUser(acknowledged.user_id as string, "actuator:state", {
    actuator_id: acknowledged.actuator_id,
    value: parsed.data.value,
  });
}

async function handleAvailability(
  deviceCode: string,
  payload: unknown,
): Promise<void> {
  const parsed = availabilitySchema.safeParse(payload);
  if (!parsed.success) return;
  const device = await authenticateDevice(
    deviceCode,
    parsed.data.device_credential,
  );
  if (!device) return;
  const result = await databasePool.query(
    `UPDATE devices SET status=$2::varchar, last_seen=CASE WHEN $2::text='online' THEN NOW() ELSE last_seen END,
     updated_at=NOW() WHERE id=$1 RETURNING id,user_id,status`,
    [device.id, parsed.data.status],
  );
  if (result.rows[0]) {
    emitToUser(result.rows[0].user_id, "device:status", result.rows[0]);
  }
}

async function authenticateDevice(
  deviceCode: string,
  credential: string,
): Promise<{ id: string; user_id: string } | null> {
  const result = await databasePool.query(
    "SELECT id, user_id, credential_hash FROM devices WHERE device_code=$1",
    [deviceCode],
  );
  const device = result.rows[0];
  if (!device || !(await bcrypt.compare(credential, device.credential_hash))) {
    return null;
  }
  return { id: device.id, user_id: device.user_id };
}

async function evaluateAutomations(
  deviceId: string,
  streamKey: string,
  value: number | boolean | string,
): Promise<void> {
  const rules = await databasePool.query(
    `SELECT r.*, d.device_code, d.user_id, d.status,
            a.id AS actuator_id
     FROM automation_rules r
     JOIN devices d ON d.id=r.device_id
     JOIN actuators a ON a.device_id=d.id
     WHERE r.device_id=$1 AND r.enabled=TRUE
       AND r.condition_config->>'datastream_key'=$2
       AND r.action_config->>'actuator_key'=a.actuator_key
       AND NOT (
         d.template='smart_room'
         AND r.action_config->>'actuator_key' IN ('led','auto_mode')
       )`,
    [deviceId, streamKey],
  );

  for (const rule of rules.rows) {
    if (
      rule.last_triggered_at &&
      Date.now() - new Date(rule.last_triggered_at).getTime() <
        Number(rule.cooldown_seconds) * 1000
    ) {
      continue;
    }

    const condition = rule.condition_config as {
      operator: ">" | ">=" | "<" | "<=" | "==" | "!=";
      value: number | boolean | string;
    };
    const action = rule.action_config as {
      actuator_key: string;
      value: number | boolean | string;
    };
    let matched = false;
    switch (condition.operator) {
      case ">":
        matched = typeof value === "number" && value > Number(condition.value);
        break;
      case ">=":
        matched = typeof value === "number" && value >= Number(condition.value);
        break;
      case "<":
        matched = typeof value === "number" && value < Number(condition.value);
        break;
      case "<=":
        matched = typeof value === "number" && value <= Number(condition.value);
        break;
      case "==":
        matched = value === condition.value;
        break;
      case "!=":
        matched = value !== condition.value;
        break;
    }
    if (!matched) continue;

    const commandId = randomUUID();
    const issuedAt = new Date();
    const payload = {
      command_id: commandId,
      schema_version: 1,
      actuator: action.actuator_key,
      value: action.value,
      issued_at: issuedAt.toISOString(),
      expires_at: new Date(
        issuedAt.getTime() + config.COMMAND_TIMEOUT_SECONDS * 1000,
      ).toISOString(),
    };

    const command = await databasePool.query(
      `INSERT INTO commands(id,device_id,actuator_id,requested_by,payload,status)
       VALUES($1,$2,$3,NULL,$4,'queued') RETURNING *`,
      [commandId, deviceId, rule.actuator_id, payload],
    );
    connectMqtt().publish(
      `iot/v1/devices/${rule.device_code}/commands`,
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
      },
    );

    await databasePool.query(
      "UPDATE automation_rules SET last_triggered_at=NOW(),updated_at=NOW() WHERE id=$1",
      [rule.id],
    );
    await databasePool.query(
      `INSERT INTO automation_executions(id,rule_id,command_id,result,details)
       VALUES($1,$2,$3,'triggered',$4)`,
      [
        randomUUID(),
        rule.id,
        command.rows[0].id,
        { stream_key: streamKey, value, condition, action },
      ],
    );
    emitToUser(rule.user_id, "automation:execution", {
      rule_id: rule.id,
      command_id: command.rows[0].id,
      result: "triggered",
    });
  }
}
