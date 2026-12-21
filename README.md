# IoT Control Center

Self-hosted IoT platform for ESP32 devices: account registration, device
provisioning, datastreams and actuators, MQTT telemetry and commands, live
Socket.IO updates, dashboards, telemetry history, CSV export, and automation.
Product pages use the authenticated API and persisted telemetry; there is no
demo-data fallback. A device simulator is included only for explicit local
integration testing.

## Requirements

- Windows 10/11 with PowerShell.
- Node.js 20 LTS and npm 10+.
- PostgreSQL 17+ native service.
- Mosquitto 2.x native installation.
- No Docker is required for the documented Windows setup.

## Run from zero on Windows without Docker

The following sequence starts PostgreSQL, Mosquitto, backend, frontend, and
the opt-in simulator. Run each command one at a time.

1. Copy `.env.example` to `.env`.
2. Start PostgreSQL through Windows Services or the PostgreSQL service
   manager. Confirm the database and user from `.env` are available.
3. Start native Mosquitto with the repository lab configuration:

```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c "D:\iot\infrastructure\mosquitto\config\mosquitto.conf" -v
```

4. Install dependencies and migrate:

```powershell
npm install
npm run migrate --workspace backend
```

5. Start backend and frontend:

```powershell
npm run dev
```

6. Check the services:

```powershell
curl.exe http://localhost:4000/health
curl.exe http://localhost:4000/ready
curl.exe http://localhost:5173
```

7. Open <http://localhost:5173>, create an account, and provision a
   **Smart Room** device. Save the one-time credential.
8. Add the device code and credential to `.env`:

```dotenv
SIMULATOR_DEVICE_CODE=ESP32-XXXXXXXX
SIMULATOR_DEVICE_CREDENTIAL=the-one-time-credential
SIMULATOR_SCENARIO=cycle
```

9. In a second PowerShell terminal, start the simulator:

```powershell
npm run simulate:device --workspace backend
```

The simulator is opt-in and synthetic. It must not be used as a source of
production data.

For the complete native Windows procedure, see
[`docs/WEB_RUNBOOK.md`](./docs/WEB_RUNBOOK.md). For the ordered UAS demo, see
[`docs/UAS_DEMO_SCRIPT.md`](./docs/UAS_DEMO_SCRIPT.md).

## Local network runbook

See [`docs/WEB_RUNBOOK.md`](./docs/WEB_RUNBOOK.md) for native Windows broker
startup, laptop IP discovery, Windows firewall rules, phone-access attempts,
broker checks, and recovery steps. Docker Compose is documented for reference
only and is not verified in this environment.

## Optional Smart Room simulator for integration testing

The simulator publishes synthetic values only for a specifically provisioned
device. It is not enabled by the app and does not provide production data.
Create a Smart Room template device in the web UI, then set the device code,
one-time credential, and scenario in the local root `.env`:

```dotenv
SIMULATOR_DEVICE_CODE=ESP32-XXXXXXXX
SIMULATOR_DEVICE_CREDENTIAL=the-one-time-credential
SIMULATOR_SCENARIO=cycle
```

Run in another terminal:

```powershell
npm run simulate:device --workspace backend
```

Stop it with Ctrl+C. To use physical hardware instead, configure the firmware
in `firmware/esp32-smart-room`; do not run the simulator for that device.

The simulator publishes all nine Smart Room telemetry keys every 3 seconds,
uses a boot ID plus monotonic sequence in `message_id`, and handles `led` and
`auto_mode` commands with ACK. It starts in AUTO and reproduces:

- dark + motion: LED ON;
- bright + motion: LED OFF;
- motion hold: LED remains ON for 30 seconds after the last motion;
- temperature above 30°C: buzzer ON;
- temperature at or below 29°C: buzzer OFF;
- temperatures between 29°C and 30°C: retain the previous buzzer state;
- DHT failure: omit temperature/humidity and force buzzer OFF.

`SIMULATOR_SCENARIO` supports `cycle`, `bright_motion`, `dark_motion`,
`motion_stop`, `temp_high`, `temp_low`, `dht_fail`, and `manual_auto`.
The `cycle` scenario repeats the documented transitions. Use `manual_auto`
to hold dark + motion, then send `led=false` from the web UI, followed by
`auto_mode=true` to verify MANUAL and return to AUTO.

## Quality checks

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

## Security and verification limits

Device credentials are stored as bcrypt hashes and checked by the backend on
device-originated MQTT payloads. Native lab Mosquitto is intentionally
anonymous and unencrypted; use a TLS-enabled broker with per-device
authentication and topic ACLs before any real network deployment. Never
commit `.env`, Wi-Fi credentials, or device credentials.

Verification limits:

- Docker Compose is not verified because Docker is unavailable.
- Phone/HP access from a second device on the same Wi-Fi remains pending
  human verification.
- ESP32 hardware, sensors, electrical loads, physical LED/buzzer, and
  calibration have not been verified.
- Production TLS/ACL configuration and external deployment are not complete.

See [`docs/`](./docs/) for API, data model, MQTT, firmware, security, and
deployment details, and [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md)
for phases and validation status.
