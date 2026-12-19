# ESP32 Smart Room firmware

Default assumptions:

- Board: ESP32 DevKit
- Sensor: DHT22 on GPIO 4
- LED: GPIO 2
- Relay control: GPIO 5, low-voltage isolated relay module only
- MQTT broker: local Mosquitto on port 1883

Never connect AC mains or an unsafe load directly to the ESP32. Relay switching
of mains equipment requires qualified electrical work and an isolated relay
board.

## PlatformIO

1. Open this folder in VS Code with PlatformIO.
2. Replace the placeholder Wi-Fi, broker, and provisioned credential values at
   the top of `src/main.cpp`.
3. Add the values through local build configuration for real deployments.
4. Build and upload.
5. Open Serial Monitor at 115200 baud.

The firmware obtains UTC time through NTP, includes the provisioned device
credential in telemetry, state, and availability messages, and rejects commands
that are expired. Reliable command expiry requires working network time. Test
the firmware build and behavior against the actual board, sensor, broker TLS,
and per-device broker ACL before deployment.
