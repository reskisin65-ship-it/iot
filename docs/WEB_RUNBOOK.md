# Smart Room Web Runbook

This runbook is for the local lab network. The primary documented path uses
native Windows PostgreSQL and Mosquitto without Docker. The anonymous broker
is only for a trusted private Wi-Fi/LAN. Do not expose port 1883 to the
internet.

## 1. Prepare environment

Copy `.env.example` to `.env` and set:

- `DATABASE_URL` for local PostgreSQL.
- `MQTT_URL=mqtt://localhost:1883`.
- `FRONTEND_ORIGIN=http://localhost:5173` for direct local browser access.
- `SESSION_SECRET` to a long random value outside source control.

The frontend uses same-origin `/api/v1`, `/ready`, and `/socket.io` paths.
Vite proxies them to the backend on `localhost:4000`. This avoids a phone
using `localhost` to mean the phone itself.

## 2. Start PostgreSQL

The primary Windows path uses the native PostgreSQL service. Docker Compose
is optional reference only and is not verified in this environment:

```powershell
docker compose -f infrastructure/docker-compose.yml up -d postgres
```

PostgreSQL remains bound to `127.0.0.1:5432`.

If Docker is unavailable, start the native PostgreSQL service and use the
configured `DATABASE_URL`.

## 3. Start Mosquitto

Docker reference only:

```powershell
docker compose -f infrastructure/docker-compose.yml up -d mosquitto
```

The Compose file publishes `1883:1883`, and the config listens on
`0.0.0.0:1883`. This is a trusted-lab anonymous broker only.

Native Windows primary path:

```powershell
mosquitto.exe -c C:\path\to\mosquitto.conf -v
```

Use the repository listener settings or equivalent native config:

```text
listener 1883 0.0.0.0
allow_anonymous true
persistence false
```

Do not start Mosquitto with a config that binds only to localhost if another
device on the Wi-Fi must connect.

## 4. Install, migrate, and start the web

```powershell
npm install
npm run migrate --workspace backend
npm run dev
```

The backend listens on `0.0.0.0:4000`. The frontend listens on
`0.0.0.0:5173`.

Check:

```powershell
curl.exe http://localhost:4000/health
curl.exe http://localhost:4000/ready
curl.exe http://localhost:5173
```

## 5. Find the laptop IP and open from a phone

```powershell
Get-NetIPAddress -AddressFamily IPv4
```

Use an address from the active Wi-Fi adapter, for example
`192.168.1.20`. On the phone browser open:

```text
http://192.168.1.20:5173
```

The browser then sends API and Socket.IO requests to the phone's current
origin, and Vite proxies those requests to the laptop backend. Do not enter
`localhost:4000` on the phone.

If the laptop IP changes, update the URL used on the phone. No frontend
environment change is required because the frontend uses same-origin paths.
If an existing local `frontend/.env.local` explicitly sets
`VITE_API_BASE_URL=http://localhost:4000/api/v1`, remove that override or
change it to `/api/v1`.

## 6. Windows firewall

For a Private network profile, allow inbound TCP:

- `1883` for Mosquitto.
- `4000` for the backend.
- `5173` for the Vite frontend.

Use Windows Defender Firewall with Advanced Security and restrict rules to the
trusted private network profile. Client isolation on campus or guest Wi-Fi
can prevent phone/device communication even when firewall rules are correct.

## 7. Verify broker and backend

Use Mosquitto CLI tools when installed:

```powershell
mosquitto_sub.exe -h 127.0.0.1 -p 1883 -t "iot/v1/devices/#" -v
mosquitto_pub.exe -h 127.0.0.1 -p 1883 -t "iot/v1/devices/test" -m "{}"
```

For a second device on the same Wi-Fi, replace `127.0.0.1` with the laptop IP
and confirm the broker accepts the connection. MQTTX can be used with the same
host and port. Check Mosquitto `-v` logs and backend logs for connection and
payload errors.

## 8. Recovery

- IP changed: find the new IPv4 address and open the new
  `http://<laptop-ip>:5173` URL on the phone.
- Port in use: stop the conflicting process or change the corresponding port
  consistently in Vite/backend configuration.
- Backend unavailable: check `npm run dev`, `/health`, and port 4000.
- Broker unavailable: check Mosquitto logs, port 1883, and the listener binding.
- Phone cannot reach laptop: confirm both devices are on the same Wi-Fi,
  client isolation is disabled, and firewall rules allow the three ports.
- `ready` fails: verify PostgreSQL and MQTT URLs in `.env`.
- Device appears stale: stop publishing for more than 15 seconds; the backend
  marks it offline. Publish again or send availability online to restore it.

## 9. Simulator

The opt-in Smart Room simulator is configured with a provisioned device code
and credential. It sends all nine contract keys every 3 seconds. Use
`SIMULATOR_SCENARIO=cycle` for a repeated demo or `manual_auto` for command
proof. Do not use simulator data for a physical hardware claim.
