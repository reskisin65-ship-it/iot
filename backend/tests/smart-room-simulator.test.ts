import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createBootMessageId,
  scenarioInput,
  SmartRoomState,
} from "../src/simulator/smart-room.js";
import { readSimulatorConfig } from "../src/simulator/device-simulator.js";

test("Smart Room AUTO lighting follows dark and 30-second motion hold", () => {
  const room = new SmartRoomState();
  room.updateSensors(
    {
      light: 3000,
      motion: true,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    0,
  );
  assert.equal(room.telemetry().led, false);

  room.updateSensors(
    {
      light: 1000,
      motion: true,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    3000,
  );
  assert.equal(room.telemetry().dark, true);
  assert.equal(room.telemetry().motion, true);
  assert.equal(room.telemetry().led, true);

  room.updateSensors(
    {
      light: 1000,
      motion: false,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    32_999,
  );
  assert.equal(room.telemetry().motion, true);
  assert.equal(room.telemetry().led, true);

  room.updateSensors(
    {
      light: 1000,
      motion: false,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    33_000,
  );
  assert.equal(room.telemetry().motion, false);
  assert.equal(room.telemetry().led, false);
});

test("Smart Room buzzer follows temperature hysteresis and DHT failure", () => {
  const room = new SmartRoomState();
  room.updateSensors(
    {
      light: 3000,
      motion: false,
      temperature: 31,
      humidity: 65,
      dhtValid: true,
    },
    0,
  );
  assert.equal(room.telemetry().buzzer, true);

  room.updateSensors(
    {
      light: 3000,
      motion: false,
      temperature: 29.5,
      humidity: 65,
      dhtValid: true,
    },
    3000,
  );
  assert.equal(room.telemetry().buzzer, true);

  room.updateSensors(
    {
      light: 3000,
      motion: false,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    6000,
  );
  assert.equal(room.telemetry().buzzer, false);

  room.updateSensors(
    {
      light: 3000,
      motion: false,
      dhtValid: false,
    },
    9000,
  );
  assert.equal(room.telemetry().dht_valid, false);
  assert.equal(room.telemetry().temperature, undefined);
  assert.equal(room.telemetry().humidity, undefined);
  assert.equal(room.telemetry().buzzer, false);
});

test("LED command enters manual and auto_mode true evaluates conditions", () => {
  const room = new SmartRoomState();
  room.updateSensors(
    {
      light: 1000,
      motion: true,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    0,
  );
  assert.equal(room.telemetry().led, true);

  const led = room.handleCommand(
    "command-led",
    "led",
    false,
    "2099-01-01T00:00:00.000Z",
    Date.now(),
  );
  assert.deepEqual(led, { success: true, actuator: "led", value: false });
  assert.equal(room.telemetry().auto_mode, false);
  assert.equal(room.telemetry().led, false);

  room.updateSensors(
    {
      light: 1000,
      motion: true,
      temperature: 29,
      humidity: 65,
      dhtValid: true,
    },
    3000,
  );
  assert.equal(room.telemetry().led, false);

  const auto = room.handleCommand(
    "command-auto",
    "auto_mode",
    true,
    "2099-01-01T00:00:00.000Z",
    Date.now(),
  );
  assert.deepEqual(auto, {
    success: true,
    actuator: "auto_mode",
    value: true,
  });
  assert.equal(room.telemetry().auto_mode, true);
  assert.equal(room.telemetry().led, true);
});

test("invalid command is acknowledged false and duplicate command is ignored", () => {
  const room = new SmartRoomState();
  const invalid = room.handleCommand(
    "command-invalid",
    "buzzer",
    true,
    "2099-01-01T00:00:00.000Z",
    Date.now(),
  );
  assert.deepEqual(invalid, {
    success: false,
    actuator: "buzzer",
    value: true,
  });

  const duplicate = room.handleCommand(
    "command-invalid",
    "led",
    true,
    "2099-01-01T00:00:00.000Z",
    Date.now(),
  );
  assert.equal(duplicate, null);
});

test("boot message IDs stay unique and cycle exposes documented scenarios", () => {
  assert.equal(createBootMessageId("abcd1234", 1), "boot-abcd1234-000001");
  assert.equal(createBootMessageId("abcd1234", 2), "boot-abcd1234-000002");
  assert.equal(scenarioInput("motion_stop", 0).motion, true);
  assert.equal(scenarioInput("motion_stop", 4000).motion, false);
  assert.equal(scenarioInput("dht_fail", 0).dhtValid, false);
});

test("simulator configuration rejects missing device credentials", () => {
  assert.throws(() => readSimulatorConfig({}), /SIMULATOR_DEVICE_CODE/);
  assert.throws(
    () =>
      readSimulatorConfig({
        SIMULATOR_DEVICE_CODE: "ESP32-TEST",
        SIMULATOR_DEVICE_CREDENTIAL: "credential",
        SIMULATOR_SCENARIO: "unknown",
      }),
    /Unknown SIMULATOR_SCENARIO/,
  );
});
