import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";

import { databasePool } from "../src/db/pool.js";
import { markStaleDevicesOffline } from "../src/jobs/offline-status.js";
import {
  availabilitySchema,
  handleTelemetry,
  resolveTimestamp,
  stateSchema,
  telemetrySchema,
} from "../src/mqtt/handlers.js";

const userId = randomUUID();
const staleDeviceId = randomUUID();
const recentDeviceId = randomUUID();
const timestampDeviceId = randomUUID();
const timestampDatastreamId = randomUUID();
const timestampDeviceCode = "ESP32-STAGE3-TIMESTAMP";
const timestampCredential = "stage3-timestamp-credential";

before(async () => {
  await databasePool.query(
    `INSERT INTO users(id,name,email,password_hash)
     VALUES($1,'Stage 3','stage3-network@example.com','unused')`,
    [userId],
  );
});

test("MQTT timestamp is optional and invalid values fall back to server time", () => {
  const base = {
    device_credential: "credential",
    message_id: "message",
    schema_version: 1,
    values: { temperature: 29.4 },
  };
  const absent = telemetrySchema.safeParse(base);
  const invalid = telemetrySchema.safeParse({
    ...base,
    timestamp: "not-a-timestamp",
  });
  const valid = telemetrySchema.safeParse({
    ...base,
    timestamp: "2026-12-21T01:00:00.000Z",
  });

  assert.equal(absent.success, true);
  assert.equal(invalid.success, true);
  assert.equal(invalid.success && invalid.data.timestamp, undefined);
  assert.equal(
    valid.success && valid.data.timestamp,
    "2026-12-21T01:00:00.000Z",
  );

  const fallback = resolveTimestamp(undefined);
  assert.equal(Number.isNaN(new Date(fallback).getTime()), false);
});

test("state and availability schemas accept absent or invalid timestamps", () => {
  const state = stateSchema.safeParse({
    device_credential: "credential",
    command_id: randomUUID(),
    schema_version: 1,
    actuator: "led",
    value: false,
    success: true,
    timestamp: "invalid",
  });
  const availability = availabilitySchema.safeParse({
    device_credential: "credential",
    status: "online",
  });

  assert.equal(state.success, true);
  assert.equal(state.success && state.data.timestamp, undefined);
  assert.equal(availability.success, true);
  assert.equal(availability.success && availability.data.timestamp, undefined);
});

test("offline status job marks only stale online devices offline", async () => {
  await databasePool.query(
    `INSERT INTO devices(
       id,user_id,device_code,name,credential_hash,status,last_seen
     )
     VALUES
       ($1,$3,'ESP32-STAGE3-STale','Stale','unused','online',NOW()-INTERVAL '20 seconds'),
       ($2,$3,'ESP32-STAGE3-RECENT','Recent','unused','online',NOW()-INTERVAL '5 seconds')`,
    [staleDeviceId, recentDeviceId, userId],
  );

  await markStaleDevicesOffline();

  const result = await databasePool.query(
    "SELECT id,status FROM devices WHERE id IN ($1,$2)",
    [staleDeviceId, recentDeviceId],
  );
  const statuses = new Map(
    result.rows.map((row: { id: string; status: string }) => [
      row.id,
      row.status,
    ]),
  );
  assert.equal(statuses.get(staleDeviceId), "offline");
  assert.equal(statuses.get(recentDeviceId), "online");
});

test("backend stores server time for absent or invalid telemetry timestamps", async () => {
  const credentialHash = await bcrypt.hash(timestampCredential, 12);
  await databasePool.query(
    `INSERT INTO devices(
       id,user_id,device_code,name,credential_hash,status
     )
     VALUES($1,$2,$3,'Timestamp','unused','online')`,
    [timestampDeviceId, userId, timestampDeviceCode],
  );
  await databasePool.query(
    `UPDATE devices SET credential_hash=$2 WHERE id=$1`,
    [timestampDeviceId, credentialHash],
  );
  await databasePool.query(
    `INSERT INTO datastreams(
       id,device_id,stream_key,name,data_type,unit
     )
     VALUES($1,$2,'temperature','Suhu','number','°C')`,
    [timestampDatastreamId, timestampDeviceId],
  );

  const base = {
    device_credential: timestampCredential,
    schema_version: 1,
    values: { temperature: 29.4 },
  };
  const beforeReceive = Date.now();
  await handleTelemetry(timestampDeviceCode, {
    ...base,
    message_id: "stage3-handler-no-timestamp",
  });
  await handleTelemetry(timestampDeviceCode, {
    ...base,
    message_id: "stage3-handler-invalid-timestamp",
    timestamp: "invalid",
  });
  await handleTelemetry(timestampDeviceCode, {
    ...base,
    message_id: "stage3-handler-valid-timestamp",
    timestamp: "2026-12-21T01:00:00.000Z",
  });

  const result = await databasePool.query(
    `SELECT message_id, recorded_at
     FROM telemetry
     WHERE device_id=$1
       AND message_id IN ($2,$3,$4)
     ORDER BY message_id`,
    [
      timestampDeviceId,
      "stage3-handler-no-timestamp",
      "stage3-handler-invalid-timestamp",
      "stage3-handler-valid-timestamp",
    ],
  );
  const rows = new Map(
    result.rows.map((row: { message_id: string; recorded_at: Date }) => [
      row.message_id,
      row.recorded_at,
    ]),
  );
  const absentTime = rows.get("stage3-handler-no-timestamp")?.getTime();
  const invalidTime = rows.get("stage3-handler-invalid-timestamp")?.getTime();
  assert.equal(absentTime !== undefined && absentTime >= beforeReceive, true);
  assert.equal(invalidTime !== undefined && invalidTime >= beforeReceive, true);
  assert.equal(
    rows.get("stage3-handler-valid-timestamp")?.toISOString(),
    "2026-12-21T01:00:00.000Z",
  );
});

after(async () => {
  await databasePool.query("DELETE FROM users WHERE id=$1", [userId]);
  await databasePool.end();
});
