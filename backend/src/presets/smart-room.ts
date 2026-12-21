export const SMART_ROOM_DATASTREAMS = [
  {
    stream_key: "temperature",
    name: "Suhu udara",
    data_type: "number",
    unit: "°C",
  },
  {
    stream_key: "humidity",
    name: "Kelembapan udara",
    data_type: "number",
    unit: "%",
  },
  {
    stream_key: "light",
    name: "Cahaya (ADC LDR)",
    data_type: "number",
    unit: "ADC",
  },
  {
    stream_key: "dark",
    name: "Ruangan gelap",
    data_type: "boolean",
    unit: null,
  },
  {
    stream_key: "motion",
    name: "Aktivitas/gerakan",
    data_type: "boolean",
    unit: null,
  },
  {
    stream_key: "led",
    name: "LED aktual",
    data_type: "boolean",
    unit: null,
  },
  {
    stream_key: "buzzer",
    name: "Buzzer aktual",
    data_type: "boolean",
    unit: null,
  },
  {
    stream_key: "auto_mode",
    name: "Mode otomatis",
    data_type: "boolean",
    unit: null,
  },
  {
    stream_key: "dht_valid",
    name: "Sensor suhu valid",
    data_type: "boolean",
    unit: null,
  },
] as const;

export const SMART_ROOM_ACTUATORS = [
  {
    actuator_key: "led",
    name: "Lampu ruangan (LED)",
    actuator_type: "switch",
    state: { value: false },
  },
  {
    actuator_key: "auto_mode",
    name: "Mode otomatis",
    actuator_type: "switch",
    state: { value: true },
  },
] as const;

export interface SmartRoomPresetResult {
  datastreams: {
    created: string[];
    existing: string[];
  };
  actuators: {
    created: string[];
    existing: string[];
  };
}

export interface PresetQueryClient {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{
    rows: Array<{ stream_key?: string; actuator_key?: string }>;
  }>;
}

export async function applySmartRoomPreset(
  client: PresetQueryClient,
  deviceId: string,
): Promise<SmartRoomPresetResult> {
  const result: SmartRoomPresetResult = {
    datastreams: { created: [], existing: [] },
    actuators: { created: [], existing: [] },
  };

  for (const stream of SMART_ROOM_DATASTREAMS) {
    const inserted = await client.query(
      `INSERT INTO datastreams(
         id, device_id, stream_key, name, data_type, unit
       )
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (device_id, stream_key) DO NOTHING
       RETURNING stream_key`,
      [
        crypto.randomUUID(),
        deviceId,
        stream.stream_key,
        stream.name,
        stream.data_type,
        stream.unit,
      ],
    );
    if (inserted.rows[0]) {
      result.datastreams.created.push(stream.stream_key);
    } else {
      result.datastreams.existing.push(stream.stream_key);
    }
  }

  for (const actuator of SMART_ROOM_ACTUATORS) {
    const inserted = await client.query(
      `INSERT INTO actuators(
         id, device_id, actuator_key, name, actuator_type, state
       )
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (device_id, actuator_key) DO NOTHING
       RETURNING actuator_key`,
      [
        crypto.randomUUID(),
        deviceId,
        actuator.actuator_key,
        actuator.name,
        actuator.actuator_type,
        actuator.state,
      ],
    );
    if (inserted.rows[0]) {
      result.actuators.created.push(actuator.actuator_key);
    } else {
      result.actuators.existing.push(actuator.actuator_key);
    }
  }

  return result;
}

export function isSmartRoomAutomationForbidden(
  template: string,
  actuatorKey: string,
): boolean {
  return (
    template === "smart_room" &&
    (actuatorKey === "led" || actuatorKey === "auto_mode")
  );
}
