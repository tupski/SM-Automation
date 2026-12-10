# SM Automation: Implementation Plan

## Status and scope

Structural-only frontend extraction approved by explicit user instruction. Keep existing UI, workflows, Electron settings, preload/IPC, IDs, globals, localStorage keys and automation unchanged. No broad rewrite or security migration authorized by this slice. The user explicitly approved proceeding despite plan-acceptance gates, which serves as acceptance for this scoped structural work only. Recheck source anchors before each implementation phase because line numbers can move.

Supported platforms are Facebook, Instagram, Threads, and TikTok only. WhatsApp, myBCA, Carousell, and every other legacy integration are outside target scope and must be removed in a future migration only after dependency and regression checks establish safe removal. Keep current implementations until their removal phase is validated; do not extend them.

## 1. Current architecture assessment

### Entry points and dependencies

- `package.json` selects CommonJS [`main.js`](main.js:1), with `npm start` as only script ([manifest](package.json:5)). It declares `xlsx` `^0.18.5`, Electron `^28.2.0`, and `electron-builder` `^24.9.0` ([manifest](package.json:12)); lockfile resolves Electron 28.3.3, electron-builder 24.13.3 and xlsx 0.18.5. No database driver or proxy driver is declared or resolved in the lockfile.
- [`main.js`](main.js:6) creates a `BrowserWindow`, loads `index.html`, enables `nodeIntegration`, disables `contextIsolation`, and enables `webviewTag` ([options](main.js:13)). It has no explicit preload or IPC handlers; imported `ipcMain` is unused in inspected source. This is current behavior, not the target.
- At baseline, [`index.html`](index.html:9) contained inline application code and styles, imports Tailwind from a remote CDN, directly uses Node `require`, defines UI and feature logic, persists state in `localStorage`, and embeds platform webviews. Structural extraction now places CSS in root [`style.css`](style.css) and the former inline application script in root [`app.js`](app.js), loaded synchronously after the three existing module scripts to preserve globals and startup order. `renderer.js` remains legacy secondary code; `main.js.txt` is not the package entry point.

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

### Structural-only extraction record

The approved slice extracts the original inline style block verbatim to root `style.css` and inline application script verbatim to root `app.js`. Root `index.html` loads the stylesheet through a relative `file://`-compatible URL and loads `app.js` synchronously after `modules/listing-store.js`, `modules/media-store.js`, and `modules/ui-workspace.js`. Do not add asynchronous bootstrap, change `main.js` BrowserWindow preferences, alter preload/IPC, rewrite feature responsibilities, or change persisted keys as part of this slice. Follow-on domain modularization requires its own scoped review and behavior-level tests.

Follow-up validation updates only tests and this plan. Tests compare baseline inline CSS/JavaScript from `git show HEAD:index.html` against extracted files after trimming boundary whitespace, and verify unique HTML IDs plus existence of local stylesheet/script references. This parity check assumes HEAD identifies unchanged extraction baseline; if baseline commit changes, update the reference intentionally. No additional decomposition of `app.js` was attempted because shared globals make ownership boundaries unsafe without broader behavioral coverage. Remaining debt: monolithic application script and inline event handlers remain; extraction parity and static checks do not establish runtime workflow parity. Electron smoke remains an attempted validation, not a release/package check.

## 3. Phases, dependencies and gates

Phases proceed in this order. Each phase needs scope review before code changes; structural work needs plan acceptance under `AGENTS.md`. For the narrowly defined root frontend structural extraction recorded above, explicit user instruction to proceed is acceptance for that scope only. A failed gate stops migration of that slice; retain legacy path until discrepancy is resolved. No phase authorizes live accounts or service testing. SQLite driver and proxy implementation selection depend on compatibility assessment, and both must align with the current Electron/electron-builder toolchain unless approved changes establish otherwise.

### Phase 1: Electron architecture and security

**Depends on:** plan acceptance and workflow/security boundary inventory. **Work:** establish explicit preload API and validated IPC in main; migrate renderer capabilities incrementally; target `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true` where compatible. Bound navigation, windows, external URLs, webview origins/permissions, and filesystem selection. Assess webview necessity, session partition effects, CDN replacement and CSP. Do not silently change persisted sessions or remove supported workflows.

**Gate:** static configuration review confirms target preferences; tests prove unauthorized IPC methods/payloads and unapproved navigation fail closed; every retained action has least-privilege path; session migration/rollback documented. Packaged smoke tests validate real window, preload, webviews if retained, and session persistence. Resolve compatibility before removing legacy bridge.

