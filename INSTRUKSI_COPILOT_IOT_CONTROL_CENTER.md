# INSTRUKSI PEMBANGUNAN IOT CONTROL CENTER

> Dokumen spesifikasi dan instruksi kerja untuk GitHub Copilot Agent di Visual Studio Code.
>
> **Tujuan:** membangun platform IoT mandiri berbasis web seperti Blynk, dengan proyek Smart Room sebagai perangkat pertama. Aplikasi harus dapat dikembangkan untuk banyak pengguna, banyak perangkat ESP32, berbagai sensor, dan aktuator.
>
> **Aturan utama untuk Copilot Agent:** baca seluruh dokumen ini sebelum mengubah kode. Kerjakan proyek secara bertahap, jalankan pemeriksaan setelah setiap tahap, jangan menghapus pekerjaan yang sudah benar, dan jangan mengklaim fitur selesai sebelum benar-benar diuji.

---

# 1. PERAN DAN TUJUAN AGENT

Bertindaklah sebagai senior full-stack engineer, IoT engineer, database designer, dan UI/UX engineer. Bangun aplikasi yang benar-benar dapat dijalankan, bukan sekadar mockup atau contoh kode.

Nama proyek sementara: **IoT Control Center (ICC)**.

Bangun platform web yang menyediakan:

1. Registrasi, login, dan logout pengguna.
2. Manajemen perangkat ESP32.
3. Provisioning/kredensial perangkat yang aman.
4. Definisi datastream untuk berbagai jenis sensor.
5. Monitoring data sensor secara realtime.
6. Pengendalian aktuator dari web.
7. Konfirmasi bahwa perintah benar-benar dijalankan perangkat.
8. Penyimpanan riwayat telemetry dan command.
9. Grafik dan filter riwayat data.
10. Dashboard pengguna yang dapat dikonfigurasi dengan widget.
11. Automation berbasis kondisi sensor dan aksi aktuator.
12. Status online/offline perangkat.
13. Pengaturan akun dan keamanan.
14. Dokumentasi instalasi, konfigurasi, penggunaan, dan deployment.

Aplikasi harus bersifat **generik**. Jangan membuat struktur yang hanya mengenal DHT22, LED, atau Smart Room. Sensor dan aktuator harus didefinisikan sebagai datastream dan actuator milik perangkat. Smart Room hanya menjadi contoh perangkat pertama.

## 1.1 Prinsip pengerjaan

- Implementasikan fitur secara end-to-end: UI, API, database, komunikasi, validasi, dan error handling.
- Gunakan TypeScript untuk frontend dan backend agar kontrak data konsisten.
- Gunakan versi stabil dan saling kompatibel dari setiap dependency. Jangan menebak API library; periksa dokumentasi atau tipe paket yang terpasang.
- Jangan menyimpan secret, password, token, atau private key di source code, frontend, Git, maupun dokumentasi publik.
- Jangan menaruh kredensial MQTT di browser.
- Jangan membuat endpoint publik yang dapat mengendalikan perangkat tanpa autentikasi dan otorisasi.
- Jangan menandai command berhasil hanya karena publish MQTT berhasil. Command berhasil setelah perangkat mengirim acknowledgment yang valid.
- Gunakan UTC untuk penyimpanan timestamp; tampilkan waktu sesuai zona waktu browser.
- Buat UI responsif untuk desktop, tablet, dan mobile.
- Semua tombol dan kontrol harus berfungsi. Hindari tombol dekoratif tanpa aksi.
- Sediakan loading, empty, success, dan error state.
- Gunakan data simulasi hanya pada mode development/demo yang jelas ditandai. Jangan mencampur data simulasi dengan data produksi.
- Jangan mengubah atau menghapus file pengguna yang tidak terkait.

---

# 2. STACK TEKNOLOGI

Gunakan stack berikut kecuali ada kendala teknis nyata. Jika perlu mengubahnya, jelaskan alasan dan dampaknya sebelum perubahan besar.

## 2.1 Frontend

- React + Vite.
- TypeScript.
- React Router.
- Tailwind CSS.
- Lucide React untuk ikon.
- TanStack Query untuk server state dan caching API.
- React Hook Form + Zod untuk form dan validasi.
- Recharts untuk grafik.
- Socket.IO Client untuk realtime event.
- Axios atau fetch wrapper terpusat untuk REST API.

## 2.2 Backend

- Node.js LTS.
- TypeScript.
- Express.js.
- PostgreSQL.
- `pg` atau ORM yang matang. Pilih satu pendekatan dan gunakan konsisten. Rekomendasi: Prisma untuk schema/migration dan query, atau `pg` jika ingin SQL eksplisit. Jangan mencampur dua pendekatan tanpa alasan.
- MQTT.js sebagai MQTT client backend.
- Socket.IO untuk mengirim event ke frontend.
- Zod untuk validasi request dan payload.
- bcrypt atau Argon2 untuk password hashing.
- JWT dengan strategi aman atau session cookie HttpOnly. Utamakan cookie HttpOnly, Secure di production, SameSite yang sesuai, dan proteksi CSRF bila menggunakan cookie.
- Helmet, CORS allowlist, rate limiting, dan logging terstruktur.

## 2.3 IoT dan infrastruktur

- ESP32 diprogram dengan Arduino IDE / PlatformIO.
- `WiFi.h`, `PubSubClient` atau MQTT client ESP32 yang sesuai, dan ArduinoJson.
- Eclipse Mosquitto sebagai MQTT broker.
- Docker Compose untuk lingkungan development lokal: PostgreSQL dan Mosquitto. Backend/frontend boleh dijalankan lokal dengan npm.
- MQTT TLS dan HTTPS untuk production.

## 2.4 Library tambahan

Gunakan hanya jika diperlukan. Hindari dependency berlebihan. Pastikan setiap dependency memiliki tujuan yang jelas.

---

# 3. ARSITEKTUR SISTEM

Gunakan alur berikut.

```text
Browser (React)
    | HTTPS REST API
    | WebSocket / Socket.IO
    v
Backend (Node.js + Express)
    |             |
    | SQL         | MQTT publish / subscribe
    v             v
PostgreSQL     Mosquitto MQTT Broker
                   ^       |
                   |       |
                MQTT over TLS
                   |
                 ESP32
              /          \
          Sensors       Actuators
```

## 3.1 Tanggung jawab komponen

### Frontend

- Menampilkan halaman dan komponen dashboard.
- Mengirim request ke REST API.
- Menerima event realtime dari Socket.IO.
- Tidak terhubung langsung ke MQTT broker pada versi awal.
- Tidak menyimpan secret perangkat.
- Menampilkan status command: queued, sent, acknowledged, failed, atau timed out.

### Backend

