# Instruksi Copilot — Web Smart Room UAS Praktikum IoT

> Dokumen kerja untuk agent Copilot di repo `reskisin65-ship-it/iot`.
> Topik: **Rancang Bangun Sistem Monitoring Aktivitas, Suhu, dan Penerangan Ruang Berbasis IoT Menggunakan ESP32**.
> **Fokus saat ini: menyelesaikan aplikasi web pengganti Blynk sampai tuntas.**
> Perakitan fisik, kalibrasi sensor, dan pengujian hardware **belum dikerjakan** pada fase ini. Fase perakitan baru dimulai setelah seluruh stage web lolos dan manusia memberi persetujuan.
> Cara pakai: salin file ini ke root repo, kerjakan **satu stage dalam satu waktu**, centang checklist hanya setelah ada bukti, lalu berhenti di gerbang stage untuk laporan sebelum lanjut.

---

## 0. Prompt siap salin untuk Copilot

```text
Baca INSTRUKSI_COPILOT_SMART_ROOM_WEB.md di root repo sampai selesai,
lalu baca docs/SMART_ROOM_IMPLEMENTATION.md sebagai acuan kontrak data.
Fokus kita sekarang hanya menyelesaikan web sampai tuntas.
Jangan memulai perakitan fisik, kalibrasi hardware, atau pengujian board.
Kerjakan hanya Stage [ISI NOMOR STAGE] pada sesi ini.
Jangan melompat ke stage berikutnya dan jangan mengganti stack yang sudah ada.
Jangan mengganti kontrak key yang sudah dipakai firmware kecuali stage ini memintanya.
Centang checklist hanya untuk item yang benar-benar selesai dan terverifikasi.
Di akhir, laporkan: file yang diubah, checklist yang lolos, bukti hasil perintah/pengujian,
item yang belum lolos, risiko/blocker, dan apakah stage berikutnya boleh dimulai.
Gunakan simulator untuk membuktikan web; jangan mengklaim hardware fisik terverifikasi.
Jangan commit .env, password WiFi, credential device, atau secret apa pun.
```

---

## 1. Konteks dan batas fase web

### 1.1 Kewajiban tugas

- Wajib **ESP32**, minimal **2 sensor** dan **2 aktuator**.
- Membuat **web pengganti Blynk** sendiri mengikuti pola dokumen referensi:
  ESP32 → Mosquitto MQTT → backend → database → WebSocket → dashboard web.
- Topik kelompok: monitoring **aktivitas, suhu, dan penerangan ruang**.
- Rencana komponen: sensor suhu/kelembapan, LDR, PIR; aktuator LED dan buzzer; OLED sebagai tampilan lokal.

### 1.2 Kondisi repo saat ini

- Stack web sudah ada: React/Vite, Express/TypeScript, PostgreSQL, Mosquitto, Socket.IO.
- Fitur generik sudah ada: auth, provisioning device, datastream, actuator, telemetry MQTT, command + acknowledgment, dashboard/widget, automation, history, CSV, dan simulator dasar.
- Firmware Smart Room sudah ada di repo dan menjadi **acuan kontrak data** untuk web, dengan logika lokal gelap + gerakan dan alarm suhu.
- Yang belum selesai di web:
  - belum ada preset Smart Room, sehingga datastream/actuator masih dibuat manual;
  - belum ada panel dashboard khusus Smart Room;
  - broker masih terikat localhost sehingga perangkat di jaringan lokal belum bisa masuk;
  - dashboard dari HP masih berpotensi mengarah ke `localhost`;
  - simulator masih dasar dan belum meniru kontrak Smart Room;
  - status offline bisa basi dan backend masih bergantung timestamp dari device;
  - tes otomatis dan dokumentasi menjalankan web belum tuntas.

### 1.3 Di luar cakupan fase web

Item berikut **sengaja ditunda** dan tidak boleh menghalangi penyelesaian web:

- merangkai breadboard dan menyambung komponen;
- upload firmware ke board fisik;
- kalibrasi LDR/PIR/sensor suhu;
- memastikan jenis sensor dan buzzer fisik;
- foto rangkaian dan pengujian alat nyata.

