# AGENTS.md

# SM Automation: AI Development Guidelines

## 1. Project overview

SM Automation is a lightweight legacy Electron desktop application for managing authorized account sessions, preparing content, and running platform workflows. The current application is concentrated in `index.html`; project direction is incremental refactor and UI redesign that preserves useful approved workflows while improving security, reliability, and maintainability without unnecessary CPU or RAM growth.

Treat repository evidence as current behavior and this guide as target requirements. Do not describe planned features as implemented.

## 2. Product scope and development goals

Only supported platforms: Facebook, Instagram, Threads, TikTok. Future migration removes every other legacy integration, including WhatsApp, myBCA, and Carousell, only after dependency and regression checks establish safe removal. Do not extend unsupported integrations during migration.

1. Refactor incrementally; reuse working behavior where appropriate.
2. Redesign UI while retaining approved workflows for the four supported platforms.
3. Add local persistent data with SQLite and versioned migrations.
4. Improve multi-account and session management, including local TOTP.
5. Add a dedicated proxy manager with transparent account assignment and health information.
6. Add content preparation, media, calendar and approval workflows.
7. Add persistent queues, scheduling, monitoring, history and analytics grounded in stored data.
8. Establish isolated platform adapters and a permissioned plugin architecture.
9. Strengthen Electron security, recovery, backup/restore and packaging.

Do not start a full rewrite or remove useful workflows without dependency and regression checks. Removing unsupported legacy integrations is an explicit product requirement, subject to those checks.

## 3. Technology decisions

- Electron desktop runtime; vanilla JavaScript, native ES Modules, HTML5, and CSS3.
- SQLite for local persistence. Consider `better-sqlite3` only after checking selected Electron version, Node ABI, target platforms and packaging toolchain. Compatibility and packaged runtime have not yet been demonstrated for this repository.
- Electron `safeStorage` for secrets, with safe handling when unavailable.
- Prefer Node.js built-ins and small dependencies.
- Avoid React, Vue, Angular, Next.js, Nuxt, Livewire, Inertia, unnecessary state-management frameworks, backend servers, and cloud databases for core local functionality.
- Do not introduce TypeScript or a bundler without a concrete requirement and approval.

Current manifest uses CommonJS entry point `src/main/index.cjs`; scripts include desktop `start`, browser `web`, `check:foundation`, and `check:hybrid`. Electron is `^28.2.0`, `electron-builder ^24.9.0`, and `xlsx ^0.18.5`; lockfile remains unchanged. No database or proxy driver is declared. TASK 007 added no dependencies. Electron runtime remains unverified on the current host; browser server checks do not verify packaged Electron behavior.

## 4. Architecture principles

Use small, feature-oriented modules with explicit ownership. Adjust suggested paths after inspection; do not create empty abstractions.

```text
src/
  main/       Electron lifecycle, services, IPC
  preload/    narrow renderer API
  renderer/   UI, features, styles
  shared/     contracts and pure utilities
plugins/      reviewed platform extensions
 database/    schema and versioned migrations
tests/       unit, migration, integration, packaging checks
```

- Main process owns database access, credentials, proxy connections, scheduling, and privileged operations.
- Renderer must not access Node.js APIs directly.
- Use an explicit preload API, context isolation, and validated, narrow IPC. Current hybrid app contract exposes only `getInfo`, `getVersion`, and `getHealth`.
- Keep domain logic outside UI components.
- Validate inputs at trust boundaries; fail closed on invalid requests.
- Isolate platform adapters and contain adapter failures.
- Do not expose unrestricted filesystem, proxy credential, account credential, or credential-vault capabilities to renderer or plugins.
- Avoid uncontrolled globals and event handlers; migrate existing shared state in deliberate slices.

## 5. Data, accounts, proxies and credential security

Use local SQLite with versioned migrations. Schema must support multiple accounts per platform and multiple proxies, including optional account-to-proxy relationships, dedicated or sticky assignment, assignment/status state, and connection/health history. Candidate entities: accounts, account sessions, profiles, proxies, proxy assignments and connection history, content drafts, approvals, templates, media assets, posting jobs and logs, posting history, schedules, platform settings, plugin registry, and application settings. Approve schema, retention, backup and data migration before implementation; review destructive changes separately.

