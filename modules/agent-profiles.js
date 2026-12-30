(function (root, factory) {
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') module.exports = factory;
  else root.SMAgentProfiles = factory({
    getItem: key => root.localStorage.getItem(key),
    setItem: (key, value) => root.localStorage.setItem(key, value)
  }, () => root.crypto.randomUUID());
}(typeof self !== 'undefined' ? self : this, function createAgentProfiles(storage, newId) {
  'use strict';
  const key = 'sm_agent_profiles_v1';

  function fields(input) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const whatsapp = typeof input.whatsapp === 'string' ? input.whatsapp.trim() : '';
    if (!name || name.length > 120) throw new Error('Nama agen wajib diisi (maks. 120 karakter).');
    if (whatsapp.length > 32 || !/^\+?[0-9 ()-]+$/.test(whatsapp) || !/^\+?\d{7,15}$/.test(whatsapp.replace(/[ ()-]/g, ''))) {
      throw new Error('Nomor WhatsApp harus berisi 7–15 digit.');
    }
    return { name, whatsapp };
  }

  function list() {
    const raw = storage.getItem(key);
    const rows = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(rows)) throw new Error('Data profil agen tidak valid.');
    const seen = new Set();
    return rows.map(row => {
      if (!row || typeof row.id !== 'string' || !row.id || seen.has(row.id) || typeof row.active !== 'boolean') {
        throw new Error('Data profil agen tidak valid.');
      }
      seen.add(row.id);
      return { id: row.id, ...fields(row), active: row.active };
    });
  }

  function save(rows, row) {
    storage.setItem(key, JSON.stringify(rows));
    return row;
  }

  function create(input) {
    const rows = list();
    const row = { id: newId(), ...fields(input), active: true };
    if (typeof row.id !== 'string' || !row.id || rows.some(item => item.id === row.id)) throw new Error('ID profil agen tidak valid.');
    return save([...rows, row], row);
  }

  function change(id, fieldsToSet) {
    const rows = list();
    const index = rows.findIndex(row => row.id === id);
    if (index < 0) throw new Error('Profil agen tidak ditemukan.');
    rows[index] = { ...rows[index], ...fieldsToSet };
    return save(rows, rows[index]);
  }

  function getById(id) { return list().find(row => row.id === id) || null; }

  function validateSelection(id, existing) {
    if (existing && id === (existing.agentProfileId || '')) return;
    if (!id || !getById(id)?.active) throw new Error('Pilih profil agen aktif.');
  }

  return { list, getById, create, update: (id, input) => change(id, fields(input)), deactivate: id => change(id, { active: false }), validateSelection };
}));