Web dibuktikan tuntas memakai **simulator** yang meniru kontrak firmware. Setelah gerbang akhir web lolos, barulah fase perakitan dimulai.

---

## 2. Kontrak web yang dikunci

Jangan mengubah kontrak ini tanpa persetujuan manusia. Kontrak mengikuti firmware yang sudah ada di repo.

### 2.1 Arsitektur

1. Pertahankan stack yang ada. Jangan rewrite ke framework/database/platform lain dan jangan memakai Blynk.
2. Platform generik dipertahankan; tambahkan **preset Smart Room** di atasnya.
3. Logika otomatis inti berjalan lokal di ESP32. Web memantau keadaan dan mengirim kontrol manual/mode.
4. Automation server tidak boleh menimpa `led`/`auto_mode` pada device Smart Room.
5. Command `led` berarti manual; `auto_mode: true` berarti kembali otomatis; `auto_mode: false` berarti manual.
6. Buzzer adalah alarm otomatis dan hanya ditampilkan di web, bukan kontrol manual.
7. Ambang cahaya/suhu dan tunda gerakan adalah konstanta firmware/simulator, bukan slider web pada cakupan ini.
8. `light` adalah nilai ADC mentah 0–4095, bukan lux dan bukan persen.
9. Backend memberi timestamp penerimaan bila device tidak mengirim timestamp valid, supaya demo jaringan lokal tanpa internet tetap jalan.

### 2.2 Datastream Smart Room

Preset wajib membuat 9 datastream ini persis:

| `stream_key`  | Nama tampil       | Tipe    | Unit | Catatan                              |
| ------------- | ----------------- | ------- | ---- | ------------------------------------ |
| `temperature` | Suhu udara        | number  | °C   | Boleh absen saat sensor gagal        |
| `humidity`    | Kelembapan udara  | number  | %    | Boleh absen saat sensor gagal        |
| `light`       | Cahaya (ADC LDR)  | number  | ADC  | 0–4095                               |
| `dark`        | Ruangan gelap     | boolean | —    | Hasil threshold firmware/simulator   |
| `motion`      | Aktivitas/gerakan | boolean | —    | Gerakan dalam 30 detik terakhir      |
| `led`         | LED aktual        | boolean | —    | Keadaan output LED                   |
| `buzzer`      | Buzzer aktual     | boolean | —    | Keadaan output buzzer                |
| `auto_mode`   | Mode otomatis     | boolean | —    | `true` AUTO, `false` MANUAL          |
| `dht_valid`   | Sensor suhu valid | boolean | —    | `false` wajib memunculkan peringatan |

### 2.3 Actuator Smart Room

| `actuator_key` | Nama tampil         | Tipe   | Arti                                          |
| -------------- | ------------------- | ------ | --------------------------------------------- |
| `led`          | Lampu ruangan (LED) | switch | Kontrol manual; mengirim command masuk MANUAL |
| `auto_mode`    | Mode otomatis       | switch | `true` kembali AUTO, `false` MANUAL           |

Tidak ada actuator buzzer dan tidak ada slider pada cakupan web ini.

### 2.4 MQTT dan payload

```text
iot/v1/devices/{device_code}/telemetry
iot/v1/devices/{device_code}/commands
iot/v1/devices/{device_code}/state
iot/v1/devices/{device_code}/availability
```

Contoh telemetry dari simulator/perangkat:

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

- Telemetry tiap 3 detik; suhu/kelembapan boleh absen saat `dht_valid=false`.
- `timestamp` device opsional; backend memakai waktu penerimaan bila absen/tidak valid.
- `message_id` unik setelah restart: boot ID acak + nomor urut.
- Command memakai `command_id`, `schema_version`, `actuator`, `value` boolean, `issued_at`, `expires_at`.
- Setiap command dibalas ACK ke topik `state`; command tidak valid dibalas `success: false`.
- Setelah command mengubah keadaan, simulator/perangkat segera mengirim telemetry terbaru.
- Availability memakai credential dan tidak retained; backend menandai offline dari `last_seen` basi.

