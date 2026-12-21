import {
  AlertTriangle,
  Bell,
  Droplets,
  Gauge,
  Lightbulb,
  Moon,
  Pencil,
  RefreshCw,
  Sun,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useRealtime } from "../app/RealtimeContext";
import { api } from "../services/api";

type Device = {
  id: string;
  device_code: string;
  name: string;
  description: string | null;
  template: "generic" | "smart_room";
  status: "online" | "offline";
  last_seen: string | null;
};
type Datastream = {
  id: string;
  stream_key: string;
  name: string;
  data_type: "number" | "boolean" | "string";
  unit: string | null;
  min_value: number | null;
  max_value: number | null;
};
type Actuator = {
  id: string;
  actuator_key: string;
  name: string;
  actuator_type: "switch" | "button" | "slider";
  state: { value?: boolean | number | string };
};
type Reading = {
  datastream_id: string;
  stream_key: string;
  name: string;
  data_type: string;
  unit: string | null;
  numeric_value: number | null;
  boolean_value: boolean | null;
  string_value: string | null;
  recorded_at: string;
};
type Command = {
  id: string;
  payload: { actuator: string; value: boolean | number | string };
  status: string;
  created_at: string;
  error_message: string | null;
};
type HistoryPoint = {
  stream_key: string;
  numeric_value: number | null;
  recorded_at: string;
};
type CommandFeedback = {
  status: "waiting" | "success" | "failed" | "timeout";
  message?: string;
};

function readingFor(readings: Reading[], streamKey: string) {
  return readings.find((reading) => reading.stream_key === streamKey);
}

function isFresh(reading: Reading | undefined, now: number) {
  return (
    Boolean(reading) &&
    now - new Date(reading?.recorded_at ?? 0).getTime() <= 15_000
  );
}

function booleanValue(reading: Reading | undefined) {
  return reading?.boolean_value === true;
}

