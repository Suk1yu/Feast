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

## Revisi UI v4
- Kartu info bergaya kaca; titik lain menumpuk di belakang. Ketuk kartu belakang untuk membuka tumpukan jadi daftar gulir vertikal (makin jauh dari tengah makin kecil dan hilang); kartu yang berhenti di tengah otomatis dibuka di peta. Ketuk kartu tengah untuk menutup tumpukan, ketuk di luar kartu untuk kembali.
- Pemilih waktu dan grafik berbentuk lingkaran sabit mengelilingi tombolnya (geser atau ketuk). Opsi grafik berupa ikon: Otomatis (A), Rendah/Sedang/Tinggi (1-3 bar).
- Loading: kucing + balon chat 5 kata, posisi acak dekat kucing, persen dari progres unduhan asli. Pengingat grafik dan pemberitahuan penurunan grafik memakai balon yang sama (kucing kecil di kanan bawah).
- FPS 5 atau kurang selama sekitar 1 detik: grafik otomatis turun satu tingkat (kecuali sudah Rendah atau `&nodown=1`).

## Revisi UI v5
- Ukuran khusus HP (layar lebar 600px atau kurang, atau landscape pendek): logo, tombol waktu, kartu info, kucing, dan pemilih sabit dikecilkan.
- Opsi waktu sekarang ikon (matahari terbit, matahari, bulan). Kartu info diringkas: ikon + kategori + nomor, judul, lalu deskripsi (tinggi mengikuti isi).
- Balon chat bergaya kaca ringan (blur hanya di grafik Sedang/Tinggi), ekornya menunjuk ke kucing. Urutan saat loading: 'loading N%....' 4 detik, jeda 3 detik, 'Sabarr bos.....' 4 detik, jeda 3 detik, 'Ekhm gaji...' 2 detik, jeda 3 detik, lalu ulang.

## Revisi UI v6
- Kartu info bergaya kaca biru-putih dengan sudut lebih tegas.
- Balon chat putih bening; teks lebih ringkas. Loading memakai lapisan blur putih agar kucing jelas.
- Chip ikon waktu/grafik: yang belum dipilih putih dengan ikon biru, yang terpilih biru dengan ikon putih.

## Revisi UI v7
- Perbaikan ikon waktu: lengkung sabit tidak lagi menimpa garis ikon (penyebab ikon pagi/malam kosong).
- Kartu info memakai blur latar di semua grafik (Rendah memakai blur lebih ringan).
- Balon chat digambar sebagai satu bentuk SVG: ekor menyatu dengan garis tepi dan menunjuk ke kucing.
- Bar loading di bawah GIF kucing (mengikuti progres unduhan).

## Revisi UI v8
- Zona Area VIP biru (#2f7bff) dan Area Festival merah (#ff3b30) di titik.json.
- Mengetuk titik langsung membuka kartu dalam mode gulir (kartu tetangga terlihat); kartu jauh dipudarkan, aksen warna per kategori (kartu Area mengikuti warna zonanya).

## Revisi UI v9
- Pilihan grafik/waktu: posisi opsi tetap sepanjang lengkung sabit (semua terlihat), geser di lengkung untuk memilih, ada keterangan di sebelah opsi terpilih; band navy kaca, chip putih, terpilih biru.
- Latar loading blur lebih halus; kartu info blur lebih halus dengan latar lebih pekat dan tanpa bayangan teks.

## Revisi UI v11
- Layar loading: hanya persen di bawah logo (bar, label MEMUAT DENAH, teks petunjuk partikel dihapus).
- Ukuran khusus HP: pemilih grafik dan waktu lebih kecil, logo HP 60px.