### 2.5 Perilaku yang harus ditiru simulator

- Awal AUTO.
- LED menyala hanya bila `dark && motion` dalam 30 detik terakhir.
- Buzzer menyala bila suhu `> 30 °C`, mati bila `<= 29 °C`, dipertahankan di antaranya.
- `dht_valid=false` menghilangkan suhu/kelembapan dan mematikan buzzer.
- Command `led` masuk MANUAL; `auto_mode=true` kembali AUTO.

---

## 3. Aturan kerja agent

- [ ] Fokus hanya web: backend, frontend, broker lokal, simulator, tes, dan dokumentasi web.
- [ ] Jangan memulai perakitan, kalibrasi, upload board, atau pengujian hardware pada fase ini.
- [ ] Kerjakan stage berurutan; jangan mulai stage berikutnya sebelum gerbang stage ini lolos atau blocker dilaporkan jelas.
- [ ] Buat branch per stage, contoh `stage-1-smart-room-preset`, kecuali manusia meminta cara lain.
- [ ] Satu stage idealnya satu commit/PR fokus; jangan refactor besar yang tidak diminta.
- [ ] Sebelum mengubah kode, baca file terkait, `IMPLEMENTATION_PLAN.md`, dan `docs/SMART_ROOM_IMPLEMENTATION.md`.
- [ ] Jangan menghapus fitur generik yang sudah ada kecuali instruksi stage menyebutkannya.
- [ ] Jangan mengubah kontrak Bab 2 tanpa persetujuan manusia.
- [ ] Jangan commit `.env`, password, credential device, token, atau secret lokal.
- [ ] Jangan centang item tanpa bukti perintah, tes, screenshot, log, atau pengamatan.
- [ ] Bila pemeriksaan tidak bisa dijalankan, tulis perintah, error, dan status **BELUM TERVERIFIKASI**.
- [ ] Perbarui dokumentasi pada stage yang sama dengan perubahan perilaku.
- [ ] Laporan akhir stage memakai format Bab 11.

---

## 4. Stage 0 — Baseline dan penguncian kontrak web

**Tujuan:** memastikan kondisi awal web tercatat dan semua pekerjaan berikutnya memakai kontrak yang sama.

### Kerjakan

1. Catat branch, commit HEAD, versi Node/npm, dan status working tree.
2. Jalankan pemeriksaan baseline tanpa mengubah perilaku.
3. Buat/perbarui `docs/SMART_ROOM_WEB_CONTRACT.md` berisi ringkasan Bab 2.
4. Perbarui `IMPLEMENTATION_PLAN.md`: fokus sekarang menyelesaikan web; perakitan fisik dimulai setelah gerbang akhir web.
5. Pastikan tidak ada dokumen aktif yang memberi kontrak key berbeda untuk web Smart Room.

### Checklist Stage 0

- [ ] Repo `reskisin65-ship-it/iot`, branch, dan HEAD tercatat.
- [ ] Working tree awal bersih, atau perubahan manusia dicatat dan tidak ditimpa.
- [ ] `npm run format:check` dijalankan; hasil dicatat apa adanya.
- [ ] `npm run lint` dijalankan; hasil dicatat apa adanya.
- [ ] `npm run typecheck` dijalankan; hasil dicatat apa adanya.
- [ ] `npm test` dijalankan; hasil dan kebutuhan database/broker dicatat apa adanya.
- [ ] `npm run build` dijalankan; hasil dan warning dicatat apa adanya.
- [ ] Kontrak web tertulis di `docs/SMART_ROOM_WEB_CONTRACT.md` dan sama dengan Bab 2.
- [ ] Rencana fase jelas: web tuntas dulu, perakitan sesudahnya.
- [ ] Tidak ada secret masuk commit.
- [ ] Tidak ada perubahan perilaku aplikasi pada stage ini.

### Gerbang lulus Stage 0

- [ ] Baseline lolos/gagal dibedakan jelas.
- [ ] Kontrak web terkunci.
- [ ] Manusia menyetujui lanjut Stage 1, atau blocker baseline diputuskan tindak lanjutnya.

