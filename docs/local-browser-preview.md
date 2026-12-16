# Local synthetic browser preview

Run `npm start` to launch Electron as usual and start the preview at http://127.0.0.1:3303. Open that address manually. If the port is busy, the launcher prints a warning and Electron continues. No alternate port is used. The preview closes when Electron exits or the launcher handles SIGINT or SIGTERM.

Run `node scripts/local-preview.cjs` to serve the preview without starting Electron. Port 3303 must be free. If an existing Electron launcher owns the port, close it normally before starting the standalone preview. The launcher reads preview assets at startup, so a browser reload alone cannot update assets served by an older launcher.

Open either fictional Marketplace listing to edit its title, description, price in IDR, location, sample profile, account target, and photos. Save updates the listing in this tab. Cancel discards draft edits. Select Run simulation on a saved listing to watch the Layar Browser log progress through the demo session, form, fields, photo check, and review. The run ends at simulated review. Reload restores the original samples and clears the activity log.

Select up to six JPEG, PNG, or WebP files of up to 10 MB each to replace the draft photos, or use Clear photos to remove them. The browser displays files through object URLs. Edits and photos stay in page memory. The preview has no upload endpoint, persistent storage, Electron interfaces, or live platform connections.

The preview serves only GET and HEAD for `/`, `/preview.css`, and `/preview.js`, with an exact loopback Host header. CSP allows same-origin scripts and styles and blob images, and blocks form submission, network connections, and framing.

Run `node --test tests/local-preview.test.cjs` for HTTP isolation, collision, and launcher cleanup checks. Tests use OS-assigned loopback ports and synthetic Node children.

Set `R42_CHROMIUM` to the path of an installed Chrome, Chromium, or Edge executable, then run `node --test tests/local-preview-chromium.test.cjs` with Node.js 22 or later. The test uses a temporary browser profile and skips when the executable path is unset.
