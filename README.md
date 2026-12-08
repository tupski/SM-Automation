# SM Automation

Aplikasi desktop warisan berbasis Electron untuk mengelola sesi lintas platform, mengimpor listing dari Excel, dan membuka tampilan beberapa akun. Ringkasan fitur legacy berasal dari inspeksi kode, bukan uji layanan.

## Setup berdasarkan repo

1. Siapkan Node.js dan npm di Windows. Repo tidak menetapkan versi Node.js di manifest; versi host yang cocok belum diuji.
2. Gunakan dependensi yang sudah tersedia. Lockfile v3 mengunci Electron 28.3.3, SheetJS `xlsx` 0.18.5, dan electron-builder 24.13.3 ([manifest](package.json), [lockfile](package-lock.json)).
3. Desktop: `npm start` memilih entry point `src/main/index.cjs` dan shell `src/renderer/index.html`. Electron runtime belum tervalidasi pada host ini. Phase 2 mencari `node:sqlite` dan menonaktifkan persistence bila driver tidak ada; Electron 28 belum punya driver tervalidasi, jadi production DB persistence tidak tersedia dan tidak boleh diasumsikan.
4. Browser lokal: set `PORT` ke integer 1..65535, lalu jalankan `npm run web`. Server bind hanya ke `127.0.0.1`; port terpakai menghasilkan error `EADDRINUSE`, tanpa fallback.
5. API read-only: `GET /api/health`, `GET /api/app-info`, `GET /api/version`. API memeriksa `Host`, mewajibkan Origin same-origin atau Fetch Metadata `same-origin`, tidak mengaktifkan CORS, dan tidak menyediakan endpoint mutasi.
6. `npm run check:foundation` mempertahankan pemeriksaan foundation; `npm run check:hybrid` memeriksa arsitektur dan interaksi HTTP lokal; `npm run check:phase2` memeriksa repository memakai `node:sqlite` Node.js 24 sebagai fixture driver saja.
7. Simpan workbook operasional dan foto rujukannya secara lokal. Template posting tetap diabaikan Git jika belum aman dibagikan. Gunakan fixture sintetis untuk pengujian.

## Hybrid desktop dan browser

