# SM Automation: Implementation Plan

## Status and scope

Implementation status: TASK 007 hybrid desktop and localhost web foundation implemented on branch `refactor/electron-foundation`. TASK 008 Phase 2 groundwork adds versioned core schema, driver-injected local repository, safeStorage-backed secret boundary, and scoped Node.js checks. Phase 4 proxy manager adds CRUD, encrypted proxy credentials, account assignments, connection history, bounded protocol health checks, and narrow Electron IPC. Phase 5 native listing and content management adds migration v3, listing/template CRUD, content preview and draft persistence through desktop IPC. Phase 6 Media Library adds trusted local media storage, migration v5 draft-reference snapshots, validated imports, metadata and preview operations, and usage protection. Phase 7 Content Calendar and Approval Workflow adds migration v6 (draft status, rejection_notes, scheduled_at, content_status_history), trusted transition validation in `src/shared/approval-services.cjs`, mandatory rejection notes, full status history with actor and timestamps, transactional status changes, snapshot immutability for approved/scheduled drafts, calendar UI with month/week/day views, platform/status filters, timezone-aware display (stored UTC, rendered local), approval inbox, and drag-and-drop reschedule on month view. TASK 015 Phase 8 adds migration v7 persistent queue items/events, eligible draft validation, duplicate prevention, atomic claims, execution lock, bounded retries, sanitized errors, stale recovery, mock executor contract and Queue Manager UI. UI supports list/filter/history, approved/scheduled draft enqueue, priority/reorder, item/global pause, cancel, manual retry and explicit one-item mock execution. TASK 016 Phase 9 adds trusted main-process scheduler, persisted settings, UTC due transfer into the sole Phase 8 queue, restart recovery, duplicate prevention, timezone-aware schedule/reschedule/cancel UI and DST gap/fold rejection. Queue execution remains explicit mock `runOnce`; no real posting or network calls. Electron runtime unverified on host; browser/server checks do not validate packaged Electron behavior. Phase checks use Node.js 24 `node:sqlite` fixtures; these do not demonstrate Electron compatibility. Production Electron SQLite and safeStorage integration remain unverified. Existing legacy files remain unchanged and recoverable; their workflows are not connected to the new renderer. No packaged smoke, GUI click-through, session persistence, or performance check completed. Phase 1, Phase 2 and Phase 4 runtime gates remain open. Verification in this task: check-phase7, check-foundation, check-hybrid, check-phase2..6 all passed; `node --check` on touched files passed; `git diff --check` clean; verification was browser-mode and Node fixture only, Electron runtime unverified on host.

This plan began as a planning artifact. Phase 1 foundation implemented on `refactor/electron-foundation`; Phase 2 groundwork implemented without dependency installation or live account/service access. Node 24 fixture checks can exercise SQLite code, but Electron 28 database compatibility and packaged runtime remain unverified. Recheck source anchors before each implementation phase because line numbers can move.

Supported platforms are Facebook, Instagram, Threads, and TikTok only. WhatsApp, myBCA, Carousell, and every other legacy integration are outside target scope and must be removed in a future migration only after dependency and regression checks establish safe removal. Keep current implementations until their removal phase is validated; do not extend them.

## 1. Current architecture assessment

### Entry points and dependencies

- `package.json` selects CommonJS [`main.js`](main.js:1), with `npm start` as only script ([manifest](package.json:5)). It declares legacy `xlsx` `^0.18.5`, Electron `^28.2.0`, and `electron-builder` `^24.9.0` ([manifest](package.json:12)); Phase 5 does not use Excel or add dependencies. No database driver or proxy driver is declared or resolved in the lockfile.
- [`main.js`](main.js:6) creates a `BrowserWindow`, loads `index.html`, enables `nodeIntegration`, disables `contextIsolation`, and enables `webviewTag` ([options](main.js:13)). It has no explicit preload or IPC handlers; imported `ipcMain` is unused in inspected source. This is current behavior, not the target.
- [`index.html`](index.html:9) is the active monolith. It contains inline application code, imports Tailwind from a remote CDN, directly uses Node `require`, defines UI and feature logic, persists state in `localStorage`, and embeds platform webviews. `renderer.js` only attaches basic navigation handlers ([`renderer.js`](renderer.js:1)); `style.css` and `renderer.js` are not the active HTML's main application implementation based on inspected references. `main.js.txt` is a text copy, not the package entry point.

### Shared state and feature areas