function SmartRoomPanel({
  device,
  actuators,
  readings,
  history,
  commands,
  now,
  commandPending,
  commandFeedback,
  error,
  onRefresh,
  onSendCommand,
}: {
  device: Device;
  actuators: Actuator[];
  readings: Reading[];
  history: HistoryPoint[];
  commands: Command[];
  now: number;
  commandPending: string | null;
  commandFeedback: Record<string, CommandFeedback>;
  error: string;
  onRefresh: () => void;
  onSendCommand: (actuator: Actuator, value: boolean | number | string) => void;
}) {
  const temperature = readingFor(readings, "temperature");
  const humidity = readingFor(readings, "humidity");
  const light = readingFor(readings, "light");
  const dark = readingFor(readings, "dark");
  const motion = readingFor(readings, "motion");
  const led = readingFor(readings, "led");
  const buzzer = readingFor(readings, "buzzer");
  const autoMode = readingFor(readings, "auto_mode");
  const dhtValid = readingFor(readings, "dht_valid");
  const dhtInvalid =
    isFresh(dhtValid, now) && dhtValid?.boolean_value === false;
  const staleReadings = readings.filter((reading) => !isFresh(reading, now));
  const ledActuator = actuators.find(
    (actuator) => actuator.actuator_key === "led",
  );
  const autoActuator = actuators.find(
    (actuator) => actuator.actuator_key === "auto_mode",
  );

  function sensorValue(reading: Reading | undefined, unit?: string) {
    if (!isFresh(reading, now)) return "Data basi";
    if (reading?.numeric_value !== null && reading?.numeric_value !== undefined)
      return `${reading.numeric_value}${unit ? ` ${unit}` : ""}`;
    if (reading?.boolean_value !== null && reading?.boolean_value !== undefined)
      return reading.boolean_value ? "YA" : "TIDAK";
    return "Menunggu data";
  }

  function controlFeedback(actuator: Actuator | undefined) {
    if (!actuator) return null;
    const feedback = commandFeedback[actuator.id];
    if (!feedback) return null;
    return (
      <small
        className={`command-feedback command-feedback--${feedback.status}`}
      >
        {feedback.status === "waiting"
          ? "Menunggu ACK..."
          : (feedback.message ?? feedback.status)}
      </small>
    );
  }

  function renderControl(
    actuator: Actuator | undefined,
    reading: Reading | undefined,
    label: string,
    description: string,
  ) {
    if (!actuator) return null;
    const fresh = isFresh(reading, now);
    const state = fresh && booleanValue(reading);
    const disabled =
      device.status !== "online" || commandPending === actuator.id || !fresh;
    return (
      <article className="smart-control-card">
        <div>
          <strong>{label}</strong>
          <p>{description}</p>
          {controlFeedback(actuator)}
        </div>
        <button
          className={`smart-switch ${state ? "smart-switch--on" : ""}`}
          type="button"
          disabled={disabled}
          aria-pressed={state}
          aria-label={`${label}: ${state ? "ON" : "OFF"}`}
          onClick={() => onSendCommand(actuator, !state)}
        >
          <span />
          <b>{fresh ? (state ? "ON" : "OFF") : "BASI"}</b>
        </button>
      </article>
    );
  }

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="page-heading">
        <div>
          <Link to="/devices" className="back-link">
            ← Semua perangkat
          </Link>
          <span className="eyebrow">{device.device_code} · Smart Room</span>
          <h1>{device.name}</h1>
        </div>
        <div className="device-heading-status">
          <span
            className={`badge ${device.status === "online" ? "badge--success" : "badge--muted"}`}
          >
            {device.status === "online" ? "ONLINE" : "OFFLINE"}
          </span>
          <button
            className="icon-button"
            type="button"
            onClick={onRefresh}
            aria-label="Refresh"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      <p className="muted-copy">
        {device.description || "Tidak ada deskripsi"} · Last seen:{" "}
        {device.last_seen
          ? new Date(device.last_seen).toLocaleString()
          : "Belum pernah terhubung"}
      </p>

      {device.status !== "online" && (
        <div className="warning-banner">
          Perangkat offline. Kontrol dinonaktifkan sampai perangkat kembali
          online.
        </div>
      )}
      {staleReadings.length > 0 && (
        <div className="warning-banner">
          Data terakhir lebih dari 15 detik atau belum diterima. Nilai lama
          ditandai basi dan tidak ditampilkan sebagai data baru.
        </div>
      )}
      {dhtInvalid && (
        <div className="warning-banner warning-banner--danger">
          <AlertTriangle size={18} />
          Sensor suhu/kelembapan gagal. Suhu dan kelembapan tidak tersedia;
          buzzer otomatis dimatikan.
        </div>
      )}

      <section className="detail-section">
        <div className="section-heading">
          <div>
            <h2>Panel Smart Room</h2>
            <p>Nilai aktual dari telemetry terakhir dan status perangkat.</p>
          </div>
          <span
            className={`badge ${isFresh(autoMode, now) && booleanValue(autoMode) ? "badge--success" : "badge--muted"}`}
          >
            {isFresh(autoMode, now)
              ? booleanValue(autoMode)
                ? "MODE AUTO"
                : "MODE MANUAL"
              : "MODE DATA BASI"}
          </span>
        </div>
        <div className="smart-room-grid">
          <article className="smart-metric">
            <Gauge size={20} />
            <small>Suhu udara</small>
            <strong>
              {dhtInvalid ? "Tidak tersedia" : sensorValue(temperature, "°C")}
            </strong>
          </article>
          <article className="smart-metric">
            <Droplets size={20} />
            <small>Kelembapan udara</small>
            <strong>
              {dhtInvalid ? "Tidak tersedia" : sensorValue(humidity, "%")}
            </strong>
          </article>
          <article className="smart-metric">
            <Sun size={20} />
            <small>Cahaya ADC LDR</small>
            <strong>{sensorValue(light, "ADC")}</strong>
          </article>
          <article className="smart-metric">
            {isFresh(dark, now) && booleanValue(dark) ? (
              <Moon size={20} />
            ) : (
              <Sun size={20} />
            )}
            <small>Ruangan</small>
            <strong>
              {!isFresh(dark, now)
                ? "Data basi"
                : booleanValue(dark)
                  ? "Gelap"
                  : "Terang"}
            </strong>
          </article>
          <article className="smart-metric">
            <Lightbulb size={20} />
            <small>Aktivitas/gerakan</small>
            <strong>
              {!isFresh(motion, now)
                ? "Data basi"
                : booleanValue(motion)
                  ? "Ada aktivitas"
                  : "Tidak ada aktivitas"}
            </strong>
          </article>
          <article className="smart-metric">
            <Lightbulb size={20} />
            <small>LED aktual</small>
            <strong>
              {!isFresh(led, now)
                ? "Data basi"
                : booleanValue(led)
                  ? "ON"
                  : "OFF"}
            </strong>
          </article>
          <article className="smart-metric">
            <Bell size={20} />
            <small>Buzzer aktual</small>
            <strong>
              {!isFresh(buzzer, now)
                ? "Data basi"
                : booleanValue(buzzer)
                  ? "ON"
                  : "OFF"}
            </strong>
          </article>
          <article className="smart-metric">
            <Gauge size={20} />
            <small>Mode otomatis</small>
            <strong>
              {!isFresh(autoMode, now)
                ? "Data basi"
                : booleanValue(autoMode)
                  ? "AUTO"
                  : "MANUAL"}
            </strong>
          </article>
          <article className="smart-metric">
            <AlertTriangle size={20} />
            <small>Sensor suhu valid</small>
            <strong>
              {!isFresh(dhtValid, now)
                ? "Data basi"
                : booleanValue(dhtValid)
                  ? "VALID"
                  : "GAGAL"}
            </strong>
          </article>
        </div>
      </section>

      <section className="detail-section">
        <div className="section-heading">
          <div>
            <h2>Kendali Smart Room</h2>
            <p>LED manual mengubah device ke MANUAL.</p>
          </div>
        </div>
        <div className="smart-controls">
          {renderControl(
            ledActuator,
            led,
            "Lampu ruangan (LED)",
            "Mengirim command led dan masuk MANUAL.",
          )}
          {renderControl(
            autoActuator,
            autoMode,
            "Mode otomatis",
            "ON mengembalikan device ke AUTO; OFF memilih MANUAL.",
          )}
        </div>
        {!ledActuator || !autoActuator ? (
          <p className="warning-copy">
            Preset belum lengkap. Terapkan preset Smart Room dari halaman
            perangkat.
          </p>
        ) : null}
      </section>

      <section className="detail-section">
        <div className="section-heading">
          <div>
            <h2>Grafik riwayat</h2>
            <p>Numerik dipisah agar unit dan skala tidak tercampur.</p>
          </div>
        </div>
        <div className="smart-history-grid">
          <HistoryChart
            title="Suhu"
            streamKey="temperature"
            unit="°C"
            history={history}
            color="#e05c70"
          />
          <HistoryChart
            title="Kelembapan"
            streamKey="humidity"
            unit="%"
            history={history}
            color="#5b67f1"
          />
          <HistoryChart
            title="Cahaya ADC"
            streamKey="light"
            unit="ADC"
            history={history}
            color="#e69b32"
          />
        </div>
      </section>

      <section className="detail-section panel">
        <div className="panel__header">
          <div>
            <h2>Riwayat command</h2>
            <small>Status acknowledgment perangkat</small>
          </div>
        </div>
        {commands.length === 0 ? (
          <div className="empty-inline">Belum ada command.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Aktuator</th>
                  <th>Nilai</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {commands.map((command) => (
                  <tr key={command.id}>
                    <td>{new Date(command.created_at).toLocaleString()}</td>
                    <td>{command.payload.actuator}</td>
                    <td>{String(command.payload.value)}</td>
                    <td>
                      <span
                        className={`badge ${command.status === "acknowledged" ? "badge--success" : "badge--muted"}`}
                      >
                        {command.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function HistoryChart({
  title,
  streamKey,
  unit,
  history,
  color,
}: {
  title: string;
  streamKey: string;
  unit: string;
  history: HistoryPoint[];
  color: string;
}) {
  const data = history
    .filter(
      (point) => point.stream_key === streamKey && point.numeric_value !== null,
    )
    .slice()
    .reverse()
    .map((point) => ({
      time: new Date(point.recorded_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      value: point.numeric_value,
    }));

  return (
    <article className="panel smart-history-card">
      <div className="panel__header">
        <div>
          <small>{unit}</small>
          <h2>{title}</h2>
        </div>
      </div>
      {data.length ? (
        <div className="smart-history-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="time" />
              <YAxis />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="value"
                name={`${title} (${unit})`}
                stroke={color}
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="empty-inline">Belum ada riwayat numerik.</div>
      )}
    </article>
  );
}

export default function DeviceDetailPage() {
  const { deviceId = "" } = useParams();
  const { socket } = useRealtime();
  const [device, setDevice] = useState<Device | null>(null);
  const [streams, setStreams] = useState<Datastream[]>([]);
  const [actuators, setActuators] = useState<Actuator[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [commands, setCommands] = useState<Command[]>([]);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [streamOpen, setStreamOpen] = useState(false);
  const [actuatorOpen, setActuatorOpen] = useState(false);
  const [commandPending, setCommandPending] = useState<string | null>(null);
  const [commandFeedback, setCommandFeedback] = useState<
    Record<string, CommandFeedback>
  >({});
  const [streamForm, setStreamForm] = useState({
    stream_key: "",
    name: "",
    data_type: "number",
    unit: "",
  });
  const [actuatorForm, setActuatorForm] = useState({
    actuator_key: "",
    name: "",
    actuator_type: "switch",
  });

  const load = useCallback(async () => {
    try {
      const [
        deviceResult,
        streamResult,
        actuatorResult,
        latestResult,
        commandResult,
        historyResult,
      ] = await Promise.all([
        api.get(`/devices/${deviceId}`),
        api.get(`/devices/${deviceId}/datastreams`),
        api.get(`/devices/${deviceId}/actuators`),
        api.get(`/devices/${deviceId}/telemetry/latest`),
        api.get(`/devices/${deviceId}/commands?limit=10`),
        api.get(`/devices/${deviceId}/telemetry?limit=300`),
      ]);
      setDevice(deviceResult.data.data as Device);
      setStreams(streamResult.data.data as Datastream[]);
      setActuators(actuatorResult.data.data as Actuator[]);
      setReadings(latestResult.data.data as Reading[]);
      setCommands(commandResult.data.data as Command[]);
      setHistory(historyResult.data.data as HistoryPoint[]);
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Gagal memuat perangkat.",
      );
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  useEffect(() => {
    // Fetch the device's persisted state after opening its detail page.
    void load();
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!socket) return;
    let telemetryReloadTimer: number | undefined;
    const scheduleTelemetryReload = () => {
      window.clearTimeout(telemetryReloadTimer);
      telemetryReloadTimer = window.setTimeout(() => void load(), 300);
    };
    socket.on("telemetry:update", scheduleTelemetryReload);
    socket.on("device:status", load);
    socket.on("command:update", load);
    socket.on("actuator:state", load);
    socket.on("connect", load);
    return () => {
      window.clearTimeout(telemetryReloadTimer);
      socket.off("telemetry:update", scheduleTelemetryReload);
      socket.off("device:status", load);
      socket.off("command:update", load);
      socket.off("actuator:state", load);
      socket.off("connect", load);
    };
  }, [socket, load]);

  async function createStream(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/devices/${deviceId}/datastreams`, {
        ...streamForm,
        unit: streamForm.unit || undefined,
      });
      setStreamOpen(false);
      setStreamForm({
        stream_key: "",
        name: "",
        data_type: "number",
        unit: "",
      });
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Gagal menambahkan datastream.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function createActuator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/devices/${deviceId}/actuators`, actuatorForm);
      setActuatorOpen(false);
      setActuatorForm({ actuator_key: "", name: "", actuator_type: "switch" });
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Gagal menambahkan aktuator.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function sendCommand(
    actuator: Actuator,
    value: boolean | number | string,
  ) {
    setCommandPending(actuator.id);
    setCommandFeedback((current) => ({
      ...current,
      [actuator.id]: { status: "waiting" },
    }));
    setError("");
    try {
      const response = await api.post(`/devices/${deviceId}/commands`, {
        actuator: actuator.actuator_key,
        value,
      });
      const id = response.data.data.id as string;
      let finalStatus = "waiting";
      let finalMessage = "";
      for (let attempt = 0; attempt < 35; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const status = await api.get(`/commands/${id}`);
        finalStatus = status.data.data.status as string;
        finalMessage = (status.data.data.error_message as string | null) ?? "";
        if (["acknowledged", "failed", "timed_out"].includes(finalStatus))
          break;
      }
      setCommandFeedback((current) => ({
        ...current,
        [actuator.id]:
          finalStatus === "acknowledged"
            ? { status: "success", message: "ACK diterima" }
            : finalStatus === "failed"
              ? { status: "failed", message: finalMessage || "Command gagal" }
              : {
                  status: "timeout",
                  message:
                    finalStatus === "timed_out"
                      ? "Perangkat tidak mengirim ACK sebelum timeout"
                      : "Masih menunggu ACK",
                },
      }));
      await load();
    } catch (commandError) {
      setCommandFeedback((current) => ({
        ...current,
        [actuator.id]: {
          status: "failed",
          message:
            commandError instanceof Error
              ? commandError.message
              : "Command gagal dikirim",
        },
      }));
      setError(
        commandError instanceof Error
          ? commandError.message
          : "Command gagal dikirim.",
      );
    } finally {
      setCommandPending(null);
    }
  }

  async function renameActuator(actuator: Actuator) {
    const name = window.prompt("Nama aktuator", actuator.name)?.trim();
    if (!name || name === actuator.name) return;
    try {
      await api.patch(`/actuators/${actuator.id}`, { name });
      await load();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Gagal mengubah aktuator.",
      );
    }
  }

  async function deleteActuator(actuator: Actuator) {
    if (
      !window.confirm(
        `Hapus aktuator "${actuator.name}" beserta command terkait?`,
      )
    )
      return;
    try {
      await api.delete(`/actuators/${actuator.id}`);
      await load();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Gagal menghapus aktuator.",
      );
    }
  }

  if (loading)
    return <div className="loading-state">Memuat detail perangkat...</div>;
  if (!device)
    return (
      <div className="error-banner" role="alert">
        {error || "Perangkat tidak ditemukan."}
        <Link to="/devices"> Kembali ke perangkat</Link>
      </div>
    );

  if (device.template === "smart_room") {
    return (
      <SmartRoomPanel
        device={device}
        actuators={actuators}
        readings={readings}
        history={history}
        commands={commands}
        now={now}
        commandPending={commandPending}
        commandFeedback={commandFeedback}
        error={error}
        onRefresh={() => void load()}
        onSendCommand={(actuator, value) => void sendCommand(actuator, value)}
      />
    );
  }

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="page-heading">
        <div>
          <Link to="/devices" className="back-link">
            ← Semua perangkat
          </Link>
          <span className="eyebrow">{device.device_code}</span>
          <h1>{device.name}</h1>
        </div>
        <div className="device-heading-status">
          <span
            className={`badge ${device.status === "online" ? "badge--success" : "badge--muted"}`}
          >
            {device.status}
          </span>
          <button
            className="icon-button"
            type="button"
            onClick={() => void load()}
            aria-label="Refresh"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      <p className="muted-copy">
        {device.description || "Tidak ada deskripsi"} · Last seen:{" "}
        {device.last_seen
          ? new Date(device.last_seen).toLocaleString()
          : "Belum pernah terhubung"}
      </p>

      <section className="detail-section">
        <div className="section-heading">
          <div>
            <h2>Sensor & datastream</h2>
            <p>Nilai aktual yang diterima melalui MQTT.</p>
          </div>
          <button
            className="button"
            type="button"
            onClick={() => setStreamOpen(true)}
          >
            Tambah datastream
          </button>
        </div>
        {streams.length === 0 ? (
          <div className="empty-inline">Belum ada datastream terdaftar.</div>
        ) : (
          <div className="sensor-grid">
            {streams.map((stream) => {
              const reading = readings.find(
                (item) => item.datastream_id === stream.id,
              );
              const value =
                reading?.numeric_value ??
                reading?.boolean_value?.toString() ??
                reading?.string_value;
              const stale =
                !reading ||
                now - new Date(reading.recorded_at).getTime() > 120_000;
              return (
                <article className="sensor-card" key={stream.id}>
                  <div className="sensor-card__tools">
                    <span
                      className={`badge ${stale ? "badge--muted" : "badge--success"}`}
                    >
                      {stale ? "Stale / menunggu" : "Live"}
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`Hapus ${stream.name}`}
                      type="button"
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `Hapus datastream ${stream.name} beserta riwayatnya?`,
                          )
                        )
                          return;
                        try {
                          await api.delete(`/datastreams/${stream.id}`);
                          await load();
                        } catch (e) {
                          setError(
                            e instanceof Error
                              ? e.message
                              : "Gagal menghapus datastream.",
                          );
                        }
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <small>
                    {stream.name} <code>{stream.stream_key}</code>
                  </small>
                  <strong>
                    {value ?? "—"}
                    {value !== undefined && stream.unit
                      ? ` ${stream.unit}`
                      : ""}
                  </strong>
                  <time>
                    {reading
                      ? new Date(reading.recorded_at).toLocaleString()
                      : "Belum ada pembacaan"}
                  </time>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="detail-section">
        <div className="section-heading">
          <div>
            <h2>Aktuator</h2>
            <p>
              Perintah ditandai berhasil hanya setelah acknowledgment perangkat.
            </p>
          </div>
          <button
            className="button"
            type="button"
            onClick={() => setActuatorOpen(true)}
          >
            Tambah aktuator
          </button>
        </div>
        {actuators.length === 0 ? (
          <div className="empty-inline">Belum ada aktuator terdaftar.</div>
        ) : (
          <div className="actuator-grid">
            {actuators.map((actuator) => {
              const on =
                actuator.state?.value === true ||
                actuator.state?.value === "true" ||
                actuator.state?.value === 1;
              return (
                <article className="actuator-card" key={actuator.id}>
                  <span className="device-avatar">
                    <ToggleLeft size={20} />
                  </span>
                  <div className="actuator-card__copy">
                    <strong>{actuator.name}</strong>
                    <small>
                      {actuator.actuator_key} ·{" "}
                      {String(actuator.state?.value ?? "state belum diketahui")}
                    </small>
                  </div>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Ubah nama ${actuator.name}`}
                    onClick={() => void renameActuator(actuator)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="button button--primary"
                    disabled={
                      device.status !== "online" ||
                      commandPending === actuator.id ||
                      actuator.actuator_type !== "switch"
                    }
                    type="button"
                    onClick={() => void sendCommand(actuator, !on)}
                  >
                    {commandPending === actuator.id ? (
                      "Menunggu ACK..."
                    ) : on ? (
                      <>
                        <ToggleRight size={17} /> ON
                      </>
                    ) : (
                      <>
                        <ToggleLeft size={17} /> OFF
                      </>
                    )}
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Hapus ${actuator.name}`}
                    onClick={() => void deleteActuator(actuator)}
                  >
                    <Trash2 size={15} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
        {device.status !== "online" && (
          <p className="warning-copy">
            Kontrol dinonaktifkan saat perangkat offline.
          </p>
        )}
      </section>

      <section className="detail-section panel">
        <div className="panel__header">
          <div>
            <h2>Riwayat command</h2>
            <small>Perangkat mengonfirmasi eksekusi</small>
          </div>
        </div>
        {commands.length === 0 ? (
          <div className="empty-inline">Belum ada command.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Aktuator</th>
                  <th>Nilai</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {commands.map((command) => (
                  <tr key={command.id}>
                    <td>{new Date(command.created_at).toLocaleString()}</td>
                    <td>{command.payload.actuator}</td>
                    <td>{String(command.payload.value)}</td>
                    <td>
                      <span
                        className={`badge ${command.status === "acknowledged" ? "badge--success" : "badge--muted"}`}
                      >
                        {command.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {streamOpen && (
        <div className="modal-backdrop">
          <form
            className="modal-card"
            onSubmit={(event) => void createStream(event)}
          >
            <h2>Tambah datastream</h2>
            <label>
              Key unik
              <input
                required
                pattern="[A-Za-z0-9_]+(-[A-Za-z0-9_]+)*"
                value={streamForm.stream_key}
                onChange={(event) =>
                  setStreamForm({
                    ...streamForm,
                    stream_key: event.target.value,
                  })
                }
              />
            </label>
            <label>
              Nama
              <input
                required
                value={streamForm.name}
                onChange={(event) =>
                  setStreamForm({ ...streamForm, name: event.target.value })
                }
              />
            </label>
            <label>
              Tipe
              <select
                value={streamForm.data_type}
                onChange={(event) =>
                  setStreamForm({
                    ...streamForm,
                    data_type: event.target.value,
                  })
                }
              >
                <option value="number">Angka</option>
                <option value="boolean">Boolean</option>
                <option value="string">Teks</option>
              </select>
            </label>
            <label>
              Unit
              <input
                value={streamForm.unit}
                onChange={(event) =>
                  setStreamForm({ ...streamForm, unit: event.target.value })
                }
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button"
                onClick={() => setStreamOpen(false)}
              >
                Batal
              </button>
              <button className="button button--primary" disabled={saving}>
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
      {actuatorOpen && (
        <div className="modal-backdrop">
          <form
            className="modal-card"
            onSubmit={(event) => void createActuator(event)}
          >
            <h2>Tambah aktuator</h2>
            <label>
              Key unik
              <input
                required
                pattern="[A-Za-z0-9_]+(-[A-Za-z0-9_]+)*"
                value={actuatorForm.actuator_key}
                onChange={(event) =>
                  setActuatorForm({
                    ...actuatorForm,
                    actuator_key: event.target.value,
                  })
                }
              />
            </label>
            <label>
              Nama
              <input
                required
                value={actuatorForm.name}
                onChange={(event) =>
                  setActuatorForm({ ...actuatorForm, name: event.target.value })
                }
              />
            </label>
            <label>
              Tipe
              <select
                value={actuatorForm.actuator_type}
                onChange={(event) =>
                  setActuatorForm({
                    ...actuatorForm,
                    actuator_type: event.target.value,
                  })
                }
              >
                <option value="switch">Switch</option>
                <option value="button">Button</option>
                <option value="slider">Slider</option>
              </select>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button"
                onClick={() => setActuatorOpen(false)}
              >
                Batal
              </button>
              <button className="button button--primary" disabled={saving}>
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
