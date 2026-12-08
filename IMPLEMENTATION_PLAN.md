# SM Automation — Implementation Plan

## Status and scope

Planning artifact only. No application implementation, dependency installation, database creation, live account/service access, or runtime/build test performed. Root `AGENTS.md` states target requirements; this plan records repository evidence and a proposed phased path. Recheck source anchors before each implementation phase because line numbers can move.

## 1. Current architecture assessment

### Entry points and dependencies

- `package.json` selects CommonJS [`main.js`](main.js:1), with `npm start` as only script ([manifest](package.json:5)). It declares `xlsx` `^0.18.5`, Electron `^28.2.0`, and `electron-builder` `^24.9.0` ([manifest](package.json:12)); lockfile resolves Electron 28.3.3, electron-builder 24.13.3 and xlsx 0.18.5. No database driver is declared or resolved in the lockfile.
- [`main.js`](main.js:6) creates a `BrowserWindow`, loads `index.html`, enables `nodeIntegration`, disables `contextIsolation`, and enables `webviewTag` ([options](main.js:13)). It has no explicit preload or IPC handlers; imported `ipcMain` is unused in inspected source. This is current behavior, not the target.
- [`index.html`](index.html:9) is the active monolith. It contains inline application code, imports Tailwind from a remote CDN, directly uses Node `require`, defines UI and feature logic, persists state in `localStorage`, and embeds platform webviews. `renderer.js` only attaches basic navigation handlers ([renderer.js](renderer.js:1)); `style.css` and `renderer.js` are not the active HTML's main application implementation based on inspected references. `main.js.txt` is a text copy, not the package entry point.

### Shared state and feature areas

The HTML keeps significant shared state in one script: Excel rows/index/base directory ([`index.html`](index.html:1004), [`index.html`](index.html:1472)), Facebook groups and account lists in local storage ([`index.html`](index.html:682)), current platform/run ([`index.html`](index.html:3451)), and popout/window and webview guard state ([`index.html`](index.html:679), [`index.html`](index.html:1897)). Feature code and UI callbacks share this state directly.

Observed workflow areas include Facebook account grids, persisted groups, popouts and webview load queue/recovery; Marketplace listing import and per-account queue; Facebook group sharing and Inbox; Carousell listing import/run; WhatsApp follow-up import/run; platform tabs for Facebook, two WhatsApp views, TikTok, Instagram, Threads, myBCA, Reports, Meta Business and Carousell; and local report entry/history with a separate Google Sheets send path. Treat each as a distinct workflow; preserve working approved flows until separately reviewed for retirement.

### Import and content behavior to preserve

The Marketplace listing importer reads the first worksheet in workbook order, maps normalized headers and aliases with positional fallback, and consumes cached values through SheetJS ([`index.html`](index.html:1430), [`index.html`](index.html:1374)). It chooses the first parsed row to populate the form; import does not itself publish. Photo references split on semicolons/newlines and relative names resolve against workbook directory when path is available ([`index.html`](index.html:1444), [`index.html`](index.html:1508)). The queue requires both title and price ([`index.html`](index.html:4054)). Keep the `kategori`, `judul`, `harga`, `lokasi`, `keterangan`, `foto` contract, including `.xlsx`/`.xls` behavior where supported, and add synthetic fixtures before changing parser semantics. Carousell and WhatsApp follow-up importers remain separate contracts.

Description templating must be traced and documented during its extraction phase before behavior changes. Do not infer support for variables absent from code. Target variables, precedence and missing-value rules are specified in `AGENTS.md` and are requirements, not claims about current implementation.

### Trust boundaries and risks

Static source shows renderer Node integration, no context isolation, and embedded persistent webviews. The HTML writes a user-data-independent temporary preload file and configures it onto webviews; it contains browser identity alteration/recovery logic ([`index.html`](index.html:1805), [`index.html`](index.html:1883), [`index.html`](index.html:5480)). These are concrete migration and review risks. Do not extend identity alteration or security-control circumvention; preserve only approved workflows that comply with platform controls, and require explicit review before replacing/removing webviews or changing session partitions.