The HTML keeps significant shared state in one script: Excel rows/index/base directory ([`index.html`](index.html:1004), [`index.html`](index.html:1472)), Facebook groups and account lists in local storage ([`index.html`](index.html:682)), current platform/run ([`index.html`](index.html:3451)), and popout/window and webview guard state ([`index.html`](index.html:679), [`index.html`](index.html:1897)). Feature code and UI callbacks share this state directly.

Observed workflow areas include Facebook account grids, persisted groups, popouts and webview load queue/recovery; Marketplace listing import and per-account queue; Facebook group sharing and Inbox; Carousell listing import/run; WhatsApp follow-up import/run; platform tabs for Facebook, two WhatsApp views, TikTok, Instagram, Threads, myBCA, Reports, Meta Business and Carousell; and local report entry/history with a separate Google Sheets send path. Treat legacy behavior as evidence only. Preserve approved workflows for the four supported platforms; do not extend unsupported integrations. Before removing each unsupported integration, check dependencies, shared code and data, and run regression checks for retained workflows.

### Import and content behavior to preserve

The Marketplace listing importer reads the first worksheet in workbook order, maps normalized headers and aliases with positional fallback, and consumes cached values through SheetJS ([`index.html`](index.html:1430), [`index.html`](index.html:1374)). It chooses the first parsed row to populate the form; import does not itself publish. Photo references split on semicolons/newlines and relative names resolve against workbook directory when path is available ([`index.html`](index.html:1444), [`index.html`](index.html:1508)). The queue requires both title and price ([`index.html`](index.html:4054)). Keep the `kategori`, `judul`, `harga`, `lokasi`, `keterangan`, `foto` contract, including `.xlsx`/`.xls` behavior where supported, and add synthetic fixtures before changing parser semantics. Carousell and WhatsApp importers are separate legacy contracts and require their own dependency/regression checks before removal; they are not target integrations.

Description templating must be traced and documented during its extraction phase before behavior changes. Do not infer support for variables absent from code. Target variables, precedence and missing-value rules are specified in `AGENTS.md` and are requirements, not claims about current implementation.

### Trust boundaries and risks

Static source shows renderer Node integration, no context isolation, and embedded persistent webviews. The HTML writes a user-data-independent temporary preload file and configures it onto webviews; it contains browser identity alteration/recovery logic ([`index.html`](index.html:1805), [`index.html`](index.html:1883), [`index.html`](index.html:5480)). These are concrete migration and review risks. Do not extend identity alteration or security-control circumvention; preserve only approved workflows that comply with platform controls, and require explicit review before replacing/removing webviews or changing session partitions.

The HTML uses external CDN assets and contains external navigation/report transmission paths. One reporting fallback uses `no-cors`, where success cannot verify receipt ([`index.html`](index.html:7463)). No runtime requests or services were exercised. Restrict renderer navigation, webview origins, popups, permissions, filesystem exposure, and outgoing integrations at trusted boundaries. Authentication challenges remain user-controlled. Proxies may serve legitimate network isolation and account-specific connectivity only. Never implement proxy rotation to evade limits, CAPTCHA bypass, fingerprint spoofing, or rate-limit/security-challenge circumvention. Surface unexpected IP changes and platform challenges for user review.

`waitUntilAccountReady` and Marketplace queue behavior can wait repeatedly for readiness ([`index.html`](index.html:1324), [`index.html`](index.html:4076)); persistent scheduling must replace indefinite transient control flow with bounded, observable states and explicit user action when needed.

### SQLite and proxy compatibility assessment

Static evidence establishes Electron 28.3.3 in the lockfile and no currently declared database driver. `better-sqlite3` is a native Node addon; source and manifest alone do not prove ABI compatibility or packaging correctness. The package version intended for adoption, Electron runtime ABI, Node toolchain, target OS/architectures, rebuild configuration, and packaged artifact behavior have not been established here. Therefore compatibility is **unverified**, not affirmed or rejected. Before adoption, select candidate versions and supported targets, check Electron 28's Node ABI against selected addon/prebuild support and electron-builder rebuild path using available metadata, then install/build only under approved implementation scope. Release gate: packaged Electron smoke test for database open, migration, read/write, close, and recovery on every supported OS/architecture. No smoke test has run.

No proxy implementation or driver is declared. Select a maintained, compatible implementation only after verifying HTTP/HTTPS and compatible SOCKS5 transports, supported authentication, Electron integration, secret handling, and packaging targets. Keep proxy credentials encrypted using Electron `safeStorage` or a maintained OS credential vault. Fail closed if encryption/decryption fails; never silently persist plaintext. No proxy health, latency or connectivity result may be claimed until measured.

