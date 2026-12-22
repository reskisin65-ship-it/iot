# Kontrak Web Smart Room

Dokumen ini mengunci ringkasan kontrak web Smart Room dari
`INSTRUKSI_COPILOT_SMART_ROOM_WEB.md` Bab 2. Jika terjadi perbedaan, kontrak
Bab 2 pada dokumen instruksi menjadi acuan utama.

## Arsitektur dan batas perilaku

- Pertahankan React/Vite, Express/TypeScript, PostgreSQL, Mosquitto, MQTT,
  Socket.IO, dan firmware ESP32 yang sudah ada.
- Platform generik tetap tersedia; preset Smart Room ditambahkan di atasnya.
- Logika otomatis inti berjalan lokal di ESP32. Web memantau keadaan dan mengirim
  kontrol manual/mode.
- Automation server tidak boleh menimpa `led` atau `auto_mode` pada device
  Smart Room.
- Command `led` berarti kontrol manual. `auto_mode: true` mengembalikan kontrol
  ke otomatis; `auto_mode: false` berarti manual.
- Buzzer adalah alarm otomatis dan hanya dilaporkan sebagai telemetri.
- Ambang cahaya/suhu dan tunda gerakan adalah konstanta firmware/simulator,
  bukan slider web.
- `light` adalah nilai ADC mentah 0–4095, bukan lux atau persen.
- Backend memberi timestamp penerimaan jika device tidak mengirim timestamp
  valid, sehingga demo jaringan lokal tanpa internet tetap berjalan.

## Datastream Smart Room

Preset membuat tepat 9 datastream berikut:

| `stream_key`  | Nama tampil       | Tipe    | Unit |
| ------------- | ----------------- | ------- | ---- |
| `temperature` | Suhu udara        | number  | °C   |
| `humidity`    | Kelembapan udara  | number  | %    |
| `light`       | Cahaya (ADC LDR)  | number  | ADC  |
| `dark`        | Ruangan gelap     | boolean | —    |
| `motion`      | Aktivitas/gerakan | boolean | —    |
| `led`         | LED aktual        | boolean | —    |
| `buzzer`      | Buzzer aktual     | boolean | —    |
| `auto_mode`   | Mode otomatis     | boolean | —    |
| `dht_valid`   | Sensor suhu valid | boolean | —    |

`temperature` dan `humidity` boleh absen saat sensor gagal. `dht_valid=false`
wajib memunculkan peringatan pada web.

## Actuator Smart Room

Preset membuat tepat dua switch actuator:

| `actuator_key` | Nama tampil         | Tipe   | Arti                                      |
| -------------- | ------------------- | ------ | ----------------------------------------- |
| `led`          | Lampu ruangan (LED) | switch | Kontrol manual; mengirim device ke MANUAL |
| `auto_mode`    | Mode otomatis       | switch | `true` kembali AUTO; `false` MANUAL       |

Tidak ada actuator buzzer dan tidak ada slider pada cakupan web ini.

## MQTT dan payload

Topik yang digunakan:

```text
iot/v1/devices/{device_code}/telemetry
iot/v1/devices/{device_code}/commands
iot/v1/devices/{device_code}/state
iot/v1/devices/{device_code}/availability
```

Contoh telemetry:

```json
{
  "device_credential": "<credential device>",
  "message_id": "boot-8f31a2-000001",
  "schema_version": 1,
  "values": {
    "temperature": 29.4,
    "humidity": 65.2,
    "light": 2000,
    "dark": true,
    "motion": true,
    "led": true,
    "buzzer": false,
    "auto_mode": true,
    "dht_valid": true
  }
}
```

- Telemetry dikirim tiap 3 detik.
- `timestamp` device opsional. Backend memakai waktu penerimaan bila absen atau
  tidak valid.
- `message_id` unik setelah restart, menggunakan boot ID acak dan nomor urut.
- Command berisi `command_id`, `schema_version`, `actuator`, boolean `value`,
  `issued_at`, dan `expires_at`.
- Setiap command dibalas ACK ke topik `state`; command tidak valid dibalas
  `success: false`.
- Setelah command mengubah keadaan, simulator/perangkat segera mengirim
  telemetry terbaru.
- Availability memakai credential dan tidak retained. Backend menandai offline
  dari `last_seen` basi.

## Perilaku simulator dan perangkat

- Awal dalam mode AUTO.
- LED menyala hanya bila `dark && motion` dalam 30 detik terakhir.
- Buzzer menyala bila suhu `> 30 °C`, mati bila `<= 29 °C`, dan dipertahankan
  di antara kedua ambang.
- `dht_valid=false` menghilangkan suhu/kelembapan dan mematikan buzzer.
- Command `led` masuk MANUAL.
- `auto_mode=true` kembali AUTO.