- Authentication dan authorization.
- Validasi seluruh input.
- Memeriksa kepemilikan perangkat.
- Mengelola device credentials.
- Menerima telemetry dan status dari MQTT.
- Menyimpan telemetry ke PostgreSQL.
- Menerbitkan command ke MQTT.
- Memproses acknowledgment perangkat.
- Mengirim event realtime hanya kepada user yang berhak.
- Menjalankan automation di server.
- Menentukan status online/offline berdasarkan heartbeat/availability.

### MQTT Broker

- Meneruskan pesan berdasarkan topic.
- Menggunakan autentikasi dan ACL.
- Tidak menjadi database utama riwayat sensor.
- Tidak dapat diakses anonim pada production.

### PostgreSQL

- Menyimpan pengguna, perangkat, datastream, telemetry, actuator, command, dashboard, widget, dan automation.
- Menjaga relasi, constraint, index, dan isolasi data antar pengguna.

### ESP32

- Terhubung ke Wi-Fi.
- Terhubung ke MQTT broker.
- Publish telemetry.
- Subscribe command.
- Menjalankan aktuator.
- Publish acknowledgment/state.
- Publish availability dan menggunakan MQTT Last Will.
- Melakukan reconnect dengan jeda bertahap.

---

# 4. STRUKTUR REPOSITORY

Buat struktur monorepo berikut. Sesuaikan nama file bila diperlukan, tetapi pertahankan pemisahan tanggung jawab.

```text
iot-control-center/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── layout/
│   │   │   ├── common/
│   │   │   ├── dashboard/
│   │   │   ├── devices/
│   │   │   ├── widgets/
│   │   │   └── forms/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── devices/
│   │   │   ├── datastreams/
│   │   │   ├── telemetry/
│   │   │   ├── actuators/
│   │   │   ├── commands/
│   │   │   ├── dashboards/
│   │   │   ├── automations/
│   │   │   └── settings/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── services/
│   │   ├── types/
│   │   ├── styles/
│   │   └── main.tsx
│   ├── package.json
│   └── vite.config.ts
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── db/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── devices/
│   │   │   ├── datastreams/
│   │   │   ├── telemetry/
│   │   │   ├── actuators/
│   │   │   ├── commands/
│   │   │   ├── dashboards/
│   │   │   ├── automations/
│   │   │   └── health/
│   │   ├── mqtt/
│   │   ├── sockets/
│   │   ├── jobs/
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── prisma/                 # jika Prisma dipilih
│   ├── tests/
│   └── package.json
├── firmware/
│   └── esp32-smart-room/
│       ├── src/
│       ├── platformio.ini       # jika PlatformIO digunakan
│       └── README.md
├── infrastructure/
│   ├── mosquitto/
│   │   ├── config/
│   │   └── README.md
│   └── docker-compose.yml
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── MQTT.md
│   ├── FIRMWARE.md
│   ├── SECURITY.md
│   └── DEPLOYMENT.md
├── .env.example
├── .gitignore
├── package.json              # root scripts/workspaces jika dipakai
└── README.md
```

Tambahkan file dan folder seperlunya. Jangan membuat satu file raksasa yang memuat seluruh logika aplikasi.

---

# 5. DESAIN UI/UX DAN HALAMAN

## 5.1 Arah visual

Buat tampilan modern, rapi, profesional, dan mudah dibaca. Inspirasi visual: dashboard SaaS/IoT modern, bukan menyalin merek atau aset Blynk.

Ketentuan:

- Sidebar kiri pada desktop.
- Sidebar menjadi drawer/menu ringkas pada mobile.
- Topbar berisi breadcrumb, status koneksi, notifikasi, dan profil pengguna.
- Area konten memiliki lebar dan spacing konsisten.
- Gunakan kartu dengan hierarchy visual jelas.
- Gunakan warna status konsisten: hijau untuk online/success, merah untuk error/offline, kuning untuk pending/warning, abu-abu untuk inactive.
- Sediakan light/dark theme jika tidak menghambat MVP; jika terlalu besar, prioritaskan satu tema yang konsisten.
- Hindari animasi berlebihan.
- Semua komponen harus memiliki focus state dan aksesibilitas dasar.
- Gunakan ikon Lucide, bukan emoji sebagai ikon antarmuka.

## 5.2 Navigasi

Sidebar:

1. Overview / Dashboard
2. My Devices
3. Dashboards
4. Automations
5. History / Analytics
6. Settings

Bagian bawah sidebar: dokumentasi/help dan profil pengguna.

## 5.3 Halaman wajib

### A. Login

- Email dan password.
- Validasi form.
- Tampilkan/sembunyikan password.
- Error message yang jelas.
- Link ke Register.
- Loading state.
- Redirect ke Dashboard jika berhasil.

### B. Register

- Nama, email, password, konfirmasi password.
- Validasi email dan kekuatan password.
- Pesan error yang aman dan jelas.
- Jangan mengungkap apakah email sudah terdaftar secara berlebihan jika berisiko enumerasi akun.

### C. Dashboard / Overview

Tampilkan:

- Total perangkat.
- Perangkat online.
- Perangkat offline.
- Jumlah datastream aktif.
- Kartu nilai sensor terbaru.
- Grafik telemetry.
- Aktivitas command terbaru.
- Daftar perangkat.
- Empty state saat belum ada perangkat.

Data harus berasal dari API. Untuk mode demo, tampilkan label “Demo Data”.

### D. My Devices

- Daftar perangkat dalam card atau table.
- Search dan filter status.
- Tambah perangkat.
- Edit nama/deskripsi.
- Hapus perangkat dengan dialog konfirmasi.
- Detail perangkat.
- Status online/offline dan last seen.
- Proses provisioning perangkat.

Saat membuat perangkat, backend menghasilkan device ID dan credential/token sekali tampil. Simpan hash token di database dan berikan token mentah hanya pada saat provisioning. Jangan tampilkan kembali token mentah setelah modal ditutup.

### E. Device Detail

Tab atau bagian:

- Overview.
- Datastreams.
- Actuators.
- Telemetry.
- Commands.
- Device settings.

Tampilkan koneksi, last seen, data sensor, status aktuator, dan aktivitas terakhir.

### F. Monitoring

- Kartu sensor dengan nilai dan unit.
- Timestamp pembaruan terakhir.
- Status stale bila data sudah terlalu lama.
- Grafik realtime.
- Filter datastream dan rentang waktu.
- Jangan menganggap nilai lama sebagai nilai realtime.

### G. Controls

- Daftar aktuator.
- Switch/button sesuai tipe aktuator.
- Loading selama command pending.
- Tampilkan hasil acknowledgment.
- Nonaktifkan kontrol jika perangkat offline atau command belum selesai, sesuai kebijakan yang ditentukan.
- Untuk aktuator berisiko, sediakan konfirmasi sebelum eksekusi.

