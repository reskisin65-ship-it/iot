import { databasePool } from "../db/pool.js";
import { emitToUser } from "../sockets/socket-server.js";

export function startOfflineStatusJob(): NodeJS.Timeout {
  return setInterval(() => {
    void markStaleDevicesOffline().catch((error) => {
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "Offline status job could not access database",
          error:
            error instanceof Error ? error.message : "Unknown database error",
        }),
      );
    });
  }, 5_000);
}

export async function markStaleDevicesOffline(): Promise<void> {
  const result = await databasePool.query(
    `UPDATE devices
     SET status='offline', updated_at=NOW()
     WHERE status='online'
       AND last_seen IS NOT NULL
       AND last_seen < NOW() - INTERVAL '15 seconds'
     RETURNING id, user_id, status`,
  );

  for (const device of result.rows) {
    emitToUser(device.user_id, "device:status", device);
  }
}
