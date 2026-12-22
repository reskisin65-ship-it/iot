# Database

PostgreSQL stores users, devices, datastreams, telemetry, actuators, commands,
dashboards, widgets, automation rules, and execution history. Main keys are
UUIDs except telemetry, whose primary key is a `BIGSERIAL`.

The `devices.template` column is added by migration `003_smart_room_template`.
It accepts `generic` or `smart_room` and defaults to `generic`.

Initialize the database:

```powershell
npm run migrate --workspace backend
```

Create a regular account through the registration page. No demo user, device, or
telemetry is inserted automatically.

The Smart Room preset is applied by backend code, not by a SQL seed. It inserts
the nine contract datastreams and two switch actuators with
`ON CONFLICT (device_id, stream_key)` or
`ON CONFLICT (device_id, actuator_key)` behavior. Re-running the preset therefore
does not duplicate or overwrite existing resources. Device creation and
apply-preset resource creation run in a transaction.
