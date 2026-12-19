CREATE TABLE IF NOT EXISTS schema_migrations (
  name VARCHAR(255) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_code VARCHAR(64) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  credential_hash TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'offline',
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS datastreams (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  stream_key VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  data_type VARCHAR(20) NOT NULL CHECK (data_type IN ('number', 'boolean', 'string')),
  unit VARCHAR(24),
  min_value DOUBLE PRECISION,
  max_value DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (device_id, stream_key)
);

CREATE TABLE IF NOT EXISTS telemetry (
  id BIGSERIAL PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  datastream_id UUID NOT NULL REFERENCES datastreams(id) ON DELETE CASCADE,
  numeric_value DOUBLE PRECISION,
  boolean_value BOOLEAN,
  string_value TEXT,
  recorded_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  message_id VARCHAR(100),
  CONSTRAINT telemetry_one_value CHECK (
    (numeric_value IS NOT NULL AND boolean_value IS NULL AND string_value IS NULL)
    OR (numeric_value IS NULL AND boolean_value IS NOT NULL AND string_value IS NULL)
    OR (numeric_value IS NULL AND boolean_value IS NULL AND string_value IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS telemetry_device_message_unique
  ON telemetry(device_id, message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS telemetry_datastream_recorded_idx
  ON telemetry(datastream_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS telemetry_device_received_idx
  ON telemetry(device_id, received_at DESC);

CREATE TABLE IF NOT EXISTS actuators (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  actuator_key VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  actuator_type VARCHAR(24) NOT NULL CHECK (actuator_type IN ('switch', 'button', 'slider')),
  state JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (device_id, actuator_key)
);

CREATE TABLE IF NOT EXISTS commands (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  actuator_id UUID NOT NULL REFERENCES actuators(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  payload JSONB NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('queued', 'published', 'acknowledged', 'failed', 'timed_out')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS commands_status_created_idx ON commands(status, created_at);
CREATE INDEX IF NOT EXISTS commands_device_created_idx ON commands(device_id, created_at DESC);

CREATE TABLE IF NOT EXISTS dashboards (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS widgets (
  id UUID PRIMARY KEY,
  dashboard_id UUID NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  datastream_id UUID REFERENCES datastreams(id) ON DELETE SET NULL,
  actuator_id UUID REFERENCES actuators(id) ON DELETE SET NULL,
  widget_type VARCHAR(32) NOT NULL,
  title VARCHAR(120) NOT NULL,
  layout JSONB NOT NULL DEFAULT '{}',
  config JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_rules (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  condition_config JSONB NOT NULL,
  action_config JSONB NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cooldown_seconds INTEGER NOT NULL DEFAULT 60,
  last_triggered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_executions (
  id UUID PRIMARY KEY,
  rule_id UUID NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
  command_id UUID REFERENCES commands(id) ON DELETE SET NULL,
  result VARCHAR(24) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS devices_user_idx ON devices(user_id);
CREATE INDEX IF NOT EXISTS datastreams_device_idx ON datastreams(device_id);
CREATE INDEX IF NOT EXISTS actuators_device_idx ON actuators(device_id);
CREATE INDEX IF NOT EXISTS widgets_dashboard_idx ON widgets(dashboard_id);