**Saran commit:** `docs: lock smart room web contract and baseline`

---

## 5. Stage 1 — Preset Smart Room di backend

**Tujuan:** device Smart Room dibuat sekali klik dengan key yang persis sama seperti kontrak, tanpa provisioning manual.

### Kerjakan

1. Tambahkan migrasi baru, jangan mengubah migrasi lama:
   - `devices.template` default `generic`; nilai `generic` dan `smart_room`.
2. Definisikan preset terpusat di backend sesuai Bab 2.2 dan 2.3:
   - 9 datastream dengan nama, tipe, dan unit benar.
   - 2 switch actuator `led` dan `auto_mode`, state awal `led=false`, `auto_mode=true`.
3. Perluas pembuatan device agar menerima `template: "smart_room"` opsional:
   - Device + datastream + actuator dibuat dalam satu transaksi.
   - Credential hanya ditampilkan sekali.
   - Device generik tetap bekerja seperti sebelumnya.
4. Tambahkan `POST /api/v1/devices/:deviceId/apply-smart-room-preset` untuk device lama:
   - Autentikasi dan cek kepemilikan wajib.
   - Idempoten: panggilan kedua tidak menggandakan dan tidak menghapus riwayat/data lain.
   - Item yang sudah ada dilaporkan, bukan ditimpa membabi buta.
   - Mengatur `template='smart_room'`.
5. Cegah automation server menargetkan `led`/`auto_mode` pada device `smart_room`; beri pesan error jelas.
6. Perbarui `docs/API.md` dan `docs/DATABASE.md`.
7. Tambahkan tes definisi preset dan idempotensi sejauh dapat diuji jujur.

### Checklist Stage 1

- [ ] Migrasi baru berjalan; migrasi lama tidak diubah.
- [ ] Device generik masih bisa dibuat.
- [ ] Device Smart Room baru otomatis memiliki tepat 9 datastream sesuai Bab 2.2.
- [ ] Device Smart Room baru otomatis memiliki tepat 2 actuator `led` dan `auto_mode`.
- [ ] Tipe dan unit benar; `light` berunit ADC, bukan lux/persen.
- [ ] Credential hanya muncul saat pembuatan/rotasi dan tidak tersimpan plaintext.
- [ ] Apply-preset menolak bukan pemilik.
- [ ] Apply-preset dua kali tidak membuat duplikat.
- [ ] Apply-preset tidak menghapus datastream/actuator/riwayat lain.
- [ ] Telemetry contoh Bab 2.4 tersimpan untuk semua key.
- [ ] Telemetry tanpa suhu/kelembapan saat `dht_valid=false` tetap diterima untuk key lain.
- [ ] Automation server untuk `led`/`auto_mode` Smart Room ditolak jelas.
- [ ] Automation device generik tidak rusak.
- [ ] Dokumentasi API/database diperbarui.
- [ ] Format, lint, typecheck, test, dan build dijalankan; hasil dicatat.

### Gerbang lulus Stage 1

- [ ] Bukti API/query menunjukkan preset lengkap dan idempoten.
- [ ] Key preset sama persis dengan kontrak Bab 2.
- [ ] Tidak ada regresi device generik.

**Saran commit:** `feat: add smart room preset to backend`

---

## 6. Stage 2 — Panel Smart Room di frontend

**Tujuan:** dashboard Smart Room jelas, lengkap, dan siap didemokan memakai simulator.

### Kerjakan

1. Form tambah device: pilihan template **Generik** atau **Smart Room**.
2. Device lama: tombol **Terapkan preset Smart Room** dengan konfirmasi dan pesan hasil.
3. Panel khusus device `smart_room`:
   - Status ONLINE/OFFLINE, last seen, peringatan data basi >15 detik.
   - Mode AUTO/MANUAL dari `auto_mode`.
   - Suhu, kelembapan, cahaya ADC, badge Gelap/Terang, badge Ada/Tidak ada aktivitas.
   - Keadaan aktual LED dan buzzer dari telemetry.
   - Peringatan jelas bila `dht_valid=false`; nilai lama tidak ditampilkan seolah baru.
