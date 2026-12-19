import "dotenv/config";
import mqtt from "mqtt";
import { randomUUID } from "node:crypto";

const brokerUrl = process.env.MQTT_URL ?? "mqtt://localhost:1883";
const deviceCode = process.env.SIMULATOR_DEVICE_CODE;
const deviceCredential = process.env.SIMULATOR_DEVICE_CREDENTIAL;
if (!deviceCode || !deviceCredential) {
  console.error(
    "Set SIMULATOR_DEVICE_CODE and SIMULATOR_DEVICE_CREDENTIAL for a provisioned device.",
  );
  process.exit(1);
}
const client = mqtt.connect(brokerUrl, {
  clientId: `icc-simulator-${randomUUID()}`,
  reconnectPeriod: 2000,
  will: {
    topic: `iot/v1/devices/${deviceCode}/availability`,
    payload: JSON.stringify({
      device_credential: deviceCredential,
      status: "offline",
      timestamp: new Date().toISOString(),
    }),
    qos: 1,
    retain: false,
  },
});

const base = `iot/v1/devices/${deviceCode}`;
const commandTopic = `${base}/commands`;
const telemetryTopic = `${base}/telemetry`;
const stateTopic = `${base}/state`;
const availabilityTopic = `${base}/availability`;

client.on("connect", () => {
  client.subscribe(commandTopic, { qos: 1 });
  client.publish(
    availabilityTopic,
    JSON.stringify({
      device_credential: deviceCredential,
      status: "online",
      timestamp: new Date().toISOString(),
    }),
    { qos: 1, retain: false },
  );
  setInterval(() => {
    const temperature = Number((28 + Math.random() * 4).toFixed(1));
    const humidity = Number((65 + Math.random() * 12).toFixed(1));
    client.publish(
      telemetryTopic,
      JSON.stringify({
        device_credential: deviceCredential,
        message_id: randomUUID(),
        schema_version: 1,
        timestamp: new Date().toISOString(),
        values: { temperature, humidity },
      }),
      { qos: 1 },
    );
  }, 5000);
});

client.on("message", (topic, payload) => {
  if (topic !== commandTopic) return;
  try {
    const command = JSON.parse(payload.toString()) as {
      command_id: string;
      schema_version: number;
      actuator: string;
      value: boolean | number | string;
      expires_at: string;
    };
    if (
      command.schema_version !== 1 ||
      new Date(command.expires_at).getTime() <= Date.now()
    ) {
      return;
    }
    client.publish(
      stateTopic,
      JSON.stringify({
        device_credential: deviceCredential,
        command_id: command.command_id,
        schema_version: 1,
        actuator: command.actuator,
        value: command.value,
        success: true,
        timestamp: new Date().toISOString(),
      }),
      { qos: 1 },
    );
  } catch {
    // Invalid simulator commands are ignored.
  }
});

process.on("SIGINT", () => {
  client.publish(
    availabilityTopic,
    JSON.stringify({
      device_credential: deviceCredential,
      status: "offline",
      timestamp: new Date().toISOString(),
    }),
    { qos: 1, retain: true },
    () => client.end(true),
  );
});