### H. History / Analytics

- Filter perangkat.
- Filter datastream.
- Rentang waktu.
- Grafik line.
- Tabel data dengan pagination.
- Export CSV dengan validasi dan batas data.
- Tampilkan empty state dan error state.

### I. Dashboards

- Daftar dashboard pengguna.
- Buat, ubah nama, dan hapus dashboard.
- MVP: dashboard default dan widget yang bisa ditambahkan/dihapus serta diatur posisinya secara sederhana.
- Fase lanjutan: drag-and-drop layout.
- Widget minimum: Value, Gauge, Line Chart, Switch, Status Indicator.
- Simpan konfigurasi widget di database.
- Validasi bahwa datastream/actuator widget dimiliki oleh pengguna yang sama.

### J. Automations

- Daftar automation.
- Buat/edit/nonaktifkan/hapus aturan.
- MVP mendukung satu kondisi dan satu aksi.
- Contoh: temperature > 30 maka fan ON.
- Contoh: temperature <= 27 maka fan OFF.
- Jalankan rule di backend, bukan browser.
- Tambahkan cooldown/debounce dan catat eksekusi agar tidak mengirim command berulang tanpa batas.
- Validasi tipe data, operator, unit, device, datastream, dan actuator.

### K. Settings

- Profil.
- Ubah nama.
- Ubah password.
- Pengaturan zona waktu tampilan.
- Informasi keamanan sesi.

---

# 6. DESAIN DATABASE

Gunakan UUID untuk entitas utama dan timestamp `TIMESTAMPTZ`. Simpan waktu UTC.

Database harus menerapkan kepemilikan data. Semua query perangkat, datastream, telemetry, actuator, dashboard, widget, command, dan automation harus dibatasi berdasarkan user pemilik perangkat atau dashboard. Jangan hanya mengandalkan filter di frontend.

## 6.1 Tabel dan relasi

Buat tabel berikut:

### users

- `id UUID PRIMARY KEY`
- `name VARCHAR(100) NOT NULL`
- `email VARCHAR(255) UNIQUE NOT NULL`
- `password_hash TEXT NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### devices

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL REFERENCES users(id)`
- `device_code VARCHAR(64) UNIQUE NOT NULL`
- `name VARCHAR(120) NOT NULL`
- `description TEXT NULL`
- `credential_hash TEXT NOT NULL`
- `status VARCHAR(20) NOT NULL DEFAULT 'offline'`
- `last_seen TIMESTAMPTZ NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### datastreams

- `id UUID PRIMARY KEY`
- `device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
- `stream_key VARCHAR(64) NOT NULL`
- `name VARCHAR(120) NOT NULL`
- `data_type VARCHAR(20) NOT NULL` (number, boolean, string)
- `unit VARCHAR(24) NULL`
- `min_value DOUBLE PRECISION NULL`
- `max_value DOUBLE PRECISION NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- UNIQUE (`device_id`, `stream_key`)

### telemetry

- `id BIGSERIAL PRIMARY KEY`
- `device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
- `datastream_id UUID NOT NULL REFERENCES datastreams(id) ON DELETE CASCADE`
- `numeric_value DOUBLE PRECISION NULL`
- `boolean_value BOOLEAN NULL`
- `string_value TEXT NULL`
- `recorded_at TIMESTAMPTZ NOT NULL`
- `received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `message_id VARCHAR(100) NULL`

Tambahkan constraint agar hanya satu kolom value yang terisi sesuai tipe datastream, atau gunakan model value yang konsisten dengan tipe data. Buat deduplication berdasarkan `device_id` dan `message_id` bila message_id tersedia. Tambahkan index pada `(datastream_id, recorded_at DESC)` dan `(device_id, received_at DESC)`.

### actuators

- `id UUID PRIMARY KEY`
- `device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
- `actuator_key VARCHAR(64) NOT NULL`
- `name VARCHAR(120) NOT NULL`
- `actuator_type VARCHAR(24) NOT NULL` (switch, button, slider)
- `state JSONB NOT NULL DEFAULT '{}'`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- UNIQUE (`device_id`, `actuator_key`)

### commands

- `id UUID PRIMARY KEY`
- `device_id UUID NOT NULL REFERENCES devices(id)`
- `actuator_id UUID NOT NULL REFERENCES actuators(id)`
- `requested_by UUID NULL REFERENCES users(id)`
- `payload JSONB NOT NULL`
- `status VARCHAR(24) NOT NULL` (queued, published, acknowledged, failed, timed_out)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `published_at TIMESTAMPTZ NULL`
- `acknowledged_at TIMESTAMPTZ NULL`
- `error_message TEXT NULL`

Tambahkan index untuk status dan waktu. Terapkan timeout command melalui job/service backend.

### dashboards

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `name VARCHAR(120) NOT NULL`
- `is_default BOOLEAN NOT NULL DEFAULT FALSE`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### widgets

- `id UUID PRIMARY KEY`
- `dashboard_id UUID NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE`
- `datastream_id UUID NULL REFERENCES datastreams(id) ON DELETE SET NULL`
- `actuator_id UUID NULL REFERENCES actuators(id) ON DELETE SET NULL`
- `widget_type VARCHAR(32) NOT NULL`
- `title VARCHAR(120) NOT NULL`
- `layout JSONB NOT NULL DEFAULT '{}'`
- `config JSONB NOT NULL DEFAULT '{}'`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### automation_rules

- `id UUID PRIMARY KEY`
- `device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `name VARCHAR(120) NOT NULL`
- `condition_config JSONB NOT NULL`
- `action_config JSONB NOT NULL`
- `enabled BOOLEAN NOT NULL DEFAULT TRUE`
- `cooldown_seconds INTEGER NOT NULL DEFAULT 60`
- `last_triggered_at TIMESTAMPTZ NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### automation_executions

- `id UUID PRIMARY KEY`
- `rule_id UUID NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE`
- `command_id UUID NULL REFERENCES commands(id) ON DELETE SET NULL`
- `result VARCHAR(24) NOT NULL`
- `details JSONB NOT NULL DEFAULT '{}'`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

## 6.2 Database requirements

- Buat migration yang dapat dijalankan berulang melalui migration tool.
- Jangan mengandalkan file SQL manual tanpa versioning.
- Buat seed development untuk user demo, device Smart Room, datastream temperature/humidity, actuator led/fan, dan telemetry simulasi.
- Password demo harus ditulis jelas sebagai development-only dan tidak digunakan production.
- Buat index untuk semua foreign key yang sering dipakai dan query telemetry.
- Gunakan transaksi untuk operasi yang mengubah beberapa tabel.
- Terapkan cascade behavior dengan hati-hati.
- Hindari menghapus riwayat penting tanpa konfirmasi atau kebijakan retensi.
- Tambahkan pagination untuk query telemetry dan command.
- Siapkan strategi retensi/partitioning sebagai pengembangan, jangan mengimplementasikan kompleksitas berlebihan pada MVP.

