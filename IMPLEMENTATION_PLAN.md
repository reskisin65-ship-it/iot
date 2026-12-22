# IoT Control Center — Implementation Plan

## Phase 0 — Repository audit

- [x] Read `INSTRUKSI_COPILOT_IOT_CONTROL_CENTER.md` and audit the repository.
- [x] Record existing code, required stack, assumptions, and external blockers.
- [x] Preserve the existing React, Express, PostgreSQL, MQTT, and firmware work.

## Phases and status

| Phase                            | Scope                                                                                                                                       | Status                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1 — Project foundation           | npm workspaces, React/Vite, Express/TypeScript, configuration, health/readiness endpoints, PostgreSQL and Mosquitto development setup, docs | Complete for local development; Compose startup is not currently verified       |
| 2 — UI shell and account access  | Responsive application shell, real registration/login/logout, protected routes, loading/error/empty states                                  | Complete; UI no longer falls back to demo data                                  |
| 3 — Database and authentication  | PostgreSQL schema/migrations, password hashing, HttpOnly session cookie, user ownership                                                     | Complete for local MVP                                                          |
| 4 — Device and resource API      | Provisioning, credential rotation, device/datastream/actuator operations, ownership checks                                                  | Complete for local MVP                                                          |
| 5 — MQTT communication           | Telemetry persistence, payload validation, device credential checks, command publish/ack/timeout, simulator                                 | Complete for local integration testing; development broker is anonymous         |
| 6 — ESP32 firmware               | Wi-Fi/MQTT reconnect, telemetry, device credentials, timestamp generation, command expiry, acknowledgments, availability                    | Implemented; PlatformIO build and physical device validation remain outstanding |
| 7 — Realtime frontend            | Authenticated Socket.IO sessions and user-scoped updates                                                                                    | Complete; local session and telemetry flow verified                             |
| 8 — History and dashboards       | Telemetry history and CSV, persisted dashboards/widgets, charts and ownership checks                                                        | Complete for local MVP                                                          |
| 9 — Automation                   | Server-evaluated rules, cooldown, actuator command and execution history                                                                    | Implemented; simulator can be used for local end-to-end verification            |
| 10 — Hardening and documentation | Validation, error handling, security notes, developer setup and quality checks                                                              | Complete for local MVP; production controls remain external                     |
| 11 — Production deployment       | TLS, broker authentication/ACL, deployment, backup/restore, external device verification                                                    | Not complete; requires production infrastructure and hardware                   |

## Current product-data policy

- Product pages read user-owned resources from the API and PostgreSQL.
- Telemetry is displayed only after being received and persisted by the backend.
- No development seed account/device or frontend demo-data fallback is used by
  the product.
- The simulator is opt-in and must be configured with a provisioned device
  code and one-time credential. Its synthetic readings are only for integration
  testing.
- Physical ESP32 readings are not available in this environment.

## Smart Room web phase

- Current focus: complete the web application first. Physical assembly,
  calibration, board upload, and hardware testing begin only after the web
  gates are complete and a human approves them.
- Stage 0 baseline is complete. The web contract is locked in
  `docs/SMART_ROOM_WEB_CONTRACT.md` and follows
  `docs/INSTRUKSI_COPILOT_SMART_ROOM_WEB.md` section 2.
- Existing active firmware, MQTT, and architecture documentation uses the same
  Smart Room key set; no conflicting web contract was found.
- Stage 1 backend preset completed on 2026-12-20:
  - Migration `003_smart_room_template.sql` applied locally.
  - Smart Room creation provisioned 9 datastreams and 2 actuators.
  - Re-running apply-preset reported all 9 datastreams and 2 actuators as
    existing without duplicating them.
  - Generic device creation remained unchanged with zero preset resources.
  - Apply-preset rejected a non-owner with 404.
  - Automation targeting `led` on Smart Room returned
    `SMART_ROOM_AUTOMATION_FORBIDDEN`; the same automation remained valid on a
    generic device.
  - `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`
    passed. Repository format check still fails only because the untracked
    `docs/INSTRUKSI_COPILOT_SMART_ROOM_WEB.md` remains unformatted.