### Phase 2: SQLite and encrypted credentials

**Depends on:** Phase 1 privileged ownership design and approved schema, retention, backup and data migration policy. **Work:** select SQLite driver only after ABI/toolchain/platform assessment; implement versioned schema, transactional migrations and main-process data services. Model multi-account/multi-proxy ownership and optional assignments. Add encryption boundary for passwords, proxy credentials and TOTP secrets. Keep secrets out of plaintext fields and backups; handle `safeStorage` failures with recovery, never downgrade. Migrate one approved data class at a time from local storage with idempotent import and rollback path.

**Gate:** migration repeatability, rollback, backup/restore, corrupt/partial input handling, data integrity, credential exclusion and secret absence in plaintext/logs/exports pass synthetic checks. Native SQLite release adoption requires packaged Electron smoke test for DB open, migration, read/write, close and recovery on every supported OS/architecture. This gate remains unmet until run and recorded.

### Phase 3: Account Manager and local TOTP

**Depends on:** Phases 1 and 2. **Work:** account/profile services for multiple accounts per supported platform, session status, authorized account selection, local RFC 6238 TOTP generation in main, recovery and user-directed reauthentication. Keep TOTP secret and generated codes in privileged process. Preserve group/session selection behavior only for approved supported workflows.

**Gate:** access controls and IPC validation checked; secrets and OTP codes never reach renderer/logs; unavailable decryption forces recovery; no automated challenge bypass; account/session behavior explicitly reconciled.

### Phase 4: Proxy Manager

**Depends on:** Phases 1 and 2, with account relationships from Phase 3. **Work:** select compatible proxy implementation after verifying HTTP, HTTPS, supported SOCKS5 and authentication behavior. Support optional account assignment, dedicated/sticky policy, manual assignment/reassignment, visible status, testing, health checks, measured latency, connection errors/history and unexpected IP change/challenge reporting. Encrypt authentication credentials; omit them from backup and require re-entry after restore. Limit use to legitimate network isolation and account connectivity.

**Gate:** transport/auth compatibility and packaged behavior demonstrated on supported targets; encrypted credentials unavailable to renderer/logs/exports/backups; assignment persistence and history verified; health/latency based on measurements; security restrictions prohibit evasion, proxy rotation to evade limits, CAPTCHA bypass, fingerprint spoofing and rate-limit/security-challenge circumvention.

### Phase 5: Excel importer and templates

**Depends on:** Phases 1–3 and data model. **Work:** preserve current Marketplace listing workbook contract and parser behavior through synthetic fixtures, then add row validation/reporting, multi-photo resolution, preview and supported template variables from `AGENTS.md`. Keep legacy unsupported importers separate only for dependency/regression checks before planned removal; do not expand them.

**Gate:** legacy and extracted supported-workflow outputs match fixtures; malformed/partial rows retain valid data with explicit error reporting; no workbook writes; tests use synthetic paths/data and no external transport. Any intentional behavior change gets separate approval and fixture update.

### Phase 6: Media Library

**Depends on:** Phases 1, 2 and 5. **Work:** add local media asset indexing and selection with validated file access, metadata and links to content. Avoid duplicating large files without a defined retention and backup policy.

**Gate:** allowed file boundaries and failure handling validated; missing or moved assets reported; backup behavior documented; no unrestricted filesystem access exposed to renderer/plugins.

### Phase 7: Calendar and approval workflow

**Depends on:** Phases 2, 5 and 6. **Work:** content drafts, approval states, calendar views, platform-specific content preview, duplicate content checking and bulk content editing. Track approval transitions and surface missing template variables or assets before scheduling.

**Gate:** state transitions and permission rules checked; preview reflects resolved platform-specific content; no unapproved content reaches queue; empty/loading/error states and destructive actions handled.

### Phase 8: Persistent Queue

**Depends on:** Phases 2–5 and 7. **Work:** stable job IDs, persistent states, bounded worker concurrency, pause/resume, global pause, cancel pending, configurable bounded retries, logs, restart recovery, idempotency safeguards and user-action state. Separate domain transitions from UI. No security/auth challenge retries.

**Gate:** deterministic fake-clock checks cover state transitions, restart recovery, duplicate prevention, partial failures, cancellation and auth/security challenges; no real posting/network calls in checks; interrupted jobs reconcile without duplicate submission. Queue readiness must be bounded and visible.

