# Implementasi Sistem Monitoring Smart Room

Dokumen ini menjadi acuan untuk menyesuaikan repository `IoT Control Center`
dengan deskripsi proyek UAS Praktikum IoT:

- Judul: **Rancang Bangun Sistem Monitoring Aktivitas, Suhu, dan Penerangan
  Ruang Berbasis IoT Menggunakan ESP32**
- Topik: **Smart Room Monitoring**
- Aktivitas didefinisikan sebagai ada atau tidaknya orang di ruangan yang
  dideteksi oleh sensor gerak PIR.

## 1. Tujuan

1. Memantau suhu dan kelembapan ruangan secara real-time.
2. Menyalakan dan mematikan lampu otomatis berdasarkan cahaya dan keberadaan
   orang.
3. Mendeteksi keberadaan orang atau gerakan.
4. Menampilkan data pada OLED dan dashboard web.
5. Memberi peringatan buzzer ketika suhu melebihi batas.
6. Menyimpan telemetri dan status sistem secara terus-menerus.

## 2. Komponen yang Direncanakan

| Jenis          | Komponen                    | Keterangan                             |
| -------------- | --------------------------- | -------------------------------------- |
| Mikrokontroler | ESP32 DevKit                | Wi-Fi 2.4 GHz, pemrosesan sensor, MQTT |
| Sensor 1       | DHT11 atau DHT22            | Suhu dan kelembapan ruangan            |
| Sensor 2       | Modul LDR                   | Intensitas cahaya ruangan              |
| Sensor 3       | PIR HC-SR501                | Aktivitas atau gerakan                 |
| Aktuator 1     | LED dengan resistor 220 ohm | Simulasi lampu ruangan                 |
| Aktuator 2     | Buzzer aktif atau pasif     | Peringatan suhu tinggi                 |
| Tampilan       | OLED SSD1306 128x64 I2C     | Tampilan lokal                         |
| Input tambahan | Push button                 | Mode atau kendali manual               |

DHT22 lebih akurat daripada DHT11. Dokumentasi, firmware, laporan, dan
pengujian harus konsisten menggunakan satu jenis sensor yang benar-benar
dipasang.

Catatan: LED dianggap aktuator simulasi lampu. Lampu fisik nyata memerlukan
relay atau modul daya yang sesuai. Buzzer hanya boleh digunakan setelah dosen
mengonfirmasi penerimaannya sebagai aktuator.

## 3. Kondisi Implementasi Saat Ini

Implementasi saat ini dapat dilihat pada:

- Firmware: [main.cpp](../firmware/esp32-smart-room/src/main.cpp)
- Dokumentasi firmware: [FIRMWARE.md](FIRMWARE.md)
- Arsitektur: [ARCHITECTURE.md](ARCHITECTURE.md)
- MQTT: [MQTT.md](MQTT.md)
- Database: [DATABASE.md](DATABASE.md)

### Sudah tersedia

- ESP32 DevKit.
- DHT22 pada GPIO 4.
- LED sebagai aktuator `led`.
- Telemetri suhu dan kelembapan.
- MQTT melalui Mosquitto.
- PostgreSQL untuk penyimpanan telemetri, perangkat, aktuator, dan perintah.
- REST API dan autentikasi pengguna.
- Socket.IO untuk pembaruan real-time.
- Dashboard React, riwayat telemetri, CSV, dan otomasi server.
- Status perangkat online/offline dan acknowledgement perintah.

### Implementasi firmware yang sudah ditambahkan

- DHT22 pada GPIO 4.
- LDR analog pada GPIO 34 (ADC1).
- PIR pada GPIO 27.
- LED pada GPIO 2 dengan resistor seri 220 ohm.
- Buzzer aktif pada GPIO 25.
- OLED SSD1306 I2C pada GPIO 21/22, alamat 0x3C (opsional saat boot).
- Lampu otomatis: gelap dan ada deteksi gerakan dalam 30 detik terakhir.
- Lampu mati jika terang atau tidak ada gerakan selama 30 detik.
- Buzzer otomatis menyala di atas 30°C dan mati pada atau di bawah 29°C.
- Kendali LED manual melalui MQTT, serta command `auto_mode: true` untuk
  mengaktifkan kembali otomasi.