The HTML uses external CDN assets and contains external navigation/report transmission paths. One reporting fallback uses `no-cors`, where success cannot verify receipt ([`index.html`](index.html:7463)). No runtime requests or services were exercised. Restrict renderer navigation, webview origins, popups, permissions, filesystem exposure, and outgoing integrations at trusted boundaries. Authentication challenges remain user-controlled.

`waitUntilAccountReady` and Marketplace queue behavior can wait repeatedly for readiness ([`index.html`](index.html:1324), [`index.html`](index.html:4076)); persistent scheduling must replace indefinite transient control flow with bounded, observable states and explicit user action when needed.

### SQLite compatibility assessment

Static evidence establishes Electron 28.3.3 in the lockfile and no currently declared database driver. `better-sqlite3` is a native Node addon; source and manifest alone do not prove ABI compatibility or packaging correctness. The package version intended for adoption, Electron runtime ABI, Node toolchain, target OS/architectures, rebuild configuration, and packaged artifact behavior have not been established here. Therefore compatibility is **unverified**, not affirmed or rejected. Before adoption, select candidate versions and supported targets, check Electron 28's Node ABI against the selected addon/prebuild support and electron-builder rebuild path using available metadata, then install/build only under approved implementation scope. Release gate: packaged Electron smoke test for database open, migration, read/write, close, and recovery on every supported OS/architecture. No smoke test has run.

## 2. Target architecture

Adopt feature-oriented vanilla JavaScript modules, native ES Modules where package/runtime configuration permits, HTML and CSS. Keep CommonJS `main.js` until a deliberate module-format migration is planned. Suggested layout, adjusted to actual ownership during extraction:

```text
src/
  main/       lifecycle, database, account and job services, IPC
  preload/    narrow renderer-facing API
  renderer/   UI shell and feature modules
  shared/     validated contracts and pure utilities
plugins/      reviewed adapters with declared permissions
 database/    schema and versioned migrations
 tests/       fixtures, unit, migration, integration and packaging checks
```

Main owns database, secrets, scheduling and privileged actions. Preload exposes explicit methods only. Renderer owns presentation and user interaction. Validate IPC payloads in main; do not expose generic filesystem, shell, credential or arbitrary IPC methods. Adapters isolate platform behavior and failures. Plugins receive only reviewed declared capabilities.

SQLite is local and versioned. Candidate tables: accounts, sessions, profiles, templates, media, jobs, job logs, history, schedules, platform settings, plugin registry and application settings. Confirm schema, retention, backup and migration policy before implementation. Encrypt secrets via `safeStorage` or a maintained OS vault; fail closed if unavailable or decryption fails. Generate RFC 6238 TOTP locally in privileged process.

## 3. Phases, dependencies and gates

Phases proceed in order. Each phase needs a brief scope review before code changes; structural work needs plan acceptance under `AGENTS.md`. A failed gate stops migration of that slice; retain legacy path until discrepancy is resolved. No phase authorizes live accounts or service testing.

### Phase 0 — Approve scope and establish baselines (P0)

**Depends on:** documentation approval. **Work:** agree initial release, supported OS/architectures, workflow owners, data migration/backups and security boundaries. Capture legacy behavior with synthetic fixtures and record startup median, idle CPU/RAM, active CPU/RAM and peak memory under a documented representative workload on the same machine/build. Inventory reviewable workflow checkpoints.

**Gate:** baseline method, environment, fixture, repeated sample count and results recorded; each retained workflow has an owner and observable acceptance case; release targets and data recovery approach approved. No performance claim before measurement.

### Phase 1 — Characterize legacy contracts and isolate pure functions (P0)

**Depends on:** Phase 0. **Work:** add offline synthetic tests around Excel mapping, cached values, sheet order, aliases/positional fallback, title/price filtering, photo reference parsing and description rendering as actually implemented. Extract parser/normalizers into pure modules behind compatibility wrappers; no UI redesign or behavior change in same patch. Keep Carousell and WhatsApp importer fixtures separate.