---

# 7. KONTRAK MQTT

Gunakan prefix topic konsisten:

```text
iot/v1/devices/{device_code}/telemetry
iot/v1/devices/{device_code}/commands
iot/v1/devices/{device_code}/state
iot/v1/devices/{device_code}/availability
```

Contoh `device_code`: `ESP32-001`.

## 7.1 Telemetry ESP32 -> Backend

Topic:

```text
iot/v1/devices/ESP32-001/telemetry
```

Payload:

```json
{
  "message_id": "unique-message-id",
  "schema_version": 1,
  "timestamp": "2026-12-09T06:00:00.000Z",
  "values": {
    "temperature": 29.5,
    "humidity": 72
  }
}
```

Backend harus:

1. Memastikan topic cocok dengan device yang terautentikasi.
2. Memvalidasi schema_version, message_id, timestamp, key, tipe, dan rentang nilai.
3. Menolak payload tidak valid dan mencatat log aman.
4. Menyimpan setiap value ke datastream yang sesuai.
5. Memperbarui `last_seen`.
6. Mengirim event Socket.IO kepada pemilik perangkat.
7. Menjalankan pemeriksaan automation setelah data tervalidasi.

Jangan percaya `device_code` di payload saja. Identitas perangkat ditentukan dari autentikasi koneksi/topic dan credential broker/backend.

## 7.2 Command Backend -> ESP32

Topic:

```text
iot/v1/devices/ESP32-001/commands
```

Payload:

```json
{
  "command_id": "uuid-command-id",
  "schema_version": 1,
  "actuator": "led",
  "value": true,
  "issued_at": "2026-12-09T06:00:00.000Z",
  "expires_at": "2026-12-09T06:00:30.000Z"
}
```

ESP32 harus memeriksa command ID, schema version, actuator yang dikenal, tipe value, dan masa berlaku command. Jangan mengeksekusi command yang sudah kedaluwarsa.

## 7.3 Acknowledgment ESP32 -> Backend

Topic:

```text
iot/v1/devices/ESP32-001/state
```

Payload:

```json
{
  "command_id": "uuid-command-id",
  "schema_version": 1,
  "actuator": "led",
  "value": true,
  "success": true,
  "timestamp": "2026-12-09T06:00:01.000Z"
}
```

Backend hanya mengubah status command menjadi `acknowledged` jika command ID cocok, perangkat benar, dan acknowledgment valid. Jika gagal, simpan error yang aman.

## 7.4 Availability

Topic:

```text
iot/v1/devices/ESP32-001/availability
```

Payload online:

```json
{"status":"online","timestamp":"2026-12-09T06:00:00.000Z"}
```

Payload offline:

```json
{"status":"offline","timestamp":"2026-12-09T06:00:00.000Z"}
```

Gunakan MQTT Last Will and Testament untuk mengirim status offline jika koneksi terputus mendadak. Backend juga harus memiliki heartbeat/timeout sebagai fallback.

## 7.5 QoS dan retained message

- Telemetry: QoS 0 atau 1 sesuai kebutuhan; pilih dan dokumentasikan.
- Commands: QoS 1, dengan command ID, expiry, dan acknowledgment karena QoS 1 dapat menghasilkan duplikasi.
- State: QoS 1.
- Availability: QoS 1 dan retained sesuai rancangan.
- Jangan retain command kontrol yang dapat menyebabkan aktuator menjalankan perintah lama setelah reconnect.
- Jangan menganggap QoS 1 berarti command pasti dieksekusi tepat satu kali. Firmware harus idempotent terhadap command ID.

## 7.6 ACL MQTT

Buat ACL per perangkat:

- Perangkat hanya boleh publish telemetry, state, availability miliknya.
- Perangkat hanya boleh subscribe commands miliknya.
- Backend boleh subscribe telemetry/state/availability dan publish commands sesuai otorisasi.
- Browser tidak diberi username/password MQTT.
- Anonymous access dinonaktifkan.
- Production menggunakan TLS.

Untuk development lokal, dokumentasikan credential development dan jangan gunakan credential itu di production.

---

# 8. REST API SPECIFICATION

Semua endpoint menggunakan prefix `/api/v1`.

Gunakan format response konsisten.

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request tidak valid",
    "details": []
  }
}
```

Jangan mengirim stack trace atau detail secret ke client.

## 8.1 Auth

| Method | Endpoint | Fungsi |
|---|---|---|
| POST | `/auth/register` | Register |
| POST | `/auth/login` | Login |
| POST | `/auth/logout` | Logout |
| GET | `/auth/me` | Profil sesi aktif |
| PATCH | `/auth/me` | Ubah profil |
| POST | `/auth/change-password` | Ubah password |

## 8.2 Devices

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/devices` | Daftar perangkat user |
| POST | `/devices` | Buat/provision perangkat |
| GET | `/devices/:deviceId` | Detail perangkat |
| PATCH | `/devices/:deviceId` | Ubah nama/deskripsi |
| DELETE | `/devices/:deviceId` | Hapus perangkat |
| POST | `/devices/:deviceId/rotate-credential` | Rotasi credential |

Credential mentah hanya tampil satu kali pada proses provisioning/rotasi. Simpan hash di database.

## 8.3 Datastreams

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/devices/:deviceId/datastreams` | Daftar datastream |
| POST | `/devices/:deviceId/datastreams` | Buat datastream |
| PATCH | `/datastreams/:id` | Ubah metadata |
| DELETE | `/datastreams/:id` | Hapus datastream |

## 8.4 Telemetry

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/devices/:deviceId/telemetry/latest` | Nilai terbaru |
| GET | `/devices/:deviceId/telemetry` | Riwayat dengan filter |
| GET | `/datastreams/:id/telemetry` | Riwayat satu datastream |

Query parameter yang didukung:

- `from`: ISO timestamp.
- `to`: ISO timestamp.
- `limit`: batas data dengan maksimum yang ditentukan server.
- `cursor`: pagination cursor bila digunakan.

Validasi bahwa datastream dimiliki oleh user yang sedang login.

