# AGENTS.md

# SM Automation — AI Development Guidelines

## 1. Project overview

SM Automation is a lightweight legacy Electron desktop application for managing authorized account sessions, preparing listing content, and running platform workflows. The current application is concentrated in `index.html`; the project direction is an incremental refactor and UI redesign that preserves useful workflows while improving security, reliability, and maintainability without unnecessary CPU or RAM growth.

Treat repository evidence as current behavior and this guide as target requirements. Do not describe planned features as implemented.

## 2. Development goals

1. Refactor incrementally; reuse working behavior where appropriate.
2. Redesign UI while retaining approved workflows.
3. Add local persistent data with SQLite and versioned migrations.
4. Improve account and session management.
5. Add persistent queues, scheduling, job monitoring, and history.
6. Establish isolated platform adapters and a permissioned plugin architecture.
7. Add media library, reusable templates, and analytics where data supports them.
8. Strengthen Electron security, recovery, and packaging.

Do not start a full rewrite or remove useful workflows without approval.

## 3. Technology decisions

- Electron desktop runtime; vanilla JavaScript, native ES Modules, HTML5, and CSS3.
- SQLite for local persistence. Consider `better-sqlite3` only after checking the selected Electron, Node ABI, platform, and packaging toolchain. No native compatibility or packaged runtime has yet been demonstrated for this repository.
- Electron `safeStorage` for secrets, with safe handling when unavailable.
- Prefer Node.js built-ins and small dependencies.
- Avoid React, Vue, Angular, Next.js, Nuxt, Livewire, Inertia, unnecessary state-management frameworks, backend servers, and cloud databases for core local functionality.
- Do not introduce TypeScript or a bundler without a concrete requirement and approval.

Current manifest uses CommonJS entry point `main.js`, script `start` only, Electron `^28.2.0`, `electron-builder ^24.9.0`, and `xlsx ^0.18.5`; lockfile resolves Electron 28.3.3, electron-builder 24.13.3, and xlsx 0.18.5. No database driver is declared. Keep recommendations aligned with current manifest until a planned migration is approved.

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

- Main process owns database access, credentials, scheduling, and privileged operations.
- Renderer must not access Node.js APIs directly.
- Use an explicit preload API, context isolation, and validated, narrow IPC.
- Keep domain logic outside UI components.
- Validate inputs at trust boundaries; fail closed on invalid requests.
- Isolate platform adapters and contain adapter failures.
- Do not expose unrestricted filesystem or credential capabilities to renderer or plugins.
- Avoid uncontrolled globals and event handlers; migrate existing shared state in deliberate slices.

## 5. Data and credential security

Use local SQLite with versioned migrations. Candidate entities: accounts, account sessions, profiles, content templates, media assets, posting jobs and logs, posting history, schedules, platform settings, plugin registry, and application settings. Approve schema and data migration before implementation; review destructive changes separately.

Passwords and TOTP secrets must never be persisted in plaintext or exposed to renderer, logs, exports, backups, analytics, or error reports. Encrypt before persistence with `safeStorage` or a maintained OS credential vault. If encryption is unavailable or decryption fails, stop secret-dependent work and require recovery or reauthentication; never downgrade silently.

Generate RFC 6238 TOTP locally from common Base32 secrets. Keep secret material in the privileged process. Never send secrets or OTP codes to third parties. Never log OTP codes.

## 6. Excel import and content templates

Preserve the existing listing workbook contract: `kategori`, `judul`, `harga`, `lokasi`, `keterangan`, and `foto`. Current importer reads first worksheet in workbook order, maps header aliases with positional fallback, and uses cached cell values; listing queue separately requires both title and price. Preserve behavior through fixtures before making deliberate improvements. Support `.xlsx` and `.xls` where feasible.

- Validate rows and report invalid rows without losing valid ones.
- Support multiple photo paths separated by semicolons or newlines. Resolve relative paths against workbook directory when available. Do not silently modify workbooks.
- Preview imported rows before queueing; preview resolved description before publishing.
- Support `{kategori}`, `{judul}`, `{harga}`, `{lokasi}`, `{telepon}`, `{nomor_telepon}`, `{nomor_wa}`, `{nama_agent}`, and `{nama_agency}` plus controlled custom variables.
- Variable precedence: explicit listing value, account/agent profile, application default.
- Report missing variables; never insert misleading values silently.
- Support currency formatting, preserve intentional line breaks, normalize imported `<br>` to readable breaks, and encode/sanitize at platform boundary.
- Treat Carousell and WhatsApp follow-up importers as separate workflows; do not assume Marketplace workbook contract applies to them.