## 2. Target architecture and product scope

Adopt feature-oriented vanilla JavaScript modules, native ES Modules where package/runtime configuration permits, HTML and CSS. Keep CommonJS `main.js` until a deliberate module-format migration is planned. Suggested layout, adjusted to actual ownership during extraction:

```text
src/
  main/       lifecycle, database, account, proxy and job services, IPC
  preload/    narrow renderer-facing API
  renderer/   UI shell and feature modules
  shared/     validated contracts and pure utilities
plugins/      reviewed adapters with declared permissions
database/     schema and versioned migrations
tests/       fixtures, unit, migration, integration and packaging checks
```

Main owns database, secrets, proxy connections, scheduling and privileged actions. Preload exposes explicit methods only. Renderer owns presentation and user interaction. Validate IPC payloads in main; do not expose generic filesystem, shell, credential, proxy-secret or arbitrary IPC methods. Adapters isolate platform behavior and failures. Plugins receive only reviewed declared capabilities and support Facebook, Instagram, Threads or TikTok.

SQLite is local and versioned. Schema must support multiple accounts per platform and multiple proxies, optional account-to-proxy relationships, dedicated/sticky assignment, assignment/status state, and proxy connection/health history. Candidate tables: accounts, sessions, profiles, proxies, proxy assignments, proxy connection history, content drafts, approvals, templates, media, jobs, job logs, history, schedules, platform settings, plugin registry and application settings. Confirm schema, retention, backup and migration policy before implementation. Backups may include proxy configuration and assignments but must exclude proxy authentication credentials; restore requires credential re-entry. Encrypt passwords, proxy credentials and TOTP secrets at rest. Keep secrets and generated OTP codes in the privileged process, do not expose them in logs, exports, backups, analytics or error reports, and fail closed on unavailable encryption/decryption. Generate RFC 6238 TOTP locally from common Base32 secrets.

Proxy Manager requirements: optional no-proxy or per-account dedicated/sticky assignment; manual assignment and reassignment; assignment visible in account and proxy views; HTTP/HTTPS and compatible SOCKS5 support; testing, health checks, measured latency, status, connection errors and history. Use only for legitimate network isolation/account-specific connectivity. No evasion, rotation to avoid limits, CAPTCHA bypass, fingerprint spoofing, or circumvention of rate limits/security challenges. Surface unexpected IP changes and platform challenges for user action.

Product roadmap includes Account Health Monitor, Content Calendar, Draft/Approval Workflow, Performance Analytics grounded in available validated data, Backup/Restore with secret exclusion and recovery, Activity Log/Error Center, Duplicate Content Checker, Bulk Content Editing, Global Queue Pause, Configurable Retry Policy, and Platform-specific Content Preview.

Proposed navigation: Dashboard, Accounts, Proxies, Content Manager, Media Library, Content Calendar, Queue Manager, Posting History, Analytics, Plugins, Settings. Include only implemented destinations in navigation; label unimplemented roadmap destinations as coming soon or omit them.

## 3. Phases, dependencies and gates

Phases proceed in this order. Each phase needs scope review before code changes; structural work needs plan acceptance under `AGENTS.md`. A failed gate stops migration of that slice; retain legacy path until discrepancy is resolved. No phase authorizes live accounts or service testing. SQLite driver and proxy implementation selection depend on compatibility assessment, and both must align with the current Electron/electron-builder toolchain unless approved changes establish otherwise.

### TASK 007: Hybrid desktop and localhost web foundation

**Status:** Implemented. Added `src/shared` app contract/services, fixed Electron preload methods, browser and Electron adapters, read-only localhost API, shared shell with Coming soon routes, `web`, and `check:hybrid`. Server requires valid `PORT`, binds only `127.0.0.1`, checks exact `Host`, validates supplied API `Origin` and permits missing Origin only with `Sec-Fetch-Site: same-origin`, serves GET-only health/app-info/version endpoints without CORS, and restricts static files to renderer directory with explicit MIME and security headers. No SQLite, account, content, queue or other feature workflow was added. Dependencies and lockfile unchanged. Browser shell/API passed current runtime check; Electron runtime remains unverified.

**Validation gate:** Run `npm run check:foundation` and `npm run check:hybrid`. Electron runtime remains unverified in this host because previous launch resolved to Node.js v18 without Electron APIs. Browser server checks do not demonstrate Electron window/preload behavior. Legacy workflows remain disconnected; parity is limited to shell/runtime metadata, not workflow functionality.

