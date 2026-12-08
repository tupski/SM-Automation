# TASK: Prepare SM Automation Refactor Documentation

You are working on the existing repository:

https://github.com/tupski/SM-Automation

Your task is to prepare the project for a major refactor and UI redesign.

## Important Instructions

Read the existing `AGENTS.md` if it exists.

Use the requirements below to create or update:

1. `AGENTS.md`
2. `IMPLEMENTATION_PLAN.md`

Do not implement application features yet.

## Project Direction

The project will undergo:

- Structural refactoring.
- UI redesign.
- SQLite integration.
- Improved multi-account management.
- Scheduler.
- Persistent queue manager.
- Job monitoring.
- Multi-platform adapter architecture.
- Posting history and analytics.
- Media library.
- Reusable content templates.
- Plugin system.

## Technology Preference

The application must remain lightweight.

Preferred stack:

- Electron.
- Vanilla JavaScript.
- Native ES Modules.
- HTML and CSS.
- SQLite.
- Electron safeStorage for sensitive credentials.

Avoid React, Vue, Angular, and unnecessary frontend frameworks.

Evaluate `better-sqlite3` compatibility with the existing Electron version before recommending it.

## Account Management Requirements

The application should eventually support:

- Platform.
- Username.
- Password.
- TOTP 2FA secret.
- Account profile.
- Account status.
- Session management.

Password and TOTP secrets must be encrypted at rest.

TOTP must be generated locally using RFC 6238. Never send secrets to external OTP generator websites.

Authentication challenges requiring user intervention must remain user-controlled. Do not implement CAPTCHA bypass, stealth mechanisms, or security-control circumvention.

## Excel Requirements

Preserve compatibility with the current Excel template:

| Column | Description |
|---|---|
| kategori | Category |
| judul | Title |
| harga | Price |
| lokasi | Location |
| keterangan | Description |
| foto | Image paths |

Add dynamic description placeholders:

- `{kategori}`
- `{judul}`
- `{harga}`
- `{lokasi}`
- `{telepon}`
- `{nomor_telepon}`
- `{nomor_wa}`
- `{nama_agent}`
- `{nama_agency}`

Support values from listing data, account/agent profiles, and application defaults.

Missing variables must be reported before publishing.

Preserve line breaks and support multiple photo paths.

## Audit Scope

The existing application has a large monolithic `index.html`.

Do not repeatedly scan or print the entire file.

Perform a focused audit only:

1. Identify entry points.
2. Identify current major modules and their approximate locations.
3. Identify important shared state and dependencies.
4. Identify Electron security and IPC dependencies.
5. Identify existing Excel import behavior.
6. Identify existing platform workflows that should be preserved.
7. Identify the safest incremental migration order.

Reuse existing repository documentation where possible.

Do not inspect unrelated files without a concrete reason.

Do not spend tokens reproducing entire source files in your response.

## Required Documents

### AGENTS.md

Define:

- Project objectives.
- Technology decisions.
- Architecture rules.
- Database and credential security.
- Excel and template requirements.
- Queue and scheduler rules.
- Platform adapter architecture.
- Plugin security.
- UI/UX guidelines.
- Electron security.
- Development workflow.
- Definition of done.

### IMPLEMENTATION_PLAN.md

Define:

- Current architecture assessment.
- Target architecture.
- Implementation phases.
- Dependencies between phases.
- Priorities.
- Acceptance criteria.
- Migration strategy.
- Performance requirements.
- Testing strategy.
- Initial release scope.

## Working Rules

- Documentation-only task.
- Do not modify `index.html`.
- Do not modify `main.js`.
- Do not modify `package.json`.
- Do not install dependencies.
- Do not create database files.
- Do not implement application code.
- Do not remove existing functionality.
- Do not make commits or push changes.

If the repository already contains either document, preserve useful existing content and update it rather than blindly overwriting it.

## Final Response

After completing the task, report only:

1. Files created or updated.
2. Important architectural decisions.
3. Key risks discovered.
4. Recommended first implementation phase.
5. Any assumptions that require approval.

Keep the report concise.

Do not start implementation until explicitly instructed.