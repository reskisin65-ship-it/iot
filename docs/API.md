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

Socket.IO uses the same session cookie and emits user-scoped
`telemetry:update`, `device:status`, `command:update`, `actuator:state`, and
`automation:execution` events.
