import assert from "node:assert/strict";
import { after, test } from "node:test";
import request from "supertest";

import { app } from "../src/app.js";
import { databasePool } from "../src/db/pool.js";

test("GET /health responds with liveness status", async () => {
  const response = await request(app).get("/health");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    data: { status: "ok" },
  });
});

after(async () => {
  await databasePool.end();
});