### Phase 1: Electron architecture and security

**Implementation note:** manifest points to `src/main/index.cjs`; preload exposes only the fixed `getInfo`, `getVersion`, and `getHealth` app calls. Renderer is shared with `web`, which serves the same assets from a loopback-only server. Main denies non-app navigation, new windows, webviews, and permissions. This establishes a foundation but does not migrate legacy workflows. Static and HTTP checks cover source configuration and local server routes. Browser startup, API metadata, navigation, and mobile overflow were exercised. Runtime gate remains open: prior launch through the current tool invokes Node.js v18 with Electron APIs unavailable (`app` is undefined), so Electron window, IPC, navigation, session and packaged checks remain unverified.

**Depends on:** plan acceptance and workflow/security boundary inventory. **Work:** establish explicit preload API and validated IPC in main; migrate renderer capabilities incrementally; target `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true` where compatible. Bound navigation, windows, external URLs, webview origins/permissions, and filesystem selection. Assess webview necessity, session partition effects, CDN replacement and CSP. Do not silently change persisted sessions or remove supported workflows.

**Gate:** static configuration review confirms target preferences; tests prove unauthorized IPC methods/payloads and unapproved navigation fail closed; every retained action has least-privilege path; session migration/rollback documented. Packaged smoke tests validate real window, preload, webviews if retained, and session persistence. Resolve compatibility before removing legacy bridge.

### Phase 2: SQLite and encrypted credentials

**Status:** Partial implementation only; release gate open. Added `src/shared/db-migrations.cjs` migration v1 for `accounts`, `account_sessions`, `profiles`, `proxies`, `proxy_assignments`, `proxy_connection_history`, `app_settings`, and `secret_blobs`; `src/shared/data-repository.cjs` accepts an injected DatabaseSync-compatible driver and safeStorage boundary. Secret writes fail closed when encryption is unavailable; decryption failures require recovery. Electron main looks for `node:sqlite`, creates the intended `app.getPath('userData')/data/app.sqlite` location only when a driver exists, and otherwise logs persistence unavailable. No DB method or secret API is exposed through preload or localhost; localhost remains metadata-only. `node:sqlite` is available in Node.js 24 for synthetic checks but unavailable/unvalidated in the Electron 28 runtime, so no production persistence availability is claimed. No driver installed and lockfile unchanged. No TOTP, feature UI, Phase 3 work, import, backups, or migration from legacy local storage added.

**Depends on:** Phase 1 privileged ownership design and approved schema, retention, backup and data migration policy. Schema currently limited to Phase 2 approved core tables above. Broader schema classes, retention, backup/restore, corrupt database recovery and legacy data import remain deferred pending explicit policy. **Work completed:** injectable repository with core account/proxy/settings CRUD and encrypted secret blobs; main-process-only storage ownership; database path selection and capability detection.

**Checks:** `npm run check:phase2` uses Node.js `node:sqlite` as a fixture driver to check migration repeatability, CRUD, reopen persistence, ciphertext sentinel absence from DB bytes, unavailable driver/encryption failures, and decryption failure handling. This does not validate Electron safeStorage behavior or Electron database compatibility. Run repository foundation/hybrid checks as regression checks.

**Gate:** migration repeatability, rollback, backup/restore, corrupt/partial input handling, complete data integrity, credential exclusion and secret absence in plaintext/logs/exports pass synthetic checks. Native SQLite release adoption requires a selected compatible driver and packaged Electron smoke test for DB open, migration, read/write, close and recovery on every supported OS/architecture. Gate remains unmet; do not describe Phase 2 as complete or production-ready.

### Phase 3: Account Manager and local TOTP

**Status:** Account metadata CRUD implemented for Facebook, Instagram, Threads and TikTok. Main process provides local RFC 6238 TOTP setup and verification through narrow, validated Electron IPC. TOTP uses six digits, 30-second periods and HMAC-SHA1. Secrets are encrypted with Electron safeStorage before persistence; OTP generation and verification stay in main. Account responses omit passwords, secrets and OTPs. Accounts UI includes loading, empty and error states, accessible native dialogs, edit, delete confirmation and TOTP enrollment. Browser mode disables account operations because it has no OS-backed encryption. No password storage, login automation or challenge bypass.

