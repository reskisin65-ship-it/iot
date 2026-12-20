# Instruksi Copilot — Smart Room UAS Praktikum IoT

> Dokumen kerja untuk agent Copilot di repo `reskisin65-ship-it/iot`.
> Topik: **Rancang Bangun Sistem Monitoring Aktivitas, Suhu, dan Penerangan Ruang Berbasis IoT Menggunakan ESP32**.
> Tenggat: bulan depan, saat Minggu Tenang.
> Cara pakai: salin file ini ke root repo, kerjakan **satu stage dalam satu waktu**, centang checklist hanya setelah ada bukti, lalu berhenti di gerbang stage untuk laporan sebelum lanjut.

---

## 0. Prompt siap salin untuk Copilot

```text
Baca INSTRUKSI_COPILOT_SMART_ROOM_UAS_IOT.md di root repo sampai selesai.
Kerjakan hanya Stage [ISI NOMOR STAGE] pada sesi ini.
Jangan melompat ke stage berikutnya.
Jangan mengganti stack yang sudah ada.
Centang checklist stage tersebut hanya untuk item yang benar-benar selesai dan terverifikasi.
Jalankan pemeriksaan yang diminta pada gerbang stage.
Di akhir, laporkan: file yang diubah, checklist yang lolos, bukti hasil perintah/pengujian,
item yang belum lolos, risiko/blocker, dan apakah stage berikutnya boleh dimulai.
Jangan mengklaim hardware fisik terverifikasi bila belum diuji manusia di rangkaian nyata.
Jangan commit .env, password WiFi, credential device, atau secret apa pun.
```

---

## 1. Konteks proyek

### 1.1 Kewajiban tugas

- Wajib memakai **ESP32**.
- Minimal **2 sensor** dan **2 aktuator**.
- Membuat **aplikasi web pengganti Blynk** sendiri, mengikuti pola dokumen referensi Smart Mini Greenhouse:
  ESP32 → MQTT broker Mosquitto → backend → database → WebSocket → dashboard web.
- Contoh referensi memakai DHT22 + soil moisture, relay pompa + LED PWM, mode AUTO/MANUAL, riwayat/grafik, dan status ONLINE/OFFLINE.
- Topik kelompok ini berbeda: monitoring **aktivitas, suhu, dan penerangan ruang**.

### 1.2 Komponen kit kelompok

| Komponen | Peran | Jenis | Catatan wajib |
| --- | --- | --- | --- |
| ESP32 | Otak sistem | Mikrokontroler | WiFi 2,4 GHz, logika 3,3 V |
| DHT11 | Suhu & kelembapan udara | Sensor 1 | Bukan DHT22; baca maksimal 1x/detik, pakai interval aman 2 detik |
| Modul LDR | Penerangan/cahaya | Sensor 2 | Output analog wajib masuk ADC1; hasil adalah persen cahaya relatif, bukan lux |
| PIR HC-SR501 | Aktivitas/gerakan orang | Sensor 3 | Daya 5 V dari VIN, output 3,3 V, warm-up 30–60 detik |
| LED | Lampu otomatis | Aktuator 1 | Wajib resistor 220 Ω |
| Buzzer | Alarm suhu | Aktuator 2 | Cek dulu active atau passive |
| OLED SSD1306 I2C | Tampilan lokal | Display | Alamat umum 0x3C, wajib verifikasi |
| Push button | Kontrol manual fisik | Kontrol | Pakai `INPUT_PULLUP` |
| Infrared obstacle | Opsional | Sensor tambahan | Tidak wajib; jangan masukkan ke jalur kritis demo |
| Relay | Belum tentu ada di kit | — | Jangan jadikan relay/fan/pompa syarat sistem berjalan |

Syarat minimal tugas terpenuhi lebih dari cukup: 3 sensor utama dan 2 aktuator utama.

### 1.3 Baseline repo saat dokumen ini dibuat

Hasil audit 20 Desember 2026 atas branch `main`, commit `a6021e1`:

- Web generik pengganti Blynk sekitar **80%**.
- Web siap demo khusus Smart Room sekitar **55–60%**.
- Firmware sesuai kit sekitar **30%**.
- Keseluruhan UAS sekitar **40–45%**.
- Stack yang sudah ada: React/Vite, Express/TypeScript, PostgreSQL, Mosquitto, Socket.IO, firmware PlatformIO.
- Yang sudah berjalan menurut catatan repo: auth, provisioning device, datastream, actuator, telemetry MQTT, command + acknowledgment, dashboard/widget, automation satu kondisi, history, CSV, simulator suhu/kelembapan.
- Kekurangan utama: belum ada preset Smart Room, mode AUTO/MANUAL, logika PIR + gelap, ambang/histeresis, slider berfungsi, simulator cahaya/gerakan, firmware DHT11/LDR/PIR/OLED/buzzer/button, dan dokumentasi wiring/pengujian topik ini.
- Bug/risk yang harus diperbaiki: broker Docker hanya `127.0.0.1:1883`, `MQTT_HOST` firmware `127.0.0.1`, ketergantungan NTP, `message_id` dari `millis()`, status offline bisa basi, akses dashboard dari HP masih mengarah ke `localhost`, tes otomatis masih sangat tipis.

---

## 2. Keputusan yang dikunci — jangan diubah tanpa persetujuan manusia

### 2.1 Arsitektur

1. **Pertahankan stack yang ada.** Jangan rewrite ke SQLite, HTML vanilla, Firebase, Blynk, atau framework lain.
2. Platform generik tetap dipertahankan, tetapi tambahkan **preset Smart Room** di atasnya.
3. **Logika otomatis inti berjalan lokal di ESP32**, bukan hanya automation server:
    - LED: ada gerakan **DAN** ruangan gelap.
    - Buzzer: suhu melewati ambang dengan histeresis.
    - Sistem tetap menjalankan logika lokal saat dashboard ditutup.
4. Automation server yang sudah ada tidak boleh menimpa kontrol `led`/`buzzer` pada device bertemplate `smart_room`.
5. Perintah manual LED/buzzer dari web atau tombol fisik mengubah mode menjadi **MANUAL**.
6. Mengubah ambang tidak mengubah mode.
7. Kembali ke **AUTO** membuat ESP32 langsung mengevaluasi ulang sensor.
8. Backend memberi timestamp penerimaan bila ESP32 tidak punya waktu NTP yang valid. Demo hotspot tanpa internet tidak boleh membuat telemetry/command gagal total.
9. Jangan menyebut hasil LDR sebagai lux. Gunakan `light_percent` dan, untuk kalibrasi, `light_raw`.
10. Relay, fan, pompa, soil moisture, dan DHT22 bukan bagian sistem final.

### 2.2 Kontrak datastream Smart Room

Preset wajib membuat datastream berikut persis dengan key ini:

| `stream_key` | Nama tampil | Tipe | Unit | Min | Max | Sumber |
| --- | --- | --- | --- | --- | --- | --- |
| `temperature` | Suhu udara | number | °C | 0 | 50 | DHT11 |
| `humidity` | Kelembapan udara | number | % | 20 | 90 | DHT11 |
| `light_percent` | Penerangan ruangan | number | % | 0 | 100 | LDR terkalibrasi |
| `light_raw` | Nilai mentah LDR | number | ADC | 0 | 4095 | LDR, untuk kalibrasi/debug |
| `motion` | Aktivitas/gerakan | boolean | — | — | — | PIR |
| `mode` | Mode operasi | string | — | — | — | `AUTO` atau `MANUAL` |
| `led_level` | Level LED aktual | number | % | 0 | 100 | Keadaan fisik LED |
| `buzzer_on` | Buzzer aktual | boolean | — | — | — | Keadaan fisik buzzer |

### 2.3 Kontrak kontrol Smart Room

Gunakan mekanisme actuator/command yang sudah ada. `led` dan `buzzer` adalah aktuator fisik; sisanya adalah kontrol virtual seperti virtual pin Blynk.

| `actuator_key` | Nama tampil | Tipe | Nilai | Default | Arti |
| --- | --- | --- | --- | --- | --- |
| `led` | Lampu ruangan (LED) | slider | 0–100 | 0 | Kecerahan PWM; perintah manual masuk MANUAL |
| `buzzer` | Alarm suhu (buzzer) | switch | boolean | false | Tes/kontrol manual; perintah manual masuk MANUAL |
| `mode` | Mode AUTO | switch | boolean | true | `true` = AUTO, `false` = MANUAL |
| `light_threshold` | Ambang gelap | slider | 0–100 | 35 | Gelap bila `light_percent < light_threshold` |
| `temperature_threshold` | Ambang alarm suhu | slider | 20–40 | 32 | Buzzer AUTO menyala bila suhu `>=` ambang |
| `motion_timeout` | Tunda mati lampu | slider | 5–300 detik | 30 | LED AUTO mati setelah tidak ada gerakan selama nilai ini |

Aturan histeresis suhu: buzzer AUTO berhenti bila suhu `<= temperature_threshold - 2`.
Contoh default: menyala pada 32 °C, berhenti pada 30 °C atau lebih rendah.

### 2.4 Kontrak MQTT

Pertahankan pola topik yang sudah ada:

```text
iot/v1/devices/{device_code}/telemetry
iot/v1/devices/{device_code}/commands
iot/v1/devices/{device_code}/state
iot/v1/devices/{device_code}/availability
```

Telemetry ESP32/simulator dikirim tiap **3 detik**, contoh:

```json
{
  "device_credential": "<credential device>",
  "message_id": "boot-8f31a2-000001",
  "schema_version": 1,
  "values": {
    "temperature": 29.0,
    "humidity": 68.0,
    "light_percent": 24.0,
    "light_raw": 2870,
    "motion": true,
    "mode": "AUTO",
    "led_level": 100,
    "buzzer_on": false
  }
}
```

Ketentuan:

- `timestamp` dari ESP32 bersifat opsional. Bila tidak ada/tidak valid, backend memakai waktu penerimaan server.
- `message_id` wajib unik setelah restart: gabungan boot ID acak + nomor urut. Dilarang hanya `millis()`.
- Command tetap memakai `command_id`, `schema_version`, `actuator`, `value`, `issued_at`, `expires_at`.
- ESP32 wajib menolak command duplikat berdasarkan `command_id`, tetapi tidak boleh menolak semua command hanya karena NTP belum valid.
- ESP32 wajib membalas ACK ke topik `state` untuk setiap command yang diterima, termasuk nilai tidak dikenal/tidak valid dengan `success: false`.
- Setelah command dieksekusi, ESP32 segera mengirim telemetry terbaru agar web sinkron tanpa menunggu 3 detik.
- Availability tetap memakai credential dan tidak retained. Backend menandai offline berdasarkan `last_seen` yang basi.
- Jangan mengklaim publish ESP32 QoS 1 bila library yang dipakai hanya mendukung QoS 0. Dokumentasikan QoS aktual secara jujur.

### 2.5 Peta pin awal

| Komponen | Pin ESP32 | Catatan |
| --- | --- | --- |
| DHT11 DATA | GPIO 4 | Sesuai tipe `DHT11` |
| LDR AO | GPIO 34 | ADC1, input-only, aman saat WiFi aktif |
| PIR OUT | GPIO 27 | PIR diberi 5 V dari VIN, GND bersama |
| LED | GPIO 25 | PWM, seri resistor 220 Ω |
| Buzzer | GPIO 26 | Sesuaikan active/passive dan level aktif |
| OLED SDA | GPIO 21 | I2C |
| OLED SCL | GPIO 22 | I2C |
| Push button | GPIO 33 | `INPUT_PULLUP`, tombol ke GND |

Hindari memakai GPIO 0, 2, 5, 12, dan 15 untuk beban awal karena pin strapping. Semua GND wajib bersama. Pin GPIO tidak boleh menerima 5 V.

### 2.6 Perilaku tombol fisik

- Tekan singkat: toggle LED dan masuk MANUAL.
- Tekan lama minimal 800 ms: kembali ke AUTO.
- Wajib debounce.
- Perubahan dari tombol harus terlihat di OLED dan telemetry/web.

---

## 3. Aturan kerja agent

- [ ] Kerjakan stage berurutan; jangan mulai stage berikutnya sebelum gerbang stage ini lolos atau blocker dilaporkan jelas.
- [ ] Buat branch per stage, contoh `stage-1-smart-room-preset`, kecuali manusia meminta cara lain.
- [ ] Satu stage idealnya satu commit/PR yang fokus. Jangan mencampur refactor besar yang tidak diminta.
- [ ] Sebelum mengubah kode, baca file terkait dan `IMPLEMENTATION_PLAN.md`.
- [ ] Jangan menghapus fitur generik yang sudah ada kecuali instruksi stage menyebutkannya.
- [ ] Jangan mengubah kontrak key/pin/default pada Bab 2 tanpa persetujuan manusia.
- [ ] Jangan commit `.env`, password WiFi, credential device, token, atau file secret lokal.
- [ ] Jangan centang item berdasarkan niat/kode selesai saja; harus ada bukti perintah, tes, screenshot, log, atau pengamatan manusia.
- [ ] Bila pemeriksaan tidak bisa dijalankan, tulis persis perintahnya, errornya, dan statusnya **BELUM TERVERIFIKASI**.
- [ ] Bila menemukan kebutuhan keputusan hardware yang tidak diketahui — jenis buzzer, alamat OLED, arah nilai LDR, jenis board/kabel — berhenti pada item itu dan minta manusia memverifikasi; jangan menebak lalu mengklaim selesai.
- [ ] Perbarui dokumentasi pada stage yang sama dengan perubahan perilaku.
- [ ] Di akhir stage, laporkan dengan format Bab 13.

---

## 4. Stage 0 — Baseline dan penguncian kontrak

