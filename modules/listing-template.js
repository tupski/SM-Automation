(function (root, factory) {
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') module.exports = factory();
  else root.SMListingTemplate = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const keys = Object.freeze(['nama_listing', 'nama_agent', 'no_wa', 'nomor_wa', 'harga', 'lokasi', 'kategori']);
  const token = /\{([a-z_][a-z_0-9]*)\}/gi;
  const formatPrice = new Intl.NumberFormat('id-ID');
  const text = value => String(value ?? '');

  function resolve(listing, profile) {
    const title = text(listing.title);
    const price = text(listing.price).trim();
    const active = listing.agentProfileId && profile?.id === listing.agentProfileId && profile.active === true;
    const whatsapp = active ? text(profile.whatsapp).trim() : '';
    const values = new Map(Object.entries({
      nama_listing: /\{[^{}]*\}/.test(title) ? '' : title.trim(),
      nama_agent: active ? text(profile.name).trim() : '',
      no_wa: whatsapp,
      nomor_wa: whatsapp,
      harga: /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(price) ? formatPrice.format(BigInt(price.replace(/\./g, ''))) : '',
      lokasi: text(listing.location).trim(),
      kategori: text(listing.category).trim()
    }));
    const missing = new Set();
    const render = source => source.replace(token, (match, key) => {
      const value = values.get(key);
      if (value) return value;
      missing.add(key);
      return match;
    });
    return { title: render(title), desc: render(text(listing.desc)), missing: [...missing] };
  }

  function insert(control, key) {
    if (!keys.includes(key)) return;
    control.setRangeText(`{${key}}`, control.selectionStart, control.selectionEnd, 'end');
    control.focus();
  }

  return { keys, resolve, insert };
}));