4. Kontrol:
   - Switch `led` dengan penjelasan mengirimnya masuk MANUAL.
   - Switch `auto_mode` dengan label kembali ke otomatis.
   - Status menunggu ACK, berhasil, gagal, timeout.
   - Kontrol nonaktif saat offline beserta alasannya.
5. Grafik riwayat suhu, kelembapan, dan cahaya ADC dapat dibedakan; boolean ditampilkan sebagai status, bukan dipaksa ke sumbu numerik yang sama.
6. Pertahankan halaman generik, widget, history, dan CSV. Jangan tampilkan data demo palsu.

### Checklist Stage 2

- [ ] Pilihan template tersedia saat membuat device.
- [ ] Device Smart Room dari UI langsung memiliki preset lengkap.
- [ ] Apply-preset dari UI aman dipanggil ulang.
- [ ] Panel khusus hanya tampil untuk `smart_room`.
- [ ] Sembilan nilai Smart Room tampil dari API/telemetry.
- [ ] Badge gelap/terang dan aktivitas berubah sesuai data.
- [ ] Mode AUTO/MANUAL tampil jelas.
- [ ] LED/buzzer yang tampil adalah keadaan aktual telemetry.
- [ ] `dht_valid=false` memunculkan peringatan.
- [ ] Data >15 detik ditandai basi.
- [ ] Switch `led` dan `auto_mode` mengirim boolean ke key yang benar.
- [ ] UI menampilkan menunggu ACK dan hasil akhir.
- [ ] Device offline menonaktifkan kontrol dengan alasan terlihat.
- [ ] Refresh memuat nilai terakhir dari backend.
- [ ] Grafik tidak mencampur boolean ke sumbu numerik.
- [ ] Tampilan HP dan desktop dapat dipakai tanpa overflow.
- [ ] Format, lint, typecheck, test, dan build dijalankan; hasil dicatat.

### Gerbang lulus Stage 2

- [ ] Alur UI membuat device sampai panel tampil dibuktikan screenshot/catatan uji.
- [ ] Payload dua kontrol sesuai kontrak, dibuktikan network log/API/command history.
- [ ] Belum ada klaim hardware fisik.

**Saran commit:** `feat: add smart room dashboard panel`

---

## 7. Stage 3 — Broker jaringan lokal, akses HP, dan ketahanan backend

**Tujuan:** web, broker, simulator, dan nantinya ESP32 dapat berkomunikasi pada jaringan lokal yang sama; dashboard dapat dibuka dari HP.

### Kerjakan

1. Mosquitto Docker untuk lab:
   - Port host `1883:1883`, bukan `127.0.0.1:1883:1883`.
   - `listener 1883 0.0.0.0`.
   - PostgreSQL tetap hanya localhost.
   - Peringatan besar: anonymous hanya jaringan lab tepercaya, jangan expose internet.
2. Dashboard HP:
   - Frontend tidak default ke `http://localhost:4000` saat dibuka dari HP.
   - Gunakan proxy Vite `/api` dan `/socket.io`, atau konfigurasi origin setara yang terdokumentasi.
   - Socket.IO mengikuti origin yang sama bila tanpa konfigurasi khusus.
   - Backend listen eksplisit `0.0.0.0`.
3. Timestamp backend:
   - `timestamp` telemetry/state/availability opsional.
   - Absen/tidak valid memakai waktu penerimaan server.
   - Payload lama bertimestamp valid tetap diterima.
4. Offline basi:
   - Job berkala menandai offline bila `last_seen` >15 detik dan emit status ke pemilik.
   - Telemetry/availability berikutnya mengembalikan online.
5. Buat `docs/WEB_RUNBOOK.md`: urutan menyalakan database, broker, backend, frontend, simulator; cara cari IP laptop; firewall Windows port 1883/4000/5173 jaringan Private; alamat laptop/HP; cek `/health`, `/ready`, log Mosquitto, MQTTX; pemulihan bila IP berubah.
6. Selaraskan README dan `docs/DEPLOYMENT.md`.

### Checklist Stage 3