**Tujuan:** memastikan repo yang dikerjakan benar, kondisi awal tercatat, dan semua pihak memakai kontrak yang sama.

### Kerjakan

1. Catat branch, commit awal, versi Node/npm, dan status working tree.
2. Jalankan pemeriksaan baseline yang tersedia tanpa mengubah kode.
3. Salin dokumen ini ke root repo.
4. Buat/perbarui `docs/SMART_ROOM_CONTRACT.md` berisi ringkasan Bab 2: komponen, datastream, kontrol, MQTT, pin, default, dan logika AUTO/MANUAL.
5. Tandai di `IMPLEMENTATION_PLAN.md` bahwa fase berikutnya adalah preset Smart Room, bukan rewrite platform.

### Checklist Stage 0

- [ ] Repo yang dibuka adalah `reskisin65-ship-it/iot`.
- [ ] Branch dan commit awal tercatat di laporan stage.
- [ ] Working tree awal bersih, atau perubahan manusia yang sudah ada dicatat dan tidak ditimpa.
- [ ] `npm run format:check` dijalankan; hasil dicatat apa adanya.
- [ ] `npm run lint` dijalankan; hasil dicatat apa adanya.
- [ ] `npm run typecheck` dijalankan; hasil dicatat apa adanya.
- [ ] `npm test` dijalankan; hasil dan kebutuhan database/broker dicatat apa adanya.
- [ ] `npm run build` dijalankan; hasil dan warning dicatat apa adanya.
- [ ] `docs/SMART_ROOM_CONTRACT.md` ada dan isinya sama dengan Bab 2 dokumen ini.
- [ ] Tidak ada secret yang masuk commit.
- [ ] Tidak ada perubahan perilaku aplikasi pada stage ini.

### Gerbang lulus Stage 0

- [ ] Baseline diketahui: pemeriksaan yang lolos dan gagal dibedakan dengan jelas.
- [ ] Kontrak Smart Room tertulis di repo.
- [ ] Manusia menyetujui lanjut ke Stage 1, atau kegagalan baseline sudah diputuskan cara menanganinya.

**Saran commit:** `docs: lock smart room contract and baseline`

---

## 5. Stage 1 — Preset Smart Room di backend

**Tujuan:** device Smart Room bisa dibuat sekali klik tanpa membuat 8 datastream dan 6 kontrol manual satu-satu.

### Kerjakan

1. Tambahkan migrasi baru, jangan mengubah migrasi lama yang sudah pernah dijalankan:
    - `devices.template` dengan default `generic`; nilai yang dipakai `generic` dan `smart_room`.
    - `actuators.min_value` dan `actuators.max_value` nullable untuk validasi slider.
2. Definisikan preset Smart Room di satu tempat terpusat di backend, sesuai tabel Bab 2.2 dan 2.3, termasuk state default kontrol.
3. Perluas pembuatan device agar menerima `template: "smart_room"` secara opsional.
    - Pembuatan device, datastream, dan kontrol wajib satu transaksi.
    - Credential tetap hanya ditampilkan sekali.
    - Device generik lama tetap bisa dibuat seperti sebelumnya.
4. Tambahkan endpoint menerapkan preset ke device yang sudah ada:
    - `POST /api/v1/devices/:deviceId/apply-smart-room-preset`
    - Wajib autentikasi dan cek kepemilikan.
    - Idempoten: dipanggil dua kali tidak menggandakan datastream/kontrol dan tidak menghapus data/riwayat.
    - Item yang sudah ada tidak ditimpa membabi buta; laporkan mana yang dibuat dan mana yang sudah ada.
    - Mengatur `devices.template = 'smart_room'`.
5. Validasi command slider terhadap `min_value`/`max_value` bila terisi. Nilai di luar rentang harus ditolak `400` dan tidak dipublish ke MQTT.
6. Cegah automation server menargetkan `led`/`buzzer` pada device `smart_room`, karena logika intinya lokal di ESP32. Beri pesan error yang jelas.
7. Perbarui `docs/API.md` dan `docs/DATABASE.md`.
8. Tambahkan tes untuk definisi preset, validasi rentang, dan idempotensi sejauh dapat diuji tanpa mengklaim integrasi database yang tidak dijalankan.

### Checklist Stage 1

- [ ] Migrasi baru berjalan pada database pengembangan.
- [ ] Migrasi lama tidak diubah.
- [ ] Device generik masih bisa dibuat.
- [ ] Device `smart_room` baru otomatis memiliki tepat 8 datastream sesuai kontrak.
- [ ] Device `smart_room` baru otomatis memiliki tepat 6 kontrol sesuai kontrak.
- [ ] Default kontrol benar: LED 0, buzzer false, mode AUTO true, ambang gelap 35, ambang suhu 32, motion timeout 30.
- [ ] Credential device hanya muncul pada respons pembuatan/rotasi, tidak tersimpan plaintext di database.
- [ ] Endpoint apply-preset menolak user yang bukan pemilik device.
- [ ] Apply-preset dipanggil dua kali tidak membuat duplikat.
- [ ] Apply-preset tidak menghapus datastream/kontrol/riwayat lain yang sudah ada.
- [ ] Command slider di bawah min ditolak.
- [ ] Command slider di atas max ditolak.
- [ ] Command slider dalam rentang tetap diteruskan seperti sebelumnya.
- [ ] Automation server untuk `led`/`buzzer` pada device Smart Room ditolak dengan pesan jelas.
- [ ] Automation device generik tidak ikut rusak.
- [ ] Dokumentasi API dan database diperbarui.
- [ ] `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, dan `npm run build` dijalankan dan hasilnya dicatat.

### Gerbang lulus Stage 1

- [ ] Bukti respons API/query menunjukkan preset lengkap dan idempoten.
- [ ] Tidak ada regresi pada device generik.
- [ ] Semua pemeriksaan otomatis yang dapat dijalankan lolos, atau kegagalannya terbukti berasal dari baseline Stage 0 dan sudah dilaporkan.

**Saran commit:** `feat: add smart room device preset`

---

## 6. Stage 2 — Dashboard Smart Room di frontend

**Tujuan:** halaman device Smart Room mudah didemokan dan tidak terasa seperti platform generik kosong.

### Kerjakan

1. Saat membuat device, beri pilihan template **Generik** atau **Smart Room**.
2. Pada device lama, sediakan tombol **Terapkan preset Smart Room** dengan konfirmasi dan pesan hasil.
3. Untuk device `smart_room`, tampilkan panel khusus di halaman detail:
    - Status ONLINE/OFFLINE dan last seen.
    - Mode AUTO/MANUAL yang jelas.
    - Suhu, kelembapan, penerangan persen, aktivitas/gerakan.
    - Keadaan aktual LED dan buzzer dari telemetry `led_level`/`buzzer_on`, bukan hanya state command terakhir.
    - Peringatan data basi bila telemetry terakhir lebih dari 15 detik.
4. Kontrol Smart Room:
    - Toggle Mode AUTO.
    - Slider LED 0–100 yang benar-benar bisa dikirim.
    - Switch buzzer.
    - Slider ambang gelap 0–100.
    - Slider ambang suhu 20–40.
    - Slider motion timeout 5–300 detik.
    - Tampilkan status menunggu ACK, berhasil, gagal, atau timeout.
    - Kontrol dinonaktifkan saat device offline, dengan alasan yang terlihat.
    - Jelaskan di UI bahwa kontrol manual LED/buzzer masuk mode MANUAL.
5. Grafik riwayat Smart Room:
    - Suhu, kelembapan, dan penerangan dapat dibedakan jelas; jangan memaksa boolean gerakan ke sumbu yang sama.
    - Gerakan ditampilkan sebagai status/badge atau penanda terpisah.
    - Grafik kosong menampilkan empty state, bukan garis palsu/demo.
6. Pertahankan halaman generik, dashboard widget, history, dan CSV yang sudah ada.
7. Jangan menampilkan data contoh seolah data perangkat nyata.

### Checklist Stage 2

- [ ] Form tambah device memiliki pilihan Generik/Smart Room.
- [ ] Membuat device Smart Room dari UI menghasilkan preset lengkap tanpa input key manual.
- [ ] Tombol apply-preset tersedia untuk device lama dan aman dipanggil ulang.
- [ ] Panel Smart Room hanya tampil untuk template `smart_room`.
- [ ] Nilai suhu, kelembapan, cahaya, gerakan, mode, LED aktual, dan buzzer aktual tampil dari API/telemetry.
- [ ] Badge gerakan berubah antara ada/tidak ada aktivitas.
- [ ] Data lebih dari 15 detik ditandai basi.
- [ ] Toggle AUTO/MANUAL mengirim command `mode` yang benar.
- [ ] Slider LED mengirim angka 0–100 dan tidak lagi dinonaktifkan hanya karena tipenya slider.
- [ ] Switch buzzer mengirim boolean yang benar.
- [ ] Tiga slider ambang/timeout mengirim key dan rentang yang benar.
- [ ] UI menampilkan menunggu ACK lalu hasil akhir command.
- [ ] Device offline menonaktifkan kontrol dan menampilkan alasan.
- [ ] Refresh halaman memuat kembali nilai terakhir dari backend.
- [ ] Grafik tidak mencampur gerakan boolean ke sumbu numerik.
- [ ] Tidak ada data demo palsu.
- [ ] Tampilan dapat dipakai pada lebar HP dan desktop tanpa kontrol tertutup/overflow.
- [ ] `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, dan `npm run build` dijalankan dan hasilnya dicatat.

