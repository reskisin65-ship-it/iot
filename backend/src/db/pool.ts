import pg from "pg";

import { config } from "../config/env.js";

const { Pool } = pg;

export const databasePool = new Pool({
  connectionString: config.DATABASE_URL,
  connectionTimeoutMillis: 3000,
});
