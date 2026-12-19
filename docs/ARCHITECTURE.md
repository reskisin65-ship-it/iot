# Architecture

```text
React/Vite -> REST and Socket.IO -> Express
                                      |
                                      +-> PostgreSQL
                                      +-> Mosquitto MQTT
                                             ^
                                             |
                                           ESP32
                                             |
                                       sensors/actuators
```

The browser never receives MQTT credentials. The Express backend authenticates
users, authorizes device ownership, publishes commands, processes telemetry,
acknowledgments and availability, and emits owner-scoped Socket.IO events.
