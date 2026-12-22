import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";

import { app } from "../src/app.js";

test("protected routes reject missing authentication", async () => {
  const response = await request(app).get("/api/v1/auth/me");
  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, "UNAUTHORIZED");
});

test("device routes reject missing authentication", async () => {
  const response = await request(app).get("/api/v1/devices");
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, "UNAUTHORIZED");
});

test("dashboard API rate limit allows normal authenticated-page request volume", async () => {
  for (let requestNumber = 0; requestNumber < 298; requestNumber += 1) {
    const response = await request(app).get("/api/v1/auth/me");
    assert.equal(response.status, 401);
  }

  const limited = await request(app).get("/api/v1/auth/me");
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, "TOO_MANY_REQUESTS");
});
