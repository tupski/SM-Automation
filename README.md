# SM Automation

Aplikasi desktop berbasis Electron untuk mengelola metadata akun pada empat platform yang didukung dan menyiapkan migrasi workflow lokal. Ringkasan fitur legacy berasal dari inspeksi kode, bukan uji layanan.

## Setup berdasarkan repo

1. Siapkan Node.js dan npm di Windows. Repo tidak menetapkan versi Node.js di manifest; versi host yang cocok belum diuji.
2. Gunakan dependensi yang sudah tersedia. Lockfile v3 mengunci Electron 28.3.3 dan electron-builder 24.13.3; manifest masih memuat legacy `xlsx`, tidak digunakan Phase 5 ([manifest](package.json), [lockfile](package-lock.json)).
3. Desktop: `npm start` memilih entry point `src/main/index.cjs` dan shell `src/renderer/index.html`. Electron runtime belum tervalidasi pada host ini. Phase 2 mencari `node:sqlite` dan menonaktifkan persistence bila driver tidak ada; Electron 28 belum punya driver tervalidasi, jadi production DB persistence tidak tersedia dan tidak boleh diasumsikan.
4. Browser lokal: set `PORT` ke integer 1..65535, lalu jalankan `npm run web`. Server bind hanya ke `127.0.0.1`; port terpakai menghasilkan error `EADDRINUSE`, tanpa fallback.
5. API read-only: `GET /api/health`, `GET /api/app-info`, `GET /api/version`. API memeriksa `Host`, mewajibkan Origin same-origin atau Fetch Metadata `same-origin`, tidak mengaktifkan CORS, dan tidak menyediakan endpoint mutasi.
6. Pemeriksaan tersedia lewat `npm run check:foundation`, `npm run check:hybrid`, dan `npm run check:phase2` hingga `npm run check:phase8` dan `npm run check:phase9`. Check memakai `node:sqlite` Node.js 24 sebagai fixture driver; hasil check harus dilaporkan dari eksekusi aktual, bukan diasumsikan dari implementasi. Check tidak membuktikan kompatibilitas Electron terkemas.
7. Simpan workbook operasional dan foto rujukannya secara lokal. Template posting tetap diabaikan Git jika belum aman dibagikan. Gunakan fixture sintetis untuk pengujian.

## Hybrid desktop dan browser

