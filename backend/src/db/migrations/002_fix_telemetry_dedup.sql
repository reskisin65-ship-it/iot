DROP INDEX IF EXISTS telemetry_device_message_unique;

CREATE UNIQUE INDEX IF NOT EXISTS telemetry_datastream_message_unique
  ON telemetry(datastream_id, message_id)
  WHERE message_id IS NOT NULL;