## 8.5 Actuators dan Commands

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/devices/:deviceId/actuators` | Daftar aktuator |
| POST | `/devices/:deviceId/actuators` | Daftarkan aktuator |
| PATCH | `/actuators/:id` | Ubah metadata |
| POST | `/devices/:deviceId/commands` | Kirim command |
| GET | `/devices/:deviceId/commands` | Riwayat command |
| GET | `/commands/:commandId` | Status satu command |

POST command menerima actuator key dan value. Backend membuat command ID, menyimpan status queued, publish MQTT, memperbarui status published, lalu menunggu acknowledgment atau timeout.

## 8.6 Dashboards dan Widgets

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/dashboards` | Daftar dashboard |
| POST | `/dashboards` | Buat dashboard |
| GET | `/dashboards/:id` | Detail dashboard dan widgets |
| PATCH | `/dashboards/:id` | Ubah dashboard |
| DELETE | `/dashboards/:id` | Hapus dashboard |
| POST | `/dashboards/:id/widgets` | Tambah widget |
| PATCH | `/widgets/:id` | Ubah widget/layout |
| DELETE | `/widgets/:id` | Hapus widget |

## 8.7 Automations

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/automations` | Daftar rules |
| POST | `/automations` | Buat rule |
| GET | `/automations/:id` | Detail rule |
| PATCH | `/automations/:id` | Ubah rule/enable |
| DELETE | `/automations/:id` | Hapus rule |
| GET | `/automations/:id/executions` | Riwayat eksekusi |

## 8.8 Health

- `GET /health`: status aplikasi.
- `GET /ready`: kesiapan database dan broker.

Jangan bocorkan detail internal sensitif pada endpoint health publik.

---

# 9. SOCKET.IO EVENTS

Socket.IO hanya digunakan untuk event realtime dari backend ke frontend. REST tetap menjadi sumber utama untuk mengambil data awal dan melakukan perubahan.

Event minimum:

- `device:status` — status online/offline.
- `telemetry:update` — data sensor baru.
- `actuator:state` — status aktuator berubah.
- `command:update` — status command berubah.
- `automation:execution` — automation berjalan.

Ketentuan:

- Setelah login, socket diautentikasi.
- Server memasukkan socket ke room berdasarkan user yang terautentikasi, bukan room ID yang bebas diminta client.
- Setiap event diperiksa kepemilikan resource sebelum dikirim.
- Tangani reconnect dan duplicate event.
- Frontend harus melakukan refetch bila reconnect setelah terputus agar data tidak tertinggal.
- Jangan mengirim secret atau credential melalui socket.

---

# 10. FIRMWARE ESP32 SMART ROOM

Buat firmware awal untuk ESP32 dengan konfigurasi yang mudah diganti.

## 10.1 Hardware awal

- ESP32 DevKit.
- DHT22 untuk suhu dan kelembapan.
- LED sebagai simulasi lampu.
- Relay module untuk simulasi kendali kipas/perangkat.

Jangan mengasumsikan pin tanpa dokumentasi. Gunakan konfigurasi pin di bagian atas file dan dokumentasikan wiring. Pastikan level tegangan sensor sesuai board. Untuk beban AC, jangan menghubungkan langsung ke breadboard atau pin ESP32; pengujian awal gunakan LED/tegangan rendah dan relay yang terisolasi dengan penanganan keselamatan yang benar.

## 10.2 Firmware harus memiliki

1. Konfigurasi Wi-Fi.
2. Konfigurasi MQTT broker dan credential.
3. Reconnect Wi-Fi dan MQTT dengan exponential backoff.
4. Publish availability online/offline.
5. Last Will.
6. Membaca DHT22 dengan interval wajar, bukan setiap loop tanpa jeda.
7. Validasi pembacaan sensor (misalnya NaN/error).
8. Publish telemetry JSON.
9. Subscribe commands topic.
10. Parse JSON command.
11. Validasi command ID, actuator key, tipe value, dan expiry.
12. Idempotency: jangan menjalankan ulang command ID yang sudah diproses.
13. Mengubah output LED/relay.
14. Publish acknowledgment/state.
15. Reconnect tanpa memblokir proses secara berlebihan.
16. Logging serial yang tidak membocorkan password/token.

## 10.3 Contoh datastream Smart Room

- `temperature`: number, unit `°C`.
- `humidity`: number, unit `%`.

## 10.4 Contoh actuator Smart Room

- `led`: switch.
- `fan`: switch.

Firmware harus menggunakan topic sesuai device code yang dikonfigurasi saat provisioning. Jangan menulis credential production langsung ke source yang di-commit.

Buat `firmware/esp32-smart-room/README.md` yang memuat wiring, library Arduino, konfigurasi, cara upload, cara melihat Serial Monitor, dan troubleshooting.

---

# 11. AUTOMATION ENGINE

Automation diproses di backend.

## 11.1 Format rule MVP

Contoh condition:

```json
{
  "datastream_key": "temperature",
  "operator": ">",
  "value": 30
}
```

Contoh action:

```json
{
  "actuator_key": "fan",
  "value": true
}
```

## 11.2 Ketentuan engine

- Jalankan setelah telemetry lolos validasi dan tersimpan.
- Pastikan rule aktif.
- Pastikan datastream dan actuator berasal dari device yang sama dan dimiliki user.
- Dukung operator MVP: `>`, `>=`, `<`, `<=`, `==`, `!=` sesuai tipe data.
- Validasi value terhadap tipe datastream.
- Gunakan cooldown dan anti-loop.
- Catat setiap evaluasi yang memicu aksi.
- Buat command melalui service command yang sama dengan kontrol manual.
- Jangan membuat automation yang mengirim command tanpa batas pada setiap telemetry.
- Tangani kondisi sensor stale/offline.

Fitur lanjutan seperti AND/OR multi-condition, schedule, hysteresis, dan rule chaining dapat ditunda.

---

# 12. KEAMANAN DAN PRIVASI

Implementasikan keamanan sebagai bagian dari MVP, bukan setelah aplikasi selesai.

1. Password di-hash dengan bcrypt/Argon2. Tidak pernah disimpan plain text.
2. Gunakan session cookie HttpOnly/Secure/SameSite atau JWT dengan strategi penyimpanan yang aman. Hindari menyimpan token akses jangka panjang di localStorage.
3. Terapkan authorization di backend untuk setiap resource.
4. Cegah IDOR: mengganti UUID di URL tidak boleh memberi akses ke data user lain.
5. Gunakan parameterized query/ORM.
6. Validasi request dan payload MQTT dengan schema.
7. Batasi ukuran body request dan MQTT payload.
8. Rate limit login, provisioning, dan command endpoint.
9. Gunakan CORS allowlist.
10. Gunakan Helmet dan security headers.
11. Jangan log password, credential, token, cookie, atau secret.
12. Simpan secret hanya melalui environment variables/secret manager.
13. Gunakan TLS untuk HTTPS dan MQTT production.
14. Matikan MQTT anonymous access.
15. Terapkan ACL topic per device.
16. Rotasi credential perangkat.
17. Command memiliki expiry, ID unik, dan acknowledgment.
18. Batasi nilai actuator dan tambahkan safety interlock bila diperlukan.
19. Sediakan audit trail untuk login, provisioning, command, dan perubahan automation.
20. Buat kebijakan penghapusan akun/perangkat dan retensi data.

---

# 13. ENVIRONMENT VARIABLES

Buat `.env.example` tanpa secret sungguhan. Contoh nama variabel:

```env
NODE_ENV=development
PORT=4000
FRONTEND_ORIGIN=http://localhost:5173