**Runtime limitation:** Electron 28 SQLite and safeStorage integration remain unverified on this host. Missing SQLite or encryption disables account operations. `npm run check:phase3` validates RFC vectors and service/storage behavior with Node.js `node:sqlite` and fixture encryption; this does not prove packaged Electron behavior.

**Depends on:** Phases 1 and 2. **Work completed:** account metadata CRUD, local TOTP enrollment and verification, encrypted pending/active TOTP secrets, and shared Accounts UI. Profile/session workflows and legacy session selection remain deferred.

**Gate:** synthetic TOTP vectors and boundary checks, platform validation, secret-free account responses, encrypted storage and fail-closed browser/service behavior pass. Electron sender validation remains in place. Packaged Electron validation remains open; no challenge automation is included.

### Phase 4: Proxy Manager

**Status:** Phase 4 backend and renderer implementation present. Migration v2 adds health-history query indexes; v1 owns proxy, assignment, history and encrypted secret tables. The driver-injected repository provides proxy CRUD, encrypted optional username/password credentials, assignment read/write, health history and status persistence. Proxy service validates input, omits credentials from public records, fails closed without desktop SQLite plus OS-backed encryption, and tests HTTP CONNECT, HTTPS TLS plus CONNECT, or SOCKS5 greeting/authentication/CONNECT against a target served on loopback. Checks use stored encrypted credentials only inside the main process and record measured latency and opaque error codes. Timeout is configurable per test from 100 to 30000 ms, default 5000 ms. Electron exposes narrow proxy IPC after sender validation. Renderer Proxy Manager provides list, add/edit, confirmed delete, search and protocol/status filters, detail, assigned accounts, manual assign/change/unassign, timeout selection, and check result/history. Empty, loading and error states are present. Credentials are accepted only in editor password fields, and never shown in list/detail or returned by test results. Browser local server exposes capability status only; renderer browser adapter does not request proxy mutation/testing routes. `npm run check:phase4` exercises service persistence, encryption, loopback HTTP CONNECT and authenticated SOCKS5 handshakes, validation, and failure results. It does not validate packaged Electron or click through GUI controls.

**Limitations:** Loopback relay test proves protocol negotiation and proxy connection to a local target, not public internet reachability, target-specific access, or platform access. HTTPS proxy TLS validation uses Node.js trusted certificates and rejects invalid certificates. External proxy tests are not run. No third-party proxy driver selected or installed. Electron safeStorage/SQLite integration, packaged runtime, Electron ABI and full GUI click-through remain unverified. Browser runtime cannot perform proxy operations because local server has no corresponding routes.

**Depends on:** Phases 1 and 2, with account relationships from Phase 3. Remaining runtime work: packaged Electron validation, cross-target transport/auth testing, and GUI click-through. Keep proxy use limited to legitimate network isolation and account connectivity. No IP identity check or platform challenge detection is implemented because no validated source exists.

**Gate:** service-level HTTP CONNECT and authenticated SOCKS5 negotiation, credential isolation, timeout validation, assignment persistence and history have synthetic checks. HTTPS proxy handshake lacks a local certificate-backed test fixture. Packaged behavior and Electron safeStorage/SQLite integration remain unverified. Browser capability-only behavior remains fail-closed. Proxy use excludes evasion, rotation to evade limits, CAPTCHA bypass, fingerprint spoofing and rate-limit/security-challenge circumvention. Phase 4 implementation work stops here; these runtime gates remain open.

### Phase 5: Native Listing and Content Management

**Status:** implemented. Migration v3, repository/service CRUD, duplicate checks, search/category filtering, bulk edits, reusable templates, listing/profile/default placeholder resolution, missing-variable reports, currency/linebreak formatting, platform preview and draft-only variants are present. Phase 5 feature scope is complete; runtime compatibility remains unverified.

**Validation:** Earlier recorded Phase 5 and regression outcomes require their original run records; final Phase 6 verification does not rerun them. Electron 28 packaged runtime remains unverified.

**Scope limit:** Phase 5 work stopped before this authorized Phase 6 implementation.

### Phase 6: Media Library

**Status:** implemented. Migration v4 adds `media_assets`; migration v5 snapshots draft media references. Main owns trusted storage under `app.getPath('userData')/media`, generated opaque filenames, atomic writes, size and binary signature checks. Narrow preload APIs provide capability, list, import, metadata update, delete and preview reads. Media Library supports native multi-file upload, drag/drop, metadata, grid/list, search, category/folder/type filters, sort, preview/detail, rename, single/bulk delete and usage protection. Listing and draft records retain `media:<asset-id>` references. Browser mode remains fail-closed.

