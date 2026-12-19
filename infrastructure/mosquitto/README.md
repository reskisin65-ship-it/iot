# Mosquitto development broker

The Compose broker listens on `127.0.0.1:1883` and allows anonymous connections
for local development only. This deliberately minimal configuration has no
per-device authentication or topic ACL and is **not safe for production**.

Production must disable anonymous access and configure credentials, per-device
ACLs, and TLS before exposing a broker to any network.