- [ ] Mosquitto dapat dihubungi perangkat lain di jaringan lokal.
- [ ] PostgreSQL tidak terbuka ke jaringan lokal.
- [ ] Peringatan keamanan broker anonymous tertulis.
- [ ] Dashboard dibuka dari HP memakai IP laptop.
- [ ] API dan Socket.IO dari HP terhubung, tidak ke localhost HP.
- [ ] Telemetry tanpa timestamp tersimpan dengan waktu server.
- [ ] Payload lama bertimestamp valid tetap diterima.
- [ ] State/availability tanpa timestamp tidak error.
- [ ] Berhenti mengirim >15 detik membuat device offline di UI.
- [ ] Mengirim lagi membuat device online.
- [ ] Runbook web dapat diikuti orang lain tanpa menebak urutan/port/IP.
- [ ] Client isolation WiFi kampus dan firewall dijelaskan.
- [ ] Pemeriksaan otomatis dijalankan ulang; hasil dicatat.

### Gerbang lulus Stage 3

- [ ] Bukti akses dashboard HP dan broker jaringan lokal dicatat, atau item jaringan ditandai menunggu manusia dengan langkah uji persis.
- [ ] Online/offline tidak bergantung hanya pesan terakhir perangkat.
- [ ] Web siap dibuktikan memakai simulator pada Stage 4.

**Saran commit:** `fix: make web and broker reachable on lab network`

---

## 8. Stage 4 — Simulator Smart Room

**Tujuan:** membuktikan web tuntas tanpa menunggu perakitan, memakai simulator yang meniru kontrak dan logika perangkat.

### Kerjakan

1. Simulator mengirim tiap 3 detik: `temperature`, `humidity`, `light`, `dark`, `motion`, `led`, `buzzer`, `auto_mode`, `dht_valid`.
2. `message_id` unik boot + urutan; availability online/offline dan pesan terakhir offline tetap ada.
3. Tiru perilaku Bab 2.5 persis.
4. Command `led` masuk MANUAL; `auto_mode=true` kembali AUTO; `auto_mode=false` MANUAL. Setelah command, ACK lalu segera kirim telemetry.
5. Sediakan skenario berulang yang terdokumentasi:
   - terang + ada gerakan;
   - gelap + ada gerakan;
   - gerakan berhenti;
   - suhu melewati ambang;
   - suhu turun melewati histeresis;
   - sensor suhu gagal;
   - kontrol manual lalu kembali AUTO.
6. Simulator tetap opt-in memakai device code + credential `.env`; bukan data demo bawaan aplikasi.
7. Perbarui README simulator.

### Checklist Stage 4

- [ ] Simulator menolak jalan tanpa device code/credential.
- [ ] Device berubah online dan 9 datastream terisi.
- [ ] Panel/grafik web bergerak tanpa refresh.
- [ ] Gelap + gerakan membuat LED AUTO menyala.
- [ ] Terang + gerakan membuat LED AUTO mati.
- [ ] Gerakan berhenti membuat LED mati setelah sekitar 30 detik.
- [ ] Suhu >30 membuat buzzer menyala.
- [ ] Suhu <=29 membuat buzzer mati; di antara ambang keadaan dipertahankan.
- [ ] Skenario sensor gagal menampilkan peringatan dan buzzer mati.
- [ ] Command LED manual masuk MANUAL dan tidak ditimpa telemetry berikutnya.
- [ ] `auto_mode=true` mengevaluasi ulang kondisi.
- [ ] Semua command ACK dan tercatat acknowledged.
- [ ] Stop simulator membuat offline sekitar 15 detik.
- [ ] Restart simulator tidak dibuang sebagai duplikat.
- [ ] Dokumentasi simulator sesuai perilaku.
- [ ] Pemeriksaan otomatis dijalankan; hasil dicatat.

### Gerbang lulus Stage 4

- [ ] Satu putaran skenario lengkap web + simulator dibuktikan log/screenshot/catatan waktu.
- [ ] Tidak ada kebutuhan hardware fisik untuk membuktikan perilaku web.

**Saran commit:** `feat: simulate smart room device for web testing`

---

