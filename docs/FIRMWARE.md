# Firmware

The PlatformIO Smart Room firmware is in
`firmware/esp32-smart-room`. Default assumptions are DHT22 on GPIO 4, LED on
GPIO 2 and relay on GPIO 5. A real board, SSID, MQTT host and provisioned
credential must be configured locally.

Before controlling mains voltage, use a properly isolated relay and follow
appropriate electrical safety procedures. This repository does not claim
hardware safety or readiness without real-device testing.
