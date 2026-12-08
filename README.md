# SM Automation

Aplikasi desktop warisan berbasis Electron untuk mengelola sesi lintas platform, mengimpor listing dari Excel, dan membuka tampilan beberapa akun. Ringkasan fitur di bawah berasal dari inspeksi kode, bukan uji layanan.

## Setup berdasarkan repo

1. Siapkan Node.js dan npm di Windows. Repo tidak menetapkan versi Node.js di manifest; versi host yang cocok belum diuji.
2. Gunakan dependensi yang sudah tersedia. Lockfile v3 mengunci Electron 28.3.3, SheetJS `xlsx` 0.18.5, dan electron-builder 24.13.3 ([manifest](package.json#L5-L18), [lockfile](package-lock.json)).
3. `npm start` memilih entry point baru [`src/main/index.cjs`](src/main/index.cjs) dan shell [`src/renderer/index.html`](src/renderer/index.html). Startup runtime dicoba, tetapi lingkungan ini menjalankan Node.js v18 tanpa Electron API; hasilnya gagal sebelum jendela dibuat. Lihat status checks Phase 1 di bawah.
4. Simpan workbook operasional dan foto rujukannya secara lokal. [Template posting](treepark%20BSD%20SM.xlsx) tetap diabaikan Git: belum ada bukti aman dibagikan atau wajib menjadi aset repo. Gunakan fixture sintetis untuk pengujian bersama.

## Perilaku yang teramati

- Entry point legacy [`main.js`](main.js) mengaktifkan integrasi Node, mematikan isolasi konteks, dan mengaktifkan webview. Entry point baru tidak memakai konfigurasi itu; legacy renderer tetap utuh untuk referensi dan belum dijalankan lewat shell aman.
- Impor listing menerima pilihan berkas lokal, membaca worksheet pertama menurut urutan workbook, bukan berdasarkan nama, lalu mengubahnya menjadi larik baris dengan nilai mentah dan default kosong. Setelah parsing berhasil dan menghasilkan data, kode memilih baris pertama untuk mengisi form; impor sendiri bukan publikasi ([input](index.html#L222), [impor](index.html#L1430-L1457), [pengisian form](index.html#L1612)). SheetJS dicoba dari dependensi lokal, dengan cabang pemuatan alternatif ([inisialisasi](index.html#L665-L670), [loader](index.html#L1351-L1371)).
- Foto rujukan dari Excel dipisah dengan titik koma atau baris baru. Direktori workbook menjadi basis untuk nama berkas relatif jika path workbook tersedia. Path dan aset operasional aktual tidak diuji ([resolusi foto](index.html#L1444-L1446), [resolver](index.html#L1497)).
- Marketplace, Share Grup, dan Inbox memakai grup sesi Facebook yang aktif. Pilihan sesi dan mode terpisah dari kolom akun workbook ([`index.html`](index.html:993), [`index.html`](index.html:3458)).
- Antrean Marketplace hanya mengambil baris dengan judul **dan** harga. Layar yang belum login tidak dijamin dilewati: antrean memanggil penantian kesiapan tanpa batas waktu, sehingga bisa tertahan ([`index.html`](index.html:4054), [`index.html`](index.html:1324), [`index.html`](index.html:4076)).
- Tab yang didefinisikan: Facebook, WhatsApp 1, WhatsApp 2, TikTok, Instagram, Threads, myBCA, Laporan, Meta Biz, dan Carousell ([`index.html`](index.html:5381)). Carousell punya panel dan impor Excel untuk iklan; tindak lanjut WhatsApp punya importer sendiri. Kontrak workbook listing Marketplace tidak otomatis berlaku untuk alur tersebut ([`index.html`](index.html:5903), [`index.html`](index.html:6009), [`index.html`](index.html:6968)).
- Laporan punya jalur pengiriman tersendiri. Status sinkron di UI tidak membuktikan data sampai ke Google Sheets ([`index.html`](index.html:7473), [`index.html`](index.html:7482)).

### Kontrak template listing

Dibaca lokal, read-only, lewat ZIP/XML. Worksheet berurutan: **Data**, **Petunjuk**. Keduanya terlihat. **Petunjuk** berisi judul dan teks instruksi, tanpa formula atau aturan validasi yang ditemukan; importer listing tidak membacanya. Workbook punya data operasional dan cache formula, bukan fixture publik.

| Kolom Data | Header | Tipe sel teramati | Pemetaan dalam kode |
| --- | --- | --- | --- |
| A | akun | Teks | Diabaikan; bukan sumber pilihan akun. |
| B | kategori | Teks | kategori listing (`category`). |
| C | judul | Teks | judul (`title`). |
| D | harga | Numerik | harga (`price`), dinormalisasi menjadi string digit. |
| E | lokasi | Teks | lokasi (`location`). |
| F | keterangan | Hasil formula tersimpan sebagai teks | deskripsi (`desc`). |
| G | foto | Hasil formula tersimpan sebagai teks | spesifikasi foto (`photos`), bukan gambar tertanam. |

- Kolom H–K berisi sel tambahan tanpa header pada baris pertama: H/J/K teks, I numerik. Tidak dipetakan untuk template ini. Sel kosong tidak dihitung sebagai tipe. Formula tidak dihitung ulang oleh alur impor yang terlihat; hasil bergantung pada nilai yang tersedia saat baca.
- Validasi workbook: daftar inline di B2:B500, kosong diizinkan. Parser tidak menjalankan validasi daftar Excel tersebut. Tidak ditemukan aturan validasi lain pada dua worksheet dalam XML yang diperiksa.
- Parser menormalkan header lalu memakai alias; deteksi header perlu alias judul atau harga. Tanpa header, fallback posisional hanya untuk kategori, judul, harga, lokasi, keterangan. Parser mempertahankan baris jika judul **atau** harga terisi setelah normalisasi. Antrean mensyaratkan keduanya ([`index.html`](index.html:1374), [`index.html`](index.html:4054)).

## Cakupan dan batas audit

Audit awal membaca berkas legacy sebelum Phase 1. Penjelasan lama di bawah tetap merujuk perilaku source legacy, bukan shell aktif baru.

| Cakupan | Status dan batas |
| --- | --- |
| [Manifest](package.json), [lockfile](package-lock.json) | Manifest dibaca; lockfile tidak diubah; startup runtime dicoba. Tidak mengaudit tiap paket transitif atau packaging. |
| [Proses utama](main.js), [salinan teks](main.js.txt), [skrip lama](renderer.js), [CSS lama](style.css) | Berkas dibaca; skrip navigasi dan CSS lama tidak ditemukan sebagai referensi berkas di halaman aktif. Salinan teks bukan entry point dan tidak mengaktifkan opsi webview seperti entry point aktif. |
| [HTML aktif](index.html), [HTML cadangan](backup/index.html) | Kedua berkas dibaca utuh oleh pemeriksaan statis; inspeksi terarah pada entry point, impor, sesi, dan batas fitur. Cadangan juga punya importer worksheet pertama ([bukti](backup/index.html#L974-L975)); bukan entry point. Belum ada review manual tiap baris atau runtime. |
| [Gambar Bassura](Sewa%20Apartemen%20Bassura%20City%20Premium.png), [stiker promosi](Stiker%20Promosi%20Sewa%20Apartemen%20Harian.png) | Hanya metadata yang diperiksa. Signature gambar Bassura bukan PNG meski ekstensinya PNG; format belum terverifikasi. Stiker punya signature PNG dan dimensi header 1254 × 1254. Kedua aset tidak dirender; isi visual tidak diverifikasi. |
| [Template posting](treepark%20BSD%20SM.xlsx) | Struktur workbook, sheet, header, tipe sel terisi, formula, dan aturan validasi diperiksa. Tidak menyalin baris data, isi daftar validasi, path aktual, atau kredensial. |
| Workbook lain, lock Office, metadata Git, dependensi terpasang | Workbook lain dan lock Office hanya diinventaris berdasarkan nama/ukuran. Metadata Git dan dependensi terpasang tidak dibaca isinya; Git dipakai untuk status, daftar tracked, dan aturan ignore. |
| Regresi parser | Lulus uji offline sebelum Phase 1 dengan potongan parser legacy dan data sintetis. Tidak menjalankan workflow parser melalui shell baru. |

Tidak ada instalasi paket, login, posting, pengiriman laporan, atau aksi eksternal. Startup Electron dicoba dan gagal karena Electron API tidak tersedia di proses Node.js v18 yang dijalankan lingkungan ini. Inspeksi kode bukan bukti bahwa layanan atau integrasi berfungsi. Aturan di [`.gitignore`](.gitignore:1) tidak mengeluarkan berkas yang sudah dilacak dari indeks. Berkas yang tidak diabaikan belum tentu aman dibagikan.

## Implementasi Phase 1

Fondasi Electron Phase 1 sekarang menjadi entry point manifest. `main.js`, `main.js.txt`, `index.html`, `renderer.js`, dan `style.css` tetap utuh sebagai jalur lama yang dapat dipulihkan, tetapi tidak dimuat oleh entry point baru. Jika dibandingkan dengan perilaku lama, ini berarti workflow lama belum tersedia dalam shell baru.

Entry point baru berada di `src/main/index.cjs`, preload sempit di `src/preload/index.cjs`, dan shell statis di `src/renderer/`. BrowserWindow mematikan `nodeIntegration`, mengaktifkan `contextIsolation` dan `sandbox`, serta menonaktifkan webview. Preload hanya menyediakan `getAppInfo`; handler memeriksa frame pengirim. Navigasi keluar, jendela baru, webview, dan permintaan izin ditolak. CSP renderer membatasi sumber ke berkas lokal.

### Ketidakcocokan dan migrasi lanjutan

HTML lama bergantung pada `require`, webview persisten, pembuatan preload sementara, pop-out dengan opsi Node, CDN Tailwind/Font Awesome/SheetJS, akses filesystem, dan renderer inline besar. Ketergantungan tersebut tidak kompatibel dengan renderer terisolasi dan CSP baru. Tidak ada workflow lama yang dimuat sebagian atau dinyatakan lulus. Migrasi perlu memindahkan setiap kapabilitas melalui preload dan IPC tervalidasi, mengaudit izin/origin webview serta efek partition sesi, mengganti aset CDN, dan menambah CSP secara bertahap sebelum workflow disambungkan kembali. Jangan aktifkan kembali akses Node renderer atau webview lama sebagai jalan pintas.

Shell menandai Accounts, Proxies, Content manager, Calendar, Queue manager, History and analytics, dan Settings sebagai “Coming soon”. Tidak ada penyimpanan, impor, akun, TOTP, proxy, media, antrean, penjadwal, adapter, analytics, atau plugin dalam implementasi Phase 1.

**Alasan desain:** palet hijau tanah dengan aksen bata memberi identitas hangat untuk alat kerja lokal; sidebar memisahkan navigasi aktif dari roadmap; tipografi sans menjaga pemindaian cepat; satu panel rilis menjadi fokus; gerak dibatasi agar shell desktop tetap ringan. Reading: desktop automation workspace untuk operator, visual language editorial utilitarian, ENERGY 1 / RHYTHM 2 / MOTION 1.

### Checks dan batas bukti

Pemeriksaan `npm run check:foundation`, `node --check` untuk main/preload/renderer, dan `git diff --check` lulus. `npm start` dan `node_modules\\.bin\\electron.cmd .` dicoba; keduanya gagal karena Electron API tidak tersedia (`app` undefined) di Node.js v18. Tidak ada click-through, packaged smoke test, regresi workflow legacy, atau pengukuran performa.

## Usulan modularisasi lanjutan, belum diterapkan

| Prioritas | Batas modul dan migrasi | Gerbang regresi offline |
| --- | --- | --- |
| P0: Bekukan kontrak dan batasi efek samping | Catat perilaku parser dan penyimpanan lama. Tetapkan fixture Excel sintetis tanpa data produksi. Buat port publikasi/pengiriman yang ditolak secara default dalam pengujian, dengan pengganti lokal yang hanya merekam niat. | Jalankan tes dengan jaringan diblokir. Pastikan impor, pratinjau, dan startup uji tidak memanggil transport nyata. |
| P1: Pisahkan impor listing dan resolusi foto | Ekstrak normalisasi dan pemetaan sebagai fungsi murni. Pisahkan pembacaan workbook serta akses filesystem ke adapter. Pertahankan wrapper lama sampai keluaran fixture identik; perubahan seperti penguatan validasi harus dipisah dari ekstraksi. | Bandingkan hasil lama dan baru untuk urutan sheet, alias, fallback posisi, harga numerik, cache formula, baris kosong, foto relatif dan hilang, serta path di luar direktori yang diizinkan. |
| P1: Pisahkan state sesi dan proses Electron | Tempatkan model state dan migrasi penyimpanan di modul sesi. Ganti akses Node renderer bertahap dengan preload dan API IPC sempit, validasi payload di proses utama, lalu nonaktifkan integrasi Node dan aktifkan isolasi konteks setelah pemakai dipindah. | Uji data versi lama, JSON rusak, migrasi berulang, kegagalan tulis, payload IPC ditolak, dan pemulihan state sintetis. Jangan salin profil akun nyata. |
| P2: Pisahkan antrean dan fitur | Pindahkan transisi antrean ke domain tanpa DOM atau jaringan; UI hanya merender status. Pisahkan adapter listing, carousel, WhatsApp, dan laporan. Migrasikan satu alur per tahap; pertahankan fallback lokal selama fase perbandingan. Operasi eksternal hanya lewat jalur resmi yang diotorisasi. | Gunakan jam palsu dan adapter lokal untuk urutan item, pembatalan, kegagalan sebagian, dan laporan akhir. Bandingkan hasil dan jumlah niat, tanpa kirim atau posting. |

Strategi rilis: satu ekstraksi kecil per perubahan. Bandingkan jalur lama dan baru hanya pada operasi murni atau pengganti lokal, bukan dengan menjalankan efek samping dua kali. Jika hasil berbeda, hentikan perpindahan dan kembali ke wrapper lama sampai selisih dijelaskan. Tinjau ulang izin, kredensial, dependensi, dan kebijakan platform sebelum mempertimbangkan uji integrasi terpisah.