DATABASE_URL=postgresql://iot_user:development_password@localhost:5432/iot_control_center

MQTT_URL=mqtt://localhost:1883
MQTT_USERNAME=backend_dev
MQTT_PASSWORD=change_me

SESSION_SECRET=replace_with_long_random_secret
COOKIE_SECURE=false

LOG_LEVEL=debug
TELEMETRY_MAX_AGE_SECONDS=120
COMMAND_TIMEOUT_SECONDS=30
```

Frontend hanya boleh menerima variabel yang memang aman untuk publik, misalnya `VITE_API_BASE_URL`. Jangan pernah menggunakan prefix `VITE_` untuk secret.

Buat validasi environment saat startup. Jika variabel wajib tidak tersedia, tampilkan error yang jelas dan hentikan server dengan aman.

---

# 14. DOCKER COMPOSE DEVELOPMENT

Buat `infrastructure/docker-compose.yml` untuk menjalankan PostgreSQL dan Mosquitto secara lokal.

Ketentuan:

- Gunakan named volume untuk data PostgreSQL.
- Jangan membuka port broker/database ke internet pada deployment production.
- Mosquitto development boleh menggunakan konfigurasi lokal yang sederhana, tetapi beri peringatan bahwa konfigurasi itu tidak aman untuk production.
- Production harus menggunakan authentication, ACL, dan TLS.
- Tambahkan healthcheck PostgreSQL.
- Dokumentasikan perintah start, stop, dan reset data.
- Jangan menghapus volume secara otomatis.

Contoh layanan yang diharapkan:

- `postgres` pada port lokal 5432.
- `mosquitto` pada port lokal 1883 untuk development.

Jika perlu, gunakan port berbeda bila port lokal sudah digunakan dan dokumentasikan perubahan di `.env`.

---

# 15. TESTING DAN QUALITY GATES

Jangan menyatakan aplikasi siap pakai sebelum pemeriksaan ini lulus.

## 15.1 Frontend

- TypeScript check.
- Lint.
- Build production.
- Test komponen/form penting.
- Test route protection.
- Test loading, empty, error, dan responsive layout.

## 15.2 Backend

- TypeScript check.
- Lint.
- Unit test service.
- Integration test API.
- Test authentication.
- Test authorization lintas user.
- Test validasi input.
- Test MQTT payload invalid.
- Test command acknowledgment dan timeout.
- Test telemetry duplicate message.

## 15.3 Database

- Migration dari database kosong berhasil.
- Seed development berhasil.
- Foreign key dan unique constraint bekerja.
- Query user A tidak dapat membaca data user B.
- Index penting tersedia.

## 15.4 IoT integration

- ESP32 berhasil konek Wi-Fi.
- ESP32 berhasil konek broker.
- Telemetry masuk backend dan database.
- Dashboard menerima realtime update.
- Command dari web diterima ESP32.
- LED berubah sesuai command.
- Acknowledgment memperbarui status command.
- Koneksi putus menyebabkan status offline.
- Reconnect tidak menghasilkan command lama yang tidak diinginkan.

## 15.5 Acceptance criteria MVP

MVP dinyatakan selesai hanya jika seluruh kondisi berikut berhasil:

1. Pengguna dapat register dan login.
2. Pengguna dapat membuat perangkat.
3. Perangkat memiliki device code dan credential unik.
4. ESP32 dapat terhubung ke MQTT broker dengan credential yang benar.
5. ESP32 dapat mengirim telemetry suhu dan kelembapan.
6. Backend menyimpan telemetry ke PostgreSQL.
7. Dashboard menampilkan nilai terbaru secara realtime.
8. Dashboard menampilkan status online/offline.
9. Pengguna dapat mengirim command LED ON/OFF.
10. ESP32 menjalankan command dan mengirim acknowledgment.
11. Backend menyimpan riwayat command dan status akhirnya.
12. Pengguna dapat melihat grafik riwayat sensor.
13. User A tidak dapat mengakses perangkat milik User B.
14. Aplikasi dapat dijalankan ulang mengikuti README tanpa langkah tersembunyi.
15. Build frontend dan backend berhasil.

---

# 16. DEPLOYMENT PRODUCTION

Rancang deployment agar frontend, backend, database, dan MQTT broker dapat berjalan pada layanan yang sesuai.

Rekomendasi arsitektur:

- Frontend: static hosting seperti Vercel atau layanan setara.
- Backend: VPS/container atau hosting Node.js yang mendukung proses long-running dan WebSocket.
- PostgreSQL: managed PostgreSQL atau database di server terkelola.
- MQTT: Mosquitto di VPS/container atau managed MQTT broker.
- Domain: HTTPS untuk web dan WSS untuk Socket.IO bila diperlukan.
- MQTT: TLS port 8883.

Catatan:

- Static hosting frontend tidak otomatis menjalankan backend atau MQTT broker.
- Backend dan MQTT broker harus dapat diakses ESP32 melalui internet dengan port dan TLS yang sesuai.
- Jangan membuka PostgreSQL ke publik.
- Gunakan firewall, backup database, monitoring, log rotation, dan restart policy.
- Pisahkan environment development, staging, dan production.
- Jangan memakai password development di production.
- Sediakan prosedur backup dan restore.
- Sediakan prosedur rotasi credential perangkat.

Buat `docs/DEPLOYMENT.md` berisi panduan deployment yang benar-benar sesuai dengan konfigurasi repository.

---

# 17. DOKUMENTASI YANG WAJIB DIBUAT

README utama harus memuat:

- Deskripsi aplikasi.
- Fitur.
- Arsitektur singkat.
- Prasyarat instalasi.
- Cara clone/install.
- Cara membuat environment file.
- Cara menjalankan Docker Compose.
- Cara migration dan seed database.
- Cara menjalankan frontend dan backend.
- Cara menjalankan firmware ESP32.
- URL lokal.
- Akun demo development jika ada.
- Troubleshooting.
- Cara menjalankan test dan build.

Dokumentasi khusus:

- `ARCHITECTURE.md`: diagram dan alur monitoring/controlling.
- `DATABASE.md`: tabel, relasi, migration, index.
- `API.md`: endpoint, request, response, error.
- `MQTT.md`: broker, topic, payload, QoS, ACL.
- `FIRMWARE.md`: wiring, library, konfigurasi, upload.
- `SECURITY.md`: autentikasi, otorisasi, secret, MQTT ACL, TLS.
- `DEPLOYMENT.md`: deployment dan operasi.

Dokumentasi harus sesuai implementasi aktual. Jangan mendokumentasikan endpoint atau fitur yang belum dibuat seolah-olah sudah tersedia.

---

# 18. URUTAN IMPLEMENTASI WAJIB UNTUK COPILOT AGENT

Kerjakan sesuai fase berikut. Jangan mencoba membuat semua fitur sekaligus dalam satu perubahan besar.

## Fase 0 — Audit repository

1. Periksa seluruh file dan struktur proyek yang sudah ada.
2. Jika repository kosong, buat monorepo dari awal.
3. Jika sudah ada kode, pertahankan bagian yang benar dan sesuaikan secara bertahap.
4. Identifikasi konflik dependency, port, dan konfigurasi.
5. Buat `IMPLEMENTATION_PLAN.md` dengan daftar pekerjaan dan status.
6. Laporkan asumsi dan risiko.

**Selesai jika:** struktur dan rencana implementasi tersedia.

## Fase 1 — Fondasi proyek

1. Setup frontend React + Vite + TypeScript.
2. Setup backend Express + TypeScript.
3. Setup lint, formatter, dan scripts.
4. Buat `.env.example` dan `.gitignore`.
5. Buat health endpoint.
6. Buat Docker Compose PostgreSQL dan Mosquitto.
7. Pastikan frontend dan backend bisa dijalankan.

**Selesai jika:** frontend, backend, database, dan broker dapat dijalankan lokal.

## Fase 2 — UI shell dan halaman frontend

1. Implementasikan design system.
2. Implementasikan layout sidebar/topbar.
3. Implementasikan login/register.
4. Implementasikan dashboard.
5. Implementasikan devices dan device detail.
6. Implementasikan monitoring dan controls.
7. Implementasikan history.
8. Implementasikan settings.
9. Buat data demo yang jelas terpisah dari production.
10. Pastikan responsive.

**Selesai jika:** navigasi dan semua halaman MVP berfungsi dengan data demo/API yang disepakati.

## Fase 3 — Database dan authentication

1. Buat schema dan migration.
2. Buat seed development.
3. Implementasikan register/login/logout/me.
4. Implementasikan password hashing.
5. Implementasikan session/auth middleware.
6. Implementasikan authorization dan ownership check.
7. Tulis test lintas pengguna.

**Selesai jika:** auth dan isolasi data lulus test.

## Fase 4 — Device management dan API

1. Implementasikan create/list/detail/update/delete device.
2. Buat device code unik.
3. Buat credential provisioning aman.
4. Implementasikan datastream CRUD.
5. Implementasikan actuator CRUD.
6. Dokumentasikan API.

**Selesai jika:** pengguna dapat mengelola perangkat dan definisinya.

## Fase 5 — MQTT integration

1. Konfigurasi MQTT client backend.
2. Buat topic builder yang aman dan konsisten.
3. Buat subscriber telemetry/state/availability.
4. Validasi payload dengan Zod.
5. Simpan telemetry dan update last_seen.
6. Implementasikan command service.
7. Implementasikan acknowledgment dan timeout.
8. Buat ACL broker.
9. Tulis test untuk payload valid/invalid dan duplicate command.

**Selesai jika:** backend dapat menerima telemetry dan mengirim command melalui broker.

## Fase 6 — Firmware ESP32

1. Buat firmware Smart Room.
2. Implementasikan Wi-Fi dan MQTT reconnect.
3. Implementasikan DHT22.
4. Implementasikan telemetry JSON.
5. Implementasikan LED dan relay output.
6. Implementasikan command parser dan expiry.
7. Implementasikan idempotency dan acknowledgment.
8. Implementasikan availability/LWT.
9. Dokumentasikan wiring dan upload.

**Selesai jika:** pengujian perangkat nyata berhasil.

## Fase 7 — Realtime frontend

1. Implementasikan Socket.IO authentication.
2. Implementasikan user-specific rooms.
3. Kirim telemetry update.
4. Kirim device status update.
5. Kirim command update.
6. Hubungkan event ke React Query/cache/state.
7. Tangani reconnect dan refetch.

**Selesai jika:** dashboard berubah otomatis ketika telemetry/command masuk.

## Fase 8 — History dan dashboard widgets

1. Implementasikan telemetry query dengan pagination.
2. Implementasikan filter waktu.
3. Implementasikan grafik.
4. Implementasikan export CSV.
5. Implementasikan dashboard CRUD.
6. Implementasikan widget CRUD dan konfigurasi.
7. Implementasikan widget Value, Gauge, Chart, Switch, Status.

**Selesai jika:** pengguna dapat menyimpan dashboard dan melihat widget sesuai konfigurasi.

## Fase 9 — Automation

1. Buat automation CRUD.
2. Buat schema condition/action.
3. Buat evaluator backend.
4. Terapkan cooldown dan anti-loop.
5. Buat execution history.
6. Test kondisi sensor dan command.

**Selesai jika:** rule berjalan di backend meskipun browser ditutup.

## Fase 10 — Hardening, testing, dan dokumentasi

1. Jalankan semua lint/typecheck/test/build.
2. Audit authorization dan resource ownership.
3. Audit secret dan logging.
4. Audit MQTT ACL dan retained messages.
5. Uji disconnect/reconnect.
6. Uji command timeout dan acknowledgment.
7. Lengkapi seluruh dokumentasi.
8. Perbaiki seluruh bug kritis.
9. Siapkan panduan deployment.

**Selesai jika:** seluruh acceptance criteria MVP terpenuhi dan dokumentasi cocok dengan aplikasi.

## Fase 11 — Deployment

1. Siapkan environment staging.
2. Deploy database dan migration.
3. Deploy MQTT broker dengan TLS dan ACL.
4. Deploy backend.
5. Deploy frontend.
6. Konfigurasi domain dan HTTPS.
7. Uji ESP32 dari jaringan internet berbeda.
8. Aktifkan backup dan monitoring.
9. Dokumentasikan rollback dan restore.

**Selesai jika:** aplikasi berjalan aman pada lingkungan production.

---

# 19. ATURAN KERJA COPILOT AGENT

Ikuti aturan ini selama mengerjakan repository:

1. **Mulai dengan audit.** Jangan langsung menulis ulang repository.
2. **Buat rencana.** Simpan checklist fase dalam `IMPLEMENTATION_PLAN.md`.
3. **Kerjakan satu fase atau subfase per iterasi.** Jangan menghasilkan terlalu banyak file tanpa pengujian.
4. **Sebelum mengubah file**, pahami dependensi dan pola yang sudah digunakan.
5. **Setelah perubahan**, jalankan lint, typecheck, test, dan build yang relevan.
6. Jika perintah gagal, cari penyebab dan perbaiki. Jangan menyembunyikan error.
7. Jangan menghapus test hanya untuk membuat build lulus.
8. Jangan menggunakan `any` secara sembarangan di TypeScript.
9. Jangan membuat data palsu di production.
10. Jangan menyimpan secret di Git.
11. Jangan menaruh MQTT credentials di frontend.
12. Jangan menganggap publish MQTT sebagai bukti aktuator berhasil.
13. Jangan membuat fitur palsu berupa tombol yang tidak bekerja.
14. Jangan membuat endpoint tanpa authorization.
15. Jangan mengubah schema database tanpa migration.
16. Jangan menimpa `.env` yang sudah ada. Perbarui `.env.example` dan jelaskan variabel yang diperlukan.
17. Jangan menjalankan perintah destruktif seperti menghapus volume database tanpa persetujuan eksplisit.
18. Jika memerlukan informasi hardware yang belum diketahui, gunakan konfigurasi placeholder yang jelas dan tanyakan pin/wiring sebelum mengklaim firmware siap untuk hardware tertentu.
19. Jika ada keputusan arsitektur yang berdampak besar, jelaskan opsi dan pilih yang paling sederhana serta aman.
20. Perbarui dokumentasi setiap kali kontrak API, MQTT, database, atau cara menjalankan berubah.
21. Jangan mengklaim deployment selesai jika belum benar-benar dideploy dan diuji.
22. Setelah setiap fase, berikan ringkasan file yang dibuat/diubah, perintah yang dijalankan, hasil test, masalah tersisa, dan langkah berikutnya.

## 19.1 Format laporan akhir setiap iterasi

Gunakan format:

```text
FASE:
STATUS: Selesai / Sebagian / Terblokir