### Gerbang lulus Stage 2

- [ ] Alur UI membuat device Smart Room sampai panel kontrol tampil dapat dibuktikan dengan screenshot atau catatan pengujian manual.
- [ ] Semua kontrol mengirim payload yang sesuai kontrak, dibuktikan dari network log/API/command history.
- [ ] Belum perlu hardware fisik pada stage ini; status ACK fisik belum boleh diklaim.

**Saran commit:** `feat: add smart room dashboard controls`

---

## 7. Stage 3 — Broker LAN, akses HP, dan ketahanan koneksi backend

**Tujuan:** ESP32 fisik dan HP di WiFi yang sama benar-benar bisa mencapai broker dan dashboard saat demo.

### Kerjakan

1. Ubah Mosquitto Docker agar dapat diakses ESP32 dari jaringan lokal:
    - Port host `1883:1883`, bukan `127.0.0.1:1883:1883`.
    - `listener 1883 0.0.0.0` pada konfigurasi lab.
    - PostgreSQL tetap hanya localhost.
    - Beri peringatan besar: konfigurasi anonymous hanya untuk jaringan lab tepercaya, jangan expose ke internet.
2. Dashboard dari HP:
    - Frontend tidak boleh default mengarah ke `http://localhost:4000` saat dibuka dari HP.
    - Gunakan proxy Vite untuk `/api` dan `/socket.io`, atau konfigurasi origin yang setara dan terdokumentasi.
    - Socket.IO harus mengikuti origin yang sama bila tidak ada konfigurasi khusus.
    - Backend listen eksplisit pada `0.0.0.0`.
3. Timestamp backend:
    - `timestamp` telemetry/state/availability dari device bersifat opsional.
    - Bila kosong/tidak valid, backend memakai waktu penerimaan.
    - Payload lama yang masih mengirim timestamp valid tetap diterima.
4. Status offline basi:
    - Job berkala menandai device offline bila `last_seen` lebih lama dari 15 detik.
    - Emit event status ke pemilik device.
    - Telemetry/availability online berikutnya mengembalikan status online.
5. Buat `docs/DEMO_RUNBOOK.md`:
    - Urutan menyalakan hotspot/WiFi 2,4 GHz, broker, database, backend, frontend, ESP32.
    - Cara mencari IP laptop.
    - Aturan firewall Windows untuk port 1883, 4000, dan 5173 pada jaringan Private.
    - Alamat dashboard dari laptop dan HP.
    - Cara cek `/health`, `/ready`, log Mosquitto, dan MQTTX.
    - Langkah pemulihan bila IP laptop berubah.
6. Perbarui README dan `docs/DEPLOYMENT.md` agar tidak lagi menyuruh konfigurasi yang menghalangi ESP32 fisik.

### Checklist Stage 3

- [ ] Mosquitto dapat dihubungi dari perangkat lain di LAN, bukan hanya localhost laptop.
- [ ] PostgreSQL tidak ikut terbuka ke LAN.
- [ ] Peringatan keamanan broker anonymous tertulis jelas.
- [ ] Dashboard dapat dibuka dari HP memakai IP laptop.
- [ ] API dari HP tidak mengarah ke localhost HP.
- [ ] Socket.IO dari HP terhubung.
- [ ] Telemetry tanpa timestamp diterima dan tersimpan dengan waktu server.
- [ ] Telemetry dengan timestamp valid lama tetap diterima.
- [ ] State/availability tanpa timestamp tidak membuat backend error.
- [ ] Device yang berhenti mengirim lebih dari 15 detik berubah offline di UI.
- [ ] Device yang mengirim lagi berubah online.
- [ ] Runbook demo dapat diikuti orang lain tanpa menebak urutan/port/IP.
- [ ] Firewall dan risiko jaringan kampus/client isolation dijelaskan.
- [ ] Pemeriksaan otomatis Stage 1 dijalankan ulang dan hasilnya dicatat.

### Gerbang lulus Stage 3

- [ ] Bukti koneksi LAN/HP dicatat, atau item fisik jaringan ditandai menunggu manusia dengan langkah uji yang persis.
- [ ] Tidak ada lagi instruksi resmi repo yang mengikat broker hanya ke localhost untuk demo ESP32.
- [ ] Status online/offline tidak lagi bergantung hanya pada LWT.

**Saran commit:** `fix: make broker and dashboard reachable on lab LAN`

---

## 8. Stage 4 — Simulator Smart Room

