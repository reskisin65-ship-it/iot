import mqtt, { type MqttClient } from "mqtt";

import { config } from "../config/env.js";

let client: MqttClient | undefined;

export function connectMqtt(): MqttClient {
  if (client) {
    return client;
  }

  client = mqtt.connect(config.MQTT_URL, {
    username: config.MQTT_USERNAME,
    password: config.MQTT_PASSWORD,
    reconnectPeriod: 3000,
    connectTimeout: 5000,
    clean: true,
  });

  client.on("error", (error) => {
    console.error(
      JSON.stringify({
        level: "error",
        message: "MQTT connection error",
        error: error.message,
      }),
    );
  });

  return client;
}

export function isMqttConnected(): boolean {
  return client?.connected ?? false;
}

export async function closeMqtt(): Promise<void> {
  if (!client) {
    return;
  }

  const activeClient = client;
  client = undefined;

  await new Promise<void>((resolve, reject) => {
    activeClient.end(false, {}, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}