## 7. Queue and scheduler

Persistent job capabilities: create, schedule, pause/resume, cancel pending, retry eligible failures, track progress/account/platform, show logs, and recover interrupted jobs on restart. Suggested states: `draft`, `scheduled`, `queued`, `running`, `completed`, `failed`, `cancelled`, `awaiting_user_action`.

Use stable job IDs and idempotency safeguards where supported. Do not retry authentication challenges or failures that require a person. Require explicit user action for verification, CAPTCHA, or authorization prompts.

## 8. Platform adapters and plugins

Define and version an adapter contract for initialization, session validation, content preparation, publishing, job status, and disposal. Each adapter owns platform-specific behavior; one failure must not crash the application. Integrations require authorized accounts and must use official APIs where available, follow terms and rate limits, and respect security controls.

Plugins declare ID, name, version, supported platform, required permissions, entry point, and compatibility version. Review plugins and enforce permissions at privileged boundaries. Never grant arbitrary credential or filesystem access.

## 9. UI and performance

Prioritize dashboard, accounts, content/templates, media, scheduler, queue, history, analytics, plugin management, and settings according to accepted release scope. Provide consistent navigation, statuses, search/filtering, empty/loading/error states, destructive-action confirmation, and desktop-window responsiveness.

Keep UI lightweight: avoid unnecessary animation, large UI libraries, excessive DOM work, and unbounded concurrency. Capture baseline startup time, idle and active CPU/RAM, and representative workload before refactoring. Compare the same machine, Electron build, data fixture, and workflow afterward. Plan acceptance target: no more than 10% regression in median startup time or representative peak memory, unless a measured security or reliability need is reviewed and approved. Record measurements and method; do not claim results without running the measurement.

## 10. Electron security and current compatibility risks

Current `main.js` enables `nodeIntegration`, disables `contextIsolation`, and enables `webviewTag`. The active HTML uses inline scripts, directly calls `require`, creates persistent platform webviews, writes a temporary preload script, includes a remote Tailwind CDN, and can open external destinations. These are migration dependencies and real risk surfaces, not permission to remove workflows without review.

- Target `nodeIntegration: false`, `contextIsolation: true`, explicit preload, and `sandbox: true` where compatible.
- Replace renderer Node calls with narrow preload/IPC methods; validate every payload in main.
- Restrict navigation, new windows, external URLs, webview destinations, permissions, and filesystem access.
- Assess whether embedded remote platform pages remain necessary and bound their origins and capabilities; do not use webviews for security-control circumvention.
- Add restrictive CSP as inline scripts and remote CDN dependencies are removed or safely migrated.
- Do not weaken web security or silently change session partitions during migration. Document and review effects on existing sessions.
- Preserve user-controlled authentication and verification. No CAPTCHA bypass, stealth, fingerprint spoofing to evade restrictions, rate-limit circumvention, or unauthorized access.

## 11. Development workflow and approvals

1. Read this guide and `IMPLEMENTATION_PLAN.md` before implementation.
2. Inspect only phase-relevant source. Use the plan's source anchors as navigation aids; re-check anchors after edits.
3. Record worktree state before changes; make small, reversible, scoped changes.
4. Keep documentation synchronized. Do not modify unrelated modules.
5. Add/run relevant tests when implementation is authorized. Never claim an unrun check passed.
6. Report changed files, test and packaging results, risks, and unresolved validation.

Documentation/planning may proceed without code changes. Structural refactor begins only after plan acceptance. Review migrations before destructive schema changes. Review any removal or replacement of a working workflow before implementation. Native SQLite adoption requires a packaged Electron smoke test on each supported OS/architecture before release. Do not install dependencies, access live accounts/services, publish, commit, or push without explicit task authorization.

## 12. Definition of done

A feature is complete when its ownership is isolated, inputs validated, errors handled, sensitive data protected, relevant tests pass, compatible approved workflows remain usable, documentation matches behavior, and no unrelated behavior changed. Release checks also include supported-platform packaged smoke tests, migration/backup recovery, security configuration review, and baseline-relative performance results.