**Tujuan:** seluruh web dapat diuji end-to-end sebelum rangkaian fisik siap.

### Kerjakan

1. Perbarui simulator agar memakai kontrak Smart Room:
    - Mengirim `temperature`, `humidity`, `light_percent`, `light_raw`, `motion`, `mode`, `led_level`, `buzzer_on` tiap 3 detik.
    - `message_id` unik per boot + urutan.
    - Availability online saat connect dan offline saat berhenti normal; LWT tetap ada.
2. Simulator meniru logika ESP32:
    - Mode awal AUTO.
    - LED menyala 100 bila motion true dan cahaya di bawah ambang; mati setelah motion timeout.
    - Buzzer menyala pada ambang suhu dan berhenti pada ambang - 2.
    - Command `led`/`buzzer` mengubah mode MANUAL.
    - Command `mode`, `light_threshold`, `temperature_threshold`, `motion_timeout` diterapkan dan di-ACK.
    - Setelah command, segera kirim telemetry terbaru.
3. Sediakan skenario yang dapat dipilih/diulang, minimal:
    - Ruangan terang, tidak ada gerakan.
    - Ruangan gelap, ada gerakan.
    - Ruangan gelap, gerakan berhenti.
    - Suhu melewati ambang.
    - Suhu turun melewati histeresis.
    - Kontrol manual lalu kembali AUTO.
   Skenario boleh berupa mode simulator berbasis waktu atau input terminal sederhana; dokumentasikan cara menjalankannya.
4. Simulator tetap opt-in, memakai device code + credential dari `.env`, dan tidak menjadi data demo bawaan aplikasi.
5. Perbarui README bagian simulator.

### Checklist Stage 4

- [ ] Simulator menolak jalan bila device code/credential belum diisi.
- [ ] Simulator terhubung ke broker dan device berubah online.
- [ ] Delapan datastream Smart Room menerima nilai.
- [ ] Grafik dan panel web bergerak tanpa refresh manual.
- [ ] Skenario gelap + gerakan membuat `led_level` 100 pada mode AUTO.
- [ ] Skenario terang membuat LED AUTO mati walaupun ada gerakan.
- [ ] Gerakan berhenti membuat LED mati setelah motion timeout.
- [ ] Suhu mencapai ambang membuat buzzer AUTO menyala.
- [ ] Suhu turun sampai ambang - 2 membuat buzzer AUTO mati.
- [ ] Command LED manual mengubah mode menjadi MANUAL dan tidak ditimpa telemetry berikutnya.
- [ ] Command buzzer manual mengubah mode menjadi MANUAL.
- [ ] Kembali ke AUTO membuat logika simulator mengevaluasi ulang kondisi.
- [ ] Mengubah tiga ambang/timeout dari web berpengaruh pada perilaku simulator.
- [ ] Semua command mendapat ACK dan tercatat acknowledged.
- [ ] Menghentikan simulator membuat device offline maksimal sekitar 15 detik kemudian.
- [ ] Restart simulator tidak membuat telemetry dibuang sebagai duplikat.
- [ ] Dokumentasi simulator sesuai perilaku baru.
- [ ] Pemeriksaan otomatis dijalankan dan hasilnya dicatat.

### Gerbang lulus Stage 4

- [ ] Satu putaran skenario lengkap dari web + simulator dibuktikan dengan log/screenshot/catatan waktu.
- [ ] Web Smart Room dinyatakan siap diuji dengan firmware, bukan sekadar tampil.

**Saran commit:** `feat: simulate smart room sensors and controls`

---

## 9. Stage 5 — Firmware sensor, OLED, dan tombol

**Tujuan:** ESP32 membaca komponen kit yang benar dan menampilkan keadaan lokal, sebelum logika aktuator final diuji.

### Kerjakan

1. Rapikan konfigurasi lokal firmware:
    - Buat template contoh, misalnya `firmware/esp32-smart-room/include/secrets.example.h`.
    - File secret asli, misalnya `secrets.h`, wajib masuk `.gitignore`.
    - Isi yang dikonfigurasi lokal: SSID, password WiFi, IP/host broker, port, device code, credential.
    - Nilai contoh tidak boleh berupa credential asli.
    - `MQTT_HOST` contoh tidak boleh `127.0.0.1`; jelaskan harus IP laptop.
2. Ganti asumsi DHT22/relay fan menjadi komponen kit:
    - DHT11 GPIO 4.
    - LDR analog GPIO 34.
    - PIR GPIO 27.
    - OLED I2C SDA 21/SCL 22.
    - Push button GPIO 33 `INPUT_PULLUP`.
    - Hapus ketergantungan relay/fan dari jalur utama.
3. Pembacaan sensor non-blocking:
    - Loop utama tidak memakai `delay()` panjang yang menghalangi MQTT/tombol.
    - DHT11 dibaca tiap 2 detik; nilai NaN tidak dikirim sebagai angka dan nilai valid terakhir dipertahankan dengan log peringatan.
    - LDR dibaca dengan rata-rata beberapa sampel ADC untuk meredam noise.
    - `light_percent` dihitung dari konstanta kalibrasi `LIGHT_RAW_DARK` dan `LIGHT_RAW_BRIGHT`, dibatasi 0–100.
    - Arah terang/gelap tidak boleh diasumsikan; konstanta dan cara kalibrasi didokumentasikan.
    - PIR diberi masa warm-up 60 detik; selama warm-up OLED/Serial menampilkan status pemanasan dan gerakan tidak memicu LED.
4. OLED menampilkan minimal: mode, suhu, kelembapan, cahaya persen, gerakan, status WiFi/MQTT, dan keadaan LED/buzzer.
    - Bila OLED tidak ditemukan, firmware tetap berjalan dan memberi log; jangan macet total.
    - Library OLED ditambahkan ke `platformio.ini`.
5. Tombol fisik dengan debounce:
    - Tekan singkat toggle LED manual.
    - Tekan lama minimal 800 ms kembali AUTO.
    - Pada stage ini perilaku boleh dihubungkan ke variabel keadaan; pengujian fisik final di Stage 6/8.
6. Serial Monitor 115200 memberi log yang dapat dipakai diagnosis: WiFi, IP ESP32, MQTT, nilai sensor, warm-up PIR, dan error DHT/OLED.
7. Perbarui `firmware/esp32-smart-room/README.md` dan `docs/FIRMWARE.md` dengan pin, library, konfigurasi secret, dan cara build/upload PlatformIO maupun catatan Arduino IDE bila relevan.

### Checklist Stage 5

