import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applySmartRoomPreset,
  isSmartRoomAutomationForbidden,
  SMART_ROOM_ACTUATORS,
  SMART_ROOM_DATASTREAMS,
  type PresetQueryClient,
} from "../src/presets/smart-room.js";

test("Smart Room preset matches the locked contract", () => {
  assert.deepEqual(
    SMART_ROOM_DATASTREAMS.map(({ stream_key }) => stream_key),
    [
      "temperature",
      "humidity",
      "light",
      "dark",
      "motion",
      "led",
      "buzzer",
      "auto_mode",
      "dht_valid",
    ],
  );
  assert.deepEqual(
    SMART_ROOM_DATASTREAMS.map(({ data_type, unit }) => [data_type, unit]),
    [
      ["number", "°C"],
      ["number", "%"],
      ["number", "ADC"],
      ["boolean", null],
      ["boolean", null],
      ["boolean", null],
      ["boolean", null],
      ["boolean", null],
      ["boolean", null],
    ],
  );
  assert.deepEqual(
    SMART_ROOM_ACTUATORS.map(({ actuator_key, actuator_type, state }) => [
      actuator_key,
      actuator_type,
      state,
    ]),
    [
      ["led", "switch", { value: false }],
      ["auto_mode", "switch", { value: true }],
    ],
  );
});

test("Smart Room preset application is idempotent", async () => {
  const existingDatastreams = new Set<string>();
  const existingActuators = new Set<string>();
  const client: PresetQueryClient = {
    async query(text, values) {
      const key = values?.[2];
      assert.equal(typeof key, "string");
      const isDatastream = text.includes("INTO datastreams");
      const existing = isDatastream ? existingDatastreams : existingActuators;
      if (existing.has(key)) return { rows: [] };
      existing.add(key);
      if (isDatastream) {
        return { rows: [{ stream_key: key }] };
      }
      return { rows: [{ actuator_key: key }] };
    },
  };

  const first = await applySmartRoomPreset(client, "device-id");
  const second = await applySmartRoomPreset(client, "device-id");

  assert.deepEqual(first.datastreams.created, [
    "temperature",
    "humidity",
    "light",
    "dark",
    "motion",
    "led",
    "buzzer",
    "auto_mode",
    "dht_valid",
  ]);
  assert.deepEqual(first.actuators.created, ["led", "auto_mode"]);
  assert.deepEqual(second.datastreams.existing, [
    "temperature",
    "humidity",
    "light",
    "dark",
    "motion",
    "led",
    "buzzer",
    "auto_mode",
    "dht_valid",
  ]);
  assert.deepEqual(second.actuators.existing, ["led", "auto_mode"]);
});

test("Smart Room automation guard blocks only local-control actuators", () => {
  assert.equal(isSmartRoomAutomationForbidden("smart_room", "led"), true);
  assert.equal(isSmartRoomAutomationForbidden("smart_room", "auto_mode"), true);
  assert.equal(
    isSmartRoomAutomationForbidden("smart_room", "another_actuator"),
    false,
  );
  assert.equal(isSmartRoomAutomationForbidden("generic", "led"), false);
});