**Gate:** legacy and extracted outputs match for fixtures; malformed/partial rows retain valid data with explicit error reporting; no workbook writes; tests use synthetic paths/data and no external transport. Any intentional behavior change gets separate approval and fixture update.

### Phase 2 — Electron trust boundary and narrow preload (P0)

**Depends on:** Phase 1 contracts; inventory of each direct `require`, shell, filesystem, webview and persistence call. **Work:** establish explicit preload API and validated IPC in main; migrate renderer capabilities incrementally; then disable Node integration and enable context isolation, with sandbox where compatible. Bound navigation, windows, external URLs, webview origins/permissions, and filesystem selection. Assess webview necessity, session partition effects, CDN replacement and CSP. Do not silently change persisted sessions or remove approved flows.

**Gate:** static configuration review confirms target preferences; tests prove unauthorized IPC methods/payloads and unapproved navigation fail closed; every retained action has least-privilege path; legacy session migration/rollback documented. Packaged smoke tests validate real window, preload, webviews if retained, and session persistence. Resolve compatibility before removing legacy bridge.

### Phase 3 — Local data layer and migration (P0)

**Depends on:** Phase 0 data approval and Phase 2 privileged ownership design. **Work:** choose SQLite driver only after ABI/toolchain/platform assessment; implement versioned schema, transactional migrations, backup/restore and data access services in main. Keep secrets outside plaintext DB fields; handle `safeStorage` failures with recovery, never downgrade. Migrate one approved data class at a time from local storage with idempotent import and rollback path.

**Gate:** migration repeatability, rollback/backup restore, corrupt/partial input handling, data integrity and secret absence in plaintext/logs/exports pass synthetic tests. `better-sqlite3` release adoption requires packaged Electron smoke test for DB open, migration, read/write, close and recovery on every supported OS/architecture. This gate remains unmet until run and recorded.

### Phase 4 — Accounts, profiles and session lifecycle (P1)

**Depends on:** Phases 2 and 3. **Work:** account/profile services, session status, authorized account selection, local RFC 6238 TOTP generation in main, recovery and user-directed reauthentication. Preserve group/session selection behavior where approved.

**Gate:** access controls and IPC validation tested; secrets never reach renderer/logs; unavailable decryption forces recovery; no automated challenge bypass; legacy session behavior explicitly reconciled.

### Phase 5 — Queue, scheduler and history (P1)

**Depends on:** Phases 1, 3 and 4. **Work:** stable job IDs, persistent states, bounded worker concurrency, pause/resume/cancel pending, eligible retries, logs, restart recovery, idempotency safeguards and user-action state. Separate domain transitions from UI. Build local adapter harness; migrate Marketplace first, then each separately approved workflow.

**Gate:** deterministic fake-clock tests cover state transitions, restart recovery, duplicate prevention, partial failures, cancellation and auth challenges; no real posting/network calls in tests; interrupted jobs reconcile without duplicate submission. Queue readiness must be bounded and visible.

### Phase 6 — Platform adapters and workflow migration (P1)

**Depends on:** Phases 2, 4 and 5. **Work:** version adapter contract (initialize, validate session, prepare content, publish, status, dispose), isolate adapter failures, map legacy workflows to adapters one at a time. Prioritize approved Facebook listing and group workflows; treat Carousell, WhatsApp follow-up and reporting as distinct adapters/contracts. Use official APIs where available and comply with terms, permissions and rate limits. Human verification remains required.

**Gate:** per-adapter contract tests with local fakes, authorization and rate-limit behavior, failure containment, user-action path and workflow parity review. External integration testing requires separate explicit authorization and suitable test accounts.

### Phase 7 — UI redesign, media and templates (P2)

