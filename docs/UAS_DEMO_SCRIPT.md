# Skrip Demo UAS — Smart Room Web

Dokumen ini adalah urutan demo dari keadaan mati. Gunakan Windows
PowerShell dan layanan native. Docker tidak diperlukan.

## Persiapan

- PostgreSQL 17+ sudah terpasang dan dapat dijalankan sebagai service.
- Mosquitto 2.x native sudah terpasang.
- Node.js 20 LTS dan npm 10+ sudah terpasang.
- Repository sudah dibuka di `D:\iot`.
- `.env` sudah dibuat dari `.env.example`.
- `frontend/.env.local` tidak mengarahkan API ke `localhost:4000`.

Jangan memasukkan credential nyata, password Wi-Fi, atau secret ke dokumen
ini. Credential simulator hanya ditulis di `.env` lokal.

## 1. Mulai PostgreSQL

Jalankan PostgreSQL dari Windows Services atau service manager yang digunakan
oleh instalasi lokal. Pastikan database `iot_control_center` dan user
`iot_user` tersedia.

Periksa:

```powershell
Test-NetConnection 127.0.0.1 -Port 5432
```

## 2. Mulai Mosquitto native

Gunakan konfigurasi repository:

```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c "D:\iot\infrastructure\mosquitto\config\mosquitto.conf" -v
```

Konfigurasi lab bersifat anonymous dan hanya untuk jaringan tepercaya.
Jangan expose port 1883 ke internet.

Periksa:

```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 127.0.0.1 -p 1883 -t "uas/demo" -m "ok"
```

## 3. Install dan migrasi

Jalankan satu per satu:

```powershell
npm install
npm run migrate --workspace backend
```

## 4. Mulai backend dan frontend

```powershell
npm run dev
```

Tunggu log backend `IoT Control Center API listening` dan `MQTT broker
connected`.

Periksa satu per satu:

```powershell
curl.exe http://localhost:4000/health
curl.exe http://localhost:4000/ready
curl.exe http://localhost:5173
```

## 5. Buat akun dan device Smart Room

1. Buka `http://localhost:5173`.
2. Pilih Create account.
3. Buat akun demo UAS.
4. Buka My Devices.
5. Pilih Daftarkan perangkat.
6. Pilih template Smart Room.
7. Simpan device code dan credential satu kali.

Pastikan device memiliki tepat 9 datastream dan 2 actuator:

- datastream: temperature, humidity, light, dark, motion, led, buzzer,
  auto_mode, dht_valid;
- actuator: led dan auto_mode.

## 6. Jalankan simulator

Isi `.env` lokal:

```dotenv
SIMULATOR_DEVICE_CODE=ESP32-XXXXXXXX
SIMULATOR_DEVICE_CREDENTIAL=credential-satu-kali
SIMULATOR_SCENARIO=cycle
```

Terminal baru:

```powershell
npm run simulate:device --workspace backend
```

Simulator harus menolak jika device code atau credential tidak ada.

## 7. Demo panel

1. Buka detail device Smart Room.
2. Tunjukkan status ONLINE dan 9 nilai.
3. Tunjukkan grafik suhu, kelembapan, dan cahaya ADC.
4. Tunjukkan perubahan gelap/terang dan aktivitas.
5. Tunjukkan LED AUTO mengikuti gelap + gerakan.
6. Tunjukkan buzzer suhu tinggi dan kembali mati.
7. Tunjukkan `dht_valid=false` memunculkan peringatan.

Tidak perlu refresh untuk melihat perubahan realtime.

## 8. Demo kendali

Gunakan `SIMULATOR_SCENARIO=manual_auto`.

1. Tunggu kondisi gelap + gerakan dan LED ON.
2. Klik switch LED untuk mengirim `led=false`.
3. Tunjukkan ACK diterima dan mode menjadi MANUAL.
4. Klik switch mode otomatis untuk mengirim `auto_mode=true`.
5. Tunjukkan ACK diterima dan mode kembali AUTO.

Klik berurutan normal tidak boleh menghasilkan HTTP 429.

## 9. History dan CSV

1. Buka History.
2. Pilih device Smart Room.
3. Terapkan rentang waktu lokal.
4. Pastikan baris telemetry muncul setelah refresh.
5. Klik Export CSV.
6. Buka file CSV dan pastikan kolom `recorded_at`, `stream_key`,
   `numeric_value`, `boolean_value`, `string_value`, dan `unit`.

## 10. Stop dan recovery

Stop simulator dengan Ctrl+C. Tunggu lebih dari 15 detik dan pastikan device
menjadi OFFLINE. Jalankan simulator lagi dan pastikan status kembali ONLINE.

Jika backend atau broker restart:

1. Pastikan PostgreSQL tetap jalan.
2. Jalankan Mosquitto native lagi.
3. Jalankan `npm run dev`.
4. Periksa `/health` dan `/ready`.
5. Pastikan history lama tetap tersedia.

## 11. Bukti yang harus disimpan

- Screenshot akun, device, dan panel Smart Room.
- Screenshot status ONLINE/OFFLINE.
- Screenshot peringatan DHT gagal.
- Screenshot ACK `led` dan `auto_mode`.
- Screenshot history dan CSV.
- Log terminal backend/Mosquitto.
- Catatan tanggal dan waktu.

Simpan bukti di tempat laporan UAS, bukan di repository.

## Batasan

- Akses HP dan perangkat lain di WiFi belum dibuktikan oleh manusia.
- Docker Compose belum diuji karena Docker tidak tersedia.
- Hardware ESP32, sensor, buzzer, LED fisik, dan kalibrasi belum diuji.
- Broker lab anonymous hanya untuk jaringan tepercaya.