Proxy manager requirements:

- Support HTTP and HTTPS proxies and compatible SOCKS5 proxies. Validate supported authentication and transport behavior against chosen implementation before adoption.
- Allow no proxy or an optional dedicated/sticky proxy assignment per account. Support manual assignment and reassignment, with assignment visibility in account and proxy views.
- Provide proxy testing, health checks, latency measurements, status, connection errors and connection history. Do not imply health or latency until measured.
- Encrypt proxy authentication credentials at rest with `safeStorage` or a maintained OS credential vault. Backups may include proxy configuration and assignments but must exclude credentials. Restore must require credential re-entry where secrets are absent.
- Use proxies only for legitimate network isolation and account-specific connectivity. Do not implement evasion, proxy rotation to evade limits, CAPTCHA bypass, fingerprint spoofing, or circumvention of rate limits or security challenges. Surface unexpected IP changes and platform challenges for user review; never suppress or automatically bypass them.

Passwords, proxy credentials and TOTP secrets must never be persisted in plaintext or exposed to renderer, logs, exports, backups, analytics, or error reports. Encrypt before persistence with `safeStorage` or a maintained OS credential vault. If encryption is unavailable or decryption fails, stop secret-dependent work and require recovery or reauthentication; never downgrade silently.

Generate RFC 6238 TOTP locally from common Base32 secrets. Keep secret material and generated OTP codes in the privileged process. Never send secrets or OTP codes to third parties. Never log OTP codes.

## 6. Excel import and content templates

Preserve the existing listing workbook contract during migration: `kategori`, `judul`, `harga`, `lokasi`, `keterangan`, and `foto`. Current importer reads first worksheet in workbook order, maps header aliases with positional fallback, and uses cached cell values; queue separately requires both title and price. Preserve behavior through fixtures before deliberate improvements. Support `.xlsx` and `.xls` where feasible.

- Validate rows and report invalid rows without losing valid ones.
- Support multiple photo paths separated by semicolons or newlines. Resolve relative paths against workbook directory when available. Do not silently modify workbooks.
- Preview imported rows before queueing; preview resolved, platform-specific content before publishing.
- Support `{kategori}`, `{judul}`, `{harga}`, `{lokasi}`, `{telepon}`, `{nomor_telepon}`, `{nomor_wa}`, `{nama_agent}`, and `{nama_agency}` plus controlled custom variables where applicable to approved workflows.
- Variable precedence: explicit content value, account/agent profile, application default.
- Report missing variables; never insert misleading values silently.
- Support currency formatting, preserve intentional line breaks, normalize imported `<br>` to readable breaks, and encode/sanitize at platform boundary.
- Treat legacy Carousell and WhatsApp importers as separate contracts during dependency and regression checks before their future removal. Do not assume Marketplace workbook contract applies to other workflows.

## 7. Queue and scheduler

Persistent job capabilities: create, schedule, pause/resume, globally pause/resume queue, cancel pending, retry eligible failures under a configurable retry policy, track progress/account/platform, show logs, and recover interrupted jobs on restart. Suggested states: `draft`, `awaiting_approval`, `scheduled`, `queued`, `running`, `completed`, `failed`, `cancelled`, `awaiting_user_action`.

Use stable job IDs and idempotency safeguards where supported. Retry policy must be configurable within safe bounded limits. Do not retry authentication challenges, security challenges, or failures requiring a person. Require explicit user action for verification, CAPTCHA, authorization, unexpected IP changes, or other platform security prompts. Never automate challenge circumvention.

## 8. Platform adapters and plugins

Only Facebook, Instagram, Threads and TikTok are supported platform adapters. Define and version an adapter contract for initialization, session validation, content preparation and preview, publishing, job status, and disposal. Each adapter owns platform-specific behavior; one failure must not crash the application. Integrations require authorized accounts and must use official APIs where available, follow terms and rate limits, and respect security controls.