- Stage 2 frontend dashboard completed on 2026-12-21:
  - Device creation exposes Generic/Smart Room templates, and existing generic
    devices can apply the Smart Room preset with confirmation.
  - Smart Room detail uses a dedicated panel for all nine contract values,
    online/offline and stale-data status, DHT failure warnings, LED/buzzer
    state, AUTO/MANUAL mode, command feedback, and separate numeric history
    charts.
  - Browser smoke used a temporary account and device on local
    frontend/backend/PostgreSQL. It verified fresh telemetry, stale telemetry,
    `dht_valid=false`, and command history payloads `led=false` and
    `auto_mode=false`.
  - `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`
    passed. Targeted Prettier checks for the three changed frontend files
    pass; repository format check remains blocked only by the untracked,
    unformatted instruction document.
- Stage 3 lab-network work completed on 2026-12-21 with network proof
  outstanding:
  - Docker Compose publishing changed from localhost-only to `1883:1883`;
    Mosquitto config listens on `0.0.0.0:1883`. PostgreSQL remains
    `127.0.0.1:5432`.
  - Frontend now defaults to same-origin `/api/v1`, `/ready`, and
    `/socket.io`; Vite proxies those paths to backend port 4000. Backend
    listens explicitly on `0.0.0.0`.
  - MQTT telemetry, state, and availability timestamps are optional. Missing
    or invalid values use backend reception time; valid device timestamps remain
    accepted.
  - A five-second offline-status job marks online devices offline after
    `last_seen` exceeds 15 seconds and emits `device:status`.
  - `docs/WEB_RUNBOOK.md` documents native/Docker broker startup, firewall,
    phone access, checks, and recovery.
  - Native Mosquitto 2.1.4 is available. A repository-config broker
    successfully accepted an MQTT publish to the laptop Wi-Fi IPv4 address,
    but that was a same-machine IPv4 probe, not proof from a phone or second
    device on the Wi-Fi.
  - Browser access through the laptop Wi-Fi IPv4 address returned the frontend,
    `/api/v1/auth/me` returned 401 through the Vite proxy, and Socket.IO
    polling returned 200. This proves same-origin routing from the laptop
    browser but not from an actual phone.
  - Docker is unavailable, so Docker Compose broker verification remains
    untested. Physical phone/Wi-Fi proof remains outstanding.
- Stage 4 Smart Room simulator completed on 2026-12-21:
  - The simulator now publishes all nine contract keys every 3 seconds.
  - It uses a random boot ID plus monotonic sequence for unique `message_id`
    values and sends online/offline availability with a non-retained last will.
  - Smart Room AUTO lighting, 30-second motion hold, temperature hysteresis,
    DHT failure, manual LED, and return-to-AUTO transitions are implemented
    as testable state logic.
  - `led` and `auto_mode` commands produce ACK state; invalid/duplicate
    commands are rejected safely and valid commands trigger immediate telemetry.
  - `SIMULATOR_SCENARIO` supports cycle and the documented named scenarios.
  - Automated tests cover state transitions, command behavior, unique message
    IDs, scenario inputs, and missing credential rejection.
  - Local integration used native Mosquitto, PostgreSQL, backend, frontend,
    temporary account/device, and the opt-in simulator. The browser panel
    displayed fresh nine-key telemetry, realtime charts, and DHT failure
    warnings.
  - The `cycle` scenario produced bright/dark, motion, temperature high/low,
    and DHT-failure transitions. `led=false` and `auto_mode=true` commands
    were acknowledged by the simulator and recorded as `acknowledged`.
  - Stopping the simulator produced `status='offline'` after roughly 15
    seconds. Restarting it produced a new boot ID and new message IDs.
  - No HP/Wi-Fi proof is claimed; Stage 3's phone verification remains
    outstanding. No physical ESP32, sensor, or board test was performed.
