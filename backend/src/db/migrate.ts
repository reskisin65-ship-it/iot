import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { databasePool } from "./pool.js";

const migrationsDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "migrations",
);

async function migrate(): Promise<void> {
  await databasePool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const names = (await readdir(migrationsDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const name of names) {
    const applied = await databasePool.query(
      "SELECT 1 FROM schema_migrations WHERE name = $1",
      [name],
    );
    if (applied.rowCount) continue;

    const sql = await readFile(path.join(migrationsDirectory, name), "utf8");
    const client = await databasePool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations(name) VALUES ($1) ON CONFLICT (name) DO NOTHING",
        [name],
      );
      await client.query("COMMIT");
      console.log(
        JSON.stringify({ level: "info", message: "Migration applied", name }),
      );
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

migrate()
  .then(() => databasePool.end())
  .catch((error) => {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Migration failed",
        error:
          error instanceof Error ? error.message : "Unknown migration error",
      }),
    );
    void databasePool.end();
    process.exitCode = 1;
  });