- [ ] Tidak ada SSID/password/credential asli di file yang ter-commit.
- [ ] File secret asli masuk `.gitignore` dan template contoh tersedia.
- [ ] Firmware memakai `DHT11`, bukan `DHT22`.
- [ ] Pin sesuai Bab 2.5 atau penyimpangan disetujui manusia dan didokumentasikan.
- [ ] LDR memakai GPIO 34/ADC1.
- [ ] PIR, OLED, dan push button terdefinisi di firmware.
- [ ] Relay/fan tidak lagi menjadi syarat atau aktuator utama.
- [ ] Pembacaan DHT11 tidak lebih cepat dari 1x/detik.
- [ ] Nilai DHT NaN ditangani tanpa mengirim JSON rusak.
- [ ] LDR menghasilkan `light_raw` 0–4095 dan `light_percent` 0–100.
- [ ] Konstanta kalibrasi LDR dan cara menentukan gelap/terang tertulis.
- [ ] Warm-up PIR 60 detik diterapkan dan terlihat di log/OLED.
- [ ] OLED menampilkan data utama atau firmware tetap jalan dengan log bila OLED absen.
- [ ] Tombol memakai `INPUT_PULLUP` dan debounce.
- [ ] Loop tidak terhalang delay panjang.
- [ ] Build firmware dijalankan; perintah dan hasil dicatat.
- [ ] Bila PlatformIO/board tidak tersedia, status build ditandai **BELUM TERVERIFIKASI**, bukan lolos.
- [ ] Dokumentasi firmware diperbarui.

### Gerbang lulus Stage 5

- [ ] Kode firmware sesuai komponen kit dan berhasil dikompilasi, atau blocker build dicatat persis.
- [ ] Belum ada klaim sensor fisik akurat sebelum Stage 8.

**Saran commit:** `feat: read smart room sensors on ESP32`

---

## 10. Stage 6 — Firmware aktuator, logika AUTO/MANUAL, dan MQTT

**Tujuan:** ESP32 menjalankan sistem Smart Room secara mandiri dan berbicara dengan web memakai kontrak yang sama seperti simulator.

### Kerjakan

1. Aktuator:
    - LED GPIO 25 memakai PWM 0–100%.
    - Buzzer GPIO 26 mendukung konfigurasi active/passive dan level aktif yang jelas.
    - Keadaan awal saat boot aman: LED mati dan buzzer mati sebelum logika pertama berjalan.
    - Dokumentasikan resistor LED 220 Ω dan kebutuhan cek jenis buzzer.
2. Logika AUTO lokal:
    - LED 100% bila warm-up PIR selesai, `motion == true`, dan `light_percent < light_threshold`.
    - LED tetap menyala selama gerakan berlanjut.
    - LED mati bila ruangan mencapai/di atas ambang terang.
    - LED mati setelah tidak ada gerakan selama `motion_timeout`.
    - Buzzer menyala bila suhu `>= temperature_threshold`.
    - Buzzer berhenti bila suhu `<= temperature_threshold - 2`.
    - Di antara dua ambang suhu, keadaan buzzer sebelumnya dipertahankan.
3. Logika MANUAL:
    - Command/tombol LED atau buzzer mengubah mode MANUAL.
    - Pada MANUAL, sensor tetap dibaca dan dikirim, tetapi tidak menimpa LED/buzzer.
    - Command mode AUTO atau tekan lama tombol mengembalikan evaluasi otomatis.
    - Mengubah ambang/timeout tidak mengubah mode.
4. MQTT:
    - Connect WiFi 2,4 GHz dan broker dari konfigurasi lokal.
    - Reconnect WiFi/MQTT dengan jeda/backoff; jangan memanggil `WiFi.begin()` setiap putaran loop.
    - Subscribe topik commands.
    - Publish availability online setelah connect dan LWT offline.
    - Publish telemetry lengkap tiap 3 detik.
    - `message_id` memakai boot ID acak + urutan.
    - Timestamp opsional; kegagalan NTP tidak menghentikan telemetry, availability, atau command.
    - Command duplikat berdasarkan `command_id` tidak dieksekusi dua kali.
    - Nilai command divalidasi terhadap key dan rentang kontrak.
    - Semua command dibalas ACK `state`; command tidak dikenal/tidak valid dibalas `success: false`.
    - Setelah command/tombol mengubah keadaan, segera publish telemetry.
    - Dokumentasikan QoS aktual tiap arah secara jujur.
5. Keadaan yang dikirim ke web harus keadaan aktual: `mode`, `led_level`, dan `buzzer_on` mengikuti output fisik, bukan hanya perintah terakhir.
6. Perbarui `docs/MQTT.md`, `docs/FIRMWARE.md`, dan README firmware.

### Checklist Stage 6

- [ ] LED dapat diatur 0%, nilai tengah, dan 100% melalui PWM.
- [ ] Buzzer dapat dinyalakan/dimatikan sesuai jenis active/passive yang dikonfigurasi.
- [ ] Boot tidak membuat LED/buzzer menyala sesaat secara tidak terkendali.
- [ ] AUTO gelap + gerakan menyalakan LED.
- [ ] AUTO terang + gerakan tidak menyalakan LED.
- [ ] AUTO gerakan berhenti mematikan LED setelah motion timeout.
- [ ] AUTO suhu mencapai ambang menyalakan buzzer.
- [ ] AUTO suhu turun sampai ambang - 2 mematikan buzzer.
- [ ] Histeresis tidak membuat buzzer berkedip di sekitar satu nilai.
- [ ] MANUAL LED tidak ditimpa perubahan sensor.
- [ ] MANUAL buzzer tidak ditimpa perubahan suhu.
- [ ] Kembali AUTO langsung mengevaluasi kondisi sensor terakhir.
- [ ] Tombol singkat dan tekan lama bekerja sesuai Bab 2.6.
- [ ] Telemetry lengkap terkirim tiap sekitar 3 detik.
- [ ] Restart ESP32 tidak menyebabkan telemetry baru dianggap duplikat.
- [ ] Tanpa NTP/internet, telemetry dan command lokal tetap bekerja.
- [ ] Putus-sambung WiFi/broker pulih tanpa restart manual.
- [ ] Command duplikat tidak dieksekusi dua kali.
- [ ] Command tidak valid mendapat ACK gagal dan tidak mengubah output.
- [ ] Command valid mendapat ACK dan telemetry sinkron segera.
- [ ] Web menampilkan mode/LED/buzzer aktual dari telemetry.
- [ ] Build firmware dijalankan dan hasilnya dicatat.
- [ ] Dokumentasi MQTT/firmware sesuai implementasi dan QoS aktual.

### Gerbang lulus Stage 6

- [ ] Logika AUTO/MANUAL dan kontrak MQTT lolos uji simulator/logika atau uji bangku awal.
- [ ] Item yang membutuhkan rangkaian nyata dipindahkan secara eksplisit ke Stage 8 dan belum dicentang sebagai bukti fisik.

**Saran commit:** `feat: add smart room local automation and MQTT controls`

---

## 11. Stage 7 — Integrasi end-to-end dan pengujian otomatis

**Tujuan:** membuktikan web, backend, broker, simulator, dan firmware memakai kontrak yang sama; regresi penting tertangkap tes.

### Kerjakan