- Stage 5 end-to-end integration completed on 2026-12-21:
  - The backend rate limiter was configurable with a default of 300
    requests/minute and retained JSON 429 protection. Health/readiness remain
    excluded from the rate limiter.
  - The frontend debounces telemetry Socket.IO reloads to one API load after
    300 ms, preventing a nine-event telemetry publish from causing a request
    storm.
  - Browser UI proof used sequential `led=false` and `auto_mode=true` clicks;
    both received ACK and no HTTP 429 occurred.
  - Browser history loaded persisted telemetry after the local datetime-range
    initialization was corrected; CSV export button was exercised.
  - Cross-user device isolation, wrong credential/key rejection, and offline
    command rejection were verified.
  - Native Mosquitto was stopped/restarted on alternate port 1884 and the
    backend reconnected/subscribed. Backend restart preserved persisted data.
  - Docker Compose remains unverified because Docker is unavailable.
  - Stage 3 phone/HP verification remains outstanding and is not claimed.
- Stage 6 web finalization completed on 2026-12-21:
  - README now documents a zero-to-running Windows native setup without
    Docker, covering PostgreSQL, Mosquitto, backend, frontend, and simulator.
  - `docs/UAS_DEMO_SCRIPT.md` provides an ordered UAS demo from a stopped
    state through account/device creation, simulator, panel, commands,
    history, CSV, stop/restart, and recovery.
  - `docs/WEB_RUNBOOK.md` identifies native Windows as the primary path and
    marks Docker Compose as reference-only/unverified.
  - `docs/TESTING.md` lists verified automated/browser evidence and explicit
    unresolved limits.
  - The web implementation is complete for the documented local/lab scope.
    Phone/HP proof remains pending human verification. Docker Compose and
    physical hardware remain unverified.
- Final web status:
  - Local/lab web scope is complete: preset, dedicated panel, simulator,
    realtime, commands, history, CSV, timestamp fallback, stale status,
    native Windows runbook, UAS demo script, and testing record.
  - The web is not declared complete for phone/HP access because that proof
    is pending a human test from a second device.
  - The web is not declared complete for Docker Compose or physical hardware
    because those environments remain unavailable/unverified.
- Stage 0 baseline recorded on 2026-12-20:
  - Repository: `reskisin65-ship-it/iot`; branch `main`; HEAD
    `7670b51cf9e2dd23179c571a65275d675351de13`.
  - Node `v20.19.6`; npm `10.8.2`.
  - Initial worktree was not clean: the old
    `docs/INSTRUKSI_COPILOT_SMART_ROOM_UAS_IOT.md` was deleted and
    `docs/INSTRUKSI_COPILOT_SMART_ROOM_WEB.md` was untracked. Those human
    changes are preserved.
  - `npm run format:check` failed because the untracked instruction document
    was not formatted by Prettier.
  - `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`
    passed. `npm test` ran 3 backend tests. The build emitted the existing
    945 KB Vite chunk-size warning.

## Local verification history

Previously verified against local PostgreSQL 18 and Mosquitto:

- Migrations and readiness check.
- Account login, session cookie, and cross-user device isolation.
- MQTT telemetry persistence and latest/history API.
- LED command acknowledged by the simulator.
- Automation rule evaluation and execution history.
- Dashboard creation.

The earlier checks used a development seed fixture; that seed script has since
been removed to avoid creating an implicit demo account or device.

## Current validation record

- `npm run format:check`: passed.
- `npm run lint`: passed with no warnings.
- `npm run typecheck`: passed for frontend and backend.
- `npm test`: passed (3 backend tests).
- `npm run build`: passed for frontend and backend. Vite reports a 945 KB
  minified JavaScript chunk warning; build succeeds.
- Live `/ready`: passed with PostgreSQL and MQTT connected.
- Browser smoke check: account registration, authenticated navigation, device
  provisioning, datastream creation, and actuator creation passed.
- MQTT integration check: a registered account provisioned a device; the
  simulator sent two authenticated telemetry streams that persisted; a bad
  device credential was rejected; an LED command was acknowledged and its
  actuator state persisted.
- Temporary smoke-test accounts and simulator processes were removed.
- Docker Compose startup and PlatformIO firmware build were unavailable or not
  run. Physical ESP32, sensors, relay, broker TLS/ACL, and production deployment
  remain unverified.