- Telemetri berisi suhu, kelembapan, ADC LDR, kondisi gelap, gerakan, LED,
  buzzer, mode otomasi, dan validitas DHT.

Push button tetap opsional dan belum ditambahkan.

### Belum diverifikasi

- Kompilasi firmware dengan PlatformIO dan unggah ke board fisik.
- Kalibrasi threshold LDR sesuai modul dan kondisi ruangan.
- Verifikasi wiring/tegangan modul yang benar-benar digunakan.
- Integrasi end-to-end perangkat fisik, broker, backend, dan dashboard.
- Konfirmasi dosen bahwa LED dan buzzer diterima sebagai dua aktuator.

## 4. Implementasi dan Kebutuhan Integrasi yang Tersisa

1. DHT22, LDR pada ADC1, dan PIR pada GPIO digital ditangani firmware.
2. LED, buzzer, dan OLED sudah ditambahkan ke firmware; keberhasilan operasi
   fisiknya masih perlu diuji pada perangkat.
3. Logika lampu dan buzzer berjalan lokal pada ESP32, terlepas dari backend.
4. Backend menerima dan menyimpan data berikut setelah datastream dibuat:
   - suhu;
   - kelembapan;
   - intensitas cahaya;
   - ada/tidaknya gerakan;
   - status gelap/terang;
   - status LED dan buzzer;
   - status mode otomatis.
5. Dashboard generik yang ada dapat menampilkan telemetri serta mengirim
   command setelah datastream dan actuator dibuat untuk device terkait.

## 5. Koneksi Pin Firmware

Firmware menggunakan pin berikut. Sesuaikan konstanta di `main.cpp` dan
dokumentasi bila wiring board yang dirakit berbeda:

| Perangkat            | Sinyal                 | Pin ESP32 | Catatan                                 |
| -------------------- | ---------------------- | --------- | --------------------------------------- |
| DHT22                | DATA                   | GPIO 4    | Firmware dikonfigurasi untuk DHT22      |
| LDR analog           | AO                     | GPIO 34   | ADC1; kalibrasikan threshold            |
| PIR HC-SR501         | OUT                    | GPIO 27   | VIN 5V, output umumnya 3.3V             |
| LED lampu            | Anoda melalui resistor | GPIO 2    | Resistor pembatas 220 ohm               |
| Buzzer aktif         | IN                     | GPIO 25   | Gunakan transistor jika arus tidak aman |
| OLED SDA             | SDA                    | GPIO 21   | Jalur I2C                               |
| OLED SCL             | SCL                    | GPIO 22   | Jalur I2C                               |
| GND seluruh komponen | GND                    | GND       | Ground bersama                          |

Pin ADC2 tidak digunakan untuk sensor analog LDR karena modul Wi-Fi dapat
mengambil alih pin ADC2 saat aktif.

## 6. Logika Otomatis

### Lampu LED

- LED menyala jika cahaya gelap **dan** ada gerakan.
- LED mati jika ruangan terang.
- LED mati jika tidak ada gerakan selama 30 detik.
- Threshold cahaya memakai hysteresis ADC 100-count untuk mengurangi flicker.
- Status akhir LED dikirim ulang ke dashboard.
- Command `led` memilih kendali LED manual.
- Command `auto_mode: true` mengembalikan kendali otomatis.

PIR mendeteksi gerakan, bukan jumlah orang. Orang yang diam lama dapat membuat
sistem berpikir ruangan tidak ada aktivitas.

### Peringatan suhu

- Suhu dan kelembapan dibaca secara berkala.
- Jika suhu lebih besar dari batas yang ditetapkan, misalnya 30°C, buzzer
  aktif.
- Jika suhu kembali ke atau di bawah 29°C, buzzer mati. Rentang 30°C/29°C
  memberi hysteresis supaya alarm tidak berkedip saat suhu dekat ambang.
