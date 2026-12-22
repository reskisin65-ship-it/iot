# REST API

All API routes use `/api/v1`. Responses use:

```json
{ "success": true, "data": {}, "meta": {} }
```

## Authentication

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`
- `PATCH /auth/me`
- `POST /auth/change-password`

Sessions use an HttpOnly cookie containing a signed, expiring JWT.

## Resources

- `GET/POST /devices`, `GET/PATCH/DELETE /devices/:deviceId`
- `POST /devices/:deviceId/rotate-credential`
- `POST /devices/:deviceId/apply-smart-room-preset`
- `GET/POST /devices/:deviceId/datastreams`
- `GET/PATCH/DELETE /datastreams/:id`
- `GET/POST /devices/:deviceId/actuators`
- `PATCH/DELETE /actuators/:id`
- `/devices/:deviceId/telemetry/latest`
- `/devices/:deviceId/telemetry`
- `/datastreams/:id/telemetry`
- `/devices/:deviceId/commands`
- `/commands/:commandId`
- `/dashboards`
- `/dashboards/:id/widgets`
- `/dashboards/widgets/:id`
- `/automations`
- `/automations/:id/executions`

Every resource route is authenticated and device ownership is checked on the
server. Health is available at `GET /health`; dependency readiness is at
`GET /ready`.

## Smart Room device template

`POST /devices` accepts optional `template: "smart_room"`. The default remains
`"generic"`. A Smart Room device is created with exactly nine datastreams and
two switch actuators in the same database transaction:

- Datastreams: `temperature`, `humidity`, `light`, `dark`, `motion`, `led`,
  `buzzer`, `auto_mode`, `dht_valid`.
- Actuators: `led` with initial state `false`, and `auto_mode` with initial
  state `true`.

The credential remains a one-time response field and is stored only as a
bcrypt hash.

`POST /devices/:deviceId/apply-smart-room-preset` applies the same preset to an
existing owned device. It is idempotent: existing datastreams and actuators are
reported in `preset.*.existing` and are not overwritten. The response reports
new resources in `preset.*.created`. The endpoint sets the device template to
`smart_room`.

Server automation cannot target `led` or `auto_mode` on a Smart Room device.
The API returns `SMART_ROOM_AUTOMATION_FORBIDDEN` for that request. Generic
devices retain their existing automation behavior.

Socket.IO uses the same session cookie and emits user-scoped
`telemetry:update`, `device:status`, `command:update`, `actuator:state`, and
`automation:execution` events.
