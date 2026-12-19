import { Activity, Boxes, Radio, Router } from "lucide-react";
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
import { Link } from "react-router-dom";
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
type Stream = {
  id: string;
  stream_key: string;
  name: string;
  unit: string | null;
  data_type: string;
};
type Reading = {
  datastream_id: string;
  stream_key: string;
  name: string;
  unit: string | null;
  numeric_value: number | null;
  boolean_value: boolean | null;
  string_value: string | null;
  recorded_at: string;
};
type HistoryPoint = {
  recorded_at: string;
  stream_key: string;
  numeric_value: number | null;
};

const colors = ["#5b67f1", "#20b486", "#e69b32", "#865fc8", "#e05c70"];

export default function OverviewPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [latest, setLatest] = useState<Reading[]>([]);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { socket } = useRealtime();

  const load = useCallback(async () => {
    try {
      setError("");
      const response = await api.get("/devices");
      const ownedDevices = response.data.data as Device[];
      setDevices(ownedDevices);
      const onlineDevice =
        ownedDevices.find((device) => device.status === "online") ??
        ownedDevices[0];
      if (!onlineDevice) {
        setStreams([]);
        setLatest([]);
        setHistory([]);
        return;
      }
      const [streamResponse, latestResponse, historyResponse] =
        await Promise.all([
          api.get(`/devices/${onlineDevice.id}/datastreams`),
          api.get(`/devices/${onlineDevice.id}/telemetry/latest`),
          api.get(`/devices/${onlineDevice.id}/telemetry?limit=100`),
        ]);
      setStreams(streamResponse.data.data as Stream[]);
      setLatest(latestResponse.data.data as Reading[]);
      setHistory(historyResponse.data.data as HistoryPoint[]);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Gagal memuat data perangkat.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Fetch account state when the overview mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (!socket) return;
    socket.on("telemetry:update", load);
    socket.on("device:status", load);
    socket.on("connect", load);
    return () => {
      socket.off("telemetry:update", load);
      socket.off("device:status", load);
      socket.off("connect", load);
    };
  }, [socket, load]);

  const numericStreams = streams.filter(
    (stream) => stream.data_type === "number",
  );
  const chartData = history
    .slice()
    .reverse()
    .reduce<Array<Record<string, string | number | null>>>((points, item) => {
      const time = new Date(item.recorded_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      let point = points[points.length - 1];
      if (!point || point.time !== time) {
        point = { time };
        points.push(point);
      }
      point[item.stream_key] = item.numeric_value;
      return points;
    }, []);

  if (loading)
    return (
      <div className="loading-state">Memuat data akun dan perangkat...</div>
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
          <span className="eyebrow">Data perangkat Anda</span>
          <h1>Overview</h1>
        </div>
        <Link className="button button--primary" to="/devices">
          Kelola perangkat
        </Link>
      </div>
      <section className="metric-grid" aria-label="Ringkasan">
        <Metric
          icon={<Boxes size={20} />}
          label="Total perangkat"
          value={devices.length}
          color="blue"
        />
        <Metric
          icon={<Radio size={20} />}
          label="Online"
          value={devices.filter((device) => device.status === "online").length}
          color="green"
        />
        <Metric
          icon={<Router size={20} />}
          label="Offline"
          value={devices.filter((device) => device.status === "offline").length}
          color="orange"
        />
        <Metric
          icon={<Activity size={20} />}
          label="Datastream"
          value={streams.length}
          color="purple"
        />
      </section>

      {devices.length === 0 ? (
        <div className="empty-state">
          <Router size={30} />
          <h2>Belum ada perangkat</h2>
          <p>Daftarkan ESP32 untuk mulai menerima telemetry real-time.</p>
          <Link className="button button--primary" to="/devices">
            Daftarkan perangkat
          </Link>
        </div>
      ) : (
        <>
          <section className="overview-grid">
            <article className="panel">
              <div className="panel__header">
                <div>
                  <small>
                    {devices.find((device) => device.status === "online")
                      ?.name ?? devices[0].name}
                  </small>
                  <h2>Telemetry numerik</h2>
                </div>
                <span className="badge badge--success">Dari perangkat</span>
              </div>
              {chartData.length && numericStreams.length ? (
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" />
                      <YAxis />
                      <Tooltip />
                      {numericStreams.map((stream, index) => (
                        <Line
                          key={stream.id}
                          type="monotone"
                          dataKey={stream.stream_key}
                          name={`${stream.name}${stream.unit ? ` (${stream.unit})` : ""}`}
                          stroke={colors[index % colors.length]}
                          strokeWidth={2}
                          dot={false}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="empty-inline">
                  Belum ada data numerik tersimpan untuk grafik.
                </div>
              )}
            </article>
            <article className="panel sensor-panel">
              <div className="panel__header">
                <h2>Nilai terbaru</h2>
              </div>
              {latest.length ? (
                latest.map((reading) => (
                  <div className="sensor-row" key={reading.datastream_id}>
                    <span className="sensor-icon">
                      <Activity size={18} />
                    </span>
                    <div>
                      <small>{reading.name}</small>
                      <strong>
                        {reading.numeric_value ??
                          reading.boolean_value?.toString() ??
                          reading.string_value ??
                          "—"}
                        {reading.unit ? ` ${reading.unit}` : ""}
                      </strong>
                    </div>
                    <time>
                      {new Date(reading.recorded_at).toLocaleTimeString()}
                    </time>
                  </div>
                ))
              ) : (
                <div className="empty-inline">Menunggu telemetry pertama.</div>
              )}
            </article>
          </section>
          <section className="panel">
            <div className="panel__header">
              <div>
                <small>Perangkat terdaftar</small>
                <h2>Perangkat</h2>
              </div>
            </div>
            <div className="device-table">
              {devices.map((device) => (
                <Link
                  className="device-table__row device-table__link"
                  key={device.id}
                  to={`/devices/${device.id}`}
                >
                  <span className="device-avatar">
                    <Router size={18} />
                  </span>
                  <div>
                    <strong>{device.name}</strong>
                    <small>{device.device_code}</small>
                  </div>
                  <span className="device-location">
                    {device.description || "—"}
                  </span>
                  <span
                    className={`badge ${device.status === "online" ? "badge--success" : "badge--muted"}`}
                  >
                    {device.status}
                  </span>
                  <small>
                    {device.last_seen
                      ? new Date(device.last_seen).toLocaleString()
                      : "Belum pernah terhubung"}
                  </small>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

function Metric({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <article className="metric-card">
      <span className={`metric-card__icon metric-card__icon--${color}`}>
        {icon}
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </article>
  );
}
