import { Activity, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "../app/AuthContext";
import { useRealtime } from "../app/RealtimeContext";
import { api } from "../services/api";

type Device = {
  id: string;
  device_code: string;
  name: string;
  status: "online" | "offline";
};
type Dashboard = { id: string; name: string; widgets?: Widget[] };
type Widget = {
  id: string;
  widget_type: string;
  title: string;
  datastream_id: string | null;
  actuator_id: string | null;
  config: Record<string, unknown>;
};
type Automation = {
  id: string;
  device_id: string;
  name: string;
  enabled: boolean;
  condition_config: {
    datastream_key: string;
    operator: string;
    value: number | boolean | string;
  };
  action_config: { actuator_key: string; value: number | boolean | string };
  cooldown_seconds: number;
};
type Datastream = {
  id: string;
  stream_key: string;
  name: string;
  data_type?: string;
  unit: string | null;
};
type Actuator = {
  id: string;
  actuator_key: string;
  name: string;
  actuator_type: "switch" | "button" | "slider";
  state: { value?: boolean | string | number };
};
type WidgetControl = {
  deviceId: string;
  actuator: Actuator;
  value: boolean;
  online: boolean;
};

export function DashboardsPage() {
  const { socket } = useRealtime();
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [selected, setSelected] = useState<Dashboard | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [streams, setStreams] = useState<Datastream[]>([]);
  const [actuators, setActuators] = useState<Actuator[]>([]);
  const [widgetValues, setWidgetValues] = useState<Record<string, string>>({});
  const [widgetControls, setWidgetControls] = useState<
    Record<string, WidgetControl>
  >({});
  const [pendingWidget, setPendingWidget] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [streamId, setStreamId] = useState("");
  const [actuatorId, setActuatorId] = useState("");
  const [widgetType, setWidgetType] = useState("value");
  const [widgetTitle, setWidgetTitle] = useState("");
  const [newName, setNewName] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDashboards = useCallback(async () => {
    try {
      const [dashboardResponse, deviceResponse] = await Promise.all([
        api.get("/dashboards"),
        api.get("/devices"),
      ]);
      const rows = dashboardResponse.data.data as Dashboard[];
      setDashboards(rows);
      setDevices(deviceResponse.data.data as Device[]);
      if (!selectedId && rows[0]) setSelectedId(rows[0].id);
      if (!deviceId && deviceResponse.data.data[0])
        setDeviceId(deviceResponse.data.data[0].id);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Gagal memuat dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [selectedId, deviceId]);

  const loadSelected = useCallback(async () => {
    if (!selectedId) {
      setSelected(null);
      return;
    }
    try {
      const response = await api.get(`/dashboards/${selectedId}`);
      setSelected(response.data.data as Dashboard);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Gagal memuat widget.",
      );
    }
  }, [selectedId]);

  useEffect(() => {
    // Load persisted data after dashboard selection changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDashboards();
  }, [loadDashboards]);
  useEffect(() => {
    // Load persisted data after dashboard selection changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSelected();
  }, [loadSelected]);
  useEffect(() => {
    if (!socket) return;
    socket.on("telemetry:update", loadSelected);
    socket.on("actuator:state", loadSelected);
    socket.on("connect", loadSelected);
    return () => {
      socket.off("telemetry:update", loadSelected);
      socket.off("actuator:state", loadSelected);
      socket.off("connect", loadSelected);
    };
  }, [socket, loadSelected]);
  useEffect(() => {
    if (!deviceId) return;
    Promise.all([
      api.get(`/devices/${deviceId}/datastreams`),
      api.get(`/devices/${deviceId}/actuators`),
    ])
      .then(([streamResponse, actuatorResponse]) => {
        setStreams(streamResponse.data.data as Datastream[]);
        setActuators(actuatorResponse.data.data as Actuator[]);
      })
      .catch((loadError: unknown) =>
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Gagal memuat resources.",
        ),
      );
  }, [deviceId]);
  useEffect(() => {
    if (!selected?.widgets?.length) return;
    let active = true;
    Promise.all(
      selected.widgets.map(async (widget) => {
        if (widget.datastream_id) {
          const response = await api.get(
            `/datastreams/${widget.datastream_id}/telemetry?limit=1`,
          );
          const row = response.data.data[0];
          const value =
            row?.numeric_value ?? row?.boolean_value ?? row?.string_value;
          return {
            id: widget.id,
            value:
              value === undefined
                ? "Menunggu telemetry"
                : `${value}${row.unit ? ` ${row.unit}` : ""}`,
          };
        }
        if (widget.actuator_id) {
          for (const device of devices) {
            const response = await api.get(`/devices/${device.id}/actuators`);
            const actuator = (response.data.data as Actuator[]).find(
              (item) => item.id === widget.actuator_id,
            );
            if (actuator) {
              const value =
                actuator.state?.value === true ||
                actuator.state?.value === "true" ||
                actuator.state?.value === 1;
              return {
                id: widget.id,
                value: String(actuator.state?.value ?? "State belum tersedia"),
                control:
                  actuator.actuator_type === "switch"
                    ? {
                        deviceId: device.id,
                        actuator,
                        value,
                        online: device.status === "online",
                      }
                    : undefined,
              };
            }
          }
        }
        return { id: widget.id, value: "Belum dikonfigurasi" };
      }),
    )
      .then((results) => {
        if (active) {
          setWidgetValues(
            Object.fromEntries(results.map(({ id, value }) => [id, value])),
          );
          setWidgetControls(
            Object.fromEntries(
              results.flatMap((result) =>
                result.control ? [[result.id, result.control]] : [],
              ),
            ),
          );
        }
      })
      .catch((loadError: unknown) => {
        if (active)
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Gagal membaca widget.",
          );
      });
    return () => {
      active = false;
    };
  }, [selected, devices]);

  async function sendWidgetCommand(widgetId: string, control: WidgetControl) {
    setPendingWidget(widgetId);
    setError("");
    try {
      const response = await api.post(`/devices/${control.deviceId}/commands`, {
        actuator: control.actuator.actuator_key,
        value: !control.value,
      });
      const commandId = response.data.data.id as string;
      let completed = false;
      for (let attempt = 0; attempt < 35; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const status = await api.get(`/commands/${commandId}`);
        const state = status.data.data.status as string;
        if (["acknowledged", "failed", "timed_out"].includes(state)) {
          completed = true;
          if (state !== "acknowledged") {
            setError(`Perintah aktuator berakhir dengan status ${state}.`);
          }
          break;
        }
      }
      if (!completed)
        setError("Perintah masih menunggu acknowledgment perangkat.");
      await loadSelected();
    } catch (commandError) {
      setError(
        commandError instanceof Error
          ? commandError.message
          : "Gagal mengirim perintah aktuator.",
      );
    } finally {
      setPendingWidget(null);
    }
  }

  async function createDashboard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const response = await api.post("/dashboards", { name: newName });
      setNewName("");
      setShowAdd(false);
      await loadDashboards();
      setSelectedId(response.data.data.id);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Gagal membuat dashboard.",
      );
    }
  }
  async function addWidget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    try {
      const payload = {
        widget_type: widgetType,
        title: widgetTitle,
        datastream_id: ["value", "gauge", "line_chart", "status"].includes(
          widgetType,
        )
          ? streamId || null
          : null,
        actuator_id: widgetType === "switch" ? actuatorId || null : null,
      };
      await api.post(`/dashboards/${selectedId}/widgets`, payload);
      setWidgetTitle("");
      setShowAdd(false);
      await loadSelected();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Gagal menambahkan widget.",
      );
    }
  }
  async function removeWidget(widgetId: string) {
    try {
      await api.delete(`/dashboards/widgets/${widgetId}`);
      await loadSelected();
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Gagal menghapus widget.",
      );
    }
  }
  async function removeDashboard() {
    if (!selected || !window.confirm(`Hapus dashboard "${selected.name}"?`))
      return;
    try {
      await api.delete(`/dashboards/${selected.id}`);
      setSelectedId("");
      setSelected(null);
      await loadDashboards();
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Gagal menghapus dashboard.",
      );
    }
  }

  if (loading) return <div className="loading-state">Memuat dashboard...</div>;
  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="page-heading">
        <div>
          <span className="eyebrow">Data tersimpan di akun</span>
          <h1>Dashboards</h1>
        </div>
        <button
          className="button button--primary"
          type="button"
          onClick={() => setShowAdd(true)}
        >
          <Plus size={17} /> Dashboard baru
        </button>
      </div>
      {!dashboards.length ? (
        <div className="empty-state">
          <Activity size={28} />
          <h2>Belum ada dashboard</h2>
          <p>
            Buat dashboard dan tambahkan widget dari datastream perangkat Anda.
          </p>
          <button
            className="button button--primary"
            type="button"
            onClick={() => setShowAdd(true)}
          >
            Buat dashboard
          </button>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              aria-label="Pilih dashboard"
            >
              {dashboards.map((dashboard) => (
                <option key={dashboard.id} value={dashboard.id}>
                  {dashboard.name}
                </option>
              ))}
            </select>
            <button
              className="button"
              type="button"
              onClick={() => setShowAdd(true)}
            >
              Tambah widget
            </button>
            <button
              className="button"
              type="button"
              onClick={() => void removeDashboard()}
            >
              <Trash2 size={16} /> Hapus dashboard
            </button>
          </div>
          <section className="card-grid">
            {selected?.widgets?.map((widget) => {
              const control = widgetControls[widget.id];
              return (
                <article className="dashboard-card" key={widget.id}>
                  <div className="widget-preview">
                    <span>{widgetValues[widget.id] ?? "Memuat..."}</span>
                    {widget.widget_type === "switch" && control && (
                      <button
                        className="button button--primary"
                        type="button"
                        disabled={
                          !control.online || pendingWidget === widget.id
                        }
                        onClick={() =>
                          void sendWidgetCommand(widget.id, control)
                        }
                      >
                        {pendingWidget === widget.id
                          ? "Menunggu ACK..."
                          : control.value
                            ? "Matikan"
                            : "Nyalakan"}
                      </button>
                    )}
                    <small>
                      {widget.title} · {widget.widget_type}
                    </small>
                  </div>
                  <div className="dashboard-card__footer">
                    <strong>{widget.title}</strong>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Hapus widget"
                      onClick={() => void removeWidget(widget.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
          {!selected?.widgets?.length && (
            <div className="empty-state">
              <Activity size={28} />
              <h2>Dashboard ini belum memiliki widget</h2>
              <p>
                Widget hanya menampilkan data telemetry yang benar-benar sudah
                diterima.
              </p>
            </div>
          )}
        </>
      )}
      {showAdd && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <button
              className="modal-dismiss"
              type="button"
              onClick={() => setShowAdd(false)}
            >
              Tutup
            </button>
            {dashboards.length > 0 && selectedId ? (
              <form onSubmit={(event) => void addWidget(event)}>
                <h2>Tambah widget</h2>
                <label>
                  Perangkat
                  <select
                    value={deviceId}
                    onChange={(event) => setDeviceId(event.target.value)}
                  >
                    {devices.map((device) => (
                      <option key={device.id} value={device.id}>
                        {device.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Jenis
                  <select
                    value={widgetType}
                    onChange={(event) => setWidgetType(event.target.value)}
                  >
                    <option value="value">Value</option>
                    <option value="gauge">Gauge</option>
                    <option value="line_chart">Line chart</option>
                    <option value="status">Status</option>
                    <option value="switch">Switch</option>
                  </select>
                </label>
                {widgetType === "switch" ? (
                  <label>
                    Aktuator
                    <select
                      required
                      value={actuatorId}
                      onChange={(event) => setActuatorId(event.target.value)}
                    >
                      {actuators
                        .filter((item) => item.actuator_type === "switch")
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    Datastream
                    <select
                      required
                      value={streamId}
                      onChange={(event) => setStreamId(event.target.value)}
                    >
                      {streams.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Judul
                  <input
                    required
                    value={widgetTitle}
                    onChange={(event) => setWidgetTitle(event.target.value)}
                  />
                </label>
                <div className="modal-actions">
                  <button
                    className="button"
                    type="button"
                    onClick={() => setShowAdd(false)}
                  >
                    Batal
                  </button>
                  <button className="button button--primary">
                    Simpan widget
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(event) => void createDashboard(event)}>
                <h2>Buat dashboard</h2>
                <label>
                  Nama
                  <input
                    required
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                  />
                </label>
                <div className="modal-actions">
                  <button
                    className="button"
                    type="button"
                    onClick={() => setShowAdd(false)}
                  >
                    Batal
                  </button>
                  <button className="button button--primary">Buat</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function AutomationsPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [rules, setRules] = useState<Automation[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [streams, setStreams] = useState<Datastream[]>([]);
  const [actuators, setActuators] = useState<Actuator[]>([]);
  const [streamKey, setStreamKey] = useState("");
  const [actuatorKey, setActuatorKey] = useState("");
  const [operator, setOperator] = useState(">");
  const [conditionValue, setConditionValue] = useState("");
  const [actionValue, setActionValue] = useState("true");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const [deviceResponse, ruleResponse] = await Promise.all([
        api.get("/devices"),
        api.get("/automations"),
      ]);
      setDevices(deviceResponse.data.data);
      setRules(ruleResponse.data.data);
      if (!deviceId && deviceResponse.data.data[0])
        setDeviceId(deviceResponse.data.data[0].id);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Gagal memuat automasi.",
      );
    } finally {
      setLoading(false);
    }
  }, [deviceId]);
  useEffect(() => {
    // Load persisted data after the selected device changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (!deviceId) return;
    Promise.all([
      api.get(`/devices/${deviceId}/datastreams`),
      api.get(`/devices/${deviceId}/actuators`),
    ])
      .then(([s, a]) => {
        setStreams(s.data.data);
        setActuators(a.data.data);
        if (!streamKey && s.data.data[0])
          setStreamKey(s.data.data[0].stream_key);
        if (!actuatorKey && a.data.data[0])
          setActuatorKey(a.data.data[0].actuator_key);
      })
      .catch((loadError: unknown) =>
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Gagal memuat datastream.",
        ),
      );
  }, [deviceId, streamKey, actuatorKey]);
  async function createRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const stream = streams.find((item) => item.stream_key === streamKey);
    const condition =
      stream?.data_type === "number" ? Number(conditionValue) : conditionValue;
    const action =
      actionValue === "true"
        ? true
        : actionValue === "false"
          ? false
          : Number.isNaN(Number(actionValue))
            ? actionValue
            : Number(actionValue);
    try {
      await api.post("/automations", {
        device_id: deviceId,
        name,
        condition_config: {
          datastream_key: streamKey,
          operator,
          value: condition,
        },
        action_config: { actuator_key: actuatorKey, value: action },
        enabled: true,
        cooldown_seconds: 60,
      });
      setName("");
      setConditionValue("");
      await load();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Gagal membuat rule.",
      );
    }
  }
  async function toggleRule(rule: Automation) {
    try {
      await api.patch(`/automations/${rule.id}`, { enabled: !rule.enabled });
      await load();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Gagal mengubah rule.",
      );
    }
  }
  async function deleteRule(rule: Automation) {
    if (!window.confirm(`Hapus rule "${rule.name}"?`)) return;
    try {
      await api.delete(`/automations/${rule.id}`);
      await load();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Gagal menghapus rule.",
      );
    }
  }
  if (loading) return <div className="loading-state">Memuat automasi...</div>;
  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            Dievaluasi backend saat telemetry diterima
          </span>
          <h1>Automations</h1>
        </div>
      </div>
      {!devices.length ? (
        <div className="empty-state">
          <Activity size={28} />
          <h2>Tambahkan perangkat lebih dulu</h2>
          <p>
            Rule automasi memerlukan datastream dan actuator pada perangkat
            Anda.
          </p>
        </div>
      ) : (
        <form
          className="rule-form"
          onSubmit={(event) => void createRule(event)}
        >
          <h2>Aturan baru</h2>
          <label>
            Nama
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Perangkat
            <select
              value={deviceId}
              onChange={(event) => setDeviceId(event.target.value)}
            >
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name}
                </option>
              ))}
            </select>
          </label>
          <div className="rule-condition">
            <label>
              Datastream
              <select
                value={streamKey}
                onChange={(event) => setStreamKey(event.target.value)}
              >
                {streams.map((stream) => (
                  <option key={stream.id} value={stream.stream_key}>
                    {stream.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kondisi
              <select
                value={operator}
                onChange={(event) => setOperator(event.target.value)}
              >
                {[">", ">=", "<", "<=", "==", "!="].map((op) => (
                  <option key={op}>{op}</option>
                ))}
              </select>
            </label>
            <label>
              Nilai
              <input
                required
                value={conditionValue}
                onChange={(event) => setConditionValue(event.target.value)}
              />
            </label>
          </div>
          <div className="rule-condition">
            <label>
              Aktuator
              <select
                value={actuatorKey}
                onChange={(event) => setActuatorKey(event.target.value)}
              >
                {actuators.map((actuator) => (
                  <option key={actuator.id} value={actuator.actuator_key}>
                    {actuator.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nilai aksi
              <input
                required
                value={actionValue}
                onChange={(event) => setActionValue(event.target.value)}
              />
            </label>
          </div>
          <button
            className="button button--primary"
            disabled={!streams.length || !actuators.length}
          >
            Simpan rule
          </button>
        </form>
      )}
      <section className="rules-list">
        {rules.map((rule) => (
          <article className="automation-row" key={rule.id}>
            <span className="automation-icon">
              <Activity size={20} />
            </span>
            <div>
              <strong>{rule.name}</strong>
              <small>
                {rule.condition_config.datastream_key}{" "}
                {rule.condition_config.operator}{" "}
                {String(rule.condition_config.value)} →{" "}
                {rule.action_config.actuator_key} ={" "}
                {String(rule.action_config.value)}
              </small>
            </div>
            <span
              className={`badge ${rule.enabled ? "badge--success" : "badge--muted"}`}
            >
              {rule.enabled ? "Aktif" : "Nonaktif"}
            </span>
            <button
              className="toggle"
              type="button"
              role="switch"
              aria-checked={rule.enabled}
              aria-label="Aktifkan automation"
              onClick={() => void toggleRule(rule)}
            >
              <span />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Hapus rule"
              onClick={() => void deleteRule(rule)}
            >
              <Trash2 size={16} />
            </button>
          </article>
        ))}
      </section>
      {!rules.length && (
        <div className="empty-inline">Belum ada rule automasi.</div>
      )}
    </>
  );
}

function localDateTimeInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function HistoryPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [from, setFrom] = useState(() =>
    localDateTimeInput(new Date(Date.now() - 24 * 60 * 60 * 1000)),
  );
  const [to, setTo] = useState(() => localDateTimeInput(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .get("/devices")
      .then((response) => {
        setDevices(response.data.data);
        if (response.data.data[0]) setDeviceId(response.data.data[0].id);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Gagal memuat perangkat."),
      )
      .finally(() => setLoading(false));
  }, []);
  const load = useCallback(async () => {
    if (!deviceId) {
      setRows([]);
      return;
    }

    setLoading(true);
    try {
      const response = await api.get(`/devices/${deviceId}/telemetry`, {
        params: {
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
          limit: 1000,
        },
      });
      setRows(response.data.data);
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Gagal memuat riwayat.",
      );
    } finally {
      setLoading(false);
    }
  }, [deviceId, from, to]);
  useEffect(() => {
    if (deviceId) {
      // Load persisted telemetry after the selected device or range changes.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void load();
    }
  }, [deviceId, load]);
  function exportCsv() {
    if (!rows.length) return;
    const columns = [
      "recorded_at",
      "stream_key",
      "numeric_value",
      "boolean_value",
      "string_value",
      "unit",
    ];
    const csv = [
      columns.join(","),
      ...rows.map((row) =>
        columns.map((key) => JSON.stringify(row[key] ?? "")).join(","),
      ),
    ].join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `telemetry-${deviceId}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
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
          <span className="eyebrow">Maksimal 1.000 baris per permintaan</span>
          <h1>History</h1>
        </div>
        <button
          className="button"
          type="button"
          disabled={!rows.length}
          onClick={exportCsv}
        >
          Export CSV
        </button>
      </div>
      <div className="toolbar history-filters">
        <label>
          Perangkat
          <select
            value={deviceId}
            onChange={(event) => setDeviceId(event.target.value)}
          >
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dari
          <input
            type="datetime-local"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          Sampai
          <input
            type="datetime-local"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <button
          className="button button--primary"
          type="button"
          onClick={() => void load()}
        >
          Terapkan
        </button>
      </div>
      <article className="panel">
        {loading ? (
          <div className="loading-state">Memuat riwayat...</div>
        ) : !rows.length ? (
          <div className="empty-inline">
            Tidak ada telemetry pada rentang waktu ini.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Waktu (lokal)</th>
                  <th>Datastream</th>
                  <th>Nilai</th>
                  <th>Unit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${String(row.id)}-${index}`}>
                    <td>
                      {new Date(String(row.recorded_at)).toLocaleString()}
                    </td>
                    <td>{String(row.name ?? row.stream_key)}</td>
                    <td>
                      {String(
                        row.numeric_value ??
                          row.boolean_value ??
                          row.string_value ??
                          "—",
                      )}
                    </td>
                    <td>{String(row.unit ?? "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </>
  );
}

export function SettingsPage() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    timezone: "UTC",
  });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api
      .get("/auth/me")
      .then((response) => setProfile(response.data.data))
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Gagal memuat profil."),
      )
      .finally(() => setLoading(false));
  }, []);
  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    try {
      const response = await api.patch("/auth/me", {
        name: profile.name,
        timezone: profile.timezone,
      });
      setProfile(response.data.data);
      await refresh();
      setMessage("Profil disimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan profil.");
    }
  }
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    try {
      await api.post("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Password berhasil diubah.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengubah password.");
    }
  }
  if (loading)
    return <div className="loading-state">Memuat pengaturan akun...</div>;
  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p className="muted-copy">Profil dan keamanan akun.</p>
        </div>
      </div>
      <form
        className="settings-form"
        onSubmit={(event) => void saveProfile(event)}
      >
        <h2>Profil</h2>
        <label>
          Nama
          <input
            required
            minLength={2}
            value={profile.name}
            onChange={(event) =>
              setProfile({ ...profile, name: event.target.value })
            }
          />
        </label>
        <label>
          Email
          <input type="email" value={profile.email} readOnly />
        </label>
        <label>
          Zona waktu
          <select
            value={profile.timezone}
            onChange={(event) =>
              setProfile({ ...profile, timezone: event.target.value })
            }
          >
            <option>Asia/Jakarta</option>
            <option>Asia/Makassar</option>
            <option>Asia/Jayapura</option>
            <option>UTC</option>
          </select>
        </label>
        <button className="button button--primary">Simpan profil</button>
      </form>
      <form
        className="settings-form settings-password"
        onSubmit={(event) => void changePassword(event)}
      >
        <h2>Ubah password</h2>
        <label>
          Password saat ini
          <input
            required
            type="password"
            minLength={8}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label>
          Password baru
          <input
            required
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        <button className="button button--primary">Ubah password</button>
      </form>
    </>
  );
}