YANG DIKERJAKAN:
- ...

FILE DIBUAT/DIUBAH:
- ...

VALIDASI:
- lint: lulus/gagal/tidak dijalankan
- typecheck: lulus/gagal/tidak dijalankan
- test: lulus/gagal/tidak dijalankan
- build: lulus/gagal/tidak dijalankan

MASALAH TERSISA:
- ...

LANGKAH SELANJUTNYA:
- ...
```

---

# 20. DEFINISI SELESAI: SIAP DIGUNAKAN

Aplikasi baru boleh disebut siap digunakan jika:

- Frontend dan backend dapat dijalankan dari dokumentasi.
- Database dapat dibuat dari migration bersih.
- Login dan authorization berfungsi.
- Setiap user hanya dapat melihat resource miliknya.
- Device provisioning menghasilkan credential unik.
- Broker menolak koneksi perangkat tanpa credential yang benar.
- ESP32 dapat publish telemetry.
- Telemetry tersimpan dan muncul realtime di web.
- Command dari web sampai ke ESP32.
- Acknowledgment mengubah status command dengan benar.
- Riwayat sensor dan command dapat dibuka.
- Dashboard widget tersimpan dan dimuat kembali.
- Automation berjalan di backend dan memiliki cooldown.
- Status online/offline bekerja.
- Tidak ada secret di source code atau frontend bundle.
- Test, lint, typecheck, dan build lulus.
- Backup/restore dan deployment terdokumentasi.
- Pengujian perangkat nyata berhasil untuk hardware yang digunakan.

Jangan menyatakan aplikasi siap untuk mengendalikan perangkat listrik rumah hanya berdasarkan simulasi. Pengujian hardware dan pemeriksaan keselamatan tetap wajib.

---

# 21. PROMPT PERTAMA UNTUK MEMULAI COPILOT AGENT

Setelah dokumen ini disimpan di root repository dengan nama `INSTRUKSI_COPILOT_IOT_CONTROL_CENTER.md`, berikan instruksi berikut kepada Copilot Agent:

```text
Baca seluruh file INSTRUKSI_COPILOT_IOT_CONTROL_CENTER.md sampai selesai dan jadikan file tersebut sebagai spesifikasi utama proyek.

