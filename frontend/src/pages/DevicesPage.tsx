import {
  Copy,
  KeyRound,
  Pencil,
  Plus,
  Router,
  Search,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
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

export default function DevicesPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState<"generic" | "smart_room">("generic");
  const [submitting, setSubmitting] = useState(false);
  const [provisionedCredential, setProvisionedCredential] = useState("");
  const [provisionedCode, setProvisionedCode] = useState("");
  const [presetMessage, setPresetMessage] = useState("");
  const { socket } = useRealtime();

  const loadDevices = useCallback(async () => {
    try {
      const response = await api.get("/devices");
      setDevices(response.data.data as Device[]);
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
  }, []);

  useEffect(() => {
    // Fetch owned devices after mounting the page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDevices();
  }, [loadDevices]);
  useEffect(() => {
    if (!socket) return;
    socket.on("device:status", loadDevices);
    socket.on("connect", loadDevices);
    return () => {
      socket.off("device:status", loadDevices);
      socket.off("connect", loadDevices);
    };
  }, [socket, loadDevices]);

  const filtered = devices.filter(
    (device) =>
      (status === "all" || device.status === status) &&
      `${device.name} ${device.device_code}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  async function createDevice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      if (editing) {
        await api.patch(`/devices/${editing.id}`, {
          name,
          description: description || undefined,
        });
      } else {
        const response = await api.post("/devices", {
          name,
          description: description || undefined,
          template,
        });
        setProvisionedCredential(response.data.data.credential as string);
        setProvisionedCode(response.data.data.device.device_code as string);
      }
      setShowForm(false);
      setEditing(null);
      setName("");
      setDescription("");
      setTemplate("generic");
      await loadDevices();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Gagal membuat perangkat.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function applySmartRoomPreset(device: Device) {
    if (
      !window.confirm(
        `Terapkan preset Smart Room ke ${device.name}? Item yang sudah ada tidak akan ditimpa.`,
      )
    )
      return;
    setError("");
    setPresetMessage("");
    try {
      const response = await api.post(
        `/devices/${device.id}/apply-smart-room-preset`,
      );
      const preset = response.data.data.preset as {
        datastreams: { created: string[]; existing: string[] };
        actuators: { created: string[]; existing: string[] };
      };
      setPresetMessage(
        `${device.name}: ${preset.datastreams.created.length} datastream dan ${preset.actuators.created.length} aktuator dibuat; item lama dipertahankan.`,
      );
      await loadDevices();
    } catch (applyError) {
      setError(
        applyError instanceof Error
          ? applyError.message
          : "Gagal menerapkan preset Smart Room.",
      );
    }
  }

  async function rotateCredential(device: Device) {
    if (
      !window.confirm(
        `Buat credential baru untuk ${device.name}? Credential lama akan langsung tidak berlaku.`,
      )
    )
      return;
    try {
      const response = await api.post(
        `/devices/${device.id}/rotate-credential`,
      );
      setProvisionedCredential(response.data.data.credential as string);
      setProvisionedCode(response.data.data.device.device_code as string);
    } catch (rotateError) {
      setError(
        rotateError instanceof Error
          ? rotateError.message
          : "Gagal mengganti credential.",
      );
    }
  }

  async function deleteDevice(device: Device) {
    if (!window.confirm(`Hapus ${device.name} dan riwayat perangkatnya?`))
      return;
    try {
      await api.delete(`/devices/${device.id}`);
      await loadDevices();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Gagal menghapus perangkat.",
      );
    }
  }

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {presetMessage && (
        <div className="success-banner" role="status">
          {presetMessage}
        </div>
      )}
      <div className="page-heading">
        <div>
          <span className="eyebrow">Perangkat milik akun Anda</span>
          <h1>My Devices</h1>
        </div>
        <button
          className="button button--primary"
          type="button"
          onClick={() => setShowForm(true)}
        >
          <Plus size={17} /> Daftarkan perangkat
        </button>
      </div>
      <div className="toolbar">
        <label className="search-box">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari perangkat"
          />
        </label>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter status"
        >
          <option value="all">Semua status</option>
          <option value="online">Online</option>
          <option value="offline">Offline</option>
        </select>
      </div>
      {loading ? (
        <div className="loading-state">Memuat perangkat...</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <Router size={28} />
          <h2>{devices.length ? "Tidak ada hasil" : "Belum ada perangkat"}</h2>
          <p>
            {devices.length
              ? "Ubah pencarian atau filter."
              : "Daftarkan ESP32 untuk memulai."}
          </p>
          {!devices.length && (
            <button
              className="button button--primary"
              onClick={() => setShowForm(true)}
              type="button"
            >
              Daftarkan perangkat
            </button>
          )}
        </div>
      ) : (
        <section className="device-grid">
          {filtered.map((device) => (
            <article className="device-card" key={device.id}>
              <div className="device-card__top">
                <span className="device-avatar">
                  <Router size={20} />
                </span>
                <div className="device-card__actions">
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Edit ${device.name}`}
                    onClick={() => {
                      setEditing(device);
                      setName(device.name);
                      setDescription(device.description ?? "");
                      setShowForm(true);
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Ganti credential ${device.name}`}
                    onClick={() => void rotateCredential(device)}
                  >
                    <KeyRound size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Hapus ${device.name}`}
                    onClick={() => void deleteDevice(device)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <Link to={`/devices/${device.id}`} className="device-card__link">
                <h2>{device.name}</h2>
                <small>{device.device_code}</small>
              </Link>
              <span
                className={`badge ${device.template === "smart_room" ? "badge--smart-room" : "badge--muted"}`}
              >
                {device.template === "smart_room" ? "Smart Room" : "Generik"}
              </span>
              <dl>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span
                      className={`badge ${device.status === "online" ? "badge--success" : "badge--muted"}`}
                    >
                      {device.status}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Deskripsi</dt>
                  <dd>{device.description || "—"}</dd>
                </div>
                <div>
                  <dt>Terakhir terlihat</dt>
                  <dd>
                    {device.last_seen
                      ? new Date(device.last_seen).toLocaleString()
                      : "Belum pernah"}
                  </dd>
                </div>
              </dl>
              <Link className="device-open-link" to={`/devices/${device.id}`}>
                Buka perangkat →
              </Link>
              {device.template === "generic" && (
                <button
                  className="button button--full apply-preset-button"
                  type="button"
                  onClick={() => void applySmartRoomPreset(device)}
                >
                  Terapkan preset Smart Room
                </button>
              )}
            </article>
          ))}
        </section>
      )}

      {showForm && (
        <div className="modal-backdrop" role="presentation">
          <form
            className="modal-card"
            onSubmit={(event) => void createDevice(event)}
          >
            <h2>{editing ? "Edit perangkat" : "Daftarkan perangkat"}</h2>
            {!editing && (
              <p>
                Credential hanya akan ditampilkan satu kali setelah perangkat
                dibuat.
              </p>
            )}
            <label>
              Nama perangkat
              <input
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label>
              Deskripsi / lokasi
              <input
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            {!editing && (
              <label>
                Template perangkat
                <select
                  value={template}
                  onChange={(event) =>
                    setTemplate(event.target.value as "generic" | "smart_room")
                  }
                >
                  <option value="generic">Generik</option>
                  <option value="smart_room">Smart Room</option>
                </select>
              </label>
            )}
            <div className="modal-actions">
              <button
                className="button"
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditing(null);
                }}
              >
                Batal
              </button>
              <button className="button button--primary" disabled={submitting}>
                {submitting
                  ? "Menyimpan..."
                  : editing
                    ? "Simpan perubahan"
                    : "Buat perangkat"}
              </button>
            </div>
          </form>
        </div>
      )}

      {provisionedCredential && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal-card">
            <h2>Simpan credential perangkat</h2>
            <p>
              Device code: <strong>{provisionedCode}</strong>. Credential ini
              tidak dapat dilihat lagi.
            </p>
            <code className="credential-box">{provisionedCredential}</code>
            <div className="modal-actions">
              <button
                className="button"
                type="button"
                onClick={() =>
                  void navigator.clipboard.writeText(provisionedCredential)
                }
              >
                <Copy size={16} /> Salin
              </button>
              <button
                className="button button--primary"
                type="button"
                onClick={() => {
                  setProvisionedCredential("");
                  setProvisionedCode("");
                }}
              >
                Saya sudah menyimpan
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