## 9. Stage 5 — Integrasi web end-to-end dan pengujian otomatis

**Tujuan:** membuktikan seluruh web bekerja sebagai satu sistem dan regresi penting tertangkap tes.

### Kerjakan

1. Tes otomatis untuk preset, key kontrak, timestamp opsional, automation guard, payload/transisi simulator, command invalid, dan device offline.
2. Integrasi lokal: database, Mosquitto, backend, frontend, akun, device Smart Room, simulator, MQTTX/log broker.
3. Uji panel, dua kontrol, history, CSV, refresh, logout/login, kepemilikan antar-user, akses HP.
4. Uji kegagalan: credential salah, key salah, command offline, restart broker/backend, simulator berhenti.
5. Catat hasil di `docs/TESTING.md`: tanggal, lingkungan, skenario, hasil diharapkan, hasil aktual, status.

### Checklist Stage 5

- [ ] Tes otomatis menguji perilaku Smart Room, bukan hanya auth/health.
- [ ] Format, lint, typecheck, test, build dijalankan; hasil dicatat.
- [ ] Device Smart Room dari UI memiliki preset lengkap.
- [ ] Simulator online dan 9 datastream terisi.
- [ ] Panel berubah realtime tanpa refresh.
- [ ] Kontrol `led` dan `auto_mode` ACK.
- [ ] Skenario terang/gelap/gerakan/tunda mati lolos.
- [ ] Skenario buzzer/histeresis/sensor gagal lolos.
- [ ] MANUAL tidak ditimpa dan kembali AUTO bekerja.
- [ ] History bertahan setelah refresh; CSV benar.
- [ ] User lain tidak dapat melihat/mengontrol device user pertama.
- [ ] Credential salah ditolak; key salah tidak membuat data palsu.
- [ ] Command offline ditolak jelas.
- [ ] Offline muncul setelah simulator berhenti.
- [ ] Restart backend/broker pulih tanpa merusak data.
- [ ] Dashboard dan kontrol bekerja dari HP.
- [ ] Hasil pengujian tertulis dengan bukti.

### Gerbang lulus Stage 5

- [ ] Demo web + simulator dari awal sampai akhir lolos.
- [ ] Tidak ada bug web terbuka yang menghalangi pemakaian dengan perangkat nyata nanti.
- [ ] Bug non-kritis tersisa dicatat dampak dan rencananya.

**Saran commit:** `test: cover smart room web end-to-end flow`

---

## 10. Stage 6 — Penyelesaian total web dan dokumentasi

**Tujuan:** web dinyatakan selesai total dan dapat dijalankan ulang oleh anggota kelompok lain tanpa bantuan pembuatnya.

### Kerjakan

1. README utama: topik Smart Room, arsitektur web, komponen rencana, cara menjalankan web + simulator, tautan runbook, batasan, keamanan lab.
2. Konsistensikan `SMART_ROOM_WEB_CONTRACT.md`, `API.md`, `DATABASE.md`, `MQTT.md`, `WEB_RUNBOOK.md`, `TESTING.md`, `IMPLEMENTATION_PLAN.md`.
3. Latihan menjalankan web dari keadaan mati mengikuti runbook:
   database → broker → backend → frontend → buat/login akun → device Smart Room → simulator → panel → kontrol → history/CSV → HP.
4. Siapkan rencana cadangan demo web: IP laptop berubah, port terpakai, broker/backend belum jalan, credential simulator salah, HP tidak terhubung, data basi.
5. Rapikan riwayat Git per stage agar kontribusi terlihat.
6. Tulis status akhir web di `IMPLEMENTATION_PLAN.md`: selesai, bukti pengujian, batasan, dan pekerjaan fase perakitan yang belum dimulai.

### Checklist Stage 6

