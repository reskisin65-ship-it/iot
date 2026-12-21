# IoT Control Center

Self-hosted IoT platform for ESP32 devices: account registration, device
provisioning, datastreams and actuators, MQTT telemetry and commands, live
Socket.IO updates, dashboards, telemetry history, CSV export, and automation.
Product pages use the authenticated API and persisted telemetry; there is no
demo-data fallback. A device simulator is included only for explicit local
integration testing.

## Requirements

- Node.js 20 LTS and npm 10+.
- PostgreSQL 17+.
- Mosquitto 2.x (or use Docker Compose for both services).

## Start local services

Copy `.env.example` to `.env`. For the Compose setup, start PostgreSQL and
Mosquitto:

```powershell
docker compose -f infrastructure/docker-compose.yml up -d
```

The Compose PostgreSQL credentials match the example `.env`. PostgreSQL stays
bound to localhost. The Mosquitto broker is anonymous and listens on
`0.0.0.0:1883` for a trusted private lab network only; never expose it to the
internet.

If using native Windows services instead, start PostgreSQL and Mosquitto
yourself and set `DATABASE_URL` and `MQTT_URL` in `.env`.

## Install and run

```powershell
npm install
npm run migrate --workspace backend
npm run dev
```

Open <http://localhost:5173>, register a real account, sign in, and use **My
Devices** to provision a device. The frontend uses same-origin `/api/v1`,
`/ready`, and `/socket.io` paths, so a phone can open
`http://<laptop-ip>:5173` without using `localhost` on the phone. Copy and save
the generated device credential
when shown; it is displayed only once. Open the device to add datastream keys
and actuator keys that match your firmware. The API is at
<http://localhost:4000>; `/health` reports liveness and `/ready` checks
PostgreSQL and MQTT connectivity.

## Local network runbook

See [`docs/WEB_RUNBOOK.md`](./docs/WEB_RUNBOOK.md) for native Windows or
Docker broker startup, laptop IP discovery, Windows firewall rules, phone
access, broker checks, and recovery steps. Docker is optional; native
Mosquitto can be used when available.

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
device-originated MQTT payloads. Local Compose Mosquitto is intentionally
anonymous and unencrypted; use a TLS-enabled broker with per-device
authentication and topic ACLs before any real network deployment. Never commit
`.env`, Wi-Fi credentials, or device credentials. ESP32 hardware, electrical
loads, production TLS/ACL configuration, and external deployment have not been
verified here.

See [`docs/`](./docs/) for API, data model, MQTT, firmware, security, and
deployment details, and [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md)
for phases and validation status.