1. Tambahkan/perluas tes otomatis untuk:
    - Definisi preset Smart Room.
    - Validasi rentang slider.
    - Timestamp device opsional/fallback server.
    - Penolakan automation server untuk LED/buzzer Smart Room.
    - Payload simulator Smart Room dan transisi AUTO/MANUAL/histeresis bila logika dapat dipisah untuk diuji.
    - Command tidak valid dan device offline.
2. Jalankan integrasi lokal:
    - Database + Mosquitto.
    - Backend + frontend.
    - Buat akun dan device Smart Room.
    - Jalankan simulator.
    - Amati MQTT dengan MQTTX atau log broker.
    - Uji semua kontrol dari web.
    - Uji history dan export CSV.
    - Uji refresh, logout/login, dan kepemilikan antar-user.
3. Uji kegagalan:
    - Credential device salah ditolak.
    - Datastream key salah tidak membuat data palsu.
    - Command ke device offline ditolak.
    - Broker/backend restart dan pemulihan koneksi.
    - Simulator berhenti dan status offline muncul.
4. Catat hasil pada `docs/TESTING.md` atau bagian pengujian yang sudah ada: tanggal, lingkungan, skenario, hasil diharapkan, hasil aktual, status.

### Checklist Stage 7

- [ ] Tes otomatis baru benar-benar menguji perilaku Smart Room, bukan hanya auth/health.
- [ ] `npm run format:check` lolos atau kegagalan baseline dibedakan jelas.
- [ ] `npm run lint` lolos.
- [ ] `npm run typecheck` lolos.
- [ ] `npm test` lolos pada lingkungan yang dinyatakan.
- [ ] `npm run build` lolos; warning dicatat.
- [ ] Device Smart Room dapat dibuat dari UI dan preset lengkap.
- [ ] Simulator membuat device online dan 8 datastream terisi.
- [ ] Panel web berubah realtime tanpa refresh.
- [ ] Semua 6 kontrol web mendapat ACK simulator.
- [ ] Skenario AUTO terang/gelap/gerakan/timeout lolos.
- [ ] Skenario buzzer dan histeresis lolos.
- [ ] MANUAL tidak ditimpa dan kembali AUTO bekerja.
- [ ] History menampilkan data tersimpan setelah refresh.
- [ ] Export CSV berisi data yang benar.
- [ ] User lain tidak dapat melihat/mengontrol device milik user pertama.
- [ ] Credential salah ditolak.
- [ ] Command offline ditolak dengan pesan jelas.
- [ ] Status offline muncul setelah simulator berhenti.
- [ ] Restart backend/broker tidak merusak data dan koneksi pulih.
- [ ] Hasil pengujian tertulis dengan bukti, bukan hanya tanda centang.

### Gerbang lulus Stage 7

- [ ] Satu putaran demo simulator dari awal sampai akhir lolos.
- [ ] Tidak ada bug terbuka yang menghalangi pengujian hardware.
- [ ] Bug non-kritis yang tersisa dicatat dengan dampak dan rencana, bukan disembunyikan.

**Saran commit:** `test: cover smart room end-to-end flow`

---

## 12. Stage 8 — Rangkaian fisik, kalibrasi, dan pengujian hardware

**Tujuan:** membuktikan alat nyata bekerja. Stage ini membutuhkan manusia di depan rangkaian; Copilot menyiapkan panduan dan mencatat bukti, tidak mengarang hasil.

### Kerjakan

1. Buat `docs/WIRING.md` berisi:
    - Tabel kabel komponen → pin ESP32 → tegangan.
    - Diagram/tabel breadboard yang dapat diikuti.
    - Peringatan 3,3 V, PIR 5 V dari VIN, GND bersama, ADC1, resistor LED, dan jangan menghubungkan beban AC.
    - Urutan cek sebelum menyalakan: short, polaritas LED, jalur 5 V/3,3 V, kabel data USB.
2. Manusia merangkai dan memverifikasi:
    - Jenis board dan kabel USB data.
    - DHT11, LDR, PIR, OLED, buzzer, LED, tombol.
    - Jenis buzzer active/passive.
    - Alamat I2C OLED.
    - Arah perubahan nilai LDR saat ditutup/diterangi.
3. Kalibrasi:
    - Catat `light_raw` saat gelap tertutup dan terang ruangan/lampu.
    - Isi `LIGHT_RAW_DARK` dan `LIGHT_RAW_BRIGHT` dari hasil ukur, bukan tebakan.
    - Atur potensiometer PIR secukupnya dan catat posisi/efeknya.
    - Bandingkan DHT11 dengan termometer/higrometer pembanding bila tersedia; catat selisih.
4. Uji fisik satu per satu, lalu sistem utuh:
    - Serial Monitor, WiFi, MQTT, OLED.
    - Sensor berubah sesuai rangsangan.
    - LED/buzzer/tombol.
    - Web dari laptop dan HP.
    - Putus daya ESP32 dan status offline.
    - Hotspot tanpa internet bila itu rencana demo.
5. Simpan bukti: foto rangkaian, screenshot dashboard, log Serial/MQTT, tabel hasil ukur. Jangan memasukkan password/credential ke foto/log yang dibagikan.

### Checklist Stage 8

- [ ] `docs/WIRING.md` sesuai pin firmware final.
- [ ] Semua GND bersama.
- [ ] Tidak ada sinyal 5 V masuk GPIO.
- [ ] PIR mendapat 5 V dari VIN dan outputnya aman 3,3 V.
- [ ] LDR analog masuk GPIO 34/ADC1.
- [ ] LED memakai resistor 220 Ω dan polaritas benar.
- [ ] Jenis buzzer teridentifikasi dan konfigurasi firmware sesuai.
- [ ] Alamat OLED terverifikasi.
- [ ] Board terdeteksi sebagai port COM dan firmware berhasil di-upload.
- [ ] Serial Monitor 115200 terbaca normal.
- [ ] ESP32 terhubung WiFi 2,4 GHz dan mendapat IP.
- [ ] ESP32 terhubung broker pada IP laptop yang benar.
- [ ] DHT11 memberi suhu/kelembapan masuk akal dan berubah perlahan sesuai kondisi.
- [ ] LDR `light_raw` berubah saat ditutup/diterangi.
- [ ] `light_percent` turun saat gelap dan naik saat terang setelah kalibrasi.
- [ ] PIR melewati warm-up lalu mendeteksi gerakan pada jarak demo.
- [ ] OLED menampilkan data yang sama dengan web.
- [ ] LED menyala/redup/mati sesuai PWM.
- [ ] Buzzer bunyi/mati sesuai perintah dan alarm.
- [ ] Tombol singkat masuk MANUAL dan toggle LED.
- [ ] Tombol lama kembali AUTO.
- [ ] AUTO gelap + gerakan menyalakan LED fisik.
- [ ] AUTO terang tidak menyalakan LED walaupun ada gerakan.
- [ ] LED mati setelah motion timeout.
- [ ] Buzzer alarm dan histeresis terbukti, atau pengujian ambang diturunkan sementara secara tercatat lalu dikembalikan.
- [ ] Kontrol dari web laptop mendapat ACK dan mengubah alat fisik.
- [ ] Kontrol dari HP di jaringan sama bekerja.
- [ ] Cabut daya ESP32 membuat web offline sekitar 15 detik.
- [ ] Nyalakan lagi membuat device online dan telemetry lanjut tanpa duplikat hilang.
- [ ] Demo tetap bekerja pada jaringan yang direncanakan, termasuk hotspot tanpa internet bila dipakai.
- [ ] Foto/log/screenshot bukti tersimpan tanpa secret.