### Phase 9: Scheduler

**Depends on:** Phase 8. **Work:** scheduling and due-job recovery over persistent queue, with bounded concurrency and clear pause/resume behavior. Keep user-action-required jobs out of automatic retries.

**Gate:** fake-clock checks cover due times, restart recovery, pause/resume, cancellation, retry bounds and timezone/clock failure handling; no security challenge is automated or retried.

### Phase 10: Adapters for four supported platforms

**Depends on:** Phases 1, 3, 5, 7–9. **Work:** version adapter contract (initialize, validate session, prepare/preview content, publish, status, dispose), isolate adapter failures, and migrate approved workflows one at a time for Facebook, Instagram, Threads and TikTok. Use official APIs where available and comply with terms, permissions and rate limits. Human verification remains required. Keep every unsupported integration out of target adapters/plugins and remove legacy integrations only after dependency and regression checks.

**Gate:** per-adapter contract checks with local fakes, authorization and rate-limit behavior, failure containment, user-action path and workflow parity review. Dependency and regression evidence must establish safe retirement before deleting each unsupported integration. External integration testing requires separate explicit authorization and suitable test accounts.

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

The ordered phases above define dependency order. Initial work prioritizes Electron architecture/security, SQLite/encrypted credentials, Account Manager/TOTP, and Proxy Manager before importer, media, calendar/approval, queue, scheduler and adapters. History/Analytics, Plugin Manager, Backup/Restore, and UI integration/testing/release follow as specified. Release scope remains subject to plan acceptance and supported OS/architecture decisions.

Proposed navigation and roadmap are listed in Section 2. Do not imply roadmap features are implemented. Keep navigation aligned with actual release scope and mark unfinished destinations as coming soon or omit them.

## 5. Validation and performance strategy

- Use synthetic workbook, session, profile, proxy and job fixtures. Do not copy operational workbook rows, account profiles, credentials or proxy secrets into checks.
- Unit checks for pure parsers/templates/state transitions; migration checks against temporary local DB; IPC boundary checks; adapter contract checks with fake transports; packaging smoke checks on supported OS/architectures.
- Check failure paths: malformed workbook, missing photo, invalid IPC, unavailable safe storage, DB corruption/restore, interrupted job, unavailable login, user-required verification, proxy connection failure, unsupported proxy auth, and unexpected IP change.
- Never describe static inspection as runtime validation. Do not install packages or run external-service flows without implementation authorization and appropriate test environment.
- Compare startup median and representative peak memory against measured baseline using same machine, Electron build, dataset and workflow. Also record idle/active CPU and RAM. Target no more than 10% regression in startup median or representative peak memory unless measured security/reliability need is reviewed and approved. Report sample count, method and measurements; no unsupported performance claims.

## 6. Approvals and unresolved validation

Plan acceptance is required before structural implementation. Approve supported targets, workflow retention/removal, SQLite schema/data migration, credential handling, backup/retention policy, and proxy implementation compatibility. Review Electron session partition changes before rollout. Review any external integration test separately. Native SQLite driver choice remains unresolved pending candidate-version/ABI/toolchain analysis and packaged smoke tests. Proxy driver and compatible SOCKS5/auth behavior remain unresolved pending implementation assessment. No runtime, integration, performance, or packaging checks were performed for this documentation task.

## 7. Source anchors inspected

- Entry/config: [`package.json`](package.json:5), [`main.js`](main.js:6), [`main.js` web preferences](main.js:13), [`index.html` CDN](index.html:9), root [`style.css`](style.css), root [`app.js`](app.js).
- Shared state and import: [`index.html`](index.html:1004), [`index.html`](index.html:1374), [`index.html`](index.html:1430), [`index.html`](index.html:1472), [`index.html`](index.html:1508).
- Session/webview: [`index.html`](index.html:682), [`index.html`](index.html:1324), [`index.html`](index.html:1883), [`index.html`](index.html:3451), [`index.html`](index.html:5480).
- Queues/workflows/reporting: [`index.html`](index.html:4033), [`index.html`](index.html:4054), [`index.html`](index.html:4724), [`index.html`](index.html:6719), [`index.html`](index.html:6968), [`index.html`](index.html:7231), [`index.html`](index.html:7463).
- Secondary renderer: [`renderer.js`](renderer.js:1).