**Validation:** Final `npm run check:phase6` passed. The check covers migration v5, trusted storage, signature rejection, checksum persistence, filters, metadata update, preview reads, reference protection, missing-file reporting and reopen persistence. `git diff --check` exited 0; Git emitted only an LF-to-CRLF notice for the existing `package.json` worktree change. Electron 28 packaged runtime, GUI click-through and performance remain unverified. Six pre-existing check scripts have worktree modifications visible in the current diff; pre-task snapshot is unavailable, so exact preservation cannot be asserted. Those scripts were not modified during this final verification; no Phase 7 work is included.

**Gate:** allowed file boundaries and failure handling validated; missing or moved assets reported; backup behavior documented; no unrestricted filesystem access exposed to renderer/plugins.

### Phase 7: Calendar and approval workflow

**Depends on:** Phases 2, 5 and 6. **Work:** content drafts, approval states, calendar views, platform-specific content preview, duplicate content checking and bulk content editing. Track approval transitions and surface missing template variables or assets before scheduling.

**Gate:** state transitions and permission rules checked; preview reflects resolved platform-specific content; no unapproved content reaches queue; empty/loading/error states and destructive actions handled.

### Phase 8: Persistent Queue

**Status:** Implemented for local persistence and mock execution. Migration v7 adds `queue_items` and `queue_events`, draft/platform/account references, status, priority/order, ready/scheduled timestamps, attempt count, retry metadata and sanitized error fields. Repository operations cover eligible enqueue, duplicate active entry prevention, filtering/history, cancellation, item/global pause, priority/reorder, atomic claim, completion/failure, manual retry, stale recovery and SQLite execution lock. Queue service accepts only `approved` or `scheduled` drafts; bounded exponential retry applies only to transient errors. Permanent and user-action-required errors stay terminal. Secret sanitization runs before database and event persistence. Executor contract is defined for Phase 10; Electron currently injects mock executor only. No scheduler timing, real posting or network calls.

**Validation:** `node scripts/check-phase8.cjs` passed. It covers migration, queue CRUD/filtering, eligibility, duplicates, atomic claims/concurrent protection, pause/global pause, priority/order, retries/backoff, terminal errors, stale recovery, reopen persistence, lock, mock lifecycle and secret redaction. Foundation, hybrid, Phase 2–7 and Phase 8 checks passed with Node.js 24 `node:sqlite` fixtures. These do not validate Electron or packaged runtime. Electron runtime unverified on host; browser/server checks do not validate packaged Electron behavior.

**Gate:** Phase 8 fixture checks pass. Electron SQLite/preload behavior, packaged smoke and GUI click-through remain unverified. Phase 9 scheduler implementation follows in the next section. Renderer UI guidance followed for semantic tables, keyboard scroll regions, and responsive layouts.

### Phase 9: Scheduler

**Status:** Implemented. `src/shared/scheduler-services.cjs` runs only in Electron main process. One bounded timer scans due `scheduled` drafts and transfers them into Phase 8 `queue_items` using UTC `scheduled_at`/`ready_at`; active queue deduplication prevents repeated transfer. Queue claim requires scheduled and ready timestamps to be due. The scheduler recovers interrupted processing items at startup, pauses transfer when global queue pause is set, and shares the single Phase 8 queue service and execution lock. It never runs a renderer or localhost worker. Execution stays on Queue Manager's explicit mock `runOnce`; real posting and network calls remain absent.

Scheduler settings persist enabled state, bounded polling interval, IANA display time zone, and fixed concurrency 1. Upcoming schedule UI supports approved draft scheduling, queue state visibility, cancel, and reschedule; pending queue readiness updates atomically with a reschedule. Cancelling a schedule also cancels pending/paused queue item and draft status; running item cancellation fails closed. UTC instants remain canonical; IANA zone metadata is retained for display. Local time conversion rejects ambiguous and nonexistent DST times. Calendar schedule/reschedule methods retain compatibility and update scheduler metadata through repository operations. Settings and scheduling IPC are narrow and sender-validated; browser adapter remains unavailable.

**Validation:** `npm run check:phase9` uses Node.js `node:sqlite`, a fake clock and fake timer host. Covers UTC normalization, due/future transfer, no duplicate transfer, global pause, queue pause/reschedule/cancel, upcoming timezone metadata, restart recovery, timer lifecycle, and bounded settings. Phase 8 check removes its tautological assertion and verifies paused claim behavior. Electron runtime remains unverified; this check does not prove native Electron SQLite, packaged startup, or GUI click-through.