### Gerbang lulus Stage 8

- [ ] Manusia yang menguji menyatakan rangkaian fisik lolos berdasarkan checklist ini.
- [ ] Nilai kalibrasi final tercatat di dokumentasi/firmware.
- [ ] Tidak ada kabel longgar, panas berlebih, restart acak, atau perilaku output yang belum dijelaskan.

**Saran commit:** `docs: record smart room wiring and hardware tests`

---

## 13. Stage 9 — Dokumentasi laporan dan kesiapan demo UAS

**Tujuan:** proyek dapat dijelaskan, didemokan ulang, dan dinilai tanpa bergantung pada ingatan pembuatnya.

### Kerjakan

1. Perbarui README utama:
    - Judul dan topik Smart Room.
    - Foto/diagram sistem bila tersedia.
    - Komponen, sensor, aktuator.
    - Arsitektur dan alur uplink/downlink.
    - Cara menjalankan demo dengan tautan ke runbook.
    - Cara menjalankan simulator.
    - Batasan dan keamanan lab.
2. Pastikan dokumen berikut konsisten dengan kode final:
    - `docs/SMART_ROOM_CONTRACT.md`
    - `docs/WIRING.md`
    - `docs/MQTT.md`
    - `docs/API.md`
    - `docs/DATABASE.md`
    - `docs/FIRMWARE.md`
    - `docs/DEMO_RUNBOOK.md`
    - `docs/TESTING.md`
    - `IMPLEMENTATION_PLAN.md`
3. Siapkan bahan laporan:
    - Latar belakang masalah ruangan.
    - Tujuan dan batasan.
    - Tabel komponen dan peran.
    - Arsitektur 4 lapis dan alasan tidak memakai Blynk.
    - Flowchart logika AUTO/MANUAL.
    - Tabel pin/wiring.
    - Kontrak MQTT dan contoh payload.
    - Desain database/API/dashboard.
    - Langkah instalasi dan menjalankan.
    - Tabel pengujian: skenario, hasil diharapkan, hasil aktual, status.
    - Kendala dan solusi nyata yang ditemui.
    - Kesimpulan dan pengembangan lanjutan.
4. Latihan demo dari keadaan mati mengikuti runbook, termasuk rencana cadangan:
    - IP laptop berubah.
    - WiFi kampus client isolation.
    - Broker/backend belum jalan.
    - Sensor DHT gagal baca.
    - PIR belum selesai warm-up.
    - Dashboard HP tidak terhubung.
5. Rapikan riwayat Git: commit/PR per stage dan kontribusi anggota terlihat; jangan menggabungkan semua pekerjaan akhir menjadi satu commit raksasa.

### Checklist Stage 9

- [ ] README menjelaskan topik Smart Room, bukan hanya platform generik.
- [ ] Sensor dan aktuator final tertulis benar: DHT11, LDR, PIR, LED, buzzer.
- [ ] Tidak ada dokumen final yang masih menyebut DHT22/relay fan sebagai sistem utama.
- [ ] Diagram arsitektur sesuai implementasi.
- [ ] Tabel wiring sesuai rangkaian fisik.
- [ ] Kontrak MQTT sesuai payload nyata.
- [ ] Runbook berhasil diikuti dari keadaan mati.
- [ ] Bahan laporan lengkap dari latar belakang sampai kesimpulan.
- [ ] Tabel pengujian berisi hasil aktual Stage 7 dan 8.
- [ ] Kendala/solusi berasal dari kejadian nyata, bukan karangan.
- [ ] Batasan sistem jujur: LDR bukan lux, broker lab anonymous, akurasi DHT11, jangkauan PIR.
- [ ] Rencana cadangan demo tertulis.
- [ ] Semua anggota dapat menjelaskan bagian sistem yang akan dipresentasikan.
- [ ] Pemeriksaan otomatis final dijalankan dan hasilnya dicatat.
- [ ] Build firmware final dijalankan dan hasilnya dicatat.
- [ ] Tidak ada secret di repo, screenshot, log, atau laporan.
- [ ] Checklist seluruh stage sudah dicentang berdasarkan bukti atau item gagal memiliki catatan tindak lanjut.

### Gerbang lulus Stage 9

- [ ] Demo dari keadaan mati berhasil dalam latihan.
- [ ] Laporan dan repo saling konsisten.
- [ ] Proyek siap dipresentasikan untuk UAS Praktikum.

**Saran commit:** `docs: finalize smart room UAS documentation`

---

## 14. Format laporan akhir setiap stage

Copilot wajib memakai format ini:

```markdown
## Laporan Stage [nomor] — [nama stage]

Status: LOLOS / LOLOS DENGAN CATATAN / BELUM LOLOS

### Yang dikerjakan
- ...

### File yang diubah
- `path/file` — ringkasan perubahan

### Checklist
- Lolos: [jumlah]/[total]
- Belum lolos:
  - [ ] item — alasan dan bukti/blocker

### Bukti pemeriksaan
- `perintah` — hasil ringkas
- Pengujian manual — langkah, hasil diharapkan, hasil aktual

### Risiko/blocker
- ...

### Keputusan yang dibutuhkan manusia
- ... / Tidak ada

### Rekomendasi stage berikutnya
- Boleh lanjut ke Stage [nomor] / Jangan lanjut karena ...
```

---

## 15. Definisi selesai keseluruhan

Proyek dianggap selesai untuk UAS hanya bila semua pernyataan berikut benar:

- [ ] ESP32 membaca DHT11, LDR, dan PIR.
- [ ] ESP32 mengendalikan LED dan buzzer.
- [ ] OLED dan push button bekerja.
- [ ] Web buatan sendiri menggantikan Blynk untuk monitoring dan kontrol.
- [ ] Data melewati Mosquitto MQTT dan backend, tersimpan di database, tampil realtime, dan memiliki riwayat/grafik.
- [ ] Mode AUTO lokal bekerja untuk penerangan berbasis gerakan + cahaya dan alarm suhu berhisteresis.
- [ ] Mode MANUAL dari web/tombol tidak ditimpa otomatisasi.
- [ ] Status online/offline dan ACK command dapat dipercaya.
- [ ] Demo dari laptop dan HP pada jaringan rencana berhasil.
- [ ] Rangkaian, kalibrasi, pengujian, kendala, dan batasan terdokumentasi jujur.
- [ ] Tidak ada secret ter-commit dan tidak ada klaim hardware yang belum diuji.