- Jika pembacaan DHT gagal, buzzer dimatikan dan `dht_valid` menjadi `false`.

### Push button, jika dipasang

Push button dapat digunakan untuk:

- mematikan atau menyalakan lampu secara manual;
- mengaktifkan mode siaga;
- mematikan buzzer sementara.

Fitur ini harus dijelaskan sebagai fitur tambahan dan tidak menggantikan
kendali utama di dashboard.

## 7. Penyesuaian Data Firmware

Firmware harus menggunakan telemetri yang memuat data berikut:

```json
{
  "device_credential": "credential-perangkat",
  "message_id": "nilai-universal-unik",
  "schema_version": 1,
  "timestamp": "2026-12-19T14:30:00Z",
  "values": {
    "temperature": 29.4,
    "humidity": 65.2,
    "light": 2000,
    "dark": true,
    "motion": true,
    "led": false,
    "buzzer": false,
    "auto_mode": true,
    "dht_valid": true
  }
}
```

Nama datastream dapat disesuaikan, tetapi firmware, backend, database, dan
dashboard harus memakai nama yang sama.

Nilai yang direkomendasikan:

- `temperature`: number, satuan °C.
- `humidity`: number, satuan %.
- `light`: number, nilai ADC 0–4095 atau nilai cahaya dalam persen setelah
  dikalibrasi.
- `motion`: boolean, `true` berarti ada gerakan.
- `led`: boolean.
- `buzzer`: boolean.

## 8. Penyesuaian MQTT

Format topik saat ini dapat dipertahankan jika semua komponen diperbarui secara
konsisten:

```text
iot/v1/devices/<DEVICE_CODE>/telemetry
iot/v1/devices/<DEVICE_CODE>/availability
iot/v1/devices/<DEVICE_CODE>/state
iot/v1/devices/<DEVICE_CODE>/commands
```

Aktuator tambahan atau aktual:

```json
{
  "command_id": "uuid",
  "schema_version": 1,
  "actuator": "led",
  "value": true,
  "issued_at": "2026-12-19T14:30:00Z",
  "expires_at": "2026-12-19T14:31:00Z"
}
```

Gunakan switch actuator `led` untuk kendali LED manual dan `auto_mode` untuk
memulihkan kendali otomatis. Buzzer adalah alarm otomatis dan hanya dilaporkan
sebagai telemetri. Backend mendukung berbagai actuator switch, tetapi
datastream dan actuator harus dibuat pada device yang diprovision.

## 9. Penyesuaian Dashboard

Dashboard wajib menampilkan:

- suhu ruangan;
- kelembapan ruangan;
- tingkat cahaya;
- status gerakan atau aktivitas;
- status LED;
- status buzzer;
- status ESP32 online/offline;
- grafik riwayat suhu;
- grafik riwayat kelembapan;
- tombol kendali LED;
- tombol kendali mode lampu otomatis/manual.

Dashboard dapat dibuat dengan fitur yang sudah ada:

- card untuk sensor;
- datastream untuk setiap sensor;
- actuator switch untuk LED dan `auto_mode`;
- grafik Recharts untuk riwayat;
- widget dashboard persistensi;
- otomasi server untuk suhu atau kondisi lain.

## 10. OLED

Informasi yang direkomendasikan pada OLED 128x64:

```text
Suhu: 29.4 C
Hum : 65 %
Terang: Gelap
Gerak: ADA
LED : ON
Buzz: OFF
```

OLED harus diperbarui setelah pembacaan sensor. Kegagalan sensor tidak boleh
menghasilkan data `NaN` atau memutus pembaruan OLED.

## 11. Perubahan Repository dan Setup Device

### Firmware (sudah diterapkan)

Firmware, pin, logika lokal, payload telemetry, dan dependensi OLED sudah
diperbarui. Detail konfigurasi ada pada
[README firmware](../firmware/esp32-smart-room/README.md).

### Backend (setup device)

Implementasi backend generik sudah dapat menerima key telemetry dan actuator
tanpa perubahan skema database. Untuk device yang dibuat, tambahkan datastream
yang tercantum pada README firmware serta switch actuator `led` dan
`auto_mode`. Buzzer dikendalikan otomatis dari firmware dan tidak menerima
command manual.

