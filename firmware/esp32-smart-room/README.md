# ESP32 Smart Room firmware

Default assumptions:

- Board: ESP32 DevKit
- Sensor: DHT22 on GPIO 4
- LDR analog output: GPIO 34 (ADC1)
- PIR output: GPIO 27
- LED: GPIO 2, with a 220-ohm series resistor
- Active buzzer input: GPIO 25
- SSD1306 OLED I2C: SDA GPIO 21, SCL GPIO 22, address 0x3C
- MQTT broker: local Mosquitto on port 1883

The firmware turns the LED on only when the room is dark and PIR motion has
been observed within the last 30 seconds. It turns the buzzer on above 30°C and
off at or below 29°C. Both decisions run locally on the ESP32 and do not depend
on the web application. A `led` command selects manual LED control; an
`auto_mode` command with `true` resumes automatic lighting. Buzzer operation
remains automatic.

The LDR analog value and threshold vary by module and wiring. Read the value in
Serial Monitor under bright and dark conditions, then adjust
`LDR_DARK_THRESHOLD` and, if necessary, `LDR_DARK_WHEN_BELOW_THRESHOLD` in
`src/main.cpp`. A 100-count hysteresis prevents rapid switching near the
threshold. Do not power an LDR module in a way that can expose an ESP32 input
to 5V. Use an active buzzer; use a transistor driver if its current exceeds
what the GPIO can safely supply.

The OLED is optional at runtime: if it is not detected at address 0x3C, the
firmware logs a warning and continues to run the sensors and MQTT. The PIR
module may need 30–60 seconds to stabilize after power-on.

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

## Provisioning the Smart Room device

After registering a device in the web app, add these datastreams using the
listed keys and types:

| Key           | Type    | Unit |
| ------------- | ------- | ---- |
| `temperature` | Number  | °C   |
| `humidity`    | Number  | %    |
| `light`       | Number  | ADC  |
| `dark`        | Boolean |      |
| `motion`      | Boolean |      |
| `led`         | Boolean |      |
| `buzzer`      | Boolean |      |
| `auto_mode`   | Boolean |      |
| `dht_valid`   | Boolean |      |

Add these switch actuators:

| Key         | Purpose                                                        |
| ----------- | -------------------------------------------------------------- |
| `led`       | Manual LED override; sending a command selects manual lighting |
| `auto_mode` | Set to `true` to resume sensor-based automatic lighting        |

The buzzer is an automatic temperature alarm and is reported as a datastream;
it is not manually controlled through the dashboard. Add a dashboard widget for
each datastream, and a switch widget for the actuators if desired.
