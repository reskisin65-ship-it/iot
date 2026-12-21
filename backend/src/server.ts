import { createServer } from "node:http";

import { app } from "./app.js";
import { config } from "./config/env.js";
import { databasePool } from "./db/pool.js";
import { closeMqtt, connectMqtt } from "./mqtt/client.js";
import { subscribeDeviceTopics } from "./mqtt/handlers.js";
import { startCommandTimeoutJob } from "./jobs/command-timeout.js";
import { startOfflineStatusJob } from "./jobs/offline-status.js";
import { createSocketServer } from "./sockets/socket-server.js";

const mqttClient = connectMqtt();
const httpServer = createServer(app);
createSocketServer(httpServer);
const commandTimeoutJob = startCommandTimeoutJob();
commandTimeoutJob.unref();
const offlineStatusJob = startOfflineStatusJob();
offlineStatusJob.unref();
const server = httpServer.listen(config.PORT, "0.0.0.0", () => {
  console.log(
    JSON.stringify({
      level: "info",
      message: "IoT Control Center API listening",
      port: config.PORT,
      environment: config.NODE_ENV,
    }),
  );
});

async function shutdown(signal: string): Promise<void> {
  clearInterval(commandTimeoutJob);
  clearInterval(offlineStatusJob);
  console.log(
    JSON.stringify({ level: "info", message: "Shutting down", signal }),
  );

  server.close(async (error) => {
    if (error) {
      console.error(JSON.stringify({ level: "error", message: error.message }));
      process.exitCode = 1;
    }

    try {
      await Promise.all([databasePool.end(), closeMqtt()]);
    } catch (shutdownError) {
      console.error(
        JSON.stringify({
          level: "error",
          message: "Error while closing services",
          error:
            shutdownError instanceof Error
              ? shutdownError.message
              : "Unknown shutdown error",
        }),
      );
      process.exitCode = 1;
    }

    if (error) {
      process.exit(1);
    }
  });

  setTimeout(() => {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Graceful shutdown timed out",
      }),
    );
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

mqttClient.on("connect", () => {
  console.log(
    JSON.stringify({ level: "info", message: "MQTT broker connected" }),
  );
  subscribeDeviceTopics(mqttClient);
});
