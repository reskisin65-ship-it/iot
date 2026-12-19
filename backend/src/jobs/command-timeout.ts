import { databasePool } from "../db/pool.js";
import { emitToUser } from "../sockets/socket-server.js";

export function startCommandTimeoutJob(): NodeJS.Timeout {
  return setInterval(() => {
    void timeoutExpiredCommands().catch((error) => {
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "Command timeout job could not access database",
          error:
            error instanceof Error ? error.message : "Unknown database error",
        }),
      );
    });
  }, 10_000);
}

async function timeoutExpiredCommands(): Promise<void> {
  const result = await databasePool.query(
    `UPDATE commands c SET status='timed_out',
      error_message='Command acknowledgment timeout'
     WHERE c.status IN ('queued','published')
       AND (c.payload->>'expires_at')::timestamptz < NOW()
     RETURNING c.*, (SELECT d.user_id FROM devices d WHERE d.id=c.device_id) AS user_id`,
  );
  for (const command of result.rows) {
    if (command.user_id) {
      emitToUser(command.user_id, "command:update", command);
    }
  }
}
