(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') {
    module.exports = api;
  }
  if (root) root.SMWorkspace = api;
}(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const VIEW_KEY = 'sm_workspace_view';
  const SB_COLLAPSED_KEY = 'sm_sb_collapsed';
  const SB_SECTIONS_KEY = 'sm_sb_sections';

  let currentView = 'browser';
  let sbCollapsed = false;
  let sbSections = { platforms: true, accounts: true, excel: false, marketplace: true };
  let selectedListingIds = new Set();
  let selectedMediaIds = new Set();
  let editingListingId = null;
  let editorMediaIds = [];
  let mediaPickerCallback = null;
  let mediaPickerSelected = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function formatRp(val) {
    const n = Number(String(val || '').replace(/[^0-9]/g, ''));
    if (!n) return 'Rp 0';
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function lsGet(k, def) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? def : v;
    } catch (e) { return def; }
  }

  function lsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  function loadPrefs() {
    sbCollapsed = lsGet(SB_COLLAPSED_KEY, '0') === '1';
    try {
      const sec = JSON.parse(lsGet(SB_SECTIONS_KEY, 'null'));
      if (sec && typeof sec === 'object') sbSections = Object.assign(sbSections, sec);
    } catch (e) {}
  }

  function applySidebarState() {
    const sb = document.getElementById('main-sidebar');
    if (!sb) return;
    sb.classList.toggle('sb-collapsed', sbCollapsed);
    ['pf-tools', 'fb-groups-bar', 'popout-row', 'bot-pill', 'platform-tabs'].forEach(id => {
      const panel = document.getElementById(id);
      if (panel) panel.classList.toggle('sb-hide-collapsed', sbCollapsed);
    });
    const icon = document.getElementById('sb-collapse-icon');
    if (icon) {
      icon.className = sbCollapsed ? 'fa-solid fa-angles-right' : 'fa-solid fa-angles-left';
    }
    Object.keys(sbSections).forEach(key => {
      const body = document.getElementById('sb-sec-body-' + key);
      const chev = document.getElementById('sb-sec-chev-' + key);
      const open = !!sbSections[key];
      if (body) body.classList.toggle('hidden', !open);
      if (chev) chev.style.transform = open ? 'rotate(0deg)' : 'rotate(-90deg)';
    });
  }

  function toggleSidebarCollapse() {
    sbCollapsed = !sbCollapsed;
    lsSet(SB_COLLAPSED_KEY, sbCollapsed ? '1' : '0');
    applySidebarState();
    setTimeout(() => {
      try { if (typeof pfFitAll === 'function' && typeof currentPlatform !== 'undefined') pfFitAll(currentPlatform); } catch (e) {}
    }, 120);
  }

  function toggleSidebarSection(key) {
    if (sbCollapsed) {
      sbCollapsed = false;
      lsSet(SB_COLLAPSED_KEY, '0');
    }
    sbSections[key] = !sbSections[key];
    lsSet(SB_SECTIONS_KEY, JSON.stringify(sbSections));
    applySidebarState();
  }

  function setWorkspaceView(view) {
    const valid = ['browser', 'listings', 'media', 'settings'];
    if (!valid.includes(view)) view = 'browser';
    currentView = view;
    lsSet(VIEW_KEY, view);

    // Close overlay subpages if open
    const grp = document.getElementById('group-desktop-page');
    const ibx = document.getElementById('inbox-page');
    if (grp && !grp.classList.contains('hidden') && typeof closeGroupDesktopPage === 'function') closeGroupDesktopPage();
    if (ibx && !ibx.classList.contains('hidden') && typeof closeInboxPage === 'function') closeInboxPage();

    const mainGrid = document.getElementById('main-grid-area');
    const reportPage = document.getElementById('report-page');
    const listingsPage = document.getElementById('listings-page');
    const mediaPage = document.getElementById('media-page');
    const settingsPage = document.getElementById('settings-page');

    if (view === 'browser') {
      if (listingsPage) listingsPage.classList.add('hidden');
      if (mediaPage) mediaPage.classList.add('hidden');
      if (settingsPage) settingsPage.classList.add('hidden');

      const isLaporan = typeof currentPlatform !== 'undefined' && currentPlatform === 'laporan';
      if (isLaporan) {
        if (typeof kaHide === 'function' && mainGrid) kaHide(mainGrid);
        if (reportPage) reportPage.classList.remove('hidden');
      } else {
        if (reportPage) reportPage.classList.add('hidden');
        if (typeof kaShow === 'function' && mainGrid) kaShow(mainGrid);
        else if (mainGrid) mainGrid.classList.remove('hidden');
      }
    } else {
      if (typeof kaHide === 'function' && mainGrid) kaHide(mainGrid);
      if (reportPage) reportPage.classList.add('hidden');
      if (listingsPage) listingsPage.classList.toggle('hidden', view !== 'listings');
      if (mediaPage) mediaPage.classList.toggle('hidden', view !== 'media');
      if (settingsPage) settingsPage.classList.toggle('hidden', view !== 'settings');
    }

    // Update nav buttons
    valid.forEach(v => {
      const btn = document.getElementById('ws-nav-' + v);
      if (!btn) return;
      const active = v === view;
      btn.classList.toggle('bg-blue-600', active);
      btn.classList.toggle('text-white', active);
      btn.classList.toggle('shadow', active);
      btn.classList.toggle('bg-slate-800/70', !active);
      btn.classList.toggle('text-slate-300', !active);
      btn.classList.toggle('hover:bg-slate-800', !active);
    });

    if (view === 'listings') renderListingsPage();
    if (view === 'media') renderMediaPage();
    if (view === 'settings') renderSettingsPage();
    updateNavBadges();
  }

  function updateNavBadges() {
    const lCount = window.SMListingStore ? window.SMListingStore.getAll().length : 0;
    const mCount = window.SMMediaStore ? window.SMMediaStore.getAll().length : 0;
    const lb = document.getElementById('ws-badge-listings');
    const mb = document.getElementById('ws-badge-media');
    if (lb) lb.textContent = String(lCount);
    if (mb) mb.textContent = String(mCount);
    renderSidebarOpsSummary();
    refreshQuickListingSelect();
  }

  function renderSidebarOpsSummary() {
    const el = document.getElementById('sb-ops-summary');
    if (!el) return;
    const sp = lsGet('sm_speed_mode', 'sedang');
    const ty = lsGet('sm_typing_mode', 'manusia');
    const mpEl = document.getElementById('max-parallel');
    const mp = mpEl ? mpEl.value : lsGet('sm_max_parallel', '3');
    const mpLabel = mp === '0' ? 'Semua' : mp + ' layar';
    el.textContent = `${sp.charAt(0).toUpperCase() + sp.slice(1)} · ${ty === 'tempel' ? 'Tempel' : 'Manusia'} · ${mpLabel}`;
  }

  // =========================================================
  // DATA LISTING MANAGER UI
  // =========================================================
  function getListingFilters() {
    return {
      query: (document.getElementById('lst-search') || {}).value || '',
      status: (document.getElementById('lst-filter-status') || {}).value || 'all',
      platformTarget: (document.getElementById('lst-filter-platform') || {}).value || 'all',
      category: (document.getElementById('lst-filter-category') || {}).value || 'all'
    };
  }

  function renderListingsPage() {
    if (!window.SMListingStore) return;
    const store = window.SMListingStore;
    const mediaStore = window.SMMediaStore;

    // Update category filter options
    const catSel = document.getElementById('lst-filter-category');
    if (catSel) {
      const prev = catSel.value || 'all';
      const cats = store.getCategories();
      catSel.innerHTML = '<option value="all">Semua Kategori</option>' +
        cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      if (cats.includes(prev) || prev === 'all') catSel.value = prev;
    }

    const list = store.search(getListingFilters());
    const tbody = document.getElementById('lst-tbody');
    const emptyEl = document.getElementById('lst-empty');
    const statusEl = document.getElementById('lst-storage-error');
    if (statusEl) {
      const error = store.getPersistenceError ? store.getPersistenceError() : '';
      statusEl.textContent = error ? `Gagal menyimpan data: ${error}` : '';
      statusEl.classList.toggle('hidden', !error);
    }
    const countEl = document.getElementById('lst-count-label');
    if (countEl) countEl.textContent = `${list.length} listing ditampilkan (Total: ${store.getAll().length})`;

    updateListingBulkBar();
    if (!tbody) return;

    if (!list.length) {
      tbody.innerHTML = '';
      if (emptyEl) emptyEl.classList.remove('hidden');
      return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');

    const statusBadge = {
      ready: '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Siap</span>',
      draft: '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">Draft</span>',
      archived: '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700 text-slate-300">Arsip</span>'
    };
    const platBadge = {
      all: '<span class="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">Semua</span>',
      facebook: '<span class="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/15 text-blue-300 border border-blue-500/30">Facebook</span>',
      carousell: '<span class="px-1.5 py-0.5 rounded text-[10px] bg-red-500/15 text-red-300 border border-red-500/30">Carousell</span>'
    };

    tbody.innerHTML = list.map(item => {
      const checked = selectedListingIds.has(item.id) ? 'checked' : '';
      const mediaItems = mediaStore ? mediaStore.getByIds(item.mediaIds || []) : [];
      const pathCount = (item.photoPaths || []).length;
      const totalPhotos = mediaItems.length + pathCount;
      const firstThumb = mediaItems[0] && mediaStore ? mediaStore.getPreviewSrc(mediaItems[0]) : '';
      const thumbHtml = firstThumb
        ? `<img src="${esc(firstThumb)}" class="w-10 h-10 rounded object-cover border border-slate-700 shrink-0">`
        : `<div class="w-10 h-10 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 shrink-0"><i class="fa-regular fa-image"></i></div>`;

      return `
        <tr class="border-b border-slate-800/80 hover:bg-slate-800/40 transition">
          <td class="px-3 py-2.5 text-center">
            <input type="checkbox" ${checked} onchange="SMWorkspace.toggleListingSelect('${esc(item.id)}', this.checked)" class="rounded bg-slate-900 border-slate-700 cursor-pointer">
          </td>
          <td class="px-3 py-2.5">
            <div class="flex items-center gap-2.5 min-w-[220px]">
              ${thumbHtml}
              <div class="min-w-0">
                <div class="font-semibold text-xs text-white truncate max-w-[260px]" title="${esc(item.title)}">${esc(item.title || '(Tanpa Judul)')}</div>
                <div class="text-[10px] text-slate-400 truncate max-w-[260px]">${esc(item.desc || 'Tidak ada keterangan')}</div>
                <div class="flex flex-wrap gap-1 mt-0.5">
                  ${totalPhotos ? `<span class="text-[9px] text-sky-300 bg-sky-500/10 px-1.5 rounded"><i class="fa-solid fa-images mr-0.5"></i>${totalPhotos} foto</span>` : `<span class="text-[9px] text-slate-500">0 foto</span>`}
                  ${(item.tags || []).slice(0, 3).map(t => `<span class="text-[9px] text-slate-400 bg-slate-800 px-1.5 rounded">#${esc(t)}</span>`).join('')}
                </div>
              </div>
            </div>
          </td>
          <td class="px-3 py-2.5 text-xs text-slate-300">${esc(item.category)}</td>
          <td class="px-3 py-2.5 text-xs font-bold text-emerald-400 whitespace-nowrap">${formatRp(item.price)}</td>
          <td class="px-3 py-2.5 text-xs text-slate-300 max-w-[160px] truncate" title="${esc(item.location)}">${esc(item.location || '-')}</td>
          <td class="px-3 py-2.5">${platBadge[item.platformTarget] || platBadge.all}</td>
          <td class="px-3 py-2.5">${statusBadge[item.status] || statusBadge.ready}</td>
          <td class="px-3 py-2.5">
            <div class="flex items-center justify-end gap-1">
              <button onclick="SMWorkspace.sendListingToMarketplace('${esc(item.id)}')" title="Muat ke Form Facebook Marketplace" class="px-2 py-1 rounded bg-blue-600/80 hover:bg-blue-500 text-white text-[10px] font-semibold"><i class="fa-brands fa-facebook-f mr-1"></i>FB</button>
              <button onclick="SMWorkspace.sendListingToCarousell('${esc(item.id)}')" title="Kirim ke Antrean Carousell" class="px-2 py-1 rounded bg-red-600/80 hover:bg-red-500 text-white text-[10px] font-semibold"><i class="fa-solid fa-store mr-1"></i>CR</button>
              <button onclick="SMWorkspace.openListingModal('${esc(item.id)}')" title="Edit Listing" class="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px]"><i class="fa-solid fa-pen"></i></button>
              <button onclick="SMWorkspace.duplicateListing('${esc(item.id)}')" title="Duplikat Listing" class="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 text-[11px]"><i class="fa-solid fa-copy"></i></button>
              <button onclick="SMWorkspace.deleteListing('${esc(item.id)}')" title="Hapus Listing" class="p-1.5 rounded bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white text-[11px]"><i class="fa-solid fa-trash"></i></button>
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  function toggleListingSelect(id, checked) {
    if (checked) selectedListingIds.add(id);
    else selectedListingIds.delete(id);
    updateListingBulkBar();
  }

  function toggleSelectAllListings(checked) {
    if (!window.SMListingStore) return;
    const visible = window.SMListingStore.search(getListingFilters());
    if (checked) visible.forEach(x => selectedListingIds.add(x.id));
    else visible.forEach(x => selectedListingIds.delete(x.id));
    renderListingsPage();
  }

  function updateListingBulkBar() {
    const bar = document.getElementById('lst-bulk-bar');
    const cnt = document.getElementById('lst-bulk-count');
    if (!bar) return;
    if (selectedListingIds.size > 0) {
      bar.classList.remove('hidden');
      if (cnt) cnt.textContent = `${selectedListingIds.size} listing dipilih`;
    } else {
      bar.classList.add('hidden');
    }
  }

  function openListingModal(id) {
    const modal = document.getElementById('listing-modal');
    if (!modal) return;
    editingListingId = id || null;
    const item = (id && window.SMListingStore) ? window.SMListingStore.getById(id) : null;

    document.getElementById('lm-title-header').textContent = item ? 'Edit Data Listing' : 'Tambah Data Listing Baru';
    document.getElementById('lm-title').value = item ? item.title : '';
    document.getElementById('lm-price').value = item ? item.price : '';
    document.getElementById('lm-category').value = item ? item.category : 'Persewaan';
    document.getElementById('lm-condition').value = item ? (item.condition || 'Baru') : 'Baru';
    document.getElementById('lm-location').value = item ? item.location : '';
    document.getElementById('lm-desc').value = item ? item.desc : '';
    document.getElementById('lm-platform').value = item ? (item.platformTarget || 'all') : 'all';
    document.getElementById('lm-status').value = item ? (item.status || 'ready') : 'ready';
    document.getElementById('lm-tags').value = item && item.tags ? item.tags.join(', ') : '';
    document.getElementById('lm-notes').value = item ? (item.notes || '') : '';
    document.getElementById('lm-photo-paths').value = item && item.photoPaths ? item.photoPaths.join('\n') : '';
    editorMediaIds = item && item.mediaIds ? item.mediaIds.slice() : [];

    renderEditorMediaPreview();
    modal.classList.remove('hidden');
  }

  function closeListingModal() {
    const modal = document.getElementById('listing-modal');
    if (modal) modal.classList.add('hidden');
    editingListingId = null;
    editorMediaIds = [];
  }

  function renderEditorMediaPreview() {
    const box = document.getElementById('lm-media-preview');
    if (!box) return;
    const mediaStore = window.SMMediaStore;
    const items = mediaStore ? mediaStore.getByIds(editorMediaIds) : [];
    if (!items.length) {
      box.innerHTML = '<span class="text-[11px] text-slate-500">Belum ada foto dari Media Library yang dilampirkan.</span>';
      return;
    }
    box.innerHTML = items.map((m, idx) => {
      const src = mediaStore.getPreviewSrc(m);
      return `
        <div class="relative group w-16 h-16 rounded border border-slate-700 overflow-hidden bg-slate-950">
          ${src ? `<img src="${esc(src)}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-slate-500 text-xs"><i class="fa-regular fa-image"></i></div>`}
          <span class="absolute top-0 left-0 bg-blue-600 text-white text-[9px] px-1 rounded-br">${idx + 1}</span>
          <button type="button" onclick="SMWorkspace.removeEditorMedia('${esc(m.id)}')" class="absolute top-0 right-0 bg-red-600/90 text-white text-[9px] px-1 rounded-bl opacity-0 group-hover:opacity-100 transition"><i class="fa-solid fa-xmark"></i></button>
        </div>`;
    }).join('');
  }

  function removeEditorMedia(mediaId) {
    editorMediaIds = editorMediaIds.filter(id => id !== mediaId);
    renderEditorMediaPreview();
  }

  function saveListingFromModal(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!window.SMListingStore) return;
    const payload = {
      title: document.getElementById('lm-title').value,
      price: document.getElementById('lm-price').value,
      category: document.getElementById('lm-category').value,
      condition: document.getElementById('lm-condition').value,
      location: document.getElementById('lm-location').value,
      desc: document.getElementById('lm-desc').value,
      platformTarget: document.getElementById('lm-platform').value,
      status: document.getElementById('lm-status').value,
      tags: document.getElementById('lm-tags').value,
      notes: document.getElementById('lm-notes').value,
      photoPaths: document.getElementById('lm-photo-paths').value,
      mediaIds: editorMediaIds.slice()
    };
    const check = window.SMListingStore.validate(payload);
    if (!check.ok) {
      alert(check.errors.join('\n'));
      return;
    }
    const saved = editingListingId
      ? window.SMListingStore.update(editingListingId, payload)
      : window.SMListingStore.create(payload);
    if (!saved) {
      alert('Gagal menyimpan listing: ' + (window.SMListingStore.getPersistenceError ? window.SMListingStore.getPersistenceError() : 'Penyimpanan tidak tersedia.'));
      return;
    }
    closeListingModal();
    renderListingsPage();
    updateNavBadges();
  }

  function duplicateListing(id) {
    if (!window.SMListingStore) return;
    if (!window.SMListingStore.duplicate(id)) alert('Gagal menduplikasi listing: ' + (window.SMListingStore.getPersistenceError ? window.SMListingStore.getPersistenceError() : 'Penyimpanan tidak tersedia.'));
    renderListingsPage();
    updateNavBadges();
  }

  function deleteListing(id) {
    if (!window.SMListingStore) return;
    if (!confirm('Hapus listing ini secara permanen?')) return;
    if (!window.SMListingStore.remove(id)) {
      alert('Gagal menghapus listing: ' + (window.SMListingStore.getPersistenceError ? window.SMListingStore.getPersistenceError() : 'Penyimpanan tidak tersedia.'));
      return;
    }
    selectedListingIds.delete(id);
    renderListingsPage();
    updateNavBadges();
  }

  function bulkDeleteListings() {
    if (!window.SMListingStore || !selectedListingIds.size) return;
    if (!confirm(`Hapus ${selectedListingIds.size} listing terpilih?`)) return;
    const removed = window.SMListingStore.bulkRemove(Array.from(selectedListingIds));
    if (!removed) {
      alert('Gagal menghapus listing: ' + (window.SMListingStore.getPersistenceError ? window.SMListingStore.getPersistenceError() : 'Penyimpanan tidak tersedia.'));
      return;
    }
    selectedListingIds.clear();
    renderListingsPage();
    updateNavBadges();
  }

  async function importExcelToListings(event) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file || !window.SMListingStore) return;
    try {
      const lib = await ensureXLSX();
      const buf = await file.arrayBuffer();
      const wb = lib.read(new Uint8Array(buf), { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = lib.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
      const parsed = typeof crParseSheet === 'function' ? crParseSheet(rows) : parseExcelSheet(rows);
      const p = typeof getFilePath === 'function' ? getFilePath(file) : '';
      const baseDir = p ? p.replace(/[\\/][^\\/]*$/, '') : '';
      const created = window.SMListingStore.importFromRows(parsed, { baseDir, platformTarget: 'all' });
      event.target.value = '';
      if (!created.length) {
        alert('Tidak ada baris valid yang ditemukan di file Excel.');
        return;
      }
      renderListingsPage();
      updateNavBadges();
      alert(`Berhasil mengimpor ${created.length} listing ke Data Listing.`);
    } catch (err) {
      alert('Gagal impor Excel: ' + (err && err.message ? err.message : err));
    }
  }

  async function exportListingsToExcel() {
    if (!window.SMListingStore) return;
    const ids = selectedListingIds.size ? Array.from(selectedListingIds) : null;
    const aoa = window.SMListingStore.exportToAoa(ids, window.SMMediaStore);
    if (aoa.length <= 1) {
      alert('Belum ada data listing untuk diekspor.');
      return;
    }
    try {
      const lib = await ensureXLSX();
      const wb = lib.utils.book_new();
      lib.utils.book_append_sheet(wb, lib.utils.aoa_to_sheet(aoa), 'Listings');
      const out = lib.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sm-listings-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) {
      alert('Gagal ekspor Excel: ' + (err && err.message ? err.message : err));
    }
  }

  // =========================================================
  // MARKETPLACE & CAROUSELL INTEGRATION
  // =========================================================
  function sendListingsBatchToMarketplace(ids) {
    if (!window.SMListingStore) return;
    const list = ids.map(id => window.SMListingStore.getById(id)).filter(Boolean);
    if (!list.length) {
      alert('Pilih minimal 1 listing terlebih dahulu.');
      return;
    }
    const rows = list.map(item => window.SMListingStore.toAutomationRow(item, window.SMMediaStore));
    if (typeof window.smLoadRowsToMarketplace === 'function') {
      window.smLoadRowsToMarketplace(rows);
    }
    setWorkspaceView('browser');
    if (typeof setPlatform === 'function') setPlatform('facebook');
  }

  function sendListingToMarketplace(id) {
    sendListingsBatchToMarketplace([id]);
  }

  function sendSelectedToMarketplace() {
    sendListingsBatchToMarketplace(Array.from(selectedListingIds));
  }

  function sendListingsBatchToCarousell(ids) {
    if (!window.SMListingStore) return;
    const list = ids.map(id => window.SMListingStore.getById(id)).filter(Boolean);
    if (!list.length) {
      alert('Pilih minimal 1 listing terlebih dahulu.');
      return;
    }
    const rows = list.map(item => window.SMListingStore.toAutomationRow(item, window.SMMediaStore));
    if (typeof window.smLoadRowsToCarousell === 'function') {
      window.smLoadRowsToCarousell(rows);
    }
    setWorkspaceView('browser');
    if (typeof setPlatform === 'function') setPlatform('carousell');
  }

  function sendListingToCarousell(id) {
    sendListingsBatchToCarousell([id]);
  }

  function sendSelectedToCarousell() {
    sendListingsBatchToCarousell(Array.from(selectedListingIds));
  }

  function loadAllReadyToCarousell() {
    if (!window.SMListingStore) return;
    const list = window.SMListingStore.search({ status: 'ready', platformTarget: 'carousell' });
    if (!list.length) {
      alert('Belum ada listing berstatus "Siap" untuk Carousell. Buat listing di menu Data Listing terlebih dahulu.');
      return;
    }
    sendListingsBatchToCarousell(list.map(x => x.id));
  }

  function refreshQuickListingSelect() {
    const sel = document.getElementById('sb-quick-listing');
    if (!sel || !window.SMListingStore) return;
    const list = window.SMListingStore.search({ status: 'ready' });
    const prev = sel.value;
    sel.innerHTML = '<option value="">-- Pilih dari Data Listing (' + list.length + ') --</option>' +
      list.slice(0, 100).map(item => `<option value="${esc(item.id)}">${esc(item.title)} (${formatRp(item.price)})</option>`).join('');
    if (prev && list.some(x => x.id === prev)) sel.value = prev;
  }

  function onQuickListingSelected(id) {
    if (!id) return;
    sendListingToMarketplace(id);
  }

  function saveMarketplaceFormToListing() {
    if (!window.SMListingStore) return;
    const title = (document.getElementById('post-title') || {}).value || '';
    const price = (document.getElementById('post-price') || {}).value || '';
    const category = (document.getElementById('post-category') || {}).value || 'Persewaan';
    const location = (document.getElementById('post-location') || {}).value || '';
    const desc = (document.getElementById('post-desc') || {}).value || '';

    const check = window.SMListingStore.validate({ title, price });
    if (!check.ok) {
      alert(check.errors.join('\n'));
      return;
    }

    const photoInput = document.getElementById('post-photos');
    const paths = [];
    if (photoInput && photoInput.files) {
      Array.from(photoInput.files).forEach(f => {
        const p = typeof getFilePath === 'function' ? getFilePath(f) : '';
        if (p) paths.push(p);
      });
    }

    const created = window.SMListingStore.create({
      title, price, category, location, desc,
      photoPaths: paths,
      platformTarget: 'facebook',
      status: 'ready'
    });
    if (!created) {
      alert('Gagal menyimpan listing: ' + (window.SMListingStore.getPersistenceError ? window.SMListingStore.getPersistenceError() : 'Penyimpanan tidak tersedia.'));
      return;
    }
    updateNavBadges();
    alert(`Listing "${created.title}" berhasil disimpan ke Data Listing!`);
  }

  // =========================================================
  // MEDIA LIBRARY UI
  // =========================================================
  function makeThumbFromFile(file) {
    return new Promise(resolve => {
      try {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const max = 240;
          let w = img.width, h = img.height;
          if (w > max || h > max) {
            if (w >= h) { h = Math.round(h * max / w); w = max; }
            else { w = Math.round(w * max / h); h = max; }
          }
          const c = document.createElement('canvas');
          c.width = Math.max(1, w); c.height = Math.max(1, h);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          resolve(c.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
        img.src = url;
      } catch (e) { resolve(''); }
    });
  }

  async function handleMediaUpload(event, opts) {
    const files = event && event.target && event.target.files ? Array.from(event.target.files) : [];
    if (!files.length || !window.SMMediaStore) return;
    const o = opts || {};
    const imgFiles = files.filter(f => /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name) || (f.type && f.type.startsWith('image/')));
    if (!imgFiles.length) {
      alert('Tidak ada file gambar yang valid ditemukan.');
      return;
    }
    const folderInput = document.getElementById('med-upload-folder');
    const typedFolder = folderInput && folderInput.value.trim();
    const topFolder = imgFiles.map(f => String(f.webkitRelativePath || '').split(/[\\/]/).filter(Boolean)[0]).find(Boolean);
    const folder = o.folder || typedFolder || topFolder || 'Umum';

    for (const f of imgFiles) {
      const diskPath = typeof getFilePath === 'function' ? getFilePath(f) : '';
      const thumb = await makeThumbFromFile(f);
      let dataUrl = '';
      if (!diskPath && typeof compressImageToDataUrl === 'function') {
        const res = await compressImageToDataUrl(f);
        if (res && res.data) dataUrl = res.data;
      }
      const added = window.SMMediaStore.addItem({
        name: f.name,
        path: diskPath,
        mime: f.type || 'image/jpeg',
        size: f.size || 0,
        folder,
        thumb,
        dataUrl
      });
      if (!added) {
        alert('Gagal menyimpan media: ' + window.SMMediaStore.getPersistenceError());
        return;
      }
    }
    event.target.value = '';
    renderMediaPage();
    updateNavBadges();
  }

  async function handleEditorDirectPhotoUpload(event) {
    const files = event && event.target && event.target.files ? Array.from(event.target.files) : [];
    if (!files.length || !window.SMMediaStore) return;
    for (const f of files) {
      const diskPath = typeof getFilePath === 'function' ? getFilePath(f) : '';
      const thumb = await makeThumbFromFile(f);
      let dataUrl = '';
      if (!diskPath && typeof compressImageToDataUrl === 'function') {
        const res = await compressImageToDataUrl(f);
        if (res && res.data) dataUrl = res.data;
      }
      const added = window.SMMediaStore.addItem({
        name: f.name,
        path: diskPath,
        mime: f.type || 'image/jpeg',
        size: f.size || 0,
        folder: 'Listing',
        thumb,
        dataUrl
      });
      if (!added) {
        alert('Gagal menyimpan media: ' + window.SMMediaStore.getPersistenceError());
        return;
      }
      if (!editorMediaIds.includes(added.id)) editorMediaIds.push(added.id);
    }
    event.target.value = '';
    renderEditorMediaPreview();
    updateNavBadges();
  }

  function renderMediaPage() {
    if (!window.SMMediaStore) return;
    const store = window.SMMediaStore;
    const folderSel = document.getElementById('med-filter-folder');
    if (folderSel) {
      const prev = folderSel.value || 'all';
      const folders = store.getFolders();
      folderSel.innerHTML = '<option value="all">Semua Album / Folder</option>' +
        folders.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
      if (folders.includes(prev) || prev === 'all') folderSel.value = prev;
    }

    const q = (document.getElementById('med-search') || {}).value || '';
    const folder = (document.getElementById('med-filter-folder') || {}).value || 'all';
    const list = store.search({ query: q, folder });

    const countEl = document.getElementById('med-count-label');
    if (countEl) countEl.textContent = `${list.length} media ditampilkan (Total: ${store.getAll().length})`;

    updateMediaBulkBar();
    const grid = document.getElementById('med-grid');
    const emptyEl = document.getElementById('med-empty');
    if (!grid) return;

    if (!list.length) {
      grid.innerHTML = '';
      if (emptyEl) emptyEl.classList.remove('hidden');
      return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');

    grid.innerHTML = list.map(m => {
      const src = store.getPreviewSrc(m);
      const checked = selectedMediaIds.has(m.id) ? 'checked' : '';
      const kb = m.size ? Math.round(m.size / 1024) + ' KB' : '';
      return `
        <div class="bg-slate-900 border ${selectedMediaIds.has(m.id) ? 'border-blue-500 ring-1 ring-blue-500/40' : 'border-slate-800'} rounded-xl overflow-hidden flex flex-col group">
          <div class="relative aspect-square bg-slate-950 overflow-hidden">
            ${src ? `<img src="${esc(src)}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-slate-600 text-2xl"><i class="fa-regular fa-image"></i></div>`}
            <label class="absolute top-2 left-2 bg-slate-950/80 rounded p-1 cursor-pointer flex items-center">
              <input type="checkbox" ${checked} onchange="SMWorkspace.toggleMediaSelect('${esc(m.id)}', this.checked)" class="rounded bg-slate-900 border-slate-600 cursor-pointer">
            </label>
            <span class="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[9px] font-semibold ${m.path ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-700/50' : 'bg-amber-950/90 text-amber-300 border border-amber-700/50'}">
              ${m.path ? 'Disk' : 'Inline'}
            </span>
          </div>
          <div class="p-2.5 flex-1 flex flex-col justify-between space-y-1.5">
            <div>
              <div class="text-xs font-semibold text-white truncate" title="${esc(m.name)}">${esc(m.name)}</div>
              <div class="text-[10px] text-slate-400 flex justify-between">
                <span class="truncate">${esc(m.folder || 'Umum')}</span>
                <span>${esc(kb)}</span>
              </div>
              ${m.path ? `<div class="text-[9px] text-slate-500 truncate mt-0.5" title="${esc(m.path)}">${esc(m.path)}</div>` : ''}
            </div>
            <div class="flex items-center justify-between pt-1 border-t border-slate-800/80 gap-1">
              <button onclick="SMWorkspace.createListingFromMedia(['${esc(m.id)}'])" class="flex-1 bg-blue-600/80 hover:bg-blue-500 text-white text-[10px] py-1 rounded font-semibold">+ Listing</button>
              <button onclick="SMWorkspace.editMediaMeta('${esc(m.id)}')" title="Ubah Album/Tag" class="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px]"><i class="fa-solid fa-tag"></i></button>
              <button onclick="SMWorkspace.deleteMedia('${esc(m.id)}')" title="Hapus" class="p-1.5 bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white rounded text-[10px]"><i class="fa-solid fa-trash"></i></button>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  function toggleMediaSelect(id, checked) {
    if (checked) selectedMediaIds.add(id);
    else selectedMediaIds.delete(id);
    renderMediaPage();
  }

  function updateMediaBulkBar() {
    const bar = document.getElementById('med-bulk-bar');
    const cnt = document.getElementById('med-bulk-count');
    if (!bar) return;
    if (selectedMediaIds.size > 0) {
      bar.classList.remove('hidden');
      if (cnt) cnt.textContent = `${selectedMediaIds.size} media dipilih`;
    } else {
      bar.classList.add('hidden');
    }
  }

  function editMediaMeta(id) {
    if (!window.SMMediaStore) return;
    const m = window.SMMediaStore.getById(id);
    if (!m) return;
    const folder = prompt('Nama Album / Folder:', m.folder || 'Umum');
    if (folder === null) return;
    const tags = prompt('Tag (pisahkan dengan koma):', (m.tags || []).join(', '));
    if (tags === null) return;
    window.SMMediaStore.updateItem(id, { folder: folder.trim() || 'Umum', tags });
    renderMediaPage();
  }

  function removeMediaReferences(ids) {
    if (!window.SMListingStore) return;
    const listings = window.SMListingStore.getAll();
    const affectedIds = listings
      .filter(listing => (listing.mediaIds || []).some(mediaId => ids.includes(mediaId)))
      .map(listing => listing.id);
    if (typeof window.SMListingStore.updateMediaReferences === 'function') {
      const result = window.SMListingStore.updateMediaReferences(affectedIds, ids);
      if (!result.ok) throw new Error(result.error || 'Listing media references could not be saved.');
      return;
    }
    const snapshot = typeof window.SMListingStore.snapshot === 'function' ? window.SMListingStore.snapshot() : null;
    try {
      for (const listing of listings.filter(item => affectedIds.includes(item.id))) {
        const mediaIds = listing.mediaIds.filter(mediaId => !ids.includes(mediaId));
        if (!window.SMListingStore.update(listing.id, { mediaIds })) throw new Error('Listing media references could not be saved.');
      }
    } catch (error) {
      if (snapshot && typeof window.SMListingStore.restoreSnapshot === 'function') window.SMListingStore.restoreSnapshot(snapshot);
      throw error;
    }
  }

  function deleteMedia(id) {
    if (!window.SMMediaStore) return;
    const affected = window.SMListingStore ? window.SMListingStore.getAll().filter(item => (item.mediaIds || []).includes(id)) : [];
    const warning = affected.length ? ` Media ID akan dilepas dari ${affected.length} listing.` : '';
    if (!confirm('Hapus media ini dari Media Library? File asli di disk tidak dihapus.' + warning)) return;
    try { removeMediaReferences([id]); }
    catch (error) { alert('Gagal melepas referensi media: ' + error.message); return; }
    if (!window.SMMediaStore.removeItem(id)) {
      alert('Gagal menghapus media: ' + window.SMMediaStore.getPersistenceError());
      return;
    }
    selectedMediaIds.delete(id);
    renderMediaPage();
    updateNavBadges();
  }

  function bulkDeleteMedia() {
    if (!window.SMMediaStore || !selectedMediaIds.size) return;
    const ids = Array.from(selectedMediaIds);
    const affected = window.SMListingStore ? window.SMListingStore.getAll().filter(item => (item.mediaIds || []).some(id => ids.includes(id))) : [];
    const warning = affected.length ? ` Media ID akan dilepas dari ${affected.length} listing.` : '';
    if (!confirm(`Hapus ${ids.length} media terpilih dari Media Library? File asli di disk tidak dihapus.` + warning)) return;
    try { removeMediaReferences(ids); }
    catch (error) { alert('Gagal melepas referensi media: ' + error.message); return; }
    const removed = window.SMMediaStore.bulkRemove(ids);
    if (removed !== ids.filter(id => !window.SMMediaStore.getById(id)).length) {
      alert('Gagal menghapus media: ' + window.SMMediaStore.getPersistenceError());
      return;
    }
    selectedMediaIds.clear();
    renderMediaPage();
    updateNavBadges();
  }

  function createListingFromMedia(ids) {
    const useIds = Array.isArray(ids) && ids.length ? ids : Array.from(selectedMediaIds);
    setWorkspaceView('listings');
    openListingModal(null);
    editorMediaIds = useIds.slice(0, 10);
    renderEditorMediaPreview();
  }

  // Media Picker Modal (for Listing Editor)
  function openMediaPicker(initialIds, cb) {
    const modal = document.getElementById('media-picker-modal');
    if (!modal || !window.SMMediaStore) return;
    mediaPickerSelected = Array.isArray(initialIds) ? initialIds.slice() : [];
    mediaPickerCallback = typeof cb === 'function' ? cb : null;
    renderMediaPickerGrid();
    modal.classList.remove('hidden');
  }

  function closeMediaPicker() {
    const modal = document.getElementById('media-picker-modal');
    if (modal) modal.classList.add('hidden');
    mediaPickerCallback = null;
  }

  function renderMediaPickerGrid() {
    const grid = document.getElementById('mpm-grid');
    const cnt = document.getElementById('mpm-count');
    if (!grid || !window.SMMediaStore) return;
    const q = (document.getElementById('mpm-search') || {}).value || '';
    const list = window.SMMediaStore.search({ query: q });
    if (cnt) cnt.textContent = `${mediaPickerSelected.length} dipilih (maks 10)`;

    if (!list.length) {
      grid.innerHTML = '<div class="col-span-full text-center py-8 text-xs text-slate-500">Media Library kosong. Tambahkan foto di menu Media Library terlebih dahulu.</div>';
      return;
    }
    grid.innerHTML = list.map(m => {
      const idx = mediaPickerSelected.indexOf(m.id);
      const picked = idx >= 0;
      const src = window.SMMediaStore.getPreviewSrc(m);
      return `
        <button type="button" onclick="SMWorkspace.toggleMediaPickerItem('${esc(m.id)}')" class="relative rounded-lg overflow-hidden border text-left bg-slate-950 ${picked ? 'border-blue-500 ring-2 ring-blue-500/50' : 'border-slate-800 hover:border-slate-600'}">
          <div class="aspect-square bg-slate-900">
            ${src ? `<img src="${esc(src)}" class="w-full h-full object-cover">` : ''}
          </div>
          <div class="p-1.5 text-[10px] text-slate-200 truncate">${esc(m.name)}</div>
          ${picked ? `<span class="absolute top-1.5 right-1.5 bg-blue-600 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">${idx + 1}</span>` : ''}
        </button>`;
    }).join('');
  }

  function toggleMediaPickerItem(id) {
    const idx = mediaPickerSelected.indexOf(id);
    if (idx >= 0) {
      mediaPickerSelected.splice(idx, 1);
    } else {
      if (mediaPickerSelected.length >= 10) {
        alert('Maksimal 10 foto per listing.');
        return;
      }
      mediaPickerSelected.push(id);
    }
    renderMediaPickerGrid();
  }

  function confirmMediaPicker() {
    if (mediaPickerCallback) {
      mediaPickerCallback(mediaPickerSelected.slice());
    } else {
      editorMediaIds = mediaPickerSelected.slice();
      renderEditorMediaPreview();
    }
    closeMediaPicker();
  }

  // =========================================================
  // SETTINGS & BACKUP UI
  // =========================================================
  function renderTotpAccounts() {
    const select = document.getElementById('totp-account');
    if (!select) return;
    const accounts = [];
    if (typeof accountList !== 'undefined' && Array.isArray(accountList)) accounts.push(...accountList);
    if (typeof platformAccounts !== 'undefined' && platformAccounts) Object.keys(platformAccounts).forEach(platform => (platformAccounts[platform] || []).forEach(account => accounts.push({ ...account, name: `${account.name} (${platform})` })));
    const previous = select.value;
    select.innerHTML = accounts.map(account => `<option value="${esc(account.id)}">${esc(account.name || account.id)}</option>`).join('');
    if (accounts.some(account => account.id === previous)) select.value = previous;
    const status = document.getElementById('totp-status');
    if (status && !accounts.length) status.textContent = 'Tambahkan akun sebelum menyimpan TOTP.';
  }

  async function openTotpEnrollment(mode, button) {
    const select = document.getElementById('totp-account');
    const status = document.getElementById('totp-status');
    if (!select.value) { status.textContent = 'Pilih akun Facebook.'; select.focus(); return; }
    button.disabled = true;
    try {
      const result = await window.smTotp.enroll(select.value, mode);
      status.textContent = result.ok ? 'TOTP tersimpan terenkripsi di perangkat ini.' : result.error;
    } catch (_) { status.textContent = 'Penyiapan TOTP tidak tersedia. Coba lagi.'; }
    finally { button.disabled = false; button.focus(); }
  }

  function showTotpCode() {
    const status = document.getElementById('totp-status');
    const result = window.smTotp && window.smTotp.code((document.getElementById('totp-account') || {}).value || '');
    if (status) status.textContent = result && result.ok ? '' : (result && result.error) || 'Layanan TOTP tidak tersedia.';
  }

  function removeTotpSecret() {
    const status = document.getElementById('totp-status');
    const result = window.smTotp && window.smTotp.remove((document.getElementById('totp-account') || {}).value || '');
    if (status) status.textContent = result && result.ok ? 'Secret TOTP dihapus dari perangkat ini.' : (result && result.error) || 'Layanan TOTP tidak tersedia.';
  }

  function renderSettingsPage() {
    renderTotpAccounts();
    const lEl = document.getElementById('set-stat-listings');
    const mEl = document.getElementById('set-stat-media');
    const aEl = document.getElementById('set-stat-accounts');
    if (lEl && window.SMListingStore) lEl.textContent = String(window.SMListingStore.getAll().length);
    if (mEl && window.SMMediaStore) mEl.textContent = String(window.SMMediaStore.getAll().length);
    if (aEl && typeof accountList !== 'undefined') {
      let total = accountList.length;
      if (typeof platformAccounts !== 'undefined') {
        Object.keys(platformAccounts).forEach(k => { total += (platformAccounts[k] || []).length; });
      }
      aEl.textContent = String(total);
    }
  }

  function exportAllBackup() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      listings: window.SMListingStore ? window.SMListingStore.exportBackup().listings : [],
      media: window.SMMediaStore ? window.SMMediaStore.exportBackup().media : [],
      settings: {
        sm_speed_mode: lsGet('sm_speed_mode', 'sedang'),
        sm_typing_mode: lsGet('sm_typing_mode', 'manusia'),
        sm_max_parallel: lsGet('sm_max_parallel', '3'),
        sm_autofollow: lsGet('sm_autofollow', '1'),
        sm_popout_on: lsGet('sm_popout_on', '0'),
        sm_zoom: lsGet('sm_zoom', '1')
      }
    };
    payload.media.forEach(item => { item.thumb = ''; item.dataUrl = ''; });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sm-automation-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function validateCompleteBackup(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'Format backup tidak valid.' };
    if (data.version !== undefined && data.version !== 1) return { ok: false, error: 'Versi backup tidak didukung.' };
    if (data.listings !== undefined && (!window.SMListingStore || !Array.isArray(data.listings) || data.listings.length > 100000)) return { ok: false, error: 'Bagian listing backup tidak valid.' };
    if (data.media !== undefined) {
      if (!window.SMMediaStore) return { ok: false, error: 'Penyimpanan media tidak tersedia.' };
      const validation = window.SMMediaStore.validateBackup(data);
      if (!validation.ok) return validation;
    }
    if (data.settings !== undefined) {
      if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) return { ok: false, error: 'Bagian pengaturan backup tidak valid.' };
      const allowed = ['sm_speed_mode', 'sm_typing_mode', 'sm_max_parallel', 'sm_autofollow', 'sm_popout_on', 'sm_zoom'];
      if (Object.keys(data.settings).some(key => !allowed.includes(key) || typeof data.settings[key] !== 'string')) return { ok: false, error: 'Nilai pengaturan backup tidak valid.' };
    }
    if (data.listings) {
      const allowedStatuses = ['draft', 'ready', 'archived'];
      const allowedPlatforms = ['all', 'facebook', 'carousell'];
      const ids = new Set();
      for (const listing of data.listings) {
        if (!listing || typeof listing !== 'object' || Array.isArray(listing)) return { ok: false, error: 'Entri listing backup tidak valid.' };
        if (listing.id !== undefined && (typeof listing.id !== 'string' || !listing.id.trim() || ids.has(listing.id))) return { ok: false, error: 'ID listing backup tidak valid atau berulang.' };
        if (listing.id) ids.add(listing.id);
        if (listing.mediaIds && listing.mediaIds.length > 100) return { ok: false, error: 'Terlalu banyak referensi media pada listing.' };
        for (const key of ['title', 'category', 'location', 'desc', 'condition', 'notes', 'status', 'platformTarget', 'createdAt', 'updatedAt']) {
          if (listing[key] !== undefined && typeof listing[key] !== 'string') return { ok: false, error: `Nilai ${key} pada listing tidak valid.` };
        }
        if (listing.price !== undefined && !(typeof listing.price === 'string' || typeof listing.price === 'number')) return { ok: false, error: 'Harga listing backup tidak valid.' };
        for (const key of ['mediaIds', 'photoPaths', 'tags']) {
          if (listing[key] !== undefined && (!Array.isArray(listing[key]) || listing[key].some(value => typeof value !== 'string'))) return { ok: false, error: `Bagian ${key} listing tidak valid.` };
        }
        if (listing.status !== undefined && !allowedStatuses.includes(listing.status)) return { ok: false, error: 'Status listing backup tidak valid.' };
        if (listing.platformTarget !== undefined && !allowedPlatforms.includes(listing.platformTarget)) return { ok: false, error: 'Platform listing backup tidak valid.' };
      }
    }
    if (data.settings) {
      const ranges = { sm_speed_mode: ['lambat', 'sedang', 'cepat'], sm_typing_mode: ['manusia', 'tempel'], sm_max_parallel: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], sm_autofollow: ['0', '1'], sm_popout_on: ['0', '1'] };
      for (const [key, allowed] of Object.entries(ranges)) if (data.settings[key] !== undefined && !allowed.includes(data.settings[key])) return { ok: false, error: `Nilai ${key} tidak didukung.` };
      if (data.settings.sm_zoom !== undefined && (!/^\d+(?:\.\d+)?$/.test(data.settings.sm_zoom) || Number(data.settings.sm_zoom) < 0.3 || Number(data.settings.sm_zoom) > 2)) return { ok: false, error: 'Nilai zoom backup di luar batas.' };
    }
    return { ok: true };
  }

  async function importAllBackup(event, decision) {
    const file = event && event.target && event.target.files && event.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const choose = typeof decision === 'function' ? decision : (typeof window !== 'undefined' && window.SMWorkspaceRestoreDecision);
      let choice = typeof choose === 'function' ? choose() : null;
      if (!choice && typeof document !== 'undefined' && typeof document.createElement === 'function') {
        choice = await showRestoreDecisionDialog();
      }
      if (choice === 'cancel' || !choice) return;
      if (choice !== 'merge' && choice !== 'replace') throw new Error('Pilihan pemulihan tidak valid.');
      const validation = validateCompleteBackup(data);
      if (!validation.ok) throw new Error(validation.error);

      const listingStore = window.SMListingStore;
      const mediaStore = window.SMMediaStore;
      const beforeListings = listingStore ? listingStore.snapshot() : null;
      const beforeMedia = mediaStore ? mediaStore.snapshot() : null;
      const settingsBefore = {};
      const settings = data.settings || {};
      Object.keys(settings).forEach(key => { settingsBefore[key] = lsGet(key, null); });
      const merge = choice === 'merge';
      const updated = [];
      try {
        if (data.media && mediaStore) {
          const mediaResult = mediaStore.importBackup(data, { merge });
          if (!mediaResult.ok) throw new Error(mediaResult.error || 'Media restore failed.');
          updated.push('media');
        }
        if (data.listings && listingStore) {
          const listingResult = listingStore.importBackup(data, { merge });
          if (!listingResult.ok) throw new Error(listingResult.error || 'Listing restore failed.');
          updated.push('listings');
        }
        Object.keys(settings).forEach(key => lsSet(key, settings[key]));
        if (settings.sm_max_parallel !== undefined) {
          const control = document.getElementById('max-parallel');
          if (control) control.value = settings.sm_max_parallel;
        }
        if (data.listings && listingStore.getPersistenceError && listingStore.getPersistenceError()) throw new Error(listingStore.getPersistenceError());
      } catch (error) {
        const rollbackErrors = [];
        if (updated.includes('listings') && beforeListings) {
          const result = listingStore.restoreSnapshot(beforeListings);
          if (!result.ok) rollbackErrors.push(result.error);
        }
        if (updated.includes('media') && beforeMedia) {
          const result = mediaStore.restoreSnapshot(beforeMedia);
          if (!result.ok) rollbackErrors.push(result.error);
        }
        Object.keys(settingsBefore).forEach(key => {
          const oldValue = settingsBefore[key];
          try { if (oldValue === null) localStorage.removeItem(key); else localStorage.setItem(key, oldValue); } catch (rollbackError) { rollbackErrors.push(rollbackError.message); }
        });
        if (rollbackErrors.length) throw new Error(`${error.message} Rollback incomplete: ${rollbackErrors.join('; ')}`);
        throw error;
      }
      event.target.value = '';
      updateNavBadges();
      renderSettingsPage();
      alert('Backup berhasil dipulihkan: ' + [data.listings ? `${data.listings.length} listing` : '', data.media ? `${data.media.length} media` : '', Object.keys(settings).length ? 'pengaturan' : ''].filter(Boolean).join(', '));
    } catch (err) {
      alert('Gagal memulihkan backup: ' + (err && err.message ? err.message : err));
    }
  }

  function showRestoreDecisionDialog() {
    return new Promise(resolve => {
      const dialog = document.getElementById('backup-restore-dialog');
      if (!dialog || typeof dialog.showModal !== 'function') { resolve(null); return; }
      const close = value => { dialog.close(); resolve(value); };
      dialog.addEventListener('close', () => resolve(null), { once: true });
      dialog.querySelector('[data-restore-choice="merge"]').onclick = () => close('merge');
      dialog.querySelector('[data-restore-choice="replace"]').onclick = () => close('replace');
      dialog.querySelector('[data-restore-choice="cancel"]').onclick = () => close('cancel');
      dialog.showModal();
    });
  }

  function init() {
    loadPrefs();
    applySidebarState();
    updateNavBadges();
    const savedView = lsGet(VIEW_KEY, 'browser');
    if (savedView && savedView !== 'browser' && !(typeof POPOUT !== 'undefined' && POPOUT)) {
      setWorkspaceView(savedView);
    } else {
      setWorkspaceView('browser');
    }
  }

  return {
    init,
    setWorkspaceView,
    toggleSidebarCollapse,
    renderTotpAccounts,
    openTotpEnrollment,
    showTotpCode,
    removeTotpSecret,
    toggleSidebarSection,
    updateNavBadges,
    renderSidebarOpsSummary,
    renderListingsPage,
    toggleListingSelect,
    toggleSelectAllListings,
    openListingModal,
    closeListingModal,
    removeEditorMedia,
    saveListingFromModal,
    duplicateListing,
    deleteListing,
    bulkDeleteListings,
    importExcelToListings,
    exportListingsToExcel,
    sendListingToMarketplace,
    sendSelectedToMarketplace,
    sendListingToCarousell,
    sendSelectedToCarousell,
    loadAllReadyToCarousell,
    onQuickListingSelected,
    saveMarketplaceFormToListing,
    handleMediaUpload,
    handleEditorDirectPhotoUpload,
    renderMediaPage,
    toggleMediaSelect,
    editMediaMeta,
    deleteMedia,
    bulkDeleteMedia,
    createListingFromMedia,
    openMediaPicker,
    closeMediaPicker,
    renderMediaPickerGrid,
    toggleMediaPickerItem,
    confirmMediaPicker,
    renderSettingsPage,
    exportAllBackup,
    importAllBackup,
    validateCompleteBackup,
    showRestoreDecisionDialog,
    applySidebarState
  };
}));
