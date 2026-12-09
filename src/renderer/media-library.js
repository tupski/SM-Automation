export async function renderMediaLibrary({ content, client, escapeHtml, setFeedback }) {
  content.innerHTML = `
    <section class="intro media-intro" aria-labelledby="page-title"><p class="eyebrow">LOCAL ASSET REGISTER</p><h1 id="page-title">Media library</h1><p class="intro-copy">Store listing photos and videos in this device's application data folder. Files stay local with recorded checksums and file sizes. Draft without direction. ENERGY 1 / RHYTHM 1 / MOTION 1.</p></section>
    <section class="release-panel media-panel" aria-labelledby="media-title"><div class="release-heading"><div><p class="section-kicker">DEVICE STORAGE</p><h2 id="media-title">Assets</h2></div><button class="primary-button" id="media-import" type="button">Add media files</button></div>
      <p id="media-capability" class="account-note" role="status">Checking media storage…</p><p id="media-feedback" class="account-feedback" role="status" aria-live="polite"></p>
      <div id="media-drop" class="media-drop" tabindex="0" role="button" aria-label="Open file picker to add media">Drop files here or press Enter to choose files. File dialog grants access.</div>
      <div class="media-filters"><div><label for="media-search">Search</label><input id="media-search" type="search" placeholder="Name, category or folder"></div><div><label for="media-category-filter">Category</label><select id="media-category-filter"><option value="">All categories</option></select></div><div><label for="media-folder-filter">Folder</label><select id="media-folder-filter"><option value="">All folders</option></select></div><div><label for="media-type-filter">Type</label><select id="media-type-filter"><option value="">Images and videos</option><option value="image">Images</option><option value="video">Videos</option></select></div><div><label for="media-sort">Sort by</label><select id="media-sort"><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="largest">Largest first</option></select></div><div class="media-view-toggle"><span>View</span><button class="text-button" type="button" data-media-view="grid" aria-pressed="true">Grid</button><button class="text-button" type="button" data-media-view="list" aria-pressed="false">List</button></div></div>
      <div class="media-bulk"><label class="proxy-check"><input id="media-select-all" type="checkbox"> Select visible</label><button id="media-bulk-delete" class="secondary-button destructive-button" type="button" disabled>Delete selected</button></div>
      <div id="media-list" class="media-grid"><p class="loading-state" role="status">Loading media assets…</p></div></section>
    <dialog id="media-detail" class="account-dialog content-dialog" aria-labelledby="media-detail-title"><div class="dialog-heading"><div><p class="section-kicker">ASSET DETAIL</p><h2 id="media-detail-title">Media asset</h2></div><button class="icon-button" type="button" data-media-close aria-label="Close media details">Close</button></div><div id="media-detail-content"></div><div class="dialog-actions"><button class="secondary-button" type="button" data-media-close>Close</button></div></dialog>
    <dialog id="media-edit" class="account-dialog" aria-labelledby="media-edit-title"><form id="media-edit-form"><div class="dialog-heading"><div><p class="section-kicker">ASSET METADATA</p><h2 id="media-edit-title">Edit asset</h2></div><button class="icon-button" type="button" data-media-close aria-label="Close media editor">Close</button></div><input id="media-edit-id" type="hidden"><label for="media-edit-name">Display name</label><input id="media-edit-name" required maxlength="512"><label for="media-edit-category">Category</label><input id="media-edit-category" maxlength="128"><label for="media-edit-folder">Folder</label><input id="media-edit-folder" maxlength="256"><p id="media-edit-message" class="dialog-message" role="alert"></p><div class="dialog-actions"><button class="secondary-button" type="button" data-media-close>Cancel</button><button class="primary-button" type="submit">Save metadata</button></div></form></dialog>`;
  document.getElementById('main-content').focus({ preventScroll: true });
  const list = document.getElementById('media-list');
  const feedback = document.getElementById('media-feedback');
  const detail = document.getElementById('media-detail');
  const edit = document.getElementById('media-edit');
  let assets = [];
  let view = 'grid';
  const capability = await client.media.getCapabilities();
  const enabled = Boolean(capability.ok && capability.data.available);
  setFeedback(document.getElementById('media-capability'), enabled ? `Local media storage available. Maximum file size ${Math.round(capability.data.maxFileBytes / 1048576)} MB. Backups must include media folder and database together.` : capability.data?.reason || capability.error?.message || 'Media storage unavailable.', !enabled);
  document.getElementById('media-import').disabled = !enabled;
  document.getElementById('media-import').addEventListener('click', importFiles);
  const drop = document.getElementById('media-drop');
  drop.addEventListener('click', importFiles);
  drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('is-dragging'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-dragging'));
  drop.addEventListener('drop', async (event) => {
    event.preventDefault(); drop.classList.remove('is-dragging');
    const files = [...(event.dataTransfer?.files || [])];
    if (!files.length) return;
    if (files.length > 100 || files.some((file) => file.size > capability.data.maxFileBytes)) { setFeedback(feedback, 'Choose at most 100 files, each no larger than 50 MB.', true); return; }
    const batch = await Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
    const result = await client.media.import({ files: batch });
    if (!result.ok) { setFeedback(feedback, result.error.message, true); return; }
    setFeedback(feedback, `Added ${result.data.length} media file(s).`); await refresh();
  });
  drop.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void importFiles(); } });
  for (const id of ['media-search', 'media-category-filter', 'media-folder-filter', 'media-type-filter', 'media-sort']) document.getElementById(id).addEventListener('input', refresh);
  document.querySelectorAll('[data-media-view]').forEach((button) => button.addEventListener('click', () => { view = button.dataset.mediaView; document.querySelectorAll('[data-media-view]').forEach((control) => control.setAttribute('aria-pressed', String(control === button))); render(); }));
  document.querySelectorAll('[data-media-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  document.getElementById('media-edit-form').addEventListener('submit', saveMetadata);
  document.getElementById('media-bulk-delete').addEventListener('click', () => removeAssets([...list.querySelectorAll('[data-media-select]:checked')].map((input) => input.value)));
  document.getElementById('media-select-all').addEventListener('change', (event) => { list.querySelectorAll('[data-media-select]').forEach((input) => { input.checked = event.target.checked; }); syncBulk(); });
  if (!enabled) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(capability.data?.reason || capability.error?.message || 'Media storage unavailable in this runtime.')}</p>`; return; }
  await refresh();

  async function importFiles() { const result = await client.media.import({}); if (!result.ok) { setFeedback(feedback, result.error.message, true); return; } setFeedback(feedback, result.data.length ? `Added ${result.data.length} media file(s).` : 'No files selected.'); await refresh(); }
  async function refresh() {
    list.innerHTML = '<p class="loading-state" role="status">Loading media assets…</p>';
    const result = await client.media.list({ query: document.getElementById('media-search').value, category: document.getElementById('media-category-filter').value, folder: document.getElementById('media-folder-filter').value, mediaType: document.getElementById('media-type-filter').value, sort: document.getElementById('media-sort').value });
    if (!result.ok) { list.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    assets = result.data;
    fillFilter('media-category-filter', [...new Set(assets.map((asset) => asset.category).filter(Boolean))], 'All categories');
    fillFilter('media-folder-filter', [...new Set(assets.map((asset) => asset.folder).filter(Boolean))], 'All folders');
    render();
  }
  function fillFilter(id, values, label) { const select = document.getElementById(id); const previous = select.value; select.innerHTML = `<option value="">${label}</option>${values.sort().map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}`; if (values.includes(previous)) select.value = previous; }
  function render() {
    if (!assets.length) { list.className = 'media-grid'; list.innerHTML = '<div class="empty-state"><h3>No media assets</h3><p>Add image or video files to begin. Asset files stay in app storage.</p><button class="secondary-button" id="media-empty-import" type="button">Choose media files</button></div>'; document.getElementById('media-empty-import').addEventListener('click', importFiles); syncBulk(); return; }
    list.className = `media-${view}`;
    list.innerHTML = assets.map((asset) => `<article class="media-item"><button class="media-thumb" type="button" data-media-open="${escapeHtml(asset.id)}" aria-label="Preview ${escapeHtml(asset.original_name)}">${asset.media_type === 'image' ? `<img data-media-src="${escapeHtml(asset.id)}" alt="${escapeHtml(asset.original_name)}" width="240" height="180">` : '<span class="video-mark">VIDEO</span>'}</button><div class="media-info"><h3>${escapeHtml(asset.original_name)}</h3><p>${escapeHtml(asset.category || 'Uncategorized')} · ${escapeHtml(asset.folder || 'No folder')}</p><small>${formatBytes(asset.byte_size)} · ${escapeHtml(asset.mime_type)}</small></div><div class="media-actions"><label class="media-select-label"><input type="checkbox" data-media-select value="${escapeHtml(asset.id)}" aria-label="Select ${escapeHtml(asset.original_name)}"> Select</label><button class="text-button" type="button" data-media-open="${escapeHtml(asset.id)}">Details</button><button class="text-button" type="button" data-media-edit="${escapeHtml(asset.id)}">Rename / organize</button><button class="text-button destructive-button" type="button" data-media-delete="${escapeHtml(asset.id)}">Delete</button></div></article>`).join('');
    list.querySelectorAll('[data-media-src]').forEach(async (image) => { const result = await client.media.read({ id: image.dataset.mediaSrc }); if (result.ok) image.src = `data:${result.data.mimeType};base64,${bytesToBase64(result.data.bytes)}`; });
    list.querySelectorAll('[data-media-open]').forEach((button) => button.addEventListener('click', () => openDetail(button.dataset.mediaOpen)));
    list.querySelectorAll('[data-media-edit]').forEach((button) => button.addEventListener('click', () => openEdit(button.dataset.mediaEdit)));
    list.querySelectorAll('[data-media-delete]').forEach((button) => button.addEventListener('click', () => removeAssets([button.dataset.mediaDelete])));
    list.querySelectorAll('[data-media-select]').forEach((input) => input.addEventListener('change', syncBulk));
    syncBulk();
  }
  function syncBulk() { const selected = list.querySelectorAll('[data-media-select]:checked').length; const button = document.getElementById('media-bulk-delete'); button.disabled = selected === 0; button.textContent = selected ? `Delete selected (${selected})` : 'Delete selected'; }
  async function openDetail(id) {
    const asset = assets.find((row) => row.id === id); if (!asset) return;
    const target = document.getElementById('media-detail-content'); target.innerHTML = '<p class="loading-state" role="status">Loading asset…</p>'; detail.showModal();
    const result = await client.media.read({ id }); if (!result.ok) { target.innerHTML = `<p class="error-state" role="alert">${escapeHtml(result.error.message)}</p>`; return; }
    const preview = asset.media_type === 'image' ? `<img class="media-preview" src="data:${result.data.mimeType};base64,${bytesToBase64(result.data.bytes)}" alt="${escapeHtml(asset.original_name)}" width="640" height="480">` : `<video class="media-preview" src="data:${result.data.mimeType};base64,${bytesToBase64(result.data.bytes)}" controls preload="metadata" width="640" height="360">Video preview</video>`;
    target.innerHTML = `${preview}<dl class="proxy-detail-grid"><dt>Name</dt><dd>${escapeHtml(asset.original_name)}</dd><dt>Type</dt><dd>${escapeHtml(asset.mime_type)}</dd><dt>Size</dt><dd>${formatBytes(asset.byte_size)}</dd><dt>SHA-256</dt><dd>${escapeHtml(asset.checksum_sha256)}</dd><dt>Category</dt><dd>${escapeHtml(asset.category || 'None')}</dd><dt>Folder</dt><dd>${escapeHtml(asset.folder || 'None')}</dd><dt>Added</dt><dd>${escapeHtml(new Date(asset.created_at).toLocaleString())}</dd></dl>`;
  }
  function openEdit(id) { const asset = assets.find((row) => row.id === id); if (!asset) return; document.getElementById('media-edit-id').value = id; document.getElementById('media-edit-name').value = asset.original_name; document.getElementById('media-edit-category').value = asset.category; document.getElementById('media-edit-folder').value = asset.folder; document.getElementById('media-edit-message').textContent = ''; edit.showModal(); }
  async function saveMetadata(event) { event.preventDefault(); if (!event.currentTarget.reportValidity()) return; const result = await client.media.update({ id: document.getElementById('media-edit-id').value, name: document.getElementById('media-edit-name').value, category: document.getElementById('media-edit-category').value, folder: document.getElementById('media-edit-folder').value }); if (!result.ok) { document.getElementById('media-edit-message').textContent = result.error.message; return; } edit.close(); setFeedback(feedback, 'Media metadata updated.'); await refresh(); }
  async function removeAssets(ids) { if (!ids.length || !window.confirm(`Delete ${ids.length} selected media asset(s)? Assets used by listings or drafts will be kept.`)) return; const result = await client.media.delete({ ids }); if (!result.ok) { setFeedback(feedback, result.error.message, true); return; } const skipped = result.data.inUse.length; setFeedback(feedback, `${result.data.deleted} asset(s) deleted${skipped ? `. ${skipped} asset(s) kept because listings or drafts still reference them` : ''}.`, skipped > 0); await refresh(); }
}

function formatBytes(value) { if (value < 1024) return `${value} B`; if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`; return `${(value / 1048576).toFixed(1)} MB`; }
function bytesToBase64(bytes) { let binary = ''; for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)); return btoa(binary); }