Entry point Electron ada di `src/main/index.cjs`, preload sempit di `src/preload/index.cjs`, app contract/services di `src/shared/`, dan renderer bersama di `src/renderer/`. Electron memakai `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, menonaktifkan webview, dan memeriksa BrowserWindow, main frame, serta URL dokumen untuk tiap IPC. Preload hanya menyediakan `getInfo`, `getVersion`, `getHealth`.

Mode browser memakai `src/main/local-server.cjs` dengan Node.js bawaan. Server memerlukan `PORT`, bind eksklusif loopback, exact Host allowlist (`localhost:<port>` dan `127.0.0.1:<port>`), pemeriksaan same-origin Origin untuk API, GET-only routes, MIME allowlist, dan CSP/nosniff/referrer headers. Static assets hanya dari `src/renderer/`; encoded separators dan traversal ditolak. Shutdown menangani SIGINT/SIGTERM.

Shared shell menyediakan Dashboard, Accounts, Proxies, Content manager, Media library, Content calendar, Queue manager, Posting history, Analytics, Plugins, dan Settings. Dashboard membaca metadata aplikasi dan health melalui adapter runtime. Semua destinasi lain punya route nyata dengan status Coming soon. Feature parity saat ini terbatas pada shell dan metadata runtime. Legacy workflows belum dimigrasikan.

**Batas runtime:** Electron startup, preload di proses Electron sesungguhnya, packaged build, sesi, click-through GUI, legacy regression, dan kinerja belum diverifikasi. Percobaan startup sebelumnya menjalankan Node.js v18 tanpa Electron API (`app` undefined). Browser API automated checks tidak membuktikan runtime Electron.

## Perilaku legacy yang teramati

- Entry point legacy `main.js` mengaktifkan integrasi Node, mematikan isolasi konteks, dan mengaktifkan webview. Legacy renderer tetap utuh sebagai referensi dan tidak dimuat oleh shell baru.
- Impor listing menerima berkas lokal, membaca worksheet pertama menurut urutan workbook, lalu memetakan header dan positional fallback. Saat parsing menghasilkan data, baris pertama dapat mengisi form; impor sendiri bukan publikasi.
- Foto rujukan Excel dipisah memakai titik koma atau baris baru. Direktori workbook menjadi basis path relatif bila tersedia.
- Marketplace, Share Grup, dan Inbox memakai grup sesi Facebook aktif. Antrean Marketplace mengambil baris dengan judul dan harga; penantian kesiapan lama tidak memiliki batas waktu.
- Legacy tabs mencakup Facebook, WhatsApp, TikTok, Instagram, Threads, myBCA, laporan, Meta Biz, dan Carousell. Unsupported integrations tidak diperluas. Penghapusan kelak perlu dependency dan regression checks.
- Laporan memiliki jalur pengiriman tersendiri. Status sinkron UI tidak membuktikan penerimaan Google Sheets.

## Kontrak template listing

Workbook listing legacy memakai `kategori`, `judul`, `harga`, `lokasi`, `keterangan`, dan `foto`. Parser membaca worksheet pertama, menormalkan alias header dan menggunakan fallback posisi untuk sebagian kolom. Nilai formula bergantung pada cache workbook. Queue legacy mewajibkan judul dan harga. Perilaku ini belum dipindah ke shell hybrid.

## Audit dan batas cakupan

Audit awal membaca berkas legacy sebelum Phase 1. File root `main.js`, `main.js.txt`, `index.html`, `renderer.js`, dan `style.css` tidak diubah oleh TASK 007. Workbook operasional dan aset lokal bukan fixture publik. Pemeriksaan statis bukan bukti integrasi layanan.

Tidak ada dependency installation, login, posting, pengiriman laporan, atau aksi eksternal. Phase 2 menyediakan schema v1 dan driver-injected repository untuk accounts, sessions, profiles, proxies, assignments, proxy connection history, app settings, serta encrypted secret blobs. Secrets memakai safeStorage boundary dan writes fail closed bila encryption tidak tersedia. Electron main menentukan lokasi `app.getPath('userData')/data/app.sqlite`, tetapi Electron 28 belum punya SQLite driver tervalidasi pada host ini; production persistence tidak tersedia atau terbukti. Node.js 24 `node:sqlite` checks hanya memvalidasi repository sebagai fixture. DB dan secret API tidak tersedia di renderer, preload, atau localhost metadata API. Dependencies dan lockfile tidak berubah. Tidak ada UI, TOTP, Phase 3, backup/restore, atau migrasi dari legacy storage.

## Implementasi Phase 1 dan TASK 007

TASK 007 menambah shared contract/services, tiga runtime methods, Electron IPC validation, browser fetch adapter fail-closed untuk konteks Electron tanpa preload, localhost API, static asset protections, shared shell/navigation, `web`, dan `check:hybrid`. Browser shell/API berjalan, runtime Electron tetap belum tervalidasi dan Phase 1 runtime gate tetap terbuka.

### Alasan desain

Palet hijau tanah dan aksen bata berasal dari shell yang ada; sidebar memisahkan Dashboard aktif dari roadmap; sans-serif menjaga pemindaian; layout tunggal mengurangi beban navigasi; motion hanya pada state interaksi. Reading: desktop automation workspace untuk operator, visual language editorial utilitarian, ENERGY 1 / RHYTHM 1 / MOTION 1.

### Checks dan batas bukti

`npm run check:foundation` menjaga checks lama. `npm run check:hybrid` menguji validasi port, HTTP endpoints, method/origin/host rejection, CSP dan security headers, static MIME, traversal, serta batas arsitektur. `node --check` dan `git diff --check` tetap perlu dijalankan. Tidak ada click-through GUI atau Electron packaged smoke test.

## Phase 2 SQLite foundation

Migration v1 creates core account/session/profile/proxy/assignment/history/settings and encrypted-secret tables. `src/shared/data-repository.cjs` takes injected DatabaseSync-compatible driver; Electron main owns DB path and safeStorage. Localhost API remains metadata-only. `npm run check:phase2` covers repeat migration, CRUD, persistence, plaintext sentinel absence, unavailable driver/encryption, and decryption failure using Node.js 24 `node:sqlite`. This is not proof of Electron 28 compatibility or production persistence. Phase 2 release gate stays open until compatible driver selection and packaged Electron smoke checks succeed.

## Migrasi berikutnya

Migrasikan workflow satu per satu melalui service main-process dan IPC sempit setelah kontrak, izin, session effects, data migration, dan parity checks ditinjau. UI, TOTP, Phase 3, backup/restore, dan legacy data import tetap di luar TASK 008 Phase 2. Legacy files tetap tersedia sampai tiap alur punya dependency/regression evidence dan removal tervalidasi.
