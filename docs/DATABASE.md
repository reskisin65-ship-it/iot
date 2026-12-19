# Database

PostgreSQL stores users, devices, datastreams, telemetry, actuators, commands,
dashboards, widgets, automation rules, and execution history. Main keys are
UUIDs except telemetry, whose primary key is a `BIGSERIAL`.

Initialize the database:

```powershell
npm run migrate --workspace backend
```

Create a regular account through the registration page. No demo user, device, or
telemetry is inserted automatically.