**Gate:** service and static contract checks pass; packaged runtime, Electron SQLite compatibility, GUI click-through, and production scheduler behavior remain unverified. No platform executor is introduced in Phase 9.

### Phase 10: Adapters for four supported platforms

**Status:** Implemented as isolated mock-only adapters and capability metadata. Contract v1 exposes `initialize`, `validateSession`, `prepareContent`, `preview`, `publish`, `status`, and `dispose`. Main-process Queue Manager execution re-reads each draft and requires current `approved`/`scheduled` state, matching platform and assigned matching account. Mock session validation reports unavailable, so queue attempts stop as `user_action_required`; no live API client, OAuth, token storage, network transport, or post request is wired. Renderer displays per-platform capability, unavailable status, and local-only content validation. Existing unsupported legacy integrations are untouched.

**Official API capability matrix (documentation checked 2026-12-09):** Facebook Page feed message/link publishing requires Page access token, `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, and Page `CREATE_CONTENT`; Instagram publishing uses professional account media containers and requires login-flow permissions and account eligibility; Threads publishing uses create-container then publish with `threads_basic` and `threads_content_publish`, plus advanced access or tester relationship; TikTok Content Posting uses `video.publish`, latest creator info, user-selected settings/consent, and audit for public visibility. Unaudited TikTok clients have `SELF_ONLY` restriction, up to 5 users posting per 24 hours, and creator/post caps. All app integrations remain unavailable. Detailed sources and notes: [docs/phase10-api-capabilities.md](docs/phase10-api-capabilities.md).

**Validation:** `npm run check:phase10` uses synthetic SQLite and injected in-memory mocks. It covers contract methods, unsupported-platform rejection, adapter failure isolation, capability secrecy, content validation, approval revalidation, account-platform mismatch, unavailable session/user-action path, and proof that rejected execution never calls publish transport. External API calls were not made.

**Gate:** Mock contract and queue execution checks pass. Authorized API execution stays unavailable pending separately approved OAuth and secret lifecycle, platform-specific content/media/consent UX, rate-limit handling, approved app access, and suitable external test authorization. Electron packaged behavior remains unverified. Phase 10 does not start Phase 11.

### Phase 11: Posting History and Analytics

**Depends on:** Phases 2, 8–10. **Work:** history and performance analytics only from available, validated stored data. Add Activity Log/Error Center with actionable errors and no secrets in messages.

**Gate:** metrics trace to stored sources and definitions; unavailable data shown as unavailable; logs and analytics exclude credentials and OTP codes; errors remain actionable and do not disclose secrets.

### Phase 12: Plugin Manager

**Depends on:** stable adapter, data and security boundaries from Phases 1, 2 and 10. **Work:** reviewed plugin manifest and permissions, allow only the four supported platforms, and enforce capabilities at privileged boundaries.

**Gate:** deny-by-default plugin capabilities checked; plugins cannot obtain arbitrary credential, proxy-secret or filesystem access; unsupported platforms rejected.

### Phase 13: Backup and Restore

**Depends on:** approved schema and retention from Phase 2, plus account/proxy/content data models. **Work:** backup/restore for approved local data and proxy configuration/assignments, excluding passwords, proxy credentials and TOTP secrets. Restore validates format/migrations and requires secret re-entry or reauthentication.

**Gate:** backup integrity, compatibility, interrupted restore recovery and secret exclusion checked using synthetic data; corrupted backups fail safely without overwriting recoverable data.

### Phase 14: UI integration, testing and release

**Depends on:** prior phases and accepted release scope. **Work:** integrate proposed navigation: Dashboard, Accounts, Proxies, Content Manager, Media Library, Content Calendar, Queue Manager, Posting History, Analytics, Plugins, Settings. Show only implemented destinations or mark them coming soon. Provide consistent statuses, search/filter, empty/loading/error states, confirmations, desktop resizing, responsive layout and keyboard operation. Record release checks, performance comparisons, packaging and recovery results.

**Gate:** approved workflow acceptance cases pass; keyboard/window-size review; synthetic template tests cover variables, missing values, currency and line breaks; no UI path exposes secrets. Packaged smoke tests pass on supported targets; migration/backup recovery and security configuration review complete; performance comparisons meet Phase 0 target or have an explicitly reviewed exception. No result is claimed until measured and recorded.

## 4. Priorities and release scope

The ordered phases above define dependency order. Phase 5 now delivers native listing and content preparation. Initial priorities included Electron architecture/security, SQLite/encrypted credentials, Account Manager/TOTP, and Proxy Manager. History/Analytics, Plugin Manager, Backup/Restore, and UI integration/testing/release follow as specified. Release scope remains subject to plan acceptance and supported OS/architecture decisions.

Proposed navigation and roadmap are listed in Section 2. Do not imply roadmap features are implemented. Keep navigation aligned with actual release scope and mark unfinished destinations as coming soon or omit them.

## 5. Validation and performance strategy

- Use synthetic workbook, session, profile, proxy and job fixtures. Do not copy operational workbook rows, account profiles, credentials or proxy secrets into checks.
- Unit checks for pure parsers/templates/state transitions; migration checks against temporary local DB; IPC boundary checks; adapter contract checks with fake transports; packaging smoke checks on supported OS/architectures.
- Check failure paths: malformed workbook, missing photo, invalid IPC, unavailable safe storage, DB corruption/restore, interrupted job, unavailable login, user-required verification, proxy connection failure, unsupported proxy auth, and unexpected IP change.
- Never describe static inspection as runtime validation. Do not install packages or run external-service flows without implementation authorization and appropriate test environment.
- Phase 10 official API references checked 2026-12-09: Facebook Pages feed, Instagram Content Publishing, Threads posts/publishing, TikTok Content Posting API and Content Sharing Guidelines. All four app statuses remain unavailable. Instagram docs may present endpoint-specific rate-limit details; future implementation must read current official values rather than hardcode one from this phase.
- Phase 4: `npm run check:phase4` exercises proxy CRUD, encrypted credential persistence through fixture safeStorage, account assignments, history, local HTTP CONNECT and authenticated SOCKS5 negotiation, configurable timeout validation, credential-free test result shapes, and browser fail-closed capability contract. Checks do not validate real HTTPS certificates, public internet/target access, Electron safeStorage, Electron SQLite, packaging, or full GUI click-through. Regression commands include Phase 3, Phase 2, foundation and hybrid checks.
- Phase 1 foundation: `npm run check:foundation` passed; `node --check` passed for main, preload and renderer JavaScript. Electron startup attempted with `npm start` and direct `electron.cmd`, both failed before app initialization because Electron APIs were unavailable in the Node.js v18 process. No GUI, package, IPC behavior, navigation behavior, legacy regression or performance result verified.
- Compare startup median and representative peak memory against measured baseline using same machine, Electron build, dataset and workflow. Also record idle/active CPU and RAM. Target no more than 10% regression in startup median or representative peak memory unless measured security/reliability need is reviewed and approved. Report sample count, method and measurements; no unsupported performance claims.

## 6. Approvals and unresolved validation

Plan acceptance is required before structural implementation. Approve supported targets, workflow retention/removal, SQLite schema/data migration, credential handling, backup/retention policy, and proxy implementation compatibility. Review Electron session partition changes before rollout. Review any external integration test separately. Native SQLite driver choice remains unresolved pending candidate-version/ABI/toolchain analysis and packaged smoke tests. Proxy transport is implemented with Node.js built-ins, but HTTPS certificate behavior and cross-platform packaged behavior remain unverified. Phase 4 implementation is stopped; Electron runtime, full GUI click-through, live proxy integration, performance, and packaging evidence remain open. Phase 10 integrations remain unavailable: no OAuth, real credentials, or API transport. Do not represent local account records as connected or authorized.

## 7. Source anchors inspected

- Entry/config: [`package.json`](package.json:5), [`main.js`](main.js:6), [`main.js` web preferences](main.js:13), [`index.html` CDN](index.html:9).
- Shared state and import: [`index.html`](index.html:1004), [`index.html`](index.html:1374), [`index.html`](index.html:1430), [`index.html`](index.html:1472), [`index.html`](index.html:1508).
- Session/webview: [`index.html`](index.html:682), [`index.html`](index.html:1324), [`index.html`](index.html:1883), [`index.html`](index.html:3451), [`index.html`](index.html:5480).
- Queues/workflows/reporting: [`index.html`](index.html:4033), [`index.html`](index.html:4054), [`index.html`](index.html:4724), [`index.html`](index.html:6719), [`index.html`](index.html:6968), [`index.html`](index.html:7231), [`index.html`](index.html:7463).
- Secondary renderer: [`renderer.js`](renderer.js:1).
