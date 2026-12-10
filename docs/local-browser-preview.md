# Local synthetic browser preview

Run `npm start` to launch Electron as usual and start the preview at http://127.0.0.1:3303. Open that address manually. If the port is busy, the launcher prints a warning and Electron continues. No alternate port is used. The preview closes when Electron exits or the launcher handles SIGINT or SIGTERM.

The preview shows two read-only fictional Marketplace listing cards, with category, title, price, location, description, and example status. It does not demonstrate editing, import, templates, approval, scheduling, account management, or publishing. It uses separate static markup, not the Electron renderer, with no scripts, storage, IPC, remote assets, or requests outside loopback.

Only GET and HEAD for `/` and `/preview.css` are served, with an exact loopback Host header. No URL maps dynamically to a disk path.

Run `node --test tests/local-preview.test.cjs` with port 3303 free. The tests start synthetic Node children instead of opening Electron or accessing app data.
