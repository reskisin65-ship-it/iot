# Smart Room Web Testing Record

## Stage 5 — Integration and automated testing

Date: 2026-12-21

Environment:

- Windows PowerShell
- Node.js 20 LTS
- PostgreSQL local
- Native Mosquitto 2.1.4
- React/Vite frontend
- Express/TypeScript backend

### Automated checks

| Scenario                        | Expected                                     | Actual                | Status |
| ------------------------------- | -------------------------------------------- | --------------------- | ------ |
| Protected API routes            | Unauthorized response                        | 401                   | Pass   |
| Smart Room preset contract      | Exactly 9 streams and 2 actuators            | Contract test passed  | Pass   |
| Preset idempotency              | Reapply reports existing resources           | Test passed           | Pass   |
| Smart Room automation guard     | Blocks `led` and `auto_mode`                 | Test passed           | Pass   |
| Optional timestamps             | Missing/invalid values use server time       | Test passed           | Pass   |
| Offline status job              | Only stale online devices become offline     | Test passed           | Pass   |
| Simulator state transitions     | AUTO lighting, hold, hysteresis, DHT failure | Test passed           | Pass   |
| Command behavior                | Valid ACK, invalid/duplicate rejected        | Test passed           | Pass   |
| Normal dashboard request volume | 300 requests allowed, 301st rejected         | Automated test passed | Pass   |

### Browser/UI integration

The browser UI was used with a temporary account and temporary Smart Room
device. A native Mosquitto broker and the opt-in simulator supplied telemetry.

| Scenario                   | Expected                                           | Actual                                                                  | Status |
| -------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- | ------ |
| Smart Room device creation | Preset resources available                         | 9 streams and 2 actuators                                               | Pass   |
| Realtime panel             | Nine values update without refresh                 | Browser displayed fresh values                                          | Pass   |
| Bright/dark/motion         | LED follows AUTO conditions                        | Browser showed ON/OFF transitions                                       | Pass   |
| DHT failure                | Warning shown and temperature/humidity unavailable | Browser warning shown                                                   | Pass   |
| `led` command              | Browser sends boolean and receives ACK             | Command acknowledged                                                    | Pass   |
| `auto_mode` command        | Browser sends boolean and receives ACK             | Command acknowledged                                                    | Pass   |
| Sequential command clicks  | No HTTP 429 for normal UI usage                    | Browser clicked `led=false`, then `auto_mode=true`; both ACK and no 429 | Pass   |
| Stop simulator             | Device offline after 15 seconds                    | Database status became offline                                          | Pass   |
| Restart simulator          | New boot/message IDs                               | New boot ID observed                                                    | Pass   |

### Known verification limits

- Stage 3 phone/HP and second-device Wi-Fi proof remains outstanding and is
  not marked passed.
- Docker Compose was not verified because Docker is unavailable.
- No physical ESP32, sensor, relay, buzzer, or board test was performed.
- The Windows native setup is documented and was exercised for backend,
  frontend, PostgreSQL, and native Mosquitto. The Docker Compose path is not
  verified.

### Rate-limit diagnosis and fix

The original 120 requests/minute limit was exceeded by the detail page's
realtime reload behavior. A single telemetry publish emits nine Socket.IO
events, and every event invoked a six-request API reload. The frontend now
debounces telemetry reloads to one API load after 300 ms. The backend retains
security protection with a configurable 300 requests/minute limit, JSON 429
response, and health/readiness bypass. The browser proof used sequential
`led=false` and `auto_mode=true` clicks; both received ACK and no 429 occurred.

### Restart and failure checks

- Native Mosquitto was stopped and restarted on alternate port 1884.
- The backend reconnected and resubscribed to all three device topics.
- Backend was restarted with `MQTT_URL=mqtt://127.0.0.1:1884`.
- Persisted telemetry remained available after restart.
- A second account received 404 for the first user's device.
- Wrong device credential and unknown telemetry key created no telemetry.
- Command to an offline device returned 409 `DEVICE_OFFLINE`.
