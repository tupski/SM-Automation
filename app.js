    let xlsxLib = null;
    try {
      xlsxLib = require('xlsx');
    } catch(e) {
      console.warn("XLSX modul belum di-load via require, akan memakai fallback CDN saat dibutuhkan.");
    }

    let accountList = [];

    // ===== POP-OUT JENDELA TERPISAH + GRUP MENU FACEBOOK =====
    const POPOUT_Q = new URLSearchParams(location.search);
    const POPOUT = POPOUT_Q.get('popout') || '';
    const POPOUT_GID = POPOUT_Q.get('g') || '';
    const popoutWins = {};
    let popoutOn = false;
    try { popoutOn = localStorage.getItem('sm_popout_on') === '1'; } catch (e) {}
    let FB_GROUPS = [];
    let FB_ACTIVE = 'g1';
    const fbRendered = {};

    function isPopped(k) { const w = popoutWins[k]; return !!(w && !w.closed); }
    function fbAllowed(gid) { return POPOUT ? (POPOUT === 'facebook' && gid === POPOUT_GID) : !isPopped('facebook:' + gid); }
    function fbAccKey(gid) { return gid === 'g1' ? 'fb_multi_grid_accounts' : 'fb_multi_grid_accounts_' + gid; }
    function fbReadList(gid) {
      try {
        const saved = localStorage.getItem(fbAccKey(gid));
        if (saved !== null) {
          const list = JSON.parse(saved);
          return Array.isArray(list) ? list : [];
        }
      } catch (e) { return []; }
      return gid === 'g1'
        ? [{ id: 'acc_1', name: 'Akun 1' }, { id: 'acc_2', name: 'Akun 2' }, { id: 'acc_3', name: 'Akun 3' }]
        : [{ id: 'acc_' + gid + '_1', name: 'Akun 1' }];
    }
    function fbPersistList() { try { localStorage.setItem(fbAccKey(FB_ACTIVE), JSON.stringify(accountList)); } catch (e) {} }
    function fbSaveGroups() { try { localStorage.setItem('sm_fb_groups', JSON.stringify(FB_GROUPS)); } catch (e) {} }
    function fbLoadGroups() {
      try { FB_GROUPS = JSON.parse(localStorage.getItem('sm_fb_groups') || '[]'); } catch (e) { FB_GROUPS = []; }
      if (!Array.isArray(FB_GROUPS)) FB_GROUPS = [];
      FB_GROUPS = FB_GROUPS.filter(g => g && g.id && g.name);
      if (!FB_GROUPS.length) FB_GROUPS = [{ id: 'g1', name: 'Facebook 1' }];
      let act = '';
      try { act = localStorage.getItem('sm_fb_active') || ''; } catch (e) {}
      if (POPOUT === 'facebook' && POPOUT_GID) act = POPOUT_GID;
      if (!FB_GROUPS.some(g => g.id === act)) act = FB_GROUPS[0].id;
      FB_ACTIVE = act;
      fbSaveGroups();
    }
    function fbGridId(gid) { return gid === 'g1' ? 'grid-container' : 'fbgrid-' + gid; }
    function fbGridEl(gid) {
      let g = document.getElementById(fbGridId(gid));
      if (!g && gid !== 'g1') {
        g = document.createElement('div');
        g.id = fbGridId(gid);
        g.className = 'browser-grid';
        g.style.display = 'none';
        document.getElementById('main-grid-area').appendChild(g);
      }
      return g;
    }
    function fbRenderGroupCards(gid, list) {
      const el = fbGridEl(gid);
      if (!el) return;
      el.innerHTML = '';
      if (!fbAllowed(gid)) return;
      (list || fbReadList(gid)).forEach(a => renderGridCard(a, gid));
    }
    function renderAllCards() {
      fbRendered[FB_ACTIVE] = fbAllowed(FB_ACTIVE);
      fbRenderGroupCards(FB_ACTIVE, accountList);
      updateCount();
    }
    function loadSavedAccounts() {
      fbLoadGroups();
      accountList = fbReadList(FB_ACTIVE);
      fbPersistList();
      renderAllCards();
      updateDesktopCardSelector();
      fbPlaceGrids();
    }
    function fbPlaceGrids() {
      const isFb = currentPlatform === 'facebook';
      const running = !!(currentRun && !currentRun.finished);
      FB_GROUPS.forEach(g => {
        const el = document.getElementById(fbGridId(g.id));
        if (el) pfPlaceGrid(el, isFb && g.id === FB_ACTIVE, running);
      });
      const g1 = document.getElementById('grid-container');
      if (g1 && !FB_GROUPS.some(g => g.id === 'g1')) g1.style.display = 'none';
    }
    function fbBarVisibility() {
      const b = document.getElementById('fb-groups-bar');
      if (b) {
        b.classList.toggle('sb-hide-collapsed', document.getElementById('main-sidebar')?.classList.contains('sb-collapsed'));
        b.style.display = (currentPlatform === 'facebook' && !POPOUT) ? '' : 'none';
      }
    }
    function fbRenderBar() {
      const box = document.getElementById('fb-groups-pills');
      if (!box) return;
      box.innerHTML = '';
      FB_GROUPS.forEach(g => {
        const b = document.createElement('button');
        b.type = 'button';
        const on = g.id === FB_ACTIVE;
        b.className = 'text-[11px] px-2 py-1 rounded border font-semibold transition ' + (on ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white');
        b.textContent = g.name + (isPopped('facebook:' + g.id) ? ' ↗' : '');
        b.title = popoutOn ? 'Mode pop-out ON: klik membuka grup ini di jendela terpisah' : 'Klik untuk membuka grup ini';
        b.onclick = () => fbPillClick(g.id);
        box.appendChild(b);
      });
      const c = document.getElementById('fb-group-count');
      if (c) c.textContent = FB_GROUPS.length + ' grup';
    }
    function fbPillClick(gid) {
      if (!POPOUT && popoutOn && openPopout('facebook:' + gid)) return;
      fbSwitch(gid);
    }
    function fbSwitch(gid) {
      if (POPOUT || gid === FB_ACTIVE || !FB_GROUPS.some(g => g.id === gid)) return;
      FB_ACTIVE = gid;
      try { localStorage.setItem('sm_fb_active', gid); } catch (e) {}
      accountList = fbReadList(gid);
      fbPersistList();
      if (!fbRendered[gid] && fbAllowed(gid)) {
        const grid = fbGridEl(gid);
        for (const account of accountList) {
          if (!grid?.querySelector('#' + CSS.escape('card-' + account.id))) renderGridCard(account, gid);
        }
        fbRendered[gid] = true;
      }
      fbPlaceGrids(); updateDesktopCardSelector(); fbRenderBar(); updateCount(); phRefresh();
    }
    function fbGroupNameInput() { const e = document.getElementById('fb-group-name'); return e ? e.value.replace(/\s+/g, ' ').trim() : ''; }
    function fbAddGroup() {
      if (POPOUT) return;
      const name = fbGroupNameInput() || ('Facebook ' + (FB_GROUPS.length + 1));
      const id = 'g' + Date.now().toString(36);
      FB_GROUPS.push({ id, name });
      fbSaveGroups();
      const e = document.getElementById('fb-group-name'); if (e) e.value = '';
      fbSwitch(id);
    }
    function fbRenameGroup() {
      const name = fbGroupNameInput();
      if (!name) { alert('Ketik nama baru di kolom nama grup dulu.'); return; }
      const g = FB_GROUPS.find(x => x.id === FB_ACTIVE);
      if (!g) return;
      g.name = name; fbSaveGroups();
      const e = document.getElementById('fb-group-name'); if (e) e.value = '';
      fbRenderBar(); phRefresh();
    }
    function fbDeleteGroup() {
      if (POPOUT) return;
      if (FB_GROUPS.length <= 1) { alert('Minimal harus ada 1 grup Facebook.'); return; }
      if (currentRun && !currentRun.finished) { alert('Bot Marketplace sedang berjalan. Hentikan dulu.'); return; }
      const g = FB_GROUPS.find(x => x.id === FB_ACTIVE);
      if (!g) return;
      if (isPopped('facebook:' + g.id)) { alert('Tutup dulu jendela pop-out grup ini.'); return; }
      if (!confirm('Hapus grup "' + g.name + '" beserta semua layar akunnya?')) return;
      const el = document.getElementById(fbGridId(g.id));
      if (el) { if (g.id === 'g1') el.innerHTML = ''; else el.remove(); }
      fbRendered[g.id] = false;
      try { localStorage.removeItem(fbAccKey(g.id)); } catch (e) {}
      FB_GROUPS = FB_GROUPS.filter(x => x.id !== g.id);
      fbSaveGroups();
      FB_ACTIVE = '';
      fbSwitch(FB_GROUPS[0].id);
    }
    function fbPopActive() { openPopout('facebook:' + FB_ACTIVE); }

    // ----- pop-out -----
    function popoutLabel(k) {
      if (k.indexOf('facebook:') === 0) { const g = FB_GROUPS.find(x => 'facebook:' + x.id === k); return g ? g.name : 'Facebook'; }
      return PLATFORMS[k] ? PLATFORMS[k].tab : k;
    }
    function popoutBusy(k) {
      if (k.indexOf('facebook:') === 0) return !!(currentRun && !currentRun.finished) || (k.slice(9) === FB_ACTIVE && (!!IB.on || GS_ACTIVE > 0));
      if (/^whatsapp/.test(k)) return !!waFuSt(k).running;
      if (k === 'carousell') return crRunning();
      return false;
    }
    function popoutRelease(k) {
      if (k.indexOf('facebook:') === 0) {
        const gid = k.slice(9);
        const el = document.getElementById(fbGridId(gid));
        if (el) el.innerHTML = '';
        fbRendered[gid] = false;
        return;
      }
      const g = document.getElementById('grid-' + k);
      if (g) g.innerHTML = '';
      platformRendered[k] = false;
    }
    function popoutRestore(k) {
      if (k.indexOf('facebook:') === 0) {
        const gid = k.slice(9);
        if (gid === FB_ACTIVE) {
          accountList = fbReadList(gid);
          fbRendered[gid] = true;
          fbRenderGroupCards(gid, accountList);
          fbPlaceGrids(); updateDesktopCardSelector(); updateCount();
        }
        return;
      }
      if (k === 'laporan') { if (currentPlatform === 'laporan') { try { rpInit(); } catch (e) {} } return; }
      if (currentPlatform === k) { pfRenderPlatform(k); pfFitAll(k); }
    }
    function openPopout(k) {
      if (POPOUT) return false;
      const ex = popoutWins[k];
      if (ex && !ex.closed) { try { ex.focus(); } catch (e) {} phRefresh(); return true; }
      if (popoutBusy(k)) { alert('Ada bot yang sedang berjalan di menu ini. Hentikan dulu sebelum dibuka di jendela terpisah.'); return false; }
      const u = new URL(location.href);
      u.search = ''; u.hash = '';
      if (k.indexOf('facebook:') === 0) { u.searchParams.set('popout', 'facebook'); u.searchParams.set('g', k.slice(9)); }
      else u.searchParams.set('popout', k);
      let w = null;
      try { w = window.open(u.href, 'smroom_' + k.replace(/[^a-z0-9_]/gi, '_'), 'width=1400,height=900,webviewTag=yes,nodeIntegration=yes,contextIsolation=no'); } catch (e) {}
      if (!w) { alert('Jendela pop-out gagal dibuka.'); return false; }
      popoutWins[k] = w;
      popoutRelease(k);
      popoutWatchStart();
      fbRenderBar();
      phRefresh();
      return true;
    }
    let popoutTimer = null;
    function popoutWatchStart() {
      if (popoutTimer) return;
      popoutTimer = setInterval(() => {
        let changed = false;
        Object.keys(popoutWins).forEach(k => {
          const w = popoutWins[k];
          if (!w || w.closed) { delete popoutWins[k]; popoutRestore(k); changed = true; }
        });
        if (changed) fbRenderBar();
        phRefresh();
        if (!Object.keys(popoutWins).length) { clearInterval(popoutTimer); popoutTimer = null; }
      }, 1500);
    }
    function popoutFocus(k) { const w = popoutWins[k]; if (w && !w.closed) { try { w.focus(); } catch (e) {} } }
    function popoutClose(k) {
      const w = popoutWins[k];
      try { if (w) w.close(); } catch (e) {}
      delete popoutWins[k];
      popoutRestore(k); fbRenderBar(); phRefresh();
    }
    function phKey() { return currentPlatform === 'facebook' ? 'facebook:' + FB_ACTIVE : currentPlatform; }
    function phHost(id) {
      const h = document.getElementById(id);
      if (!h) return null;
      let ph = h.querySelector(':scope > .popout-ph');
      if (!ph) {
        ph = document.createElement('div');
        ph.className = 'popout-ph';
        ph.style.cssText = 'display:none;position:absolute;top:0;right:0;bottom:0;left:0;z-index:40;background:#020617;align-items:center;justify-content:center;text-align:center;padding:24px';
        h.classList.add('relative');
        h.appendChild(ph);
      }
      return ph;
    }
    function phRefresh() {
      if (POPOUT) return;
      const k = phKey(), on = isPopped(k);
      ['main-grid-area', 'report-page'].forEach(id => {
        const ph = phHost(id);
        if (!ph) return;
        if (!on) { ph.style.display = 'none'; ph.dataset.k = ''; return; }
        ph.style.display = 'flex';
        const sig = k + '|' + popoutLabel(k);
        if (ph.dataset.k === sig) return;
        ph.dataset.k = sig;
        ph.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'space-y-3 max-w-sm';
        const ic = document.createElement('div'); ic.className = 'text-4xl text-violet-400'; ic.innerHTML = '<i class="fa-solid fa-up-right-from-square"></i>';
        const t = document.createElement('p'); t.className = 'text-sm text-slate-200 font-semibold'; t.textContent = popoutLabel(k) + ' sedang dibuka di jendela terpisah';
        const d = document.createElement('p'); d.className = 'text-[11px] text-slate-500'; d.textContent = 'Layar menu ini tidak dimuat ganda di jendela utama supaya sesi login tidak bentrok.';
        const b1 = document.createElement('button'); b1.className = 'bg-violet-600 hover:bg-violet-500 text-white text-xs px-3 py-2 rounded font-bold mr-2'; b1.textContent = 'Fokus ke jendela'; b1.onclick = () => popoutFocus(k);
        const b2 = document.createElement('button'); b2.className = 'bg-slate-700 hover:bg-slate-600 text-white text-xs px-3 py-2 rounded font-bold'; b2.textContent = 'Tutup jendela & kembalikan ke sini'; b2.onclick = () => popoutClose(k);
        box.appendChild(ic); box.appendChild(t); box.appendChild(d); box.appendChild(b1); box.appendChild(b2);
        ph.appendChild(box);
      });
    }
    function onPlatformTab(p, force) {
      if (!POPOUT && (popoutOn || force)) {
        if (openPopout(p === 'facebook' ? 'facebook:' + FB_ACTIVE : p)) return;
      }
      if (window.SMWorkspace) SMWorkspace.setWorkspaceView('browser');
      setPlatform(p);
    }
    function togglePopoutMode() {
      popoutOn = !popoutOn;
      try { localStorage.setItem('sm_popout_on', popoutOn ? '1' : '0'); } catch (e) {}
      popoutRefreshUi(); fbRenderBar();
    }
    function popoutRefreshUi() {
      const sw = document.getElementById('popout-switch');
      if (sw) sw.classList.toggle('on', popoutOn);
      const h = document.getElementById('popout-hint');
      if (h) h.textContent = popoutOn
        ? 'ON: klik menu / grup Facebook membuka jendela terpisah.'
        : 'OFF: menu tampil di jendela ini. Ctrl+klik menu = pop-out sekali.';
    }
    function popoutApplyChrome() {
      if (!POPOUT) return;
      ['platform-tabs', 'popout-row', 'fb-groups-bar'].forEach(id => { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
      const t = POPOUT === 'facebook' ? ((FB_GROUPS.find(g => g.id === POPOUT_GID) || {}).name || 'Facebook') : (PLATFORMS[POPOUT] ? PLATFORMS[POPOUT].tab : POPOUT);
      try { document.title = t + ' — SM ROOM'; } catch (e) {}
      // Diagnosa: bila tag <webview> tidak aktif di jendela ini, layar akan kosong. Beri tahu penyebabnya.
      let wvOk = false;
      try { wvOk = typeof document.createElement('webview').loadURL === 'function'; } catch (e) {}
      if (!wvOk && !document.getElementById('popout-warn')) {
        const w = document.createElement('div');
        w.id = 'popout-warn';
        w.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#7f1d1d;color:#fff;font:12px/1.4 sans-serif;padding:8px 12px';
        w.textContent = 'Jendela pop-out ini belum mengaktifkan <webview>, jadi layar kosong. Tambahkan di main.js: app.on("web-contents-created",(e,c)=>c.setWindowOpenHandler(()=>({action:"allow",overrideBrowserWindowOptions:{webPreferences:{webviewTag:true,nodeIntegration:true,contextIsolation:false}}}))); lalu jalankan ulang aplikasi.';
        document.body.appendChild(w);
      }
    }
    function popoutBuildUi(anchor) {
      if (document.getElementById('popout-row')) return;
      const inp = 'w-full bg-slate-950 text-white text-[11px] px-2 py-1 rounded border border-slate-700 focus:outline-none focus:border-blue-500';
      const bar = document.createElement('div');
      bar.id = 'fb-groups-bar';
      bar.className = 'bg-slate-800/60 p-2 rounded-lg border border-slate-700 space-y-1.5';
      bar.innerHTML = `
        <div class="flex items-center justify-between"><p class="text-[11px] font-bold text-blue-400 uppercase tracking-wider"><i class="fa-brands fa-facebook-f mr-1"></i>Grup Menu Facebook</p><span id="fb-group-count" class="text-[10px] text-slate-500"></span></div>
        <div id="fb-groups-pills" class="flex flex-wrap gap-1"></div>
        <input type="text" id="fb-group-name" maxlength="30" placeholder="Nama grup (untuk Tambah / Ganti nama)" class="${inp}">
        <div class="grid grid-cols-4 gap-1">
          <button onclick="fbAddGroup()" class="bg-blue-600 hover:bg-blue-500 text-white text-[10px] py-1 rounded font-semibold" title="Tambah grup Facebook baru"><i class="fa-solid fa-plus"></i> Tambah</button>
          <button onclick="fbRenameGroup()" class="bg-slate-700 hover:bg-slate-600 text-white text-[10px] py-1 rounded font-semibold" title="Ganti nama grup aktif">Nama</button>
          <button onclick="fbDeleteGroup()" class="bg-slate-700 hover:bg-red-600 text-white text-[10px] py-1 rounded font-semibold" title="Hapus grup aktif"><i class="fa-solid fa-trash"></i></button>
          <button onclick="fbPopActive()" class="bg-violet-600 hover:bg-violet-500 text-white text-[10px] py-1 rounded font-semibold" title="Buka grup aktif di jendela terpisah"><i class="fa-solid fa-up-right-from-square"></i></button>
        </div>
        <p class="text-[10px] text-slate-500 leading-snug">Tiap grup punya daftar layar akun &amp; login sendiri. Marketplace, Share Grup, dan Inbox bekerja pada grup yang aktif.</p>`;
      anchor.insertAdjacentElement('afterend', bar);
      const row = document.createElement('div');
      row.id = 'popout-row';
      row.className = 'bg-slate-800/60 p-2 rounded-lg border border-slate-700';
      row.innerHTML = `
        <div class="flex items-center justify-between gap-2"><span class="text-[11px] text-slate-300 font-semibold leading-tight"><i class="fa-solid fa-up-right-from-square mr-1 text-violet-300"></i> Mode Pop-out Jendela</span><button type="button" id="popout-switch" class="led-switch" onclick="togglePopoutMode()" title="Pop-out ON / OFF"></button></div>
        <p id="popout-hint" class="text-[10px] text-slate-500 mt-1 leading-snug"></p>
        <button id="totp-local-menu" type="button" class="mt-2 w-full rounded bg-slate-700 px-2 py-1 text-left text-xs font-semibold text-white hover:bg-slate-600" hidden>TOTP</button>`;
      const totpMenu = row.querySelector('#totp-local-menu');
      if (!POPOUT && window.smTotp?.openLocal) {
        totpMenu.hidden = false;
        totpMenu.addEventListener('click', async () => {
          try {
            if (await window.smTotp.openLocal()) return;
          } catch (_) {}
          alert('Jendela TOTP tidak dapat dibuka.');
        });
      }
      anchor.insertAdjacentElement('afterend', row);
      popoutRefreshUi(); fbRenderBar(); popoutApplyChrome();
    }
    let excelRows = [];
    let currentExcelIndex = 0;
    let desktopScrapedGroups = [];

    // ===== KECEPATAN BOT (ketikan manusia) =====
    // mult = pengali semua jeda/proses; charMin/charMax = jeda antar huruf (ms); pause* = jeda "berpikir" sesekali
    const SPEED_PROFILES = {
      lambat: { label: 'Lambat', mult: 2.2, charMin: 120, charMax: 280, pauseChance: 0.12, pauseMin: 350, pauseMax: 900, fieldPause: [1000, 2400] },
      sedang: { label: 'Sedang', mult: 1.3, charMin: 60,  charMax: 150, pauseChance: 0.08, pauseMin: 200, pauseMax: 500, fieldPause: [500, 1300] },
      cepat:  { label: 'Cepat',  mult: 0.7, charMin: 15,  charMax: 45,  pauseChance: 0.02, pauseMin: 100, pauseMax: 250, fieldPause: [200, 500] }
    };
    let currentSpeedMode = 'sedang';
    try {
      const savedSpeed = localStorage.getItem('sm_speed_mode');
      if (savedSpeed && SPEED_PROFILES[savedSpeed]) currentSpeedMode = savedSpeed;
    } catch (e) {}

    function rand(min, max) { return min + Math.random() * (max - min); }
    function getSpeed() { return SPEED_PROFILES[currentSpeedMode] || SPEED_PROFILES.sedang; }

    function setSpeedMode(mode) {
      if (!SPEED_PROFILES[mode]) return;
      currentSpeedMode = mode;
      try { localStorage.setItem('sm_speed_mode', mode); } catch (e) {}
      refreshSpeedButtons();
      if (window.SMWorkspace) SMWorkspace.renderSidebarOpsSummary();
    }

    function refreshSpeedButtons() {
      Object.keys(SPEED_PROFILES).forEach(m => {
        const btn = document.getElementById(`speed-btn-${m}`);
        if (!btn) return;
        const active = m === currentSpeedMode;
        btn.classList.toggle('bg-blue-600', active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('bg-slate-950', !active);
        btn.classList.toggle('text-slate-400', !active);
      });
    }

    // ===== MODE PENGETIKAN: 'manusia' (huruf demi huruf) | 'tempel' (seluruh teks sekaligus, seperti paste) =====
    let currentTypingMode = 'manusia';
    try {
      const savedTyping = localStorage.getItem('sm_typing_mode');
      if (savedTyping === 'manusia' || savedTyping === 'tempel') currentTypingMode = savedTyping;
    } catch (e) {}
    const TYPING_HINTS = {
      manusia: 'Teks diketik huruf demi huruf dengan ritme acak (mengikuti Kecepatan Bot).',
      tempel: 'Teks dimasukkan sekaligus seperti ditempel (paste): judul, harga, keterangan, lokasi, dan teks share grup.'
    };
    function setTypingMode(mode) {
      if (mode !== 'manusia' && mode !== 'tempel') return;
      currentTypingMode = mode;
      try { localStorage.setItem('sm_typing_mode', mode); } catch (e) {}
      refreshTypingButtons();
      if (window.SMWorkspace) SMWorkspace.renderSidebarOpsSummary();
    }
    function refreshTypingButtons() {
      ['manusia', 'tempel'].forEach(m => {
        const btn = document.getElementById(`typing-btn-${m}`);
        if (!btn) return;
        const active = m === currentTypingMode;
        btn.classList.toggle('bg-blue-600', active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('bg-slate-950', !active);
        btn.classList.toggle('text-slate-400', !active);
      });
      const hint = document.getElementById('typing-mode-hint');
      if (hint) hint.textContent = TYPING_HINTS[currentTypingMode];
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refreshTypingButtons); else refreshTypingButtons();

    // Jeda dengan sedikit acak, diskalakan mode kecepatan
    function humanWait(ms, sp) {
      const s = sp || getSpeed();
      return new Promise(resolve => setTimeout(resolve, Math.round(ms * s.mult * rand(0.85, 1.3))));
    }

    function sendKey(wv, keyCode, modifiers = []) {
      try {
        wv.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
        wv.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
        return true;
      } catch (e) {
        console.warn('Tombol gagal:', keyCode, e && e.message ? e.message : e);
        return false;
      }
    }

    // Mengetik huruf demi huruf lewat event keyboard asli, dengan ritme tidak rata seperti manusia
    async function humanType(wv, text, sp) {
      const s = sp || getSpeed();
      if (typeof wv.sendInputEvent !== 'function') return false;
      const chars = Array.from(String(text));
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (ch === '\r') continue;
        try {
          if (ch === '\n') {
            wv.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
            wv.sendInputEvent({ type: 'char', keyCode: '\r' });
            wv.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
          } else {
            wv.sendInputEvent({ type: 'char', keyCode: ch });
          }
        } catch (e) {
          console.warn('Ketik gagal:', e && e.message ? e.message : e);
          return false;
        }
        let d = rand(s.charMin, s.charMax);
        if (ch === ' ' && Math.random() < s.pauseChance) d += rand(s.pauseMin, s.pauseMax);
        if (ch === '\n') d += rand(s.pauseMin, s.pauseMax);
        await new Promise(r => setTimeout(r, d));
      }
      return true;
    }

    // ===== PENGAMAN: executeJavaScript tidak boleh menggantung =====
    // Saat halaman berpindah / macet, executeJavaScript bisa tidak pernah selesai (penyebab layar "stak").
    // safeExec selalu selesai: hasil skrip, atau null bila error / melewati batas waktu.
    function safeExec(wv, code, timeoutMs) {
      return new Promise(resolve => {
        let done = false;
        const fin = v => { if (done) return; done = true; clearTimeout(timer); resolve(v === undefined ? null : v); };
        const timer = setTimeout(() => fin(null), timeoutMs || 15000);
        try {
          Promise.resolve(wv.executeJavaScript(code)).then(fin, () => fin(null));
        } catch (e) { fin(null); }
      });
    }

    // Menjalankan proses async dengan batas waktu; bila lewat, mengembalikan fallback (proses lama dibiarkan selesai sendiri)
    function withTimeout(promise, ms, fallback) {
      return new Promise(resolve => {
        const t = setTimeout(() => resolve(fallback), ms);
        Promise.resolve(promise).then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(fallback); });
      });
    }

    // ===== UPLOAD FOTO VIA CDP (DOM.setFileInputFiles) =====
    // React/Facebook memakai value tracker sendiri sehingga set input.files lewat DataTransfer
    // sering tidak memicu handler. DOM.setFileInputFiles bekerja di level browser sehingga menembusnya.
    // Mengembalikan { ok, count, error } atau null bila jalur IPC tidak tersedia.
    async function uploadPhotosViaCdp(wv, photos) {
      try {
        if (!window.smMarketplace || typeof window.smMarketplace.setFileInputFiles !== 'function') return null;
        if (!wv || typeof wv.getWebContentsId !== 'function') return null;
        const nm = nodeModules();
        if (!nm) return null;
        const files = [];
        for (const item of photos) {
          if (!item || typeof item.path !== 'string' || !item.path) continue;
          if (!nm.path.isAbsolute(item.path)) continue;
          try { if (!nm.fs.statSync(item.path).isFile()) continue; } catch (e) { continue; }
          files.push(item.path);
        }
        if (files.length !== photos.length || files.length > 10) return null;
        const webContentsId = wv.getWebContentsId();
        if (!Number.isInteger(webContentsId)) return null;
        const res = await withTimeout(window.smMarketplace.setFileInputFiles(webContentsId, files.slice(0, 10)), 30000, { ok: false, error: 'TIMEOUT' });
        return res && typeof res === 'object' ? res : { ok: false, error: 'INVALID_RESPONSE' };
      } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
      }
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));


    // ===== PENGATURAN LED: ON/OFF, animasi, pilihan warna =====
    const LED_PRESETS = [
      { id: 'auto',    name: 'Otomatis (sesuai status)', cls: 'led-sw-auto' },
      { id: 'biru',    name: 'Biru',    a: '#38bdf8', b: '#6366f1' },
      { id: 'cyan',    name: 'Cyan',    a: '#22d3ee', b: '#0ea5e9' },
      { id: 'hijau',   name: 'Hijau',   a: '#34d399', b: '#22c55e' },
      { id: 'kuning',  name: 'Kuning',  a: '#fde047', b: '#f59e0b' },
      { id: 'oranye',  name: 'Oranye',  a: '#fb923c', b: '#ef4444' },
      { id: 'merah',   name: 'Merah',   a: '#f87171', b: '#dc2626' },
      { id: 'pink',    name: 'Pink',    a: '#f472b6', b: '#c026d3' },
      { id: 'ungu',    name: 'Ungu',    a: '#a78bfa', b: '#7c3aed' },
      { id: 'putih',   name: 'Putih',   a: '#ffffff', b: '#94a3b8' },
      { id: 'rainbow', name: 'Pelangi', cls: 'led-sw-rainbow' },
      { id: 'custom',  name: 'Kustom (pilih sendiri)' }
    ];
    let ledCfg = { on: true, anim: true, preset: 'auto', a: '#38bdf8', b: '#a78bfa' };
    try {
      const sv = JSON.parse(localStorage.getItem('sm_led') || 'null');
      if (sv && typeof sv === 'object') ledCfg = Object.assign(ledCfg, sv);
    } catch (e) {}
    const LED_HEX = /^#[0-9a-fA-F]{6}$/;
    if (!LED_HEX.test(ledCfg.a)) ledCfg.a = '#38bdf8';
    if (!LED_HEX.test(ledCfg.b)) ledCfg.b = '#a78bfa';
    if (!LED_PRESETS.some(p => p.id === ledCfg.preset)) ledCfg.preset = 'auto';

    function ledSave() { try { localStorage.setItem('sm_led', JSON.stringify(ledCfg)); } catch (e) {} }

    function ledApply() {
      const body = document.body;
      body.classList.toggle('led-off', !ledCfg.on);
      body.classList.toggle('led-noanim', !ledCfg.anim);
      body.classList.toggle('led-rainbow', ledCfg.preset === 'rainbow');
      const custom = ledCfg.preset !== 'auto' && ledCfg.preset !== 'rainbow';
      body.classList.toggle('led-custom', custom);
      if (custom) {
        body.style.setProperty('--cu-a', ledCfg.a);
        body.style.setProperty('--cu-b', ledCfg.b);
      }
      const pw = document.getElementById('led-sw-power'); if (pw) pw.classList.toggle('on', ledCfg.on);
      const an = document.getElementById('led-sw-anim');  if (an) an.classList.toggle('on', ledCfg.anim);
      const opt = document.getElementById('led-options');
      if (opt) { opt.style.opacity = ledCfg.on ? '1' : '.4'; opt.style.pointerEvents = ledCfg.on ? '' : 'none'; }
      const ca = document.getElementById('led-color-a'); if (ca && ca.value !== ledCfg.a) ca.value = ledCfg.a;
      const cb = document.getElementById('led-color-b'); if (cb && cb.value !== ledCfg.b) cb.value = ledCfg.b;
      document.querySelectorAll('#led-swatches .led-swatch').forEach(el => el.classList.toggle('active', el.dataset.id === ledCfg.preset));
    }

    function ledToggle(which) {
      if (which === 'on') ledCfg.on = !ledCfg.on;
      if (which === 'anim') ledCfg.anim = !ledCfg.anim;
      ledSave(); ledApply();
    }

    function ledPickPreset(id) {
      const p = LED_PRESETS.find(x => x.id === id); if (!p) return;
      ledCfg.preset = id;
      if (p.a) { ledCfg.a = p.a; ledCfg.b = p.b; }
      ledSave(); ledApply();
    }

    function ledCustomColor() {
      const a = document.getElementById('led-color-a').value;
      const b = document.getElementById('led-color-b').value;
      if (LED_HEX.test(a)) ledCfg.a = a;
      if (LED_HEX.test(b)) ledCfg.b = b;
      ledCfg.preset = 'custom';
      ledSave(); ledApply();
    }

    function ledInit() {
      const box = document.getElementById('led-swatches');
      if (box && !box.children.length) {
        LED_PRESETS.forEach(p => {
          const el = document.createElement('button');
          el.type = 'button';
          el.dataset.id = p.id;
          el.title = p.name;
          el.className = 'led-swatch ' + (p.cls || '');
          if (p.a) el.style.background = `linear-gradient(135deg, ${p.a} 50%, ${p.b} 50%)`;
          if (p.id === 'custom') el.style.background = 'conic-gradient(#f87171,#fbbf24,#34d399,#38bdf8,#a78bfa,#f87171)';
          el.addEventListener('click', () => ledPickPreset(p.id));
          box.appendChild(el);
        });
      }
      ledApply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ledInit); else ledInit();


    // ===== AUTO-SCROLL: ikuti layar yang sedang berjalan =====
    // Saat layar-layar di baris atas selesai dan layar di bawahnya mulai berjalan, grid di-scroll otomatis ke baris itu.
    // Bila Anda menggulir grid sendiri (roda mouse / scrollbar / tombol), auto-scroll berhenti sebentar (10 detik).
    let autoFollow = true;
    try { if (localStorage.getItem('sm_autofollow') === '0') autoFollow = false; } catch (e) {}
    let followPausedUntil = 0;

    function refreshAutoFollowSwitch() {
      const sw = document.getElementById('follow-switch');
      if (sw) sw.classList.toggle('on', autoFollow);
    }
    function toggleAutoFollow() {
      autoFollow = !autoFollow;
      try { localStorage.setItem('sm_autofollow', autoFollow ? '1' : '0'); } catch (e) {}
      refreshAutoFollowSwitch();
      if (autoFollow) { followPausedUntil = 0; followRunningCard(); }
    }
    function followRunningCard() {
      try {
        if (!autoFollow || Date.now() < followPausedUntil) return;
        const grid = fbGridEl(FB_ACTIVE);
        if (!grid) return;
        const running = Array.from(grid.querySelectorAll('.browser-card.led-running'));
        if (!running.length) return;
        const gTop = grid.getBoundingClientRect().top;
        let topMost = Infinity;
        running.forEach(c => { const t = c.getBoundingClientRect().top; if (t < topMost) topMost = t; });
        const delta = topMost - gTop - 12; // baris layar berjalan paling atas dibawa ke bagian atas area grid
        if (Math.abs(delta) > 40) grid.scrollBy({ top: delta, behavior: 'smooth' });
      } catch (e) {}
    }
    function followInit() {
      refreshAutoFollowSwitch();
      const grid = document.getElementById('main-grid-area');
      if (!grid) return;
      const pause = () => { followPausedUntil = Date.now() + 10000; };
      ['wheel', 'pointerdown', 'touchstart', 'keydown'].forEach(ev => grid.addEventListener(ev, pause, { passive: true }));
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', followInit); else followInit();

    // ===== STATUS KARTU + WARNA LED =====
    const cardIdleTimers = {};
    function setCardState(accId, state, text) {
      const card = document.getElementById(`card-${accId}`);
      if (!card) return;
      ['idle', 'pending', 'running', 'done', 'error'].forEach(k => card.classList.toggle('led-' + k, k === state));
      const bar = document.getElementById(`status-${accId}`);
      if (!bar) return;
      clearTimeout(cardIdleTimers[accId]);
      if (state === 'idle' || !text) {
        bar.className = 'card-status hidden';
        bar.textContent = '';
        return;
      }
      bar.className = 'card-status st-' + state;
      bar.textContent = '';
      const dot = document.createElement('span'); dot.className = 'st-dot';
      const tx = document.createElement('span'); tx.className = 'st-text'; tx.textContent = text;
      bar.appendChild(dot); bar.appendChild(tx);
      if (state === 'done') cardIdleTimers[accId] = setTimeout(() => setCardState(accId, 'idle'), 15000);
    }

    // ===== STATUS LOGIN / KESIAPAN LAYAR =====
    // Hasil: 'ready' | 'login' (butuh login) | 'loading' / 'blank' (halaman belum siap) | 'missing'
    async function checkAccountReady(accId, view = document.getElementById(`wv-${accId}`)) {
      const wv = view;
      if (!wv) return 'missing';
      const r = await safeExec(wv, `(function() {
        try {
          var href = location.href || '';
          if (!href || href === 'about:blank' || /^chrome-error:/i.test(href)) return 'blank';
          if (document.readyState === 'loading') return 'loading';
          var hasPw = !!document.querySelector('input[type="password"]');
          var onLogin = /login|checkpoint|recover/i.test(location.pathname);
          return (hasPw || onLogin) ? 'login' : 'ready';
        } catch (e) { return 'loading'; }
      })();`, 5000);
      return r || 'loading';
    }

    async function isAccountLoggedIn(accId) {
      return (await checkAccountReady(accId)) === 'ready';
    }

    async function getActiveAccounts() {
      const flags = await Promise.all(accountList.map(a => isAccountLoggedIn(a.id)));
      return accountList.filter((a, i) => flags[i]);
    }

    // Layar PENDING (belum login / halaman belum siap) dicoba terus sampai siap atau dihentikan.
    // Halaman yang macet / kosong dimuat ulang otomatis; halaman login dibiarkan (menunggu pengguna login).
    async function waitUntilAccountReady(acc, opts) {
      opts = opts || {};
      const started = Date.now();
      let lastReload = Date.now();
      let lastLog = 0;
      while (!(opts.shouldStop && opts.shouldStop())) {
        const st = await checkAccountReady(acc.id, opts.view);
        if (st === 'ready') return true;
        if (st === 'missing') return false;
        const label = st === 'login' ? 'menunggu login' : 'memuat halaman';
        setCardState(acc.id, 'pending', `Pending · ${label}…`);
        if (opts.log && Date.now() - lastLog > 30000) {
          lastLog = Date.now();
          opts.log(`⏳ Pending: ${label}, dicoba lagi otomatis`);
        }
        if (!opts.view && st !== 'login' && Date.now() - lastReload > 45000) {
          lastReload = Date.now();
          try { document.getElementById(`wv-${acc.id}`).loadURL(MARKETPLACE_HOME); } catch (e) {}
          if (opts.log) opts.log('🔄 Halaman belum siap, dimuat ulang');
        }
        if (opts.timeoutMs && Date.now() - started > opts.timeoutMs) return false;
        await sleep(3000);
      }
      return false;
    }

    // ===== EXCEL =====
    function ensureXLSX() {
      return new Promise((resolve, reject) => {
        if (xlsxLib && typeof xlsxLib.read === 'function') return resolve(xlsxLib);
        if (window.XLSX && typeof window.XLSX.read === 'function') {
          xlsxLib = window.XLSX;
          return resolve(xlsxLib);
        }
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        s.onload = () => {
          const lib = window.XLSX || (typeof module !== 'undefined' && module.exports && typeof module.exports.read === 'function' ? module.exports : null);
          if (lib) {
            xlsxLib = lib;
            resolve(lib);
          } else {
            reject(new Error('Library XLSX gagal dimuat.'));
          }
        };
        s.onerror = () => reject(new Error('Gagal memuat library XLSX (cek koneksi internet / jalankan: npm install xlsx).'));
        document.head.appendChild(s);
      });
    }

    function normHeader(v) {
      return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    const EXCEL_ALIASES = {
      category: ['kategori', 'kategoritarget', 'category'],
      title: ['judul', 'title', 'namaproduk', 'apayangandajual', 'produk', 'nama', 'namabarang'],
      price: ['harga', 'price', 'hargarp'],
      location: ['lokasi', 'location', 'kota', 'lokasitarget'],
      desc: ['keterangan', 'deskripsi', 'description', 'desc', 'detail'],
      photos: ['foto', 'photo', 'photos', 'gambar', 'image', 'images', 'fotoproduk']
    };

    function cellToString(v) {
      if (v == null) return '';
      return String(v).trim();
    }

    function parseExcelSheet(rows) {
      // rows: array of array (header:1)
      const cleaned = rows.filter(r => Array.isArray(r) && r.some(c => cellToString(c) !== ''));
      if (cleaned.length === 0) return [];

      const firstNorm = cleaned[0].map(normHeader);
      const colMap = {};
      Object.keys(EXCEL_ALIASES).forEach(key => {
        const idx = firstNorm.findIndex(h => EXCEL_ALIASES[key].includes(h));
        if (idx >= 0) colMap[key] = idx;
      });

      let dataRows;
      if (colMap.title !== undefined || colMap.price !== undefined) {
        dataRows = cleaned.slice(1);
      } else {
        // Tanpa header: urutan kolom = Kategori, Judul, Harga, Lokasi, Keterangan
        colMap.category = 0; colMap.title = 1; colMap.price = 2; colMap.location = 3; colMap.desc = 4;
        dataRows = cleaned;
      }

      const get = (r, key) => colMap[key] === undefined ? '' : cellToString(r[colMap[key]]);

      return dataRows.map(r => {
        let price = get(r, 'price');
        if (/^[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+$/.test(price)) price = String(Math.round(Number(price.replace(',', '.'))));
        price = price.replace(/[^0-9]/g, '');
        return {
          category: get(r, 'category'),
          title: stripPlus(get(r, 'title')).trim(),
          price: price,
          location: stripPlus(get(r, 'location')).trim(),
          desc: stripPlus(get(r, 'desc')).trim(),
          photos: get(r, 'photos')
        };
      }).filter(row => row.title || row.price);
    }

    async function handleExcelUpload(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      const statusEl = document.getElementById('excel-status-info');
      try {
        const lib = await ensureXLSX();
        const buf = await file.arrayBuffer();
        const wb = lib.read(new Uint8Array(buf), { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = lib.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
        excelRows = parseExcelSheet(rows);
        currentExcelIndex = 0;

        // Folder tempat file Excel berada (dipakai untuk foto yang hanya ditulis nama filenya)
        const excelPath = getFilePath(file);
        excelBaseDir = excelPath ? excelPath.replace(/[\\/][^\\/]*$/, '') : '';

        if (excelRows.length === 0) {
          statusEl.innerText = 'Excel kosong';
          alert('Tidak ada data terbaca di Excel. Pastikan baris pertama berisi header: Kategori, Judul, Harga, Lokasi, Keterangan.');
          return;
        }
        applyExcelRow(0);
      } catch (err) {
        console.error(err);
        statusEl.innerText = 'Gagal baca file';
        alert('Gagal membaca Excel: ' + (err && err.message ? err.message : err));
      }
    }

    function updateExcelStatus() {
      const statusEl = document.getElementById('excel-status-info');
      if (!statusEl) return;
      if (excelRows.length === 0) {
        statusEl.innerText = 'Belum ada file';
      } else {
        statusEl.innerText = `${currentExcelIndex + 1} / ${excelRows.length}`;
      }
    }

    // ===== FOTO DARI EXCEL =====
    let excelBaseDir = '';
    const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
    const MIME_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };

    function escHtml(s) {
      return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function getFilePath(file) {
      try { if (file.path) return file.path; } catch (e) {}
      try {
        const { webUtils } = require('electron');
        if (webUtils && typeof webUtils.getPathForFile === 'function') return webUtils.getPathForFile(file);
      } catch (e) {}
      return '';
    }

    function nodeModules() {
      try { return { fs: require('fs'), path: require('path') }; } catch (e) { return null; }
    }

    function isPerAccountMode() {
      return getExcelMode() !== 'manual';
    }

    // Menerjemahkan isi kolom "foto" (dipisah titik koma / baris baru) menjadi daftar file nyata, urutan sesuai Excel
    function resolvePhotoRefs(spec, baseDirArg) {
      const baseDir = baseDirArg !== undefined ? baseDirArg : excelBaseDir;
      const result = { files: [], missing: [], error: '' };
      if (!spec) return result;
      const nm = nodeModules();
      if (!nm) {
        result.error = 'Aplikasi tidak punya akses ke file komputer (require tidak tersedia)';
        return result;
      }
      const { fs, path } = nm;
      const refs = String(spec).split(/[;\n]+/).map(s => s.trim().replace(/^"+|"+$/g, '')).filter(Boolean);

      for (const ref of refs) {
        const isAbs = /^[a-zA-Z]:[\\/]/.test(ref) || ref.startsWith('\\\\') || path.isAbsolute(ref);
        const candidates = isAbs
          ? [ref]
          : (baseDir ? [path.join(baseDir, ref), path.join(baseDir, 'foto', ref), path.join(baseDir, 'Foto', ref)] : []);

        let found = false;
        for (const c of candidates) {
          try {
            const st = fs.statSync(c);
            if (st.isDirectory()) {
              const list = fs.readdirSync(c).filter(n => IMG_EXT.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
              list.forEach(n => result.files.push(path.join(c, n)));
              found = list.length > 0;
            } else if (st.isFile() && IMG_EXT.test(c)) {
              result.files.push(c);
              found = true;
            }
            if (found) break;
          } catch (e) {}
        }
        if (!found) {
          const name = path.win32.basename(ref);
          const missingDot = !path.win32.extname(name) && /(?:jpe?g|png|webp|gif|bmp)$/i.test(name);
          const hint = missingDot ? ' (cek titik sebelum ekstensi dan cocokkan nama file persis dengan isi kolom foto)' : '';
          result.missing.push(ref + hint);
        }
      }
      result.files = result.files.slice(0, 10);
      return result;
    }

    // Membaca file foto satu baris Excel (di-cache per baris)
    async function loadRowPhotos(row, baseDir) {
      if (row._photoCache) return row._photoCache;
      const res = resolvePhotoRefs(row.photos, baseDir);
      const items = [];
      const nm = nodeModules();
      if (nm) {
        for (const p of res.files) {
          const base = nm.path.basename(p);
          try {
            const buf = nm.fs.readFileSync(p);
            const ext = (base.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
            const file = new File([new Uint8Array(buf)], base, { type: MIME_BY_EXT[ext] || 'image/jpeg' });
            const item = await compressImageToDataUrl(file);
            if (item) { item.sourceName = base; item.path = p; items.push(item); }
            else res.missing.push(base + ' (gagal dibuka)');
          } catch (e) {
            res.missing.push(base + ' (gagal dibaca)');
          }
        }
      }
      if (Array.isArray(row._inlinePhotos) && row._inlinePhotos.length) {
        row._inlinePhotos.forEach(it => {
          if (it && it.data && items.length < 10) items.push(it);
        });
      }
      row._photoCache = { items, missing: res.missing, error: res.error, hasSpec: !!(row.photos || (row._inlinePhotos && row._inlinePhotos.length)) };
      return row._photoCache;
    }

    let photoPreviewToken = 0;
    async function renderPhotoPreview() {
      const box = document.getElementById('excel-photo-preview');
      if (!box) return;
      const token = ++photoPreviewToken;

      if (excelRows.length === 0) { box.innerHTML = ''; return; }

      box.innerHTML = '<div class="text-slate-400">Memuat foto dari Excel...</div>';

      // Pada mode berurutan hanya layar yang sudah login yang mendapat baris (sama seperti saat publikasi)
      // Semua layar mendapat antrean (layar pending tetap dicoba sampai berjalan)
      const previewAccounts = accountList;

      const targets = isPerAccountMode()
        ? previewAccounts.map((acc, i) => ({ label: `${acc.name}`, rowIndex: getExcelMode() === 'split' ? currentExcelIndex + i : currentExcelIndex }))
        : [{ label: 'Baris saat ini', rowIndex: currentExcelIndex }];
      let html = '<div class="font-bold text-amber-400">Foto dari Excel (urutan sesuai baris/layar)</div>';

      for (const t of targets) {
        const row = excelRows[t.rowIndex];
        if (!row) {
          html += `<div class="text-slate-500">${escHtml(t.label)}: tidak ada baris Excel</div>`;
          continue;
        }
        const data = await loadRowPhotos(row);
        if (token !== photoPreviewToken) return; // pratinjau lebih baru sudah berjalan

        html += `<div class="bg-slate-950 border border-slate-800 rounded p-1.5">`;
        html += `<div class="text-slate-300 mb-1">${escHtml(t.label)} &larr; Baris ${t.rowIndex + 1} (${data.items.length} foto)</div>`;

        if (!data.hasSpec) {
          html += `<div class="text-slate-500">Kolom foto kosong, memakai foto yang dipilih manual di atas.</div>`;
        } else {
          html += `<div class="flex flex-wrap gap-1">`;
          data.items.forEach((it, n) => {
            html += `<div class="relative"><img src="${it.data}" title="${escHtml(it.sourceName || it.name)}" class="w-14 h-14 object-cover rounded border border-slate-700"><span class="absolute top-0 left-0 bg-blue-600 text-white text-[9px] px-1 rounded-br">${n + 1}</span></div>`;
          });
          html += `</div>`;
          if (data.error) html += `<div class="text-red-400 mt-1">${escHtml(data.error)}</div>`;
          if (data.missing.length) {
            html += `<div class="text-red-400 mt-1">Tidak ditemukan: ${data.missing.map(escHtml).join('; ')}</div>`;
          }
        }
        html += `</div>`;
      }

      if (token === photoPreviewToken) box.innerHTML = html;
    }

    function applyExcelRow(index) {
      if (index < 0 || index >= excelRows.length) return false;
      currentExcelIndex = index;
      const row = excelRows[index];

      const catEl = document.getElementById('post-category');
      if (row.category) {
        const want = normHeader(row.category);
        const opt = Array.from(catEl.options).find(o => normHeader(o.value) === want || normHeader(o.text) === want);
        if (opt) catEl.value = opt.value;
      }
      document.getElementById('post-title').value = row.title;
      document.getElementById('post-price').value = row.price;
      document.getElementById('post-location').value = row.location;
      document.getElementById('post-desc').value = row.desc;

      updateExcelStatus();
      renderPhotoPreview();
      return true;
    }

    function nextExcelRow() {
      if (excelRows.length === 0) {
        alert('Upload file Excel terlebih dahulu!');
        return;
      }
      if (currentExcelIndex >= excelRows.length - 1) {
        alert('Sudah di baris terakhir Excel.');
        return;
      }
      applyExcelRow(currentExcelIndex + 1);
    }

    function prevExcelRow() {
      if (excelRows.length === 0) {
        alert('Upload file Excel terlebih dahulu!');
        return;
      }
      if (currentExcelIndex <= 0) {
        alert('Sudah di baris pertama Excel.');
        return;
      }
      applyExcelRow(currentExcelIndex - 1);
    }

    document.addEventListener('DOMContentLoaded', () => {
      refreshSpeedButtons();
      const priceInput = document.getElementById('post-price');
      if (priceInput) {
        priceInput.addEventListener('input', () => {
          priceInput.value = priceInput.value.replace(/[^0-9]/g, '');
        });
      }
      // Karakter "+" otomatis dihapus saat mengetik / menempel di kolom teks
      ['post-title', 'post-location', 'post-desc', 'desktop-share-text'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
          if (el.value.indexOf('+') === -1) return;
          const pos = el.selectionStart == null ? el.value.length : el.selectionStart;
          const keep = stripPlus(el.value.slice(0, pos)).length;
          el.value = stripPlus(el.value);
          try { el.setSelectionRange(keep, keep); } catch (e) {}
        });
      });
    });

    function loadSavedAccountsLegacy() {
      const saved = localStorage.getItem('fb_multi_grid_accounts');
      if (saved) {
        try {
          accountList = JSON.parse(saved);
        } catch(e) {
          accountList = [];
        }
      }
     
      if (!accountList || accountList.length === 0) {
        accountList = [
          { id: 'acc_1', name: 'Akun 1' },
          { id: 'acc_2', name: 'Akun 2' },
          { id: 'acc_3', name: 'Akun 3' }
        ];
        saveAccounts();
      } else {
        renderAllCards();
        updateDesktopCardSelector();
      }
    }

    function saveAccounts(options = {}) {
      fbPersistList();
      // Jangan render ulang semua webview setiap daftar akun berubah.
      if (options.renderAll === true) renderAllCards();
      updateDesktopCardSelector();
      updateCount();
    }

    function updateDesktopCardSelector() {
      const selector = document.getElementById('desktop-card-selector');
      if (!selector) return;
      selector.innerHTML = '';
      accountList.forEach((acc, index) => {
        const opt = document.createElement('option');
        opt.value = acc.id;
        opt.innerText = `Card ${index + 1} - ${acc.name}`;
        selector.appendChild(opt);
      });
    }

    function addNewAccountFromInput() {
      const nameInput = document.getElementById('new-acc-name');
      const accName = nameInput.value.trim() || `Akun ${accountList.length + 1}`;
      const accId = `acc_${Date.now()}`;

      const newAcc = { id: accId, name: accName };
      accountList.push(newAcc);
      saveAccounts();

      // Tambahkan hanya card baru agar halaman dan sesi login card lama tetap aktif.
      renderGridCard(newAcc);
      updateDesktopCardSelector();
      updateCount();
      nameInput.value = '';
      nameInput.focus();
    }

    function renderAllCardsLegacy() {
      const container = document.getElementById('grid-container');
      if (!container) return;
      container.innerHTML = '';
      accountList.forEach(acc => renderGridCard(acc));
      updateCount();
    }

    function renderGridCard(acc, gid, { queueTarget = false } = {}) {
      gid = gid || FB_ACTIVE;
      if (!fbAllowed(gid)) return;
      const container = fbGridEl(gid);
      if (!container) return;

      const card = document.createElement('div');
      card.className = 'browser-card led-idle';
      card.id = `card-${acc.id}`;

      const userAgent = FB_UA_LIST[0];

      card.innerHTML = `
        <div class="bg-slate-900 px-3 py-2 border-b border-slate-700 flex justify-between items-center text-xs">
          <div class="flex items-center space-x-1.5 truncate max-w-[120px]">
            <i class="fa-solid fa-user text-blue-400"></i>
            <span id="title-text-${acc.id}" class="font-bold text-slate-200 truncate">${acc.name}</span>
            <input type="text" id="title-input-${acc.id}" value="${acc.name}" class="hidden bg-slate-950 text-white text-xs px-1 py-0.5 rounded border border-blue-500 w-24 focus:outline-none">
          </div>
          <div class="flex items-center space-x-1">
            <button onclick="toggleEditCardTitle('${acc.id}')" id="edit-btn-${acc.id}" title="Edit Judul Card" class="text-slate-400 hover:text-amber-400 px-1"><i class="fa-solid fa-pen"></i></button>
            <button onclick="setLocationSingle('${acc.id}')" title="Ubah Lokasi Marketplace" class="bg-amber-600 hover:bg-amber-500 text-white px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-solid fa-location-dot mr-0.5"></i> Lokasi</button>
            <button onclick="openMessengerModal('${acc.id}', '${acc.name}')" title="Buka Messenger" class="bg-violet-600 hover:bg-violet-500 text-white px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-brands fa-facebook-messenger mr-0.5"></i> Pesan</button>
            <button onclick="openCreateFormSingle('${acc.id}')" title="Tawaran Baru" class="bg-blue-600 hover:bg-blue-500 text-white px-2 py-0.5 rounded text-[10px] font-bold"><i class="fa-solid fa-plus mr-0.5"></i> Jual</button>
            <button onclick="reloadWebview('${acc.id}')" title="Refresh" class="text-slate-400 hover:text-white px-1"><i class="fa-solid fa-rotate-right"></i></button>
            <button onclick="removeAccountBrowser('${acc.id}')" title="Hapus Layar" class="text-slate-400 hover:text-red-400 px-1"><i class="fa-solid fa-xmark"></i></button>
          </div>
        </div>

        <div id="status-${acc.id}" class="card-status hidden"></div>

        <div class="flex-1 relative overflow-hidden">
          <webview
            id="wv-${acc.id}"
            partition="persist:fb_session_static_${acc.id}"
            webpreferences="autoplayPolicy=document-user-activation-required, contextIsolation=no"
            ${WV_PRELOAD_URL ? `preload="${WV_PRELOAD_URL}"` : ''}
            useragent="${userAgent}">
          </webview>
        </div>
      `;

      container.appendChild(card);
      const _wv = card.querySelector('webview');
      if (_wv) {
        _wv.__queueTarget = queueTarget;
        _wv.addEventListener('did-start-navigation', event => {
          if (event.isMainFrame && !event.isInPlace) _wv.__domReady = false;
        });
        _wv.addEventListener('dom-ready', () => {
          _wv.__domReady = true;
          applyZoomTo(_wv);
          try { _wv.setAudioMuted(true); } catch (e) {}
        });
        attachWebviewGuard(_wv, acc.id);
        // Bila Facebook menolak browser ("Facebook tidak tersedia di browser ini"), ganti identitas browser otomatis
        _wv.addEventListener('did-finish-load', () => { setTimeout(() => checkUnsupportedBrowser(_wv, acc.id), 1200); });
        queueWebviewLoad(_wv, 'https://m.facebook.com/marketplace/');
      }
    }


    // ===== IDENTITAS BROWSER (User-Agent) + PEMULIHAN "Facebook tidak tersedia di browser ini" =====
    // Versi Chrome pada User-Agent disamakan dengan Chromium asli aplikasi (sebelumnya dipatok 120),
    // karena ketidakcocokan versi bisa membuat Facebook menganggap browser tidak didukung.
    const REAL_CHROME_MAJOR = (() => { try { const m = navigator.userAgent.match(/Chrome\/(\d+)/); return m ? m[1] : '120'; } catch (e) { return '120'; } })();
    const FB_UA_LIST = [
      `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${REAL_CHROME_MAJOR}.0.0.0 Mobile Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${REAL_CHROME_MAJOR}.0.0.0 Mobile Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${REAL_CHROME_MAJOR}.0.0.0 Mobile Safari/537.36`,
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    ];
    const FB_UA_TRIES = {};
    const FB_UNSUPPORTED_JS = "(function(){var t=((document.body&&document.body.innerText)||'').toLowerCase();return /facebook tidak tersedia di browser ini|facebook isn.t available on this browser|facebook is not available on this browser/.test(t);})()";

    const FB_UA_CYCLES = {};
    function accLabel(accId) { const a = (typeof accountList !== 'undefined') && accountList.find(x => x.id === accId); return a ? a.name : accId; }

    async function checkUnsupportedBrowser(wv, accId) {
      try {
        if (!wv || !wv.isConnected || wv.__queueTarget || wv.__uaFixing || wv.__uaCooldown) return;
        const card = document.getElementById(`card-${accId}`);
        if (card && card.classList.contains('led-running')) return; // jangan ganggu proses publish
        const url = (typeof wv.getURL === 'function') ? wv.getURL() : '';
        if (!/facebook\.com/i.test(url)) return;
        const bad = await safeExec(wv, FB_UNSUPPORTED_JS, 8000);
        if (!bad) {
          if (wv.__uaWasFixing) { wv.__uaWasFixing = false; FB_UA_CYCLES[accId] = 0; FB_UA_TRIES[accId] = 0; setCardState(accId, 'idle'); logPhoto(accLabel(accId), '✅ Facebook kembali normal setelah ganti identitas browser'); }
          return;
        }
        wv.__uaWasFixing = true;
        const n = FB_UA_TRIES[accId] || 0;
        if (n >= FB_UA_LIST.length) {
          // Semua identitas sudah dicoba. Jangan menyerah: tunggu (Facebook sering hanya sementara membatasi), lalu ulangi dari awal.
          const cyc = FB_UA_CYCLES[accId] || 0;
          if (cyc >= 3) { setCardState(accId, 'error', 'FB menolak browser ini (login ulang / ganti akun / coba nanti)'); return; }
          FB_UA_CYCLES[accId] = cyc + 1;
          const waitMs = 120000 * (cyc + 1);
          wv.__uaCooldown = true;
          setCardState(accId, 'pending', `FB menolak browser → tunggu ${Math.round(waitMs / 60000)} menit lalu coba lagi (${cyc + 1}/3)`);
          setTimeout(() => {
            wv.__uaCooldown = false;
            FB_UA_TRIES[accId] = 0;
            try { wv.setUserAgent(FB_UA_LIST[0]); } catch (e) {}
            queueWebviewLoad(wv, MARKETPLACE_HOME, true);
          }, waitMs);
          return;
        }
        FB_UA_TRIES[accId] = n + 1;
        wv.__uaFixing = true;
        const ua = FB_UA_LIST[(n + 1) % FB_UA_LIST.length];
        try { wv.setUserAgent(ua); } catch (e) {}
        setCardState(accId, 'pending', `FB menolak browser → ganti identitas (${n + 1}/${FB_UA_LIST.length})`);
        logPhoto(accLabel(accId), `⚠️ "Facebook tidak tersedia di browser ini" → mengganti identitas browser (${n + 1}/${FB_UA_LIST.length}) lalu memuat ulang`);
        queueWebviewLoad(wv, MARKETPLACE_HOME, true);
        setTimeout(() => { wv.__uaFixing = false; }, 8000);
      } catch (e) {}
    }

    // ===== PENYAMAR FINGERPRINT (preload) =====
    // UA di-set Android, tetapi Chromium Windows tetap melapor platform=Win32, tanpa layar sentuh, dan userAgentData
    // "Windows". Ketidakcocokan inilah pemicu utama "Facebook tidak tersedia di browser ini". Skrip ini
    // dijalankan di setiap halaman SEBELUM skrip Facebook dan menyelaraskan datanya dengan UA yang dipakai.
    const WV_PRELOAD_SRC = `(function(){try{
      var ua=navigator.userAgent||'';
      var isA=/Android/.test(ua), isI=/iPhone/.test(ua);
      if(!isA&&!isI)return;
      var def=function(o,k,v){try{Object.defineProperty(o,k,{get:function(){return v;},configurable:true});}catch(e){}};
      def(navigator,'platform',isA?'Linux armv81':'iPhone');
      def(navigator,'maxTouchPoints',5);
      try{if(!('ontouchstart' in window))window.ontouchstart=null;}catch(e){}
      if(isA){
        var m=ua.match(/Chrome\\/(\\d+)/),major=m?m[1]:'120',am=ua.match(/Android ([\\d.]+)/),av=am?am[1]:'13';
        var brands=[{brand:'Chromium',version:major},{brand:'Google Chrome',version:major},{brand:'Not_A Brand',version:'24'}];
        var uad={brands:brands,mobile:true,platform:'Android',
          getHighEntropyValues:function(){return Promise.resolve({brands:brands,mobile:true,platform:'Android',platformVersion:av+'.0.0',architecture:'',bitness:'',model:'',uaFullVersion:major+'.0.0.0',fullVersionList:brands.map(function(b){return{brand:b.brand,version:b.version+'.0.0.0'};})});},
          toJSON:function(){return{brands:brands,mobile:true,platform:'Android'};}};
        def(navigator,'userAgentData',uad);
      }else{def(navigator,'userAgentData',undefined);}
    }catch(e){}})();`;
    const WV_PRELOAD_URL = (function () {
      try {
        const fs = require('fs'), os = require('os'), path = require('path');
        const p = path.join(os.tmpdir(), 'smroom_fb_preload.js');
        fs.writeFileSync(p, WV_PRELOAD_SRC, 'utf8');
        let u = p.replace(/\\/g, '/');
        if (u[0] !== '/') u = '/' + u;
        return 'file://' + encodeURI(u);
      } catch (e) { return ''; }
    })();

    // ===== GUARD LAYAR: pulihkan otomatis layar BLANK / crash / macet =====
    // Penyebab layar putih: proses render webview mati (memori penuh saat puluhan layar Facebook aktif),
    // halaman gagal dimuat (error jaringan / FB membatasi), atau halaman macet. Dulu tidak ada yang memulihkannya.
    const WV_GUARD = {};
    function guardState(id) { return WV_GUARD[id] || (WV_GUARD[id] = { fails: [], pending: false, hang: 0, blank: 0 }); }
    function cardRunning(id) { const c = document.getElementById(`card-${id}`); return !!(c && c.classList.contains('led-running')); }

    function guardReload(wv, accId, reason) {
      const g = guardState(accId);
      if (g.pending || !wv || !wv.isConnected) return;
      const now = Date.now();
      g.fails = g.fails.filter(t => now - t < 600000);
      if (g.fails.length >= 6) {
        setCardState(accId, 'error', 'Layar sering gagal dimuat — tekan ⟳ untuk mencoba lagi');
        return;
      }
      g.fails.push(now);
      g.pending = true;
      const delay = Math.min(30000, 2000 * Math.pow(2, g.fails.length - 1)) + Math.floor(Math.random() * 1500);
      logPhoto(accLabel(accId), `🔄 Layar ${reason} → dimuat ulang otomatis (${g.fails.length}/6)`);
      setTimeout(() => {
        g.pending = false;
        if (!wv.isConnected) return;
        g.hang = 0; g.blank = 0;
        queueWebviewLoad(wv, MARKETPLACE_HOME, true);
      }, delay);
    }

    function attachWebviewGuard(wv, accId) {
      const crash = () => guardReload(wv, accId, 'crash / proses mati');
      wv.addEventListener('render-process-gone', crash);
      wv.addEventListener('crashed', crash);
      wv.addEventListener('unresponsive', () => {
        setTimeout(() => { if (wv.__unresp) guardReload(wv, accId, 'tidak merespons'); }, 20000);
        wv.__unresp = true;
      });
      wv.addEventListener('responsive', () => { wv.__unresp = false; });
      wv.addEventListener('did-fail-load', e => {
        if (!e || e.isMainFrame === false) return;
        if (e.errorCode === 0 || e.errorCode === -3) return; // -3 = dibatalkan oleh navigasi berikutnya (normal)
        if (cardRunning(accId)) return;                     // saat publish, alur proses sendiri yang mengulang
        guardReload(wv, accId, `gagal dimuat (${e.errorCode})`);
      });
      wv.addEventListener('did-finish-load', () => { const g = guardState(accId); g.blank = 0; g.hang = 0; });
    }

    const WD_JS = `(function(){try{var b=document.body;var t=((b&&b.innerText)||'').toLowerCase();
      return JSON.stringify({h:location.href||'',c:document.getElementsByTagName('*').length,
        p:!!document.querySelector('input[type="password"]'),
        u:/facebook tidak tersedia di browser ini|facebook isn.t available on this browser|facebook is not available on this browser/.test(t)});
      }catch(e){return null;}})()`;

    async function watchOneWebview(acc) {
      const wv = document.getElementById(`wv-${acc.id}`);
      if (!wv || !wv.isConnected) return;
      const g = guardState(acc.id);
      if (g.pending || wv.__uaFixing || wv.__uaCooldown) return;
      if (!wv.getAttribute('src')) return; // belum dijadwalkan dimuat
      if (!wv.__domReady) {
        // Belum pernah siap: bila sudah >2 menit sejak dimuat, anggap macet
        if (wv.__srcAt && Date.now() - wv.__srcAt > 120000) guardReload(wv, acc.id, 'tak kunjung termuat');
        return;
      }
      try { if (wv.isLoading()) { if (wv.__srcAt && Date.now() - wv.__srcAt > 180000) guardReload(wv, acc.id, 'macet saat memuat'); return; } } catch (e) { return; }
      const raw = await safeExec(wv, WD_JS, 8000);
      if (!raw) {
        g.hang++;
        if (g.hang >= 3) guardReload(wv, acc.id, 'macet / tidak menjawab');
        return;
      }
      g.hang = 0;
      let r = null; try { r = JSON.parse(raw); } catch (e) { return; }
      if (!r) return;
      if (cardRunning(acc.id)) return; // saat publish jangan diganggu (kecuali crash/macet di atas)
      if (r.u) { checkUnsupportedBrowser(wv, acc.id); return; }
      const blank = !r.h || /^(about:blank|chrome-error)/i.test(r.h) || r.c < 20;
      if (blank && !r.p) {
        g.blank++;
        if (g.blank >= 2) guardReload(wv, acc.id, 'blank / kosong');
      } else g.blank = 0;
    }

    let _wdBusy = false;
    async function webviewWatchdog() {
      if (_wdBusy) return;
      _wdBusy = true;
      try {
        const list = (typeof accountList !== 'undefined' ? accountList : []).slice();
        for (let i = 0; i < list.length; i += 3) {
          await Promise.all(list.slice(i, i + 3).map(a => watchOneWebview(a).catch(() => {})));
        }
      } finally { _wdBusy = false; }
    }
    setInterval(webviewWatchdog, 20000);

    // ===== ANTREAN PEMUATAN LAYAR =====
    // Sebelumnya semua layar memuat Facebook serentak sehingga CPU, RAM, dan jaringan penuh.
    // Sekarang dimuat bergiliran (maks. 2 sekaligus); layar berikutnya mulai saat sebelumnya selesai.
    const WV_LOAD_QUEUE = [];
    const WV_MAX_PARALLEL = 2;
    let wvLoadingNow = 0;
    function queueWebviewLoad(wv, url, reload) {
      if (WV_LOAD_QUEUE.some(q => q.wv === wv)) return; // jangan antre ganda untuk layar yang sama
      WV_LOAD_QUEUE.push({ wv, url, reload: !!reload });
      pumpWebviewQueue();
    }
    // JALUR CEPAT (WhatsApp, TikTok, Instagram, Threads): dimuat LANGSUNG tanpa antre di belakang Facebook.
    // Antrean Facebook ditahan sebentar (maks. 8 dtk) supaya jaringan/CPU dipakai layar yang sedang dibuka.
    let WV_HOLD = 0;
    function loadWebviewNow(wv, url) {
      WV_HOLD++;
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        WV_HOLD = Math.max(0, WV_HOLD - 1);
        clearTimeout(t);
        wv.removeEventListener('did-stop-loading', fin);
        wv.removeEventListener('did-fail-load', fin);
        setTimeout(pumpWebviewQueue, 500);
      };
      const t = setTimeout(fin, 8000);
      wv.addEventListener('did-stop-loading', fin);
      wv.addEventListener('did-fail-load', fin);
      wv.setAttribute('src', url);
    }
    function pumpWebviewQueue() {
      if (WV_HOLD > 0) return;
      while (wvLoadingNow < WV_MAX_PARALLEL && WV_LOAD_QUEUE.length) {
        const { wv, url, reload } = WV_LOAD_QUEUE.shift();
        if (!wv.isConnected) continue;
        wvLoadingNow++;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          wvLoadingNow--;
          clearTimeout(timer);
          wv.removeEventListener('did-stop-loading', finish);
          wv.removeEventListener('did-fail-load', finish);
          // Jeda acak: 43 layar yang dibuka beruntun dari satu IP mudah dicurigai Facebook
          setTimeout(pumpWebviewQueue, 1200 + Math.floor(Math.random() * 2500));
        };
        const timer = setTimeout(finish, 15000);
        wv.addEventListener('did-stop-loading', finish);
        wv.addEventListener('did-fail-load', finish);
        wv.__srcAt = Date.now();
        if (reload) { try { wv.loadURL(url); } catch (e) { wv.setAttribute('src', url); } }
        else wv.setAttribute('src', url);
      }
    }

    // Tahap halaman saat ini: 'market' (beranda Marketplace), 'dialog' (Lokasi dan Radius), 'picker' (Ubah Lokasi)
    function detectLocationStageInPage() {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var st = getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden';
      }
      var bad = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
      var inputs = Array.from(document.querySelectorAll('input,[contenteditable="true"],[role="textbox"]')).filter(function (e) {
        return vis(e) && bad.indexOf(String(e.type || 'text').toLowerCase()) < 0;
      });
      var heads = Array.from(document.querySelectorAll('h1,h2,h3,[role="heading"],div,span')).filter(function (e) {
        return e.childNodes.length === 1 && e.firstChild.nodeType === 3 && e.firstChild.nodeValue.length < 30 && vis(e);
      }).map(function (e) { return e.firstChild.nodeValue.trim().toLowerCase(); });
      if ((heads.indexOf('ubah lokasi') > -1 || heads.indexOf('change location') > -1) && inputs.length > 0) return 'picker';
      var txt = ((document.body && document.body.innerText) || '').toLowerCase();
      if (txt.indexOf('lokasi dan radius') > -1 || txt.indexOf('location and radius') > -1) return 'dialog';
      var locInput = inputs.some(function (e) {
        return /lokasi|location|kota|city/i.test([e.placeholder, e.getAttribute('aria-label')].join(' '));
      });
      if (locInput) return 'picker';
      return 'market';
    }

    // Reset layar ke beranda Marketplace (dipakai saat proses lokasi macet)
    async function recoverToMarketplace(wv, sp) {
      try { sendKey(wv, 'Escape'); } catch (e) {}
      await humanWait(400, sp);
      try {
        const loaded = waitForWebviewLoad(wv, 20000);
        wv.loadURL(MARKETPLACE_HOME);
        await loaded;
      } catch (e) {}
      await humanWait(1200, sp);
    }

    // Satu kali percobaan set lokasi Marketplace. Mengenali tahap halaman, jadi layar yang tersangkut
    // di "Ubah Lokasi" langsung dilanjutkan (tidak lagi gagal karena menu tidak ditemukan).
    async function attemptMarketplaceLocation(accId, wantedLocation, sp, tok) {
      const wv = document.getElementById(`wv-${accId}`);
      if (!wv) return { success: false, state: 'WEBVIEW_HILANG' };

      const wait = async ms => {
        if (tok.dead) throw new Error('dibatalkan');
        await sleep(Math.round(ms * sp.mult * rand(0.85, 1.25)));
        if (tok.dead) throw new Error('dibatalkan');
      };
      const run = (code, ms) => safeExec(wv, code, ms || 12000);
      const detect = () => run(inPage(detectLocationStageInPage), 8000);

      const getCenter = finder => run(`(() => {
        const visible = el => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          const s = getComputedStyle(el);
          return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
        };
        const el = (${finder})(visible);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim() };
      })()`);

      const OPEN_FINDER = `(visible) => {
          const els = Array.from(document.querySelectorAll('button,[role="button"],a,[tabindex="0"]')).filter(visible);
          return els.find(el => {
            const t = String(el.innerText || el.textContent || el.getAttribute('aria-label') || '').toLowerCase().replace(/\\s+/g,' ').trim();
            return t.includes(' km') || t === 'lokasi' || t === 'location' || t.includes('lokasi dan radius');
          });
        }`;
      const CTL_FINDER = `(visible) => {
        const labels = Array.from(document.querySelectorAll('label,div,span,p')).filter(visible);
        const label = labels.find(el => {
          const t = String(el.innerText || el.textContent || '').trim().toLowerCase();
          return t === 'lokasi' || t === 'location';
        });

        if (label) {
          const parents = [label.parentElement, label.parentElement?.parentElement, label.parentElement?.parentElement?.parentElement].filter(Boolean);
          for (const parent of parents) {
            const child = Array.from(parent.querySelectorAll('button,[role="button"],[role="combobox"],input,[tabindex="0"]')).find(x => {
              if (!visible(x)) return false;
              const t = String(x.innerText || x.value || x.getAttribute('aria-label') || '').trim().toLowerCase();
              return t && t !== 'lokasi' && t !== 'location' && !t.includes('kilometer') && !t.includes('radius');
            });
            if (child) return child;
          }
        }

        // Fallback: kontrol lokasi apa pun (kota saat ini), bukan label/tombol aksi dan bukan kolom radius
        const skipWords = ['lokasi', 'location', 'radius', 'kilometer', 'km', 'simpan', 'save', 'terapkan', 'apply', 'batal', 'cancel', 'tutup', 'close', 'lokasi dan radius', 'location and radius'];
        const all = Array.from(document.querySelectorAll('[role="combobox"],button,[role="button"],input,[tabindex="0"]')).filter(visible);
        const looksLikeCity = el => {
          const t = String(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().toLowerCase();
          if (!t || t.length > 60) return false;
          if (skipWords.some(w => t === w || t.includes('kilometer') || /\\d+\\s*km/.test(t))) return false;
          return true;
        };
        return all.find(el => el.getAttribute('role') === 'combobox' && looksLikeCity(el)) || all.find(looksLikeCity);
      }`;
      const INPUT_FINDER = `(visible) => {
        const inputs = Array.from(document.querySelectorAll('input,textarea,[contenteditable="true"],[role="textbox"]')).filter(visible);
        return inputs.find(el => {
          const meta = [el.type, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('name'), el.getAttribute('id')].filter(Boolean).join(' ').toLowerCase();
          return meta.includes('search') || meta.includes('cari') || meta.includes('lokasi') || meta.includes('location') || meta.includes('kota') || meta.includes('city');
        }) || inputs.find(el => String(el.type || 'text').toLowerCase() === 'text' || String(el.type || '').toLowerCase() === 'search');
      }`;
      const SAVE_FINDER = `(visible) => {
          const els = Array.from(document.querySelectorAll('button,[role="button"],input[type="submit"],a')).filter(visible);
          return els.find(el => {
            const t = String(el.innerText || el.value || el.getAttribute('aria-label') || '').toLowerCase().replace(/\\s+/g,' ').trim();
            return t === 'simpan' || t === 'save' || t.startsWith('simpan ') || t.startsWith('save ');
          });
        }`;

      let stage = await detect();
      if (!stage) return { success: false, state: 'HALAMAN_TIDAK_MERESPONS' };

      // Tahap 1: beranda Marketplace -> buka dialog lokasi
      if (stage === 'market') {
        let openLocation = null;
        for (let i = 0; i < 4 && !openLocation; i++) {
          openLocation = await getCenter(OPEN_FINDER);
          if (!openLocation) await wait(700);
        }
        if (!openLocation) return { success: false, state: 'LOCATION_MENU_BUTTON_NOT_FOUND' };
        realClickWebview(wv, openLocation);
        await wait(1600);
        stage = (await detect()) || 'dialog';
      }

      // Tahap 2: dialog "Lokasi dan Radius" -> buka halaman "Ubah Lokasi"
      if (stage === 'dialog') {
        let ctl = null;
        for (let i = 0; i < 4 && !ctl; i++) {
          ctl = await getCenter(CTL_FINDER);
          if (!ctl) await wait(600);
        }
        if (!ctl) return { success: false, state: 'LOCATION_SELECTOR_NOT_FOUND' };
        realClickWebview(wv, ctl);
        await wait(900);
        for (let i = 0; i < 6; i++) {
          stage = await detect();
          if (stage === 'picker') break;
          await wait(600);
        }
        if (stage !== 'picker') {
          realClickWebview(wv, ctl); // klik ulang sekali bila belum terbuka
          await wait(1000);
          stage = await detect();
        }
      }

      // Tahap 3: halaman "Ubah Lokasi" -> klik kolom, ketik nama lokasi
      let searchInput = null;
      for (let i = 0; i < 5 && !searchInput; i++) {
        searchInput = await getCenter(INPUT_FINDER);
        if (!searchInput) await wait(600);
      }
      if (!searchInput) return { success: false, state: 'LOCATION_SEARCH_INPUT_NOT_FOUND (' + stage + ')' };

      realClickWebview(wv, searchInput);
      await wait(250);
      let marked = await run(inPage(markInputAtPointInPage, Math.round(searchInput.x), Math.round(searchInput.y)));
      if (!marked) marked = await run(inPage(findPickerSearchInputInPage));
      if (!marked) return { success: false, state: 'KOLOM_CARI_TIDAK_TERTANDAI' };

      const typed = await focusMarkedAndType(wv, 'data-sm-target', wantedLocation, sp, 'text');
      if (!typed.ok) return { success: false, state: 'KETIK_LOKASI_GAGAL_' + (typed.state || '') };
      await wait(900);

      // Tahap 4a: setelah selesai mengetik, tekan ENTER agar hasil pencarian lokasi terbuka
      sendKey(wv, 'Enter');
      await wait(1800);
      const stAfterEnter = await detect();
      const enterClosedPicker = !!stAfterEnter && stAfterEnter !== 'picker'; // Enter sudah langsung memilih lokasi

      // Tahap 4b: pilih lokasi teratas / yang sesuai dengan ketikan
      let sug = null;
      if (!enterClosedPicker) {
        for (let i = 0; i < 6 && !sug; i++) {
          sug = await waitTopSuggestion(run, sp);
          if (!sug) await wait(700);
        }
      }

      let pickedText = '';
      if (!enterClosedPicker && !sug) logPhoto(accId, '⚠️ saran lokasi teratas tidak terbaca di bawah kolom pencarian');
      if (enterClosedPicker) {
        pickedText = wantedLocation;
      } else if (sug) {
        pickedText = sug.text || '';
        // Klik lokasi teratas sampai terpilih (tanpa mengulang seluruh proses dari awal)
        await clickSuggestionUntilPicked(wv, run, sp, sug, async () => (await detect()) === 'picker', '', () => !tok.dead);
      } else {
        sendKey(wv, 'Down');
        await wait(300);
        sendKey(wv, 'Enter');
        await wait(1600);
        if ((await detect()) === 'picker') return { success: false, state: 'SARAN_LOKASI_TIDAK_ADA' };
      }
      if (enterClosedPicker) pickedText = wantedLocation;

      // Tahap 5: simpan / terapkan bila tombolnya ada
      let saveButton = null;
      for (let i = 0; i < 12 && !saveButton; i++) {
        saveButton = (await getCenter(SAVE_FINDER)) || (await run(buildLegacyCenterScript('confirm')));
        if (!saveButton) await wait(400);
      }
      if (saveButton) {
        realClickWebview(wv, saveButton);
        await wait(1800);
      }

      // Tahap 6: verifikasi
      const firstSeg = String(pickedText).split(',')[0].trim();
      const verify = await run(`(() => {
        const norm = v => String(v || '').toLowerCase().replace(/[.,]/g,' ').replace(/\\s+/g,' ').trim();
        const wanted = [${JSON.stringify(wantedLocation)}, ${JSON.stringify(firstSeg)}].map(norm).filter(Boolean);
        const text = norm(document.body ? document.body.innerText : '');
        const inputs = Array.from(document.querySelectorAll('input,textarea')).map(x => norm(x.value || ''));
        return { ok: wanted.some(w => text.includes(w) || inputs.some(v => v.includes(w))) };
      })()`);
      const stageNow = await detect();
      const verified = !!(verify && verify.ok);
      const info = { requested: wantedLocation, selected: pickedText || '(via keyboard)', verified };

      if (verified) return Object.assign({ success: true, state: 'LOCATION_UPDATED' }, info);
      if (stageNow !== 'picker' && (sug || saveButton || enterClosedPicker)) return Object.assign({ success: true, state: 'LOCATION_SAVED_UNVERIFIED' }, info);
      return Object.assign({ success: false, state: 'LOCATION_NOT_VERIFIED' }, info);
    }

    // Set lokasi Marketplace dengan percobaan ulang otomatis: batas waktu per percobaan, lalu reset layar bila macet
    async function changeMarketplaceLocation(accId, locationName) {
      const wv = document.getElementById(`wv-${accId}`);
      if (!wv) {
        console.error(`[${accId}] WebView tidak ditemukan.`);
        return { success: false, error: 'WebView tidak ditemukan' };
      }
      const wantedLocation = String(locationName || '').trim();
      if (!wantedLocation) return { success: false, error: 'Lokasi kosong' };

      const sp = getSpeed();
      const accName = (accountList.find(a => a.id === accId) || {}).name || accId;
      const maxAttempts = 1; // ketik lokasi hanya 1x (tanpa mengetik ulang)
      let last = { success: false, state: 'BELUM_DICOBA' };

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        setCardState(accId, 'running', `Set lokasi "${wantedLocation}" (${attempt}/${maxAttempts})`);
        const tok = { dead: false };
        let res;
        try {
          res = await withTimeout(
            attemptMarketplaceLocation(accId, wantedLocation, sp, tok),
            Math.round(70000 * sp.mult) + 30000,
            { success: false, state: 'TIMEOUT_LOKASI' }
          );
        } catch (e) {
          res = { success: false, state: 'ERROR_' + (e && e.message ? e.message : e) };
        }
        if (res.state === 'TIMEOUT_LOKASI') tok.dead = true; // hentikan proses lama yang masih tersisa

        if (res.success) {
          setCardState(accId, 'done', `Lokasi: ${wantedLocation}`);
          return res;
        }
        last = res;
        logPhoto(accName, `⚠️ Set lokasi "${wantedLocation}" gagal (${res.state}), percobaan ${attempt}/${maxAttempts}`);
        if (attempt < maxAttempts) {
          setCardState(accId, 'pending', `Lokasi macet → reset & ulangi (${attempt}/${maxAttempts})`);
          tok.dead = true;
          await recoverToMarketplace(wv, sp);
        }
      }
      setCardState(accId, 'error', `Lokasi gagal: ${last.state}`);
      return last;
    }

    async function setLocationSingle(accId) {
      const locationInput = document.getElementById('post-location').value.trim();
      const targetLocation = locationInput || prompt('Masukkan Nama Lokasi Target (misal: Tangerang, Jakarta, Bandung):');
     
      if (!targetLocation) {
        alert('Nama lokasi tidak boleh kosong!');
        return;
      }

      // Layar pending (belum siap / belum login) ditunggu dulu sebelum lokasi diset
      const accObj = accountList.find(a => a.id === accId);
      if (accObj) {
        const ready = await waitUntilAccountReady(accObj, { timeoutMs: 60000 });
        if (!ready) {
          setCardState(accId, 'error', 'Layar belum siap / belum login');
          alert(`${accObj.name} belum siap atau belum login. Coba lagi setelah login.`);
          return;
        }
      }

      const result = await changeMarketplaceLocation(accId, targetLocation);
      console.log(`[${accId}] Hasil set lokasi:`, result);

      if (!result?.success) {
        alert(
          `Lokasi ${targetLocation} gagal dipilih pada ${accId}.\n\n` +
          `Status: ${result?.state || result?.error || 'Tidak diketahui'}`
        );
      }
    }

    async function updateLocationAllBrowsers() {
      const locationInput = stripPlus(document.getElementById('post-location').value).trim();

      if (!locationInput) {
        alert('Silakan isi kolom "Lokasi Target" terlebih dahulu!');
        return;
      }
      if (accountList.length === 0) {
        alert('Belum ada layar akun.');
        return;
      }

      logPhoto('SISTEM', `📍 Set lokasi "${locationInput}" ke ${accountList.length} layar`);

      // Semua layar diproses SERENTAK. Layar yang belum siap menunggu (pending) dan dicoba terus, tidak dilewati.
      const results = await Promise.all(accountList.map(async (acc, i) => {
        await sleep(i * 400);
        try {
          const ready = await waitUntilAccountReady(acc, {
            timeoutMs: 120000,
            log: m => logPhoto(acc.name, m)
          });
          if (!ready) {
            setCardState(acc.id, 'error', 'Layar belum siap / belum login');
            return { acc, result: { success: false, state: 'LAYAR_BELUM_SIAP_ATAU_BELUM_LOGIN' } };
          }
          const result = await changeMarketplaceLocation(acc.id, locationInput);
          console.log(`[${acc.id}] Hasil set lokasi:`, result);
          return { acc, result };
        } catch (err) {
          console.warn(`[${acc.id}] set lokasi error:`, err && err.message ? err.message : err);
          setCardState(acc.id, 'error', 'Lokasi error');
          return { acc, result: { success: false, error: err && err.message ? err.message : 'error' } };
        }
      }));

      const failed = results
        .filter(r => !r.result?.success)
        .map(r => `${r.acc.name} (${r.result?.state || r.result?.error || 'gagal'})`);
      if (failed.length) {
        alert(`Lokasi "${locationInput}" gagal diset pada:\n- ` + failed.join('\n- '));
      }
    }

    // ===== FOTO MARKETPLACE =====
    function compressImageToDataUrl(file, maxDim = 1600, quality = 0.85) {
      return new Promise(resolve => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve({
            name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
            type: 'image/jpeg',
            data: c.toDataURL('image/jpeg', quality)
          });
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
    }

    async function readMarketplacePhotos() {
      const input = document.getElementById('post-photos');
      const files = input && input.files ? Array.from(input.files).slice(0, 10) : [];
      const out = [];
      for (const f of files) {
        const item = await compressImageToDataUrl(f);
        if (item) { item.path = getFilePath(f); out.push(item); }
      }
      return out;
    }

    function realClickWebview(wv, point) {
      if (!wv || !point) return false;
      try {
        if (typeof wv.sendInputEvent === 'function') {
          const z = wv.__zoom || 1; // koordinat halaman (CSS px) -> koordinat layar saat zoom aktif
          const px = Math.round(point.x * z), py = Math.round(point.y * z);
          const _snap = smSnapFocus(wv);
          wv.sendInputEvent({ type: 'mouseMove', x: px, y: py });
          wv.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
          wv.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 });
          smRestoreFocus(_snap, wv);
          return true;
        }
      } catch (e) {
        console.warn('Klik asli gagal:', e && e.message ? e.message : e);
      }
      return false;
    }

    function marketplaceControl(kind, root = document, target = '') {
      const labels = {
        simpan: ['simpan', 'save', 'guardar'],
        jual: ['jual', 'sell', 'vender'],
        lewati: ['lewati', 'skip', 'omitir'],
        confirm: ['simpan', 'save', 'guardar', 'terapkan', 'apply', 'aplicar', 'selesai', 'done', 'listo'],
        unggah: ['unggah foto', 'upload photo', 'upload photos', 'subir foto', 'subir fotos'],
        addphoto: ['tambahkan foto', 'tambah foto', 'add photo', 'add photos', 'añadir fotos', 'agregar fotos'],
        publish: ['publikasikan', 'terbitkan', 'kirim', 'publish', 'publicar'],
        category: ['pilih kategori', 'select category', 'select a category', 'seleccionar categoría', 'elige una categoría'],
        option: [target],
        preview: ['pratinjau', 'preview', 'vista previa'],
        categoryPage: ['ubah kategori', 'change category', 'cambiar categoría'],
        morePlaces: ['tawarkan di lebih banyak tempat', 'list in more places', 'publicar en más lugares'],
        locationSearch: ['cari kota', 'search city', 'search for a city', 'buscar ciudad', 'buscar una ciudad', 'lokasi', 'location', 'ubicación']
      };
      const normalize = value => String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
      const allowed = (labels[kind] || []).map(normalize).filter(Boolean);
      const buttons = 'button, [role="button"], input[type="submit"], a[href]';
      let selector = buttons;
      if (kind === 'category') selector += ', [role="combobox"]';
      if (kind === 'option') selector += ', [role="option"]';
      if (kind === 'addphoto') selector += ', label';
      if (['preview', 'categoryPage', 'morePlaces'].includes(kind)) selector = 'h1, h2, [role="heading"], header';
      if (kind === 'locationSearch') selector = 'input[type="text"], input[type="search"], input:not([type])';
      // Pass lebar (div/span/label) untuk tombol foto menerima label yang MENGANDUNG
      // frasa (perilaku lama, backup/index.html:1904); pass utama tetap persis agar
      // tombol tidak terkait ("... settings") tidak diracik (uji R-43/R-45).
      const findMatches = (sel, substring) => {
        const list = Array.from(root.querySelectorAll(sel)).filter(el => {
          if (el.matches(':disabled') || el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) return false;
          if (kind === 'locationSearch' && el.readOnly) return false;
          if (sel === selector && kind === 'addphoto' && el.tagName === 'LABEL' && el.control?.type !== 'file') return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (rect.width <= 0 || rect.height <= 0 || style.visibility !== 'visible') return false;
          const linked = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
            .map(id => document.getElementById(id)?.textContent || '').join(' ');
          const text = kind === 'locationSearch' ? el.placeholder :
            (el.tagName === 'INPUT' ? el.value : (el.innerText ?? el.textContent));
          const cleanVal = v => {
            const n = normalize(v);
            return (kind === 'addphoto' || kind === 'unggah')
              ? n.replace(/\s*\(?\d+\s*\/\s*\d+\)?\s*$/g, '').trim()
              : n;
          };
          const phrases = substring && (kind === 'addphoto' || kind === 'unggah') ? allowed : [];
          return [linked, el.getAttribute('aria-label'), text].some(value => {
            const clean = cleanVal(value);
            if (allowed.includes(clean)) return true;
            return phrases.some(phrase => clean.includes(phrase));
          });
        });
        return list.filter(el => !list.some(other => other !== el && el.contains(other)));
      };
      if (root === document && kind === 'unggah') {
        const dialogs = Array.from(root.querySelectorAll('dialog, [role="dialog"]')).filter(el => {
          const rect = el.getBoundingClientRect();
          if (!rect.width || !rect.height || getComputedStyle(el).visibility !== 'visible' ||
              el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
          const name = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
            .map(id => document.getElementById(id)?.textContent || '').join(' ');
          const headings = Array.from(el.querySelectorAll('h1, h2, h3, [role="heading"]'));
          return [name, el.getAttribute('aria-label'), ...headings.filter(h => h.getBoundingClientRect().height &&
            getComputedStyle(h).visibility === 'visible').map(h => h.textContent)]
            .some(value => labels.addphoto.includes(normalize(value)));
        });
        if (dialogs.length > 1) return { el: null, ambiguous: true, photoDialog: true };
        if (dialogs.length === 1) {
          root = dialogs[0];
          const matches = findMatches(selector + ', label', false);
          return { el: matches.length === 1 ? matches[0] : null, ambiguous: matches.length > 1, photoDialog: true };
        }
      }
      let unique = findMatches(selector);
      if (!unique.length && (kind === 'addphoto' || kind === 'unggah')) {
        unique = findMatches('div, span, label', true);
      }
      return { el: unique.length === 1 ? unique[0] : null, ambiguous: unique.length > 1, candidateCount: unique.length };
    }

    function buildCenterScript(kind) {
      return `(${marketplaceCenterInPage.toString()})(${marketplaceControl.toString()}, ${JSON.stringify(kind)})`;
    }

    function marketplaceCenterInPage(resolve, kind) {
      const { el } = resolve(kind);
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      const hit = document.elementFromPoint(x, y);
      return hit && el.contains(hit) ? { x, y } : null;
    }

    function buildLegacyCenterScript(kind) {
      return `(function() {
        function vis(el) {
          var r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          var st = getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden';
        }
        var kind = ${JSON.stringify(kind)};
        var el = null;
        if (kind === 'simpan') {
          el = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], a, div, span')).find(function(e) {
            var t = (e.value || e.innerText || e.textContent || '').trim().toLowerCase();
            return (t === 'simpan' || t === 'save') && vis(e);
          });
        } else if (kind === 'jual') {
          el = Array.from(document.querySelectorAll('a, button, [role="button"], div, span')).find(function(e) {
            var t = (e.innerText || e.textContent || '').trim().toLowerCase();
            return (t === 'jual' || t === 'sell') && vis(e);
          });
        } else if (kind === 'lewati') {
          el = Array.from(document.querySelectorAll('button, [role="button"], a, div, span')).find(function(e) {
            var t = (e.innerText || e.textContent || '').trim().toLowerCase();
            return (t === 'lewati' || t === 'skip') && vis(e);
          });
        } else if (kind === 'confirm') {
          el = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], a, div, span')).find(function(e) {
            var t = (e.value || e.innerText || e.textContent || '').trim().toLowerCase();
            return (t === 'simpan' || t === 'save' || t === 'terapkan' || t === 'apply' || t === 'selesai' || t === 'done') && vis(e);
          });
        } else if (kind === 'unggah') {
          el = Array.from(document.querySelectorAll('button, [role="button"], a, div, span')).find(function(e) {
            var t = (e.innerText || e.textContent || '').trim().toLowerCase();
            return (t === 'unggah foto' || t === 'upload photo' || t === 'upload photos') && vis(e);
          });
        } else {
          var cands = Array.from(document.querySelectorAll('label, div[role="button"], button, a, span, div')).filter(function(e) {
            var t = ((e.innerText || e.textContent || '') + ' ' + (e.getAttribute('aria-label') || '')).trim().toLowerCase();
            return t.length < 40 && (t.indexOf('tambahkan foto') > -1 || t.indexOf('tambah foto') > -1 || t.indexOf('add photo') > -1) && vis(e);
          });
          el = cands.filter(function(e) {
            return !cands.some(function(o) { return o !== e && e.contains(o); });
          })[0] || null;
        }
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        var r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })();`;
    }

    function logPhoto(accName, msg) {
      const box = document.getElementById('photo-report');
      if (!box) return;
      const bar = document.getElementById('photo-report-bar');
      if (bar) bar.classList.remove('hidden');
      const row = document.createElement('div');
      row.textContent = accName === null || msg.startsWith('[photo-diag v1] ') ? msg : `${accName}: ${msg}`;
      box.appendChild(row);
      while (box.children.length > 300) box.removeChild(box.firstChild);
      if (!box.__raf) box.__raf = requestAnimationFrame(() => { box.__raf = 0; box.scrollTop = box.scrollHeight; });
    }

    async function copyPhotoReport() {
      const box = document.getElementById('photo-report');
      const btn = document.getElementById('copy-photo-report-btn');
      if (!box) return;
      const lines = Array.from(box.children).map(el => el.textContent).join('\n').trim();
      if (!lines) return;
      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(lines);
          ok = true;
        }
      } catch (e) {}
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = lines;
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          ta.remove();
        } catch (e) {}
      }
      if (btn && ok) {
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i> Tersalin!';
        setTimeout(() => { btn.innerHTML = prev; }, 1600);
      }
    }

    function resolvePhotoTarget(resolve, doc, report, count) {
      const c = count === undefined ? 1 : count;
      // R-45.4 fix 2 (divergensi resolver/probe): kriteria kegunaan identik
      // usablePhotoInput, ditulis self-contained karena fungsi ini disuntikkan
      // berdiri sendiri ke skrip halaman dan harness tes.
      const usableLike = (input, requested = c) => {
        if (input.type !== 'file' || input.matches(':disabled') || (!input.multiple && requested > 1)) return false;
        const acc = String(input.accept || '').trim();
        return !acc || acc.split(',').some(v => /^(image\/|\.(?:jpe?g|png|webp|gif|bmp)$)/i.test(v.trim()));
      };
      const summarize = input => ({ multiple: !!input.multiple, disabled: !!input.disabled, accept: String(input.accept || '').slice(0, 32), filesLen: input.files ? input.files.length : -1 });
      const upload = resolve('unggah');
      if (upload.photoDialog && !upload.el && !upload.ambiguous) {
        if (report) report.reason = 'photo-dialog-upload-control-not-found';
        return null;
      }
      const add = upload.el ? null : resolve('addphoto');
      if (upload.ambiguous || add?.ambiguous) {
        if (report) {
          report.stage = 'ambiguous';
          report.reason = 'photo-target-ambiguous';
        }
        return null;
      }
      const control = upload.el || add?.el;
      if (!control) {
        if (report) report.stage = 'control';
        return null;
      }
      // Area: pembungkus ketat bila ada; bila tidak, lingkup form/dialog tempat
      // kontrol berada (struktur dialog Facebook asli tidak memakai fieldset/group).
      let area = control.closest('[data-marketplace-photo-area], fieldset, [role="group"]');
      let scopedByDialog = false;
      if (!area) {
        area = control.closest('[role="dialog"], form') || control.parentElement;
        scopedByDialog = true;
        if (report) report.stage = 'area-relaxed';
      } else if (report) report.stage = 'none';
      if (!area) return null;
      if (!scopedByDialog && !area.hasAttribute('data-marketplace-photo-area')) {
        const label = area.getAttribute('aria-label') || area.querySelector(':scope > legend')?.textContent || '';
        if (!/^(?:foto|photos?|tambahkan foto|unggah foto|add photos?|upload photos?)$/i.test(label.trim())) {
          if (report) report.stage = 'label';
          return null;
        }
      }
      const label = control.closest('label');
      const inputs = new Set();
      if (label?.control?.type === 'file') inputs.add(label.control);
      if (control.type === 'file') inputs.add(control);
      control.querySelectorAll('input[type="file"]').forEach(input => inputs.add(input));
      for (const id of (control.getAttribute('aria-controls') || '').split(/\s+/)) {
        const input = id && doc.getElementById(id);
        if (input?.type === 'file') inputs.add(input);
      }
      const explicitlyLinked = new Set(inputs);
      // Jalur warisan: bila tidak ada input di subtree kontrol, telusuri 6 tingkat
      // leluhur (backup/index.html:1910-1920) dan kumpulkan input di tiap tingkat.
      if (!inputs.size) {
        let parent = control.parentElement;
        for (let depth = 0; depth < 6 && parent; depth++, parent = parent.parentElement) {
          if (parent.querySelectorAll) parent.querySelectorAll('input[type="file"]').forEach(input => inputs.add(input));
          if (inputs.size || (upload.photoDialog && parent === control.closest('dialog, [role="dialog"]'))) break;
        }
      }
      // R-45.3-T2 (akar masalah `photo-input-not-found`): Facebook memasang input
      // berkas komposer di tingkat HALAMAN (portal) — di luar [role=dialog] dan di
      // luar cakupan kontrol. Jalur sempit di atas melihat 0 padahal census 1.
      // Kaitan portal HANYA bila area longgar (dialog/form fallback) dan kandidat
      // memenuhi kriteria ketat berikut (allowlist konteks yang didiskualifikasikan):
      //  - type=file, terhubung, tidak disabled;
      //  - accept kosong atau cocok gambar (image/* / .jpg/.png/.webp/.gif/.bmp) —
      //    accept non-gambar (mis. PDF) didiskualifikasikan;
      //  - id/name TIDAK menyerupai avatar/profil/cover (uploader tidak relevan);
      //  - bila input berada dalam <form> yang TIDAK memuat kontrol: form tidak
      //    berisi input password dan id/namanya tidak menyerupai login/cari
      //    (form login/penelusuran didiskualifikasikan);
      //  - bila input berada dalam [role=dialog] lain yang tidak memuat kontrol
      //    (atau kontrol tidak ber-dialog), diskualifikasi.
      // Tidak pernah memilih input hanya karena satu-satunya di halaman: bila >1
      // kandidat lolos, semua dimasukkan → ambigu (fail-close), bukan pilihan diam-diam.
      let viaPortal = false;
      if (!inputs.size && scopedByDialog && !upload.photoDialog) {
        const controlDialog = control.closest ? control.closest('[role="dialog"]') : null;
        const plausible = [];
        const census = doc && doc.querySelectorAll ? Array.from(doc.querySelectorAll('input[type="file"]')) : [];
        for (const input of census) {
          if (inputs.has(input)) continue;
          if (input.type !== 'file' || !input.isConnected || input.matches(':disabled')) continue;
          const accept = String(input.accept || '').trim();
          if (accept && !accept.split(',').some(value => /^(image\/|\.(?:jpe?g|png|webp|gif|bmp)$)/i.test(value.trim()))) continue;
          const ident = `${input.id || ''} ${input.name || ''}`;
          if (/avatar|profil|profile|cover|sampul/i.test(ident)) continue;
          const form = input.closest ? input.closest('form') : null;
          if (form && !control.contains(form) && !form.contains(control) &&
              ((form.querySelector && form.querySelector('input[type="password"]')) ||
               /login|masuk|search|cari/i.test(`${form.id || ''} ${form.name || ''}`))) continue;
          const dialog = input.closest ? input.closest('[role="dialog"]') : null;
          if (dialog && (!controlDialog || dialog !== controlDialog && !controlDialog.contains(dialog))) continue;
          plausible.push(input);
        }
        if (plausible.length) {
          // Kandidat portal memakai kriteria kegunaan yang sama dengan
          // probe/persiapan, kecuali input !multiple: input komposer FB asli
          // memang satu-berkas (log 2026-12-25: satu kandidat portal
          // multiple=false, accept kosong, filesLen=0 untuk 5 foto), jadi
          // menolaknya membuat unggahan tidak pernah mulai. Input seperti itu
          // dipakai jalur sequential (satu foto per kiriman, sama seperti
          // input !multiple yang terhubung eksplisit). Input yang sudah
          // berisi berkas tetap ditolak; fail-close ambigu untuk >1 kandidat
          // absah TETAP UTUH; bila SATU-SATUNYA kandidat terdiskualifikasi
          // karena kegunaan, laporkan alasan khusus 'photo-input-not-usable'.
          const kept = plausible.filter(input => !(input.files && input.files.length) && usableLike(input, 1));
          if (!kept.length) {
            if (report) {
              report.reason = 'photo-input-not-usable';
              report.fail = { where: 'resolve-portal-candidates', count: c, candidates: plausible.map(summarize) };
            }
            return null;
          }
          for (const input of kept) inputs.add(input);
          viaPortal = true;
        }
      }
      const single = c > 1 && inputs.size === 1 && [...inputs].every(input =>
        (explicitlyLinked.has(input) || viaPortal) && !input.multiple && usableLike(input, 1));
      return { control, kind: upload.el ? 'unggah' : 'addphoto', area, inputs: [...inputs], viaPortal, single,
        photoDialog: !!upload.photoDialog };
    }

    function usablePhotoInput(input, count) {
      if (input.type !== 'file' || input.matches(':disabled') || (!input.multiple && count > 1)) return false;
      const accept = input.accept.trim();
      return !accept || accept.split(',').some(value => /^(image\/|\.(?:jpe?g|png|webp|gif|bmp)$)/i.test(value.trim()));
    }

    // Titik klik kontrol foto: resolver ketat dulu, lalu pencarian teks
    // longgar cara main (buildLegacyCenterScript, tanpa uji elementFromPoint
    // yang bisa menolak titik tengah yang tertutup overlay/ikon).
    async function photoClickPoint(wv, kind) {
      return await safeExec(wv, buildCenterScript(kind), 8000) ||
        await safeExec(wv, buildLegacyCenterScript(kind), 8000);
    }

    function photoPreviewSnapshot(state, resolve, targetFor) {
      if (!state) return null;
      let { area, control } = state;
      if (!area.isConnected || !control.isConnected) {
        // Area/kontrol diganti FB (mis. halaman Pratinjau): jangan null
        // selamanya, hitung gambar blob/data se-dokumen saja.
        const live = resolve && state.scope?.isConnected ? targetFor(resolve, document, {}, 1) : null;
        if (live && live.inputs.length <= 1 && live.kind === state.kind &&
            state.scope.contains(live.area) && state.scope.contains(live.control)) {
          ({ area, control } = live);
        } else {
          area = { querySelectorAll: () => [] };
          control = { contains: () => false };
        }
      }
      const sources = new Set();
      // Pratinjau bisa muncul di luar area kontrol (ubin foto saudara area);
      // cara main menghitung gambar blob/data se-dokumen. Baseline memakai
      // hitungan yang sama, jadi hanya pratinjau baru yang terhitung.
      // Setelah Simpan di Pratinjau, ubin foto di form memakai URL https
      // (scontent) di luar area kontrol: hitung juga gambar dokumen yang
      // cukup besar untuk jadi ubin foto. Baseline cara yang sama.
      const docImgs = typeof document.querySelectorAll === 'function'
        ? Array.from(document.querySelectorAll('img')).filter(img => {
            if (/^(blob:|data:image)/.test(img.currentSrc || img.getAttribute('src') || '')) return true;
            try {
              const r = img.getBoundingClientRect();
              return r.width >= 40 && r.height >= 40;
            } catch (e) { return false; }
          })
        : [];
      for (const img of [...area.querySelectorAll('img'), ...docImgs]) {
        const src = img.currentSrc || img.getAttribute('src');
        // A photo tile can replace the contents of the add-photo control.
        if (control.contains(img) && !src?.startsWith('blob:')) continue;
        if (!src || !img.complete || img.naturalWidth <= 0 || !img.getClientRects().length) continue;
        if (getComputedStyle(img).visibility !== 'visible') continue;
        sources.add(src);
      }
      return sources;
    }

    function marketplacePhotoStatus(state, now, resolve, targetFor) {
      if (!state || state.phase === 'prepared') return 'NEED_PHOTOS';
      if (state.phase === 'verified') return 'PHOTO_VERIFIED';
      if (state.phase === 'failed') return 'PHOTO_FAILED';
      if (state.phase === 'sequential') return 'WAITING_UPLOAD';
      const current = photoPreviewSnapshot(state, resolve, targetFor);
      const count = current ? [...current].filter(src => !state.baseline.has(src)).length : -1;
      state.previewNew = count;
      if (count === state.expected) {
        state.completeSince ??= now;
        if (now - state.completeSince >= 3000) {
          state.phase = 'verified';
          return 'PHOTO_VERIFIED';
        }
      } else {
        state.completeSince = null;
      }
      if (now - state.started >= 25000) {
        // Rantai fallback: percobaan #1 (klik) -> #2 (isi input langsung) -> #3 (drag&drop).
        // Kiriman CDP yang tidak diketahui (via 'cdp') tidak boleh memicu fallback atau replay.
        const advance = next => {
          state.phase = next;
          state.started = now;
          state.completeSince = null;
        };
        if (state.photoDialog) {
          state.phase = 'failed';
          return 'PHOTO_FAILED';
        }
        if (state.phase === 'armed') {
          advance('assign2');
          return 'PHOTO_RETRY_2';
        }
        if (state.phase === 'sent' && state.via !== 'cdp') {
          advance('assign2');
          return 'PHOTO_RETRY_2';
        }
        if (state.phase === 'sent2') {
          advance('drop3');
          return 'PHOTO_RETRY_3';
        }
        state.phase = 'failed';
        return 'PHOTO_FAILED';
      }
      if (state.phase === 'assign2') return 'PHOTO_RETRY_2';
      if (state.phase === 'drop3') return 'PHOTO_RETRY_3';
      return 'WAITING_UPLOAD';
    }

    function buildPhotoCdpPrepareScript(count) {
      return '(' + function (resolve, targetFor, usable, snapshot, count) {
        // R-45.4-T1 audit: setiap penolakan menulis kode alasan ke side-channel;
        // skrip tetap mengembalikan null persis seperti sebelumnya (perilaku tidak berubah).
        window.__smPrepareLast = null;
        document.querySelectorAll('[data-sm-photo-target]').forEach(el => el.removeAttribute('data-sm-photo-target'));
        // R-45.4: resolver kini menerima report + count agar alasan penolakan
        // khusus (mis. photo-input-not-usable) tersedia di side-channel.
        const rr = {};
        const target = targetFor(resolve, document, rr, count);
        if (!target) { window.__smPrepareLast = rr.reason || 'no-target'; return null; }
        if (target.inputs.length > 1) { window.__smPrepareLast = 'inputs-ambiguous'; return null; }
        const scope = target.control.closest('form,[role="dialog"]') ||
          (target.photoDialog ? target.control.closest('dialog') : null);
        const state = window.__marketplacePhoto ||= { ...target,
          scope: scope || target.area?.parentElement || target.area, expected: count, phase: 'prepared' };
        if (state.phase !== 'prepared' || state.area !== target.area || state.control !== target.control) { window.__smPrepareLast = 'state-mismatch(stale-DOM-atau-fase-asing)'; return null; }
        state.baseline ??= snapshot(state);
        if (!state.baseline) { window.__smPrepareLast = 'baseline-missing'; return null; }
        if (state.baseline.size) { window.__smPrepareLast = 'baseline-nonempty(size=' + state.baseline.size + ')'; return null; }
        const input = target.inputs[0];
        if (input && (input.files.length || !usable(input, target.single ? 1 : count))) { window.__smPrepareLast = 'input-unusable(files=' + input.files.length + ',multiple=' + !!input.multiple + ',disabled=' + !!input.disabled + ',count=' + count + ')'; return null; }
        const directReason = count !== 1 ? 'count' : !scope?.isConnected ? 'no-live-form-dialog' :
          !input ? 'no-associated-input' : !input.isConnected ? 'input-detached' : 'eligible';
        const plan = { kind: target.kind, directReason, portal: Boolean(target.viaPortal), scope: Boolean(scope?.isConnected), input: Boolean(input?.isConnected) };
        if (directReason === 'eligible') return { ...plan, direct: true };
        if (target.single) return { ...plan, single: true };
        if (input?.isConnected) input.setAttribute('data-sm-photo-target', '1');
        return { ...plan, cdp: plan.input };
      }.toString() + ')(' + [marketplaceControl, resolvePhotoTarget, usablePhotoInput, photoPreviewSnapshot, count].join(',') + ')';
    }

    function buildPhotoSingleStepScript(index, mark) {
      return '(' + function (resolve, targetFor, usable, snapshot, index, mark) {
        const state = window.__marketplacePhoto;
        if (state?.phase !== 'sequential' || document.querySelector('input[type="password"]')) return false;
        const live = targetFor(resolve, document, {}, state.expected);
        if (!live || live.kind !== state.kind || !live.single ||
            !state.scope?.isConnected || !state.scope.contains(live.area) || !state.scope.contains(live.control)) return false;
        const current = snapshot(live);
        const prior = state.singlePreviews;
        if (!current || [...prior].some(src => !current.has(src))) return false;
        if (!mark) {
          if (current.size !== index + 1) {
            state.completeSince = null;
            return current.size === index ? null : false;
          }
          const added = [...current].find(src => !prior.has(src));
          if (added !== state.pendingPreview) {
            state.pendingPreview = added;
            state.completeSince = Date.now();
          }
          state.completeSince ??= Date.now();
          if (Date.now() - state.completeSince < 3000) return null;
          state.singlePreviews = current;
          return true;
        }
        const input = live.inputs[0];
        if (current.size !== index || !input.isConnected || input.files.length || !usable(input, 1)) return false;
        document.querySelectorAll('[data-sm-photo-target]').forEach(el => el.removeAttribute('data-sm-photo-target'));
        input.setAttribute('data-sm-photo-target', '1');
        state.completeSince = null;
        return true;
      }.toString() + ')(' + [marketplaceControl, resolvePhotoTarget, usablePhotoInput, photoPreviewSnapshot, index, mark].join(',') + ')';
    }

    async function uploadMarketplacePhotosSequentially(wv, photos) {
      const began = await safeExec(wv, `(() => {
        const state = window.__marketplacePhoto;
        if (state?.phase !== 'prepared' || !state.scope?.isConnected) return false;
        Object.assign(state, { phase: 'sequential', via: 'cdp', singlePreviews: state.baseline });
        return true;
      })()`, 4000);
      if (began !== true) return false;
      let verified = false;
      try {
        for (let index = 0; index < photos.length; index++) {
          if (await safeExec(wv, buildPhotoSingleStepScript(index, true), 4000) !== true) return false;
          const result = await uploadPhotosViaCdp(wv, [photos[index]]);
          if (!result?.ok || result.count !== 1) return false;
          const deadline = Date.now() + 25000;
          let observed;
          do {
            observed = await safeExec(wv, buildPhotoSingleStepScript(index, false), 4000);
            if (observed !== null) break;
            await sleep(250);
          } while (Date.now() < deadline);
          if (observed !== true) return false;
        }
        verified = await safeExec(wv, `(() => {
          const state = window.__marketplacePhoto;
          if (state?.phase !== 'sequential' || state.singlePreviews.size !== state.expected) return false;
          state.phase = 'verified';
          return true;
        })()`, 4000) === true;
        return verified;
      } finally {
        await safeExec(wv, `(() => {
          const state = window.__marketplacePhoto;
          if (state?.phase === 'sequential') state.phase = 'failed';
          document.querySelectorAll('[data-sm-photo-target]').forEach(el => el.removeAttribute('data-sm-photo-target'));
          return true;
        })()`, 4000);
      }
    }

    function buildPhotoInjectScript(photos) {
      return '(' + function (photos, usable) {
        const state = window.__marketplacePhoto;
        if (state?.phase !== 'prepared') return false;
        // Jalur satu-satu: area/kontrol bisa diganti FB setelah pratinjau
        // pertama masuk; interceptor tetap valid tanpa keduanya.
        if (!(state.legacyTotal > 1) && (!state.area.isConnected || !state.control.isConnected)) return false;
        const files = photos.map(photo => new File([
          Uint8Array.from(atob(photo.data.split(',')[1]), char => char.charCodeAt(0))
        ], photo.name, { type: photo.type || (String(photo.data).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg' }));
        state.phase = 'armed';
        state.started = Date.now();
        // Cara branch main: assign semua File lewat DataTransfer (tanpa cek
        // multiple), event input/change, lalu fallback React onChange.
        const assignFiles = input => {
          const transfer = new DataTransfer();
          for (const file of files) transfer.items.add(file);
          input.files = transfer.files;
          state.phase = 'sent';
          state.started = Date.now();
          state.assignedFileCount = input.files.length;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          try {
            const key = Object.keys(input).find(name => name.indexOf('__reactProps') === 0);
            if (key && input[key] && typeof input[key].onChange === 'function') {
              input[key].onChange({
                target: input, currentTarget: input, type: 'change',
                persist: function () {}, preventDefault: function () {}, stopPropagation: function () {},
                nativeEvent: new Event('change')
              });
            }
          } catch (e) {}
        };
        state.assignFiles = assignFiles;
        // Interceptor persisten seperti main: klik "Tambahkan foto" bisa
        // membuka dialog "Unggah foto" dulu; input file yang akhirnya
        // diklik Facebook (kapan pun selama armed) dicegat dan diisi,
        // dialog file Windows tidak muncul.
        window.__smPendingPhoto = state;
        if (!window.__smFileClickPatched && typeof HTMLInputElement !== 'undefined' &&
            typeof document.addEventListener === 'function') {
          window.__smFileClickPatched = true;
          const prototype = HTMLInputElement.prototype;
          const origClick = prototype.click;
          prototype.click = function (...args) {
            const pending = window.__smPendingPhoto;
            if (this.type === 'file' && pending && pending.phase === 'armed' &&
                window.__marketplacePhoto === pending && !this.files.length) {
              window.__smPendingPhoto = null;
              try { pending.assignFiles(this); } catch (e) { pending.phase = 'failed'; }
              return;
            }
            return origClick.apply(this, args);
          };
          document.addEventListener('click', function (event) {
            const pending = window.__smPendingPhoto;
            if (!pending || pending.phase !== 'armed' || window.__marketplacePhoto !== pending) return;
            const target = event.target;
            let input = null;
            if (target && target.tagName === 'INPUT' && target.type === 'file') input = target;
            else if (target && target.closest) {
              const label = target.closest('label');
              if (label && label.control && label.control.type === 'file') input = label.control;
            }
            if (input && !input.files.length) {
              event.preventDefault();
              event.stopPropagation();
              window.__smPendingPhoto = null;
              try { pending.assignFiles(input); } catch (e) { pending.phase = 'failed'; }
            }
          }, true);
        }
        state.control.addEventListener('click', function intercept(event) {
          if (!event.isTrusted || state.phase !== 'armed' || window.__marketplacePhoto !== state) return;
          state.control.removeEventListener('click', intercept, true);
          const label = state.control.closest('label');
          if (label?.control?.type === 'file' && !label.control.files.length) {
            event.preventDefault();
            window.__smPendingPhoto = null;
            try { assignFiles(label.control); } catch (e) { state.phase = 'failed'; }
          }
          // Tanpa label: biarkan klik asli membuka dialog/input FB;
          // interceptor persisten di atas yang mengisi input-nya.
        }, { capture: true });
        return true;
      }.toString() + ')(' + JSON.stringify(photos) + ',' + usablePhotoInput.toString() + ')';
    }

    // Fallback #2: isi file langsung ke input milik resolvePhotoTarget (state.inputs),
    // seperti attempt===2 pada referensi lama: DataTransfer + Event 'input'/'change'.
    // Identitas ketat: hanya satu input terkait; ambigu gagal-close dan lanjut ke #3.
    function buildPhotoAssignScript(photos, direct = false) {
      return '(' + function (photos, usable, resolve, targetFor, snapshot, direct) {
        const state = window.__marketplacePhoto;
        if (!state || state.phase !== (direct ? 'prepared' : 'assign2') || !state.area.isConnected || !state.control.isConnected) return false;
        if (direct) {
          const live = targetFor(resolve, document, {}, 1);
          if (photos.length !== 1 || state.expected !== 1 || !state.scope?.isConnected ||
              !live || live.area !== state.area || live.control !== state.control ||
              live.control.closest('form,[role="dialog"]') !== state.scope || live.inputs.length !== 1 ||
              live.inputs[0] !== state.inputs[0] || !live.inputs[0].isConnected ||
              !usable(live.inputs[0], 1) || live.inputs[0].files.length || snapshot(state)?.size !== 0) return false;
          // Lock before touching the input. A timeout or partial dispatch must not trigger replay.
          Object.assign(state, { phase: 'sent-direct', via: 'direct', started: Date.now(), completeSince: null });
        }
        try {
          if (state.inputs.length !== 1) {
            state.phase = 'drop3';
            state.started = Date.now();
            state.completeSince = null;
            return false;
          }
          const input = state.inputs[0];
          if (!input || !input.isConnected || !usable(input, 1)) {
            state.phase = 'drop3';
            state.started = Date.now();
            state.completeSince = null;
            return false;
          }
          const current = input.files;
          const identical = current && current.length === photos.length &&
            Array.from(current).every((file, index) => file && file.name === photos[index].name);
          if (!identical) {
            const transfer = new DataTransfer();
            for (const photo of photos) {
              transfer.items.add(new File([
                Uint8Array.from(atob(photo.data.split(',')[1]), char => char.charCodeAt(0))
              ], photo.name, { type: photo.type || (String(photo.data).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg' }));
            }
            input.files = transfer.files;
            state.assignedFileCount = input.files.length;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (!direct) state.phase = 'sent2';
          state.started = Date.now();
          state.completeSince = null;
          return true;
        } catch (error) {
          if (direct) return true; // Observe only after assignment may have started.
          state.phase = 'drop3';
          state.started = Date.now();
          state.completeSince = null;
          return false;
        }
      }.toString() + ')(' + [JSON.stringify(photos), usablePhotoInput, marketplaceControl, resolvePhotoTarget, photoPreviewSnapshot, direct].join(',') + ')';
    }

    // Fallback #3: drop DataTransfer ke area kontrol (attempt>=3 pada referensi lama:
    // dragenter/dragover/drop). Hanya berjalan bila #2 gagal; tidak pernah mengulang kiriman.
    function buildPhotoDropScript(photos) {
      return '(' + function (photos) {
        const state = window.__marketplacePhoto;
        if (!state || state.phase !== 'drop3') return false;
        try {
          const transfer = new DataTransfer();
          for (const photo of photos) {
            transfer.items.add(new File([
              Uint8Array.from(atob(photo.data.split(',')[1]), char => char.charCodeAt(0))
            ], photo.name, { type: photo.type || (String(photo.data).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg' }));
          }
          const zone = (state.control.isConnected && state.control) || (state.area.isConnected && state.area);
          if (!zone) {
            state.phase = 'failed';
            return false;
          }
          ['dragenter', 'dragover', 'drop'].forEach(type => {
            zone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
          });
          state.phase = 'sent3';
          state.started = Date.now();
          state.completeSince = null;
          return true;
        } catch (error) {
          state.phase = 'failed';
          return false;
        }
      }.toString() + ')(' + JSON.stringify(photos) + ')';
    }

    // R-45: probe kesiapan area foto TANPA mengubah state (baca-saja).
    // Memberi alasan terkategori bila area foto belum siap, sebelum start dilakukan sekali.
    // Ringkasan terbatas & sanitasi: hanya atribut struktural, tanpa data pengguna.
    function buildPhotoReadinessProbeScript(count) {
      return '(' + function (resolve, targetFor, usable, count) {
        const state = window.__marketplacePhoto;
        // R-45.3 audit: ID input stabil antar-probe (ekspando, tanpa data pengguna).
        const reg = window.__smProbeReg || (window.__smProbeReg = { seq: 0 });
        const usableSafe = input => { try { return !!usable(input, count); } catch (e) { return false; } };
        // R-45.3-T2b: rujukan elemen hidup disimpan paralel; rekonsiliasi assoc
        // membandingkan elemen hidup (bukan ringkasan) agar identitas cocok.
        // Ringkasan tetap data polos — rujukan hidup tidak keluar dari skrip.
        const censusEls = [];
        const census = Array.from(document.querySelectorAll('input[type="file"]')).map(input => {
          censusEls.push(input);
          const rect = typeof input.getBoundingClientRect === 'function' ? input.getBoundingClientRect() : null;
          let parent = input.parentElement, ancDepth = 0;
          while (parent && ancDepth < 6) { ancDepth++; parent = parent.parentElement; }
          if (!input.__smProbeId) input.__smProbeId = 'smi' + (++reg.seq);
          let filesLen = -1;
          try { filesLen = input.files ? input.files.length : -1; } catch (e) {}
          return {
            id: input.__smProbeId,
            accept: input.accept || '', multiple: !!input.multiple, disabled: !!input.disabled,
            type: input.type || 'file', visible: input.getClientRects ? input.getClientRects().length > 0 : false,
            rect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null,
            connected: input.isConnected, parentTag: input.parentElement ? input.parentElement.tagName : null,
            ancDepth, filesLen, usable: usableSafe(input), assoc: null
          };
        });
        const report = {
          reason: 'ready', statePhase: state ? state.phase : null, inputCount: census.length, inputs: census,
          stage: null, dialog: false, form: false, bestText: null, control: null
        };
        if (state && state.phase && state.phase !== 'prepared') return report; // sudah ada percobaan berjalan
        // Diagnostik konteks terbatas: dialog/form terdekat dari input pertama, dan
        // teks kontrol "foto" terbaik (maks 24 karakter) untuk membandingkan allowlist.
        const firstInput = typeof document.querySelector === 'function' ? document.querySelector('input[type="file"]') : null;
        if (firstInput && typeof firstInput.closest === 'function') {
          const dialog = firstInput.closest('[role="dialog"]');
          report.dialog = !!dialog;
          report.form = !!firstInput.closest('form');
          if (dialog && typeof dialog.querySelectorAll === 'function') {
            const btns = dialog.querySelectorAll('div, span, label, button, [role="button"]');
            const probeWords = /tambahkan foto|tambah foto|add photo|unggah foto|upload photo|foto & video|foto dan video|add photo & video/i;
            for (const btn of btns) {
              const t = String(btn.innerText || btn.textContent || '').trim();
              if (t && probeWords.test(t)) { report.bestText = t.slice(0, 24); break; }
            }
          }
        }
        // R-45.3 audit: ringkasan kontrol terbatas (tag/role/teks <=32, tanpa HTML).
        const controlSummary = kind => {
          let r;
          try { r = resolve(kind); } catch (e) { return { kind, found: false, probeError: true }; }
          if (!r || !r.el) return { kind, found: false, ambiguous: !!(r && r.ambiguous) };
          const el = r.el;
          let rect = null, hidden = false;
          try {
            rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
            const style = getComputedStyle(el);
            hidden = !!style && style.visibility !== 'visible';
          } catch (e) {}
          let role = null, disabled = false;
          try { role = el.getAttribute ? (el.getAttribute('role') || null) : null; } catch (e) {}
          try { disabled = el.matches ? !!el.matches(':disabled') : !!el.disabled; } catch (e) {}
          let text = null;
          try {
            text = String(el.innerText ?? el.textContent ?? el.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 32) || null;
          } catch (e) {}
          return {
            kind, found: true, ambiguous: !!r.ambiguous, tag: el.tagName || null, role, text,
            visible: !!(rect && rect.width > 0 && rect.height > 0 && !hidden), disabled
          };
        };
        report.control = { unggah: controlSummary('unggah'), addphoto: controlSummary('addphoto') };
        let target = null;
        const resolverReport = {};
        try { target = targetFor(resolve, document, resolverReport, count); } catch (e) { report.reason = 'marketplace-form-not-ready'; return report; }
        report.stage = resolverReport.stage || null;
        const popupUpload = resolve('unggah');
        if (popupUpload.photoDialog) report.dialog = true;
        if (!target) {
          // R-45.4: alasan khusus dari resolver (mis. photo-input-not-usable)
          // diutamakan di atas label generik.
          if (resolverReport.reason) {
            report.reason = resolverReport.reason;
            if (resolverReport.fail) report.fail = resolverReport.fail;
            return report;
          }
          report.reason = (resolve('unggah').ambiguous || resolve('addphoto').ambiguous) ? 'photo-target-ambiguous' : 'photo-section-not-found';
          return report;
        }
        report.stage = resolverReport.stage || 'none';
        // R-45.3 audit: replikasi baca-saja jalur asosiasi resolvePhotoTarget per kandidat
        // (mengapa input masuk/keluar cakupan; tidak mengubah resolusi).
        const control = target.control;
        const ariaIds = String(control.getAttribute ? (control.getAttribute('aria-controls') || '') : '').split(/\s+/).filter(Boolean);
        let labelOfControl = null;
        try { labelOfControl = control.closest ? control.closest('label') : null; } catch (e) {}
        const ancestors = [];
        let anc = control.parentElement;
        for (let depth = 0; anc && depth < 6; depth++, anc = anc.parentElement) ancestors.push(anc);
        for (let ci = 0; ci < censusEls.length; ci++) {
          const live = censusEls[ci];
          let why = 'outside-scope';
          try {
            if (control.contains && control.contains(live)) why = 'control-subtree';
            else if (labelOfControl && labelOfControl.control === live) why = 'label-control';
            else if (ariaIds.length && live.id && ariaIds.includes(live.id)) why = 'aria-controls';
            else if (ancestors.some(a => a.querySelectorAll && Array.from(a.querySelectorAll('input[type="file"]')).includes(live))) why = 'ancestor';
            else if (target.viaPortal && Array.isArray(target.inputs) && target.inputs.includes(live)) why = 'portal';
          } catch (e) { why = 'probe-error'; }
          census[ci].assoc = why;
        }
        if (target.inputs.length > 1) { report.reason = 'photo-target-ambiguous'; return report; }
        if (target.inputs.length === 0) {
          report.kind = target.kind;
          if (!(popupUpload.photoDialog && target.kind === 'unggah')) report.reason = 'photo-input-not-found';
          return report;
        }
        const input = target.inputs[0];
        // R-45.4-T1 audit: alasan terminal tetap sama, tetapi kini membawa rincian
        // kegagalan terstruktur agar log host dapat membedakan sebabnya (input tak
        // usable / input sudah berisi berkas / baseline state R-44 tidak kosong).
        // R-45.4 fix 1: alasan khusus, bukan lagi label generik.
        if (!input.isConnected || !usable(input, target.single ? 1 : count) || (input.files && input.files.length)) {
          report.reason = 'photo-input-not-usable';
          report.fail = { where: 'probe-target-input', unusable: !usable(input, count), hasFiles: !!(input.files && input.files.length), multiple: !!input.multiple, disabled: !!input.disabled, accept: String(input.accept || '').slice(0, 64), filesLen: input.files ? input.files.length : -1, count };
          return report;
        }
        if (state && state.baseline && state.baseline.size) {
          report.reason = 'photo-state-stale';
          report.fail = { where: 'probe-state-baseline', baselineSize: state.baseline.size, statePhase: state.phase || null, via: state.via || null, expected: state.expected === undefined ? null : state.expected };
          return report;
        }
        return report;
      }.toString() + ')(' + [marketplaceControl, resolvePhotoTarget, usablePhotoInput, JSON.stringify(count)].join(',') + ')';
    }

    // R-45.4 fix 3: reset bersih state mesin foto — SNIPPET YANG SAMA dipakai
    // awal percobaan (postOneListing) dan pemulihan state basi di sini. Hanya
    // menghapus state mesin + penanda target; tidak menyentuh sesi/kuki.
    function buildMarketplacePhotoResetScript() {
      return "window.__marketplacePhoto = null; window.__smPendingPhoto = null; window.__smPhotoTarget = null; window.__photoFallbackSnapshot = null; window.__smPrepareLast = null; window.__smStartReason = null; true";
    }

    // R-45: tunggu area foto benar-benar siap (batas 20s x mult), lalu mulai unggah SEKALI.
    // Tidak pernah memanggil start dua kali; state machine R-44 dan anti-duplikat tetap utuh.
    // R-45.3 audit: logging siklus hidup interaksi tambah-foto, terbatas & tanpa data pengguna
    // (kontrol ditemukan/tidak, jumlah input sebelum/sesudah klik, dialog, input baru,
    // transisi kegunaan input, alasan asosiasi per kandidat). Tanpa cookie/kredensial/HTML.
    async function ensureMarketplacePhotoReadiness(wv, photos, sp, log) {
      const deadline = Date.now() + 20000 * Math.max(1, sp.mult);
      let lastReason = null;
      const clickedControls = new Set();
      let lastSig = null;
      let lastInfo = null;
      let clickCount = null;
      const matchedControl = info => {
        const ctl = info && info.control ? info.control : {};
        return ctl.unggah && ctl.unggah.found ? ctl.unggah
          : (ctl.addphoto && ctl.addphoto.found ? ctl.addphoto : null);
      };
      const diagSig = info => {
        if (!info) return 'null';
        const ins = (info.inputs || []).slice(0, 8);
        const m = matchedControl(info);
        return JSON.stringify([
          info.reason, info.kind || null, info.dialog ? 1 : 0, info.form ? 1 : 0, info.inputCount,
          ins.map(i => i.id || '?').join(','),
          ins.map(i => (i.usable ? 'U' : 'u')).join(''),
          ins.map(i => String(i.assoc || '?').slice(0, 4)).join(','),
          m ? `${m.kind}${m.ambiguous ? '!' : ''}/${m.tag || '?'}${m.visible ? '' : '(sembunyi)'}${m.disabled ? '(disabled)' : ''}:"${m.text || ''}"` : 'none'
        ]);
      };
      const diagDetail = (prev, cur) => {
        const before = prev ? prev.inputs || [] : [];
        const after = cur.inputs || [];
        const prevIds = new Set(before.map(i => i.id || '?'));
        const fresh = after.filter(i => !prevIds.has(i.id || '?')).length;
        const transitions = after.map(i => {
          const was = before.find(b => (b.id || '?') === (i.id || '?'));
          if (!was) return null;
          if (!!was.usable !== !!i.usable) return `${i.id || '?'}:guna=${i.usable ? 1 : 0}`;
          return null;
        }).filter(Boolean).slice(0, 8).join(' ');
        let dialogNote = '';
        if (prev && !prev.dialog && cur.dialog) dialogNote = ' dialog=tampil';
        if (prev && prev.dialog && !cur.dialog) dialogNote = ' dialog=hilang';
        return `jumlah ${prev ? prev.inputCount : '?'}=${cur.inputCount}` +
          `${fresh ? ` +${fresh}input-baru` : ''}${transitions ? `; ${transitions}` : ''}${dialogNote}` +
          `${cur.kind ? ` kind=${cur.kind}` : ''}; alasan=${cur.reason}`;
      };
      const probe = () => safeExec(wv, buildPhotoReadinessProbeScript(photos.length), 8000);
      let info = await probe();
      while (!info) {
        // Halaman belum bisa dieksekusi (navigasi/muat): coba lagi dalam batas waktu
        if (Date.now() >= deadline) return { ok: false, reason: 'marketplace-form-not-ready' };
        await new Promise(r => setTimeout(r, Math.round(1300 * sp.mult)));
        info = await probe();
      }
      // R-45.4 fix 1: alasan terminal kini khusus; label generik tidak lagi
      // dihasilkan probe.
      while (info && info.reason !== 'ready' && info.reason !== 'photo-input-not-usable' && info.reason !== 'photo-state-stale' && Date.now() < deadline) {
        // R-45.3 audit: laporkan transisi diagnostik antar-probe (baca-saja, terbatas).
        const sig = diagSig(info);
        if (lastSig !== null && sig !== lastSig) log(`🔎 Foto: ${diagDetail(lastInfo, info)}`);
        lastSig = sig;
        lastInfo = info;
        if (info.reason !== lastReason) {
          lastReason = info.reason;
          const stage = info.stage ? ` [${info.stage}${info.dialog ? ' dialog' : ''}${info.form ? ' form' : ''}${info.bestText ? ` "${info.bestText}"` : ''}]` : '';
          const m = matchedControl(info);
          const ctlNote = m
            ? ` kontrol=${m.kind}${m.ambiguous ? ' ambig' : ''}/${m.tag || '?'}${m.visible ? '' : ' tersembunyi'}${m.disabled ? ' disabled' : ''} "${m.text || ''}"`
            : ' kontrol=tidak-ditemukan';
          log(`🖼 Foto: ${info.reason}${stage} (input berkas: ${info.inputCount}${ctlNote}) — menunggu area foto siap…`);
        }
        const opener = (info.kind === 'addphoto' || info.kind === 'unggah') && !info.dialog;
        if (info.reason === 'photo-input-not-found' && opener && !clickedControls.has(info.kind)) {
          clickedControls.add(info.kind);
          clickCount = info.inputCount;
          const point = await photoClickPoint(wv, info.kind);
          if (point && realClickWebview(wv, point)) log(`🖱️ Foto: klik tombol tambah foto agar input muncul… (input sebelum klik: ${clickCount})`);
          else log(point ? `⚠️ Foto: klik tombol tambah foto tidak terkirim (input sebelum klik: ${clickCount})` : `⚠️ Foto: posisi klik tombol tambah foto tidak dapat dihitung (input sebelum klik: ${clickCount})`);
        }
        await new Promise(r => setTimeout(r, Math.round(1300 * sp.mult)));
        info = await probe();
      }
      // R-45.4 fix 3: definisi state basi yang TEPAT. Basi (boleh direset):
      //   - fase 'prepared' dengan baseline tidak kosong TANPA via 'cdp'
      //     (tak ada kiriman berjalan pada percobaan ini), atau
      //   - fase terminal percobaan lampau ('failed' / 'verified').
      // BUKAN basi (jangan direset — lindungi unggahan berjalan): fase kirim
      // ('armed'/'sent'/'assign2'/'sent2'/'drop3'/'sent3') atau via 'cdp'.
      const staleEligible = (phase, via) => via !== 'cdp' && via !== 'direct' && (phase == null || phase === 'prepared' || phase === 'failed' || phase === 'verified');
      const recoverStaleState = async evidence => {
        log(`🖼 Foto: reset bersih state R-44 (reset awal percobaan yang sama) — bukti: ${evidence}`);
        await safeExec(wv, buildMarketplacePhotoResetScript(), 8000);
        const after = await probe();
        if (after && after.reason === 'ready' && (!after.statePhase || after.statePhase === 'prepared')) {
          log('🖼 Foto: reset bersih berhasil; lanjut alur kesiapan');
          return after;
        }
        log(`🖼 Foto: reset bersih tetap gagal; alasan=${after ? after.reason : 'null'} statePhase=${after ? after.statePhase : 'null'}${after && after.fail ? ' fail=' + JSON.stringify(after.fail) : ''}`);
        return null;
      };
      // R-45.4-T1 audit: jalur keluar terminal kini dilog (dulu SUNYI — inilah
      // sebab run produksi memperlihatkan alasan generik tanpa satu pun baris
      // 🖼/🔎: probe PERTAMA sudah terminal sehingga putaran while tidak pernah
      // masuk dan logger alasan tidak pernah berjalan). Snapshot penuh Stage A
      // dilog SEBELUM kembali apa pun alasannya.
      if (info && info.reason === 'photo-state-stale') {
        const f = info.fail || {};
        const ins = (info.inputs || []).slice(0, 8).map(i => `${i.id || '?'}(${i.usable ? 'U' : 'u'};${i.assoc || '?'};files=${i.filesLen})`).join(' ');
        log(`🖼 Foto: probe terminal photo-state-stale [stage=${info.stage || 'none'} dialog=${info.dialog ? 1 : 0} form=${info.form ? 1 : 0} statePhase=${info.statePhase || 'null'}] fail=${JSON.stringify(f)} input=${info.inputCount} ${ins}`);
        if (staleEligible(f.statePhase, f.via)) {
          const recovered = await recoverStaleState(`probe-state-baseline baselineSize=${f.baselineSize} statePhase=${f.statePhase} via=${f.via}`);
          if (recovered) info = recovered;
          else return { ok: false, reason: 'photo-state-stale' };
        } else {
          log('🖼 Foto: fase kirim berjalan / via-cdp — TIDAK direset (lindungi unggahan berjalan)');
          return { ok: false, reason: 'photo-state-stale' };
        }
      }
      if (info && info.reason === 'photo-input-not-usable') {
        const f = info.fail ? ' fail=' + JSON.stringify(info.fail) : '';
        const ins = (info.inputs || []).slice(0, 8).map(i => `${i.id || '?'}(${i.usable ? 'U' : 'u'};${i.assoc || '?'};files=${i.filesLen})`).join(' ');
        log(`🖼 Foto: probe terminal photo-input-not-usable [stage=${info.stage || 'none'} dialog=${info.dialog ? 1 : 0} form=${info.form ? 1 : 0} statePhase=${info.statePhase || 'null'}]${f} input=${info.inputCount} ${ins}`);
        return { ok: false, reason: info.reason };
      }
      if (!info || info.reason !== 'ready') return { ok: false, reason: info ? info.reason : 'photo-section-not-found' };
      if (info.statePhase && info.statePhase !== 'prepared') {
        // R-45.4 fix 1 (jalur 4 T1): probe 'ready' tetapi mesin fase R-44 berada
        // di fase lain — laporkan 'photo-state-stale' dengan rincian fase, dan
        // pulihkan bila keadaan itu basi (bukan unggahan berjalan).
        const viaNow = await safeExec(wv, 'window.__marketplacePhoto ? (window.__marketplacePhoto.via || null) : null', 4000);
        log(`🖼 Foto: area siap tetapi state R-44 fase=${info.statePhase} via=${viaNow}`);
        if (staleEligible(info.statePhase, viaNow)) {
          const recovered = await recoverStaleState(`fase=${info.statePhase} via=${viaNow}`);
          if (recovered) info = recovered;
          else return { ok: false, reason: 'photo-state-stale' };
        } else {
          log('🖼 Foto: fase kirim berjalan / via-cdp — TIDAK direset (lindungi unggahan berjalan)');
          return { ok: false, reason: 'photo-state-stale' };
        }
      }
      log('📤 Foto: mulai unggah sekali (persiapan CDP → kirim → klik)');
      if (await startMarketplacePhotoUpload(wv, photos, log)) return { ok: true };
      // R-45.4 fix 1 (jalur 5 T1): start gagal sesaat setelah siap — alasan
      // internal start dibawa lewat side-channel (__smStartReason /
      // __smPrepareLast) ditambah bukti inject/klik; label generik hanya bila
      // alasan sungguhan benar-benar tidak diketahui, dan buktinya tetap dilog.
      const prepareWhy = await safeExec(wv, 'window.__smStartReason || window.__smPrepareLast || null', 4000);
      const recheck = await probe();
      let reason;
      if (prepareWhy) reason = String(prepareWhy);
      else if (recheck && recheck.reason && recheck.reason !== 'ready') reason = recheck.reason;
      else reason = 'photo-upload-not-started';
      log(`📤 Foto: start gagal sesaat setelah siap; alasan=${reason} (bukti: __smStartReason/__smPrepareLast=${prepareWhy ? String(prepareWhy).slice(0, 160) : 'null'} recheck=${recheck ? recheck.reason : 'null'} statePhase=${recheck ? recheck.statePhase : 'null'}${recheck && recheck.fail ? ' fail=' + JSON.stringify(recheck.fail) : ''})`);
      return { ok: false, reason };
    }

    async function startMarketplacePhotoUpload(wv, photos, log) {
      const say = typeof log === 'function' ? log : () => {};
      const safeOrigin = () => {
        try {
          const u = typeof wv.getURL === 'function' ? wv.getURL() : '';
          return u ? String(new URL(u).origin) : '(tanpa url)';
        } catch (e) { return '(url tidak terbaca)'; }
      };
      const safeWcId = () => {
        try { const id = wv && typeof wv.getWebContentsId === 'function' ? wv.getWebContentsId() : null; return Number.isInteger(id) ? id : null; } catch (e) { return null; }
      };
      // R-45.4 fix 1 (jalur 5 T1): alasan internal start disimpan ke side-channel
      // halaman (additif) agar ensureMarketplacePhotoReadiness dapat melaporkan
      // sebab persis, bukan label generik. Tanpa data pengguna.
      let startWhy = null;
      const noteWhy = async why => {
        if (!why) return;
        startWhy = String(why);
        try { await safeExec(wv, 'window.__smStartReason = ' + JSON.stringify(startWhy) + '; true', 4000); } catch (e) {}
      };
      // ===== Stage B: persiapan =====
      let plan = await safeExec(wv, buildPhotoCdpPrepareScript(photos.length), 8000);
      if (!plan) {
        // R-45.4-T1 audit: skrip persiapan menolak (null). Baca alasan sisi halaman
        // (ditulis oleh buildPhotoCdpPrepareScript sebelum setiap return null).
        const why = await safeExec(wv, 'window.__smPrepareLast || "null(plan-nihil)"', 4000) || 'null(plan-nihil)';
        say(`📤 Foto: persiapan CDP DITOLAK skrip (plan=null, wcId=${safeWcId()}, origin=${safeOrigin()}) alasan=${why}`);
        // R-45.4 fix 4: state-mismatch (DOM usang antara probe dan persiapan, atau
        // fase asing) → re-resolve SEKALI (bounded) dan coba persiapan ulang,
        // bukan gagal diam-diam. Skrip persiapan sendiri membersihkan penanda dan
        // menjalankan resolver ulang.
        if (String(why).startsWith('state-mismatch')) {
          say('📤 Foto: state-mismatch — re-resolve sekali dan coba persiapan ulang (bounded, 1x)');
          plan = await safeExec(wv, buildPhotoCdpPrepareScript(photos.length), 8000);
          if (!plan) {
            const why2 = await safeExec(wv, 'window.__smPrepareLast || "null(plan-nihil)"', 4000) || 'null(plan-nihil)';
            say(`📤 Foto: persiapan ulang juga DITOLAK alasan=${why2}`);
            await noteWhy(why2);
            return false;
          }
        } else {
          await noteWhy(why);
          return false;
        }
      }
      const route = plan;
      const reasons = ['count', 'no-live-form-dialog', 'no-associated-input', 'input-detached', 'eligible'];
      const kind = ['addphoto', 'unggah'].includes(plan.kind) ? plan.kind : 'unknown';
      say(`[photo-diag v1] route=${plan.direct ? 'datatransfer' : plan.single ? 'sequential' : plan.cdp ? 'cdp' : 'chooser'} kind=${kind} direct=${reasons.includes(route?.directReason) ? route.directReason : 'unknown'} portal=${route ? Number(route.portal === true) : '?'} scope=${route ? Number(route.scope === true) : '?'} input=${route ? Number(route.input === true) : '?'}`);
      if (plan.direct) {
        const assigned = await safeExec(wv, buildPhotoAssignScript(photos, true), 8000);
        say(`[photo-diag v1] datatransfer started=${Number(assigned === true)}`);
        if (assigned !== true) await noteWhy('photo-direct-not-confirmed');
        return assigned === true;
      }
      if (plan.single) {
        // Cara branch main untuk input satu-berkas: jangan CDP sequential
        // (butuh path berkas asli dan verifikasi scope/pratinjau ketat yang
        // langsung gagal di DOM FB asli). Pasang interceptor file-input,
        // klik asli "Tambahkan foto", lalu assign semua File (data URL)
        // lewat DataTransfer + fallback React onChange. Bila pratinjau
        // belum lengkap, mesin fase lanjut ke fallback assign langsung
        // lalu drag-drop, sama seperti attempt 2/3 di main.
        say('[photo-diag v1] route=legacy-inject (cara main: cegat input + klik asli)');
      }
      if (plan.cdp && plan.portal && !plan.scope) {
        // CDP ke input portal tanpa scope form: berkas masuk (files=1) tapi
        // handler FB tidak jalan/pratinjau tidak muncul. Cara main saja:
        // interceptor + klik asli.
        say('[photo-diag v1] route=legacy-inject (portal tanpa scope, lewati CDP)');
      } else if (plan.cdp) {
        // ===== Stage D: kirim via CDP =====
        const cdp = await uploadPhotosViaCdp(wv, photos);
        say(`[photo-diag v1] cdp delivery=${!cdp || cdp.dispatched === false ? 'not-sent' : cdp.ok === true ? 'sent' : 'uncertain'}`);
        if (cdp && cdp.dispatched !== false) {
          // IPC timeout or a post-dispatch error leaves delivery unknown. Observe only.
          // via 'cdp' menandai kiriman tak pasti: tidak boleh memicu fallback atau replay.
          const marked = await safeExec(wv, 'Object.assign(window.__marketplacePhoto, { phase: "sent", via: "cdp", started: Date.now() }); true', 5000) === true;
          say(`📤 Foto: fase state digeser ke sent(via=cdp) ${marked ? 'ok' : 'GAGAL (halaman tidak merespons — fase tetap prepared!)'}`);
          if (!marked) await noteWhy('cdp-mark-failed(fase-tetap-prepared)');
          return marked;
        }
        say('📤 Foto: CDP tidak terkirim; turun ke jalur inject + klik asli');
      }
      // ===== Stage B lanjutan: inject berkas =====
      // Input satu-berkas menolak banyak File sekaligus (dialog Gagal
      // Mengunggah File): kirim satu foto dulu, sisanya menyusul satu-satu
      // lewat driveLegacySequentialPhoto setelah pratinjau masuk.
      const legacySequential = Boolean(plan.single && photos.length > 1);
      const injected = await safeExec(wv, buildPhotoInjectScript(legacySequential ? photos.slice(0, 1) : photos), 8000);
      if (injected === true && legacySequential) {
        await safeExec(wv, `Object.assign(window.__marketplacePhoto, { legacySent: 1, legacyTotal: ${photos.length} }); true`, 4000);
        say(`📤 Foto: input satu-berkas — unggah satu-satu, foto 1/${photos.length} dulu`);
      }
      if (injected !== true) {
        const phaseNow = await safeExec(wv, 'window.__marketplacePhoto ? String(window.__marketplacePhoto.phase) : "null"', 4000);
        say(`📤 Foto: inject DITOLAK (hasil=${JSON.stringify(injected)}, fase state sekarang=${phaseNow})`);
        await noteWhy(`inject-refused(hasil=${JSON.stringify(injected)},fase=${phaseNow})`);
        return false;
      }
      // ===== Stage C: klik asli =====
      const point = await photoClickPoint(wv, plan.kind);
      if (!point) {
        // Cara main attempt 2: assign langsung ke input yang sudah dikenal
        // resolver, tanpa klik. Interceptor tetap armed untuk klik FB lain.
        const assigned = await safeExec(wv, `(() => {
          const state = window.__marketplacePhoto;
          const input = state?.inputs?.[0];
          if (!state || state.phase !== 'armed' || !input || !input.isConnected || input.files.length) return false;
          window.__smPendingPhoto = null;
          try { state.assignFiles(input); return state.phase === 'sent'; } catch (e) { return false; }
        })()`, 8000);
        say(`📤 Foto: titik klik ${plan.kind} tidak terhitung — assign langsung ke input ${assigned === true ? 'terkirim' : 'gagal'}`);
        if (assigned !== true) await noteWhy(`click-point-uncomputed(kind=${plan.kind})`);
        return assigned === true;
      }
      const clicked = realClickWebview(wv, point);
      say(`📤 Foto: klik asli ${plan.kind} di (${point.x},${point.y}) → ${clicked ? 'terkirim' : 'DITOLAK (sendInputEvent tidak tersedia/error)'}`);
      if (!clicked) await noteWhy(`click-rejected(kind=${plan.kind})`);
      return Boolean(clicked);
    }

    // Pengemudi fallback: dipanggil dari putaran status ketika mesin fase meminta percobaan berikutnya.
    // Jalur satu-satu hanya mengirim foto yang sedang berjalan; skrip yang
    // menolak memajukan fase agar tidak loop di fallback yang sama.
    async function driveMarketplacePhotoFallback(wv, photos, status) {
      const legacy = await safeExec(wv, `(() => {
        const s = window.__marketplacePhoto;
        return s && s.legacyTotal > 1 ? { sent: s.legacySent || 1, total: s.legacyTotal } : null;
      })()`, 4000);
      const subset = legacy ? photos.slice(legacy.sent - 1, legacy.sent) : photos;
      if (status === 'PHOTO_RETRY_2') {
        const ok = await safeExec(wv, buildPhotoAssignScript(subset), 8000);
        if (ok !== true) await safeExec(wv, `(() => { const s = window.__marketplacePhoto; if (s && s.phase === 'assign2') { s.phase = 'drop3'; s.started = Date.now(); } return true; })()`, 4000);
        return true;
      }
      if (status === 'PHOTO_RETRY_3') {
        const ok = await safeExec(wv, buildPhotoDropScript(subset), 8000);
        if (ok !== true) await safeExec(wv, `(() => { const s = window.__marketplacePhoto; if (s && s.phase === 'drop3') s.phase = 'failed'; return true; })()`, 4000);
        return true;
      }
      return false;
    }

    // Input satu-berkas: setelah pratinjau foto berjalan masuk, kirim foto
    // berikutnya satu-satu (inject ulang + klik asli Tambahkan foto).
    async function driveLegacySequentialPhoto(wv, photos, log) {
      const next = await safeExec(wv, `(() => {
        const s = window.__marketplacePhoto;
        if (!s || !(s.legacyTotal > 1) || s.legacySent >= s.legacyTotal) return null;
        if (s.phase !== 'sent' && s.phase !== 'sent2' && s.phase !== 'sent3') return null;
        const previews = Array.from(document.querySelectorAll('img'))
          .filter(img => {
            if (/^(blob:|data:image)/.test(img.currentSrc || img.src || '')) return true;
            try { const r = img.getBoundingClientRect(); return r.width >= 40 && r.height >= 40; } catch (e) { return false; }
          }).length;
        if (previews - (s.baseline ? s.baseline.size : 0) < s.legacySent) return null;
        s.phase = 'prepared';
        s.completeSince = null;
        return s.legacySent;
      })()`, 4000);
      if (!Number.isInteger(next) || !photos[next]) return false;
      const injected = await safeExec(wv, buildPhotoInjectScript([photos[next]]), 8000);
      if (injected !== true) return false;
      await safeExec(wv, `Object.assign(window.__marketplacePhoto, { legacySent: ${next + 1} }); true`, 4000);
      log(`📤 Foto: pratinjau masuk — lanjut foto ${next + 1}/${photos.length}`);
      const point = await photoClickPoint(wv, 'addphoto');
      if (point) realClickWebview(wv, point);
      return true;
    }

    // ===== SKRIP DI DALAM HALAMAN (dijalankan lewat executeJavaScript) =====
    const MARKETPLACE_HOME = 'https://m.facebook.com/marketplace/';

    function inPage(fn, ...args) {
      return `(${fn.toString()})(${args.map(a => JSON.stringify(a)).join(',')})`;
    }

    // Status halaman: apakah form "Tawaran Baru" tampil, dan posisi kolom input (mis. kolom cari lokasi)
    function pageStateInPage() {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden';
      }
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var all = Array.from(document.querySelectorAll('div,span,a,button,[role="button"],h1,h2'));
      // Penanda form: hanya dihitung bila benar-benar terlihat DAN tidak tertutup overlay (mis. panel "Ubah Lokasi")
      var isForm = all.some(function (e) {
        var t = norm(e.textContent);
        if (!((t === 'tawaran baru' || t === 'publikasikan') && vis(e))) return false;
        var r0 = e.getBoundingClientRect();
        var cx = Math.round(r0.left + r0.width / 2), cy = Math.round(r0.top + r0.height / 2);
        if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) return true; // di luar layar: tidak bisa diuji
        var top0 = document.elementFromPoint(cx, cy);
        return !top0 || e.contains(top0) || top0.contains(e);
      });
      var pickerHead = all.some(function (e) {
        var t = norm(e.textContent);
        return (t === 'ubah lokasi' || t === 'change location' || t === 'pilih lokasi' || t === 'choose location') && vis(e);
      });
      if (pickerHead) isForm = false;
      var inputs = Array.from(document.querySelectorAll('input,[contenteditable="true"],[role="textbox"]')).filter(function (e) {
        if (!vis(e)) return false;
        var ty = String(e.type || 'text').toLowerCase();
        return ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'].indexOf(ty) < 0;
      });
      var inp = inputs[0] || null;
      var pt = null;
      if (inp) {
        var r = inp.getBoundingClientRect();
        pt = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
      return { isForm: isForm, picker: pickerHead, input: pt, inputCount: inputs.length };
    }

    // Diagnostik picker lokasi di titik saran: elemen yang benar-benar
    // kena titik klik + leluhurnya, nilai kolom cari, status halaman.
    function locationPickerDiagInPage(x, y) {
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      function desc(el) {
        if (!el) return 'null';
        var cls = String(el.className || '').replace(/\s+/g, '.').slice(0, 40);
        return el.tagName + (el.getAttribute && el.getAttribute('role') ? '[role=' + el.getAttribute('role') + ']' : '') +
          (cls ? '.' + cls : '') + ' "' + norm(el.innerText || el.textContent).slice(0, 40) + '"';
      }
      var hit = document.elementFromPoint(x, y);
      var chain = [];
      var cur = hit;
      for (var i = 0; cur && i < 5; i++, cur = cur.parentElement) chain.push(desc(cur));
      var inp = document.querySelector('[data-sm-target="1"]') ||
        document.querySelector('input[type="search"], input[placeholder*="Lokasi"], input[aria-label*="Lokasi"]');
      var heads = Array.from(document.querySelectorAll('div,span,h1,h2')).map(function (e) { return norm(e.textContent); });
      return 'hit=' + desc(hit) + ' | leluhur: ' + chain.slice(1).join(' < ') +
        ' | kolom-cari="' + (inp ? String(inp.value || '') : '(tidak ada)') + '"' +
        ' | picker=' + (heads.indexOf('ubah lokasi') > -1 ? 1 : 0) +
        ' form=' + (heads.indexOf('tawaran baru') > -1 ? 1 : 0);
    }

    // Dump kandidat kolom lokasi di form (untuk diag setelah kembali dari picker)
    function locationFieldDiagInPage() {
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var out = [];
      Array.from(document.querySelectorAll('input,select,textarea,[role="button"],[role="combobox"]')).forEach(function (e) {
        var r = e.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        var v = norm(e.value || e.textContent || e.getAttribute('aria-label') || '');
        if (v) out.push(e.tagName + '="' + v.slice(0, 50) + '"@' + Math.round(r.top));
      });
      return out.slice(0, 12).join(' | ') || '(kosong)';
    }

    // Kolom "Lokasi" pada form Tawaran Baru.
    // Dipilih berdasarkan POSISI: elemen interaktif yang tepat di bawah label "Lokasi"
    // dan di atas label berikutnya (Keterangan), supaya tidak pernah tertukar dengan kolom Harga/Judul.
    function findListingLocationFieldInPage() {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden';
      }
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

      var textEls = Array.from(document.querySelectorAll('label,div,span,p')).filter(vis);
      var labels = textEls.filter(function (e) {
        var t = norm(e.textContent);
        return ['lokasi', 'location', 'ubicación'].includes(t);
      });
      var leafLabels = labels.filter(function (e) {
        return !labels.some(function (o) { return o !== e && e.contains(o); });
      });
      if (leafLabels.length !== 1) return null;
      var label = leafLabels[0];
      var lr = label.getBoundingClientRect();

      // Batas bawah: label kolom berikutnya
      var limit = Infinity;
      var nextLabels = ['keterangan', 'deskripsi', 'description', 'descripción', 'kondisi', 'condition', 'estado', 'aktifkan komentar di tawaran'];
      textEls.forEach(function (e) {
        if (nextLabels.indexOf(norm(e.textContent)) > -1) {
          var top = e.getBoundingClientRect().top;
          if (top > lr.bottom && top < limit) limit = top;
        }
      });

      var badTypes = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
      function inRange(e) {
        var r = e.getBoundingClientRect();
        return r.top >= lr.bottom - 6 && r.top < limit - 2 && (r.top - lr.bottom) <= 160;
      }

      var sel = 'input,select,textarea,[role="button"],[role="combobox"],button,a,[tabindex="0"]';
      var cands = Array.from(document.querySelectorAll(sel)).filter(function (e) {
        if (!vis(e) || e === label || e.contains(label) || label.contains(e)) return false;
        if (e.tagName === 'INPUT' && badTypes.indexOf(String(e.type || 'text').toLowerCase()) > -1) return false;
        if (e.getBoundingClientRect().height > 140) return false;
        return inRange(e);
      });
      cands = cands.filter(function (e) {
        return !cands.some(function (o) { return o !== e && e.contains(o); });
      });
      if (cands.length > 1) return null;
      var field = cands[0] || null;

      if (!field) {
        // Cadangan: kotak teks biasa (div/span) tepat di bawah label
        var gen = textEls.filter(function (e) {
          if (e.contains(label) || label.contains(e)) return false;
          var r = e.getBoundingClientRect();
          var t = norm(e.textContent);
          return t && !['lokasi', 'location', 'ubicación'].includes(t) && t.length < 80 &&
            r.height >= 20 && r.height <= 100 && r.width > 80 && inRange(e) && (r.top - lr.bottom) <= 100;
        });
        var leaves = gen.filter(e => !gen.some(other => other !== e && e.contains(other)));
        field = leaves.length === 1 ? leaves[0] : null;
      }
      if (!field) return null;

      Array.from(document.querySelectorAll('[data-sm-loc]')).forEach(function (x) { x.removeAttribute('data-sm-loc'); });
      field.setAttribute('data-sm-loc', '1');
      try { field.scrollIntoView({ block: 'center' }); } catch (e) {}
      var r = field.getBoundingClientRect();
      var txt = field.tagName === 'SELECT' && field.options && field.selectedIndex >= 0
        ? field.options[field.selectedIndex].text
        : (field.value || field.textContent || field.getAttribute('aria-label') || '');
      return {
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        text: norm(txt),
        editable: field.tagName === 'INPUT' && !field.readOnly,
        tag: field.tagName
      };
    }

    // Tandai semua input yang sudah ada (sebelum klik), supaya input pencarian lokasi yang baru muncul bisa dikenali
    function markExistingInputsInPage() {
      Array.from(document.querySelectorAll('[data-sm-pre]')).forEach(function (x) { x.removeAttribute('data-sm-pre'); });
      var list = Array.from(document.querySelectorAll('input,textarea,[contenteditable="true"],[role="textbox"]'));
      list.forEach(function (x) { x.setAttribute('data-sm-pre', '1'); });
      return list.length;
    }

    // Posisi elemen bertanda (attr) + apakah titik tengahnya benar-benar elemen itu (bukan link/overlay lain)
    function prepareTargetInPage(attr) {
      var el = document.querySelector('[' + attr + '="1"]');
      if (!el || !document.contains(el)) return null;
      try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      var x = Math.round(r.left + r.width / 2);
      var y = Math.round(r.top + r.height / 2);
      var top = document.elementFromPoint(x, y);
      var hit = !!top && (top === el || el.contains(top));
      return { x: x, y: y, hit: hit, tag: el.tagName };
    }

    // Kolom pencarian lokasi yang baru muncul setelah kolom Lokasi diklik (halaman/overlay pencarian),
    // atau kolom Lokasi itu sendiri bila memang berupa input yang bisa diketik
    function findLocationSearchInputInPage(resolve) {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden';
      }
      var matched = resolve('locationSearch');
      if (matched.ambiguous) return null;
      var pick = matched.el && !matched.el.hasAttribute('data-sm-pre') ? matched.el : null;
      var source = 'baru';
      if (!pick) {
        var loc = document.querySelector('[data-sm-loc="1"]');
        if (loc && loc.tagName === 'INPUT' && !loc.readOnly && vis(loc)) { pick = loc; source = 'kolom-lokasi'; }
      }
      if (!pick) return null;
      Array.from(document.querySelectorAll('[data-sm-target]')).forEach(function (x) { x.removeAttribute('data-sm-target'); });
      pick.setAttribute('data-sm-target', '1');
      return { source: source, tag: pick.tagName };
    }

    // Hasil pencarian lokasi TERATAS (tepat di bawah kolom pencarian), apa pun namanya.
    // Dipilih baris paling atas yang terlihat; elemen pembungkus dibuang, yang diklik adalah baris terdalam.
    function findTopSuggestionInPage(wanted) {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var st = getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden';
      }
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var tgt = document.querySelector('[data-sm-target="1"]');
      if (!tgt || !document.contains(tgt) || !vis(tgt)) {
        // Facebook sering membuat ulang kolom pencarian setelah ENTER sehingga penandanya hilang:
        // cari lagi kolom ketik yang terlihat (yang paling atas) dan tandai ulang.
        var badTy = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
        var cand = Array.from(document.querySelectorAll('input,[contenteditable="true"],[role="textbox"]')).filter(function (i) {
          return vis(i) && badTy.indexOf(String(i.type || 'text').toLowerCase()) < 0;
        }).sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
        tgt = cand[0] || null;
        if (!tgt) return null;
        Array.from(document.querySelectorAll('[data-sm-target]')).forEach(function (x) { x.removeAttribute('data-sm-target'); });
        tgt.setAttribute('data-sm-target', '1');
      }
      var minTop = tgt.getBoundingClientRect().bottom - 2;
      var blocked = ['batal', 'cari', 'lokasi', 'pilih lokasi', 'ubah lokasi', 'simpan', 'save', 'terapkan', 'apply', 'tutup', 'close', 'hapus', 'clear'];
      var textInputs = Array.from(document.querySelectorAll('input,textarea')).filter(function (i) {
        var ty = String(i.type || 'text').toLowerCase();
        return ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'].indexOf(ty) < 0 && vis(i);
      });
      var all = Array.from(document.querySelectorAll('[role="option"],li,a,[role="button"],button,[tabindex="0"],div,span'));
      var pool = all.filter(function (e) {
        if (!vis(e)) return false;
        if (e === tgt || e.contains(tgt) || tgt.contains(e)) return false;
        if (textInputs.some(function (i) { return i === e || e.contains(i); })) return false;
        var r = e.getBoundingClientRect();
        if (r.top < minTop - 4 || r.height < 8) return false;
        var t = norm(e.innerText || e.textContent);
        return !!t && t.length <= 200 && blocked.indexOf(t) < 0;
      });
      // buang pembungkus: pertahankan elemen yang tidak memuat kandidat lain
      pool = pool.filter(function (e) { return !pool.some(function (o) { return o !== e && e.contains(o); }); });
      if (!pool.length) return null;
      var junk = /^(terbaru|pencarian terbaru|recent|recent searches|terakhir.*|lokasi saat ini|current location|gunakan lokasi.*|use .*location.*|saran|suggested|suggestions|hasil|results)$/;
      pool = pool.filter(function (e) { return !junk.test(norm(e.innerText || e.textContent)); });
      if (!pool.length) return null;
      var w = norm(wanted || ''), toks = w.split(' ').filter(function (x) { return x.length >= 3; });
      function score(e) {
        var t = norm(e.innerText || e.textContent);
        if (!w) return 9;
        if (t === w) return 0;
        if (t.indexOf(w) === 0) return 1;
        if (t.indexOf(w) > -1) return 2;
        if (toks.length > 1 && toks.every(function (x) { return t.indexOf(x) > -1; })) return 3;
        return 9;
      }
      // Selalu ambil baris PALING ATAS di bawah kolom pencarian (tidak peduli cocok/tidak dengan ketikan)
      pool.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
      var el = pool[0];
      var matched = true;
      Array.from(document.querySelectorAll('[data-sm-sug]')).forEach(function (x) { x.removeAttribute('data-sm-sug'); });
      el.setAttribute('data-sm-sug', '1');
      var r = el.getBoundingClientRect();
      // Baris saran selebar layar; handler klik FB di pembungkus baris,
      // bukan teks terdalam. Klik tengah baris, bukan tengah teks.
      var row = el, anc = el.parentElement;
      for (var i = 0; anc && i < 6; i++, anc = anc.parentElement) {
        var ar = anc.getBoundingClientRect();
        if (ar.width > row.getBoundingClientRect().width && ar.height <= 110 &&
            norm(anc.innerText || anc.textContent).length <= 140) row = anc;
      }
      var rr = row.getBoundingClientRect();
      return { x: Math.round(rr.left + rr.width / 2), y: Math.round(rr.top + rr.height / 2),
        innerX: Math.round(r.left + r.width / 2), innerY: Math.round(r.top + r.height / 2),
        text: norm(el.innerText || el.textContent), matched: matched };
    }

    // Tunggu daftar hasil berhenti berubah (teks teratas sama dua kali berturut-turut), lalu ambil yang teratas
    async function waitTopSuggestion(run, sp, wanted, strict) {
      let prev = null;
      for (let i = 0; i < 10; i++) {
        const cur = await run(inPage(findTopSuggestionInPage, wanted || ''));
        if (cur && strict && !cur.matched) { prev = null; await humanWait(450, sp); continue; } // belum ada yang cocok
        if (cur && prev && cur.text === prev.text) return cur;
        prev = cur;
        await humanWait(450, sp);
      }
      return strict ? null : prev;
    }

    // Klik asli dengan jeda antar tombol mouse (gerak -> tekan -> lepas) supaya React/Facebook menerimanya
    async function realClickWebviewSlow(wv, point) {
      if (!wv || !point || typeof wv.sendInputEvent !== 'function') return false;
      try {
        const z = wv.__zoom || 1;
        const px = Math.round(point.x * z), py = Math.round(point.y * z);
        const _snap = smSnapFocus(wv);
        wv.sendInputEvent({ type: 'mouseMove', x: px, y: py });
        await sleep(120);
        wv.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
        await sleep(70);
        wv.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 });
        smRestoreFocus(_snap, wv);
        return true;
      } catch (e) { return false; }
    }

    // Klik lokasi teratas sampai benar-benar terpilih, DI DALAM percobaan yang sama (tanpa mengulang dari awal):
    // tiap putaran: cari ulang baris teratas (koordinat segar) -> klik asli -> klik skrip -> cek halaman berpindah.
    // Keyboard (Panah Bawah + Enter) hanya dipakai bila semua klik gagal.
    async function clickSuggestionUntilPicked(wv, run, sp, sug, stillOnPicker, wanted, alive) {
      const ok = () => !alive || alive();
      let method = 'none';
      for (let round = 0; round < 3 && ok(); round++) {
        if (round > 0) {
          if (!(await stillOnPicker())) return { picked: true, method };
          const fresh = await run(inPage(findTopSuggestionInPage, wanted || ''));
          if (!fresh) break;
          sug = fresh;
        }
        // 1) klik lewat skrip (tidak bergantung koordinat / zoom)
        const scriptRes = await run(inPage(clickMarkedSuggestionInPage));
        console.log('[lokasi] klik skrip:', scriptRes, '| saran:', sug && sug.text);
        method = 'klik-skrip' + (round ? '-' + round : '');
        await humanWait(1100, sp);
        if (!(await stillOnPicker())) return { picked: true, method };

        // 2) klik native, koordinat halaman dikali zoom aktif
        if (sug && typeof wv.sendInputEvent === 'function') {
          try {
            const _snap = smSnapFocus(wv);
            const z = wv.__zoom || 1;
            const px = Math.round(sug.x * z), py = Math.round(sug.y * z);
            wv.sendInputEvent({ type: 'mouseMove', x: px, y: py });
            await sleep(120);
            wv.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
            await sleep(70);
            wv.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 });
            smRestoreFocus(_snap, wv);
          } catch (e) {}
          method += '+native';
          await humanWait(1100, sp);
          if (!(await stillOnPicker())) return { picked: true, method };
          // 2b) sentuhan: UI mobile FB kadang hanya merespons touch
          try {
            const z = wv.__zoom || 1;
            const px = Math.round(sug.x * z), py = Math.round(sug.y * z);
            wv.sendInputEvent({ type: 'touchStart', touchPoints: [{ x: px, y: py, id: 1 }] });
            await sleep(90);
            wv.sendInputEvent({ type: 'touchEnd', touchPoints: [] });
          } catch (e) {}
          method += '+touch';
          await humanWait(1100, sp);
          if (!(await stillOnPicker())) return { picked: true, method };
        }
      }
      if (!ok()) return { picked: false, method };
      if (!(await stillOnPicker())) return { picked: true, method };
      // 3) cadangan terakhir: panah bawah lalu Enter
      sendKey(wv, 'Down');
      await humanWait(300, sp);
      sendKey(wv, 'Enter');
      await humanWait(1200, sp);
      return { picked: !(await stillOnPicker()), method: 'keyboard' };
    }

    // Cocokkan teks lokasi di form dengan lokasi yang diminta (longgar: nama penuh, segmen pertama, atau semua kata)
    // Ketat: segmen pertama (nama kota) harus sama persis, supaya "Bandung" tidak dianggap sama dengan "Bandung Barat"
    function locSame(text, w) {
      const nz = v => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const a = nz(String(text || '').split(',')[0]), b = nz(String(w || '').split(',')[0]);
      return !!a && !!b && a === b;
    }
    function locOk(text, w) {
      const t = String(text || '').toLowerCase();
      const parts = value => String(value || '').normalize('NFKC').toLowerCase().split(',')
        .map(part => part.trim().replace(/\s+/g, ' '));
      const actual = parts(t);
      return !!w && parts(w).every((part, index) => !!part && actual[index] === part);
    }

    // Saran lokasi yang paling cocok dengan nama lokasi yang diketik (utamanya yang berada di bawah kolom pencarian)
    function findLocationSuggestionInPage(wanted) {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden';
      }
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var w = norm(wanted);
      var tgt = document.querySelector('[data-sm-target="1"]');
      var minTop = tgt ? tgt.getBoundingClientRect().bottom - 2 : -Infinity;
      var blocked = ['batal', 'cari', 'lokasi', 'pilih lokasi', 'ubah lokasi', 'simpan', 'save', 'terapkan', 'apply', 'tutup', 'close'];

      // Hanya kolom ketik sungguhan yang dihitung. Baris saran boleh berisi input tersembunyi/radio.
      var textInputs = Array.from(document.querySelectorAll('input,textarea')).filter(function (i) {
        var ty = String(i.type || 'text').toLowerCase();
        return ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'].indexOf(ty) < 0 && vis(i);
      });
      function hasTextInput(e) {
        return textInputs.some(function (i) { return i === e || e.contains(i); });
      }

      var all = Array.from(document.querySelectorAll('[role="option"],li,a,[role="button"],button,[tabindex="0"],div,span'));
      function build(useMin) {
        return all.filter(function (e) {
          if (!vis(e)) return false;
          if (hasTextInput(e)) return false;
          if (tgt && (e === tgt || e.contains(tgt) || tgt.contains(e))) return false;
          if (useMin && e.getBoundingClientRect().top < minTop) return false;
          var t = norm(e.innerText || e.textContent);
          if (!t || t.length > 140 || blocked.indexOf(t) > -1) return false;
          if (t.indexOf(w) > -1) return true;
          var ws = w.split(' ').filter(Boolean);
          return ws.length > 1 && ws.every(function (x) { return t.indexOf(x) > -1; });
        });
      }
      var pool = build(true);
      if (!pool.length) pool = build(false);
      if (!pool.length) return null;
      pool.sort(function (a, b) {
        var ta = norm(a.innerText || a.textContent), tb = norm(b.innerText || b.textContent);
        var sa = ta === w ? 0 : (ta.indexOf(w) === 0 ? 1 : 2);
        var sb = tb === w ? 0 : (tb.indexOf(w) === 0 ? 1 : 2);
        if (sa !== sb) return sa - sb;
        var d = ta.length - tb.length;
        if (d) return d;
        return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
      });
      var el = pool[0];
      Array.from(document.querySelectorAll('[data-sm-sug]')).forEach(function (x) { x.removeAttribute('data-sm-sug'); });
      el.setAttribute('data-sm-sug', '1');
      try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
      var r = el.getBoundingClientRect();
      var row = el, anc = el.parentElement;
      for (var i = 0; anc && i < 6; i++, anc = anc.parentElement) {
        var ar = anc.getBoundingClientRect();
        if (ar.width > row.getBoundingClientRect().width && ar.height <= 110 &&
            norm(anc.innerText || anc.textContent).length <= 140) row = anc;
      }
      var rr = row.getBoundingClientRect();
      return { x: Math.round(rr.left + rr.width / 2), y: Math.round(rr.top + rr.height / 2),
        innerX: Math.round(r.left + r.width / 2), innerY: Math.round(r.top + r.height / 2),
        text: norm(el.innerText || el.textContent) };
    }

    // Klik saran lewat skrip: pakai elemen yang benar-benar berada di titik tengah baris saran
    // (elementFromPoint), sehingga overlay/pembungkus tidak menghalangi klik.
    function clickMarkedSuggestionInPage() {
      var el = document.querySelector('[data-sm-sug="1"]');
      if (!el) return 'no-mark';
      var r = el.getBoundingClientRect();
      var cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
      var hit = document.elementFromPoint(cx, cy) || el;
      // Handler FB sering nempel di baris pembungkus, bukan teks saran:
      // kirim event ke hit, elemen, dan leluhurnya sampai 6 tingkat.
      var targets = [hit, el];
      var anc = el.parentElement;
      for (var i = 0; anc && i < 6; i++) { targets.push(anc); anc = anc.parentElement; }
      var o = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0 };
      try {
        targets.forEach(function (t) {
          ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (ty) {
            t.dispatchEvent(ty.indexOf('pointer') === 0 ? new PointerEvent(ty, o) : new MouseEvent(ty, o));
          });
        });
      } catch (e) { return 'err:' + e.message; }
      return 'hit:' + hit.tagName;
    }

    // Halaman "Ubah Lokasi" (bukan form): apakah masih tampil, dan kolom pencariannya (ditandai sebagai target ketik)
    function findPickerSearchInputInPage() {
      function vis(el) {
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        var s = getComputedStyle(el);
        return s.display !== 'none' && s.visibility !== 'hidden';
      }
      function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var isForm = Array.from(document.querySelectorAll('div,span,a,button,[role="button"],h1,h2')).some(function (e) {
        var t = norm(e.textContent);
        return (t === 'tawaran baru' || t === 'publikasikan') && vis(e);
      });
      if (isForm) return null;
      var bad = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
      var inp = Array.from(document.querySelectorAll('input,[contenteditable="true"],[role="textbox"]')).filter(function (e) {
        return vis(e) && bad.indexOf(String(e.type || 'text').toLowerCase()) < 0;
      })[0];
      if (!inp) return null;
      Array.from(document.querySelectorAll('[data-sm-target]')).forEach(function (x) { x.removeAttribute('data-sm-target'); });
      inp.setAttribute('data-sm-target', '1');
      return { source: 'halaman-pencarian', tag: inp.tagName };
    }

    // Menandai kolom ketik yang berada di titik (x, y) halaman sebagai target pengetikan
    function markInputAtPointInPage(x, y) {
      function ok(e) {
        if (!e) return false;
        var t = e.tagName;
        if (t === 'INPUT') {
          var ty = String(e.type || 'text').toLowerCase();
          return ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'].indexOf(ty) < 0;
        }
        return t === 'TEXTAREA' || !!e.isContentEditable;
      }
      var el = document.elementFromPoint(x, y);
      var pick = null;
      if (ok(el)) pick = el;
      if (!pick && el && el.closest) {
        var c = el.closest('input,textarea,[contenteditable="true"],[role="textbox"]');
        if (ok(c)) pick = c;
      }
      if (!pick && el && el.querySelector) {
        var q = el.querySelector('input,textarea,[contenteditable="true"],[role="textbox"]');
        if (ok(q)) pick = q;
      }
      if (!pick && ok(document.activeElement)) pick = document.activeElement;
      if (!pick) return false;
      Array.from(document.querySelectorAll('[data-sm-target]')).forEach(function (n) { n.removeAttribute('data-sm-target'); });
      pick.setAttribute('data-sm-target', '1');
      return true;
    }

    // Mengetik DI DALAM halaman (execCommand insertText per huruf, ritme acak seperti manusia).
    // Tidak memakai keyboard asli, jadi tidak butuh fokus jendela dan semua layar bisa mengetik serentak.
    // Kolom dikosongkan dulu dan dipastikan kosong, supaya teks tidak pernah tertumpuk/dobel.
    // Kalau hasil akhir tidak sama persis, nilai diisi langsung SEKALI (bukan diketik ulang).
    function typeMarkedInPage(attr, text, prof, kind) {
      return new Promise(function (resolve) {
        var el = document.querySelector('[' + attr + '="1"]');
        if (!el) return resolve({ ok: false, state: 'KOLOM_TARGET_HILANG' });
        var tag = el.tagName;
        var isNative = tag === 'INPUT' || tag === 'TEXTAREA';
        var isCE = !isNative && !!el.isContentEditable;

        function rnd(a, b) { return a + Math.random() * (b - a); }
        function getVal() { return isNative ? String(el.value || '') : String(el.textContent || ''); }
        function norm(v) {
          var s = String(v == null ? '' : v).replace(/\r\n/g, '\n').trim();
          return kind === 'price' ? s.replace(/[^0-9]/g, '') : s;
        }
        function setDirect(v) {
          if (isNative) {
            var proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            var d = Object.getOwnPropertyDescriptor(proto, 'value');
            if (d && d.set) d.set.call(el, v); else el.value = v;
          } else {
            el.textContent = v;
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        function focusEl() { try { if (document.activeElement !== el) el.focus(); } catch (e) {} }

        try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
        focusEl();

        // 1) Kosongkan, lalu pastikan memang kosong
        try {
          if (isNative) el.select(); else document.execCommand('selectAll', false, null);
          document.execCommand('delete', false, null);
        } catch (e) {}
        if (getVal().length > 0) setDirect('');

        // 2) Mode tempel: masukkan seluruh teks sekaligus (per baris), lalu verifikasi
        if (prof.paste) {
          return setTimeout(function () {
            try {
              focusEl();
              var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
              for (var li = 0; li < lines.length; li++) {
                if (li > 0) {
                  if (isCE) document.execCommand('insertLineBreak', false, null);
                  else document.execCommand('insertText', false, '\n');
                }
                if (lines[li]) document.execCommand('insertText', false, lines[li]);
              }
            } catch (e) {}
            setTimeout(finish, 250);
          }, rnd(150, 350));
        }

        // 2) Ketik huruf demi huruf
        var chars = Array.from(String(text));
        var i = 0;

        function finish() {
          var got = getVal();
          if (norm(got) !== norm(text)) {
            setDirect(text);
            got = getVal();
          }
          resolve({ ok: true, state: 'DIKETIK', value: got });
        }

        function step() {
          if (!document.contains(el)) return resolve({ ok: false, state: 'KOLOM_HILANG' });
          if (i >= chars.length) return setTimeout(finish, 200);
          var ch = chars[i++];
          focusEl();
          try {
            if (ch === '\r') {
              // dilewati; \n yang membuat baris baru
            } else if (ch === '\n') {
              if (isCE) document.execCommand('insertLineBreak', false, null);
              else document.execCommand('insertText', false, '\n');
            } else {
              document.execCommand('insertText', false, ch);
            }
          } catch (e) {}
          var d = rnd(prof.charMin, prof.charMax);
          if (ch === ' ' && Math.random() < prof.pauseChance) d += rnd(prof.pauseMin, prof.pauseMax);
          if (ch === '\n') d += rnd(prof.pauseMin, prof.pauseMax);
          setTimeout(step, d);
        }
        step();
      });
    }

    // Fokus ke elemen bertanda (attr) lalu mengetik teks di dalam halaman.
    // Titik klik diukur ulang dan hanya diklik bila memang mengenai kolom itu (tidak pernah nyasar ke link lain).
    async function focusMarkedAndType(wv, attr, text, sp, kind) {
      const run = code => safeExec(wv, code, 15000);

      let pt = await run(inPage(prepareTargetInPage, attr));
      if (!pt) return { ok: false, state: 'KOLOM_TARGET_HILANG' };
      await humanWait(250, sp); // beri waktu halaman selesai bergeser setelah scroll
      pt = await run(inPage(prepareTargetInPage, attr));
      if (!pt) return { ok: false, state: 'KOLOM_TARGET_HILANG' };

      if (pt.hit) realClickWebview(wv, pt);
      await humanWait(300, sp);

      const paste = currentTypingMode === 'tempel';
      const prof = { charMin: sp.charMin, charMax: sp.charMax, pauseChance: sp.pauseChance, pauseMin: sp.pauseMin, pauseMax: sp.pauseMax, paste };
      const typeMs = paste ? 20000 : Math.round(String(text).length * (sp.charMax + 120) * 1.6) + 15000;
      const res = await safeExec(wv, inPage(typeMarkedInPage, attr, String(text), prof, kind || 'text'), typeMs);
      if (!res) return { ok: false, state: 'KETIK_GAGAL' };
      return res;
    }

    // Mengetik satu kolom form (judul / harga / keterangan) huruf demi huruf, lalu memeriksa hasilnya
    async function typeIntoField(wv, plan, sp) {
      const run = code => safeExec(wv, code, 15000);

      // Setiap percobaan dihitung. Setelah 2 percobaan, skrip form beralih ke pengisian langsung,
      // jadi pengetikan tidak akan mengulang tanpa henti.
      await run(`window.__typeAttempts = window.__typeAttempts || {}; window.__typeAttempts[${JSON.stringify(plan.field)}] = (window.__typeAttempts[${JSON.stringify(plan.field)}] || 0) + 1;`);

      const startUrl = await run('location.href');
      const res = await focusMarkedAndType(wv, 'data-sm-target', plan.text, sp, plan.field === 'price' ? 'price' : 'text');

      let ok = false;
      if (res.ok) {
        const urlNow = await run('location.href');
        if (urlNow === startUrl) {
          const nl = s => String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
          ok = plan.field === 'price'
            ? String(res.value || '').replace(/[^0-9]/g, '') === plan.text
            : nl(res.value) === nl(plan.text);
        }
      }
      // Jeda sebelum pindah ke kolom berikutnya, seperti orang yang berpindah kolom
      await new Promise(r => setTimeout(r, rand(sp.fieldPause[0], sp.fieldPause[1])));
      return ok;
    }

    // Memilih lokasi pada form Tawaran Baru sesuai nama lokasi (dari menu / Excel):
    // 1) KLIK kolom Lokasi  2) KETIK nama lokasi di kolom pencarian  3) PILIH saran yang cocok  4) verifikasi
    function listingLocationOptionInPage(matchesLocation, wanted) {
      const search = document.querySelector('[data-sm-target="1"]');
      const field = document.querySelector('[data-sm-loc="1"]');
      const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible' &&
        !el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]') && !el.matches(':disabled');
      const linked = [search, field].flatMap(el => (el?.getAttribute('aria-controls') || '').split(/\s+/))
        .filter(Boolean).map(id => document.getElementById(id)).filter(visible);
      const dialog = search?.closest('dialog, [role="dialog"]');
      const lists = [...new Set(linked.length ? linked : visible(dialog) ? [dialog] :
        Array.from(document.querySelectorAll('[role="listbox"]')).filter(visible))];
      if (lists.length > 1) return { ambiguous: true };
      // Halaman "Ubah Lokasi" FB mobile: saran berupa div biasa tanpa
      // listbox/dialog — cari se-dokumen elemen teks yang cocok.
      const scope = lists.length ? lists[0] : document;
      const options = Array.from(scope.querySelectorAll('[role="option"], button, [role="button"], a[href], div, span'))
        .filter(el => el !== field && !(search && el.contains(search)) && visible(el) &&
          String(el.innerText || el.textContent || '').trim().length < 120 &&
          matchesLocation(el.innerText || el.textContent, wanted));
      const matches = options.filter(el => !options.some(other => other !== el && el.contains(other)));
      if (matches.length !== 1) return matches.length ? { ambiguous: true } : null;
      const el = matches[0];
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      return { x, y, hit: el.contains(document.elementFromPoint(x, y)) };
    }

    async function selectListingLocation(wv, wanted, sp, query, log) {
      const diag = async (label, sug) => {
        if (!log || !sug) return;
        try { log(`[lokasi-diag] ${label} @${sug.x},${sug.y}: ` + await run(inPage(locationPickerDiagInPage, sug.x, sug.y))); } catch (e) {}
      };
      const q = query || wanted;
      const run = code => safeExec(wv, code, 15000);
      const w = String(wanted).toLowerCase().replace(/\s+/g, ' ').trim();

      const field = await run(inPage(findListingLocationFieldInPage));
      const beforeText = field ? String(field.text || '').toLowerCase().trim() : '';
      let searchEl = null;

      if (!field) {
        searchEl = await run(`(${findLocationSearchInputInPage.toString()})(${marketplaceControl.toString()})`);
        if (!searchEl) return { ok: false, state: 'KOLOM_LOKASI_TIDAK_DITEMUKAN' };
      } else {
        if (locOk(field.text, w)) return { ok: true, state: 'SUDAH_SESUAI' };

        // Ingat input yang ada sekarang (judul, harga, dst.) supaya tidak salah mengetik ke sana
        await run(inPage(markExistingInputsInPage));

        // 1) KLIK kolom Lokasi, lalu tunggu kolom pencarian muncul
        const pt = await run(inPage(prepareTargetInPage, 'data-sm-loc'));
        if (!pt?.hit || !realClickWebview(wv, pt)) return { ok: false, state: 'KLIK_LOKASI_GAGAL' };
        for (let k = 0; k < 5 && !searchEl; k++) {
          await humanWait(700, sp);
          searchEl = await run(`(${findLocationSearchInputInPage.toString()})(${marketplaceControl.toString()})`);
        }
      }

      const inspect = () => run(`(${listingLocationOptionInPage.toString()})(${locOk.toString()}, ${JSON.stringify(wanted)})`);
      const findOption = async attempts => {
        for (let i = 0; i < attempts; i++) {
          const result = await inspect();
          if (result) return result;
          await humanWait(700, sp);
        }
        return null;
      };
      let method = 'nearby';
      let typedOk = true;
      let option = await findOption(3);
      if (!option) {
        method = 'search';
        if (!searchEl) return { ok: false, state: 'KOLOM_CARI_LOKASI_TIDAK_ADA' };
        let typed = await focusMarkedAndType(wv, 'data-sm-target', q, sp, 'text');
        if (!typed.ok) {
          // FB membuat ulang kolom pencarian: tandai ulang lalu ketik sekali lagi.
          searchEl = await run(inPage(findPickerSearchInputInPage)) ||
            await run(`(${findLocationSearchInputInPage.toString()})(${marketplaceControl.toString()})`);
          if (searchEl) typed = await focusMarkedAndType(wv, 'data-sm-target', q, sp, 'text');
        }
        typedOk = typed.ok;
        if (typed.ok) {
          // Cara main: Enter membuka/memfilter hasil, lalu saran teratas dipilih.
          sendKey(wv, 'Enter');
          await humanWait(1200, sp);
          option = await findOption(8);
          if (!option) {
            sendKey(wv, 'Down');
            await humanWait(600, sp);
            option = await findOption(4);
          }
        }
        // Ketik gagal: lanjut ke jalur longgar di bawah, saran bawaan
        // halaman Ubah Lokasi sering sudah memuat lokasi target.
      }
      if (option?.hit && realClickWebview(wv, option)) {
        await humanWait(700, sp);
      } else {
        // Cara main: pencari saran longgar (teks mengandung semua kata
        // target, di bawah kolom cari) + klik sampai terpilih.
        method = 'search-longgar';
        // Habis Enter, pilih saran paling atas (hasil teratas pencarian).
        // Kalau ketik gagal, cari saran yang cocok target, bukan paling atas.
        let sug = typedOk ? await waitTopSuggestion(run, sp, wanted, false)
          : await run(inPage(findLocationSuggestionInPage, wanted));
        if (!sug) {
          for (let i = 0; i < 6 && !sug; i++) {
            sug = await run(inPage(findLocationSuggestionInPage, wanted));
            if (!sug) await humanWait(700, sp);
          }
        }
        if (sug?.text) method += ': ' + String(sug.text).slice(0, 60) + ' @' + sug.x + ',' + sug.y + ' z=' + (wv.__zoom || 1);
        if (!sug) {
          // Enter mungkin sudah memilih & kembali ke form: verifikasi dulu.
          const afterEnter = await run(inPage(findListingLocationFieldInPage));
          if (afterEnter && locOk(afterEnter.text, w)) return { ok: true, state: 'TERVERIFIKASI (enter)', shown: afterEnter.text };
          return { ok: false, state: 'SARAN_LOKASI_TIDAK_ADA' };
        }
        const stillOnPicker = async () => {
          const st = await run(inPage(pageStateInPage));
          return !!(st && (st.picker || (!st.isForm && st.inputCount > 0)));
        };
        await diag('sebelum-klik', sug);
        if (await stillOnPicker()) {
          // Klik skrip pada elemen role=button baris saran dulu: klik asli
          // terbukti menutup picker tanpa menerapkan pilihan (log 19:30).
          const scriptRes = await run(inPage(clickMarkedSuggestionInPage));
          if (log) log('[lokasi-diag] klik-skrip: ' + scriptRes);
          await humanWait(1100, sp);
          await diag('sesudah-klik-skrip', sug);
          if (await stillOnPicker()) {
            await realClickWebviewSlow(wv, sug);
            await humanWait(900, sp);
            await diag('sesudah-klik-baris', sug);
            if (await stillOnPicker()) {
              await clickSuggestionUntilPicked(wv, run, sp, sug, stillOnPicker, wanted, null);
              await diag('sesudah-rangkaian-klik', sug);
            }
          }
        }
        await humanWait(700, sp);
      }

      const conf = (await run(buildCenterScript('confirm'))) || (await run(buildLegacyCenterScript('confirm')));
      if (conf) {
        realClickWebview(wv, conf);
        await humanWait(1500, sp);
      }

      // Tunggu kembali ke form Tawaran Baru
      for (let i = 0; i < 10; i++) {
        const st = await run(inPage(pageStateInPage));
        if (st && st.isForm) break;
        await humanWait(800, sp);
      }

      // 4) Verifikasi: pilihan bisa menempel asinkron, cek ulang s.d. ~3 detik
      let after = null, afterText = '';
      for (let i = 0; i < 6; i++) {
        after = await run(inPage(findListingLocationFieldInPage));
        afterText = after ? String(after.text || '').toLowerCase().trim() : '';
        if (after && (locOk(after.text, w) || (afterText && afterText !== beforeText))) break;
        await humanWait(500, sp);
      }
      if (log) {
        try { log('[lokasi-diag] sesudah-kembali-form: ' + await run(inPage(locationFieldDiagInPage))); } catch (e) {}
      }
      // Saran teratas bisa tampil beda dari ketikan (mis. nama kota induk):
      // berubah dari lokasi awal + mengandung kata target = terpilih.
      const verified = !!(after && (locOk(after.text, w) ||
        (afterText && afterText !== beforeText && w.split(' ').some(tok => tok.length >= 3 && afterText.includes(tok)))));
      if (verified) return { ok: true, state: 'TERVERIFIKASI (' + method + ')', shown: after.text };
      return { ok: false, state: 'LOKASI_TIDAK_BERUBAH (' + method + ') tampil="' + (after ? after.text : '') + '"', shown: after ? after.text : '' };
    }

    // Bila pemilihan lokasi macet di halaman "Ubah Lokasi", kembali ke form Tawaran Baru (Esc / tombol kembali)
    async function recoverFromPicker(wv, sp) {
      for (let i = 0; i < 3; i++) {
        const st = await safeExec(wv, inPage(pageStateInPage), 6000);
        if (st && st.isForm) return true;
        sendKey(wv, 'Escape');
        await humanWait(500, sp);
        await safeExec(wv, 'history.length > 1 && history.back()', 4000);
        await humanWait(1600, sp);
      }
      const st = await safeExec(wv, inPage(pageStateInPage), 6000);
      return !!(st && st.isForm);
    }

    // Setelah iklan terbit: lewati tawaran grup, lalu kembali ke halaman awal Marketplace
    async function finishAfterPublish(wv, accName, sp) {
      const run = code => safeExec(wv, code, 15000);
      let done = false;
      for (let i = 0; i < 15 && !done; i++) {
        await humanWait(i === 0 ? 600 : 1500, sp);
        try {
          const lew = (await run(buildCenterScript('lewati'))) || (await run(buildLegacyCenterScript('lewati')));
          if (lew) {
            realClickWebview(wv, lew);
            logPhoto(accName, 'Klik "Lewati" (tawaran ke grup)');
            await humanWait(1800, sp);
            done = true;
            break;
          }
          const st = await run(inPage(pageStateInPage));
          if (st && !st.isForm && i >= 2) done = true; // sudah keluar dari form
        } catch (e) {}
      }
      if (!done) {
        logPhoto(accName, '⚠️ Belum yakin iklan terbit (form masih tampil), halaman tidak di-reload');
        return;
      }
      try {
        const loaded = waitForWebviewLoad(wv, 20000);
        wv.loadURL(MARKETPLACE_HOME);
        await loaded;
        logPhoto(accName, '🔄 Kembali ke halaman awal Marketplace');
      } catch (e) {
        console.warn('Gagal reload Marketplace:', e && e.message ? e.message : e);
      }
    }

    // ===== MESIN POSTING =====
    // Semua layer berjalan SERENTAK. Tiap layer punya antreannya sendiri dan memproses baris Excel
    // satu per satu (dari baris pertama sampai terakhir) tanpa perlu menekan Next.
    let currentRun = null; // { cancelled, finished }

    function stripPlus(v) {
      return String(v == null ? '' : v).replace(/\+/g, '');
    }

    // 'manual' (pakai form), 'all' (tiap layer memproses semua baris), 'split' (baris dibagi antar layer)
    function getExcelMode() {
      if (excelRows.length === 0) return 'manual';
      const el = document.getElementById('excel-mode');
      return el ? el.value : 'all';
    }

    function waitForWebviewLoad(wv, timeout) {
      return new Promise(resolve => {
        let done = false;
        const fin = () => {
          if (done) return;
          done = true;
          try { wv.removeEventListener('did-stop-loading', fin); } catch (e) {}
          resolve();
        };
        try { wv.addEventListener('did-stop-loading', fin); } catch (e) {}
        setTimeout(fin, timeout || 15000);
      });
    }

    function resolveCategory(rowCategory, fallback) {
      if (!rowCategory) return fallback;
      const want = normHeader(rowCategory);
      const catEl = document.getElementById('post-category');
      const opt = Array.from(catEl.options).find(o => normHeader(o.value) === want || normHeader(o.text) === want);
      return opt ? opt.value : fallback;
    }

    // Skrip yang dijalankan di dalam halaman untuk 1 iklan (tidak diubah isinya, hanya dibungkus fungsi)
    function marketplaceCategoryDiagnosticLogger() {
      const seen = new Set();
      const reasons = ['missing', 'ambiguous', 'opening', 'list-check'];
      const buckets = ['none', 'labeled', 'resolver', 'nearby'];
      const count = value => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 9) : null;
      return diagnostic => {
        if (!diagnostic || typeof diagnostic !== 'object') return;
        const { reason, bucket, visible, candidates, opened, lists } = diagnostic;
        if (!reasons.includes(reason) || !buckets.includes(bucket) || typeof opened !== 'boolean') return;
        const visibleCount = count(visible);
        const candidateCount = count(candidates);
        const listCount = lists === null ? 'unchecked' : count(lists);
        if (visibleCount === null || candidateCount === null || listCount === null || seen.has(reason)) return;
        seen.add(reason);
        logPhoto(null, `[marketplace-category-diag v1] reason=${reason} bucket=${bucket} visible=${visibleCount} candidates=${candidateCount} openAttempted=${opened} scopedLists=${listCount}`);
      };
    }

    function marketplaceCategoryV2Logger() {
      const paths = ['inline-native', 'inline-custom', 'dedicated'];
      const events = ['control-check', 'control-missing', 'control-hidden', 'control-disabled', 'control-ambiguous',
        'picker-click-attempted', 'picker-open-verified', 'list-check', 'list-missing', 'list-ambiguous',
        'option-check', 'option-missing', 'option-ambiguous', 'selection-attempted', 'selection-verified'];
      const numericFields = {
        'control-check': ['visible', 'candidates', 'hidden', 'disabled'],
        'control-hidden': ['count'], 'control-disabled': ['count'], 'control-ambiguous': ['count'],
        'list-check': ['scopedLists'], 'list-ambiguous': ['count'],
        'option-check': ['candidates'], 'option-ambiguous': ['count']
      };
      const boolEvents = new Set(['picker-click-attempted', 'picker-open-verified', 'list-check']);
      const seen = new Set();
      let count = 0;
      return envelope => {
        try {
          if (envelope?.version !== 2 || !Array.isArray(envelope.events)) return;
          for (const item of envelope.events.slice(0, 32)) {
            if (count >= 24) break;
            try {
              const event = item?.event;
              const path = item?.path;
              if (!events.includes(event) || !paths.includes(path)) continue;
              if (path === 'dedicated' && !['selection-attempted', 'selection-verified'].includes(event)) continue;
              const output = [`event=${event}`, `path=${path}`];
              let valid = true;
              for (const key of numericFields[event] || []) {
                const value = item[key];
                if (!Number.isSafeInteger(value) || value < 0) { valid = false; break; }
                output.push(`${key}=${Math.min(value, 9)}`);
              }
              if (boolEvents.has(event)) {
                for (const key of ['openAttempted', 'pickerVerifiedOpen']) {
                  if (typeof item[key] !== 'boolean') { valid = false; break; }
                  output.push(`${key}=${item[key]}`);
                }
              }
              if (!valid || (event === 'picker-click-attempted' && (!item.openAttempted || item.pickerVerifiedOpen)) ||
                  (event === 'picker-open-verified' && !item.pickerVerifiedOpen)) continue;
              const line = output.join(' ');
              if (seen.has(line)) continue;
              seen.add(line);
              count++;
              logPhoto(null, `[marketplace-category-diag v2] ${line}`);
            } catch (e) {}
          }
        } catch (e) {}
      };
    }

    function buildFillScript(d, allowSubmit = false, categoryDiagnostics = false) {
      const categoryTarget = d.categoryTarget;
      const location = d.location;
      const price = d.price;
      const title = d.title;
      const desc = d.desc;
      const photos = { length: d.photoCount };
      return `
          (function() {
${categoryDiagnostics ? `            const observations = [];
            const result = fill();
            if (!observations?.length) return result;
            const envelope = { version: 2, events: observations };
            return { ...(typeof result === 'string' ? { status: result } : result),
              categoryDiagnosticV2: envelope };

            function observe(event, path, counts) {
              if (!observations || observations.length >= 4) return;
              try { observations.push({ event, path, ...counts }); } catch (e) {}
            }

            function fill() {
` : ''}            function simulateClick(el) {
              if (!el) return;
              el.focus();
              ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'].forEach(type => {
                let evt;
                if (type.startsWith('pointer')) {
                  evt = new PointerEvent(type, { bubbles: true, cancelable: true, view: window, pointerId: 1, pointerType: 'touch' });
                } else {
                  evt = new MouseEvent(type, { bubbles: true, cancelable: true, view: window });
                }
                el.dispatchEvent(evt);
              });
            }

            function isVisible(el) {
              if (!el) return false;
              const r = el.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) return false;
              const st = getComputedStyle(el);
              return st.display !== 'none' && st.visibility !== 'hidden';
            }

            function digitsOf(v) {
              return String(v || '').replace(/[^0-9]/g, '');
            }

            function setReactInputValue(el, val) {
              if (!el) return false;
              el.focus();
              const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
              const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value').set;
              nativeSetter.call(el, val);
              el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: String(val) }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            }

            // Khusus harga: ketik seperti pengguna (execCommand) supaya input berformat Rp/titik tetap menerima,
            // lalu fallback ke native setter bila nilai belum masuk.
            function setPriceValue(el, val) {
              if (!el) return false;
              el.focus();
              try { el.select(); } catch (e) {}
              let ok = false;
              try { ok = document.execCommand('insertText', false, String(val)); } catch (e) {}
              if (!ok || digitsOf(el.value) !== String(val)) {
                setReactInputValue(el, String(val));
              }
              el.dispatchEvent(new Event('blur', { bubbles: true }));
              return digitsOf(el.value) === String(val);
            }

            function labelTextFor(el) {
              let txt = [
                el.getAttribute('aria-label'), el.placeholder, el.name, el.id, el.getAttribute('autocomplete')
              ].filter(Boolean).join(' ');
              const lbId = el.getAttribute('aria-labelledby');
              if (lbId) {
                lbId.split(' ').forEach(id => {
                  const n = document.getElementById(id);
                  if (n) txt += ' ' + n.textContent;
                });
              }
              if (el.id) {
                const lb = document.querySelector('label[for="' + el.id + '"]');
                if (lb) txt += ' ' + lb.textContent;
              }
              const wrapLabel = el.closest('label');
              if (wrapLabel) txt += ' ' + wrapLabel.textContent;
              // Teks pendek di pembungkus terdekat (label berupa span/div, bukan <label>)
              let p = el.parentElement;
              for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
                const t = (p.textContent || '').trim();
                if (t.length > 0 && t.length <= 25) { txt += ' ' + t; break; }
              }
              return txt.toLowerCase();
            }

            function findFormFields() {
              const normalize = value => String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\\s+/g, ' ');
              const cleanLabel = value => normalize(value).replace(/\\s*\\((?:rp|idr)\\)\\s*$/i, '').replace(/[?:*]+$/g, '').trim();
              const aliases = {
                title: ['title', 'judul', 'apa yang anda jual', 'apa yang anda jual?', 'what are you selling', 'what are you selling?', 'título'],
                price: ['price', 'harga', 'harga (rp)', 'rp', 'idr', 'precio'],
                description: ['description', 'keterangan', 'deskripsi', 'descripción']
              };
              const candidates = Array.from(document.querySelectorAll('input, textarea')).filter(el =>
                (el.tagName === 'TEXTAREA' || ['text', 'number', 'tel'].includes(el.type)) &&
                !el.readOnly && !el.matches(':disabled') &&
                !el.closest('[inert], [hidden], [aria-hidden="true"], [aria-disabled="true"]') && isVisible(el));
              const nearbyTexts = el => {
                const out = [];
                try {
                  let p = el.parentElement;
                  for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
                    const kids = p.children ? Array.from(p.children) : [];
                    for (const child of kids) {
                      if (!child || child === el || (child.contains && child.contains(el))) continue;
                      const t = cleanLabel(child.textContent);
                      if (t && t.length <= 40) out.push(t);
                    }
                    const pt = cleanLabel(p.textContent);
                    if (pt && pt.length <= 40) out.push(pt);
                  }
                } catch (e) {}
                return out;
              };
              const ranked = candidates.map(el => {
                const identifiers = [el.id, el.name].map(normalize);
                const labelIds = (el.getAttribute('aria-labelledby') || '').trim().split(/\\s+/).filter(Boolean);
                const linkedText = labelIds.map(id => document.getElementById(id)?.textContent || '').join(' ');
                const labels = [linkedText, el.getAttribute('aria-label'),
                  ...Array.from(el.labels || [], label => label.textContent)].map(cleanLabel);
                return { el, identifiers, labels, placeholder: cleanLabel(el.placeholder), nearby: nearbyTexts(el) };
              });
              function resolve(key) {
                const matches = ranked.filter(({ el }) => key === 'description' ? el.tagName === 'TEXTAREA' :
                  el.tagName === 'INPUT' && (key !== 'title' || el.type === 'text'));
                const tiers = [
                  row => row.identifiers.includes(key),
                  row => row.labels.some(label => aliases[key].includes(label)),
                  row => aliases[key].includes(row.placeholder),
                  row => row.nearby.some(label => aliases[key].includes(label))
                ];
                for (const test of tiers) {
                  const found = matches.filter(test);
                  if (found.length) return { el: found.length === 1 ? found[0].el : null, ambiguous: found.length > 1 };
                }
                return { el: null, ambiguous: false };
              }
              const title = resolve('title');
              const price = resolve('price');
              const desc = resolve('description');
              const selected = [title.el, price.el, desc.el].filter(Boolean);
              const scopes = new Set(selected.map(el => el.form).filter(Boolean));
              return { titleEl: title.el, priceEl: price.el, descEl: desc.el,
                ambiguous: title.ambiguous || price.ambiguous || desc.ambiguous ||
                  new Set(selected).size !== selected.length || scopes.size > 1 };
            }

            // Layar belum login (halaman masuk Facebook): jangan isi apa pun
            if (document.querySelector('input[type="password"]')) return 'NOT_LOGGED_IN';

            const resolveControl = ${marketplaceControl.toString()};
            const targetCategory = ${JSON.stringify(categoryTarget)};
            const targetLoc = ${JSON.stringify(location)};

            const photosExpected = ${photos.length > 0};
            const photoPreviewSnapshot = ${photoPreviewSnapshot.toString()};
            const photoStatus = photosExpected ? (${marketplacePhotoStatus.toString()})(window.__marketplacePhoto, Date.now(), resolveControl, ${resolvePhotoTarget.toString()}) : 'PHOTO_VERIFIED';
            // Dialog "Unggah foto" (cara main): interceptor sudah armed,
            // minta aplikasi klik asli tombolnya; input FB yang diklik
            // sesudahnya dicegat interceptor.
            // Dialog error unggah FB ("Gagal Mengunggah File ... kurang dari
            // 20MB"): jangan menunggu timeout pratinjau, tangani segera.
            if (photosExpected && window.__marketplacePhoto &&
                Array.from(document.querySelectorAll('div, span, h1, h2, [role="heading"], [role="alertdialog"]'))
                  .some(el => /^(gagal mengunggah file|failed to upload( file)?|upload failed)$/i.test((el.innerText ?? el.textContent ?? '').trim()))) return 'PHOTO_UPLOAD_ERROR';
            if (photosExpected && window.__marketplacePhoto?.phase === 'armed' && resolveControl('unggah').el) return 'PHOTO_UPLOAD_MODAL';
            const preview = resolveControl('preview');
            // Header "Pratinjau" FB mobile sering div biasa, bukan heading;
            // deteksi longgar cara main: teks persis Pratinjau + Simpan.
            const legacyPreview = photosExpected && window.__marketplacePhoto &&
              Array.from(document.querySelectorAll('div, span, h1, h2, [role="heading"], header'))
                .some(el => /^(pratinjau|preview)$/i.test((el.innerText ?? el.textContent ?? '').trim())) &&
              Array.from(document.querySelectorAll('button, [role="button"], div, span'))
                .some(el => /^(simpan|save)$/i.test((el.innerText ?? el.textContent ?? '').trim()));
            if (legacyPreview) return 'PHOTO_PREVIEW';
            if (photosExpected && preview.ambiguous) return 'WAITING_PHOTO_PREVIEW';
            if (photosExpected && preview.el) {
              if (!resolveControl('simpan').el) return 'WAITING_PHOTO_PREVIEW';
              return 'PHOTO_PREVIEW';
            }
            if (photosExpected && photoStatus !== 'PHOTO_VERIFIED' && photoStatus !== 'NEED_PHOTOS') return photoStatus;

            const morePlaces = resolveControl('morePlaces');
            if (morePlaces.ambiguous) return 'WAITING_SKIP';
            if (morePlaces.el) {
              const skipBtn = resolveControl('lewati').el;
              if (!skipBtn || window.__skipClickAttempted) return 'WAITING_SKIP';
              window.__skipClickAttempted = true;
              simulateClick(skipBtn);
              return 'SKIPPED';
            }

            const categoryPage = resolveControl('categoryPage');
            if (categoryPage.ambiguous) return 'WAITING_CATEGORY_RETURN';
            if (categoryPage.el) {
              if (!window.__categoryClickAttempted) {
                const optionEl = resolveControl('option', document, targetCategory).el;

                if (optionEl) {
                  window.__categoryClickAttempted = true;
                  simulateClick(optionEl);
${categoryDiagnostics ? `                  observe('selection-attempted', 'dedicated');
` : ''}                  return 'CATEGORY_CLICKED';
                }
              }
              return 'WAITING_CATEGORY_RETURN';
            }

            // Halaman pencarian lokasi ditangani aplikasi (klik & ketik asli), bukan skrip ini
            const fields = findFormFields();
            const locationSearch = resolveControl('locationSearch');
            if (locationSearch.ambiguous) return 'WAITING_LOCATION_CONTROL';
            const titleEl = fields.titleEl;
            const priceEl = fields.priceEl;
            const descEl = fields.descEl;
            const targetPrice = ${JSON.stringify(price)};

            const targetTitle = ${JSON.stringify(title)};
            const targetDesc = ${JSON.stringify(desc)};
            const attempts = window.__typeAttempts || {};
            const normNl = s => String(s == null ? '' : s).replace(/\\r\\n/g, '\\n').trim();

            // Rencana pengetikan untuk aplikasi: kolom mana, teks apa, dan posisinya (klik & ketik asli)
            function planType(field, el, text) {
              // Tandai kolom target; aplikasi mengukur ulang posisinya tepat sebelum klik dan memastikan klik mengenai kolom ini
              try {
                Array.from(document.querySelectorAll('[data-sm-target]')).forEach(function (x) { x.removeAttribute('data-sm-target'); });
              } catch (e) {}
              el.setAttribute('data-sm-target', '1');
              try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
              window.__typePlan = { field: field, text: text };
            }

            const path = window.location?.pathname || (window.location?.href ? new URL(window.location.href).pathname : '');
            const onCreateRoute = /^\\/marketplace\\/(?:selling\\/)?create(?:\\/|$)/.test(path);
            if (locationSearch.el && !titleEl && !fields.ambiguous && (!targetCategory || !onCreateRoute)) return 'WAITING_LOCATION_PICKER';
            // Urutan seperti branch main: unggah foto dulu, baru isi form,
            // kategori, dan lokasi. Foto tidak lagi menunggu gerbang lain.
            if (photosExpected && photoStatus === 'NEED_PHOTOS' && (titleEl || priceEl)) return 'NEED_PHOTOS';
            if (!fields.ambiguous && (titleEl || priceEl || descEl || (targetCategory && onCreateRoute))) {
              if (titleEl && normNl(titleEl.value) !== normNl(targetTitle)) {
                if ((attempts.title || 0) >= 2) setReactInputValue(titleEl, targetTitle);
                else { planType('title', titleEl, targetTitle); return 'NEED_TYPING'; }
              }

              if (priceEl && digitsOf(priceEl.value) !== targetPrice) {
                if ((attempts.price || 0) >= 2) {
                  const okPrice = setPriceValue(priceEl, targetPrice);
                  if (!okPrice) return 'PRICE_RETRY';
                } else { planType('price', priceEl, targetPrice); return 'NEED_TYPING'; }
              }

              if (descEl && normNl(descEl.value) !== normNl(targetDesc)) {
                if ((attempts.desc || 0) >= 2) setReactInputValue(descEl, targetDesc);
                else { planType('desc', descEl, targetDesc); return 'NEED_TYPING'; }
              }

              if (targetCategory && !window.__categoryLegacyVerified) {
                const scope = titleEl?.form || priceEl?.form || document;
                const normalizeCategory = value => String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\\s+/g, ' ');
                const wanted = normalizeCategory(targetCategory);
                const categoryLabels = ['category', 'kategori', 'categoría'];
                const categoryControlSelector = 'select, [role="combobox"], button, [role="button"], a[href]';
${categoryDiagnostics ? `                let hidden = 0;
                let disabled = 0;
                const visibleCatControls = Array.from(scope.querySelectorAll(categoryControlSelector)).filter(el => {
                  const visible = isVisible(el);
                  const hiddenState = !visible || Boolean(el.closest('[hidden], [inert], [aria-hidden="true"]'));
                  const disabledState = el.matches(':disabled') || Boolean(el.closest('[aria-disabled="true"]'));
                  const eligible = visible && !el.matches(':disabled') &&
                    !el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]');
                  if (observations && !eligible) {
                    if (hiddenState) hidden = Math.min(9, hidden + 1);
                    if (disabledState) disabled = Math.min(9, disabled + 1);
                  }
                  return eligible;
                });
                const observeControl = (candidates, path = 'inline-custom') => {
                  observe('control-check', path, {
                    visible: Math.min(9, visibleCatControls.length), candidates: Math.min(9, candidates), hidden, disabled
                  });
                  if (hidden) observe('control-hidden', path, { count: hidden });
                  if (disabled) observe('control-disabled', path, { count: disabled });
                };
` : `                const visibleCatControls = Array.from(scope.querySelectorAll(categoryControlSelector)).filter(el =>
                  isVisible(el) && !el.matches(':disabled') &&
                  !el.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]'));
`}                let controls = visibleCatControls.filter(el => {
                  const linked = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean)
                    .map(id => document.getElementById(id)?.textContent || '');
                  return [el.id, el.getAttribute('name'), el.getAttribute('aria-label'), ...linked,
                    ...Array.from(el.labels || [], label => label.textContent)]
                    .some(label => categoryLabels.includes(normalizeCategory(label)));
                });
                let bucket = controls.length ? 'labeled' : 'none';
                const categoryWait = (status, reason, lists = null, candidates = controls.length) => {
                  if (!${categoryDiagnostics}) return status;
                  return { status, categoryDiagnostic: { reason, bucket,
                    visible: Math.min(visibleCatControls.length, 9), candidates: Math.min(candidates, 9),
                    opened: Boolean(window.__categoryListsBefore), lists: lists === null ? null : Math.min(lists, 9) } };
                };
                if (!controls.length) {
                  const picker = resolveControl('category', scope);
                  if (picker.ambiguous) {
                    // Resolver ketat ambigu (mis. form sisa percobaan sebelumnya):
                    // lanjut ke jalur legacy Pilih di bawah, yang tetap
                    // fail-closed kalau "Pilih" dekat Kategori tidak tunggal.
                    bucket = 'resolver';
${categoryDiagnostics ? `                    observeControl(picker.candidateCount, 'inline-custom');
                    observe('control-ambiguous', 'inline-custom', { count: Math.min(9, picker.candidateCount) });
` : ''}                  }
                  if (picker.el) { controls = [picker.el]; bucket = 'resolver'; }
                }
                if (!controls.length) {
                  const adjacent = new Set();
                  for (const label of scope.querySelectorAll('span, div, label')) {
                    if (!categoryLabels.includes(normalizeCategory(label.innerText ?? label.textContent)) ||
                        !isVisible(label) || label.closest('[hidden], [inert], [aria-hidden="true"], ' + categoryControlSelector)) continue;
                    const wrapper = label.parentElement;
                    const trigger = wrapper?.nextElementSibling;
                    if (!trigger) continue;
                    for (const el of visibleCatControls) {
                      if (el === trigger || el.parentElement === trigger) adjacent.add(el);
                    }
                  }
                  controls = visibleCatControls.filter(el => {
                    if (adjacent.has(el)) return true;
                    try {
                      let p = el.parentElement;
                      for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
                        const kids = p.children ? Array.from(p.children) : [];
                        if (kids.some(c => c !== el && !(c.contains && c.contains(el)) && categoryLabels.includes(normalizeCategory(c.textContent)))) return true;
                      }
                    } catch (e) {}
                    return false;
                  });
                }
                if (bucket === 'none' && controls.length) bucket = 'nearby';
                if (controls.length !== 1) {
                  // Fallback jalur lama (branch main), juga saat resolver ketat
                  // ambigu (controls=2 dari form sisa): baris kategori FB mobile
                  // tampil sebagai label "Kategori" + elemen "Pilih" (div/span,
                  // sering di luar <form> judul/harga), bukan kontrol berlabel
                  // kategori, sehingga resolver ketat di atas tidak menemukannya
                  // (candidates=0) dan antrean berhenti di WAITING_CATEGORY_CONTROL.
                  // Klik "Pilih" membuka halaman "Ubah Kategori" yang ditangani
                  // di atas; __categoryClickAttempted jangan diset di sini agar
                  // opsi kategori di halaman itu tetap bisa diklik.
                  const legacyLabels = ['pilih', 'select', 'choose'];
                  const legacyCandidates = Array.from(document.querySelectorAll('div, span, button, a, [role="button"]'))
                    .filter(el => legacyLabels.includes(normalizeCategory(el.innerText ?? el.textContent)) &&
                      isVisible(el) && !(el.closest && el.closest('[hidden], [inert], [aria-hidden="true"]')));
                  const innermost = legacyCandidates.filter(el =>
                    !el.contains || !legacyCandidates.some(other => other !== el && el.contains(other)));
                  const nearCategory = innermost.filter(el => {
                    let p = el.parentElement;
                    for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
                      const t = normalizeCategory(p.textContent);
                      if (t.length <= 120 && categoryLabels.some(label => t.includes(label))) return true;
                    }
                    return false;
                  });
                  const legacyPicker = nearCategory.length === 1 ? nearCategory[0]
                    : (innermost.length === 1 ? innermost[0] : null);
                  if (window.__categoryClickAttempted) {
                    // Opsi kategori sudah diklik di halaman "Ubah Kategori" dan
                    // form tampil lagi, tetapi baris kategori tetap bukan kontrol
                    // yang dikenali resolver ketat (candidates=0). Kalau nilai
                    // target terlihat di baris kategori, atau elemen "Pilih"
                    // sudah hilang (baris berubah jadi nilai terpilih), kategori
                    // dianggap terverifikasi jalur lama; jangan menunggu timeout.
                    const selectedEls = Array.from(document.querySelectorAll('div, span, button, a, [role="button"]'))
                      .filter(el => normalizeCategory(el.innerText ?? el.textContent) === wanted &&
                        isVisible(el) && !(el.closest && el.closest('[hidden], [inert], [aria-hidden="true"]')));
                    const selectedNearCategory = selectedEls.some(el => {
                      let p = el.parentElement;
                      for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
                        const t = normalizeCategory(p.textContent);
                        if (t.length <= 120 && categoryLabels.some(label => t.includes(label))) return true;
                      }
                      return false;
                    });
                    if (selectedNearCategory || selectedEls.length === 1 || !legacyPicker) {
${categoryDiagnostics ? `                      observe('selection-verified', 'dedicated');
` : ''}                      return 'CATEGORY_LEGACY_VERIFIED';
                    }
                    // "Pilih" masih ada: pilihan belum menempel, coba lagi di bawah.
                  }
                  if (legacyPicker) {
                    if ((window.__legacyCategoryPickerTries || 0) < 3 &&
                        Date.now() - (window.__legacyCategoryPickerAt || 0) >= 4000) {
                      window.__legacyCategoryPickerTries = (window.__legacyCategoryPickerTries || 0) + 1;
                      window.__legacyCategoryPickerAt = Date.now();
                      window.__categoryClickAttempted = false;
                      simulateClick(legacyPicker);
                      if (legacyPicker.parentElement) simulateClick(legacyPicker.parentElement);
${categoryDiagnostics ? `                      observe('picker-click-attempted', 'inline-custom', { openAttempted: true, pickerVerifiedOpen: false });
` : ''}                      return 'CATEGORY_CLICKED';
                    }
                    return 'WAITING_CATEGORY_RETURN';
                  }
                }
                if (controls.length !== 1) {
${categoryDiagnostics ? `                  observeControl(controls.length);
                  if (controls.length) observe('control-ambiguous', 'inline-custom', { count: Math.min(9, controls.length) });
                  else observe('control-missing', 'inline-custom');
` : ''}                  return categoryWait('WAITING_CATEGORY_CONTROL', controls.length ? 'ambiguous' : 'missing');
                }
                const control = controls[0];
                const native = control.tagName === 'SELECT';
${categoryDiagnostics ? `                const categoryPath = native ? 'inline-native' : 'inline-custom';
                const observeCheckedControl = () => observeControl(1, categoryPath);
` : ''}                const expanded = control.getAttribute('aria-expanded') === 'true';
                const selected = native ? control.selectedOptions[0] : null;
                const selection = native ? selected?.textContent :
                  (control.tagName === 'INPUT' ? control.value : (control.innerText ?? control.textContent));
                const listId = control.getAttribute('aria-controls');
                const list = listId && document.getElementById(listId);
                const picked = list ? Array.from(list.querySelectorAll('[role="option"][aria-selected="true"]')) : [];
${categoryDiagnostics ? `                observeCheckedControl();
` : ''}                const verified = native
                  ? selected?.value && !selected.matches(':disabled') && normalizeCategory(selection) === wanted
                  : !expanded && (normalizeCategory(selection) === wanted || categoryLabels.some(label =>
                      normalizeCategory(selection) === label + ' ' + wanted)) && (picked.length
                    ? picked.length === 1 && normalizeCategory(picked[0].textContent) === wanted
                    : control.tagName !== 'INPUT');
                if (!verified) {
                  if (Date.now() - (window.__categoryActionAt || 0) < 2500) return 'WAITING_CATEGORY_VALUE';
                  if ((window.__categoryActions || 0) >= 4) return 'WAITING_CATEGORY_VALUE';
                  let opening = false;
                  if (native) {
                    const matches = Array.from(control.options).filter(option => option.value && !option.matches(':disabled') &&
                      normalizeCategory(option.textContent) === wanted);
${categoryDiagnostics ? `                    observeCheckedControl();
                    observe('option-check', categoryPath, { candidates: Math.min(9, matches.length) });
` : ''}                    if (matches.length !== 1) return 'WAITING_CATEGORY_OPTION';
                    control.selectedIndex = Array.from(control.options).indexOf(matches[0]);
                    control.dispatchEvent(new Event('input', { bubbles: true }));
                    control.dispatchEvent(new Event('change', { bubbles: true }));
${categoryDiagnostics ? `                    observe('selection-attempted', categoryPath);
` : ''}                  } else {
                    const lists = list ? [list].filter(isVisible) : Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]'))
                      .filter(el => isVisible(el) && !el.closest('[hidden], [inert], [aria-hidden="true"]') &&
                        (!window.__categoryListsBefore || !window.__categoryListsBefore.has(el)));
${categoryDiagnostics ? `                    const openAttempted = Boolean(window.__categoryListsBefore);
                    const pickerVerifiedOpen = Boolean(expanded || (openAttempted && lists.length));
                    const openState = { openAttempted, pickerVerifiedOpen };
                    if (pickerVerifiedOpen) observe('picker-open-verified', categoryPath, openState);
                    observe('list-check', categoryPath, { scopedLists: Math.min(9, lists.length), ...openState });
` : ''}                    if (expanded || (window.__categoryListsBefore && lists.length)) {
${categoryDiagnostics ? `                      if (!lists.length) observe('list-missing', categoryPath);
                      if (lists.length > 1) observe('list-ambiguous', categoryPath, { count: Math.min(9, lists.length) });
` : ''}                      if (lists.length !== 1) return categoryWait('WAITING_CATEGORY_OPTION', 'list-check', lists.length);
${categoryDiagnostics ? `                      const optionResult = resolveControl('option', lists[0], targetCategory);
                      const option = optionResult.el;
                      observe('option-check', categoryPath, { candidates: Math.min(9, optionResult.candidateCount ?? Number(Boolean(option))) });
                      if (optionResult.ambiguous) observe('option-ambiguous', categoryPath, { count: Math.min(9, optionResult.candidateCount || 0) });
                      else if (!option) observe('option-missing', categoryPath);
` : `                      const option = resolveControl('option', lists[0], targetCategory).el;
`}                      if (!option) return categoryWait('WAITING_CATEGORY_OPTION', 'list-check', lists.length);
                      simulateClick(option);
${categoryDiagnostics ? `                      observe('selection-attempted', categoryPath);
` : ''}                    } else {
${categoryDiagnostics ? `                      observeCheckedControl();
` : ''}                      if (window.__categoryListsBefore) return categoryWait('WAITING_CATEGORY_OPTION', 'list-check', lists.length);
                      window.__categoryListsBefore = new Set(Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]')).filter(isVisible));
                      simulateClick(control);
${categoryDiagnostics ? `                      observe('picker-click-attempted', categoryPath, { openAttempted: true, pickerVerifiedOpen: false });
` : ''}                      opening = true;
                    }
                  }
                  window.__categoryActions = (window.__categoryActions || 0) + 1;
                  window.__categoryActionAt = Date.now();
                  return opening ? categoryWait('WAITING_CATEGORY_VALUE', 'opening') : 'WAITING_CATEGORY_VALUE';
                }
${categoryDiagnostics ? `                observe('selection-verified', categoryPath);
` : ''}              }

              if (!titleEl || !priceEl || (targetDesc && !descEl)) return 'WAITING_LISTING_FIELDS';
              window.__listingFieldsWaitAt = 0;
              // Lokasi iklan sesuai menu / Excel: dikerjakan aplikasi (klik & ketik asli), publikasi menunggu sampai selesai
              if (targetLoc && !(window.__locationDone || sessionStorage.getItem('__smLocDone') === '1')) {
                return 'NEED_LOCATION';
              }
              // Cek ulang lokasi tepat sebelum publikasi (form bisa mengembalikan lokasi bawaan)
              if (targetLoc && !window.__locVerified) return 'VERIFY_LOCATION';

              if (digitsOf(priceEl.value) !== targetPrice) return 'PRICE_RETRY';
              if (normNl(titleEl.value) !== normNl(targetTitle) ||
                  (descEl && normNl(descEl.value) !== normNl(targetDesc))) return 'WAITING_LISTING_VALUES';
              if (photoStatus !== 'PHOTO_VERIFIED') return photoStatus;
              // Foto terverifikasi di awal bisa hilang setelah navigasi
              // Ubah Kategori/Ubah Lokasi (form diganti FB). Status fase
              // 'verified' adalah cache, bukan bukti ubin masih ada:
              // cek DOM sesaat sebelum publikasi.
              if (photosExpected) {
                const validation = Array.from(document.querySelectorAll('div, span'))
                  .some(el => isVisible(el) && /^(pilih foto untuk melanjutkan\.?|please (add|choose) a photo.*)$/i
                    .test((el.innerText ?? el.textContent ?? '').trim()));
                const state = window.__marketplacePhoto;
                const snap = state ? photoPreviewSnapshot(state) : null;
                const tiles = snap && state.baseline
                  ? [...snap].filter(src => !state.baseline.has(src)).length : -1;
                if (validation || tiles === 0) return 'PHOTO_MISSING_AT_PUBLISH';
              }

              const pubBtn = resolveControl('publish', titleEl.form || document).el;

              if (pubBtn) {
                if (!${allowSubmit}) return 'READY_TO_SUBMIT';
                if (window.__marketplaceSubmitDispatched) return 'SUBMIT_DISPATCHED';
                window.__marketplaceSubmitDispatched = true;
                simulateClick(pubBtn);
                return 'SUBMIT_DISPATCHED';
              }

              return 'ALL_DONE';
            }

            if (fields.ambiguous) return 'WAITING_LISTING_FIELDS';
            const createHeading = Array.from(document.querySelectorAll('h1, h2, [role="heading"]')).some(el =>
              isVisible(el) && /^(tawaran baru|new listing|create (a )?listing)$/i.test(el.textContent.trim()));
            if (!titleEl && !priceEl && !descEl && !fields.ambiguous &&
                (onCreateRoute || createHeading)) {
              window.__listingFieldsWaitAt = window.__listingFieldsWaitAt || Date.now();
              if (Date.now() - window.__listingFieldsWaitAt < 30000) return 'WAITING_LISTING_FIELDS';
              return 'LISTING_FIELDS_UNAVAILABLE';
            }
            window.__listingFieldsWaitAt = 0;

            const isNavigating = sessionStorage.getItem('__isNavigatingToSell');
       
            if (!isNavigating) {
              const sell = resolveControl('jual');
              if (sell.ambiguous) return 'WAITING_SELL_CONTROL';
              sessionStorage.setItem('__isNavigatingToSell', 'true');
              const sellBtn = sell.el;

              if (sellBtn) {
                simulateClick(sellBtn);
              } else if (!window.location.href.includes('/selling/create')) {
                window.location.href = 'https://mbasic.facebook.com/marketplace/selling/create/';
              }
              return 'NAVIGATING';
            }

            return 'WAITING';
${categoryDiagnostics ? `            }
` : ''}          })();
        `;
    }

    // Selesaikan kolom listing sebelum mengunggah foto, lalu verifikasi sebelum publikasi.
    async function postOneListing(acc, wv, d, photos, sp, run) {
      const log = m => logPhoto(acc.name, m);
      const accSt = (ACC_STATE[acc.id] = ACC_STATE[acc.id] || {});
      // Makin sering lokasi gagal, makin lambat jeda & batas waktunya (Facebook sedang berat / membatasi)
      sp = Object.assign({}, sp, { mult: sp.mult * (1 + 0.4 * Math.min(accSt.locFails || 0, 4)) });
      accSt.posted = (accSt.posted || 0) + 1;
      if (accSt.posted % 8 === 0) { // kebersihan layar + istirahat tiap 8 iklan, mencegah macet setelah banyak iklan
        try { wv.loadURL('about:blank'); if (wv.clearHistory) wv.clearHistory(); } catch (e) {}
        log('🧹 Bersihkan layar & istirahat sejenak (cegah macet setelah banyak iklan)');
        await humanWait(rand(15000, 30000), sp);
      }

      // LOKASI MENGIKUTI EXCEL, DIPILIH DI DALAM FORM "Tawaran Baru" UNTUK SETIAP IKLAN.
      // Tidak ada lagi penggantian lokasi di beranda Marketplace & tidak ada cache lokasi antar iklan:
      // setiap baris Excel membuka form baru, lalu kolom "Lokasi" di form dipilih sesuai kolom lokasi baris itu.
      const wantLoc = String(d.location || '').trim();
      if (!wantLoc) {
        log('⚠️ Lokasi KOSONG pada form/Excel (kolom "lokasi"), iklan akan memakai lokasi bawaan akun');
      } else {
        log(`📍 Lokasi iklan ini (Excel): "${wantLoc}" — akan dipilih di dalam form`);
      }

      // Mulai dari halaman awal Marketplace supaya tiap iklan dimulai dari keadaan bersih
      try {
        const loaded = waitForWebviewLoad(wv, 20000);
        wv.loadURL(MARKETPLACE_HOME);
        await loaded;
      } catch (e) {
        console.warn(`[${acc.id}] gagal memuat Marketplace:`, e && e.message ? e.message : e);
      }
      await humanWait(1200, sp);
      try {
        // R-45.4 fix 3: reset state mesin foto memakai SNIPPET YANG SAMA dengan
        // pemulihan state basi (buildMarketplacePhotoResetScript).
        await safeExec(wv, "sessionStorage.removeItem('__isNavigatingToSell'); " + buildMarketplacePhotoResetScript().replace(/; true$/, ';') + " window.__categoryClickAttempted = false; window.__locationClickAttempted = false; window.__skipClickAttempted = false; window.__typeAttempts = {}; window.__typePlan = null; window.__locationDone = false; window.__locVerified = false; window.__listingFieldsWaitAt = 0; sessionStorage.removeItem('__smLocDone');");
      } catch (e) {}

      try {
        await safeExec(wv, 'window.__categoryActions = 0; window.__categoryActionAt = 0; window.__categoryListsBefore = null; window.__legacyCategoryPickerTries = 0; window.__legacyCategoryPickerAt = 0; window.__categoryLegacyVerified = false; window.__listingFieldsWaitAt = 0;');
      } catch (e) {}
      const fillScript = buildFillScript({
        categoryTarget: d.categoryTarget, location: d.location, price: d.price,
        title: d.title, desc: d.desc, photoCount: photos.length
      }, false, true);
      const logCategoryDiagnostic = marketplaceCategoryDiagnosticLogger();
      const logCategoryObservation = marketplaceCategoryV2Logger();
      const readFillStatus = response => {
        if (response && typeof response === 'object') {
          if (response.categoryDiagnostic) logCategoryDiagnostic(response.categoryDiagnostic);
          if (response.categoryDiagnosticV2) logCategoryObservation(response.categoryDiagnosticV2);
          return response.status;
        }
        return response;
      };

      let loopCount = 0;
      let lastSaveClick = 0;
      let lastUploadClick = 0;
      let photoUploadStarted = false;
      let photoReuploadDone = false;
      let photoFailReason = null;
      let locAttempts = 0;
      let locVerifyFails = 0;
      let locationFailed = false;
      let nullStreak = 0;
      let categoryWaitSince = null;
      let result = 'GAGAL: waktu habis';

      const jobDeadline = Date.now() + 6 * 60 * 1000 * Math.max(1, sp.mult);
      let lastStatus = null, sameSince = Date.now(), navTries = 0, lastNavAct = 0, pickerTries = 0, lastPickerAct = 0;
      while (!run.cancelled && loopCount < 220 && Date.now() < jobDeadline) {
        loopCount++;
        let status = null;
        try {
          status = readFillStatus(await safeExec(wv, fillScript, 25000));
        } catch (err) {
          console.warn(`[${acc.id}] proses error:`, err && err.message ? err.message : err);
        }

        if (status === 'READY_TO_SUBMIT') {
          // Konfirmasi terbit: teks status ATAU halaman tawaran grup
          // ("Tawarkan di lebih banyak tempat" + Lewati/Bagikan) — halaman
          // itu hanya muncul setelah iklan benar-benar terbit.
          const confirmation = `(() => {
            const vis = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
            const published = Array.from(document.querySelectorAll('[role="status"], [role="alert"]')).some(el =>
              vis(el) && /^(listing published|your listing (?:was|has been) published|tawaran (?:berhasil|telah) dipublikasikan)[.!]?$/i.test(el.textContent.trim()));
            if (published) return 'published';
            const texts = Array.from(document.querySelectorAll('div, span, button, a, [role="button"], h1, h2'))
              .filter(vis).map(el => String(el.innerText || el.textContent || '').toLowerCase().replace(/\\s+/g, ' ').trim());
            const groupPage = texts.some(t => t === 'tawarkan di lebih banyak tempat' ||
              t.startsWith('anda bisa menawarkan di hingga')) ||
              (texts.includes('lewati') && texts.includes('bagikan'));
            return groupPage ? 'group' : false;
          })()`;
          const beforeSubmit = await safeExec(wv, confirmation, 5000);
          if (beforeSubmit !== false) {
            result = 'GAGAL: konfirmasi publikasi tidak siap';
            break;
          }
          if (run.cancelled) break;
          // Claim the attempt before crossing into the guest. A timeout can hide a dispatched click.
          result = 'SUBMIT_UNCONFIRMED';
          const dispatched = readFillStatus(await safeExec(wv, buildFillScript({ ...d, photoCount: photos.length }, true, true), 25000).catch(() => null));
          if (dispatched && dispatched !== 'SUBMIT_DISPATCHED') {
            result = dispatched.startsWith('WAITING_CATEGORY_')
              ? 'CATEGORY_MANUAL_REQUIRED'
              : dispatched === 'PHOTO_MISSING_AT_PUBLISH' ? 'GAGAL: foto'
              : 'GAGAL: form berubah sebelum publikasi';
            break;
          }
          const confirmUntil = Date.now() + 20000;
          while (!run.cancelled && Date.now() < confirmUntil) {
            const conf = await safeExec(wv, confirmation, 4000).catch(() => null);
            if (conf === 'published' || conf === 'group') {
              log(conf === 'group' ? '✅ Dipublikasikan (halaman tawaran grup)' : '✅ Dipublikasikan');
              result = 'OK';
              break;
            }
            await sleep(500);
          }
          break;
        }

        if (status?.startsWith('WAITING_CATEGORY_')) {
          if (categoryWaitSince === null) {
            categoryWaitSince = Date.now();
            log('Menunggu kategori terverifikasi sebelum melanjutkan antrean.');
          }
          if (Date.now() - categoryWaitSince >= Math.max(20000, 25000 * sp.mult)) {
            // Cara main: kategori tidak terverifikasi bukan alasan berhenti;
            // lanjut ke lokasi/publikasi dengan kategori yang tampil.
            log('⚠️ Kategori belum terverifikasi, lanjut dengan kategori yang tampil (cara main)');
            await safeExec(wv, 'window.__categoryLegacyVerified = true;');
            categoryWaitSince = null;
            await sleep(500);
            continue;
          }
          await sleep(Math.round(1300 * sp.mult));
          continue;
        }
        if (status && status !== 'CATEGORY_CLICKED') categoryWaitSince = null;

        // Halaman tidak merespons berturut-turut -> hentikan percobaan ini, pekerja akan mengulang dari awal
        if (status === null && !run.cancelled) {
          nullStreak++;
          if (nullStreak >= 6) {
            if (categoryWaitSince !== null) {
              result = 'CATEGORY_MANUAL_REQUIRED';
              break;
            }
            log('❌ Halaman tidak merespons, akan diulang dari awal');
            result = 'GAGAL: layar tidak merespons';
            break;
          }
          await sleep(1500);
          continue;
        }
        nullStreak = 0;

        // ===== DETEKSI MACET: status yang sama terlalu lama -> pulihkan bertahap, lalu gagalkan agar diulang =====
        const statusChanged = status !== lastStatus;
        if (statusChanged) { lastStatus = status; sameSince = Date.now(); }
        if (['NEED_TYPING', 'NEED_LOCATION', 'NEED_PHOTOS', 'PHOTO_PREVIEW', 'PRICE_RETRY', 'VERIFY_LOCATION', 'PHOTO_RETRY_2', 'PHOTO_RETRY_3'].indexOf(status) > -1) sameSince = Date.now(); // status aksi: sedang bekerja, bukan macet
        const stalledMs = Date.now() - sameSince;
        try {
          if (status === 'WAITING' || status === 'NAVIGATING') {
            // Klik "Jual" lewat skrip tidak bereaksi: coba klik asli, lalu buka langsung halaman form
            if (stalledMs > 6000 * sp.mult && Date.now() - lastNavAct > 6000 * sp.mult) {
              lastNavAct = Date.now();
              navTries++;
              if (navTries <= 2) {
                const jp = await safeExec(wv, buildCenterScript('jual'), 8000);
                if (jp && realClickWebview(wv, jp)) log(`↪️ Layar diam di beranda, klik asli "Jual" (${navTries}/2)`);
                else log(`↪️ Tombol "Jual" tidak ditemukan (${navTries}/2)`);
              } else if (navTries <= 4) {
                log(`↪️ Membuka halaman form Jual langsung (${navTries - 2}/2)`);
                await safeExec(wv, "sessionStorage.removeItem('__isNavigatingToSell');", 5000);
                try {
                  const loaded = waitForWebviewLoad(wv, 20000);
                  wv.loadURL('https://mbasic.facebook.com/marketplace/selling/create/');
                  await loaded;
                } catch (e) {}
                lastStatus = null;
              } else {
                log('❌ Form Jual tidak bisa dibuka, akan diulang dari awal');
                result = 'GAGAL: form Jual tidak terbuka';
                break;
              }
            }
          } else if (status === 'WAITING_LOCATION_PICKER') {
            // Tersangkut di halaman "Ubah Lokasi" tanpa ada proses yang mengerjakannya: kembali ke form
            if (stalledMs > 8000 * sp.mult && Date.now() - lastPickerAct > 10000 * sp.mult) {
              lastPickerAct = Date.now();
              pickerTries++;
              if (pickerTries <= 3) {
                log(`↩️ Tersangkut di "Ubah Lokasi", kembali ke form (${pickerTries}/3)`);
                await recoverFromPicker(wv, sp);
                lastStatus = null;
              } else {
                log('❌ Tetap tersangkut di "Ubah Lokasi", akan diulang dari awal');
                result = 'GAGAL: macet di Ubah Lokasi';
                break;
              }
            }
          }
          // Pengaman umum: status sama selama >75 detik (kecuali sedang mengetik/mengunggah yang statusnya berganti)
          if (stalledMs > Math.max(45000, 75000 * sp.mult)) {
            log(`❌ Macet di status ${status} terlalu lama, akan diulang dari awal`);
            result = 'GAGAL: macet di ' + status;
            break;
          }
        } catch (err) {
          console.warn(`[${acc.id}] pemulihan macet error:`, err && err.message ? err.message : err);
        }

        if (status === 'LISTING_FIELDS_UNAVAILABLE') {
          log('❌ Form listing terbuka, tetapi kolom judul/harga tidak muncul dalam 30 detik');
          result = 'GAGAL: kolom listing tidak tersedia';
          break;
        }

        if (status === 'NOT_LOGGED_IN') {
          log('⏭️ Belum login, dilewati');
          result = 'NOT_LOGGED_IN';
          break;
        }

        try {
          if (status === 'CATEGORY_LEGACY_VERIFIED') {
            await safeExec(wv, 'window.__categoryLegacyVerified = true;');
            log('🏷️ Kategori terverifikasi (jalur Pilih → Ubah Kategori)');
          }
          if (status === 'NEED_TYPING') {
            const plan = await safeExec(wv, 'window.__typePlan');
            if (plan) {
              const okType = await typeIntoField(wv, plan, sp);
              if (!okType) log(`⚠️ Kolom ${plan.field} belum sesuai, diperbaiki`);
            }
          }
          if (status === 'VERIFY_LOCATION') {
            // Cara main: lokasi yang tampil diterima apa adanya, tidak
            // menghentikan publikasi.
            const fld = await safeExec(wv, inPage(findListingLocationFieldInPage), 12000);
            if (!(fld && locOk(fld.text, String(d.location).toLowerCase().replace(/\s+/g, ' ').trim()))) {
              log(`ℹ️ Lokasi di form "${fld ? fld.text : '?'}" (target: "${d.location}") → lanjut dengan lokasi yang tampil`);
            }
            await safeExec(wv, 'window.__locVerified = true;');
          }
          if (status === 'NEED_LOCATION') {
            locAttempts++;
            try {
              const curFld = await safeExec(wv, inPage(findListingLocationFieldInPage), 12000);
              log(`📍 Form: lokasi sekarang "${curFld ? curFld.text : '(kolom tidak terbaca)'}" → target "${d.location}" (mengetik 1x)`);
            } catch (e) {}
            // Selalu ketik PERSIS seperti di Excel (tidak ada variasi "kata pertama" / "sebelum koma")
            const locQuery = String(d.location).trim();
            const res = await withTimeout(selectListingLocation(wv, d.location, sp, locQuery, log), Math.round(70000 * sp.mult) + 30000, { ok: false, state: 'TIMEOUT_LOKASI' });
            ACC_STATE[acc.id].locFails = res.ok ? 0 : (ACC_STATE[acc.id].locFails || 0) + 1;
            if (res.ok) {
              await safeExec(wv, "window.__locationDone = true; sessionStorage.setItem('__smLocDone', '1');");
              log(`📍 Lokasi "${d.location}" (${res.state})${res.shown ? ' → tampil: ' + res.shown : ''}`);
            } else {
              log(`⚠️ Lokasi "${d.location}" gagal (${res.state}); tidak diketik ulang`);
              if (res.state === 'TIMEOUT_LOKASI') {
                locationFailed = true;
              } else {
                // Cara main: kembali ke form, lanjut publikasi dengan
                // lokasi yang tampil sekarang.
                const back = await recoverFromPicker(wv, sp);
                log(back ? '↩️ Kembali ke form, lanjut dengan lokasi saat ini' : '↩️ Belum kembali ke form, lanjut dari halaman saat ini');
                await safeExec(wv, "window.__locationDone = true; window.__locVerified = true; sessionStorage.setItem('__smLocDone', '1');");
              }
            }
          }
          if (status === 'NEED_PHOTOS') {
            if (run.cancelled) break;
            if (!photoUploadStarted) log(`[photo-diag v1] start count=${photos.length}`);
            if (photoUploadStarted) {
              // R-45.4 fix 1 (jalur 3 T1): NEED_PHOTOS dua kali dalam satu percobaan
              // = percobaan kirim sudah berjalan (mis. skrip pemindah fase
              // sent(via=cdp) gagal dieksekusi saat halaman navigasi) → alasan
              // khusus dengan bukti fase + via-cdp, bukan label generik.
              const phaseNow = await safeExec(wv, 'window.__marketplacePhoto ? String(window.__marketplacePhoto.phase) : "null"', 4000);
              const cdpMarked = await safeExec(wv, 'window.__marketplacePhoto && window.__marketplacePhoto.via === "cdp" ? 1 : 0', 4000);
              log(`🖼 Foto: NEED_PHOTOS masuk kedua kali pada satu percobaan (fase state=${phaseNow}, via-cdp=${cdpMarked ? 1 : 0}) — alasan khusus photo-already-attempted`);
              photoFailReason = photoFailReason || 'photo-already-attempted';
              result = 'GAGAL: foto';
              break;
            }
            photoUploadStarted = true;
            // R-45: tunggu area foto siap dulu (alasan terkategori), lalu mulai unggah sekali.
            const photoStart = await ensureMarketplacePhotoReadiness(wv, photos, sp, log);
            if (!photoStart.ok) { photoFailReason = photoStart.reason; result = 'GAGAL: foto'; break; }
          }
          // R-45.4-T1 audit Stage D: transisi status mesin fase foto kini terlihat di log.
          if (status === 'WAITING_UPLOAD' && statusChanged) log('📤 Foto: unggah berjalan (menunggu pratinjau stabil)…');
          if (status === 'WAITING_UPLOAD' && photos.length > 1) {
            try { await driveLegacySequentialPhoto(wv, photos, log); } catch (e) {}
          }
          if (status === 'PHOTO_RETRY_2' && statusChanged) log('📤 Foto: fase state → assign2 (fallback #2 diaktifkan mesin fase)');
          if (status === 'PHOTO_RETRY_3' && statusChanged) log('📤 Foto: fase state → drop3 (fallback #3 diaktifkan mesin fase)');
          if ((status === 'PHOTO_VERIFIED' || status === 'PHOTO_FAILED') && statusChanged) {
            const evidence = await safeExec(wv, `(() => {
              const state = window.__marketplacePhoto;
              const input = state?.inputs?.[0];
              return state ? { connected: Boolean(input?.isConnected), files: input?.isConnected ? input.files?.length : null,
                assigned: state.assignedFileCount, previews: state.previewNew, expected: state.expected } : null;
            })()`, 4000);
            const number = value => Number.isSafeInteger(value) ? value : '?';
            log(`[photo-diag v1] preview=${status === 'PHOTO_VERIFIED' ? 'verified' : 'timeout'} new=${number(evidence?.previews)} expected=${number(evidence?.expected)} input=${evidence ? Number(evidence.connected === true) : '?'} files=${number(evidence?.files)} assigned=${number(evidence?.assigned)}`);
            if (status === 'PHOTO_VERIFIED') log('📤 Foto: pratinjau terverifikasi');
          }
          if (status === 'PHOTO_UPLOAD_ERROR') {
            const next = await safeExec(wv, `(() => {
              const ok = Array.from(document.querySelectorAll('button, [role="button"], div, span'))
                .find(el => (el.innerText ?? el.textContent ?? '').trim() === 'OK');
              if (ok) { ok.click(); if (ok.parentElement) ok.parentElement.click(); }
              const state = window.__marketplacePhoto;
              if (!state) return 'none';
              try { if (state.inputs?.[0]) state.inputs[0].value = ''; } catch (e) {}
              window.__smPendingPhoto = null;
              if (state.phase === 'sent' || state.phase === 'armed') { state.phase = 'assign2'; state.started = Date.now(); state.completeSince = null; return 'assign2'; }
              if (state.phase === 'sent2') { state.phase = 'drop3'; state.started = Date.now(); state.completeSince = null; return 'drop3'; }
              state.phase = 'failed';
              return 'failed';
            })()`, 8000);
            log(`⚠️ Foto: Facebook menolak berkas (dialog Gagal Mengunggah File) — OK diklik, lanjut fallback ${next}`);
          }
          if (status === 'PHOTO_UPLOAD_MODAL') {
            if (Date.now() - lastUploadClick > 3000) {
              lastUploadClick = Date.now();
              const upPt = await photoClickPoint(wv, 'unggah');
              if (upPt && realClickWebview(wv, upPt)) log('Klik asli "Unggah foto"');
            }
          }
          if (status === 'PHOTO_PREVIEW') {
            if (Date.now() - lastSaveClick > 3000) {
              lastSaveClick = Date.now();
              const savePt = await photoClickPoint(wv, 'simpan');
              if (savePt && realClickWebview(wv, savePt)) log('Klik Simpan di Pratinjau');
              else {
                const simClicked = await safeExec(wv, `(() => {
                  const el = Array.from(document.querySelectorAll('button, [role="button"], div, span'))
                    .filter(e => /^(simpan|save)$/i.test((e.innerText ?? e.textContent ?? '').trim()))
                    .sort((a, b) => (a.innerText || '').length - (b.innerText || '').length)[0];
                  if (!el) return false;
                  el.click();
                  if (el.parentElement) el.parentElement.click();
                  return true;
                })()`, 4000);
                if (simClicked === true) log('Klik Simpan di Pratinjau (simulasi)');
              }
            }
          }
        } catch (err) {
          console.warn(`[${acc.id}] langkah error:`, err && err.message ? err.message : err);
        }

        // Rantai fallback foto: #2 (isi input langsung) lalu #3 (drag&drop) hanya setelah
        // percobaan sebelumnya gagal terverifikasi. Kiriman CDP tak diketahui tidak pernah diulang.
        if (status === 'PHOTO_RETRY_2' || status === 'PHOTO_RETRY_3') {
          try {
            await driveMarketplacePhotoFallback(wv, photos, status);
            if (status === 'PHOTO_RETRY_2') log('↪️ Fallback foto #2: isi input langsung');
            else log('↪️ Fallback foto #3: drag & drop');
          } catch (err) {
            console.warn(`[${acc.id}] fallback foto error:`, err && err.message ? err.message : err);
          }
        }

        if (status === 'PHOTO_MISSING_AT_PUBLISH') {
          if (photoReuploadDone) {
            photoFailReason = 'photo-missing-at-publish';
            log('❌ Foto tetap tidak ada di form sebelum publikasi. Tidak dipublikasikan.');
            result = 'GAGAL: foto';
            break;
          }
          photoReuploadDone = true;
          photoUploadStarted = false;
          log('🖼 Foto hilang dari form (setelah kategori/lokasi) — unggah ulang sekali sebelum publikasi');
          // Kosongkan input file lama (filesLen=1) supaya probe unggah ulang
          // tidak menolaknya sebagai photo-input-not-usable.
          const cleared = await safeExec(wv, `(() => {
            window.__marketplacePhoto = null; window.__smPendingPhoto = null;
            document.querySelectorAll("[data-sm-photo-target]").forEach(el => el.removeAttribute("data-sm-photo-target"));
            let n = 0;
            document.querySelectorAll('input[type="file"]').forEach(el => {
              try { el.value = ''; } catch (e) {}
              try { el.files = new DataTransfer().files; } catch (e) {}
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              n++;
            });
            return n;
          })()`, 4000);
          log('🖼 Input foto lama dikosongkan: ' + (cleared == null ? '?' : cleared));
        }
        if (status === 'PHOTO_FAILED') { photoFailReason = 'photo-preview-timeout'; log('❌ Jumlah pratinjau foto tidak terverifikasi. Tidak dipublikasikan.'); result = 'GAGAL: foto'; break; }
        if (status === 'SKIPPED') { result = 'GAGAL: form publikasi tidak tersedia'; break; }
        if (status === 'ALL_DONE') { result = 'GAGAL: tombol Publikasikan tidak ditemukan'; break; }
        if (locationFailed) { result = 'GAGAL: lokasi'; break; }

        await new Promise(r => setTimeout(r, Math.round(1300 * sp.mult)));
      }

      if (result === 'SUBMIT_UNCONFIRMED') return result;
      if (run.cancelled) return 'CANCELLED';
      if (result === 'CATEGORY_MANUAL_REQUIRED' || categoryWaitSince !== null) {
        accSt.lastPhotoFailReason = null;
        return 'CATEGORY_MANUAL_REQUIRED';
      }
      if (photoUploadStarted && result !== 'OK' && result !== 'GAGAL: lokasi') {
        // Gagal selain foto (macet, layar tidak merespons) setelah unggah dimulai tetap dimasking
        // menjadi GAGAL: foto ( perilaku lama), tetapi tanpa alasan foto palsu.
        accSt.lastPhotoFailReason = photoFailReason;
        return 'GAGAL: foto';
      }
      accSt.lastPhotoFailReason = null;
      // Setelah iklan terbit: lewati tawaran grup, lalu kembali ke halaman awal Marketplace
      if (result === 'OK') await finishAfterPublish(wv, acc.name, sp);
      return result;
    }

    // Antrean 1 layer: memproses semua pekerjaan (baris Excel) miliknya satu per satu.
    // - Layar PENDING (belum login / halaman belum siap) terus dicoba sampai siap, lalu langsung memproses antreannya.
    // - Iklan yang gagal diulang dari awal sampai MAX_JOB_ATTEMPTS kali sebelum dinyatakan gagal.
    const MAX_JOB_ATTEMPTS = 3;

    async function runAccountQueue(acc, queue, ctx, wv) {
      let okCount = 0;
      let failCount = 0;
      if (!wv) return { okCount, failCount };

      const stop = () => ctx.run.cancelled || !wv.isConnected;
      const log = m => logPhoto(acc.name, m);

      if (queue.length === 0) {
        setCardState(acc.id, 'idle');
        return { okCount, failCount };
      }
      setCardState(acc.id, 'pending', 'Pending · menyiapkan antrean…');

      for (let n = 0; n < queue.length && !stop(); n++) {
        const job = queue[n];
        const d = job.data;
        const label = job.rowIndex >= 0 ? `Baris ${job.rowIndex + 1}` : 'Form';
        const progress = `[${n + 1}/${queue.length}] ${label}`;

        if (!d.title || !d.price) {
          log(`⏭️ ${progress}: judul/harga kosong, dilewati`);
          failCount++;
          continue;
        }

        // Foto Excel dan foto inline listing memakai loader sama; foto manual tetap jadi cadangan jika tidak ada foto spesifik.
        let photos = ctx.manualPhotos;
        if (job.row && (job.row.photos || (Array.isArray(job.row._inlinePhotos) && job.row._inlinePhotos.length))) {
          const data = await loadRowPhotos(job.row);
          if (data.items.length > 0) {
            photos = data.items;
            if (data.missing.length) log(`⚠️ Foto tidak ditemukan: ${data.missing.join('; ')}`);
          } else {
            log(`❌ ${progress}: foto Excel tidak terbaca (${data.error || data.missing.join('; ') || 'kosong'}). Dilewati.`);
            failCount++;
            continue;
          }
        }

        let res = 'GAGAL: belum dicoba';
        let attempt = 0;
        while (!stop()) {
          // PENDING: tunggu layar siap (login + halaman termuat), dicoba terus sampai berjalan
          if (ctx.requireReady) {
            const status = await marketplaceTargetReady(acc.groupId, acc.id, wv, ctx.run);
            if (status !== 'ready') {
              setCardState(acc.id, 'idle');
              return { okCount, failCount, status };
            }
          }
          const ready = ctx.requireReady || await waitUntilAccountReady(acc, { shouldStop: stop, log, view: wv });
          if (!ready || stop()) { res = stop() ? 'CANCELLED' : 'GAGAL: layar tidak tersedia'; break; }

          attempt++;
          setCardState(acc.id, 'running', `${progress}${attempt > 1 ? ` · ulang ${attempt}/${MAX_JOB_ATTEMPTS}` : ''}`);
          setTimeout(followRunningCard, 350); // ikuti layar yang sedang berjalan
          log(`▶️ ${progress}: ${d.title} @ ${d.location || '-'} (${photos.length} foto)${attempt > 1 ? ` — percobaan ${attempt}/${MAX_JOB_ATTEMPTS}` : ''}`);

          res = await postOneListing(acc, wv, d, photos, ctx.sp, ctx.run);
          if (res === 'SUBMIT_UNCONFIRMED') {
            failCount++;
            log(`⚠️ ${progress}: hasil publikasi belum pasti. Periksa Marketplace sebelum menjalankan ulang.`);
            setCardState(acc.id, 'error', 'Perlu verifikasi · hasil publikasi belum pasti');
            return { okCount, failCount, status: 'submit-unconfirmed' };
          }
          if (res === 'CATEGORY_MANUAL_REQUIRED') {
            failCount++;
            log(`${progress}: kategori belum terverifikasi. Di form Marketplace yang terbuka, pilih kategori tujuan (${d.categoryTarget}), periksa isian, tambahkan foto yang belum ada, lalu selesaikan publikasi secara manual.`);
            setCardState(acc.id, 'error', 'Perlu tindakan · selesaikan form Marketplace secara manual');
            return { okCount, failCount, status: 'category-manual-required' };
          }
          // Gagal lokasi/foto tidak diulang dari awal: hasilnya akan sama,
          // langsung ketahuan di percobaan pertama.
          if (res === 'OK' || res === 'CANCELLED' || res === 'GAGAL: foto' || res === 'GAGAL: lokasi') break;

          if (res === 'NOT_LOGGED_IN') {
            if (ctx.requireReady) {
              setCardState(acc.id, 'idle');
              return { okCount, failCount, status: 'login-required' };
            }
            // Bukan kegagalan iklan: layar kembali PENDING, tunggu login lalu coba lagi
            attempt--;
            setCardState(acc.id, 'pending', 'Pending · menunggu login…');
            log('⏳ Belum login, menunggu lalu dicoba lagi otomatis');
            await sleep(4000);
            continue;
          }

          if (attempt >= MAX_JOB_ATTEMPTS) break;
          log(`🔁 ${progress}: ${res} → diulang dari awal (${attempt + 1}/${MAX_JOB_ATTEMPTS})`);
          setCardState(acc.id, 'pending', `Gagal → mengulang (${attempt + 1}/${MAX_JOB_ATTEMPTS})`);
          await humanWait(rand(2500, 4500), ctx.sp);
        }

        if (res === 'CANCELLED' || stop()) break;
        if (res === 'OK') {
          okCount++;
        } else {
          failCount++;
          const accState = typeof ACC_STATE !== 'undefined' ? ACC_STATE[acc.id] : null;
          const photoReason = res === 'GAGAL: foto' && accState?.lastPhotoFailReason ? ` — ${accState.lastPhotoFailReason}` : '';
          log(`❌ ${progress}: ${res}${photoReason} (sudah ${attempt}x dicoba)`);
          if (accState) accState.lastPhotoFailReason = null;
        }

        // Jeda antar iklan seperti orang yang berpindah ke iklan berikutnya
        if (n < queue.length - 1 && !stop()) await humanWait(rand(3000, 6000), ctx.sp);
      }

      const interrupted = stop() || okCount + failCount < queue.length;
      log(`🏁 ${interrupted ? 'Dihentikan' : 'Selesai'}: ${okCount} berhasil, ${failCount} gagal/dilewati`);
      if (interrupted) setCardState(acc.id, 'idle', 'Dihentikan · antrean belum selesai');
      else if (failCount === 0) setCardState(acc.id, 'done', `Selesai · ${okCount} iklan terbit`);
      else setCardState(acc.id, 'error', `Selesai · ${okCount} OK, ${failCount} gagal`);
      return { okCount, failCount, status: interrupted ? 'cancelled' : undefined };
    }

    function setRunUi(running) {
      const pub = document.getElementById('publish-all-btn');
      const stop = document.getElementById('stop-all-btn');
      if (pub) {
        pub.disabled = running;
        pub.classList.toggle('opacity-50', running);
        pub.classList.toggle('cursor-not-allowed', running);
      }
      if (stop) stop.classList.toggle('hidden', !running);
    }

    function stopPosting() {
      if (currentRun && !currentRun.finished) {
        currentRun.cancelled = true;
        logPhoto('SISTEM', '⏹️ Berhenti diminta, layar berhenti setelah langkah yang sedang berjalan');
      }
    }

    function marketplaceQueueView(groupId, id) {
      // Popout hanya mendelegasikan grup lain; grup sendiri harus diselesaikan
      // di jendela popout itu sendiri (opener memblokir grup yang sudah pop-out).
      if (POPOUT && groupId !== POPOUT_GID) return window.opener?.marketplaceQueueView(groupId, id) || null;
      if (!fbAllowed(groupId)) return null;
      const grid = document.getElementById(fbGridId(groupId));
      const views = document.querySelectorAll('#' + CSS.escape('wv-' + id));
      const view = views[0];
      if (views.length !== 1 || !view.isConnected || !grid?.contains(view) ||
          view.getAttribute('partition') !== 'persist:fb_session_static_' + id) return null;
      return view;
    }

    function marketplaceQueueOwner(groupId) {
      if (POPOUT && groupId !== POPOUT_GID) return window.opener?.marketplaceQueueOwner(groupId) || null;
      if (POPOUT && groupId === POPOUT_GID) return window;
      const owner = popoutWins['facebook:' + groupId] || window;
      return owner.closed ? null : owner;
    }

    async function marketplaceQueueRoute(account, queue, ctx) {
      let owner;
      let timer;
      try {
        owner = account.owner;
        if (!owner || owner.closed) return 'window-unavailable';
        if (typeof owner.marketplaceQueueDispatch !== 'function') return 'view-unavailable';
        const closed = new Promise(resolve => {
          timer = setInterval(() => {
            if (owner.closed) resolve('window-unavailable');
          }, 250);
        });
        return await Promise.race([
          owner.marketplaceQueueDispatch(account.groupId, account.id, queue, { ...ctx, origin: window }),
          closed
        ]);
      } catch (error) {
        return owner?.closed ? 'window-unavailable' : 'dispatch-unavailable';
      } finally {
        if (timer !== undefined) clearInterval(timer);
      }
    }

    const marketplaceDispatches = new Map();

    function marketplaceQueueDispatch(groupId, id, queue, ctx) {
      const key = JSON.stringify([groupId, id]);
      const pending = marketplaceDispatches.get(key);
      if (pending) return pending.run === ctx.run ? pending.result : Promise.resolve('owner-busy');
      const result = Promise.resolve()
        .then(() => marketplaceDispatchAccount(groupId, id, queue, ctx))
        .finally(() => marketplaceDispatches.delete(key));
      marketplaceDispatches.set(key, { run: ctx.run, result });
      return result;
    }

    async function marketplaceTargetReady(groupId, id, view, run) {
      const deadline = Date.now() + 45000;
      while (Date.now() < deadline) {
        if (run.cancelled) return 'cancelled';
        if (marketplaceQueueView(groupId, id) !== view) return 'view-unavailable';
        if (view.__domReady) {
          let url;
          try { url = new URL(view.getURL()); } catch (error) { return 'view-unavailable'; }
          if (url.protocol !== 'https:' || !['facebook.com', 'm.facebook.com', 'www.facebook.com', 'web.facebook.com'].includes(url.hostname)) {
            return 'view-unavailable';
          }
          if (/login|checkpoint|recover|challenge|two.factor/i.test(url.pathname)) return 'login-required';
          const status = await checkAccountReady(id, view);
          if (run.cancelled) return 'cancelled';
          if (marketplaceQueueView(groupId, id) !== view) return 'view-unavailable';
          if (view.__domReady && view.getURL() === url.href) {
            if (status === 'login') return 'login-required';
            // postOneListing opens Marketplace on the verified account view.
            if (status === 'ready') return 'ready';
            if (status === 'missing') return 'view-unavailable';
          }
        }
        await sleep(250);
      }
      return 'view-unavailable';
    }

    async function marketplaceDispatchAccount(groupId, id, queue, ctx) {
      if (typeof POPOUT !== 'undefined' && POPOUT && groupId !== POPOUT_GID) return 'view-unavailable';
      if (!Array.isArray(queue) || queue.some(job => !job || !job.data || typeof job.data !== 'object' ||
          !Object.hasOwn(job.data, 'title') || !Object.hasOwn(job.data, 'price'))) return 'queue-invalid';
      let account;
      try {
        [account] = marketplaceQueueAccounts(accountList, [{ facebookTargetAccountIds: [id] }]);
        if (account.groupId !== groupId) return 'account-unavailable';
      } catch (error) {
        return 'account-unavailable';
      }
      if (!fbAllowed(groupId) && marketplaceQueueOwner(groupId) !== window) return 'view-unavailable';
      let view = marketplaceQueueView(groupId, id);
      if (!view && (document.querySelectorAll('#' + CSS.escape('wv-' + id)).length ||
          document.getElementById('card-' + id))) return 'view-unavailable';
      if (ctx.run.cancelled || ctx.origin?.closed) return 'cancelled';
      const localRun = currentRun !== ctx.run;
      if (localRun && currentRun && !currentRun.finished && currentRun.source !== ctx.run) return 'owner-busy';
      if (localRun && (!currentRun || currentRun.finished)) {
        currentRun = {
          source: ctx.run, pending: 0, finished: false,
          get cancelled() { return ctx.origin.closed || this.source.cancelled; },
          set cancelled(value) { this.source.cancelled = value; }
        };
        setRunUi(true);
      }
      const run = localRun ? currentRun : ctx.run;
      if (localRun) run.pending++;
      try {
        if (!view) {
          renderGridCard(account, groupId, { queueTarget: true });
          view = marketplaceQueueView(groupId, id);
          if (!view) return 'view-unavailable';
          fbPlaceGrids();
        }
        const status = await marketplaceTargetReady(groupId, id, view, run);
        if (status !== 'ready') return status;
        const result = await runAccountQueue(account, queue, { ...ctx, run, requireReady: true }, view);
        if (marketplaceQueueView(groupId, id) !== view) return 'view-unavailable';
        return run.cancelled ? 'cancelled' : result?.status || 'finished';
      } finally {
        if (localRun && --run.pending === 0) { run.finished = true; setRunUi(false); }
      }
    }

    function marketplaceQueueAccounts(accounts, rows) {
      const snapshots = rows.map(row => row?.facebookTargetAccountIds);
      const first = snapshots.find(ids => ids !== undefined);
      const legacy = first === undefined;
      const ids = legacy ? accounts.map(account => account?.id) : first;
      if (!legacy && (!Array.isArray(ids) || !ids.length)) throw new Error('Pilih akun target Facebook untuk listing.');
      if (ids.some(id => typeof id !== 'string' || !id.trim())) throw new Error('ID target akun Facebook tidak valid.');
      const selected = new Set(ids);
      if (!legacy && snapshots.some(ids => !Array.isArray(ids) || ids.length !== selected.size || new Set(ids).size !== selected.size || ids.some(id => !selected.has(id)))) {
        throw new Error('Antrean ini memerlukan target akun Facebook yang sama untuk semua listing.');
      }
      const available = new Map();
      for (const group of FB_GROUPS) {
        const members = group.id === FB_ACTIVE ? accounts : JSON.parse(localStorage.getItem(fbAccKey(group.id)) || '[]');
        if (!Array.isArray(members)) throw new Error('Daftar akun Facebook tidak valid.');
        for (const account of members) {
          if (!selected.has(account?.id)) continue;
          if (available.has(account.id)) throw new Error(`Target akun Facebook tidak unik: ${account.id}`);
          if (account.disabled === true || account.enabled === false || account.active === false) {
            throw new Error(`Target akun Facebook tidak aktif: ${account.id}`);
          }
          available.set(account.id, { ...account, groupId: group.id });
        }
      }
      if (available.size !== selected.size) throw new Error('Target akun Facebook tidak tersedia.');
      return ids.map(id => available.get(id));
    }

    async function postToAllBrowsers() {
      // Hanya satu proses pada satu waktu: dua proses di layar yang sama membuat teks terketik dobel
      if (currentRun && !currentRun.finished) {
        alert('Proses masih berjalan. Tekan "Berhenti" dulu bila ingin memulai ulang.');
        return;
      }

      const formData = {
        title: stripPlus(document.getElementById('post-title').value).trim(),
        price: document.getElementById('post-price').value.replace(/[^0-9]/g, ''),
        location: stripPlus(document.getElementById('post-location').value).trim(),
        desc: stripPlus(document.getElementById('post-desc').value),
        categoryTarget: document.getElementById('post-category').value
      };

      const mode = getExcelMode();
      if (mode === 'manual' && (!formData.title || !formData.price)) {
        alert('Mohon isi Judul dan Harga terlebih dahulu!');
        return;
      }

      const manualPhotos = await readMarketplacePhotos();
      const photoBox = document.getElementById('photo-report');
      if (photoBox) photoBox.innerHTML = '';

      const sp = getSpeed(); // mode kecepatan dikunci selama proses ini berjalan

      let activeAccounts;
      try {
        const rows = mode === 'manual' ? [excelRows[currentExcelIndex]] : excelRows.slice(currentExcelIndex);
        activeAccounts = marketplaceQueueAccounts(accountList, rows);
      } catch (error) {
        alert(error.message);
        return;
      }
      if (activeAccounts.length === 0) {
        alert('Belum ada layar akun. Tambahkan layar akun terlebih dahulu.');
        return;
      }

      const rowToData = row => ({
        title: stripPlus(row.title).trim(),
        price: String(row.price || '').replace(/[^0-9]/g, ''),
        location: stripPlus(row.location || formData.location).trim(),
        desc: stripPlus(row.desc),
        categoryTarget: resolveCategory(row.category, formData.categoryTarget)
      });

      // Susun antrean tiap layar
      const startIdx = currentExcelIndex;
      const queues = activeAccounts.map(() => []);
      if (mode === 'manual') {
        queues.forEach(q => q.push({ rowIndex: -1, data: formData, row: excelRows[currentExcelIndex] || null }));
      } else if (mode === 'all') {
        // Setiap layar memproses SEMUA baris, dari baris saat ini (awalnya baris 1) sampai baris terakhir
        queues.forEach(q => {
          for (let r = startIdx; r < excelRows.length; r++) q.push({ rowIndex: r, data: rowToData(excelRows[r]), row: excelRows[r] });
        });
      } else {
        // Baris dibagi bergantian antar layar: layar 1 baris 1,4,7..., layar 2 baris 2,5,8...
        for (let r = startIdx; r < excelRows.length; r++) {
          const i = (r - startIdx) % activeAccounts.length;
          queues[i].push({ rowIndex: r, data: rowToData(excelRows[r]), row: excelRows[r] });
        }
      }

      if (currentRun && !currentRun.finished) return;
      const run = { cancelled: false, finished: false };
      for (const account of activeAccounts) {
        try { account.owner = marketplaceQueueOwner(account.groupId); } catch (error) { account.owner = null; }
      }
      currentRun = run;
      setRunUi(true);

      const modeLabel = { manual: 'Manual (form)', all: 'Tiap layar memproses semua baris', split: 'Baris dibagi antar layar' }[mode];
      logPhoto('SISTEM', `▶️ Mode: ${modeLabel}. ${activeAccounts.length} layar berjalan serentak`);
      activeAccounts.forEach((acc, i) => logPhoto(acc.name, `Antrean: ${queues[i].length} iklan`));

      const ctx = { run, sp, manualPhotos };
      try {
        const order = activeAccounts.map((_, i) => i).filter(i => queues[i].length > 0);
        const sel = parseInt((document.getElementById('max-parallel') || {}).value, 10);
        const maxPar = sel > 0 ? Math.min(sel, order.length) : order.length;
        if (maxPar < order.length) {
          logPhoto('SISTEM', `⚙️ Hemat beban: ${maxPar} layar berjalan bersamaan, ${order.length - maxPar} layar antre`);
        }
        let cursor = 0;
        const worker = async w => {
          await humanWait(w * 500, sp); // selisih awal supaya tidak semua klik di milidetik yang sama
          while (!run.cancelled && cursor < order.length) {
            const i = order[cursor++];
            const status = await marketplaceQueueRoute(activeAccounts[i], queues[i], ctx);
            if (status === 'submit-unconfirmed') {
              logPhoto(activeAccounts[i].name, 'Perlu verifikasi manual · hasil publikasi belum pasti; antrean akun dihentikan.');
            } else if (status === 'category-manual-required') {
              logPhoto(activeAccounts[i].name, 'Antrean akun dihentikan. Selesaikan form Marketplace yang terbuka secara manual.');
            } else if (status !== 'finished' && status !== 'cancelled') {
              logPhoto(activeAccounts[i].name, `Target akun Facebook tidak tersedia (${status}); ${queues[i].length} iklan tidak dialihkan.`);
            }
          }
        };
        await Promise.all(Array.from({ length: maxPar }, (_, w) => worker(w)));
      } catch (err) {
        console.error('Proses posting error:', err);
      } finally {
        run.finished = true;
        setRunUi(false);
        logPhoto('SISTEM', run.cancelled ? '⏹️ Dihentikan' : '🏁 Antrean selesai diproses');
      }
    }

    function toggleEditCardTitle(accId) {
      const textSpan = document.getElementById(`title-text-${accId}`);
      const inputField = document.getElementById(`title-input-${accId}`);
      const editBtn = document.getElementById(`edit-btn-${accId}`);

      if (inputField.classList.contains('hidden')) {
        textSpan.classList.add('hidden');
        inputField.classList.remove('hidden');
        inputField.focus();
        editBtn.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i>';
      } else {
        const newName = inputField.value.trim();
        if (newName) {
          textSpan.innerText = newName;
          const acc = accountList.find(a => a.id === accId);
          if (acc) {
            acc.name = newName;
            fbPersistList();
            updateDesktopCardSelector();
          }
        }
        inputField.classList.add('hidden');
        textSpan.classList.remove('hidden');
        editBtn.innerHTML = '<i class="fa-solid fa-pen"></i>';
      }
    }

    function reloadWebview(accId) {
      const wv = document.getElementById(`wv-${accId}`);
      FB_UA_TRIES[accId] = 0; // tombol refresh: beri kesempatan ganti identitas browser lagi
      FB_UA_CYCLES[accId] = 0;
      WV_GUARD[accId] = null; // reset penghitung gagal otomatis
      if (!wv) return;
      try {
        const u = wv.getURL();
        if (!u || /^(about:blank|chrome-error)/i.test(u)) wv.loadURL(MARKETPLACE_HOME); else wv.reload();
      } catch (e) { try { wv.reload(); } catch (e2) {} }
    }

    function openCreateFormSingle(accId) {
      const wv = document.getElementById(`wv-${accId}`);
      if (wv) {
        wv.loadURL('https://mbasic.facebook.com/marketplace/selling/create/');
      }
    }

    function openMessengerModal(accId, accName) {
      const modal = document.getElementById('messenger-modal');
      const titleEl = document.getElementById('messenger-modal-title');
      const containerWv = document.getElementById('messenger-webview-container');

      titleEl.innerHTML = `<i class="fa-brands fa-facebook-messenger text-blue-400"></i> Messenger - ${accName}`;
     
      containerWv.innerHTML = `
        <webview
          id="messenger-webview"
          src="https://www.facebook.com/messages/"
          partition="persist:fb_session_static_${accId}"
          useragent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          class="w-full h-full border-none">
        </webview>
      `;
     
      modal.classList.remove('hidden');
    }

    function closeMessengerModal() {
      const modal = document.getElementById('messenger-modal');
      const containerWv = document.getElementById('messenger-webview-container');
      containerWv.innerHTML = '';
      modal.classList.add('hidden');
    }

    function removeAccountBrowser(accId) {
      if (!accountList.some(account => account.id === accId)) return;
      const removal = window.smTotp?.remove(accId);
      if (!removal?.ok || removal.cleanupPending) {
        alert('TOTP belum sepenuhnya terhapus. Coba hapus akun lagi.');
        return;
      }
      accountList = accountList.filter(a => a.id !== accId);
      const card = document.getElementById(`card-${accId}`);
      if (card) card.remove();
      saveAccounts();
    }

    function updateCount() {
      const activeEl = document.getElementById('active-count');
      if (activeEl) activeEl.innerText = (typeof currentPlatform === 'undefined' || currentPlatform === 'facebook') ? accountList.length : platformAccounts[currentPlatform].length;
      if (typeof pfRefreshTabs === 'function') pfRefreshTabs();
      // Jumlah layar berubah -> pratinjau foto per layar ikut diperbarui
      if (typeof renderPhotoPreview === 'function' && excelRows.length > 0) renderPhotoPreview();
    }

    function openGroupDesktopPage() {
      if (accountList.length === 0) {
        alert('Belum ada card akun aktif!');
        return;
      }
      document.getElementById('main-sidebar').classList.add('hidden');
      // Grid layar TIDAK di-display:none (bot Marketplace tetap berjalan), hanya digeser keluar layar
      kaHide(document.getElementById('main-grid-area'));
      kaShow(document.getElementById('group-desktop-page'));
      document.getElementById('group-desktop-page').classList.remove('hidden');

      // Jangan buat ulang webview bila share grup sedang berjalan di latar belakang
      if (GS_ACTIVE === 0) onDesktopCardChanged();
    }

    function closeGroupDesktopPage() {
      const gp = document.getElementById('group-desktop-page');
      // Bila share grup sedang berjalan, halaman hanya digeser keluar layar (proses tidak berhenti)
      if (GS_ACTIVE > 0) kaHide(gp); else gp.classList.add('hidden');
      document.getElementById('main-sidebar').classList.remove('hidden');
      kaShow(document.getElementById('main-grid-area'));
    }

    function onDesktopCardChanged() {
      const selectedAccId = document.getElementById('desktop-card-selector').value;
      const containerWv = document.getElementById('desktop-webview-wrapper');
      if (!selectedAccId || !containerWv) return;

      const desktopUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      containerWv.innerHTML = `
        <webview
          id="desktop-active-wv"
          src="https://www.facebook.com/groups/feed/"
          partition="persist:fb_session_static_${selectedAccId}"
          useragent="${desktopUserAgent}"
          class="w-full h-full border-none">
        </webview>
      `;
    }

    async function scrapeDesktopGroups() {
      const wv = document.getElementById('desktop-active-wv');
      const listContainer = document.getElementById('desktop-groups-list');
      if (!wv || !listContainer) return;

      listContainer.innerHTML = '<span class="text-blue-400">Memuat semua daftar grup...</span>';

      wv.loadURL('https://www.facebook.com/groups/joins/');
      await delay(5000);

      for (let s = 0; s < 4; s++) {
        await wv.executeJavaScript('window.scrollTo(0, document.body.scrollHeight);');
        await delay(2000);
      }

      const scrapeScript = `
        (function() {
          var groups = [];
          var anchors = document.querySelectorAll('a[href*="/groups/"]');
          anchors.forEach(function(a) {
            var href = a.getAttribute('href') || '';
            var name = (a.innerText || a.textContent || '').trim();
           
            var cleanUrl = href.split('?')[0];
            if (!cleanUrl.startsWith('http')) {
              cleanUrl = 'https://www.facebook.com' + cleanUrl;
            }

            var regexGroup = /\\/groups\\/([a-zA-Z0-9\\.\\-_]+)(\\/|$)/;
            var match = cleanUrl.match(regexGroup);

            if (match && match[1] && name.length > 2) {
              var groupSlug = match[1];
              var ignoreList = ['feed', 'discover', 'categories', 'notifications', 'create', 'joins', 'sorting', 'requests', 'manage'];
             
              if (!ignoreList.includes(groupSlug)) {
                var groupCanonicalUrl = 'https://www.facebook.com/groups/' + groupSlug + '/';
               
                if (!groups.some(function(g) { return g.url === groupCanonicalUrl; })) {
                  groups.push({ name: name, url: groupCanonicalUrl });
                }
              }
            }
          });
          return groups;
        })();
      `;

      try {
        desktopScrapedGroups = await wv.executeJavaScript(scrapeScript);
       
        if (!desktopScrapedGroups || desktopScrapedGroups.length === 0) {
          listContainer.innerHTML = '<span class="text-amber-400">Tidak ada grup ditemukan. Pastikan akun sudah bergabung ke grup.</span>';
          return;
        }

        let html = '';
        desktopScrapedGroups.forEach((grp, idx) => {
          html += `
            <label class="flex items-center gap-1.5 py-0.5 cursor-pointer hover:text-white truncate">
              <input type="checkbox" value="${idx}" class="desktop-group-cb rounded bg-slate-900 border-slate-700 text-purple-600 focus:ring-0" checked>
              <span class="truncate" title="${grp.name}">${grp.name}</span>
            </label>
          `;
        });
        listContainer.innerHTML = html;
      } catch (err) {
        listContainer.innerHTML = `<span class="text-red-400">Error: ${err.message}</span>`;
      }
    }

    // ==========================================
    // STATE PER AKUN (penghitung lokasi gagal, jumlah iklan, antrean inbox)
    // ==========================================
    const ACC_STATE = {};

    // ==========================================
    // SHARE GRUP: kecepatan, batas per akun, lewati grup jual beli
    // ==========================================
    let gsMode = 'sedang', gsStopFlag = false;
    try { const m = localStorage.getItem('sm_gs_mode'); if (['instan', 'cepat', 'sedang', 'lambat'].includes(m)) gsMode = m; } catch (e) {}

    function setGroupSpeed(m) {
      gsMode = m;
      try { localStorage.setItem('sm_gs_mode', m); } catch (e) {}
      refreshGroupSpeedButtons();
    }
    function refreshGroupSpeedButtons() {
      ['instan', 'cepat', 'sedang', 'lambat'].forEach(m => {
        const b = document.getElementById('gs-speed-' + m);
        if (!b) return;
        const on = m === gsMode;
        b.classList.toggle('bg-purple-600', on); b.classList.toggle('text-white', on);
        b.classList.toggle('bg-slate-950', !on); b.classList.toggle('text-slate-400', !on);
      });
    }
    function gsStop() { gsStopFlag = true; }
    function gsProfile() {
      const instantSpeed = gsMode === 'instan';
      const sp = instantSpeed ? Object.assign({}, SPEED_PROFILES.cepat, { mult: 0.35 }) : SPEED_PROFILES[gsMode];
      // Teks dimasukkan sekaligus bila kecepatan "Instan" ATAU Mode Pengetikan = Tempel (jeda proses tetap mengikuti kecepatan)
      return { instant: instantSpeed || currentTypingMode === 'tempel', sp, m: sp.mult };
    }
    const gsWait = (ms, P) => delay(Math.round(ms * P.m * rand(0.9, 1.2)));
    const GS_JB_NAME = /jual|beli|\bjb\b|lapak|olshop|marketplace|bursa|dagang|preloved|\bcod\b|obral|grosir|lelang|iklan|promosi|buy|sell/i;

    function gsReport() {
      let box = document.getElementById('share-report-container');
      if (!box) {
        box = document.createElement('div');
        box.id = 'share-report-container';
        box.className = 'bg-slate-950 p-2.5 rounded border border-slate-800 text-[10px] space-y-1 mt-2 max-h-40 overflow-y-auto';
        document.querySelector('#group-desktop-page .w-80').appendChild(box);
      }
      box.innerHTML = '<p class="font-bold text-slate-300">Laporan Status Share:</p>';
      return box;
    }
    function gsLine(box, text, cls) {
      const d = document.createElement('div');
      d.className = (cls || 'text-slate-300') + ' truncate';
      d.innerText = text; d.title = text;
      box.appendChild(d); box.scrollTop = box.scrollHeight;
      return d;
    }
    function gsSet(line, text, cls) { line.className = cls + ' truncate'; line.innerText = text; line.title = text; }

    async function gsReadPhoto() {
      const inp = document.getElementById('desktop-share-photo');
      if (!inp || !inp.files || !inp.files[0]) return null;
      const f = inp.files[0];
      const b64 = await new Promise(res => { const r = new FileReader(); r.onload = e => res(e.target.result); r.readAsDataURL(f); });
      return { b64, name: f.name, type: f.type };
    }

    const GS_CLICK_BOX = `(function(){
      var sp=Array.from(document.querySelectorAll('span')).find(function(el){var t=(el.innerText||'').trim().toLowerCase();return t.includes('write something')||t.includes('tulis sesuatu');});
      if(!sp) return false;
      var c=sp.closest('div[role="button"]')||sp.closest('div[tabindex="0"]')||sp.parentElement;
      (c||sp).click(); return true; })()`;
    const gsInsertScript = text => `(function(){
      var ed=document.querySelector('div[role="dialog"] div[role="textbox"][contenteditable="true"]')||document.querySelector('div[role="dialog"] div[contenteditable="true"]');
      if(!ed) return false; ed.focus(); ed.innerHTML='';
      var raw=${JSON.stringify(text)}; raw.split('\\n').forEach(function(l,i){ if(i>0) ed.appendChild(document.createElement('br')); if(l.length) ed.appendChild(document.createTextNode(l)); });
      ed.dispatchEvent(new Event('input',{bubbles:true})); ed.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:raw})); return true; })()`;
    const GS_MARK_EDITOR = `(function(){
      var ed=document.querySelector('div[role="dialog"] div[role="textbox"][contenteditable="true"]')||document.querySelector('div[role="dialog"] div[contenteditable="true"]');
      if(!ed) return false;
      document.querySelectorAll('[data-sm-target]').forEach(function(x){x.removeAttribute('data-sm-target');});
      ed.setAttribute('data-sm-target','1'); return true; })()`;
    const gsPhotoScript = p => `(function(){ try{
      var bs=atob(${JSON.stringify(p.b64)}.split(',')[1]),ab=new ArrayBuffer(bs.length),ia=new Uint8Array(ab);
      for(var i=0;i<bs.length;i++) ia[i]=bs.charCodeAt(i);
      var file=new File([new Blob([ab],{type:${JSON.stringify(p.type)}})],${JSON.stringify(p.name)},{type:${JSON.stringify(p.type)}});
      var fi=document.querySelector('div[role="dialog"] input[type="file"]')||document.querySelector('input[type="file"]');
      if(!fi) return false; var dt=new DataTransfer(); dt.items.add(file); fi.files=dt.files;
      fi.dispatchEvent(new Event('change',{bubbles:true})); fi.dispatchEvent(new Event('input',{bubbles:true})); return true; }catch(e){return false;} })()`;
    const GS_SUBMIT = `(function(){
      var b=Array.from(document.querySelectorAll('div[role="dialog"] div[role="button"], div[role="dialog"] button')).find(function(el){var t=(el.innerText||'').trim().toLowerCase();return t==='kirim'||t==='post'||t==='posting';});
      if(b && !b.getAttribute('aria-disabled')){ b.click(); return true; } return false; })()`;
    const GS_DIALOG_OPEN = `!!document.querySelector('div[role="dialog"] div[contenteditable="true"]')`;
    const GS_IS_JB = `(function(){var t=(document.body.innerText||'').toLowerCase();return /jual sesuatu|sell something|buy and sell|jual beli/.test(t);})()`;

    // ==========================================
    // PENGETIKAN NATIVE (editor Facebook / Lexical): tidak memakai execCommand / textContent per huruf.
    // Teks dimasukkan lewat input asli webview (insertText), dikosongkan dulu, lalu DIVERIFIKASI utuh.
    // Satu pengetikan pada satu waktu (antre), supaya fokus tidak berebut antar layar.
    // ==========================================
    // ===== PENJAGA FOKUS =====
    // Bot Facebook sebelumnya memanggil wv.focus() dan klik asli yang MEREBUT fokus keyboard dari layar lain
    // (WhatsApp, TikTok, kolom ketik di sidebar), sehingga ketikan pengguna terputus.
    // Sekarang: bot tidak merebut fokus bila pengguna sedang bekerja di tempat lain, dan fokus pengguna dikembalikan.
    function smUserBusyElsewhere(wv) {
      try {
        if (currentPlatform !== 'facebook') return true;
        const a = document.activeElement;
        if (!a || a === document.body || a === wv) return false;
        const t = a.tagName;
        if (t === 'WEBVIEW') return !a.closest('#grid-container');
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || a.isContentEditable) return true;
      } catch (e) {}
      return false;
    }
    function smSnapFocus(wv) {
      try {
        const a = document.activeElement;
        if (a && a !== document.body && a !== wv && smUserBusyElsewhere(wv)) return a;
      } catch (e) {}
      return null;
    }
    function smRestoreFocus(a, wv) {
      if (!a) return;
      const back = () => { try { if (a.isConnected && document.activeElement !== a) a.focus(); } catch (e) {} };
      back(); setTimeout(back, 60); setTimeout(back, 250);
    }

    let NATIVE_TYPE_LOCK = Promise.resolve();
    function typeNativeMarked(wv, text, sp, instant) {
      const job = NATIVE_TYPE_LOCK.then(() => typeNativeMarkedRaw(wv, text, sp, instant));
      NATIVE_TYPE_LOCK = job.catch(() => {});
      return job;
    }
    const NT_READ = `(function(){var e=document.querySelector('[data-sm-target="1"]');return e?String(e.innerText||e.textContent||''):null;})()`;
    const ntNorm = t => String(t || '').replace(/[\u200b\u00a0\r]/g, ' ').replace(/\s+/g, ' ').trim();
    function ntCloseEnough(got, want) {
      const a = ntNorm(got).replace(/\s/g, ''), b = ntNorm(want).replace(/\s/g, '');
      if (a === b) return true;
      if (!a || !b) return false;
      const k = Math.min(15, b.length);
      return Math.abs(a.length - b.length) <= Math.max(3, Math.round(b.length * 0.03)) && a.slice(0, k) === b.slice(0, k) && a.slice(-k) === b.slice(-k);
    }
    async function ntInsert(wv, chunk) {
      if (typeof wv.insertText === 'function') { await wv.insertText(chunk); return true; }
      if (typeof wv.sendInputEvent === 'function') { for (const ch of Array.from(chunk)) wv.sendInputEvent({ type: 'char', keyCode: ch }); return true; }
      return false;
    }
    async function typeNativeMarkedRaw(wv, text, sp, instant) {
      const snap = smSnapFocus(wv);
      let r = await typeNativeMarkedRaw0(wv, text, sp, instant, false);
      // Bila gagal karena fokus tidak direbut, ulangi sekali dengan fokus penuh
      if ((!r || !r.ok) && wv.__ntFocusSkipped) r = await typeNativeMarkedRaw0(wv, text, sp, instant, true);
      smRestoreFocus(snap, wv);
      return r;
    }
    async function typeNativeMarkedRaw0(wv, text, sp, instant, forceFocus) {
      sp = sp || getSpeed();
      const run = c => safeExec(wv, c, 15000);
      const want = String(text).replace(/\r\n?/g, '\n');

      let pt = await run(inPage(prepareTargetInPage, 'data-sm-target'));
      if (!pt) return { ok: false, state: 'KOLOM_TARGET_HILANG' };
      await humanWait(250, sp);
      pt = (await run(inPage(prepareTargetInPage, 'data-sm-target'))) || pt;
      wv.__ntFocusSkipped = false;
      if (forceFocus || !smUserBusyElsewhere(wv)) { try { wv.focus(); } catch (e) {} } else wv.__ntFocusSkipped = true;
      if (pt.hit) realClickWebview(wv, pt);
      else await run(`(function(){var e=document.querySelector('[data-sm-target="1"]');if(e)e.focus();})()`);
      await humanWait(350, sp);

      const clear = async () => {
        for (let k = 0; k < 3; k++) {
          sendKey(wv, 'A', ['control']);
          await run(`document.execCommand('selectAll',false,null)`);
          await sleep(120);
          sendKey(wv, 'Backspace');
          await sleep(220);
          const cur = await run(NT_READ);
          if (cur === null) return false;
          if (!ntNorm(cur)) return true;
        }
        return false;
      };
      const typeAll = async fast => {
        const lines = want.split('\n');
        for (let li = 0; li < lines.length; li++) {
          if (li > 0) { sendKey(wv, 'Enter', ['shift']); await sleep(fast ? 60 : rand(120, 300)); }
          const line = lines[li];
          if (!line) continue;
          if (fast) { await ntInsert(wv, line); await sleep(80); continue; }
          const chars = Array.from(line);
          for (let i = 0; i < chars.length;) {
            const n = Math.random() < 0.35 ? 2 : 1;
            const chunk = chars.slice(i, i + n).join(''); i += n;
            await ntInsert(wv, chunk);
            let d = rand(sp.charMin, sp.charMax);
            if (/\s$/.test(chunk) && Math.random() < sp.pauseChance) d += rand(sp.pauseMin, sp.pauseMax);
            await sleep(d);
          }
        }
      };

      if (!(await clear())) return { ok: false, state: 'KOLOM_TIDAK_BISA_DIKOSONGKAN' };
      await typeAll(!!instant);
      await sleep(350);
      let got = await run(NT_READ);
      if (!ntCloseEnough(got, want)) {
        // Hasil tidak utuh: kosongkan lalu masukkan SEKALI secara utuh (tanpa menumpuk)
        if (await clear()) { await typeAll(true); await sleep(450); got = await run(NT_READ); }
      }
      return ntCloseEnough(got, want) ? { ok: true, state: 'DIKETIK', value: got } : { ok: false, state: 'HASIL_KETIK_TIDAK_SAMA', value: got };
    }

    // Posting ke SATU grup. Hasil: {state:'OK'} | {state:'JB'} | {state:'GAGAL', why}
    async function gsPostOne(wv, grp, text, photo, P, skipJb) {
      const ex = c => safeExec(wv, c, 20000);
      wv.loadURL(grp.url);
      await gsWait(6500, P);

      if (skipJb && (GS_JB_NAME.test(grp.name) || await ex(GS_IS_JB))) return { state: 'JB' };

      if (!(await ex(GS_CLICK_BOX))) return { state: 'GAGAL', why: 'kotak tulis tidak ditemukan' };
      await gsWait(4000, P);

      if (!(await ex(GS_MARK_EDITOR))) return { state: 'GAGAL', why: 'editor teks tidak ditemukan' };
      const tr = await typeNativeMarked(wv, text, P.sp, P.instant);
      if (!tr || !tr.ok) return { state: 'GAGAL', why: 'pengetikan tidak utuh (' + (tr && tr.state) + '), tidak dikirim' };
      await gsWait(2000, P);

      if (photo) { await ex(gsPhotoScript(photo)); await gsWait(3000, P); }

      await gsWait(5000, P); // jeda sebelum kirim
      if (!(await ex(GS_SUBMIT))) return { state: 'GAGAL', why: 'tombol Kirim tidak aktif' };

      for (let i = 0; i < 8; i++) { // sukses bila dialog tertutup
        await delay(1000);
        if (!(await ex(GS_DIALOG_OPEN))) return { state: 'OK' };
      }
      return { state: 'GAGAL', why: 'dialog tidak tertutup setelah Kirim' };
    }

    // Satu akun: berhenti setelah `max` posting di grup DISKUSI. Grup jual beli dilewati dan tidak dihitung.
    async function gsRunAccount(wv, accName, groups, o, rep) {
      const P = gsProfile();
      GS_ACTIVE++;
      let done = 0, jb = 0, fail = 0, visited = 0;
      for (const grp of groups) {
        if (gsStopFlag || done >= o.max) break;
        if (++visited > o.max * 4 + 10) { gsLine(rep, `⚠️ ${accName}: terlalu banyak grup terlewati, berhenti`, 'text-amber-400'); break; }
        const line = gsLine(rep, `⏳ ${accName} [${done}/${o.max}] ${grp.name}`, 'text-amber-400');
        try {
          const r = await gsPostOne(wv, grp, o.text, o.photo, P, o.skipJb);
          if (r.state === 'OK') {
            done++;
            gsSet(line, `✅ ${accName} [${done}/${o.max}] ${grp.name}`, 'text-emerald-400');
            await gsWait(rand(5000, 9000), P);
          } else if (r.state === 'JB') {
            jb++;
            gsSet(line, `⏭️ ${grp.name}: grup jual beli, dilewati (tidak dihitung)`, 'text-slate-500');
          } else {
            fail++;
            gsSet(line, `❌ ${grp.name}: ${r.why}`, 'text-red-400');
          }
        } catch (err) {
          fail++;
          gsSet(line, `❌ ${grp.name}: ${err && err.message ? err.message : 'error'}`, 'text-red-400');
        }
      }
      GS_ACTIVE = Math.max(0, GS_ACTIVE - 1);
      gsLine(rep, `🏁 ${accName}: ${done} diposting, ${jb} jual beli dilewati, ${fail} gagal`, 'text-sky-400');
      return { done, jb, fail };
    }

    function gsOptions() {
      return {
        text: document.getElementById('desktop-share-text').value,
        max: Math.max(1, parseInt(document.getElementById('gs-max').value, 10) || 10),
        skipJb: document.getElementById('gs-skip-jb').checked
      };
    }

    // Satu card akun (yang sedang dipilih): grup yang dicentang
    async function startDesktopGroupShareSequence() {
      const wv = document.getElementById('desktop-active-wv');
      const o = gsOptions();
      if (!wv) { alert('Webview desktop tidak aktif!'); return; }
      if (!o.text.trim()) { alert('Mohon masukkan teks postingan share!'); return; }
      const checked = document.querySelectorAll('.desktop-group-cb:checked');
      if (checked.length === 0) { alert('Pilih minimal 1 grup dari daftar!'); return; }
      const groups = Array.from(checked).map(cb => desktopScrapedGroups[parseInt(cb.value, 10)]);
      o.photo = await gsReadPhoto();
      gsStopFlag = false;
      const rep = gsReport();
      const sel = document.getElementById('desktop-card-selector');
      const accName = sel && sel.selectedOptions[0] ? sel.selectedOptions[0].text : 'Akun';
      await gsRunAccount(wv, accName, groups, o, rep);
      alert('Share grup selesai!');
    }

    // Semua akun berurutan: scrape grup tiap akun, acak urutan, posting sampai batas per akun
    async function startMultiAccountGroupShareSequence() {
      const o = gsOptions();
      if (!o.text.trim()) { alert('Mohon masukkan teks postingan share!'); return; }
      if (accountList.length === 0) { alert('Belum ada akun.'); return; }
      o.photo = await gsReadPhoto();
      gsStopFlag = false;
      const rep = gsReport();
      const sel = document.getElementById('desktop-card-selector');
      for (const acc of accountList) {
        if (gsStopFlag) break;
        gsLine(rep, `▶️ Akun: ${acc.name}`, 'text-sky-400');
        sel.value = acc.id;
        onDesktopCardChanged();
        const wv = document.getElementById('desktop-active-wv');
        await new Promise(r => { wv.addEventListener('dom-ready', r, { once: true }); setTimeout(r, 8000); });
        await delay(2000);
        await scrapeDesktopGroups();
        const groups = (desktopScrapedGroups || []).slice().sort(() => Math.random() - 0.5);
        if (!groups.length) { gsLine(rep, `⚠️ ${acc.name}: tidak ada grup / belum login`, 'text-amber-400'); continue; }
        await gsRunAccount(wv, acc.name, groups, o, rep);
        if (!gsStopFlag) await delay(rand(8000, 15000));
      }
      alert(gsStopFlag ? 'Share dihentikan.' : 'Share semua akun selesai!');
    }

    // ==========================================
    // INBOX TERPADU MARKETPLACE + AUTO BALAS
    // ==========================================
    const IB_URL = 'https://www.facebook.com/marketplace/inbox/';
    const IB_MSG_URL = 'https://www.facebook.com/messages/';
    const IB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    const IB = {
      on: false, sel: null, threads: {},
      cfg: {
        dry: true, useFallback: true, pollSec: 90, perHour: 20, dMin: 8, dMax: 25, perThread: 3,
        newOn: true, oldOn: false, oldPerRound: 5, newText: '', oldText: '',
        rules: 'harga, berapa, nego => Halo {nama}, untuk harga sesuai yang tertera di iklan ya 🙏 Ada yang ingin ditanyakan lagi?\nmasih ada, ready, tersedia => Halo {nama}, masih tersedia ya. Mau survey/lihat kapan?\nlokasi, alamat, dimana => Halo {nama}, lokasi ada di iklan. Boleh info posisi kakak, nanti kami arahkan.',
        fallback: 'Halo {nama}, terima kasih sudah menghubungi. Pesan kakak sudah kami terima, kami balas secepatnya ya 🙏'
      }
    };

    function ibLoad() {
      try {
        const d = JSON.parse(localStorage.getItem('sm_inbox') || '{}');
        if (d.cfg) Object.assign(IB.cfg, d.cfg);
        if (!IB.cfg.newText) IB.cfg.newText = (d.cfg && d.cfg.fallback) || 'Halo {nama}, terima kasih sudah menghubungi. Pesan kakak sudah kami terima, langsung whatsapp aja ke nomor yang ada di deskripsi ya kak 🙏';
        if (!IB.cfg.oldText) IB.cfg.oldText = 'Halo {nama}, mohon maaf baru sempat membalas. Untuk {judul}, langsung whatsapp aja ke nomor yang ada di deskripsi ya kak 🙏';
        if (d.verdict) IB.verdict = d.verdict;
        if (d.threads) {
          // buang riwayat lama yang tidak terbukti dari Marketplace
          Object.keys(d.threads).forEach(k => { if (d.threads[k] && d.threads[k].mp === 2) IB.threads[k] = d.threads[k]; });
        }
      } catch (e) {}
    }
    function ibSave() { try { localStorage.setItem('sm_inbox', JSON.stringify({ cfg: IB.cfg, threads: IB.threads, verdict: IB.verdict || {} })); } catch (e) {} }
    function ibFillCfg() {
      const c = IB.cfg, v = (id, val) => { const e = document.getElementById(id); if (e) e.value = val; };
      const ck = (id, val) => { const e = document.getElementById(id); if (e) e.checked = !!val; };
      ck('ib-dry', c.dry); ck('ib-new-on', c.newOn); ck('ib-old-on', c.oldOn);
      v('ib-new-text', c.newText); v('ib-old-text', c.oldText); v('ib-old-round', c.oldPerRound);
      v('ib-poll', c.pollSec); v('ib-perhour', c.perHour); v('ib-dmin', c.dMin); v('ib-dmax', c.dMax); v('ib-perthread', c.perThread);
    }
    function ibReadCfg() {
      const g = id => document.getElementById(id), n = (id, d) => Math.max(1, parseInt(g(id).value, 10) || d);
      const c = IB.cfg;
      c.dry = g('ib-dry').checked; c.newOn = g('ib-new-on').checked; c.oldOn = g('ib-old-on').checked;
      c.newText = g('ib-new-text').value; c.oldText = g('ib-old-text').value; c.oldPerRound = n('ib-old-round', 5);
      c.pollSec = Math.max(30, n('ib-poll', 90)); c.perHour = n('ib-perhour', 20);
      c.dMin = n('ib-dmin', 8); c.dMax = Math.max(c.dMin, n('ib-dmax', 25)); c.perThread = n('ib-perthread', 3);
      ibSave();
    }
    function ibLog(m) {
      const box = document.getElementById('ib-log');
      if (!box) return;
      const d = document.createElement('div');
      d.textContent = new Date().toLocaleTimeString('id-ID') + ' ' + m;
      box.appendChild(d); box.scrollTop = box.scrollHeight;
      while (box.children.length > 200) box.removeChild(box.firstChild);
    }

    function openInboxPage() {
      document.getElementById('main-sidebar').classList.add('hidden');
      kaHide(document.getElementById('main-grid-area'));
      document.getElementById('inbox-page').classList.remove('hidden');
      ibRender();
    }
    function closeInboxPage() {
      if (IB.peek) ibPeek();
      document.getElementById('inbox-page').classList.add('hidden');
      document.getElementById('main-sidebar').classList.remove('hidden');
      kaShow(document.getElementById('main-grid-area'));
    }

    // --- skrip di dalam halaman Facebook ---
    // Baca daftar percakapan dari area utama halaman (bukan sidebar chat). Teks dibaca per-node supaya
    // nama, pratinjau pesan, dan waktu tidak menyatu. Baris "kuat" Marketplace = link /marketplace/ atau nama
    // berformat "Orang · Judul iklan". Baris lain di halaman inbox Marketplace jadi kandidat yang diverifikasi
    // dengan membuka percakapannya (harus ada tautan iklan Marketplace di dalamnya).
    function ibScanInPage(trustAll) {
      var out = [], seen = {}, skipped = 0, sample = [];
      var path = location.pathname || '';
      var onMp = /\/marketplace\//.test(path);
      var main = document.querySelector('[role="main"]');
      var timeRe = /^(\d+\s?(detik|dtk|menit|mnt|min|jam|hari|minggu|mgg|bulan|tahun|sec|hr|hrs|hour|hours|day|days|week|weeks|month|months|year|years|[smhdwjby])\.?|baru saja|just now|now|sekarang|kemarin|yesterday|[·•\-–])$/i;
      function leaves(a) {
        var arr = [], w = document.createTreeWalker(a, NodeFilter.SHOW_TEXT, null), n;
        while ((n = w.nextNode())) {
          var t = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          if (arr.length && arr[arr.length - 1] === t) continue;
          arr.push(t);
        }
        return arr;
      }
      function collect(scoped) {
        var rows = [];
        document.querySelectorAll('a[href*="/messages/t/"],a[href*="/marketplace/t/"],a[href*="/messages/e2ee/t/"]').forEach(function (a) {
          if (a.closest('[role="complementary"],[role="banner"]')) return;
          var inMain = !main || main.contains(a);
          if (scoped && !inMain) return;
          rows.push({ a: a, inMain: inMain });
        });
        return rows;
      }
      var rows = trustAll ? collect(false) : collect(true);
      if (!rows.length) rows = collect(false);
      rows.forEach(function (r) {
        var a = r.a;
        var m = (a.getAttribute('href') || '').match(/\/(?:messages|marketplace)(?:\/e2ee)?\/t\/([^\/?#]+)/);
        if (!m || seen[m[1]]) return;
        seen[m[1]] = 1;
        var all = leaves(a);
        if (!all.length) return;
        var href = a.href || a.getAttribute('href');
        var name = all[0], item = '', strong = false;
        var sep = all[0].indexOf(' · ');
        if (sep > 0) {
          var after = all[0].slice(sep + 3).trim();
          if (after && !timeRe.test(after)) { name = all[0].slice(0, sep).trim(); item = after; strong = true; }
        }
        if (!strong && all.some(function (x) { return /^marketplace$/i.test(x); })) strong = true;
        if (!strong && /\/marketplace\//.test(href)) strong = true;
        if (!strong && trustAll) strong = true; // sudah di folder Marketplace Messenger
        var cand = !strong && onMp && r.inMain;
        if (!strong && !cand) { skipped++; if (sample.length < 3) sample.push(all.slice(0, 3).join(' | ')); return; }
        var rest = all.slice(1).filter(function (x) { return !timeRe.test(x); });
        var unread = false;
        a.querySelectorAll('span').forEach(function (sp) {
          if (parseInt(getComputedStyle(sp).fontWeight, 10) >= 600 && (sp.innerText || '').length > 12) unread = true;
        });
        out.push({ tid: m[1], name: name, item: item, snippet: rest.join(' ').trim(), href: href, unread: unread, strong: strong });
      });
      return { url: location.href, onMp: onMp, rows: out, skipped: skipped, sample: sample };
    }
    function ibDiagInPage() {
      var hs = [];
      Array.from(document.querySelectorAll('a[href]')).forEach(function (a) {
        var h = a.getAttribute('href') || '';
        if (/\d{5,}|\/t\/|inbox|messages/.test(h) && hs.length < 14) hs.push(h.replace(/^https?:\/\/[^\/]+/, '').slice(0, 60));
      });
      function cnt(q) { return document.querySelectorAll(q).length; }
      return {
        url: location.href.slice(0, 120), title: document.title.slice(0, 60),
        anchors: cnt('a[href]'), main: !!document.querySelector('[role="main"]'),
        rows: cnt('[role="row"]'), listitems: cnt('[role="listitem"]'), links: cnt('[role="link"]'), buttons: cnt('[role="button"]'),
        threadAnchors: cnt('a[href*="/t/"]'), hrefs: hs,
        text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260)
      };
    }
    function ibClickMpFolderInPage() {
      function vis(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
      var sel = 'a,[role="link"],[role="button"],[role="tab"],[role="menuitem"],[role="listitem"],[role="row"],div[tabindex="0"],span';
      var c = Array.from(document.querySelectorAll(sel)).filter(function (e) {
        if (!vis(e)) return false;
        var t = (e.innerText || '').trim(), al = (e.getAttribute('aria-label') || '').trim();
        return /^marketplace$/i.test(t) || /^marketplace$/i.test(al);
      }).sort(function (a, b) { return a.getBoundingClientRect().left - b.getBoundingClientRect().left; });
      if (!c.length) return false;
      var t = c[0].closest('a,[role="link"],[role="button"],[role="tab"],[role="menuitem"],[role="listitem"],[role="row"],div[tabindex="0"]') || c[0];
      t.click();
      return true;
    }
    function ibIsMpThreadInPage() {
      return !!document.querySelector('a[href*="/marketplace/item/"],a[href*="/marketplace/product/"]');
    }
    // Gulir daftar percakapan supaya baris yang dimuat bertahap ikut terbaca
    function ibScrollListInPage() {
      var a = document.querySelector('a[href*="/marketplace/t/"],a[href*="/messages/t/"],a[href*="/messages/e2ee/t/"]');
      var el = a ? a.parentElement : null;
      while (el && el !== document.body) {
        if (el.scrollHeight > el.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) { el.scrollTop = el.scrollHeight; return true; }
        el = el.parentElement;
      }
      window.scrollTo(0, document.body.scrollHeight);
      return false;
    }
    function ibMarkComposerInPage() {
      function vis(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
      var c = Array.from(document.querySelectorAll('div[role="textbox"][contenteditable="true"]')).filter(vis);
      var pick = c.filter(function (e) { return /pesan|message|aa/i.test(e.getAttribute('aria-label') || ''); })[0] || c[c.length - 1];
      if (!pick) return false;
      document.querySelectorAll('[data-sm-target]').forEach(function (x) { x.removeAttribute('data-sm-target'); });
      pick.setAttribute('data-sm-target', '1');
      return true;
    }
    function ibClickSendInPage() {
      var b = Array.from(document.querySelectorAll('[aria-label]')).find(function (e) {
        return /^(tekan enter untuk kirim|press enter to send|kirim|send)$/i.test(e.getAttribute('aria-label') || '') && e.getBoundingClientRect().width > 0;
      });
      if (!b) return false;
      b.click();
      return true;
    }
    function ibComposerEmptyInPage() {
      var e = document.querySelector('[data-sm-target="1"]');
      return !e || !(e.textContent || '').trim();
    }

    function ibEnsureWv(acc) {
      let wv = document.getElementById('ibwv-' + acc.id);
      if (!wv) {
        wv = document.createElement('webview');
        wv.id = 'ibwv-' + acc.id;
        wv.setAttribute('partition', 'persist:fb_session_static_' + acc.id);
        wv.setAttribute('useragent', IB_UA);
        wv.setAttribute('src', IB_URL);
        wv.style.cssText = 'width:1100px;height:800px;position:absolute;left:0;top:0';
        document.getElementById('inbox-workers').appendChild(wv);
      }
      return wv;
    }
    async function ibLoadUrl(wv, url) {
      try { const l = waitForWebviewLoad(wv, 25000); wv.loadURL(url); await l; } catch (e) {}
    }
    // Antrean per akun supaya baca & kirim tidak berebut satu layar
    function ibQueue(acc, fn) {
      const st = (ACC_STATE[acc.id] = ACC_STATE[acc.id] || {});
      st.chain = (st.chain || Promise.resolve()).then(fn, fn);
      return st.chain;
    }

    async function ibSend(acc, th, text) {
      const wv = ibEnsureWv(acc), sp = getSpeed(), run = c => safeExec(wv, c, 15000);
      await ibLoadUrl(wv, th.href);
      await sleep(Math.round(3500 * sp.mult));
      if (!(await run(inPage(ibMarkComposerInPage)))) return { ok: false, why: 'kolom pesan tidak ditemukan' };
      const t = await typeNativeMarked(wv, text, sp, false);
      if (!t || !t.ok) return { ok: false, why: 'gagal mengetik (' + (t && t.state) + ')' };
      await sleep(500);
      if (!(await run(inPage(ibClickSendInPage)))) sendKey(wv, 'Enter');
      await sleep(2500);
      return (await run(inPage(ibComposerEmptyInPage))) ? { ok: true } : { ok: false, why: 'pesan belum terkirim' };
    }

    // Ambil teks custom (variasi dipisah baris ---, dipilih acak) lalu isi {nama} dan {judul}
    function ibMakeText(kind, th) {
      const raw = String(kind === 'old' ? IB.cfg.oldText : IB.cfg.newText) || '';
      const vars = raw.split(/\n\s*-{3,}\s*\n/).map(x => x.trim()).filter(Boolean);
      if (!vars.length) return null;
      const first = String(th.name || '').split(' ')[0] || 'kak';
      return vars[Math.floor(Math.random() * vars.length)]
        .replace(/\{nama\}/gi, first).replace(/\{judul\}/gi, th.item || 'iklan kami');
    }

    async function ibAutoReply(acc, th, kind) {
      if (th.mp !== 2) return;
      const st = ACC_STATE[acc.id], now = Date.now(), c = IB.cfg;
      st.sent = (st.sent || []).filter(x => now - x < 3600000);
      th.autos = (th.autos || []).filter(x => now - x < 86400000);
      if (st.sent.length >= c.perHour) { ibLog(`${acc.name}: batas ${c.perHour} balasan/jam tercapai, ${th.name} ditunda`); return; }
      if (th.autos.length >= c.perThread) { th.status = 'belum dibalas · batas harian chat'; return; }
      if (c.dry && th.dryLogged === th.snippet) return;
      if ((th.failN || 0) >= 2 && th.failSnippet === th.snippet) return;
      const text = ibMakeText(kind, th);
      if (!text) { th.status = 'belum dibalas · teks custom kosong'; return; }
      await sleep(rand(c.dMin, c.dMax) * 1000);
      if (!IB.on) return;
      if (c.dry) {
        th.status = 'uji (tidak dikirim)'; th.dryLogged = th.snippet;
        ibLog(`[UJI] ${acc.name} → ${th.name} (${kind === 'old' ? 'pesan lama' : 'pesan baru'}): akan dibalas "${text.slice(0, 50)}"`);
        return;
      }
      const r = await ibSend(acc, th, text);
      if (r.ok) {
        th.status = 'dibalas bot'; th.autos.push(now); st.sent.push(now);
        th.repliedSnippet = th.snippet; th.needs = false; th.last = 'me'; th.kind = ''; th.failN = 0;
        th.msgs.push({ who: 'bot', text, t: Date.now() });
        ibLog(`✅ ${acc.name} → ${th.name}: balasan ${kind === 'old' ? 'pesan lama' : 'pesan baru'} terkirim`);
      } else {
        th.failN = (th.failSnippet === th.snippet ? (th.failN || 0) : 0) + 1; th.failSnippet = th.snippet;
        th.status = 'belum dibalas · gagal kirim';
        ibLog(`❌ ${acc.name} → ${th.name}: ${r.why}`);
      }
    }

    // Percakapan yang ciri Marketplace-nya tidak jelas: buka sekali, cek ada tautan iklan Marketplace. Hasil disimpan.
    async function ibVerifyMp(acc, it) {
      IB.verdict = IB.verdict || {};
      const key = acc.id + '|' + it.tid;
      if (key in IB.verdict) return IB.verdict[key];
      const wv = ibEnsureWv(acc);
      await ibLoadUrl(wv, it.href);
      let ok = false;
      for (let i = 0; i < 4 && !ok; i++) {
        await sleep(2000);
        ok = !!(await safeExec(wv, inPage(ibIsMpThreadInPage), 8000));
      }
      IB.verdict[key] = ok;
      ibSave();
      return ok;
    }

    const ibActive = () => IB.on || IB.syncing;

    async function ibPollAccount(acc, opts) {
      opts = opts || {};
      if (!(await isAccountLoggedIn(acc.id))) { ibLog(`${acc.name}: belum login, dilewati`); return; }
      const wv = ibEnsureWv(acc);
      IB.polled = IB.polled || {};
      IB.route = IB.route || {};
      const firstPoll = !IB.polled[acc.id];
      const scanOnce = async trust => {
        const got = await safeExec(wv, inPage(ibScanInPage, !!trust), 15000);
        return got && Array.isArray(got.rows) ? got : null;
      };
      let info = null, viaFolder = false;
      const diag = {};

      // Jalur 1: halaman inbox Marketplace
      const tryInbox = async () => {
        await ibLoadUrl(wv, IB_URL);
        for (let i = 0; i < 5 && !(info && info.rows.length); i++) {
          await sleep(3000);
          info = (await scanOnce(false)) || info;
        }
        if (!(info && info.rows.length)) diag.inbox = await safeExec(wv, inPage(ibDiagInPage), 12000);
      };
      // Jalur 2 (cadangan): Messenger -> folder "Marketplace", semua baris di folder itu = Marketplace
      const tryFolder = async () => {
        await ibLoadUrl(wv, IB_MSG_URL);
        await sleep(4000);
        let clicked = false;
        for (let i = 0; i < 3 && !clicked; i++) {
          clicked = !!(await safeExec(wv, inPage(ibClickMpFolderInPage), 8000));
          if (!clicked) await sleep(2500);
        }
        diag.folderClicked = clicked;
        if (clicked) {
          await sleep(3500);
          let got = null;
          for (let i = 0; i < 4 && !(got && got.rows.length); i++) {
            got = (await scanOnce(true)) || got;
            if (!(got && got.rows.length)) await sleep(2500);
          }
          if (got && got.rows.length) { info = got; viaFolder = true; return; }
        }
        diag.messages = await safeExec(wv, inPage(ibDiagInPage), 12000);
      };

      if (IB.route[acc.id] === 'folder') { await tryFolder(); if (!viaFolder) await tryInbox(); }
      else { await tryInbox(); if (!(info && info.rows.length)) await tryFolder(); }
      if (viaFolder) IB.route[acc.id] = 'folder';
      else if (info && info.rows.length) IB.route[acc.id] = 'inbox';

      if (!info || !info.rows.length) {
        IB.lastDiag = Object.assign({ akun: acc.name, waktu: new Date().toLocaleString('id-ID') }, diag);
        const d1 = diag.inbox || {}, d2 = diag.messages || {};
        ibLog(`${acc.name}: tidak ada percakapan Marketplace terbaca. Inbox: ${d1.anchors != null ? d1.anchors + ' link/' + (d1.threadAnchors || 0) + ' thread' : '-'}; Messenger: ${d2.anchors != null ? d2.anchors + ' link/' + (d2.threadAnchors || 0) + ' thread' : '-'}; folder Marketplace ${diag.folderClicked ? 'terklik' : 'tidak ditemukan'}. Tekan "Salin Diagnosa" / "Lihat Layar Bot".`);
        return;
      }

      // Gulir ke bawah berkali-kali dan kumpulkan semua baris (riwayat lama ikut terbaca)
      const merged = new Map();
      info.rows.forEach(r => merged.set(r.tid, r));
      const depth = (opts.deep || firstPoll) ? 25 : 3;
      let stall = 0;
      for (let k = 0; k < depth && stall < 2 && ibActive(); k++) {
        await safeExec(wv, inPage(ibScrollListInPage), 8000);
        await sleep(1400);
        const more = await scanOnce(viaFolder);
        if (!more) { stall++; continue; }
        info = more;
        let added = 0;
        more.rows.forEach(r => { if (!merged.has(r.tid)) { merged.set(r.tid, r); added++; } });
        stall = added ? 0 : stall + 1;
      }
      let list = Array.from(merged.values());
      if (info.skipped) ibLog(`${acc.name}: ${info.skipped} percakapan non-Marketplace diabaikan`);

      // Kandidat yang belum pasti Marketplace: verifikasi (hasil disimpan; sisanya putaran berikutnya)
      IB.verdict = IB.verdict || {};
      let checked = 0, notMp = 0, pendingVerify = 0;
      const budget = (opts.deep || firstPoll) ? 12 : 6;
      const verified = [];
      for (const it of list) {
        if (!ibActive()) return;
        const key = acc.id + '|' + it.tid;
        if (it.strong || IB.verdict[key] === true) { verified.push(it); continue; }
        if (IB.verdict[key] === false) { notMp++; continue; }
        if (checked >= budget) { pendingVerify++; continue; }
        checked++;
        if (await ibVerifyMp(acc, it)) verified.push(it); else notMp++;
      }
      if (notMp) ibLog(`${acc.name}: ${notMp} percakapan bukan Marketplace diabaikan`);
      if (pendingVerify) ibLog(`${acc.name}: ${pendingVerify} percakapan menunggu verifikasi (putaran berikutnya)`);
      list = verified;
      if (!list.length) { ibLog(`${acc.name}: belum ada percakapan Marketplace terverifikasi`); return; }

      IB.polled[acc.id] = true;
      const now = Date.now(), cands = [];
      list.forEach((it, idx) => {
        const key = acc.id + '|' + it.tid;
        const isNewThread = !IB.threads[key];
        const fromMe = /^(anda|you)\s*:/i.test(it.snippet);
        const th = IB.threads[key] = IB.threads[key] || { key, accId: acc.id, accName: acc.name, tid: it.tid, snippet: '', ts: now - idx * 1000, msgs: [], status: '', autos: [], mp: 2 };
        th.mp = 2; th.ord = idx; th.item = it.item || th.item || '';
        const changed = it.snippet !== th.snippet;
        th.name = it.name; th.href = it.href; th.accName = acc.name;
        if (changed) {
          th.snippet = it.snippet;
          if (!isNewThread) th.ts = now;
          th.msgs.push({ who: fromMe ? 'me' : 'them', text: it.snippet, t: now });
          if (th.msgs.length > 40) th.msgs.shift();
        }
        th.last = fromMe ? 'me' : 'them';
        th.needs = !fromMe;
        if (fromMe) {
          th.kind = '';
          th.status = th.status === 'dibalas bot' ? 'dibalas bot' : 'sudah dibalas';
          return;
        }
        // Pesan terakhir dari pembeli = belum dibalas.
        // BARU: masuk setelah bot memindai akun ini (atau percakapan baru muncul). LAMA: sudah menunggu sebelum itu.
        if (changed && (!isNewThread || !firstPoll)) th.kind = 'new';
        else if (!th.kind) th.kind = 'old';
        if (!th.status || th.status === 'sudah dibalas' || th.status === 'dibalas bot') th.status = 'belum dibalas';
        if (th.repliedSnippet !== th.snippet) cands.push(th);
      });
      const nNeed = list.filter(it => !/^(anda|you)\s*:/i.test(it.snippet)).length;
      ibLog(`${acc.name}: ${list.length} percakapan Marketplace, ${nNeed} belum dibalas`);
      ibSave(); ibRender();
      if (opts.syncOnly || !IB.on) return;

      const todoNew = cands.filter(t => t.kind === 'new' && IB.cfg.newOn);
      const todoOld = cands.filter(t => t.kind === 'old' && IB.cfg.oldOn).slice(0, IB.cfg.oldPerRound);
      for (const th of todoNew) { if (!IB.on) break; await ibAutoReply(acc, th, 'new'); ibSave(); ibRender(); }
      for (const th of todoOld) { if (!IB.on) break; await ibAutoReply(acc, th, 'old'); ibSave(); ibRender(); }
    }

    // Baca semua percakapan Marketplace (lama & baru) dari semua akun tanpa membalas
    async function ibSyncAll() {
      if (IB.syncing) { IB.syncing = false; return; }
      if (accountList.length === 0) { alert('Belum ada akun.'); return; }
      IB.syncing = true;
      const btn = document.getElementById('ib-sync');
      if (btn) btn.innerHTML = '<i class="fa-solid fa-stop mr-1"></i> Hentikan Muat';
      ibLog('📥 Memuat semua percakapan Marketplace dari semua akun (tanpa membalas)…');
      const accs = accountList.slice();
      let i = 0;
      const worker = async () => {
        while (IB.syncing && i < accs.length) {
          const a = accs[i++];
          try { await ibQueue(a, () => ibPollAccount(a, { syncOnly: true, deep: true })); } catch (e) { ibLog(`${a.name}: error ${e && e.message ? e.message : e}`); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, accs.length) }, (_, k) => sleep(k * 1500).then(worker)));
      IB.syncing = false;
      if (btn) btn.innerHTML = '<i class="fa-solid fa-download mr-1"></i> Muat Semua Pesan';
      ibLog('✅ Selesai memuat semua pesan');
      ibRender();
    }

    function ibCopyDiag() {
      if (!IB.lastDiag) { alert('Belum ada diagnosa. Jalankan "Muat Semua Pesan" dulu; diagnosa dibuat bila tidak ada percakapan terbaca.'); return; }
      const txt = JSON.stringify(IB.lastDiag, null, 1);
      try { navigator.clipboard.writeText(txt); alert('Diagnosa disalin. Tempel ke chat.'); }
      catch (e) { prompt('Salin teks ini:', txt); }
    }
    // Tampilkan layar yang dilihat bot (akun yang dipilih di filter, atau akun pertama)
    function ibPeek() {
      const box = document.getElementById('inbox-workers'), btn = document.getElementById('ib-peek');
      if (IB.peek) {
        IB.peek = false;
        box.style.cssText = 'position:fixed;left:-20000px;top:0;width:1100px;height:800px;pointer-events:none';
        box.querySelectorAll('webview').forEach(w => { w.style.visibility = 'visible'; });
        btn.innerHTML = '<i class="fa-solid fa-eye mr-1"></i> Lihat Layar Bot';
        return;
      }
      const acc = accountList.find(a => String(a.id) === String(IB.fAcc)) || accountList[0];
      if (!acc) { alert('Belum ada akun.'); return; }
      const wv = ibEnsureWv(acc);
      const sc = Math.min(1, (window.innerHeight - 80) / 800, (window.innerWidth - 40) / 1100);
      box.style.cssText = `position:fixed;left:${Math.max(10, (window.innerWidth - 1100 * sc) / 2)}px;top:64px;width:1100px;height:800px;transform:scale(${sc});transform-origin:top left;z-index:70;background:#fff;box-shadow:0 0 0 3px #38bdf8,0 20px 60px #000;pointer-events:auto`;
      box.querySelectorAll('webview').forEach(w => { w.style.visibility = w === wv ? 'visible' : 'hidden'; });
      IB.peek = true;
      btn.innerHTML = '<i class="fa-solid fa-eye-slash mr-1"></i> Tutup Layar Bot (' + escHtml(acc.name) + ')';
    }

    // Aktifkan balasan pesan lama lalu jalankan bot
    function ibReplyOldNow() {
      ibReadCfg();
      if (!IB.cfg.oldText.trim()) { alert('Isi dulu teks balasan pesan lama.'); return; }
      const warn = IB.cfg.dry ? 'Mode uji AKTIF: tidak ada pesan yang dikirim, hanya dicatat di log.' : 'Mode uji MATI: balasan akan BENAR-BENAR dikirim ke semua pesan lama yang belum terbalas (maks ' + IB.cfg.oldPerRound + ' per akun tiap putaran). Lanjutkan?';
      if (!IB.cfg.dry && !confirm(warn)) return;
      IB.cfg.oldOn = true; ibSave(); ibFillCfg();
      if (!IB.on) ibToggle();
    }

    async function ibLoop() {
      while (IB.on) {
        const accs = accountList.slice();
        let ibIdx = 0;
        // Maks. 3 akun dibaca bersamaan (hemat beban), semua akun tetap terbaca bergiliran
        const ibWorker = async () => {
          while (IB.on && ibIdx < accs.length) {
            const a = accs[ibIdx++];
            try { await ibQueue(a, () => ibPollAccount(a)); } catch (e) { ibLog(`${a.name}: error ${e && e.message ? e.message : e}`); }
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, accs.length) }, (_, i) => sleep(i * 1500).then(ibWorker)));
        ibRender();
        for (let s = 0; s < IB.cfg.pollSec && IB.on; s++) await sleep(1000);
      }
    }
    function ibToggle() {
      const btn = document.getElementById('ib-toggle'), stat = document.getElementById('ib-stat');
      if (IB.on) { IB.on = false; btn.textContent = 'Mulai Bot'; stat.textContent = 'Berhenti'; ibLog('⏹️ Bot berhenti'); return; }
      if (accountList.length === 0) { alert('Belum ada akun.'); return; }
      ibReadCfg();
      IB.on = true; btn.textContent = 'Hentikan Bot';
      stat.textContent = IB.cfg.dry ? 'Berjalan (MODE UJI)' : 'Berjalan (mengirim balasan)';
      ibLog(IB.cfg.dry ? '▶️ Bot jalan MODE UJI: hanya membaca, tidak mengirim' : '▶️ Bot jalan: balasan akan DIKIRIM');
      ibLoop();
    }

    function ibSelect(key) { IB.sel = key; ibRender(); }
    function ibClear() { if (confirm('Hapus semua riwayat inbox di aplikasi ini?')) { IB.threads = {}; IB.sel = null; ibSave(); ibRender(); } }
    async function ibManualSend() {
      const inp = document.getElementById('ib-manual'), th = IB.threads[IB.sel];
      const text = inp.value.trim();
      if (!th || !text) return;
      const acc = accountList.find(a => a.id === th.accId);
      if (!acc) { alert('Akun percakapan ini sudah dihapus.'); return; }
      inp.value = '';
      const r = await ibQueue(acc, () => ibSend(acc, th, text));
      if (r && r.ok) { th.msgs.push({ who: 'me', text, t: Date.now() }); th.status = 'dibalas manual'; th.needs = false; th.last = 'me'; th.kind = ''; th.repliedSnippet = th.snippet; ibLog(`✅ Manual → ${th.name}`); }
      else ibLog(`❌ Manual → ${th.name}: ${r ? r.why : 'gagal'}`);
      ibSave(); ibRender();
    }

    function ibAccColor(id) {
      const pal = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171', '#a3e635', '#60a5fa'];
      const i = Math.max(0, accountList.findIndex(a => String(a.id) === String(id)));
      return pal[i % pal.length];
    }
    function ibSetFilter(k, v) { IB[k] = v; ibRender(); }

    function ibRender() {
      const list = document.getElementById('ib-list');
      if (!list) return;
      // dropdown akun / layar
      const sel = document.getElementById('ib-f-acc');
      if (sel) {
        const html = '<option value="">Semua layar / akun (' + accountList.length + ')</option>' +
          accountList.map(a => `<option value="${escHtml(String(a.id))}">${escHtml(a.name)}</option>`).join('');
        if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
        sel.value = IB.fAcc || '';
      }
      const st = IB.fSt || 'all';
      [['all', 'ib-f-all'], ['need', 'ib-f-need'], ['done', 'ib-f-done']].forEach(([k, id]) => {
        const b = document.getElementById(id); if (!b) return;
        const on = st === k;
        b.classList.toggle('bg-sky-600', on); b.classList.toggle('text-white', on);
        b.classList.toggle('bg-slate-950', !on); b.classList.toggle('text-slate-400', !on);
      });
      const all = Object.values(IB.threads);
      const needAll = all.filter(t => t.needs).length;
      const cnt = document.getElementById('ib-count');
      if (cnt) cnt.textContent = `${all.length} percakapan · ${needAll} belum dibalas`;

      const arr = all
        .filter(t => (!IB.fAcc || String(t.accId) === String(IB.fAcc)) && (st === 'all' || (st === 'need' ? t.needs : !t.needs)))
        .sort((a, b) => (b.ts - a.ts) || ((a.ord || 0) - (b.ord || 0)));
      const MAXROWS = 500;
      list.innerHTML = arr.length ? arr.slice(0, MAXROWS).map(t => {
        const col = ibAccColor(t.accId);
        const chip = `<span class="text-[9px] px-1.5 rounded shrink-0 font-semibold" style="background:${col}22;color:${col};border:1px solid ${col}66">${escHtml(t.accName || '')}</span>`;
        const stat = t.needs
          ? `<span class="text-[9px] text-amber-400">● Belum dibalas${t.kind === 'old' ? ' (lama)' : t.kind === 'new' ? ' (baru)' : ''}${t.status && !/^belum dibalas$/.test(t.status) ? ' · ' + escHtml(t.status.replace(/^belum dibalas ?· ?/, '')) : ''}</span>`
          : `<span class="text-[9px] text-emerald-400">✓ ${escHtml(t.status || 'sudah dibalas')}</span>`;
        return `
        <div onclick="ibSelect('${t.key}')" class="px-3 py-2 border-b border-slate-800 cursor-pointer hover:bg-slate-800 ${t.key === IB.sel ? 'bg-slate-800' : ''}">
          <div class="flex justify-between gap-2"><span class="text-xs font-semibold text-white truncate">${escHtml(t.name || '?')}</span>${chip}</div>
          <div class="text-[10px] text-slate-500 truncate">${escHtml(t.item || '')}</div><div class="text-[10px] text-slate-400 truncate">${escHtml(t.snippet || '')}</div>
          ${stat}
        </div>`;
      }).join('') + (arr.length > MAXROWS ? `<p class="p-2 text-[10px] text-slate-500">Menampilkan ${MAXROWS} dari ${arr.length}. Gunakan filter akun.</p>` : '')
        : '<p class="p-3 text-[11px] text-slate-500">Belum ada pesan. Tekan "Muat Semua Pesan" untuk membaca semua percakapan Marketplace (tanpa membalas).</p>';
      const th = IB.threads[IB.sel];
      document.getElementById('ib-chat-title').textContent = th ? `${th.name} · Layar: ${th.accName}${th.item ? ' · ' + th.item : ''}` : 'Pilih percakapan';
      document.getElementById('ib-chat').innerHTML = th ? th.msgs.map(m => `
        <div class="${m.who === 'them' ? 'text-left' : 'text-right'}"><span class="inline-block max-w-[80%] px-2 py-1 rounded ${m.who === 'them' ? 'bg-slate-800 text-slate-100' : 'bg-sky-700 text-white'}">${escHtml(m.text)}</span></div>`).join('') : '';
    }


    // ===== ZOOM HALAMAN SEMUA LAYAR =====
    let pageZoom = 1;
    try { const z = parseFloat(localStorage.getItem('sm_zoom')); if (z >= 0.3 && z <= 2) pageZoom = z; } catch (e) {}
    function applyZoomTo(wv) {
      try { const z = pageZoom * (wv.__fit || 1); wv.setZoomFactor(z); wv.__zoom = z; } catch (e) {}
    }
    function changeZoom(delta, reset) {
      pageZoom = reset ? 1 : Math.min(2, Math.max(0.3, Math.round((pageZoom + delta) * 10) / 10));
      try { localStorage.setItem('sm_zoom', String(pageZoom)); } catch (e) {}
      document.querySelectorAll('webview[id^="wv-"]').forEach(applyZoomTo);
      const l = document.getElementById('zoom-label');
      if (l) l.textContent = Math.round(pageZoom * 100) + '%';
    }
    document.addEventListener('wheel', e => {
      if (e.ctrlKey && e.target && e.target.closest && e.target.closest('.browser-grid')) {
        e.preventDefault();
        changeZoom(e.deltaY < 0 ? 0.1 : -0.1);
      }
    }, { passive: false });

    function delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }

    window.smLoadRowsToMarketplace = function (rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      excelRows = rows.map(row => ({ ...row, facebookTargetAccountIds: Array.isArray(row.facebookTargetAccountIds)
        ? Object.freeze([...row.facebookTargetAccountIds]) : row.facebookTargetAccountIds }));
      excelBaseDir = '';
      currentExcelIndex = 0;
      const modeEl = document.getElementById('excel-mode');
      if (modeEl) {
        if (rows.length === 1) modeEl.value = 'manual';
        else if (modeEl.value === 'manual') modeEl.value = 'all';
      }
      applyExcelRow(0);
    };

    window.smLoadRowsToCarousell = function (rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      CR.rows = rows.slice();
      CR.baseDir = '';
      const info = document.getElementById('cr-excel-info');
      const noPhoto = CR.rows.filter(r => !r.photos && !(r._inlinePhotos && r._inlinePhotos.length)).length;
      if (info) info.textContent = `${CR.rows.length} listing` + (noPhoto ? ` · ${noPhoto} tanpa foto` : '');
      if (typeof crLog === 'function') crLog('SISTEM', `📋 ${CR.rows.length} listing dimuat dari Data Listing`);
    };

    function appBoot() { try { const mp = localStorage.getItem('sm_max_parallel'); const el = document.getElementById('max-parallel'); if (el) el.value = (mp !== null && el.querySelector('option[value="' + mp + '"]')) ? mp : '3'; } catch (e) {} loadSavedAccounts(); changeZoom(0);  refreshGroupSpeedButtons(); ibLoad(); ibFillCfg(); ibRender(); platformInit(); try { rpInit(); } catch (e) { console.warn('rpInit', e); } try { if (window.SMWorkspace) SMWorkspace.init(); } catch (e) { console.warn('SMWorkspace.init', e); } }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', appBoot); else appBoot();

    // ==========================================================
    // MULTI PLATFORM: Facebook Marketplace | TikTok | Instagram | Threads
    // Pemilih platform ada di header sidebar. Tiap platform punya grid layar sendiri,
    // daftar akun sendiri, dan sesi login permanen per layar (partition persist:).
    // Fitur Facebook Marketplace (Excel, form, share grup, inbox) tetap hanya aktif di tab Facebook.
    // ==========================================================
    const PLATFORM_ORDER = ['facebook', 'whatsapp', 'whatsapp2', 'tiktok', 'instagram', 'threads', 'metabiz', 'carousell', 'mybca', 'laporan'];
    const PLATFORMS = {
      facebook:  { tab: 'Facebook',  title: 'FB LITE MULTI-GRID',  icon: 'fa-brands fa-facebook-f', color: '#2563eb', textCls: 'text-blue-400' },
      whatsapp:  { tab: 'WhatsApp 1', title: 'WHATSAPP 1 MULTI-GRID', icon: 'fa-brands fa-whatsapp',   color: '#16a34a', textCls: 'text-green-400',   home: 'https://web.whatsapp.com/',  prefix: 'wa', defMode: 'desktop', cols: 4, tall: true, max: 4, defCount: 4, defNames: ['WA 1', 'WA 2', 'WA 3', 'WA 4'], fitWidth: 900 },
      whatsapp2: { tab: 'WhatsApp 2', title: 'WHATSAPP 2 MULTI-GRID', icon: 'fa-brands fa-whatsapp',   color: '#0d9488', textCls: 'text-teal-400',    home: 'https://web.whatsapp.com/',  prefix: 'wb', defMode: 'desktop', cols: 4, tall: true, max: 4, defCount: 4, defNames: ['WA 1', 'WA 2', 'WA 3', 'WA 4'], fitWidth: 900 },
      tiktok:    { tab: 'TikTok',   title: 'TIKTOK MULTI-GRID',   icon: 'fa-brands fa-tiktok',     color: '#0891b2', textCls: 'text-cyan-400',    home: 'https://www.tiktok.com/',    prefix: 'tt', defMode: 'desktop', cols: 2, landscape: true, fitWidth: 1100 },
      instagram: { tab: 'Instagram', title: 'INSTAGRAM MULTI-GRID', icon: 'fa-brands fa-instagram', color: '#c026d3', textCls: 'text-fuchsia-400', home: 'https://www.instagram.com/', prefix: 'ig', defMode: 'mobile' },
      threads:   { tab: 'Threads',   title: 'THREADS MULTI-GRID',  icon: 'fa-brands fa-threads',    color: '#475569', textCls: 'text-slate-300',   home: 'https://www.threads.com/',   prefix: 'th', defMode: 'mobile' },
      mybca:     { tab: 'myBCA',     title: 'myBCA WEB',           icon: 'fa-solid fa-building-columns', color: '#0060af', textCls: 'text-blue-400', home: 'https://mybca.bca.co.id/', prefix: 'bca', defMode: 'desktop', cols: 1, tall: true, max: 1, defCount: 1, defNames: ['myBCA'] },
      laporan:   { tab: 'Laporan',   title: 'LAPORAN CUSTOMER',    icon: 'fa-solid fa-table-list',  color: '#d97706', textCls: 'text-amber-400' },
      metabiz:   { tab: 'Meta Biz',  title: 'META BUSINESS SUITE', icon: 'fa-brands fa-meta',       color: '#4f46e5', textCls: 'text-indigo-400',  home: 'https://business.facebook.com/latest/home', prefix: 'mb', defMode: 'desktop', cols: 2, landscape: true, fitWidth: 1100 },
      carousell: { tab: 'Carousell', title: 'CAROUSELL MULTI-GRID',  icon: 'fa-solid fa-store',       color: '#dc2626', textCls: 'text-red-400',     home: 'https://id.carousell.com/', prefix: 'cr', defMode: 'desktop', cols: 2, landscape: true, fitWidth: 1100 }
    };
    let currentPlatform = 'facebook';
    const platformAccounts = { whatsapp: [], whatsapp2: [], tiktok: [], instagram: [], threads: [], metabiz: [], carousell: [], mybca: [], laporan: [] };
    const platformRendered = {};

    function pfDesktopUA() { return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${REAL_CHROME_MAJOR}.0.0.0 Safari/537.36`; }
    function pfUA(mode) { return mode === 'desktop' ? pfDesktopUA() : FB_UA_LIST[1]; }

    function pfLoad(p) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem('mg_accounts_' + p) || '[]'); } catch (e) { list = []; }
      if (!Array.isArray(list) || list.length === 0) {
        const pf0 = PLATFORMS[p];
        list = Array.from({ length: pf0.defCount || 1 }, (_, i) => ({
          id: pf0.prefix + '_' + Date.now() + '_' + i,
          name: (pf0.defNames && pf0.defNames[i]) || `Akun ${i + 1}`,
          mode: pf0.defMode
        }));
      }
      // Migrasi: platform dengan jumlah layar tetap (WhatsApp = 4) ditambah layar yang kurang; login lama tetap utuh
      {
        const pfm = PLATFORMS[p];
        if (pfm && pfm.defCount && pfm.defCount > 1 && list.length < pfm.defCount) {
          for (let i = list.length; i < pfm.defCount; i++) {
            list.push({ id: pfm.prefix + '_' + Date.now() + '_' + i, name: (pfm.defNames && pfm.defNames[i]) || `Akun ${i + 1}`, mode: pfm.defMode });
          }
        }
        if (/^whatsapp/.test(p)) list.forEach((a, i) => { if (a.name === 'Layar Kiri') a.name = 'WA 1'; else if (a.name === 'Layar Kanan') a.name = 'WA 2'; });
      }
      platformAccounts[p] = list;
      pfSave(p);
    }
    function pfSave(p) {
      try { localStorage.setItem('mg_accounts_' + p, JSON.stringify(platformAccounts[p])); } catch (e) {}
      updateCount();
    }

    function pfGrid(p) {
      let g = document.getElementById('grid-' + p);
      if (!g) {
        g = document.createElement('div');
        g.id = 'grid-' + p;
        g.className = 'browser-grid';
        g.style.display = 'none';
        // Layar besar: satu baris penuh setinggi area (WhatsApp = 2 layar besar kiri & kanan)
        if (PLATFORMS[p] && PLATFORMS[p].tall) { g.style.gridTemplateRows = 'minmax(0, 1fr)'; g.style.gridAutoRows = 'minmax(0, 1fr)'; }
        // WhatsApp: 4 layar berjajar dalam 1 baris, jarak rapat & tanpa padding supaya layar selebar mungkin
        if (/^whatsapp/.test(p)) { g.style.gap = '6px'; g.style.padding = '0'; g.style.overflow = 'hidden'; }
        // Baris tetap: tiap baris berisi N card (TikTok = 2 card per baris)
        if (PLATFORMS[p] && PLATFORMS[p].cols) g.style.gridTemplateColumns = `repeat(${PLATFORMS[p].cols}, minmax(0, 1fr))`;
        document.getElementById('main-grid-area').appendChild(g);
      }
      return g;
    }

    function pfFindAcc(id) {
      for (const p of Object.keys(platformAccounts)) {
        const a = platformAccounts[p].find(x => x.id === id);
        if (a) return { p, acc: a };
      }
      return null;
    }

    function pfRenderCard(p, acc) {
      const grid = pfGrid(p);
      const card = document.createElement('div');
      card.className = 'browser-card led-idle';
      card.id = `card-${acc.id}`;
      const pf = PLATFORMS[p];
      card.innerHTML = `
        <div class="bg-slate-900 px-3 py-2 border-b border-slate-700 flex justify-between items-center text-xs">
          <div class="flex items-center space-x-1.5 truncate max-w-[120px]">
            <i class="${pf.icon} ${pf.textCls}"></i>
            <span id="ptitle-text-${acc.id}" class="font-bold text-slate-200 truncate"></span>
            <input type="text" id="ptitle-input-${acc.id}" class="hidden bg-slate-950 text-white text-xs px-1 py-0.5 rounded border border-blue-500 w-24 focus:outline-none">
          </div>
          <div class="flex items-center space-x-1">
            <button id="pedit-${acc.id}" onclick="pfToggleEdit('${acc.id}')" title="Ubah nama layar" class="text-slate-400 hover:text-amber-400 px-1"><i class="fa-solid fa-pen"></i></button>
            <button onclick="pfBack('${acc.id}')" title="Kembali" class="text-slate-400 hover:text-white px-1"><i class="fa-solid fa-arrow-left"></i></button>
            <button onclick="pfHome('${acc.id}')" title="Ke beranda ${pf.tab}" class="text-slate-400 hover:text-white px-1"><i class="fa-solid fa-house"></i></button>
            <button id="pua-${acc.id}" onclick="pfToggleUA('${acc.id}')" class="text-slate-400 hover:text-sky-400 px-1"></button>
            <button id="pmute-${acc.id}" onclick="pfToggleMute('${acc.id}')" class="text-slate-400 hover:text-white px-1"></button>
            <button onclick="pfReload('${acc.id}')" title="Refresh" class="text-slate-400 hover:text-white px-1"><i class="fa-solid fa-rotate-right"></i></button>
            ${pf.max ? '' : `<button onclick="pfRemove('${acc.id}')" title="Hapus layar" class="text-slate-400 hover:text-red-400 px-1"><i class="fa-solid fa-xmark"></i></button>`}
          </div>
        </div>
        <div id="status-${acc.id}" class="card-status hidden"></div>
        <div class="flex-1 relative overflow-hidden">
          <webview id="wv-${acc.id}" partition="persist:${p}_session_${acc.id}" webpreferences="autoplayPolicy=document-user-activation-required" ${/^whatsapp/.test(p) ? '' : 'allowpopups'}></webview>
        </div>`;
      // Card landscape: tinggi mengikuti lebar (16:10) agar halaman desktop terlihat utuh
      if (pf.landscape) { card.style.height = 'auto'; card.style.aspectRatio = '16 / 10'; }
      if (pf.tall) { card.style.height = 'auto'; } // mengisi tinggi baris grid
      grid.appendChild(card);
      document.getElementById(`ptitle-text-${acc.id}`).textContent = acc.name;
      document.getElementById(`ptitle-input-${acc.id}`).value = acc.name;

      const wv = card.querySelector('webview');
      wv.__muted = true;
      wv.setAttribute('useragent', pfUA(acc.mode));
      wv.addEventListener('dom-ready', () => { pfFit(wv, true); try { wv.setAudioMuted(wv.__muted); } catch (e) {} });
      // Bila proses halaman mati (mis. memori penuh), muat ulang otomatis (maks. 3x per 5 menit)
      let crashTimes = [];
      const recover = () => {
        const now = Date.now();
        crashTimes = crashTimes.filter(t => now - t < 300000);
        if (crashTimes.length >= 3) return;
        crashTimes.push(now);
        setTimeout(() => { try { wv.reload(); } catch (e) {} }, 3000);
      };
      wv.addEventListener('render-process-gone', recover);
      wv.addEventListener('crashed', recover);
      pfRefreshCardButtons(acc);
      loadWebviewNow(wv, pf.home);
    }

    // Zoom otomatis agar seluruh halaman desktop muat di card landscape (hanya platform landscape & mode Desktop)
    function pfFit(wv, force) {
      const before = wv.__fit;
      try {
        const f = pfFindAcc(wv.id.replace(/^wv-/, ''));
        const pf = f ? PLATFORMS[f.p] : null;
        if (pf && pf.fitWidth && f.acc.mode === 'desktop') {
          const w = wv.clientWidth;
          if (w > 0) wv.__fit = Math.min(1, w / (pf.fitWidth || 1100));
          else if (!wv.__fit) wv.__fit = 0.45;
        } else {
          wv.__fit = 1;
        }
      } catch (e) {}
      // Zoom hanya diterapkan bila berubah (zoom berulang memicu re-layout & koneksi WhatsApp tersendat)
      if (!force && before !== undefined && Math.abs(before - wv.__fit) < 0.01) { wv.__fit = before; return; }
      applyZoomTo(wv);
    }
    function pfFitAll(p) {
      (platformAccounts[p] || []).forEach(a => { const wv = document.getElementById(`wv-${a.id}`); if (wv) pfFit(wv); });
    }
    let pfResizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(pfResizeTimer);
      pfResizeTimer = setTimeout(() => { if (currentPlatform !== 'facebook') pfFitAll(currentPlatform); }, 300);
    });

    function pfRefreshCardButtons(acc) {
      const ua = document.getElementById(`pua-${acc.id}`);
      if (ua) {
        ua.title = acc.mode === 'desktop' ? 'Mode Desktop (klik untuk Mobile)' : 'Mode Mobile (klik untuk Desktop)';
        ua.innerHTML = acc.mode === 'desktop' ? '<i class="fa-solid fa-desktop"></i>' : '<i class="fa-solid fa-mobile-screen"></i>';
      }
      const wv = document.getElementById(`wv-${acc.id}`);
      const mu = document.getElementById(`pmute-${acc.id}`);
      if (mu) {
        const muted = wv ? wv.__muted !== false : true;
        mu.title = muted ? 'Suara mati (klik untuk menyalakan)' : 'Suara menyala (klik untuk mematikan)';
        mu.innerHTML = muted ? '<i class="fa-solid fa-volume-xmark"></i>' : '<i class="fa-solid fa-volume-high text-emerald-400"></i>';
      }
    }

    function pfRenderPlatform(p) {
      if (platformRendered[p]) return;
      if (!POPOUT && isPopped(p)) return;
      platformRendered[p] = true;
      pfLoad(p);
      platformAccounts[p].forEach(acc => pfRenderCard(p, acc));
    }

    function pfAddFromInput() {
      const p = currentPlatform;
      if (p === 'facebook') return;
      const input = document.getElementById('pf-new-name');
      const list = platformAccounts[p];
      if (PLATFORMS[p].max && list.length >= PLATFORMS[p].max) { alert(`${PLATFORMS[p].tab} dibatasi ${PLATFORMS[p].max} layar besar.`); return; }
      const acc = { id: PLATFORMS[p].prefix + '_' + Date.now(), name: input.value.trim() || `Akun ${list.length + 1}`, mode: PLATFORMS[p].defMode };
      list.push(acc);
      pfSave(p);
      pfRenderCard(p, acc);
      input.value = '';
      input.focus();
    }

    function pfRemove(id) {
      const f = pfFindAcc(id);
      if (!f) return;
      if (!confirm(`Hapus layar "${f.acc.name}"? Login layar ini ikut tidak dipakai lagi.`)) return;
      platformAccounts[f.p] = platformAccounts[f.p].filter(a => a.id !== id);
      const card = document.getElementById(`card-${id}`);
      if (card) card.remove();
      pfSave(f.p);
    }

    function pfToggleEdit(id) {
      const f = pfFindAcc(id);
      const txt = document.getElementById(`ptitle-text-${id}`);
      const inp = document.getElementById(`ptitle-input-${id}`);
      const btn = document.getElementById(`pedit-${id}`);
      if (!f || !txt || !inp) return;
      if (inp.classList.contains('hidden')) {
        txt.classList.add('hidden'); inp.classList.remove('hidden'); inp.focus();
        btn.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i>';
      } else {
        const v = inp.value.trim();
        if (v) { f.acc.name = v; txt.textContent = v; pfSave(f.p); }
        inp.classList.add('hidden'); txt.classList.remove('hidden');
        btn.innerHTML = '<i class="fa-solid fa-pen"></i>';
      }
    }

    function pfReload(id) { const wv = document.getElementById(`wv-${id}`); if (wv) { try { wv.reload(); } catch (e) {} } }
    function pfBack(id) { const wv = document.getElementById(`wv-${id}`); if (wv) { try { if (wv.canGoBack()) wv.goBack(); } catch (e) {} } }
    function pfHome(id) {
      const f = pfFindAcc(id), wv = document.getElementById(`wv-${id}`);
      if (f && wv) { try { wv.loadURL(PLATFORMS[f.p].home); } catch (e) {} }
    }
    function pfToggleUA(id) {
      const f = pfFindAcc(id), wv = document.getElementById(`wv-${id}`);
      if (!f || !wv) return;
      f.acc.mode = f.acc.mode === 'desktop' ? 'mobile' : 'desktop';
      pfSave(f.p);
      try { wv.setUserAgent(pfUA(f.acc.mode)); wv.reloadIgnoringCache(); } catch (e) {}
      pfFit(wv, true);
      pfRefreshCardButtons(f.acc);
    }
    function pfToggleMute(id) {
      const f = pfFindAcc(id), wv = document.getElementById(`wv-${id}`);
      if (!f || !wv) return;
      wv.__muted = !(wv.__muted !== false);
      try { wv.setAudioMuted(wv.__muted); } catch (e) {}
      pfRefreshCardButtons(f.acc);
    }
    function pfReloadAll() { (platformAccounts[currentPlatform] || []).forEach(a => pfReload(a.id)); }
    function pfMuteAll(mute) {
      (platformAccounts[currentPlatform] || []).forEach(a => {
        const wv = document.getElementById(`wv-${a.id}`);
        if (!wv) return;
        wv.__muted = mute;
        try { wv.setAudioMuted(mute); } catch (e) {}
        pfRefreshCardButtons(a);
      });
    }
    function pfHomeAll() { (platformAccounts[currentPlatform] || []).forEach(a => pfHome(a.id)); }

    // ----- Header: judul dinamis + tab platform -----
    function pfBuildHeader() {
      const sb = document.getElementById('main-sidebar');
      const h1 = sb.querySelector('h1');
      if (!h1 || document.getElementById('platform-tabs')) return;
      const headerRow = h1.closest('.border-b');

      const tabs = document.createElement('div');
      tabs.id = 'platform-tabs';
      tabs.className = 'grid grid-cols-3 gap-1';
      tabs.classList.toggle('sb-hide-collapsed', document.getElementById('main-sidebar').classList.contains('sb-collapsed'));
      PLATFORM_ORDER.forEach(p => {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = 'pftab-' + p;
        b.title = p === 'facebook' ? 'Facebook Marketplace' : PLATFORMS[p].tab;
        b.onclick = (ev) => onPlatformTab(p, !!(ev && ev.ctrlKey));
        b.className = 'flex flex-col items-center gap-0.5 py-1.5 rounded-lg border text-[10px] font-semibold transition';
        tabs.appendChild(b);
      });
      headerRow.insertAdjacentElement('afterend', tabs);

      // Panel alat untuk platform non-Facebook
      const tools = document.createElement('div');
      tools.id = 'pf-tools';
      tools.className = 'space-y-4';
      tools.classList.toggle('sb-hide-collapsed', document.getElementById('main-sidebar').classList.contains('sb-collapsed'));
      tools.style.display = 'none';
      tools.innerHTML = `
        <div id="pf-add-panel" class="bg-slate-800/60 p-3 rounded-lg border border-slate-700">
          <label class="block text-xs font-semibold text-slate-300 mb-1">Tambah Layar Akun Baru</label>
          <div class="flex gap-2 mb-2">
            <input type="text" id="pf-new-name" placeholder="Nama Akun (misal: Akun 2)" class="w-full bg-slate-950 text-white text-xs px-2.5 py-1.5 rounded border border-slate-700 focus:outline-none focus:border-blue-500">
            <button onclick="pfAddFromInput()" class="bg-blue-600 hover:bg-blue-500 text-white text-xs px-3 py-1.5 rounded font-semibold transition"><i class="fa-solid fa-plus"></i></button>
          </div>
          <p class="text-[10px] text-slate-400">Login disimpan permanen per layar. Masuk sendiri di tiap layar.</p>
        </div>
        <div class="bg-slate-800/60 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs font-bold text-slate-300 uppercase tracking-wider">Aksi Semua Layar</p>
          <div class="grid grid-cols-2 gap-1.5">
            <button onclick="pfReloadAll()" class="bg-slate-700 hover:bg-slate-600 text-white text-[11px] py-1.5 rounded font-semibold"><i class="fa-solid fa-rotate-right mr-1"></i>Refresh</button>
            <button onclick="pfHomeAll()" class="bg-slate-700 hover:bg-slate-600 text-white text-[11px] py-1.5 rounded font-semibold"><i class="fa-solid fa-house mr-1"></i>Beranda</button>
            <button onclick="pfMuteAll(true)" class="bg-slate-700 hover:bg-slate-600 text-white text-[11px] py-1.5 rounded font-semibold"><i class="fa-solid fa-volume-xmark mr-1"></i>Mute semua</button>
            <button onclick="pfMuteAll(false)" class="bg-slate-700 hover:bg-slate-600 text-white text-[11px] py-1.5 rounded font-semibold"><i class="fa-solid fa-volume-high mr-1"></i>Suara semua</button>
          </div>
          <p class="text-[10px] text-slate-500">Ikon di header tiap layar: mode Desktop/Mobile, suara, kembali, beranda.</p>
        </div>`;
      tabs.insertAdjacentElement('afterend', tools);
      try { waFuBuildPanel(tools); } catch (e) { console.warn('Panel auto chat gagal:', e); }
      try { crBuildPanel(tools); } catch (e) { console.warn('Panel Carousell gagal:', e); }

      const pill = document.createElement('div');
      pill.id = 'bot-pill';
      pill.classList.toggle('sb-hide-collapsed', document.getElementById('main-sidebar').classList.contains('sb-collapsed'));
      pill.style.display = 'none';
      pill.className = 'flex items-center justify-between gap-2 bg-emerald-900/40 border border-emerald-700 rounded-lg px-2 py-1.5 text-[10px] text-emerald-300';
      pill.innerHTML = '<span><i class="fa-solid fa-circle-play mr-1"></i>Bot Marketplace tetap berjalan</span><button onclick="stopPosting()" class="bg-red-600 hover:bg-red-500 text-white px-2 py-0.5 rounded font-bold">Berhenti</button>';
      tabs.insertAdjacentElement('afterend', pill);
      try { popoutBuildUi(pill); } catch (e) { console.warn('UI pop-out gagal:', e); }
      if (window.SMWorkspace) SMWorkspace.applySidebarState();
      pfRefreshTabs();
    }

    function pfRefreshTabs() {
      PLATFORM_ORDER.forEach(p => {
        const b = document.getElementById('pftab-' + p);
        if (!b) return;
        const on = p === currentPlatform;
        const n = p === 'facebook' ? accountList.length : (platformRendered[p] ? platformAccounts[p].length : null);
        b.style.background = on ? PLATFORMS[p].color : '';
        b.style.borderColor = on ? PLATFORMS[p].color : '';
        b.className = 'flex flex-col items-center gap-0.5 py-1.5 rounded-lg border text-[9px] leading-tight font-semibold transition min-w-0 ' +
          (on ? 'text-white' : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800');
        b.innerHTML = `<i class="${PLATFORMS[p].icon} text-sm"></i><span class="max-w-full truncate">${PLATFORMS[p].tab}</span><span class="opacity-70">${n != null ? '(' + n + ')' : '&nbsp;'}</span>`;
      });
    }

    // Panel & tombol khusus Marketplace Facebook (disembunyikan di platform lain)
    function pfFbOnlyPanels() {
      const q = sel => { const e = document.querySelector(sel); return e ? (e.closest('div.rounded-lg') || e.parentElement) : null; };
      return [
        q('button[onclick="openGroupDesktopPage()"]'),
        q('#new-acc-name'),
        q('#excel-file-input'),
        q('#post-category')
      ].filter(Boolean);
    }

    // ----- Sidebar kiri: disembunyikan di WhatsApp (4 layar penuh), tombol pegangan membukanya sebagai overlay -----
    let WA_SB_OPEN = false;
    function pfApplySidebar(p) {
      const sb = document.getElementById('main-sidebar');
      if (!sb) return;
      let btn = document.getElementById('wa-sb-toggle');
      if (!btn) {
        btn = document.createElement('button');
        btn.id = 'wa-sb-toggle';
        btn.type = 'button';
        btn.onclick = () => { WA_SB_OPEN = !WA_SB_OPEN; pfApplySidebar(currentPlatform); setTimeout(() => pfFitAll(currentPlatform), 100); };
        document.body.appendChild(btn);
      }
      if (!/^whatsapp/.test(p)) {
        if (sb.dataset.waManaged) { sb.classList.remove('hidden'); delete sb.dataset.waManaged; }
        WA_SB_OPEN = false;
        sb.classList.remove('wa-overlay');
        btn.style.display = 'none';
        return;
      }
      sb.dataset.waManaged = '1';
      btn.style.display = 'flex';
      btn.title = WA_SB_OPEN ? 'Tutup menu' : 'Buka menu';
      btn.innerHTML = WA_SB_OPEN ? '<i class="fa-solid fa-chevron-left"></i>' : '<i class="fa-solid fa-chevron-right"></i>';
      sb.classList.toggle('wa-overlay', WA_SB_OPEN);
      sb.classList.toggle('hidden', !WA_SB_OPEN);
      if (btn.parentElement !== document.body) document.body.appendChild(btn);
      btn.style.left = WA_SB_OPEN ? '320px' : '0';
    }

    function setPlatform(p) {
      if (!PLATFORMS[p] || p === currentPlatform) return;
      currentPlatform = p;
      if (window.SMWorkspace) SMWorkspace.setWorkspaceView('browser');
      if (!POPOUT) { try { localStorage.setItem('sm_platform', p); } catch (e) {} }
      {
        const rpEl = document.getElementById('report-page');
        const mainEl = document.getElementById('main-grid-area');
        if (p === 'laporan') {
          kaHide(mainEl); rpEl.classList.remove('hidden');
          if (!RP) rpLoad();
          rpRenderTable();
        } else { rpEl.classList.add('hidden'); kaShow(mainEl); }
      }
      if (p !== 'facebook' && p !== 'laporan') pfRenderPlatform(p);

      const isFb = p === 'facebook';
      pfFbOnlyPanels().forEach(el => { el.style.display = isFb ? '' : 'none'; });
      const tools = document.getElementById('pf-tools');
      if (tools) tools.style.display = (isFb || p === 'laporan') ? 'none' : '';
      const addPanel = document.getElementById('pf-add-panel');
      if (addPanel) addPanel.style.display = (!isFb && PLATFORMS[p].max) ? 'none' : '';

      // Grid yang ditinggalkan TIDAK di-display:none bila perlu tetap hidup:
      // Facebook saat bot Marketplace berjalan, dan WhatsApp (agar koneksi tidak terputus / reload).
      const fbRunning = !!(currentRun && !currentRun.finished);
      fbPlaceGrids();
      Object.keys(platformAccounts).forEach(k => {
        if (platformRendered[k]) pfPlaceGrid(pfGrid(k), k === p, /^(whatsapp|mybca)/.test(k) || (k === 'carousell' && crRunning()));
      });

      // Judul header
      const sb = document.getElementById('main-sidebar');
      const pf = PLATFORMS[p];
      const h1 = sb.querySelector('h1'); if (h1) h1.textContent = pf.title;
      const sub = h1 ? h1.nextElementSibling : null; if (sub) { sub.textContent = 'Persistent Session Manager'; sub.className = 'text-[10px] ' + pf.textCls; }
      const logo = sb.querySelector('.w-8.h-8.rounded-lg');
      if (logo) { logo.style.background = pf.color; logo.innerHTML = `<i class="${pf.icon} text-base"></i>`; }

      try { pfApplySidebar(p); } catch (e) { console.warn('Sidebar WA', e); }
      if (!isFb) { pfFitAll(p); setTimeout(() => pfFitAll(p), 400); } // grid sudah tampil -> ukur ulang lebar card
      try { waFuOnPlatform(p); } catch (e) {}
      try { crOnPlatform(p); } catch (e) {}
      try { fbBarVisibility(); phRefresh(); } catch (e) {}
      pfRefreshTabs();
      updateCount();
    }

    // ----- Sembunyikan tanpa menghentikan proses -----
    // display:none membuat webview berukuran 0 (klik/ketik bot gagal) dan dibekukan Chromium (WhatsApp putus & reload).
    // Solusinya: elemen digeser keluar layar dengan ukuran tetap, sehingga webview tetap "hidup".
    let GS_ACTIVE = 0; // jumlah proses share grup yang sedang berjalan
    function kaHide(el) {
      if (!el || el.__kaHidden) return;
      const r = el.getBoundingClientRect();
      el.__kaPrev = el.getAttribute('style') || '';
      el.__kaHidden = true;
      const w = Math.max(Math.round(r.width), 700), h = Math.max(Math.round(r.height), 500);
      el.style.cssText += `;position:fixed;left:-30000px;top:0;width:${w}px;height:${h}px;flex:none;pointer-events:none;`;
    }
    function kaShow(el) {
      if (!el || !el.__kaHidden) return;
      el.__kaHidden = false;
      if (el.__kaPrev) el.setAttribute('style', el.__kaPrev); else el.removeAttribute('style');
    }
    function pfPlaceGrid(el, show, keep) {
      if (!el) return;
      if (show) { kaShow(el); el.style.display = ''; return; }
      if (keep) { el.style.display = ''; kaHide(el); return; }
      kaShow(el);
      el.style.display = 'none';
    }

    // Penanda bot Marketplace berjalan saat membuka platform lain (dengan tombol Berhenti)
    function pfUpdateBotPill() {
      const pill = document.getElementById('bot-pill');
      if (!pill) return;
      const running = !!(currentRun && !currentRun.finished);
      pill.style.display = (running && currentPlatform !== 'facebook') ? '' : 'none';
    }
    setInterval(pfUpdateBotPill, 1500);

    function platformInit() {
      // Layar bot inbox dipindah ke body supaya tetap hidup walau halaman Inbox ditutup
      try {
        const iw = document.getElementById('inbox-workers');
        if (iw && iw.parentElement !== document.body) document.body.appendChild(iw);
      } catch (e) {}
      pfBuildHeader();
      let saved = 'facebook';
      if (POPOUT && PLATFORMS[POPOUT]) saved = POPOUT;
      else if (!POPOUT) { try { saved = localStorage.getItem('sm_platform') || 'facebook'; } catch (e) {} }
      if (PLATFORMS[saved] && saved !== 'facebook' && (saved !== 'laporan' || POPOUT)) setPlatform(saved);
    }

    // =====================================================================
    // WHATSAPP AUTO CHAT (FOLLOW-UP)
    // Mulai dari chat PALING BAWAH, hanya chat pribadi (grup/broadcast dilewati),
    // diketik huruf demi huruf seperti manusia, pesan diambil bergiliran dari 50 kolom
    // (manual / Excel). Ada batas harian, cooldown per kontak, jeda acak, dan istirahat panjang.
    // =====================================================================
    const WA_FU_MAX_MSGS = 50;
    const waFuState = {};
    function waFuSt(p) { return waFuState[p] || (waFuState[p] = { running: false, stop: false, use: {}, last: -1, logs: [], status: '' }); }
    const waFuKey = (k, p) => 'wa_fu_' + k + '_' + p;
    function waFuLoad(key, def) { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; } catch (e) { return def; } }
    function waFuSave(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
    const WA_FU_DEF = { screen: '', max: 20, daily: 60, cooldown: 7, gapMin: 45, gapMax: 120, longBreak: true, target: 'all' };

    // =====================================================================
    // CAROUSELL: BLAST IKLAN DARI EXCEL
    // Alur per iklan (tiap layar punya antrean sendiri, berjalan serentak):
    //   beranda -> klik "Sell" -> unggah foto -> judul -> kategori -> kondisi -> harga -> deskripsi
    //   -> Meet-up: hapus lokasi lama, tambah lokasi dari Excel -> klik "List now" -> tunggu konfirmasi.
    // Semua langkah memakai klik asli + ketik huruf demi huruf (sama seperti bot Facebook).
    // Pengaman: jeda acak antar iklan, batas iklan per layar, berhenti bila ada captcha / pembatasan,
    // dan MODE UJI COBA (isi form saja, tidak menekan "List now").
    // =====================================================================
    const CR_HOME = 'https://id.carousell.com/';
    const CR_SELL_TEXTS = ['sell', 'jual'];
    const CR_SUBMIT_TEXTS = ['list now', 'listing sekarang', 'tayangkan sekarang', 'pasang sekarang', 'iklankan sekarang', 'jual sekarang', 'posting sekarang', 'post now'];
    const CR_NOTES_TEXTS = ['add notes', 'tambah catatan', 'tambahkan catatan'];
    const CR_ALIASES = {
      category: ['kategori', 'kategoritarget', 'category'],
      title: ['judul', 'title', 'namaproduk', 'apayangandajual', 'produk', 'nama', 'namabarang', 'listingtitle'],
      price: ['harga', 'price', 'hargarp'],
      location: ['lokasi', 'location', 'lokasimeetup', 'meetup', 'lokasitarget'],
      desc: ['keterangan', 'deskripsi', 'description', 'desc', 'detail'],
      photos: ['foto', 'photo', 'photos', 'gambar', 'image', 'images', 'fotoproduk'],
      cond: ['kondisi', 'condition']
    };
    const CR = { rows: [], baseDir: '', run: null };
    const CR_CFG_DEF = { mode: 'split', delayMin: 40, delayMax: 90, maxPer: 20, cond: 'excel', defCat: '', dry: true, clearLoc: true, locFailGo: false };
    let CR_CFG = Object.assign({}, CR_CFG_DEF);
    try { Object.assign(CR_CFG, JSON.parse(localStorage.getItem('sm_cr_cfg') || '{}')); } catch (e) {}

    function crRunning() { try { return !!(CR.run && !CR.run.finished); } catch (e) { return false; } }

    function crLog(name, msg) {
      const box = document.getElementById('cr-log');
      if (!box) return;
      const row = document.createElement('div');
      row.textContent = `${name}: ${msg}`;
      box.appendChild(row);
      while (box.children.length > 300) box.removeChild(box.firstChild);
      box.scrollTop = box.scrollHeight;
    }

    // ---------- Panel ----------
    function crBuildPanel(host) {
      if (!host || document.getElementById('cr-panel')) return;
      const box = document.createElement('div');
      box.id = 'cr-panel';
      box.style.display = 'none';
      box.className = 'bg-slate-800/60 p-3 rounded-lg border border-red-700/60 space-y-2';
      const inp = 'w-full bg-slate-950 text-white text-[11px] px-2 py-1 rounded border border-slate-700 focus:outline-none focus:border-red-500';
      box.innerHTML = `
        <p class="text-xs font-bold text-red-400 uppercase tracking-wider"><i class="fa-solid fa-bullhorn mr-1"></i>Blast Iklan Carousell (Excel)</p>

        <div>
          <label class="block text-[11px] text-slate-300 mb-0.5">File Excel (.xlsx / .xls)</label>
          <input type="file" id="cr-excel-input" accept=".xlsx, .xls" onchange="crHandleExcel(event)" class="w-full bg-slate-950 text-white text-[10px] px-2 py-1 rounded border border-slate-700 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-semibold file:bg-red-600 file:text-white hover:file:bg-red-500 cursor-pointer">
          <div class="flex items-center justify-between bg-slate-950 px-2 py-1 rounded border border-slate-700 text-[11px] mt-1">
            <span class="text-slate-400">Data Excel:</span>
            <span id="cr-excel-info" class="font-bold text-amber-400">Belum ada file</span>
          </div>
          <div class="flex items-center justify-between gap-2 mt-1">
            <button onclick="crDownloadTemplate()" class="text-[10px] text-sky-400 hover:text-sky-300 underline">Unduh contoh Excel</button>
            <button type="button" onclick="SMWorkspace.loadAllReadyToCarousell()" class="text-[10px] bg-red-600/80 hover:bg-red-500 text-white px-2 py-0.5 rounded font-semibold">Muat Data Listing</button>
          </div>
          <p class="text-[10px] text-slate-500">Kolom: Kategori, Judul, Harga, Lokasi (banyak lokasi pisahkan ;), Keterangan, Foto (pisahkan ; atau nama folder), Kondisi.</p>
        </div>

        <div>
          <label class="block text-[11px] text-slate-300 mb-0.5">Pembagian baris</label>
          <select id="cr-mode" class="${inp}">
            <option value="split">Baris dibagi antar layar (disarankan)</option>
            <option value="all">Tiap layar memproses semua baris</option>
          </select>
        </div>

        <div class="grid grid-cols-3 gap-1.5">
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Jeda min (dtk)</label><input type="number" min="5" id="cr-delay-min" class="${inp}"></div>
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Jeda maks (dtk)</label><input type="number" min="5" id="cr-delay-max" class="${inp}"></div>
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Maks iklan/layar</label><input type="number" min="0" id="cr-max-per" class="${inp}" title="0 = tanpa batas"></div>
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          <div>
            <label class="block text-[10px] text-slate-400 mb-0.5">Kondisi</label>
            <select id="cr-cond" class="${inp}">
              <option value="excel">Ikut Excel (kosong = Baru)</option>
              <option value="new">Selalu Baru</option>
              <option value="used">Selalu Bekas</option>
              <option value="skip">Jangan pilih</option>
            </select>
          </div>
          <div>
            <label class="block text-[10px] text-slate-400 mb-0.5">Kategori bawaan</label>
            <input type="text" id="cr-defcat" placeholder="kosong = Property > Rentals" class="${inp}" title="Dipakai bila kolom Kategori Excel kosong. Contoh: Property > Rentals">
          </div>
        </div>

        <label class="flex items-start gap-1.5 text-[11px] text-amber-300 cursor-pointer"><input type="checkbox" id="cr-dry" class="mt-0.5"><span><b>Mode uji coba</b>: isi form 1 iklan per layar, TIDAK menekan "List now"</span></label>
        <label class="flex items-start gap-1.5 text-[11px] text-slate-300 cursor-pointer"><input type="checkbox" id="cr-clearloc" class="mt-0.5"><span>Hapus lokasi meet-up lama sebelum menambah lokasi Excel</span></label>
        <label class="flex items-start gap-1.5 text-[11px] text-slate-300 cursor-pointer"><input type="checkbox" id="cr-locfail" class="mt-0.5"><span>Tetap posting walau lokasi gagal ditambahkan</span></label>

        <div class="space-y-1.5 pt-1">
          <button id="cr-start-btn" onclick="crStart()" class="w-full bg-red-600 hover:bg-red-500 text-white text-xs py-2 rounded font-bold shadow flex items-center justify-center gap-1.5 transition"><i class="fa-solid fa-bullhorn"></i> Mulai Blast Carousell</button>
          <button id="cr-stop-btn" onclick="crStop()" class="hidden w-full bg-slate-600 hover:bg-slate-500 text-white text-xs py-2 rounded font-bold shadow flex items-center justify-center gap-1.5 transition"><i class="fa-solid fa-stop"></i> Berhenti</button>
          <div id="cr-log" class="bg-slate-950 border border-slate-800 rounded p-1.5 text-[10px] text-slate-300 max-h-40 overflow-y-auto empty:hidden"></div>
        </div>
        <p class="text-[10px] text-slate-500">Login manual di tiap layar (disarankan bahasa Inggris). Jeda acak antar iklan dan batas per layar membantu akun tetap aman.</p>`;
      host.appendChild(box);
      crFillCfgUi();
      box.addEventListener('change', crSaveCfg);
      box.addEventListener('input', crSaveCfg);
    }
    function crOnPlatform(p) {
      const panel = document.getElementById('cr-panel');
      if (panel) panel.style.display = (p === 'carousell') ? '' : 'none';
    }
    function crFillCfgUi() {
      const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
      const chk = (id, v) => { const e = document.getElementById(id); if (e) e.checked = !!v; };
      set('cr-mode', CR_CFG.mode); set('cr-delay-min', CR_CFG.delayMin); set('cr-delay-max', CR_CFG.delayMax);
      set('cr-max-per', CR_CFG.maxPer); set('cr-cond', CR_CFG.cond); set('cr-defcat', CR_CFG.defCat);
      chk('cr-dry', CR_CFG.dry); chk('cr-clearloc', CR_CFG.clearLoc); chk('cr-locfail', CR_CFG.locFailGo);
    }
    function crSaveCfg() {
      const v = id => { const e = document.getElementById(id); return e ? e.value : ''; };
      const c = id => { const e = document.getElementById(id); return !!(e && e.checked); };
      const num = (id, d, min) => { const n = parseInt(v(id), 10); return isNaN(n) ? d : Math.max(min, n); };
      CR_CFG = {
        mode: v('cr-mode') || 'split', delayMin: num('cr-delay-min', 40, 5), delayMax: num('cr-delay-max', 90, 5),
        maxPer: num('cr-max-per', 20, 0), cond: v('cr-cond') || 'excel', defCat: v('cr-defcat').trim(),
        dry: c('cr-dry'), clearLoc: c('cr-clearloc'), locFailGo: c('cr-locfail')
      };
      try { localStorage.setItem('sm_cr_cfg', JSON.stringify(CR_CFG)); } catch (e) {}
    }

    // ---------- Excel ----------
    function crParseSheet(rows) {
      const cleaned = rows.filter(r => Array.isArray(r) && r.some(c => cellToString(c) !== ''));
      if (!cleaned.length) return [];
      const firstNorm = cleaned[0].map(normHeader);
      const colMap = {};
      Object.keys(CR_ALIASES).forEach(key => {
        const idx = firstNorm.findIndex(h => CR_ALIASES[key].includes(h));
        if (idx >= 0) colMap[key] = idx;
      });
      let dataRows;
      if (colMap.title !== undefined || colMap.price !== undefined) {
        dataRows = cleaned.slice(1);
      } else {
        colMap.category = 0; colMap.title = 1; colMap.price = 2; colMap.location = 3; colMap.desc = 4; colMap.photos = 5; colMap.cond = 6;
        dataRows = cleaned;
      }
      const get = (r, key) => colMap[key] === undefined ? '' : cellToString(r[colMap[key]]);
      return dataRows.map(r => {
        let price = get(r, 'price');
        if (/^[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+$/.test(price)) price = String(Math.round(Number(price.replace(',', '.'))));
        price = price.replace(/[^0-9]/g, '');
        return { category: get(r, 'category'), title: get(r, 'title').trim(), price: price, location: get(r, 'location').trim(), desc: get(r, 'desc'), photos: get(r, 'photos'), cond: get(r, 'cond') };
      }).filter(row => row.title || row.price);
    }
    async function crHandleExcel(event) {
      const file = event.target.files && event.target.files[0];
      const info = document.getElementById('cr-excel-info');
      if (!file) return;
      try {
        const lib = await ensureXLSX();
        const buf = await file.arrayBuffer();
        const wb = lib.read(new Uint8Array(buf), { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = lib.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
        CR.rows = crParseSheet(rows);
        const p = getFilePath(file);
        CR.baseDir = p ? p.replace(/[\\/][^\\/]*$/, '') : '';
        if (!CR.rows.length) { info.textContent = 'Excel kosong'; alert('Tidak ada data terbaca. Baris pertama harus header: Kategori, Judul, Harga, Lokasi, Keterangan, Foto, Kondisi.'); return; }
        const noPhoto = CR.rows.filter(r => !r.photos).length;
        info.textContent = `${CR.rows.length} baris` + (noPhoto ? ` · ${noPhoto} tanpa foto` : '');
        crLog('SISTEM', `📄 Excel dibaca: ${CR.rows.length} baris${CR.baseDir ? '' : ' (folder Excel tidak terbaca, pakai alamat foto lengkap)'}`);
        if (noPhoto) crLog('SISTEM', `⚠️ ${noPhoto} baris tidak punya foto dan akan dilewati`);
      } catch (err) {
        console.error(err);
        info.textContent = 'Gagal baca file';
        alert('Gagal membaca Excel: ' + (err && err.message ? err.message : err));
      }
    }
    async function crDownloadTemplate() {
      try {
        const lib = await ensureXLSX();
        const aoa = [
          ['Kategori', 'Judul', 'Harga', 'Lokasi', 'Keterangan', 'Foto', 'Kondisi'],
          ['Property > Rentals', 'Sewa Apartemen Treepark BSD Full Furnished', 1500000, 'BSD City; Stasiun Tangerang', 'Apartemen bersih, siap huni.\nHubungi untuk survey.', 'C:\\foto\\apartemen1', 'Baru']
        ];
        const wb = lib.utils.book_new();
        lib.utils.book_append_sheet(wb, lib.utils.aoa_to_sheet(aoa), 'Carousell');
        const out = lib.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'contoh-carousell.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      } catch (e) { alert('Gagal membuat contoh Excel: ' + (e && e.message ? e.message : e)); }
    }

    // ---------- Skrip di dalam halaman Carousell (dijalankan lewat executeJavaScript) ----------
    function crLoginStateInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      function low(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      if (!/carousell|karousell/i.test(location.hostname)) return 'blank';
      if (document.readyState === 'loading') return 'loading';
      var hasPw = Array.from(document.querySelectorAll('input[type="password"]')).some(vis);
      var els = Array.from(document.querySelectorAll('a,button,[role="button"]'));
      var hasLogin = els.some(function (e) { return vis(e) && ['log in', 'login', 'masuk', 'sign up', 'daftar'].indexOf(low(e.textContent)) > -1; });
      var hasUser = !!document.querySelector('a[href*="/manage-listings"],a[href*="/inbox"],a[href*="/u/"],a[href*="/profile"]');
      if (hasPw) return 'login';
      if (hasLogin && !hasUser) return 'login';
      return 'ready';
    }

    function crFormStateInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
      var t = String(document.body ? document.body.innerText : '').toLowerCase();
      var form = ['listing title', 'select photos', 'list an item', 'judul iklan', 'pilih foto', 'drag photos here'].some(function (k) { return t.indexOf(k) > -1; });
      var login = Array.from(document.querySelectorAll('input[type="password"]')).some(vis);
      return { form: form, login: login };
    }

    // Menandai kolom isian (data-sm-cr) berdasarkan label/placeholder: title | price | desc | addloc
    function crMarkFieldInPage(kind) {
      var A = {
        title: ['listing title', 'name your listing', 'judul iklan', 'judul', 'nama iklan'],
        price: ['price', 'harga'],
        desc: ['description', 'deskripsi', 'keterangan'],
        addloc: ['add location', 'tambah lokasi', 'tambahkan lokasi']
      }[kind] || [];
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      function low(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var bad = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
      var els = Array.from(document.querySelectorAll('input,textarea')).filter(function (e) {
        if (!vis(e)) return false;
        return !(e.tagName === 'INPUT' && bad.indexOf(String(e.type || 'text').toLowerCase()) > -1);
      });
      var best = null, bestScore = 0;
      els.forEach(function (e) {
        var attrs = [low(e.placeholder), low(e.getAttribute('aria-label')), low(e.name), low(e.id)];
        try { if (e.labels) Array.from(e.labels).forEach(function (l) { attrs.push(low(l.textContent)); }); } catch (x) {}
        var ptxt = '';
        var p = e.parentElement;
        for (var i = 0; i < 3 && p; i++, p = p.parentElement) {
          var t = low(p.textContent);
          if (t && t.length < 70) { ptxt = t; break; }
        }
        var s = 0;
        A.forEach(function (a) {
          if (attrs.some(function (h) { return h && h.indexOf(a) > -1; })) s = Math.max(s, 3);
          else if (ptxt && (ptxt === a || ptxt.indexOf(a) === 0)) s = Math.max(s, 2);
          else if (ptxt && ptxt.indexOf(a) > -1) s = Math.max(s, 1);
        });
        if (s > 0) {
          if (kind === 'desc' && e.tagName === 'TEXTAREA') s += 2;
          if (kind !== 'desc' && e.tagName === 'INPUT') s += 1;
        }
        if (s > bestScore) { bestScore = s; best = e; }
      });
      if (!best && kind === 'desc') {
        best = Array.from(document.querySelectorAll('[contenteditable="true"],[role="textbox"]')).filter(vis)[0] || null;
      }
      if (!best) return { found: false };
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      best.setAttribute('data-sm-cr', '1');
      try { best.scrollIntoView({ block: 'center' }); } catch (e) {}
      return { found: true, tag: best.tagName, value: String(best.value || best.textContent || '').slice(0, 60) };
    }

    // Menandai elemen yang bisa diklik berdasarkan teks. spec: { texts, exact, pick:'first'|'last', below }
    function crMarkTextInPage(spec) {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      function low(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      function innermost(list) { return list.filter(function (e) { return !list.some(function (o) { return o !== e && e.contains(o); }); }); }
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      var texts = (spec.texts || []).map(low);
      var cands = Array.from(document.querySelectorAll('button,[role="button"],[role="option"],[role="radio"],[role="menuitem"],a,label,li,div,span,p,h3,h4')).filter(function (e) {
        if (!vis(e)) return false;
        var t = low(e.textContent);
        if (!t || t.length > 80) return false;
        return texts.some(function (x) { return spec.exact === false ? t.indexOf(x) > -1 : t === x; });
      });
      cands = innermost(cands);
      if (spec.below) {
        var bl = low(spec.below);
        var labs = innermost(Array.from(document.querySelectorAll('label,div,span,p,h3,h4')).filter(function (e) { return vis(e) && low(e.textContent) === bl; }));
        if (!labs.length) cands = [];
        else {
          var lb = labs[0].getBoundingClientRect();
          cands = cands.filter(function (e) { var r = e.getBoundingClientRect(); return r.top >= lb.bottom - 4 && r.top <= lb.bottom + 140; });
        }
      }
      if (spec.with) {
        var wl = low(spec.with);
        var pref = cands.filter(function (e) {
          var p = e.parentElement;
          for (var i = 0; i < 3 && p; i++, p = p.parentElement) {
            var t = low(p.textContent);
            if (t.length < 120 && t.indexOf(wl) > -1) return true;
          }
          return false;
        });
        if (pref.length) cands = pref;
      }
      if (!cands.length) return { found: false };
      cands.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
      var el = spec.pick === 'last' ? cands[cands.length - 1] : cands[0];
      var btn = el.closest('button,[role="button"]');
      var disabled = !!(btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true'));
      el.setAttribute('data-sm-cr', '1');
      return { found: true, text: low(el.textContent), disabled: disabled };
    }

    // Jumlah elemen yang memuat salah satu teks (untuk menghitung kartu lokasi lewat "Add notes")
    function crCountTextInPage(texts) {
      function vis(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
      var ts = texts.map(function (x) { return String(x).toLowerCase(); });
      var list = Array.from(document.querySelectorAll('a,button,[role="button"],span,div,p')).filter(function (e) {
        if (!vis(e) || e.children.length > 0) return false;
        var t = String(e.textContent || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
        return ts.indexOf(t) > -1;
      });
      return list.length;
    }

    // Perkiraan jumlah foto yang sudah masuk (thumbnail di bawah area unggah)
    function crThumbsInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20; }
      var zone = Array.from(document.querySelectorAll('div,span,p')).filter(function (e) {
        if (e.children.length > 3) return false;
        var t = String(e.textContent || '').toLowerCase();
        return t.indexOf('drag photos here') > -1 || t.indexOf('seret foto') > -1 || t.indexOf('tarik foto') > -1;
      })[0];
      var n = 0;
      var imgs = Array.from(document.querySelectorAll('img')).filter(vis);
      if (zone) {
        var zr = zone.getBoundingClientRect();
        var host = zone.closest('div[class]') || zone;
        var hr = host.getBoundingClientRect();
        imgs.forEach(function (i) {
          var r = i.getBoundingClientRect();
          if (r.top >= zr.bottom - 5 && r.left >= hr.left - 40 && r.right <= hr.right + 120 && r.width < 400) n++;
        });
      }
      if (!n) imgs.forEach(function (i) { var s = i.currentSrc || i.src || ''; if (s.indexOf('blob:') === 0 || s.indexOf('data:image') === 0) n++; });
      if (!n) {
        var cover = Array.from(document.querySelectorAll('div,span,p')).some(function (e) { return e.children.length === 0 && /^cover$/i.test(String(e.textContent || '').trim()) && e.getBoundingClientRect().width > 0; });
        if (cover) n = 1;
      }
      return n;
    }

    // Unggah foto: mode 'direct' (isi input file), 'intercept' (cegat klik input file, lalu app mengklik "Select photos"), 'drop' (drag & drop)
    function crPhotosInPage(photos, mode) {
      try {
        if (photos) {
          window.__crFiles = photos.map(function (p) {
            var bs = atob(p.data.split(',')[1]);
            var ab = new Uint8Array(bs.length);
            for (var i = 0; i < bs.length; i++) ab[i] = bs.charCodeAt(i);
            return new File([ab], p.name, { type: p.type });
          });
        }
        var files = window.__crFiles || [];
        if (!files.length) return 'NO_FILES';
        function setFiles(input, list, useReact) {
          var dt = new DataTransfer();
          list.forEach(function (f) { dt.items.add(f); });
          try { input.files = dt.files; } catch (e) {}
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          if (useReact) {
            try {
              var k = Object.keys(input).find(function (x) { return x.indexOf('__reactProps') === 0; });
              if (k && input[k] && typeof input[k].onChange === 'function') {
                input[k].onChange({ target: input, currentTarget: input, type: 'change', persist: function () {}, preventDefault: function () {}, stopPropagation: function () {}, nativeEvent: new Event('change') });
              }
            } catch (e) {}
          }
        }
        var inputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(function (i) {
          var a = (i.getAttribute('accept') || '').toLowerCase();
          return !a || a.indexOf('image') > -1;
        });
        if (mode === 'direct') {
          if (!inputs.length) return 'NO_INPUT';
          if (inputs[0].multiple) setFiles(inputs[0], files, false);
          else files.forEach(function (f, idx) { if (inputs[idx]) setFiles(inputs[idx], [f], false); });
          return 'DIRECT inputs=' + inputs.length;
        }
        if (mode === 'intercept') {
          window.__crPending = files; window.__crPendingUsed = false;
          if (!window.__crClickPatched) {
            window.__crClickPatched = true;
            var orig = HTMLInputElement.prototype.click;
            HTMLInputElement.prototype.click = function () {
              if (this.type === 'file' && window.__crPending && !window.__crPendingUsed) {
                window.__crPendingUsed = true;
                setFiles(this, this.multiple ? window.__crPending : [window.__crPending[0]], true);
                return;
              }
              return orig.apply(this, arguments);
            };
          }
          return 'INTERCEPT';
        }
        // drop
        var dt2 = new DataTransfer();
        files.forEach(function (f) { dt2.items.add(f); });
        var zone = Array.from(document.querySelectorAll('div,span,p')).filter(function (e) {
          return String(e.textContent || '').toLowerCase().indexOf('drag photos here') > -1 && e.children.length <= 3;
        })[0];
        var target = zone ? (zone.closest('div[class]') || zone) : document.body;
        ['dragenter', 'dragover', 'drop'].forEach(function (t) { target.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt2 })); });
        return 'DROP';
      } catch (e) { return 'ERR: ' + e.message; }
    }

    // Kotak kategori: "Select a category" (belum dipilih) atau "Rentals / in Property" (sudah dipilih)
    function crCategoryInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      function low(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var leafs = Array.from(document.querySelectorAll('div,span,p,button,label')).filter(function (e) {
        if (e.children.length > 0 || !vis(e)) return false;
        var t = low(e.textContent);
        return /^(select a category|select category|pilih kategori|pilih sebuah kategori)$/.test(t);
      });
      var selected = false;
      if (!leafs.length) {
        leafs = Array.from(document.querySelectorAll('div,span,p')).filter(function (e) {
          if (e.children.length > 0 || !vis(e)) return false;
          var t = low(e.textContent);
          return /^(in|di)\s+\S/.test(t) && t.length < 50;
        });
        selected = true;
      }
      if (!leafs.length) return { found: false };
      leafs.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; });
      var box = selected ? (leafs[0].parentElement || leafs[0]) : leafs[0];
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      box.setAttribute('data-sm-cr', '1');
      return { found: true, selected: selected, text: low(box.textContent) };
    }

    // Kolom pencarian yang baru muncul (belum ada saat snapshot), mis. di dalam daftar kategori
    function crMarkNewInputInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      var bad = ['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image'];
      var list = Array.from(document.querySelectorAll('input,textarea')).filter(function (e) {
        return !e.hasAttribute('data-cr-pre') && vis(e) && bad.indexOf(String(e.type || 'text').toLowerCase()) < 0;
      });
      if (!list.length) return { found: false };
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      list[0].setAttribute('data-sm-cr', '1');
      return { found: true };
    }

    // Simpan "foto" seluruh elemen halaman + posisi kolom aktif, supaya daftar saran lokasi yang baru muncul bisa dikenali
    function crSnapshotInPage() {
      var inp = document.querySelector('[data-sm-cr="1"]');
      if (inp) { var r = inp.getBoundingClientRect(); window.__crInputRect = { l: r.left, r: r.right, t: r.top, b: r.bottom }; }
      var all = document.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) all[i].setAttribute('data-cr-pre', '1');
      return all.length;
    }
    function crMarkSuggestionInPage(typed) {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      function low(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
      var ir = window.__crInputRect;
      if (!ir) return { found: false };
      var cands = Array.from(document.querySelectorAll('[role="option"],li,a,button,div,span,p')).filter(function (e) {
        if (e.hasAttribute('data-cr-pre') || !vis(e)) return false;
        var r = e.getBoundingClientRect();
        var t = low(e.textContent);
        if (t.length < 2 || t.length > 140 || r.height < 18 || r.height > 130) return false;
        if (r.top < ir.b - 4 || r.top > ir.b + 460) return false;
        if (r.right < ir.l || r.left > ir.r) return false;
        if (/^(please|add notes|tambah catatan|no results|tidak ada|you can add|search result|hasil pencarian|anda (masih )?bisa menambah|kamu bisa menambah)/.test(t)) return false;
        return true;
      });
      cands = cands.filter(function (e) { return !cands.some(function (o) { return o !== e && e.contains(o); }); });
      if (!cands.length) return { found: false };
      var want = low(typed);
      function score(e) {
        var t = low(e.textContent);
        if (t === want) return 4;
        if (t.indexOf(want) === 0) return 3;
        if (t.indexOf(want) > -1) return 2;
        return 0;
      }
      cands.sort(function (a, b) {
        var d = score(b) - score(a);
        return d !== 0 ? d : a.getBoundingClientRect().top - b.getBoundingClientRect().top;
      });
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      var el = cands[0];
      el.setAttribute('data-sm-cr', '1');
      return { found: true, text: low(el.textContent).slice(0, 80) };
    }

    // Tombol hapus (X) pada kartu lokasi meet-up lama: dicari dari tulisan "Add notes" di tiap kartu
    function crMarkRemoveLocInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
      var notes = ['add notes', 'tambah catatan', 'tambahkan catatan'];
      var leafs = Array.from(document.querySelectorAll('a,button,[role="button"],span,div,p')).filter(function (e) {
        if (!vis(e) || e.children.length > 0) return false;
        var t = String(e.textContent || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
        return notes.indexOf(t) > -1;
      });
      leafs.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left; });
      for (var li = 0; li < leafs.length; li++) {
        var a = leafs[li].parentElement;
        for (var up = 0; up < 5 && a; up++, a = a.parentElement) {
          var ar = a.getBoundingClientRect();
          if (ar.height > 260 || ar.width > 620) break;
          var kids = Array.from(a.querySelectorAll('button,[role="button"],svg,[aria-label]')).filter(function (k) {
            if (k === leafs[li] || k.contains(leafs[li]) || !vis(k)) return false;
            var r = k.getBoundingClientRect();
            return r.width <= 46 && r.height <= 46 && (r.left + r.width / 2) > ar.left + ar.width * 0.6 && (r.top + r.height / 2) < ar.top + ar.height * 0.5;
          });
          if (kids.length) {
            var k0 = kids[0];
            var target = k0.tagName.toLowerCase() === 'svg' ? (k0.closest('button,[role="button"]') || k0.parentElement || k0) : k0;
            Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
            target.setAttribute('data-sm-cr', '1');
            return { found: true, count: leafs.length };
          }
        }
      }
      return { found: false, count: leafs.length };
    }

    // Kotak centang Meet-up: tandai bila belum tercentang
    function crMeetupInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); return r.width > 8 && r.height > 8; }
      var hit = null;
      Array.from(document.querySelectorAll('input[type="checkbox"]')).forEach(function (b) {
        if (hit) return;
        var lab = '';
        try { if (b.labels && b.labels.length) lab = Array.from(b.labels).map(function (l) { return l.textContent; }).join(' '); } catch (e) {}
        if (!lab) { var p = b.parentElement; for (var i = 0; i < 3 && p && !lab; i++, p = p.parentElement) { var t = p.textContent || ''; if (t.length < 40) lab = t; } }
        lab = String(lab).toLowerCase();
        if (/meet-?up|tatap muka|bertemu/.test(lab)) hit = b;
      });
      if (!hit) return null;
      if (hit.checked) return { checked: true };
      Array.from(document.querySelectorAll('[data-sm-cr]')).forEach(function (x) { x.removeAttribute('data-sm-cr'); });
      var target = vis(hit) ? hit : (hit.closest('label') || hit.parentElement || hit);
      target.setAttribute('data-sm-cr', '1');
      try { target.scrollIntoView({ block: 'center' }); } catch (e) {}
      return { checked: false };
    }

    // Hasil setelah menekan "List now": sukses / diblokir / pesan kesalahan merah
    function crResultInPage() {
      function vis(el) { var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden'; }
      var txt = String(document.body ? document.body.innerText : '').toLowerCase();
      var path = location.pathname;
      var blocked = /captcha|verify you are human|unusual activity|aktivitas tidak biasa|temporarily (blocked|restricted)|akun anda (dibatasi|diblokir)|too many (listings|requests)|terlalu banyak (iklan|permintaan)/.test(txt);
      var okText = /(your listing is live|successfully listed|listing (has been )?(posted|published)|iklan (anda )?(berhasil|telah tayang)|berhasil (diposting|ditayangkan))/.test(txt);
      var onLogin = /login|signin|auth/i.test(path);
      var stillSell = /\/sell/i.test(path);
      var errs = [];
      Array.from(document.querySelectorAll('div,span,p')).forEach(function (e) {
        if (e.children.length > 0 || !vis(e)) return;
        var t = String(e.textContent || '').trim();
        if (!t || t.length > 90) return;
        var c = getComputedStyle(e).color.match(/\d+/g);
        if (c && +c[0] > 180 && +c[1] < 110 && +c[2] < 110 && errs.indexOf(t) < 0) errs.push(t);
      });
      return { success: !onLogin && (!stillSell || okText), blocked: blocked, errors: errs.slice(0, 5), path: path };
    }

    // ---------- Aksi di sisi aplikasi ----------
    async function crClickMarked(wv, sp) {
      const run = code => safeExec(wv, code, 12000);
      let pt = await run(inPage(prepareTargetInPage, 'data-sm-cr'));
      if (!pt) return false;
      await humanWait(250, sp);
      pt = (await run(inPage(prepareTargetInPage, 'data-sm-cr'))) || pt;
      if (pt.hit) realClickWebview(wv, pt);
      else await run("(function(){var e=document.querySelector('[data-sm-cr=\"1\"]'); if(e) e.click();})()");
      return true;
    }
    async function crClick(wv, spec, sp) {
      const m = await safeExec(wv, inPage(crMarkTextInPage, spec), 12000);
      if (!m || !m.found) return null;
      if (m.disabled) return { disabled: true, text: m.text };
      const ok = await crClickMarked(wv, sp);
      return ok ? { ok: true, text: m.text } : null;
    }
    async function crTypeField(wv, kind, text, sp) {
      const m = await safeExec(wv, inPage(crMarkFieldInPage, kind), 12000);
      if (!m || !m.found) return false;
      const res = await focusMarkedAndType(wv, 'data-sm-cr', text, sp, kind === 'price' ? 'price' : 'text');
      await new Promise(r => setTimeout(r, rand(sp.fieldPause[0], sp.fieldPause[1])));
      return !!(res && res.ok);
    }

    async function crWaitReady(acc, wv, run, log) {
      let lastLog = 0, lastLoad = 0;
      while (!run.cancelled) {
        const host = await safeExec(wv, 'location.hostname', 5000);
        if ((!host || !/carousell|karousell/i.test(host)) && Date.now() - lastLoad > 30000) {
          lastLoad = Date.now();
          try { const l = waitForWebviewLoad(wv, 20000); wv.loadURL(CR_HOME); await l; } catch (e) {}
          await sleep(1500);
        }
        const st = await safeExec(wv, inPage(crLoginStateInPage), 8000);
        if (st === 'ready') return true;
        setCardState(acc.id, 'pending', st === 'login' ? 'Pending · menunggu login…' : 'Pending · memuat halaman…');
        if (Date.now() - lastLog > 30000) { lastLog = Date.now(); log(st === 'login' ? '⏳ Belum login Carousell, silakan login di layar ini' : '⏳ Memuat halaman Carousell…'); }
        await sleep(3000);
      }
      return false;
    }

    async function crOpenSellForm(wv, sp, run, log) {
      for (let t = 0; t < 3 && !run.cancelled; t++) {
        try { const l = waitForWebviewLoad(wv, 25000); wv.loadURL(t < 2 ? CR_HOME : CR_HOME + 'sell'); await l; } catch (e) {}
        await humanWait(1800, sp);
        const ls = await safeExec(wv, inPage(crLoginStateInPage), 8000);
        if (ls === 'login') return 'LOGIN';
        if (t < 2) {
          const c = await crClick(wv, { texts: CR_SELL_TEXTS, exact: true, pick: 'first' }, sp);
          if (!c) log(`↪️ Tombol "Sell" tidak ditemukan (${t + 1}/2), coba buka alamat langsung`);
        }
        for (let k = 0; k < 12 && !run.cancelled; k++) {
          await humanWait(900, sp);
          const st = await safeExec(wv, inPage(crFormStateInPage), 8000);
          if (st && st.login) return 'LOGIN';
          if (st && st.form) return 'OK';
        }
      }
      return 'FAIL';
    }

    async function crUploadPhotos(wv, photos, sp, run, log) {
      const ex = (code, ms) => safeExec(wv, code, ms || 15000);
      const exp = photos.length;
      const thumbs0 = (await ex(inPage(crThumbsInPage))) || 0;
      const gained = async () => ((await ex(inPage(crThumbsInPage))) || 0) - thumbs0;
      for (let attempt = 1; attempt <= 3 && !run.cancelled; attempt++) {
        let r;
        if (attempt === 1) {
          r = await ex(inPage(crPhotosInPage, photos, 'direct'), 90000);
          log(`🖼️ Foto percobaan 1 (isi input file): ${r}`);
        } else if (attempt === 2) {
          r = await ex(inPage(crPhotosInPage, null, 'intercept'));
          const c = await crClick(wv, { texts: ['select photos', 'pilih foto', 'add photos', 'tambah foto'], exact: true, pick: 'first' }, sp);
          log(`🖼️ Foto percobaan 2 (cegat dialog + klik "Select photos"): ${r}${c ? '' : ' · tombol tidak ditemukan'}`);
        } else {
          r = await ex(inPage(crPhotosInPage, null, 'drop'));
          log(`🖼️ Foto percobaan 3 (drag & drop): ${r}`);
        }
        let n = 0;
        for (let k = 0; k < 22 && !run.cancelled; k++) {
          await sleep(1500);
          n = await gained();
          if (n >= exp) break;
        }
        if (n >= exp) { log(`✅ ${n} foto masuk`); await humanWait(2500, sp); return true; }
        if (n >= 1) { log(`⚠️ Foto terbaca ${n} dari ${exp} (hitungan thumbnail bisa meleset), lanjut`); await humanWait(2500, sp); return true; }
      }
      return false;
    }

    // Klik kotak "Select a category", cari/pilih kategori (mis. Property > Rentals), lalu pastikan terpilih
    async function crSetCategory(wv, want, sp, run, log) {
      const ex = (code, ms) => safeExec(wv, code, ms || 12000);
      const levels = String(want || '').split('>').map(s => s.trim()).filter(Boolean);
      if (!levels.length) levels.push('Rentals');
      const last = levels[levels.length - 1], lastKey = last.toLowerCase();
      const parent = levels.length > 1 ? levels[levels.length - 2] : '';
      for (let attempt = 1; attempt <= 3 && !run.cancelled; attempt++) {
        const cur = await ex(inPage(crCategoryInPage));
        if (!cur || !cur.found) { log('⚠️ Kotak kategori tidak ditemukan'); await humanWait(1500, sp); continue; }
        if (cur.selected && cur.text.indexOf(lastKey) > -1) { log(`📂 Kategori terpilih: "${cur.text}"`); return true; }
        log(`📂 Membuka kategori (${attempt}/3): ${cur.selected ? '"' + cur.text + '" → ' : ''}${levels.join(' > ')}`);
        await ex(inPage(crSnapshotInPage));
        await crClickMarked(wv, sp);
        await humanWait(1300, sp);
        // Bila ada kolom pencarian di daftar kategori, ketik nama kategori
        const si = await ex(inPage(crMarkNewInputInPage));
        if (si && si.found) {
          await focusMarkedAndType(wv, 'data-sm-cr', last, sp, 'text');
          await humanWait(1200, sp);
        }
        let c = null;
        for (let k = 0; k < 3 && !c; k++) {
          c = await crClick(wv, { texts: [last], exact: true, pick: 'first', with: parent }, sp);
          if (!c) await humanWait(700, sp);
        }
        if (!c && levels.length > 1) {
          // Menu bertingkat: klik tiap tingkat berurutan
          for (const lvl of levels) {
            const cc = await crClick(wv, { texts: [lvl], exact: true, pick: 'first' }, sp);
            if (!cc) break;
            await humanWait(1100, sp);
          }
        }
        await humanWait(1500, sp);
        const after = await ex(inPage(crCategoryInPage));
        if (after && after.found && after.selected && after.text.indexOf(lastKey) > -1) { log(`📂 Kategori terpilih: "${after.text}"`); return true; }
        log(`⚠️ Kategori belum terpilih (kotak: "${after && after.found ? after.text : '?'}")`);
      }
      return false;
    }

    async function crClearLocations(wv, sp, run, log) {
      const ex = code => safeExec(wv, code, 12000);
      let removed = 0;
      for (let i = 0; i < 6 && !run.cancelled; i++) {
        const n0 = (await ex(inPage(crCountTextInPage, CR_NOTES_TEXTS))) || 0;
        if (!n0) break;
        const m = await ex(inPage(crMarkRemoveLocInPage));
        if (!m || !m.found) { log('⚠️ Tombol hapus lokasi lama tidak terbaca, dibiarkan'); break; }
        await crClickMarked(wv, sp);
        await humanWait(800, sp);
        const n1 = (await ex(inPage(crCountTextInPage, CR_NOTES_TEXTS))) || 0;
        if (n1 >= n0) { log('⚠️ Lokasi lama tidak terhapus, dibiarkan'); break; }
        removed++;
      }
      if (removed) log(`🧹 ${removed} lokasi meet-up lama dihapus`);
    }

    async function crAddLocation(wv, loc, sp, run) {
      const ex = code => safeExec(wv, code, 12000);
      const cnt0 = (await ex(inPage(crCountTextInPage, CR_NOTES_TEXTS))) || 0;
      const mk = await ex(inPage(crMarkFieldInPage, 'addloc'));
      if (!mk || !mk.found) return { ok: false, state: 'KOLOM_ADD_LOCATION_TIDAK_ADA' };
      await ex(inPage(crSnapshotInPage));
      const res = await focusMarkedAndType(wv, 'data-sm-cr', loc, sp, 'text');
      if (!res || !res.ok) return { ok: false, state: 'KETIK_GAGAL' };
      for (let k = 0; k < 9 && !run.cancelled; k++) {
        await humanWait(800, sp);
        const sg = await ex(inPage(crMarkSuggestionInPage, loc));
        if (sg && sg.found) {
          await crClickMarked(wv, sp);
          await humanWait(1300, sp);
          const cnt1 = (await ex(inPage(crCountTextInPage, CR_NOTES_TEXTS))) || 0;
          if (cnt1 > cnt0) return { ok: true, state: 'DITAMBAH', shown: sg.text };
        }
      }
      return { ok: false, state: 'SARAN_LOKASI_TIDAK_ADA' };
    }

    async function crSubmit(wv, sp, run) {
      let c = await crClick(wv, { texts: CR_SUBMIT_TEXTS, exact: true, pick: 'first' }, sp);
      if (!c || c.disabled) { const c2 = await crClick(wv, { texts: CR_SUBMIT_TEXTS, exact: true, pick: 'last' }, sp); if (c2) c = c2; }
      if (!c) return 'GAGAL: tombol "List now" tidak ditemukan';
      if (c.disabled) return 'GAGAL: tombol "List now" nonaktif (form belum lengkap)';
      const t0 = Date.now();
      let last = null;
      while (Date.now() - t0 < 45000 * Math.max(1, sp.mult) && !run.cancelled) {
        await humanWait(2000, sp);
        const r = await safeExec(wv, inPage(crResultInPage), 10000);
        if (!r) continue;
        last = r;
        if (r.blocked) return 'BLOCKED';
        if (r.success) return 'OK';
      }
      if (run.cancelled) return 'CANCELLED';
      return 'GAGAL: ' + (last && last.errors && last.errors.length ? last.errors.slice(0, 3).join(' | ') : 'tidak ada konfirmasi tayang');
    }

    async function crPostOne(acc, wv, d, photos, sp, run, cfg) {
      const log = m => crLog(acc.name, m);
      const ex = (code, ms) => safeExec(wv, code, ms || 15000);
      const stop = () => run.cancelled;

      // 1) buka form jual
      const opened = await crOpenSellForm(wv, sp, run, log);
      if (stop()) return 'CANCELLED';
      if (opened === 'LOGIN') return 'NOT_LOGGED_IN';
      if (opened !== 'OK') return 'GAGAL: form jual tidak terbuka';

      // 2) foto
      if (!(await crUploadPhotos(wv, photos, sp, run, log))) return stop() ? 'CANCELLED' : 'GAGAL: foto tidak terunggah';
      if (stop()) return 'CANCELLED';

      // 3) kategori DULU (form judul, harga, dst. baru muncul setelah kategori dipilih)
      let catOk = false;
      try { catOk = await crSetCategory(wv, d.category, sp, run, log); } catch (e) { log('⚠️ Kategori error: ' + (e && e.message ? e.message : e)); }
      if (stop()) return 'CANCELLED';
      if (!catOk) return 'GAGAL: kategori tidak berhasil dipilih';
      let titleShown = false;
      for (let k = 0; k < 12 && !titleShown && !stop(); k++) {
        const m = await ex(inPage(crMarkFieldInPage, 'title'));
        if (m && m.found) titleShown = true; else await humanWait(800, sp);
      }
      if (!titleShown) return 'GAGAL: form judul tidak muncul setelah memilih kategori';
      await humanWait(800, sp);

      // 4) judul
      if (!(await crTypeField(wv, 'title', d.title, sp))) return 'GAGAL: kolom judul tidak ditemukan / gagal diketik';
      log(`✏️ Judul: ${d.title}`);
      await humanWait(1500, sp);
      if (stop()) return 'CANCELLED';

      // 5) kondisi
      if (d.cond) {
        const texts = d.cond === 'used' ? ['used', 'bekas'] : ['new', 'baru'];
        let c = await crClick(wv, { texts, exact: true, pick: 'first', below: 'condition' }, sp);
        if (!c) c = await crClick(wv, { texts, exact: true, pick: 'first', below: 'kondisi' }, sp);
        log(c ? `🏷️ Kondisi: ${d.cond === 'used' ? 'Bekas' : 'Baru'}` : '⚠️ Pilihan Kondisi tidak ditemukan (dilewati)');
        await humanWait(900, sp);
      }

      // 6) harga
      if (!(await crTypeField(wv, 'price', d.price, sp))) return 'GAGAL: kolom harga tidak ditemukan / gagal diketik';
      log(`💰 Harga: ${d.price}`);
      if (stop()) return 'CANCELLED';

      // 7) deskripsi
      if (d.desc) {
        if (await crTypeField(wv, 'desc', d.desc, sp)) log('📝 Deskripsi terisi');
        else log('⚠️ Kolom deskripsi tidak ditemukan (dilewati)');
      }
      if (stop()) return 'CANCELLED';

      // 8) meet-up + lokasi
      if (d.locs.length) {
        const mu = await ex(inPage(crMeetupInPage));
        if (mu && !mu.checked) { await crClickMarked(wv, sp); await humanWait(900, sp); log('✔️ Meet-up dicentang'); }
        if (cfg.clearLoc) await crClearLocations(wv, sp, run, log);
        let locFail = false;
        for (const loc of d.locs) {
          if (stop()) return 'CANCELLED';
          let res = { ok: false, state: '-' };
          for (let t = 0; t < 2 && !res.ok && !stop(); t++) {
            res = await crAddLocation(wv, loc, sp, run);
            if (!res.ok) await humanWait(1200, sp);
          }
          if (res.ok) log(`📍 Lokasi ditambah: "${loc}" → ${res.shown || ''}`);
          else { locFail = true; log(`⚠️ Lokasi "${loc}" gagal (${res.state})`); }
          await humanWait(900, sp);
        }
        if (locFail && !cfg.locFailGo) return 'GAGAL: lokasi tidak berhasil ditambahkan';
      } else {
        log('ℹ️ Kolom lokasi Excel kosong, memakai lokasi meet-up bawaan akun');
      }
      if (stop()) return 'CANCELLED';

      // Tutup daftar saran lokasi yang masih terbuka (Esc), lalu gulir ke atas
      sendKey(wv, 'Escape');
      await humanWait(700, sp);
      await ex("window.scrollTo(0,0); document.querySelectorAll('*').forEach(function(e){ if (e.scrollTop > 0) e.scrollTop = 0; });");
      await humanWait(700, sp);

      // 9) kirim
      if (cfg.dry) {
        log('🧪 UJI COBA: form sudah terisi, tombol "List now" TIDAK ditekan');
        await humanWait(5000, sp);
        return 'DRY';
      }
      await humanWait(1500, sp);
      return await crSubmit(wv, sp, run);
    }

    async function crPause(acc, run, seconds, label) {
      for (let s = seconds; s > 0 && !run.cancelled; s--) {
        setCardState(acc.id, 'pending', `${label} · ${s} dtk`);
        await sleep(1000);
      }
    }

    async function crRunAccount(acc, queue, ctx) {
      const wv = document.getElementById(`wv-${acc.id}`);
      const log = m => crLog(acc.name, m);
      const run = ctx.run, cfg = ctx.cfg, sp = ctx.sp;
      let ok = 0, fail = 0, consec = 0, posted = 0, blocked = false;
      if (!wv) return;
      if (!queue.length) { setCardState(acc.id, 'idle'); return; }
      setCardState(acc.id, 'pending', 'Pending · menyiapkan antrean…');

      for (let n = 0; n < queue.length && !run.cancelled; n++) {
        if (cfg.dry && n >= 1) { log('🧪 Uji coba selesai (1 iklan per layar)'); break; }
        if (cfg.maxPer > 0 && posted >= cfg.maxPer) { log(`⏸️ Batas ${cfg.maxPer} iklan per layar tercapai, layar berhenti`); break; }
        if (consec >= 3) { log('🛑 3 iklan gagal berturut-turut, layar dihentikan agar akun aman'); break; }
        const job = queue[n], d = job.data;
        const progress = `[${n + 1}/${queue.length}] Baris ${job.rowIndex + 1}`;
        if (!d.title || !d.price) { log(`⏭️ ${progress}: judul/harga kosong, dilewati`); fail++; continue; }

        const ph = await loadRowPhotos(job.row, CR.baseDir);
        if (!ph.items.length) { log(`❌ ${progress}: foto tidak terbaca (${ph.error || ph.missing.join('; ') || 'kolom foto kosong'}). Dilewati.`); fail++; continue; }
        if (ph.missing.length) log(`⚠️ Foto tidak ditemukan: ${ph.missing.join('; ')}`);

        let res = 'GAGAL: belum dicoba', loginLoops = 0;
        for (let attempt = 1; attempt <= 2 && !run.cancelled; attempt++) {
          if (!(await crWaitReady(acc, wv, run, log))) { res = run.cancelled ? 'CANCELLED' : 'GAGAL: layar tidak siap'; break; }
          setCardState(acc.id, 'running', `${progress}${attempt > 1 ? ` · ulang ${attempt}/2` : ''}`);
          log(`▶️ ${progress}: ${d.title} @ ${d.locs.join('; ') || '-'} (${ph.items.length} foto)${attempt > 1 ? ` — percobaan ${attempt}/2` : ''}`);
          try { res = await crPostOne(acc, wv, d, ph.items, sp, run, cfg); }
          catch (e) { res = 'GAGAL: ' + (e && e.message ? e.message : e); }
          if (res === 'OK' || res === 'DRY' || res === 'CANCELLED' || res === 'BLOCKED') break;
          if (res === 'NOT_LOGGED_IN') { if (++loginLoops > 4) break; attempt--; continue; }
          log(`⚠️ ${res}`);
          await humanWait(4000, sp);
        }

        if (res === 'OK' || res === 'DRY') {
          ok++; consec = 0; if (res === 'OK') posted++;
          log(res === 'OK' ? `✅ ${progress}: tayang` : `🧪 ${progress}: form terisi (uji coba)`);
        } else if (res === 'CANCELLED') {
          break;
        } else if (res === 'BLOCKED') {
          log('🛑 Carousell menampilkan captcha / pembatasan. Layar dihentikan; selesaikan verifikasi secara manual.');
          setCardState(acc.id, 'error', 'Diblokir / captcha — periksa layar');
          blocked = true; fail++;
          break;
        } else {
          fail++; consec++;
          log(`❌ ${progress}: ${res}`);
        }

        if (n < queue.length - 1 && !run.cancelled && !cfg.dry && posted < (cfg.maxPer || Infinity)) {
          const wait = Math.round(rand(cfg.delayMin, cfg.delayMax));
          log(`⏱️ Jeda ${wait} detik sebelum iklan berikutnya`);
          await crPause(acc, run, wait, 'Jeda antar iklan');
        }
      }
      if (!blocked) setCardState(acc.id, run.cancelled ? 'idle' : (fail && !ok ? 'error' : 'done'), `Selesai: ${ok} berhasil, ${fail} gagal`);
      log(`🏁 Selesai: ${ok} berhasil, ${fail} gagal`);
    }

    function crSetRunUi(running) {
      const st = document.getElementById('cr-start-btn'), sp = document.getElementById('cr-stop-btn');
      if (st) { st.disabled = running; st.classList.toggle('opacity-50', running); st.classList.toggle('cursor-not-allowed', running); }
      if (sp) sp.classList.toggle('hidden', !running);
    }
    function crStop() {
      if (CR.run && !CR.run.finished) { CR.run.cancelled = true; crLog('SISTEM', '⏹️ Berhenti diminta, layar berhenti setelah langkah yang sedang berjalan'); }
    }

    async function crStart() {
      if (crRunning()) { alert('Proses Carousell masih berjalan. Tekan "Berhenti" dulu bila ingin memulai ulang.'); return; }
      if (!CR.rows.length) { alert('Impor file Excel Carousell dulu.'); return; }
      crSaveCfg();
      const cfg = Object.assign({}, CR_CFG);
      if (cfg.delayMax < cfg.delayMin) { const t = cfg.delayMin; cfg.delayMin = cfg.delayMax; cfg.delayMax = t; }
      const accs = (platformAccounts.carousell || []).slice();
      if (!accs.length) { alert('Belum ada layar akun Carousell. Tambahkan layar terlebih dahulu.'); return; }
      if (!cfg.dry && !confirm(`Mulai posting ASLI ke Carousell?\n${CR.rows.length} baris Excel, ${accs.length} layar.\nIklan akan benar-benar tayang.`)) return;

      const condOf = row => {
        if (cfg.cond === 'skip') return '';
        if (cfg.cond === 'new' || cfg.cond === 'used') return cfg.cond;
        const v = normHeader(row.cond);
        return (v === 'bekas' || v === 'used') ? 'used' : 'new';
      };
      const toData = row => ({
        title: row.title, price: row.price, desc: row.desc,
        locs: String(row.location || '').split(/[;|\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 5),
        category: row.category || cfg.defCat || 'Property > Rentals', cond: condOf(row)
      });
      const queues = accs.map(() => []);
      if (cfg.mode === 'all') {
        queues.forEach(q => CR.rows.forEach((r, i) => q.push({ rowIndex: i, row: r, data: toData(r) })));
      } else {
        CR.rows.forEach((r, i) => queues[i % accs.length].push({ rowIndex: i, row: r, data: toData(r) }));
      }

      const run = { cancelled: false, finished: false };
      CR.run = run;
      crSetRunUi(true);
      const box = document.getElementById('cr-log'); if (box) box.innerHTML = '';
      const sp = getSpeed();
      crLog('SISTEM', `▶️ ${cfg.dry ? 'UJI COBA' : 'POSTING ASLI'} · ${accs.length} layar · jeda ${cfg.delayMin}-${cfg.delayMax} dtk · maks ${cfg.maxPer || '∞'} iklan/layar`);
      accs.forEach((a, i) => crLog(a.name, `Antrean: ${queues[i].length} iklan`));

      try {
        const sel = parseInt((document.getElementById('max-parallel') || {}).value, 10);
        const maxPar = sel > 0 ? Math.min(sel, accs.length) : accs.length;
        let cursor = 0;
        const ctx = { run, cfg, sp };
        const worker = async w => {
          await humanWait(w * 700, sp);
          while (!run.cancelled && cursor < accs.length) {
            const i = cursor++;
            await crRunAccount(accs[i], queues[i], ctx);
          }
        };
        await Promise.all(Array.from({ length: maxPar }, (_, w) => worker(w)));
      } catch (err) {
        console.error('Proses Carousell error:', err);
        crLog('SISTEM', '❌ Error: ' + (err && err.message ? err.message : err));
      } finally {
        run.finished = true;
        crSetRunUi(false);
        crLog('SISTEM', run.cancelled ? '⏹️ Dihentikan' : '🏁 Semua layar selesai');
        try { pfPlaceGrid(pfGrid('carousell'), currentPlatform === 'carousell', false); } catch (e) {}
      }
    }

    function waFuBuildPanel(host) {
      if (!host || document.getElementById('wa-fu-panel')) return;
      const box = document.createElement('div');
      box.id = 'wa-fu-panel';
      box.style.display = 'none';
      box.className = 'bg-slate-800/60 p-3 rounded-lg border border-emerald-700/60 space-y-2';
      const inp = 'w-full bg-slate-950 text-white text-[11px] px-2 py-1 rounded border border-slate-700 focus:outline-none focus:border-emerald-500';
      let fields = '';
      for (let i = 0; i < WA_FU_MAX_MSGS; i++) {
        fields += `<div class="flex items-start gap-1"><span class="text-[9px] text-slate-500 w-5 pt-1.5 text-right shrink-0">${i + 1}</span><textarea id="wa-fu-m-${i}" rows="2" oninput="waFuMsgInput()" placeholder="Pesan ${i + 1}" class="${inp} resize-y"></textarea></div>`;
      }
      box.innerHTML = `
        <p class="text-xs font-bold text-emerald-400 uppercase tracking-wider"><i class="fa-solid fa-robot mr-1"></i>Auto Chat Follow-up</p>
        <p class="text-[10px] text-slate-400">Mulai dari chat paling bawah. Grup dilewati. Diketik seperti manusia. Biarkan tab WhatsApp ini terbuka selama bot jalan.</p>
        <div>
          <label class="block text-[10px] text-slate-400 mb-0.5">Layar WhatsApp</label>
          <select id="wa-fu-screen" onchange="waFuCfgChange()" class="${inp}"></select>
        </div>
        <div class="grid grid-cols-3 gap-1.5">
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Maks/sesi</label><input type="number" id="wa-fu-max" min="1" max="200" onchange="waFuCfgChange()" class="${inp}"></div>
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Maks/hari</label><input type="number" id="wa-fu-daily" min="1" max="500" onchange="waFuCfgChange()" class="${inp}"></div>
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Cooldown (hari)</label><input type="number" id="wa-fu-cool" min="0" max="90" onchange="waFuCfgChange()" class="${inp}"></div>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Jeda min (detik)</label><input type="number" id="wa-fu-gmin" min="10" max="3600" onchange="waFuCfgChange()" class="${inp}"></div>
          <div><label class="block text-[10px] text-slate-400 mb-0.5">Jeda maks (detik)</label><input type="number" id="wa-fu-gmax" min="10" max="3600" onchange="waFuCfgChange()" class="${inp}"></div>
        </div>
        <div>
          <label class="block text-[10px] text-slate-400 mb-0.5">Target chat</label>
          <select id="wa-fu-target" onchange="waFuCfgChange()" class="${inp}">
            <option value="all">Semua chat pribadi</option>
            <option value="unreplied">Hanya yang belum dibalas (pesan terakhir dari saya)</option>
          </select>
        </div>
        <label class="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer"><input type="checkbox" id="wa-fu-break" onchange="waFuCfgChange()" class="accent-emerald-500"> Istirahat panjang (3-6 menit) tiap 8-12 chat</label>

        <details class="bg-slate-950/60 rounded border border-slate-700">
          <summary class="cursor-pointer text-[11px] font-semibold text-slate-200 px-2 py-1.5">Isi Pesan (<span id="wa-fu-count">0</span>/${WA_FU_MAX_MSGS} terisi)</summary>
          <div class="p-2 space-y-1.5">
            <p class="text-[10px] text-slate-400">Bot memakai pesan bergiliran (tidak mengulang sebelum semua terpakai). <b>{nama}</b> = nama depan kontak. Variasi acak: <b>{halo|hai|hallo}</b>.</p>
            <div class="flex gap-1.5">
              <button type="button" onclick="document.getElementById('wa-fu-xlsx').click()" class="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-[11px] py-1 rounded font-semibold"><i class="fa-solid fa-file-excel mr-1"></i>Import Excel</button>
              <button type="button" onclick="waFuClearMsgs()" class="bg-slate-700 hover:bg-red-600 text-white text-[11px] px-2 py-1 rounded font-semibold" title="Kosongkan semua pesan"><i class="fa-solid fa-trash"></i></button>
            </div>
            <input type="file" id="wa-fu-xlsx" accept=".xlsx,.xls" class="hidden" onchange="waFuImportExcel(event)">
            <p class="text-[10px] text-slate-500">Excel: satu pesan per baris di kolom A (atau kolom berjudul "Pesan"). Maks ${WA_FU_MAX_MSGS}.</p>
            <div class="space-y-1 max-h-72 overflow-y-auto pr-1">${fields}</div>
          </div>
        </details>

        <div class="flex gap-1.5">
          <button type="button" id="wa-fu-btn" onclick="waFuToggle()" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs py-1.5 rounded font-bold"></button>
          <button type="button" onclick="waFuResetHist()" class="bg-slate-700 hover:bg-slate-600 text-white text-[10px] px-2 py-1.5 rounded font-semibold" title="Hapus riwayat kontak yang sudah di-follow-up">Reset riwayat</button>
        </div>
        <div id="wa-fu-status" class="text-[10px] text-emerald-300 min-h-[14px]"></div>
        <div id="wa-fu-log" class="bg-slate-950 border border-slate-700 rounded p-1.5 text-[10px] leading-snug max-h-40 overflow-y-auto space-y-0.5"></div>
        <p class="text-[9px] text-slate-500">Catatan: otomatisasi WhatsApp Web tetap berisiko dibatasi oleh WhatsApp. Pakai jumlah kecil, jeda panjang, dan pesan yang relevan.</p>`;
      host.appendChild(box);
    }

    function waFuOnPlatform(p) {
      const panel = document.getElementById('wa-fu-panel');
      if (!panel) return;
      const isWa = /^whatsapp/.test(p);
      panel.style.display = isWa ? '' : 'none';
      if (!isWa) return;
      const cfg = Object.assign({}, WA_FU_DEF, waFuLoad(waFuKey('cfg', p), {}));
      const sel = document.getElementById('wa-fu-screen');
      sel.innerHTML = '';
      (platformAccounts[p] || []).forEach(a => {
        const o = document.createElement('option');
        o.value = a.id; o.textContent = a.name;
        sel.appendChild(o);
      });
      if (cfg.screen && sel.querySelector(`option[value="${cfg.screen}"]`)) sel.value = cfg.screen;
      const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
      set('wa-fu-max', cfg.max); set('wa-fu-daily', cfg.daily); set('wa-fu-cool', cfg.cooldown);
      set('wa-fu-gmin', cfg.gapMin); set('wa-fu-gmax', cfg.gapMax); set('wa-fu-target', cfg.target);
      document.getElementById('wa-fu-break').checked = !!cfg.longBreak;
      const msgs = waFuLoad(waFuKey('msgs', p), []);
      for (let i = 0; i < WA_FU_MAX_MSGS; i++) document.getElementById('wa-fu-m-' + i).value = msgs[i] || '';
      waFuUpdateCount();
      waFuRenderLog(p);
      waFuRefreshBtn(p);
    }

    function waFuReadCfg() {
      const n = (id, d, lo, hi) => { let v = parseInt(document.getElementById(id).value, 10); if (isNaN(v)) v = d; return Math.min(hi, Math.max(lo, v)); };
      const c = {
        screen: document.getElementById('wa-fu-screen').value,
        max: n('wa-fu-max', 20, 1, 200), daily: n('wa-fu-daily', 60, 1, 500), cooldown: n('wa-fu-cool', 7, 0, 90),
        gapMin: n('wa-fu-gmin', 45, 10, 3600), gapMax: n('wa-fu-gmax', 120, 10, 3600),
        longBreak: document.getElementById('wa-fu-break').checked,
        target: document.getElementById('wa-fu-target').value
      };
      if (c.gapMax < c.gapMin) c.gapMax = c.gapMin;
      return c;
    }
    function waFuCfgChange() { if (/^whatsapp/.test(currentPlatform)) waFuSave(waFuKey('cfg', currentPlatform), waFuReadCfg()); }

    function waFuReadMsgsDom() {
      const out = [];
      for (let i = 0; i < WA_FU_MAX_MSGS; i++) out.push(document.getElementById('wa-fu-m-' + i).value);
      return out;
    }
    function waFuUpdateCount() {
      const c = waFuReadMsgsDom().filter(m => m.trim()).length;
      const e = document.getElementById('wa-fu-count'); if (e) e.textContent = c;
    }
    let waFuMsgTimer = null;
    function waFuMsgInput() {
      waFuUpdateCount();
      clearTimeout(waFuMsgTimer);
      const p = currentPlatform;
      waFuMsgTimer = setTimeout(() => { if (/^whatsapp/.test(p)) waFuSave(waFuKey('msgs', p), waFuReadMsgsDom()); }, 400);
    }
    function waFuClearMsgs() {
      if (!confirm('Kosongkan semua 50 kolom pesan?')) return;
      for (let i = 0; i < WA_FU_MAX_MSGS; i++) document.getElementById('wa-fu-m-' + i).value = '';
      waFuMsgInput();
    }
    async function waFuImportExcel(ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const lib = await ensureXLSX();
        const wb = lib.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
        const rows = lib.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
        const head = (rows[0] || []).map(normHeader);
        const names = ['pesan', 'message', 'isipesan', 'teks', 'text', 'chat', 'isi', 'followup'];
        const hi = head.findIndex(h => names.includes(h));
        let list = [];
        if (hi >= 0) { for (let r = 1; r < rows.length; r++) { const v = cellToString(rows[r][hi]); if (v) list.push(v); } }
        else if (rows.length === 1) { list = rows[0].map(cellToString).filter(Boolean); }
        else { for (let r = 0; r < rows.length; r++) { const v = cellToString(rows[r][0]); if (v) list.push(v); } }
        if (!list.length) { alert('Tidak ada pesan terbaca di Excel.'); return; }
        const over = list.length > WA_FU_MAX_MSGS;
        list = list.slice(0, WA_FU_MAX_MSGS);
        for (let i = 0; i < WA_FU_MAX_MSGS; i++) document.getElementById('wa-fu-m-' + i).value = list[i] || '';
        waFuMsgInput();
        waFuLog(currentPlatform, `📥 ${list.length} pesan diimpor dari Excel${over ? ' (dipotong ke ' + WA_FU_MAX_MSGS + ')' : ''}`, 'text-sky-400');
      } catch (e) {
        alert('Gagal membaca Excel: ' + (e && e.message ? e.message : e));
      } finally { ev.target.value = ''; }
    }

    function waFuLog(p, msg, cls) {
      const st = waFuSt(p);
      st.logs.push({ msg: `[${new Date().toLocaleTimeString('id-ID')}] ${msg}`, cls: cls || 'text-slate-300' });
      if (st.logs.length > 150) st.logs.shift();
      if (currentPlatform === p) waFuRenderLog(p);
    }
    function waFuRenderLog(p) {
      const box = document.getElementById('wa-fu-log'); if (!box) return;
      const st = waFuSt(p);
      box.innerHTML = '';
      st.logs.forEach(l => { const d = document.createElement('div'); d.className = l.cls; d.textContent = l.msg; box.appendChild(d); });
      box.scrollTop = box.scrollHeight;
      const s = document.getElementById('wa-fu-status'); if (s) s.textContent = st.status || '';
    }
    function waFuStatus(p, t) { const st = waFuSt(p); st.status = t; if (currentPlatform === p) { const s = document.getElementById('wa-fu-status'); if (s) s.textContent = t; } }
    function waFuRefreshBtn(p) {
      const b = document.getElementById('wa-fu-btn'); if (!b) return;
      const run = waFuSt(p).running;
      b.className = 'flex-1 text-white text-xs py-1.5 rounded font-bold ' + (run ? 'bg-red-600 hover:bg-red-500' : 'bg-emerald-600 hover:bg-emerald-500');
      b.innerHTML = run ? '<i class="fa-solid fa-stop mr-1"></i>Berhenti' : '<i class="fa-solid fa-play mr-1"></i>Mulai Auto Chat';
    }
    function waFuToggle() {
      const p = currentPlatform;
      if (!/^whatsapp/.test(p)) return;
      const st = waFuSt(p);
      if (st.running) { st.stop = true; waFuStatus(p, 'Menghentikan…'); return; }
      waFuRun(p);
    }

    // ----- riwayat kontak yang sudah di-follow-up -----
    const waFuHist = p => waFuLoad(waFuKey('hist', p), {});
    function waFuDailyCount(p) { const h = waFuHist(p), lim = Date.now() - 86400000; return Object.values(h).filter(t => t > lim).length; }
    function waFuResetHist() {
      const p = currentPlatform;
      if (!confirm('Hapus riwayat kontak yang sudah di-follow-up? (cooldown & batas harian ikut direset)')) return;
      waFuSave(waFuKey('hist', p), {});
      waFuLog(p, '🧹 Riwayat follow-up direset', 'text-slate-400');
    }

    // ----- skrip di dalam halaman WhatsApp Web -----
    function waPaneInfoInPage(goBottom) {
      var pane = document.getElementById('pane-side');
      if (!pane) return { ready: false };
      if (goBottom) pane.scrollTop = pane.scrollHeight;
      return { ready: true, top: pane.scrollTop, h: pane.scrollHeight };
    }
    function waPickRowInPage(skip) {
      var pane = document.getElementById('pane-side');
      if (!pane) return { ready: false };
      var sel = '[role="listitem"],[role="row"]';
      var all = Array.prototype.slice.call(pane.querySelectorAll(sel));
      var rows = all.filter(function (r) { var q = r.parentElement ? r.parentElement.closest(sel) : null; return !(q && pane.contains(q)); });
      if (!rows.length) return { ready: true, empty: true };
      var pr = pane.getBoundingClientRect();
      var best = null, bestTop = -1e9;
      rows.forEach(function (r) {
        var t = r.querySelector('span[title]') || r.querySelector('span[dir="auto"]');
        var title = t ? String(t.getAttribute('title') || t.textContent || '').trim() : '';
        if (!title || skip.indexOf(title) > -1) return;
        var rc = r.getBoundingClientRect();
        if (rc.height < 20 || rc.top < pr.top - 2 || rc.bottom > pr.bottom + 2) return;
        if (rc.top > bestTop) { bestTop = rc.top; best = { ready: true, key: title, x: Math.round(rc.left + rc.width * 0.45), y: Math.round(rc.top + rc.height / 2) }; }
      });
      if (best) return best;
      if (pane.scrollTop <= 2) return { ready: true, end: true };
      pane.scrollTop = Math.max(0, pane.scrollTop - Math.round(pane.clientHeight * 0.7));
      return { ready: true, scrolled: true };
    }
    function waClickRowInPage(key) {
      var pane = document.getElementById('pane-side');
      if (!pane) return false;
      var rows = pane.querySelectorAll('[role="listitem"],[role="row"]');
      for (var i = 0; i < rows.length; i++) {
        var t = rows[i].querySelector('span[title]') || rows[i].querySelector('span[dir="auto"]');
        var title = t ? String(t.getAttribute('title') || t.textContent || '').trim() : '';
        if (title === key) {
          ['mousedown', 'mouseup', 'click'].forEach(function (ty) { rows[i].dispatchEvent(new MouseEvent(ty, { bubbles: true, cancelable: true, view: window })); });
          return true;
        }
      }
      return false;
    }
    function waChatInfoInPage(snippet) {
      function findComp() {
        var c = document.querySelectorAll('footer [contenteditable="true"], [contenteditable="true"][role="textbox"]');
        for (var q = 0; q < c.length; q++) { if (!c[q].closest('#side') && !c[q].closest('#pane-side')) return c[q]; }
        return null;
      }
      var comp = findComp();
      var main = document.getElementById('main') || (comp && comp.closest('footer') ? comp.closest('footer').parentElement : null);
      if (!main) return { open: false };
      var head = main.querySelector('header'), title = '', sub = '', grpIcon = false, i;
      if (head) {
        var t = head.querySelector('span[title]') || head.querySelector('span[dir="auto"]');
        if (t) title = String(t.getAttribute('title') || t.textContent || '').trim();
        var lines = String(head.innerText || '').split('\n'), arr = [];
        for (i = 0; i < lines.length; i++) { var l = lines[i].trim(); if (l && l !== title) arr.push(l); }
        sub = arr.join(' | ');
        grpIcon = !!head.querySelector('[data-icon*="group"]');
      }
      var els = main.querySelectorAll('[data-id]'), ids = [];
      for (i = 0; i < els.length; i++) { var d = els[i].getAttribute('data-id'); if (d) ids.push(d); }
      var pp = main.querySelectorAll('[data-pre-plain-text]'), au = {}, nAu = 0;
      for (i = 0; i < pp.length; i++) {
        var a = pp[i].getAttribute('data-pre-plain-text') || '';
        var mm = a.match(/^\[[^\]]*\]\s*(.*?):\s*$/); var nm = mm ? mm[1] : a;
        if (!au[nm]) { au[nm] = 1; nAu++; }
      }
      var inN = main.querySelectorAll('.message-in').length, outN = main.querySelectorAll('.message-out').length;
      var anyMsg = (ids.length + pp.length + inN + outN) > 0;

      var isGroup = grpIcon || sub.indexOf(',') > -1 || nAu >= 3, dmId = false, jid = '', bc = false;
      for (i = 0; i < ids.length; i++) {
        if (ids[i].indexOf('@g.us') > -1) { isGroup = true; break; }
        var m = ids[i].match(/^(?:true|false)_([^_@]+)@(c\.us|lid|s\.whatsapp\.net)/);
        if (m && !dmId) { dmId = true; jid = m[1]; }
        if (/@broadcast|status@/.test(ids[i])) bc = true;
      }
      var phoneTitle = /^\+?[\d\s()\-]{7,}$/.test(title);
      var strong = dmId || phoneTitle || /online|terakhir dilihat|last seen|mengetik|typing|offline|bisnis|business/i.test(sub);
      var kind = 'unknown';
      if (isGroup) kind = 'group';
      else if (bc) kind = 'broadcast';
      else if (dmId || strong || anyMsg) kind = 'dm';
      if (!jid) jid = (phoneTitle ? title.replace(/\D/g, '') : '') || ('n:' + title);

      var out = outN;
      if (!out) { for (i = 0; i < ids.length; i++) if (ids[i].indexOf('true_') === 0) out++; }
      var lastOut = false, dirs = main.querySelectorAll('.message-in, .message-out');
      if (dirs.length) lastOut = dirs[dirs.length - 1].classList.contains('message-out');
      else if (ids.length) lastOut = ids[ids.length - 1].indexOf('true_') === 0;
      var cr = comp ? comp.getBoundingClientRect() : null;
      var has = false;
      if (snippet) { try { has = String(main.innerText || '').indexOf(snippet) > -1; } catch (e) {} }
      return {
        open: true, title: title, sub: sub, kind: kind, weak: !strong, jid: jid, nAu: nAu,
        msgsN: ids.length + pp.length + inN + outN, out: out, lastOut: lastOut, has: has,
        hasComposer: !!comp, cx: cr ? Math.round(cr.left + cr.width / 2) : 0, cy: cr ? Math.round(cr.top + cr.height / 2) : 0,
        text: comp ? String(comp.innerText || comp.textContent || '') : ''
      };
    }
    const WA_COMP_FIND = `var c=document.querySelectorAll('footer [contenteditable="true"], [contenteditable="true"][role="textbox"]'),e=null;for(var i=0;i<c.length;i++){if(!c[i].closest('#side')&&!c[i].closest('#pane-side')){e=c[i];break;}}`;
    const WA_FOCUS_JS = `(function(){${WA_COMP_FIND}if(!e)return false;e.focus();return true;})()`;
    const WA_SELALL_JS = `(function(){${WA_COMP_FIND}if(!e)return false;e.focus();document.execCommand('selectAll',false,null);return true;})()`;

    // ----- pesan: pilih bergiliran + {nama} + {a|b|c} -----
    function waFuFirstName(title) {
      const t = String(title || '').trim();
      if (!t || /^[+\d\s()\-]+$/.test(t)) return '';
      return (t.split(/\s+/)[0] || '').replace(/[^\p{L}\p{N}'.\-]/gu, '');
    }
    function waFuCompose(st, msgs, title) {
      const counts = msgs.map((_, i) => st.use[i] || 0);
      const min = Math.min.apply(null, counts);
      let pool = counts.map((c, i) => c === min ? i : -1).filter(i => i >= 0);
      if (pool.length > 1) pool = pool.filter(i => i !== st.last);
      const idx = pool[Math.floor(Math.random() * pool.length)];
      st.use[idx] = (st.use[idx] || 0) + 1; st.last = idx;
      let t = msgs[idx];
      t = t.replace(/\{([^{}]*\|[^{}]*)\}/g, (_, g) => { const o = g.split('|'); return o[Math.floor(Math.random() * o.length)]; });
      t = t.replace(/\{nama\}/gi, waFuFirstName(title));
      return t.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/^[\s,.\-]+/, '').trim();
    }

    // ----- mengetik seperti manusia -----
    const WA_KB_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    function waFuNearKey(ch) {
      const lo = ch.toLowerCase();
      for (const row of WA_KB_ROWS) {
        const i = row.indexOf(lo);
        if (i >= 0) {
          const o = []; if (i > 0) o.push(row[i - 1]); if (i < row.length - 1) o.push(row[i + 1]);
          const r = o[Math.floor(Math.random() * o.length)];
          return ch === lo ? r : r.toUpperCase();
        }
      }
      return null;
    }
    async function waFuInsert(wv, t) {
      try { if (typeof wv.insertText === 'function') { await wv.insertText(t); return true; } } catch (e) {}
      try { for (const c of Array.from(t)) wv.sendInputEvent({ type: 'char', keyCode: c }); return true; } catch (e) { return false; }
    }
    async function waFuHumanType(wv, text, sp, st) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      for (let li = 0; li < lines.length; li++) {
        if (li > 0) { sendKey(wv, 'Enter', ['shift']); await sleep(rand(180, 450)); }
        const chars = Array.from(lines[li]);
        for (let i = 0; i < chars.length;) {
          if (st.stop) return false;
          const ch = chars[i];
          if (i > 2 && /[a-z]/i.test(ch) && Math.random() < 0.02) { // salah ketik kecil lalu dihapus
            const w = waFuNearKey(ch);
            if (w) { await waFuInsert(wv, w); await sleep(rand(150, 380)); sendKey(wv, 'Backspace'); await sleep(rand(120, 300)); }
          }
          const n = (Math.random() < 0.25 && i < chars.length - 1) ? 2 : 1;
          const chunk = chars.slice(i, i + n).join(''); i += n;
          if (!(await waFuInsert(wv, chunk))) return false;
          let d = rand(sp.charMin, sp.charMax);
          if (/\s$/.test(chunk) && Math.random() < sp.pauseChance) d += rand(sp.pauseMin, sp.pauseMax);
          else if (/[.,!?]$/.test(chunk) && Math.random() < 0.3) d += rand(250, 700);
          await sleep(d);
        }
      }
      return true;
    }
    async function waFuClearComposer(wv) {
      await safeExec(wv, WA_SELALL_JS, 5000);
      sendKey(wv, 'A', ['control']); await sleep(120);
      sendKey(wv, 'Backspace'); await sleep(250);
    }
    function waFuSendEnter(wv) {
      try {
        wv.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        wv.sendInputEvent({ type: 'char', keyCode: '\r' });
        wv.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
        return true;
      } catch (e) { return false; }
    }
    const waFuNorm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    function waFuTitleMatch(a, b) { a = waFuNorm(a); b = waFuNorm(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); }

    async function waFuWait(p, st, seconds, label) {
      const end = Date.now() + seconds * 1000;
      while (!st.stop && Date.now() < end) {
        waFuStatus(p, `⏳ ${label} ${Math.max(0, Math.ceil((end - Date.now()) / 1000))} dtk`);
        await sleep(1000);
      }
    }
    async function waFuWaitVisible(p, st) {
      let said = false;
      while (!st.stop && currentPlatform !== p) {
        if (!said) { waFuLog(p, '⏸ Menunggu tab WhatsApp ini dibuka kembali…', 'text-amber-400'); said = true; }
        waFuStatus(p, '⏸ Menunggu tab WhatsApp dibuka');
        await sleep(1000);
      }
    }

    // ----- proses utama -----
    async function waFuRun(p) {
      const st = waFuSt(p);
      if (st.running) return;
      const cfg = waFuReadCfg();
      waFuSave(waFuKey('cfg', p), cfg);
      const msgs = waFuReadMsgsDom().map(m => m.trim()).filter(Boolean);
      waFuSave(waFuKey('msgs', p), waFuReadMsgsDom());
      if (!msgs.length) { alert('Isi minimal 1 pesan (dari 50 kolom) atau import Excel dulu.'); return; }
      const wv = document.getElementById('wv-' + cfg.screen);
      if (!wv) { alert('Pilih layar WhatsApp yang akan dipakai.'); return; }
      if (!confirm(`Mulai Auto Chat?\n\nMaks ${cfg.max} chat/sesi, ${cfg.daily}/hari\nJeda ${cfg.gapMin}-${cfg.gapMax} detik\nMulai dari chat paling bawah, grup dilewati.\n\nBot berhenti otomatis bila 3x gagal berturut-turut.`)) return;

      st.running = true; st.stop = false; st.use = {}; st.last = -1;
      waFuRefreshBtn(p);
      const L = (m, c) => waFuLog(p, m, c);
      const sp = getSpeed();
      const hist = waFuHist(p);
      const skip = [];
      let sent = 0, fails = 0, sinceBreak = 0, breakAt = Math.round(rand(8, 12)), emptyTries = 0;
      setCardState(cfg.screen, 'running', 'Auto chat berjalan');
      try {
        let pane = null;
        for (let i = 0; i < 20 && !st.stop; i++) {
          pane = await safeExec(wv, inPage(waPaneInfoInPage, false), 8000);
          if (pane && pane.ready) break;
          await sleep(1500);
        }
        if (!pane || !pane.ready) { L('❌ WhatsApp belum siap / belum login (scan QR dulu).', 'text-red-400'); return; }
        for (let i = 0; i < 4 && !st.stop; i++) { await safeExec(wv, inPage(waPaneInfoInPage, true), 8000); await sleep(800); }
        L('▶ Mulai dari chat paling bawah (grup dilewati)', 'text-emerald-400');

        while (!st.stop && sent < cfg.max) {
          if (waFuDailyCount(p) >= cfg.daily) { L(`⛔ Batas harian ${cfg.daily} chat tercapai. Berhenti.`, 'text-amber-400'); break; }
          await waFuWaitVisible(p, st); if (st.stop) break;

          const pick = await safeExec(wv, inPage(waPickRowInPage, skip), 10000);
          if (!pick || !pick.ready) { if (++emptyTries > 5) { L('⚠️ Daftar chat tidak terbaca. Berhenti.', 'text-amber-400'); break; } await sleep(2000); continue; }
          if (pick.empty) { if (++emptyTries > 6) { L('⚠️ Tidak ada chat terbaca.', 'text-amber-400'); break; } await sleep(1500); continue; }
          emptyTries = 0;
          if (pick.end) { L('✅ Sudah mencapai chat paling atas. Selesai.', 'text-emerald-400'); break; }
          if (pick.scrolled) { await sleep(900); continue; }
          skip.push(pick.key);

          // buka chat
          let info = null;
          for (let attempt = 0; attempt < 3 && !st.stop && !info; attempt++) {
            if (attempt < 2) realClickWebview(wv, { x: pick.x, y: pick.y });
            else await safeExec(wv, inPage(waClickRowInPage, pick.key), 5000);
            let prev = null;
            for (let w = 0; w < 14 && !st.stop; w++) {
              await sleep(500);
              const i2 = await safeExec(wv, inPage(waChatInfoInPage), 6000);
              if (i2 && i2.open && waFuTitleMatch(i2.title, pick.key)) {
                if (i2.kind === 'group' || i2.kind === 'broadcast') { info = i2; break; }
                if (i2.kind === 'dm') {
                  const stable = prev && prev.kind === 'dm' && prev.sub === i2.sub && prev.title === i2.title;
                  if (stable && w >= (i2.weak ? 6 : 2)) { info = i2; break; }
                }
                prev = i2;
                if (w >= 13) { info = i2; break; }
              } else prev = null;
            }
          }
          if (st.stop) break;
          if (!info) { L(`⏭ ${pick.key}: chat tidak terbuka`, 'text-slate-500'); continue; }
          if (info.kind === 'group') { L(`⏭ ${pick.key}: grup, dilewati`, 'text-slate-500'); continue; }
          if (info.kind !== 'dm') { L(`⏭ ${pick.key}: tidak terverifikasi (sub="${info.sub}", pesan=${info.msgsN}, penulis=${info.nAu})`, 'text-slate-500'); continue; }
          if (!info.hasComposer) { L(`⏭ ${pick.key}: kolom pesan tidak tersedia`, 'text-slate-500'); continue; }
          const lastTs = hist[info.jid];
          if (lastTs && cfg.cooldown > 0 && Date.now() - lastTs < cfg.cooldown * 86400000) { L(`⏭ ${pick.key}: sudah di-follow-up < ${cfg.cooldown} hari`, 'text-slate-500'); continue; }
          if (cfg.target === 'unreplied' && !info.lastOut) { L(`⏭ ${pick.key}: pesan terakhir dari kontak (bukan belum dibalas)`, 'text-slate-500'); continue; }

          // "membaca" chat sebentar, lalu mengetik
          const msg = waFuCompose(st, msgs, info.title);
          L(`✍️ ${info.title}: mengetik…`, 'text-amber-400');
          waFuStatus(p, `Mengetik ke ${info.title}`);
          await humanWait(2200, sp);
          if (st.stop) break;
          if (currentPlatform === p) { try { wv.focus(); } catch (e) {} }
          if (info.cx) realClickWebview(wv, { x: info.cx, y: info.cy });
          await safeExec(wv, WA_FOCUS_JS, 5000);
          await sleep(rand(300, 700));
          if (waFuNorm(info.text)) await waFuClearComposer(wv);

          const typed = await waFuHumanType(wv, msg, sp, st);
          if (st.stop || !typed) { await waFuClearComposer(wv); if (st.stop) break; fails++; L(`❌ ${info.title}: pengetikan gagal`, 'text-red-400'); if (fails >= 3) { L('⛔ 3x gagal berturut-turut. Berhenti demi keamanan.', 'text-red-400'); break; } continue; }
          await sleep(rand(800, 2000));
          const chk = await safeExec(wv, inPage(waChatInfoInPage), 6000);
          if (!chk || !chk.open || !ntCloseEnough(chk.text, msg)) {
            await waFuClearComposer(wv);
            fails++;
            L(`❌ ${info.title}: isi ketikan tidak sesuai, tidak dikirim`, 'text-red-400');
            if (fails >= 3) { L('⛔ 3x gagal berturut-turut. Berhenti demi keamanan.', 'text-red-400'); break; }
            continue;
          }

          const snip = msg.split('\n')[0].slice(0, 24);
          waFuSendEnter(wv);
          let ok = false;
          for (let i = 0; i < 12; i++) {
            await sleep(500);
            const a = await safeExec(wv, inPage(waChatInfoInPage, snip), 6000);
            if (a && a.open && !waFuNorm(a.text) && (a.out > info.out || a.has)) { ok = true; break; }
          }
          if (!ok) {
            await waFuClearComposer(wv);
            fails++;
            L(`❌ ${info.title}: pesan tidak terkirim`, 'text-red-400');
            if (fails >= 3) { L('⛔ 3x gagal berturut-turut. Berhenti demi keamanan.', 'text-red-400'); break; }
            continue;
          }

          fails = 0; sent++; sinceBreak++;
          hist[info.jid] = Date.now(); waFuSave(waFuKey('hist', p), hist);
          L(`✅ [${sent}/${cfg.max}] ${info.title}`, 'text-emerald-400');
          if (sent >= cfg.max) break;

          if (cfg.longBreak && sinceBreak >= breakAt) {
            const mins = rand(3, 6);
            L(`☕ Istirahat ${mins.toFixed(1)} menit`, 'text-sky-400');
            await waFuWait(p, st, Math.round(mins * 60), 'Istirahat panjang');
            sinceBreak = 0; breakAt = Math.round(rand(8, 12));
          } else {
            await waFuWait(p, st, Math.round(rand(cfg.gapMin, cfg.gapMax)), 'Jeda ke chat berikutnya');
          }
        }
      } catch (e) {
        L('❌ Error: ' + (e && e.message ? e.message : e), 'text-red-400');
      } finally {
        L(`🏁 Selesai. Terkirim: ${sent}${st.stop ? ' (dihentikan)' : ''}`, 'text-emerald-300');
        waFuStatus(p, '');
        const wasStopped = st.stop;
        st.running = false; st.stop = false;
        setCardState(cfg.screen, wasStopped ? 'idle' : 'done', `Auto chat selesai (${sent})`);
        waFuRefreshBtn(p);
      }
    }
 
    // =====================================================================
    // LAPORAN DATA CUSTOMER -> Google Spreadsheet (via Google Apps Script Web App)
    // =====================================================================
    var RP = null;
    function rpDefaults() { return { lamaSewa: ['1 Bulan', '3 Bulan', '6 Bulan', '1 Tahun'], agen: [], lokasi: [], url: '', sheetLink: '', rows: [] }; }
    function rpLoad() {
      var d = null;
      try { d = JSON.parse(localStorage.getItem('sm_report') || 'null'); } catch (e) {}
      RP = Object.assign(rpDefaults(), d && typeof d === 'object' ? d : {});
      ['lamaSewa', 'agen', 'lokasi', 'rows'].forEach(function (k) { if (!Array.isArray(RP[k])) RP[k] = rpDefaults()[k]; });
      if (typeof RP.url !== 'string') RP.url = '';
      if (typeof RP.sheetLink !== 'string') RP.sheetLink = '';
    }
    function rpPersist() { try { localStorage.setItem('sm_report', JSON.stringify(RP)); } catch (e) {} }
    function rpMsg(t, cls) {
      var el = document.getElementById('rp-status');
      if (!el) return;
      el.className = 'text-[11px] min-h-[16px] ' + (cls || 'text-slate-300');
      el.textContent = t;
    }
    function rpFmt(n) { return 'Rp ' + (Number(n) || 0).toLocaleString('id-ID'); }

    function rpInit() {
      rpLoad();
      var u = document.getElementById('rp-url'); if (u) u.value = RP.url;
      var l = document.getElementById('rp-sheetlink'); if (l) l.value = RP.sheetLink;
      rpRenderOpts(); rpRenderTable(); rpRefreshConn();
    }
    function rpRefreshConn() {
      var el = document.getElementById('rp-conn'); if (!el) return;
      el.textContent = RP.url ? '● Terhubung ke Google Sheets' : '○ Belum terhubung (data disimpan lokal)';
      el.className = 'text-[11px] ' + (RP.url ? 'text-emerald-400' : 'text-amber-400');
    }
    function rpCfgChange() {
      RP.url = document.getElementById('rp-url').value.trim();
      RP.sheetLink = document.getElementById('rp-sheetlink').value.trim();
      rpPersist(); rpRefreshConn();
    }

    var RP_KINDS = ['lamaSewa', 'agen', 'lokasi'];
    function rpRenderOpts(keep) {
      RP_KINDS.forEach(function (k) {
        var sel = document.getElementById('rp-sel-' + k); if (!sel) return;
        var cur = keep && keep[k] !== undefined ? keep[k] : sel.value;
        sel.innerHTML = '';
        if (!RP[k].length) {
          var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '(belum ada, tambahkan di bawah)'; sel.appendChild(o0);
        } else {
          RP[k].forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
          if (cur && RP[k].indexOf(cur) > -1) sel.value = cur;
        }
      });
    }
    function rpAddOpt(kind) {
      var inp = document.getElementById('rp-new-' + kind);
      var v = inp.value.replace(/\s+/g, ' ').trim();
      if (!v) return;
      var hit = RP[kind].find(function (x) { return x.toLowerCase() === v.toLowerCase(); });
      if (!hit) { RP[kind].push(v); rpPersist(); }
      var keep = {}; keep[kind] = hit || v;
      rpRenderOpts(keep);
      inp.value = '';
    }
    function rpDelOpt(kind) {
      var sel = document.getElementById('rp-sel-' + kind);
      var v = sel.value;
      if (!v) return;
      if (!confirm('Hapus "' + v + '" dari daftar? (Data lama di spreadsheet tidak berubah)')) return;
      RP[kind] = RP[kind].filter(function (x) { return x !== v; });
      rpPersist(); rpRenderOpts();
    }
    function rpKomisiInput(el) {
      var d = el.value.replace(/[^0-9]/g, '');
      el.value = d ? Number(d).toLocaleString('id-ID') : '';
    }

    function rpRenderTable() {
      var tb = document.getElementById('rp-tbody'); if (!tb) return;
      var rows = RP.rows.slice().reverse();
      var total = RP.rows.reduce(function (a, r) { return a + (Number(r.komisi) || 0); }, 0);
      var pend = RP.rows.filter(function (r) { return !r.synced; }).length;
      var sm = document.getElementById('rp-summary');
      if (sm) sm.textContent = RP.rows.length + ' data · Total komisi ' + rpFmt(total) + (pend ? ' · ' + pend + ' belum terkirim ke Sheets' : '');
      tb.innerHTML = rows.slice(0, 300).map(function (r) {
        var st = r.synced ? '<span class="text-emerald-400" title="' + escHtml(r.note || 'Terkirim') + '">✓</span>'
          : '<span class="text-amber-400" title="' + escHtml(r.note || 'Belum terkirim') + '">● pending</span>';
        return '<tr class="border-b border-slate-800 hover:bg-slate-800/60">' +
          '<td class="px-2 py-1 text-slate-400 whitespace-nowrap">' + escHtml(r.tanggal) + '</td>' +
          '<td class="px-2">' + escHtml(r.nama) + '</td><td class="px-2">' + escHtml(r.lamaSewa) + '</td>' +
          '<td class="px-2">' + escHtml(r.agen) + '</td><td class="px-2">' + escHtml(r.lokasi) + '</td>' +
          '<td class="px-2 text-right whitespace-nowrap">' + rpFmt(r.komisi) + '</td><td class="px-2 text-center">' + st + '</td></tr>';
      }).join('') || '<tr><td colspan="7" class="p-4 text-center text-slate-500">Belum ada data.</td></tr>';
    }

    async function rpPost(payload) {
      var url = RP.url;
      var opts = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' };
      try {
        var r = await fetch(url, opts);
        var t = await r.text(), j = null;
        try { j = JSON.parse(t); } catch (e) {}
        if (j && j.ok) return { ok: true, note: 'Terkirim ke Google Sheets' };
        return { ok: false, note: (j && j.error) ? j.error : 'Respons tidak dikenali. Cek deployment: akses harus "Siapa saja".' };
      } catch (e) {
        // Kemungkinan diblokir CORS padahal data sudah masuk: kirim ulang mode no-cors (aman, ada ID anti-ganda)
        try {
          await fetch(url, Object.assign({}, opts, { mode: 'no-cors' }));
          return { ok: true, note: 'Dikirim (tidak bisa diverifikasi, cek spreadsheet)' };
        } catch (e2) {
          return { ok: false, note: 'Gagal terhubung: ' + (e2 && e2.message ? e2.message : e2) };
        }
      }
    }
    async function rpSync(row) {
      if (!RP.url) { row.synced = false; row.note = 'URL Google Sheets belum diisi'; return false; }
      var r = await rpPost({ id: row.id, tanggal: row.tanggal, nama: row.nama, lamaSewa: row.lamaSewa, agen: row.agen, lokasi: row.lokasi, komisi: row.komisi });
      row.synced = r.ok; row.note = r.note;
      return r.ok;
    }

    var rpBusy = false;
    async function rpSave_() {
      if (rpBusy) return;
      var g = function (id) { return document.getElementById(id).value; };
      var nama = g('rp-nama').replace(/\s+/g, ' ').trim();
      var lama = g('rp-sel-lamaSewa'), agen = g('rp-sel-agen'), lok = g('rp-sel-lokasi');
      var komisi = g('rp-komisi').replace(/[^0-9]/g, '');
      if (!nama) return rpMsg('Nama wajib diisi.', 'text-red-400');
      if (!lama) return rpMsg('Pilih lama sewa (atau tambahkan dulu).', 'text-red-400');
      if (!agen) return rpMsg('Pilih nama agen (atau tambahkan dulu).', 'text-red-400');
      if (!lok) return rpMsg('Pilih lokasi (atau tambahkan dulu).', 'text-red-400');
      if (komisi === '') return rpMsg('Komisi (Rp) wajib diisi.', 'text-red-400');
      rpBusy = true;
      var row = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        tanggal: new Date().toLocaleString('sv-SE'),
        nama: nama, lamaSewa: lama, agen: agen, lokasi: lok, komisi: Number(komisi), synced: false, note: ''
      };
      RP.rows.push(row); rpPersist(); rpRenderTable();
      rpMsg('Menyimpan…', 'text-slate-300');
      var ok = await rpSync(row);
      rpPersist(); rpRenderTable();
      document.getElementById('rp-nama').value = '';
      document.getElementById('rp-komisi').value = '';
      document.getElementById('rp-nama').focus();
      if (ok) rpMsg('✅ Tersimpan: ' + nama + ' (' + row.note + ')', 'text-emerald-400');
      else rpMsg('💾 Tersimpan lokal. Belum masuk Sheets: ' + row.note, 'text-amber-400');
      rpBusy = false;
    }

    async function rpResync() {
      if (!RP.url) return rpMsg('Isi URL Web App dulu.', 'text-red-400');
      var pend = RP.rows.filter(function (r) { return !r.synced; });
      if (!pend.length) return rpMsg('Semua data sudah terkirim.', 'text-emerald-400');
      rpMsg('Mengirim ulang ' + pend.length + ' data…', 'text-slate-300');
      var ok = 0;
      for (var i = 0; i < pend.length; i++) { if (await rpSync(pend[i])) ok++; }
      rpPersist(); rpRenderTable();
      rpMsg(ok + ' dari ' + pend.length + ' data terkirim.', ok === pend.length ? 'text-emerald-400' : 'text-amber-400');
    }
    async function rpTest() {
      rpCfgChange();
      if (!RP.url) return rpMsg('Isi URL Web App dulu.', 'text-red-400');
      rpMsg('Menguji koneksi…', 'text-slate-300');
      try {
        var r = await fetch(RP.url, { redirect: 'follow' });
        var j = JSON.parse(await r.text());
        if (j && j.ok) return rpMsg('✅ Koneksi berhasil.', 'text-emerald-400');
        rpMsg('Respons tidak sesuai. Pastikan kode Apps Script benar.', 'text-amber-400');
      } catch (e) {
        rpMsg('Tidak bisa membaca respons (' + (e && e.message ? e.message : e) + '). Pastikan akses deployment "Siapa saja".', 'text-amber-400');
      }
    }
    function rpCopyScript() {
      var t = document.getElementById('rp-script').value;
      try { navigator.clipboard.writeText(t); rpMsg('Kode Apps Script disalin.', 'text-emerald-400'); }
      catch (e) { var ta = document.getElementById('rp-script'); ta.select(); document.execCommand('copy'); rpMsg('Kode Apps Script disalin.', 'text-emerald-400'); }
    }
    function rpOpenSheet() {
      var link = (RP.sheetLink || '').trim();
      if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(link)) { alert('Isi "Link Spreadsheet" yang diawali https://docs.google.com/spreadsheets/ di bagian Koneksi Google Spreadsheet.'); return; }
      try { require('electron').shell.openExternal(link); } catch (e) { window.open(link, '_blank'); }
    }
    function rpClearLocal() {
      if (!confirm('Hapus riwayat lokal di aplikasi? Data yang sudah ada di Google Spreadsheet TIDAK ikut terhapus.')) return;
      RP.rows = []; rpPersist(); rpRenderTable();
    }
    function openReportPage() { setPlatform('laporan'); }
    function closeReportPage() { setPlatform('facebook'); }
