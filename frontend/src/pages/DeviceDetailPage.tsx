import {
  Pencil,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from "lucide-react";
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

export default function DeviceDetailPage() {
  const { deviceId = "" } = useParams();
  const { socket } = useRealtime();
  const [device, setDevice] = useState<Device | null>(null);
  const [streams, setStreams] = useState<Datastream[]>([]);
  const [actuators, setActuators] = useState<Actuator[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [commands, setCommands] = useState<Command[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [saving, setSaving] = useState(false);
  const [streamOpen, setStreamOpen] = useState(false);
  const [actuatorOpen, setActuatorOpen] = useState(false);
  const [commandPending, setCommandPending] = useState<string | null>(null);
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
      ] = await Promise.all([
        api.get(`/devices/${deviceId}`),
        api.get(`/devices/${deviceId}/datastreams`),
        api.get(`/devices/${deviceId}/actuators`),
        api.get(`/devices/${deviceId}/telemetry/latest`),
        api.get(`/devices/${deviceId}/commands?limit=10`),
      ]);
      setDevice(deviceResult.data.data as Device);
      setStreams(streamResult.data.data as Datastream[]);
      setActuators(actuatorResult.data.data as Actuator[]);
      setReadings(latestResult.data.data as Reading[]);
      setCommands(commandResult.data.data as Command[]);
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!socket) return;
    socket.on("telemetry:update", load);
    socket.on("device:status", load);
    socket.on("command:update", load);
    socket.on("actuator:state", load);
    socket.on("connect", load);
    return () => {
      socket.off("telemetry:update", load);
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
    setError("");
    try {
      const response = await api.post(`/devices/${deviceId}/commands`, {
        actuator: actuator.actuator_key,
        value,
      });
      const id = response.data.data.id as string;
      for (let attempt = 0; attempt < 35; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const status = await api.get(`/commands/${id}`);
        if (
          ["acknowledged", "failed", "timed_out"].includes(
            status.data.data.status,
          )
        )
          break;
      }
      await load();
    } catch (commandError) {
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
