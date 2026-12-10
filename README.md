# SM Automation

Aplikasi desktop warisan berbasis Electron untuk mengelola sesi lintas platform, mengimpor listing dari Excel, dan membuka tampilan beberapa akun. Ringkasan fitur di bawah berasal dari inspeksi kode, bukan uji layanan.

## Setup berdasarkan repo

1. Siapkan Node.js dan npm di Windows. Repo tidak menetapkan versi Node.js di manifest; versi host yang cocok belum diuji.
2. Dari root proyek, jalankan `npm ci` saat instalasi jaringan diizinkan. Lockfile v3 mengunci Electron 28.3.3, SheetJS `xlsx` 0.18.5, dan electron-builder 24.13.3. Manifest hanya menyediakan skrip `start`, bukan skrip build atau tes ([manifest](package.json#L5-L18), [lockfile](package-lock.json)).
3. `npm start` menjalankan Electron dan membuka [`index.html`](index.html) lewat [`main.js`](main.js:6). Saat mulai, aplikasi dapat mengakses CDN ([`index.html`](index.html:9)), membuka Marketplace ([`index.html`](index.html:5371), [`index.html`](index.html:1883)), dan menulis berkas preload sementara ([`index.html`](index.html:1797)). Startup ini bukan verifikasi offline.
4. Simpan workbook operasional dan foto rujukannya secara lokal. [Template posting](treepark%20BSD%20SM.xlsx) tetap diabaikan Git: belum ada bukti aman dibagikan atau wajib menjadi aset repo. Gunakan fixture sintetis untuk pengujian bersama.

## Listing Manager

Workspace kini menyediakan navigasi Layar Browser, Data Listing, Media Library, dan Pengaturan. Listing mendukung CRUD, pencarian/filter, pemilihan massal, import/export workbook, pemilihan media, dan pemetaan ke form Marketplace atau antrean Carousell legacy. Integrasi Carousell dipertahankan hanya sesuai permintaan tugas ini; statusnya tetap di luar platform target jangka panjang dalam `AGENTS.md`.

Media Library menyimpan metadata dan gambar inline di bawah `userData/media-library`; referensi thumbnail cache dihapus sesudah metadata baru berhasil dipasang. File gambar asli yang dipilih dari disk tetap menjadi referensi saja dan tidak dihapus saat entri media dihapus. Backup JSON menyertakan metadata dan path lokal, tetapi mengecualikan payload gambar cache (`thumb` dan `dataUrl`), sehingga restore mewajibkan media dimasukkan atau dipilih ulang. Restore memvalidasi data sebelum mengubah store, menawarkan merge/replace, dan melaporkan kegagalan rollback.

Penyimpanan listing menolak mutasi in-memory ketika penulisan localStorage gagal. Pesan error tersedia pada halaman listing. Media IPC memakai API preload terbatas saat Node integration aktif untuk mempertahankan workflow legacy. Ini bukan batas keamanan akhir: perubahan ke `contextIsolation` memerlukan migrasi semua panggilan Node renderer dan pengujian webview/session sebelum perubahan.

## Perilaku yang teramati

- Proses utama memuat HTML lokal dengan integrasi Node aktif, isolasi konteks nonaktif, dan webview aktif. Ini memperbesar dampak injeksi di renderer, terutama dengan dependensi skrip eksternal ([konfigurasi](main.js#L13-L20)).
- Impor listing menerima pilihan berkas lokal, membaca worksheet pertama menurut urutan workbook, bukan berdasarkan nama, lalu mengubahnya menjadi larik baris dengan nilai mentah dan default kosong. Setelah parsing berhasil dan menghasilkan data, kode memilih baris pertama untuk mengisi form; impor sendiri bukan publikasi ([input](index.html#L222), [impor](index.html#L1430-L1457), [pengisian form](index.html#L1612)). SheetJS dicoba dari dependensi lokal, dengan cabang pemuatan alternatif ([inisialisasi](index.html#L665-L670), [loader](index.html#L1351-L1371)).
- Foto rujukan dari Excel dipisah dengan titik koma atau baris baru. Direktori workbook menjadi basis untuk nama berkas relatif jika path workbook tersedia. Path dan aset operasional aktual tidak diuji ([resolusi foto](index.html#L1444-L1446), [resolver](index.html#L1497)).
- Marketplace, Share Grup, dan Inbox memakai grup sesi Facebook yang aktif. Pilihan sesi dan mode terpisah dari kolom akun workbook ([`index.html`](index.html:993), [`index.html`](index.html:3458)).
- Antrean Marketplace hanya mengambil baris dengan judul **dan** harga. Layar yang belum login tidak dijamin dilewati: antrean memanggil penantian kesiapan tanpa batas waktu, sehingga bisa tertahan ([`index.html`](index.html:4054), [`index.html`](index.html:1324), [`index.html`](index.html:4076)).
- Tab yang didefinisikan: Facebook, WhatsApp 1, WhatsApp 2, TikTok, Instagram, Threads, myBCA, Laporan, Meta Biz, dan Carousell ([`index.html`](index.html:5381)). Carousell punya panel dan impor Excel untuk iklan; tindak lanjut WhatsApp punya importer sendiri. Kontrak workbook listing Marketplace tidak otomatis berlaku untuk alur tersebut ([`index.html`](index.html:5903), [`index.html`](index.html:6009), [`index.html`](index.html:6968)).
- Laporan punya jalur pengiriman tersendiri. Status sinkron di UI tidak membuktikan data sampai ke Google Sheets ([`index.html`](index.html:7473), [`index.html`](index.html:7482)).

### Backup media

Backup tidak membawa payload gambar cache. Restore memulihkan metadata dan referensi path lokal, lalu pengguna harus memasukkan atau memilih ulang media sebelum workflow yang membutuhkan gambar dijalankan.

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

Audit lanjutan membaca 10 berkas teks sampai akhir berkas (EOF), termasuk [`README.md`](README.md) dan [`.gitignore`](.gitignore). Ini bukan penelaahan manual setiap baris.

| Cakupan | Status dan batas |
| --- | --- |
| [Manifest](package.json), [lockfile](package-lock.json) | Manifest dibaca; JSON lockfile diparse utuh, versi dependensi langsung diperiksa. Tidak mengaudit tiap paket transitif atau berkas dependensi terpasang. |
| [Proses utama](main.js), [salinan teks](main.js.txt), [skrip lama](renderer.js), [CSS lama](style.css) | Berkas dibaca; skrip navigasi dan CSS lama tidak ditemukan sebagai referensi berkas di halaman aktif. Salinan teks bukan entry point dan tidak mengaktifkan opsi webview seperti entry point aktif. |
| [HTML aktif](index.html), [HTML cadangan](backup/index.html) | Kedua berkas dibaca utuh oleh pemeriksaan statis; inspeksi terarah pada entry point, impor, sesi, dan batas fitur. Cadangan juga punya importer worksheet pertama ([bukti](backup/index.html#L974-L975)); bukan entry point. Belum ada review manual tiap baris atau runtime. |
| [Gambar Bassura](Sewa%20Apartemen%20Bassura%20City%20Premium.png), [stiker promosi](Stiker%20Promosi%20Sewa%20Apartemen%20Harian.png) | Hanya metadata yang diperiksa. Signature gambar Bassura bukan PNG meski ekstensinya PNG; format belum terverifikasi. Stiker punya signature PNG dan dimensi header 1254 × 1254. Kedua aset tidak dirender; isi visual tidak diverifikasi. |
| [Template posting](treepark%20BSD%20SM.xlsx) | Struktur workbook, sheet, header, tipe sel terisi, formula, dan aturan validasi diperiksa. Tidak menyalin baris data, isi daftar validasi, path aktual, atau kredensial. |
| Workbook lain, lock Office, metadata Git, dependensi terpasang | Workbook lain dan lock Office hanya diinventaris berdasarkan nama/ukuran. Metadata Git dan dependensi terpasang tidak dibaca isinya; Git dipakai untuk status, daftar tracked, dan aturan ignore. |
| Regresi parser | Lulus uji offline dengan potongan parser aktif dan data sintetis: header template, konversi harga, kolom ekstra/akun diabaikan, dan filter judul/harga. Belum menguji UI, instalasi, akses foto aktual, atau integrasi. |

Tidak ada instalasi, startup Electron, login, posting, pengiriman laporan, atau aksi eksternal. Inspeksi kode bukan bukti bahwa layanan atau integrasi berfungsi. Aturan di [`.gitignore`](.gitignore:1) tidak mengeluarkan berkas yang sudah dilacak dari indeks. Berkas yang tidak diabaikan belum tentu aman dibagikan.

## Usulan modularisasi, belum diterapkan

| Prioritas | Batas modul dan migrasi | Gerbang regresi offline |
| --- | --- | --- |
| P0: Bekukan kontrak dan batasi efek samping | Catat perilaku parser dan penyimpanan lama. Tetapkan fixture Excel sintetis tanpa data produksi. Buat port publikasi/pengiriman yang ditolak secara default dalam pengujian, dengan pengganti lokal yang hanya merekam niat. | Jalankan tes dengan jaringan diblokir. Pastikan impor, pratinjau, dan startup uji tidak memanggil transport nyata. |
| P1: Pisahkan impor listing dan resolusi foto | Ekstrak normalisasi dan pemetaan sebagai fungsi murni. Pisahkan pembacaan workbook serta akses filesystem ke adapter. Pertahankan wrapper lama sampai keluaran fixture identik; perubahan seperti penguatan validasi harus dipisah dari ekstraksi. | Bandingkan hasil lama dan baru untuk urutan sheet, alias, fallback posisi, harga numerik, cache formula, baris kosong, foto relatif dan hilang, serta path di luar direktori yang diizinkan. |
| P1: Pisahkan state sesi dan proses Electron | Tempatkan model state dan migrasi penyimpanan di modul sesi. Ganti akses Node renderer bertahap dengan preload dan API IPC sempit, validasi payload di proses utama, lalu nonaktifkan integrasi Node dan aktifkan isolasi konteks setelah pemakai dipindah. | Uji data versi lama, JSON rusak, migrasi berulang, kegagalan tulis, payload IPC ditolak, dan pemulihan state sintetis. Jangan salin profil akun nyata. |
| P2: Pisahkan antrean dan fitur | Pindahkan transisi antrean ke domain tanpa DOM atau jaringan; UI hanya merender status. Pisahkan adapter listing, carousel, WhatsApp, dan laporan. Migrasikan satu alur per tahap; pertahankan fallback lokal selama fase perbandingan. Operasi eksternal hanya lewat jalur resmi yang diotorisasi. | Gunakan jam palsu dan adapter lokal untuk urutan item, pembatalan, kegagalan sebagian, dan laporan akhir. Bandingkan hasil dan jumlah niat, tanpa kirim atau posting. |

Strategi rilis: satu ekstraksi kecil per perubahan. Bandingkan jalur lama dan baru hanya pada operasi murni atau pengganti lokal, bukan dengan menjalankan efek samping dua kali. Jika hasil berbeda, hentikan perpindahan dan kembali ke wrapper lama sampai selisih dijelaskan. Tinjau ulang izin, kredensial, dependensi, dan kebijakan platform sebelum mempertimbangkan uji integrasi terpisah.