Plugins declare ID, name, version, supported platform, required permissions, entry point, and compatibility version. Support only the four approved platforms. Review plugins and enforce permissions at privileged boundaries. Never grant arbitrary credential, proxy or filesystem access. Unsupported legacy integrations are removed only after dependency and regression checks.

## 9. Product features and navigation

Roadmap capabilities:

- Account Health Monitor.
- Content Calendar.
- Draft/Approval Workflow.
- Performance Analytics based on available, validated data.
- Backup/Restore with secret exclusion and recovery flow.
- Activity Log/Error Center.
- Duplicate Content Checker.
- Bulk Content Editing.
- Global Queue Pause.
- Configurable Retry Policy.
- Platform-specific Content Preview.

Hybrid shell navigation: Dashboard, Accounts, Proxies, Content Manager, Media Library, Content Calendar, Queue Manager, Posting History, Analytics, Plugins, Settings. Dashboard is current implemented destination; other routes display Coming soon placeholders. Workflow parity is limited to shared shell and runtime metadata; legacy feature workflows remain disconnected.

Provide consistent statuses, search/filtering, empty/loading/error states, destructive-action confirmation, and desktop-window responsiveness. Keep UI lightweight: avoid unnecessary animation, large UI libraries, excessive DOM work, and unbounded concurrency.

Capture baseline startup time, idle and active CPU/RAM, and representative workload before refactoring. Compare same machine, Electron build, data fixture and workflow afterward. Plan acceptance target: no more than 10% regression in median startup time or representative peak memory unless a measured security or reliability need is reviewed and approved. Record measurements and method; do not claim results without measurement.

## 10. Electron security and current compatibility risks

Current `main.js` enables `nodeIntegration`, disables `contextIsolation`, and enables `webviewTag`. Active HTML uses inline scripts, directly calls `require`, creates persistent platform webviews, writes a temporary preload script, includes remote Tailwind CDN, and can open external destinations. These are migration dependencies and real risk surfaces, not permission to remove supported workflows without review.

- Target `nodeIntegration: false`, `contextIsolation: true`, explicit preload, and `sandbox: true` where compatible.
- Replace renderer Node calls with narrow preload/IPC methods; validate every payload in main.
- Restrict navigation, new windows, external URLs, webview destinations, permissions, proxy configuration and filesystem access.
- Assess whether embedded remote platform pages remain necessary and bound origins and capabilities; do not use webviews or proxies for security-control circumvention.
- Add restrictive CSP as inline scripts and remote CDN dependencies are removed or safely migrated.
- Do not weaken web security or silently change session partitions during migration. Document and review effects on existing sessions.
- Preserve user-controlled authentication and verification. No CAPTCHA bypass, stealth, fingerprint spoofing, rate-limit/security-challenge circumvention, or unauthorized access.
- Detect and surface unexpected IP changes and platform challenges for user action.

## 11. Development workflow and approvals

1. Read this guide and `IMPLEMENTATION_PLAN.md` before implementation.
2. Inspect only phase-relevant source. Use plan source anchors as navigation aids; re-check anchors after edits.
3. Record worktree state before changes; make small, reversible, scoped changes.
4. Keep documentation synchronized. Do not modify unrelated modules.
5. Add/run relevant checks when implementation is authorized. Never claim an unrun check passed.
6. Report changed files, test and packaging results, risks, and unresolved validation.

Documentation/planning may proceed without code changes. Structural refactor requires plan acceptance; TASK 007 implementation was explicitly authorized. Review migrations before destructive schema changes. Remove unsupported integrations only after dependency and regression checks; retain current implementations until that removal phase is approved and safe. Native SQLite adoption requires packaged Electron smoke test on each supported OS/architecture before release. Do not install dependencies, access live accounts/services, publish, commit, or push without explicit task authorization. TASK 007 added no dependencies, SQLite, or feature workflows.

## 12. Definition of done

A feature is complete when ownership is isolated, inputs validated, errors handled, sensitive data protected, relevant checks pass, compatible approved workflows remain usable, documentation matches behavior, and no unrelated behavior changed. Release checks include supported-platform packaged smoke tests, migration/backup recovery, security configuration review, and baseline-relative performance results. Supported social platforms remain Facebook, Instagram, Threads and TikTok only.
