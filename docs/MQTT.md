# MQTT

Topic prefix:

```text
iot/v1/devices/{device_code}/telemetry
iot/v1/devices/{device_code}/commands
iot/v1/devices/{device_code}/state
iot/v1/devices/{device_code}/availability
```

- Telemetry: QoS 1, not retained.
- Commands: QoS 1, not retained.
- State acknowledgment: QoS 1.
- Availability: QoS 1, not retained (credentials must not be stored in retained
  messages).

Every device-originated telemetry, state, and availability payload must include
the one-time provisioned `device_credential`. The backend validates the payload,
checks the credential hash, and only then records or applies the message for
the exact `device_code` topic. Never publish credentials without transport
encryption on a network that is not trusted.

Commands include a UUID, schema version, expiry and actuator payload.
Acknowledgment only changes command status after the command ID, device,
actuator, requested value, and expiry match.

The Smart Room firmware publishes these datastream keys in `values`:
`temperature`, `humidity`, `light` (raw 12-bit ADC reading), `dark`, `motion`,
`led`, `buzzer`, `auto_mode`, and `dht_valid`. Temperature and humidity are
omitted when the DHT read fails; the remaining values continue to be published.
Provision matching datastreams in the web app before expecting the backend to
persist each value.

Supported Smart Room switch actuators are `led` and `auto_mode`. Setting `led`
manually disables automatic lighting; setting `auto_mode` to `true` resumes
automatic control. The buzzer remains an automatic temperature alarm and is
reported as telemetry rather than controlled through MQTT.

Development Mosquitto uses anonymous access only for local testing. Production
must use broker credentials, per-device ACLs and TLS on port 8883. Application
payload credential checks do not prevent unauthorized clients from subscribing
to commands; broker-level ACLs are required for real devices.