**Depends on:** Phases 1–6 stable contracts. **Work:** replace legacy shell incrementally; consistent navigation and statuses, empty/loading/error states, search/filter, desktop resizing, media library and reusable templates. Add variables from `AGENTS.md` with precedence listing value, profile, application default; report missing values and preview rendered description before publishing. Sanitize at adapter boundary.

**Gate:** approved workflow acceptance cases pass; keyboard and window-size review; synthetic template tests cover all variables, missing values, currency and line breaks; no UI path exposes secrets. Feature scope based on release approval.

### Phase 8 — Plugins, analytics and release hardening (P2)

**Depends on:** stable adapters, data model and security boundaries. **Work:** reviewed plugin manifest/permissions, history and analytics only from validated stored data, packaging, recovery and operational documentation.

**Gate:** deny-by-default plugin capabilities tested; migration/backup recovery and security configuration review complete; packaged smoke tests pass on all supported targets; performance comparisons meet Phase 0 target or have an explicitly reviewed exception.

## 4. Priorities and initial release scope

**P0:** characterize current behavior, synthetic regression fixtures, least-privilege Electron boundary, secure local persistence and migration/recovery. **P1:** accounts/profiles, persistent jobs, and adapter migration for specifically approved existing workflows. **P2:** redesign polish, media library, analytics, plugins and other expansion.

Proposed initial release: secure application shell; local account/profile and session status management; Marketplace listing import with preview and compatible Excel contract; bounded persistent queue with progress, logs, cancel/recovery; one approved platform workflow through adapter; manual auth/verification; local history; packaging and recovery on agreed targets. Exclude plugins, analytics beyond basic history, and unapproved platform workflow expansion until release scope is accepted. Keep legacy workflows available during migration where feasible; any removal or replacement requires review and approval.

## 5. Validation and performance strategy

- Use synthetic workbook, session, profile and job fixtures. Do not copy operational workbook rows, account profiles or credentials into tests.
- Unit tests for pure parsers/templates/state transitions; migration tests against temporary local DB; IPC boundary tests; adapter contract tests with fake transports; packaging smoke tests on supported OS/architectures.
- Test failure paths: malformed workbook, missing photo, invalid IPC, unavailable safe storage, DB corruption/restore, interrupted job, unavailable login and user-required verification.
- Never describe static inspection as runtime validation. Do not install packages or run external-service flows without implementation authorization and appropriate test environment.
- Compare startup median and representative peak memory against Phase 0 baseline using same machine, Electron build, dataset and workflow. Also record idle/active CPU and RAM. Target no more than 10% regression in startup median or representative peak memory unless measured security/reliability need is reviewed and approved. Report sample count, method and measurements; no unsupported performance claims.

## 6. Approvals and unresolved validation

Plan acceptance is required before structural implementation. Approve initial release scope, supported targets, workflow retention/removal, SQLite schema/data migration and backup policy. Review Electron session partition changes before rollout. Review any external integration test separately. Native SQLite driver choice remains unresolved pending candidate-version/ABI/toolchain analysis and packaged smoke tests. No runtime, integration, performance, or packaging checks were performed for this planning task.

## 7. Source anchors inspected

- Entry/config: [`package.json`](package.json:5), [`main.js`](main.js:6), [`main.js` web preferences](main.js:13), [`index.html` CDN](index.html:9).
- Shared state and import: [`index.html`](index.html:1004), [`index.html`](index.html:1374), [`index.html`](index.html:1430), [`index.html`](index.html:1472), [`index.html`](index.html:1508).
- Session/webview: [`index.html`](index.html:682), [`index.html`](index.html:1324), [`index.html`](index.html:1883), [`index.html`](index.html:3451), [`index.html`](index.html:5480).
- Queues/workflows/reporting: [`index.html`](index.html:4033), [`index.html`](index.html:4054), [`index.html`](index.html:4724), [`index.html`](index.html:6719), [`index.html`](index.html:6968), [`index.html`](index.html:7231), [`index.html`](index.html:7463).
- Secondary renderer: [`renderer.js`](renderer.js:1).