Jangan langsung mengimplementasikan semua fase sekaligus.

Mulai dengan FASE 0 — Audit repository:
1. Periksa struktur folder dan file yang sudah ada.
2. Identifikasi apakah repository kosong atau sudah memiliki kode.
3. Periksa package manager, versi Node.js, dependency, dan konfigurasi yang sudah ada.
4. Jangan menghapus atau menimpa file yang sudah ada tanpa alasan.
5. Buat IMPLEMENTATION_PLAN.md berisi fase, subtask, dependency, acceptance criteria, dan status awal.
6. Catat asumsi teknis, risiko, serta informasi hardware yang belum diketahui.
7. Laporkan hasil audit dan rekomendasi langkah berikutnya.

Setelah audit selesai, kerjakan FASE 1 saja. Buat fondasi project yang dapat dijalankan, lalu jalankan pemeriksaan yang relevan. Jangan lanjut ke fase berikutnya sebelum melaporkan hasil dan memastikan fase saat ini berhasil.

Ikuti semua aturan keamanan, arsitektur, testing, dokumentasi, dan format laporan dalam file instruksi. Jika ada detail yang belum diketahui, jangan mengarang; gunakan konfigurasi yang dapat diubah dan tanyakan hanya jika keputusan tersebut benar-benar menghalangi implementasi.
```

---

# 22. CATATAN PENTING UNTUK PEMILIK PROYEK

Sebelum implementasi firmware dan pengujian akhir, pastikan informasi berikut sudah ditentukan:

- Jenis board ESP32 yang digunakan.
- Sensor suhu/kelembapan yang benar-benar tersedia.
- Jenis relay dan tegangan kerjanya.
- Pin GPIO untuk sensor dan aktuator.
- SSID dan password Wi-Fi untuk pengujian lokal (masukkan melalui konfigurasi lokal, jangan commit).
- Apakah pengujian pertama hanya menggunakan jaringan lokal atau langsung melalui internet.

Dokumen ini mengasumsikan Smart Room awal menggunakan ESP32, DHT22, LED, dan relay. Jika hardware kelompok berbeda, pertahankan arsitektur platform dan sesuaikan firmware, datastream, actuator, wiring, serta dokumentasinya.

**Target akhir:** sebuah platform IoT mandiri yang dapat dipakai untuk Smart Room sekarang dan dapat diperluas untuk Smart Garden, Smart Classroom, Smart Home, serta proyek IoT lainnya tanpa membangun ulang sistem inti.