Entry point Electron ada di `src/main/index.cjs`, preload sempit di `src/preload/index.cjs`, app contract/services di `src/shared/`, dan renderer bersama di `src/renderer/`. Electron memakai `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, menonaktifkan webview, dan memeriksa BrowserWindow, main frame, serta URL dokumen untuk tiap IPC. Preload menyediakan metadata dan kapabilitas akun serta operasi CRUD/TOTP dengan payload tervalidasi.

Mode browser memakai `src/main/local-server.cjs` dengan Node.js bawaan. Server memerlukan `PORT`, bind eksklusif loopback, exact Host allowlist (`localhost:<port>` dan `127.0.0.1:<port>`), pemeriksaan same-origin Origin untuk API, GET-only routes, MIME allowlist, dan CSP/nosniff/referrer headers. Static assets hanya dari `src/renderer/`; encoded separators dan traversal ditolak. Shutdown menangani SIGINT/SIGTERM.

Shared shell menyediakan Dashboard, Accounts, Proxy Manager, Content manager, Media library, Content calendar, Queue manager, Posting history, Analytics, Plugins, dan Settings. Dashboard membaca metadata aplikasi dan health melalui adapter runtime. Accounts mendukung label/platform CRUD dan setup/verifikasi TOTP lokal saat SQLite desktop dan safeStorage tersedia. Proxy Manager desktop menyediakan daftar proxy, tambah/ubah/hapus dengan konfirmasi, pencarian dan filter, detail, daftar akun pengguna, penugasan/ganti/lepas manual, timeout pemeriksaan yang dapat diatur, serta riwayat hasil. Pemeriksaan bernegosiasi HTTP CONNECT, HTTPS TLS plus CONNECT, atau SOCKS5 ke target loopback lokal, tanpa situs pihak ketiga. Hasil tidak membuktikan akses internet atau platform. Kredensial opsional hanya masuk lewat kolom sandi editor; tidak ditampilkan kembali pada daftar atau detail. Queue Manager desktop menyimpan item SQLite, menerima draft approved/scheduled, menerapkan filter/status/priority/reorder/pause/cancel/manual retry dan mencatat attempt history. Scheduler main-process memindahkan scheduled draft yang due ke queue yang sama, memulihkan item processing saat startup, dan mempertahankan UTC plus IANA timezone. Scheduler tidak mengeksekusi queue; Run one item di Queue Manager memakai mock executor saja, tanpa posting atau network call. UI menyediakan upcoming schedules, schedule/reschedule/cancel dan pengaturan interval, status, serta timezone; DST gap/fold ditolak. Browser mode menolak scheduler dan queue persistence. Legacy workflows belum dimigrasikan.

**Batas runtime:** Electron startup, preload di proses Electron sesungguhnya, packaged build, sesi, click-through GUI, legacy regression, dan kinerja belum diverifikasi. Electron runtime tidak terverifikasi pada host; browser/server checks tidak memvalidasi perilaku packaged Electron. Browser API automated checks tidak membuktikan runtime Electron.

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

Tidak ada dependency installation, login, posting, pengiriman laporan, atau aksi eksternal. Phase 2 menyediakan schema v1 dan driver-injected repository untuk accounts, sessions, profiles, proxies, assignments, proxy connection history, app settings, serta encrypted secret blobs. Phase 3 menambah account metadata CRUD untuk empat platform dan main-process RFC 6238 TOTP setup/verification dengan secret terenkripsi melalui safeStorage. Phase 4 menambah service proxy dan IPC desktop untuk CRUD, kredensial terenkripsi, assignment akun, health test HTTP CONNECT/HTTPS CONNECT/SOCKS5 berbasis relay loopback, timeout konfigurabel (default 5000 ms, rentang 100–30000 ms), latency, status, serta riwayat. Credential masuk dari repository terenkripsi ke protokol di proses utama, tidak dikembalikan melalui IPC. Pengujian Phase 4 memakai Node.js node:sqlite, fixture safeStorage, dan proxy palsu loopback, bukan packaged Electron atau proxy sungguhan. Browser mode capability-only; DB dan secret APIs tidak tersedia di localhost metadata API. Electron 28 SQLite dan safeStorage tetap belum tervalidasi. Dependencies dan lockfile tidak berubah.

## Implementasi Phase 1 dan TASK 007

TASK 007 menambah shared contract/services, tiga runtime methods, Electron IPC validation, browser fetch adapter fail-closed untuk konteks Electron tanpa preload, localhost API, static asset protections, shared shell/navigation, `web`, dan `check:hybrid`. Browser shell/API berjalan, runtime Electron tetap belum tervalidasi dan Phase 1 runtime gate tetap terbuka.

### Alasan desain

Palet hijau tanah dan aksen bata berasal dari shell yang ada; sidebar memisahkan Dashboard aktif dari roadmap; sans-serif menjaga pemindaian; layout tunggal mengurangi beban navigasi; motion hanya pada state interaksi. Reading: desktop automation workspace untuk operator, visual language editorial utilitarian, ENERGY 1 / RHYTHM 1 / MOTION 1.

### Checks dan batas bukti

`npm run check:foundation` menjaga checks lama. `npm run check:hybrid` menguji validasi port, HTTP endpoints, method/origin/host rejection, CSP dan security headers, static MIME, traversal, serta batas arsitektur. `node --check` dan `git diff --check` tetap perlu dijalankan. Tidak ada click-through GUI atau Electron packaged smoke test.

## Phase 2 SQLite foundation

Migration v1 creates core account/session/profile/proxy/assignment/history/settings and encrypted-secret tables. `src/shared/data-repository.cjs` takes injected DatabaseSync-compatible driver; Electron main owns DB path and safeStorage. Localhost API remains metadata-only. `npm run check:phase2` covers repeat migration, CRUD, persistence, plaintext sentinel absence, unavailable driver/encryption, and decryption failure using Node.js 24 `node:sqlite`. This is not proof of Electron 28 compatibility or production persistence. Phase 2 release gate stays open until compatible driver selection and packaged Electron smoke checks succeed. Phase 4 adds proxy protocol handshake test history; timeout configurable from 100 to 30000 ms with 5000 ms default. Loopback relay confirms proxy negotiation and connection to local target only. `npm run check:phase4` uses loopback fakes and fixture encryption, not production Electron runtime.

## Accounts and TOTP

Accounts view stores platform and label metadata for Facebook, Instagram, Threads and TikTok. Passwords are not collected or persisted. TOTP setup generates a Base32 secret in the privileged process, returns it to renderer only for explicit enrollment, and stores it encrypted with Electron safeStorage after code verification. TOTP uses RFC 6238, six digits, 30-second period and HMAC-SHA1; no login automation or challenge bypass exists. Account records, generic status, and logs omit secrets and OTPs. Browser mode reports unavailable and disables data operations because OS-backed encryption is absent. Electron database and safeStorage runtime compatibility remain unverified on this host.

## Implementasi Phase 5: Listing dan Content Management

Migration v3 menambah tabel listings, content_templates, dan content_drafts. Repository menyediakan listing CRUD, pencarian judul/deskripsi/lokasi, filter kategori, deteksi duplikasi berdasarkan judul dan kategori, serta bulk update kategori, harga dan lokasi. Template tersimpan per platform dan kategori. Resolusi variabel memakai nilai listing dahulu, lalu profil akun/agen, kemudian pengaturan aplikasi; token hilang atau tidak dikenal tetap tampak dan dilaporkan. Deskripsi menormalkan `<br>` menjadi baris baru. Preview harga dapat diformat sebagai mata uang. Variasi Facebook, Instagram, Threads dan TikTok tersimpan sebagai draft saja. `mediaRefs` berisi path atau ID referensi, tanpa menyalin file.

Browser adapter menyatakan kapabilitas persistence tidak tersedia. Localhost server tetap metadata-only; desktop preload dan IPC memvalidasi pengirim dan payload objek. Excel dan dependency XLSX tidak dipakai oleh Phase 5 ini. Alur proxy dan runtime adapter yang telah ada tetap dipertahankan.

`npm run check:phase5` menguji migrasi dan perilaku Phase 5 menggunakan Node `node:sqlite` dan safeStorage fixture. `npm run check:phase6` menguji migration v5, trusted media storage, signature validation, checksum, filter, metadata, preview, reference protection, missing-file reporting, dan persistence setelah reopen; final run passed.

Enam check scripts yang sudah ada sebelum Phase 6 berada di luar cakupan perubahan docs ini; beberapa memiliki modifikasi tercatat di worktree saat ini. Snapshot sebelum task tidak tersedia, jadi kesamaan persis dengan versi awal tidak dapat dikonfirmasi. Electron 28 packaged runtime, GUI click-through penuh, dan kompatibilitas SQLite production masih belum terverifikasi.

## Implementasi Phase 7: Content Calendar dan Approval Workflow

Migration v6 menambah kolom status, rejection_notes, scheduled_at, dan account_id pada content_drafts serta tabel content_status_history. Status draft: `draft`, `pending_approval`, `approved`, `rejected`, `scheduled`, `published`, `failed`, `cancelled`. Transisi status divalidasi di trusted shared service (`src/shared/approval-services.cjs`), bukan di renderer. Alur: submit draft → pending_approval → approve/reject; penolakan wajib mencantumkan catatan; draft ditolak dapat diedit dan disubmit ulang, dan tidak dapat dijadwalkan sebelum disetujui kembali. Setiap perubahan status transaksional dan mencatat riwayat lengkap (from/to status, notes, actor, timestamp). Riwayat tidak hilang saat status berubah.

Draft approved atau scheduled tidak dapat diedit; snapshot teks dan mediaRefs tetap. Edit template tidak mengubah draft yang sudah ada. Draft dapat dijadwalkan dengan waktu UTC (`scheduled_at`); tampilan kalender merender waktu lokal. Integrasi: satu listing dapat menghasilkan beberapa draft untuk platform berbeda dari Content Manager; Media Library terlindungi dari penghapusan saat direferensikan draft. Tidak ada auto-posting atau scheduler eksekusi pada fase ini.

UI: halaman Content calendar baru dengan view bulan/minggu/hari, navigasi tanggal, filter platform dan status, approval inbox, detail draft beserta riwayat status, aksi approve/reject dengan catatan, schedule/reschedule. Drag-and-drop reschedule tersedia pada tampilan bulan untuk draft scheduled; gagal dengan pesan bila transisi tidak valid. IPC desktop ditambahkan sebagai channel approval terbatas dan tervalidasi; browser mode fail-closed untuk operasi approval. Localhost API tidak mengekspos approval.

`npm run check:phase7` (skrip `scripts/check-phase7.cjs`) menguji konversi timezone (Asia/Jakarta, Europe/Berlin, rentang hari lokal), submit/approve/reject, penolakan transisi tidak valid, reject + resubmit, persistensi riwayat, rollback transaksi, immutabilitas snapshot, integritas referensi media, query kalender, reschedule, dan persistence setelah reopen. Final run passed bersama check-foundation, check-hybrid, check-phase2..6, `node --check`, dan `git diff --check`.

Batasan: verifikasi hanya browser-mode dan Node `node:sqlite` fixture; runtime Electron 28 dan packaged smoke test tetap belum terverifikasi di host ini. Penjadwalan hanya menyimpan waktu; tidak ada eksekusi posting. Drag-and-drop hanya pada tampilan bulan.


## Phase 9 Scheduler

Scheduler beroperasi hanya di Electron main process; tidak ada localhost atau renderer worker. Satu timer mengamati jadwal UTC, lalu enqueue due approved drafts melalui Phase 8 persistent queue. Queue remains sole execution source and Queue Manager exposes explicit mock `runOnce`; no real posting occurs. Scheduler settings persist enabled state, polling interval, and IANA timezone. Upcoming view supports reschedule and cancellation, displays converted local time, and rejects ambiguous or nonexistent DST local times. Phase 9 checks use Node.js `node:sqlite` fixtures; Electron runtime and packaged behavior remain unverified.

## Phase 10: Official API adapters

`src/shared/platform-adapters.cjs` defines isolated mock-only adapter contract v1 for Facebook, Instagram, Threads and TikTok. Queue execution rechecks approved/scheduled draft state, draft/queue platform match, and assigned account platform before adapter execution. Since OAuth and API credentials are not configured, adapters report authorization unavailable and queue attempts require user action. No network calls or live posts occur.

| Platform | Official API capability | Current integration state |
| --- | --- | --- |
| Facebook | Page feed message/link posts; Page token, `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, and `CREATE_CONTENT` task | Unavailable; no OAuth, Page selection or media workflow |
| Instagram | Business/Creator media publishing through container and publish flow; permissions depend on login flow | Unavailable; no account eligibility, OAuth or media upload workflow |
| Threads | Container creation then publish; `threads_basic`, `threads_content_publish`, advanced access or tester relationship | Unavailable; no OAuth or processing flow |
| TikTok | Video/photo Content Posting; `video.publish`, current creator info, user-selected metadata and consent; audit required for public visibility | Unavailable; no auth, creator UX, upload, consent or audit flow |

Official documentation matrix: [docs/phase10-api-capabilities.md](docs/phase10-api-capabilities.md). Queue Manager shows capabilities, unavailable status, local-only account label, and local draft validation. Account label does not imply connected or authorized session.

`npm run check:phase10` uses synthetic SQLite and in-memory mock transports only. It tests adapter contract, failure isolation, approval/account revalidation, capability secrecy, and that unauthenticated queue work does not call publish transport. External platform access and Electron packaged runtime remain unverified.
