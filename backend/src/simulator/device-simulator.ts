import dotenv from "dotenv";
import mqtt, { type MqttClient } from "mqtt";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  createBootMessageId,
  scenarioInput,
  SmartRoomState,
  type SmartRoomScenario,
} from "./smart-room.js";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const brokerUrl = process.env.MQTT_URL ?? "mqtt://localhost:1883";

const validScenarios: SmartRoomScenario[] = [
  "cycle",
  "bright_motion",
  "dark_motion",
  "motion_stop",
  "temp_high",
  "temp_low",
  "dht_fail",
  "manual_auto",
];

export function readSimulatorConfig(environment: NodeJS.ProcessEnv): {
  deviceCode: string;
  deviceCredential: string;
  scenario: SmartRoomScenario;
} {
  const deviceCode = environment.SIMULATOR_DEVICE_CODE;
  const deviceCredential = environment.SIMULATOR_DEVICE_CREDENTIAL;
  const scenario = (environment.SIMULATOR_SCENARIO ??
    "cycle") as SmartRoomScenario;
  if (!deviceCode || !deviceCredential) {
    throw new Error(
      "Set SIMULATOR_DEVICE_CODE and SIMULATOR_DEVICE_CREDENTIAL for a provisioned device.",
    );
  }
  if (!validScenarios.includes(scenario)) {
    throw new Error(`Unknown SIMULATOR_SCENARIO: ${scenario}`);
  }
  return { deviceCode, deviceCredential, scenario };
}

export function startSmartRoomSimulator(
  environment: NodeJS.ProcessEnv = process.env,
): MqttClient {
  const { deviceCode, deviceCredential, scenario } =
    readSimulatorConfig(environment);

  const bootId = randomUUID().slice(0, 8);
  const room = new SmartRoomState();
  let sequence = 0;
  const startedAt = Date.now();
  const base = `iot/v1/devices/${deviceCode}`;
  const commandTopic = `${base}/commands`;
  const telemetryTopic = `${base}/telemetry`;
  const stateTopic = `${base}/state`;
  const availabilityTopic = `${base}/availability`;

  const client = mqtt.connect(brokerUrl, {
    clientId: `icc-smart-room-${bootId}`,
    reconnectPeriod: 2000,
    will: {
      topic: availabilityTopic,
      payload: JSON.stringify({
        device_credential: deviceCredential,
        status: "offline",
      }),
      qos: 1,
      retain: false,
    },
  });

  function publishAvailability(
    status: "online" | "offline",
    callback?: () => void,
  ): void {
    client.publish(
      availabilityTopic,
      JSON.stringify({
        device_credential: deviceCredential,
        status,
      }),
      { qos: 1, retain: false },
      callback,
    );
  }

  function publishTelemetry(): void {
    sequence += 1;
    room.updateSensors(
      scenarioInput(scenario, Date.now() - startedAt),
      Date.now(),
    );
    client.publish(
      telemetryTopic,
      JSON.stringify({
        device_credential: deviceCredential,
        message_id: createBootMessageId(bootId, sequence),
        schema_version: 1,
        timestamp: new Date().toISOString(),
        values: room.telemetry(),
      }),
      { qos: 1 },
    );
  }

  client.on("connect", () => {
    client.subscribe(commandTopic, { qos: 1 });
    publishAvailability("online");
    publishTelemetry();
  });

  const telemetryTimer = setInterval(publishTelemetry, 3000);
  telemetryTimer.unref();

  client.on("message", (topic, payload) => {
    if (topic !== commandTopic) return;
    let command: {
      command_id?: unknown;
      schema_version?: unknown;
      actuator?: unknown;
      value?: unknown;
      expires_at?: unknown;
    };
    try {
      command = JSON.parse(payload.toString()) as typeof command;
    } catch (error) {
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "Simulator ignored invalid JSON command",
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
      return;
    }

    if (
      typeof command.command_id !== "string" ||
      command.schema_version !== 1 ||
      typeof command.actuator !== "string" ||
      typeof command.expires_at !== "string"
    ) {
      return;
    }

    const result = room.handleCommand(
      command.command_id,
      command.actuator,
      command.value,
      command.expires_at,
      Date.now(),
    );
    if (!result) return;
    client.publish(
      stateTopic,
      JSON.stringify({
        device_credential: deviceCredential,
        command_id: command.command_id,
        schema_version: 1,
        actuator: result.actuator,
        value: result.value,
        success: result.success,
      }),
      { qos: 1 },
    );
    publishTelemetry();
  });

  let stopping = false;
  process.once("SIGINT", () => {
    if (stopping) return;
    stopping = true;
    clearInterval(telemetryTimer);
    publishAvailability("offline", () =>
      client.end(false, {}, () => process.exit(0)),
    );
  });

  return client;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    startSmartRoomSimulator();
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        message:
          error instanceof Error ? error.message : "Simulator could not start",
      }),
    );
    process.exit(1);
  }
}
