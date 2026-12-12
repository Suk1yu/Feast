# Denah 3D Interaktif

Situs statis (tanpa build). Isi folder:
- `index.html`, `app.js`: aplikasi (three.js, render hanya saat ada gerakan, tiga tingkat grafik)
- `titik.json`: 22 titik lokasi (teks dan posisi bisa diedit tanpa ekspor ulang model)
- `models/denah_rendah.glb`, `denah_sedang.glb`, `denah_tinggi.glb`: model per tingkat (Meshopt + tekstur KTX2)
- `models/lantai_1024.ktx2`, `lantai_2048.ktx2`, `lantai_4096.ktx2`: tekstur lantai per tingkat
- `vendor/`: three.js + decoder Meshopt/KTX2 (jalan offline, tanpa CDN)

## Tingkat grafik
| Tingkat | Model | Lantai | Catatan |
| --- | --- | --- | --- |
| Rendah | denah_rendah.glb | 1024 | bangunan lebih ringan, tekstur 512, tanpa cahaya (untuk HP lemah) |
| Sedang | denah_sedang.glb | 2048 | tekstur 1024, cahaya + normal map |
| Tinggi | denah_tinggi.glb | 4096 | tekstur 2048, cahaya + bayangan |
Mode Otomatis memilih Rendah untuk GPU Adreno 3xx-5xx (termasuk Snapdragon 439). Paksa tingkat lewat `?q=rendah|sedang|tinggi`.

## Antarmuka
- Header: logo RM Megafest di kiri (transparan) dan ikon waktu di kanan. Tidak ada tombol Daftar.
- Logo bisa diklik: membuka pemilih gulir untuk memilih grafik (Otomatis, Rendah, Sedang, Tinggi). Pilihan diterapkan saat pemilih ditutup (ketuk di luar), supaya tidak memuat ulang model di tiap item yang terlewati. Saat pertama kali masuk, muncul petunjuk selama 3 detik yang menunjuk ke logo.
- Ikon waktu (matahari terbit, matahari, bulan): ketuk untuk membuka pemilih gulir Pagi, Siang, Malam. Garis atas dan bawah menandai pilihan; perubahannya langsung terlihat pada langit, cahaya, warna, dan awan. Pilihan disimpan di perangkat.
- Titik lokasi: titik cahaya putih berdenyut pelan (bila perangkat memakai "kurangi gerakan", hanya cahayanya yang naik-turun).
- Ketuk titik: kamera bergerak ke titik dan kartu deskripsi bergaya dashboard muncul di sisi kanan. Ketuk di mana saja (atau tekan Esc) untuk kembali. Menyeret atau mencubit peta tidak menutup kartu.
- Tingkat Tinggi menambah awan bergerak dan bayangan awan di lantai.
- Parameter uji: `?q=rendah|sedang|tinggi` memaksa tingkat; `&nodown=1` mematikan penurunan otomatis.

## Coba lokal
`npx serve .` lalu buka alamat "Network" dari HP di Wi-Fi yang sama.

## Publish
- **Vercel lewat GitHub (disarankan):** push folder ini ke repo GitHub, lalu Import di vercel.com (Framework: Other, tanpa build command). Berkas terbesar 43 MB, di bawah batas 100 MB per berkas GitHub.
- Deploy langsung lewat CLI (`npx vercel --prod`) di paket Hobby dibatasi 100 MB berkas sumber; total proyek ini sedikit di atasnya. Hapus `models/denah_tinggi.glb` + `lantai_4096.ktx2` (dan hapus opsi "Tinggi" dari app.js) kalau mau lewat CLI.
- Cloudflare Pages dibatasi 25 MB per berkas, jadi `denah_sedang.glb` dan `denah_tinggi.glb` tidak muat.