- [ ] README menjelaskan web Smart Room dan cara menjalankannya.
- [ ] Semua dokumen web konsisten dengan kontrak dan kode.
- [ ] Runbook berhasil diikuti dari keadaan mati.
- [ ] Demo web + simulator berhasil dari laptop.
- [ ] Demo web + simulator berhasil dari HP.
- [ ] Preset, panel, kontrol, ACK, realtime, history, dan CSV terbukti.
- [ ] Skenario otomatis dan manual terbukti melalui simulator.
- [ ] Status online/offline dan data basi terbukti.
- [ ] Keamanan dasar terbukti: login, kepemilikan device, credential tidak plaintext, secret tidak ter-commit.
- [ ] Pemeriksaan otomatis final dijalankan dan dicatat.
- [ ] Batasan web tertulis jujur, termasuk broker lab anonymous dan `light` berupa ADC.
- [ ] Rencana cadangan demo web tertulis.
- [ ] Semua checklist Stage 0–6 dicentang berbasis bukti atau tindak lanjutnya tercatat.
- [ ] Status "web selesai total" tertulis di `IMPLEMENTATION_PLAN.md`.

### Gerbang akhir fase web

- [ ] **Web selesai total** berdasarkan checklist Stage 0–6.
- [ ] Manusia menyetujui web selesai.
- [ ] Fase perakitan boleh direncanakan sesudah gerbang ini; jangan memulainya dalam stage web.

**Saran commit:** `docs: finalize smart room web`

---

## 11. Fase berikutnya — perakitan fisik

> **Belum dikerjakan sekarang.** Bagian ini hanya penanda urutan agar fokus web tidak tercampur. Buat instruksi/checklist perakitan tersendiri setelah gerbang akhir fase web lolos dan manusia memberi persetujuan.

Inventaris kit yang dilampirkan pemilik proyek: ESP32, breadboard 830 titik MB102, OLED, modul DHT11, kabel jumper male-male 20 dan male-female 20, buzzer, modul LDR, resistor 10k/100k/220 ohm masing-masing 5, LED merah/kuning/hijau masing-masing 5, push button 5, PIR HC-SR501, dan infrared obstacle module. Foto produk juga memperlihatkan modul relay dan kabel USB, tetapi daftar isi paket tidak menyebut relay, jadi keberadaannya wajib dicek pada barang nyata dan tidak boleh diandalkan sebelum terverifikasi. Sensor suhu kit adalah **DHT11**, sehingga firmware wajib disesuaikan dari konfigurasi DHT22 saat fase perakitan dimulai; kontrak web tidak berubah.

Garis besar fase perakitan nanti:

- [ ] Memastikan komponen fisik yang benar-benar tersedia, termasuk relay pada foto produk.
- [ ] Menyesuaikan firmware dengan komponen dan pin final.
- [ ] Merangkai ESP32, sensor, LED, buzzer, dan OLED.
- [ ] Upload firmware dan menghubungkannya ke broker/web yang sudah selesai.
- [ ] Kalibrasi cahaya dan gerakan.
- [ ] Menguji sistem fisik end-to-end.
- [ ] Menyelesaikan laporan UAS dengan foto, hasil ukur, dan screenshot nyata.

---

## 12. Format laporan akhir setiap stage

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

## 13. Definisi web selesai total

Web dianggap selesai total hanya bila semua pernyataan berikut benar:

- [ ] Device Smart Room dibuat sekali klik dengan preset lengkap.
- [ ] Dashboard menampilkan suhu, kelembapan, cahaya ADC, gelap/terang, aktivitas, LED, buzzer, mode, validitas sensor, dan status online/offline.
- [ ] Data simulator melewati Mosquitto dan backend, tersimpan di database, tampil realtime, dan memiliki riwayat/grafik/CSV.
- [ ] Kontrol `led` dan `auto_mode` bekerja dengan ACK.
- [ ] Perilaku AUTO/MANUAL, tunda gerakan, alarm suhu, dan histeresis terbukti melalui simulator.
- [ ] Dashboard dan kontrol bekerja dari laptop dan HP pada jaringan lokal.
- [ ] Status offline/data basi dan peringatan sensor gagal dapat dipercaya.
- [ ] Login, kepemilikan device, dan credential device aman pada cakupan lab.
- [ ] Runbook dan dokumentasi web dapat diikuti anggota lain dari keadaan mati.
- [ ] Tidak ada secret ter-commit dan tidak ada klaim hardware fisik yang belum diuji.
