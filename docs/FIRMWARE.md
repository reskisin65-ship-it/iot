# Firmware

The PlatformIO Smart Room firmware is in
`firmware/esp32-smart-room`. Default pin assumptions are DHT22 on GPIO 4, LDR
analog output on GPIO 34 (ADC1), PIR output on GPIO 27, LED on GPIO 2, active
buzzer on GPIO 25 and SSD1306 OLED I2C on GPIO 21/22 (address 0x3C). A real
board, SSID, MQTT host and provisioned credential must be configured locally.

The ESP32 reads sensors locally, turns the LED on when it is dark and motion
was detected within the last 30 seconds, and runs an automatic buzzer alert
above 30°C with a 1°C turn-off hysteresis. An `led` MQTT command switches
lighting to manual mode; sending `auto_mode: true` resumes automatic control.
Telemetry includes temperature, humidity, raw LDR ADC, dark/bright state,
recent motion, LED, buzzer, automatic-mode and DHT validity values. The OLED is
optional and a missing display does not stop sensing or MQTT.

Before controlling mains voltage, use a properly isolated relay and follow
appropriate electrical safety procedures. This repository does not claim
hardware safety or readiness without real-device testing.