### Frontend (setup dashboard)

Dashboard saat ini generik dan sudah menampilkan datastream serta kendali
switch yang diprovision. Tambahkan widget untuk sensor-sensor dan switch
actuator agar halaman dashboard memuat semua nilai Smart Room. Label widget
dapat disesuaikan dengan judul proyek.

## 12. Tabel Cakupan UAS

| Komponen         | Status saat ini          | Tindakan                                    |
| ---------------- | ------------------------ | ------------------------------------------- |
| ESP32            | Sudah                    | Pertahankan dan verifikasi upload           |
| DHT11/DHT22      | DHT22 tersedia           | Pastikan DHT22 konsisten dalam laporan      |
| LDR              | Ditambahkan pada GPIO 34 | Kalibrasi threshold modul                   |
| PIR              | Ditambahkan pada GPIO 27 | Verifikasi timeout 30 detik di board        |
| LED              | GPIO 2                   | Verifikasi otomasi gelap dan aktivitas      |
| Buzzer           | Ditambahkan pada GPIO 25 | Verifikasi ambang suhu di board             |
| OLED             | SSD1306 I2C 0x3C         | Verifikasi perangkat dan wiring             |
| Push button      | Belum                    | Opsional                                    |
| MQTT             | Sudah                    | Tambahkan datastream ke device              |
| Backend/database | Sudah generik            | Provision datastream/actuator device        |
| Dashboard web    | Sudah generik            | Buat widget untuk nilai sensor dan aktuator |

## 13. Strategi Pengujian

1. Uji DHT11/DHT22 melalui Serial Monitor.
2. Uji LDR saat gelap dan terang.
3. Uji PIR saat ada gerakan dan diam 30 detik.
4. Uji LED menyala pada kondisi gelap dan ada gerakan.
5. Uji LED mati saat ruangan terang.
6. Uji LED mati 30 detik setelah gerakan terakhir.
7. Panaskan sensor atau uji batas suhu dengan data simulasi, lalu pastikan
   buzzer bekerja.
8. Uji OLED menampilkan data terbaru.
9. Uji MQTT publish dan subscribe.
10. Uji database menyimpan telemetri.
11. Uji refresh halaman dashboard mempertahankan riwayat.
12. Uji kendali LED manual dan pemulihan mode otomatis dari dashboard.
13. Cabut daya ESP32 dan pastikan status akhirnya menjadi offline.
14. Sambungkan ulang ESP32 dan pastikan status kembali online.

## 14. Checklist Laporan

- Judul dan tujuan sesuai deskripsi proyek.
- Definisi aktivitas menjelaskan bahwa PIR mendeteksi gerakan, bukan menghitung
  orang.
- Diagram blok: sensor → ESP32 → MQTT → backend → database/dashboard.
- Tabel komponen dan spesifikasi aktual.
- Tabel pin yang benar-benar dipakai.
- Foto rangkaian dan hasil pengujian.
- Screenshot dashboard dan OLED.
- Screenshot MQTT atau Serial Monitor.
- Hasil pengujian lampu otomatis.
- Hasil pengujian PIR 30 detik.
- Hasil pengujian buzzer suhu tinggi.
- Batasan: kelembapan dan akurasi DHT, keterbatasan PIR, LED simulasi lampu,
  keterbatasan akses Wi-Fi lokal.
- Jelaskan stack yang digunakan: ESP32, MQTT, Mosquitto, Express, PostgreSQL,
  Socket.IO, dan React.

## 15. Kesimpulan Cakupan

Firmware dan platform backend/dashboard sekarang mencakup alur utama deskripsi
Smart Room. Penyelesaian proyek masih memerlukan provisioning datastream dan
actuator, pembuatan widget dashboard, kalibrasi sensor LDR, konfirmasi syarat
aktuator dengan dosen, dan pengujian di perangkat fisik. Push button bersifat
opsional dan belum diimplementasikan.
