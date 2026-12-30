const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const listing = require('../modules/listing-store.js');

function roundTrip(rows, bookType = 'xlsx') {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Listings');
  const reopened = XLSX.read(XLSX.write(book, { bookType, type: 'buffer' }));
  return XLSX.utils.sheet_to_json(reopened.Sheets[reopened.SheetNames[0]], { header: 1, defval: '', raw: true });
}

function createStore() {
  const data = new Map();
  const options = { storage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) } };
  return [listing.createStore(options), () => listing.createStore(options)];
}

test('sidebar template round-trips ordered photos and local account assignments', () => {
  const [store, reload] = createStore();
  const [header] = roundTrip(store.listingTemplate());
  assert.deepEqual(header, ['akun', 'kategori', 'judul', 'harga', 'lokasi', 'keterangan', 'foto']);
  const rows = roundTrip([header,
    ['Owner', 'Rental', 'Unit', 100, 'City', 'Details', 'Front door.jpg;D:\\My Photos\\Back.jpg\r\nInside.jpg'],
    ['Missing', '', 'Unknown', 10, '', '', 'Only.jpg'],
    ['', '', 'Unassigned', 10],
    ['Duplicate', '', 'Ambiguous', 10]
  ]);
  store.importFromRows(store.parseExcelRows(rows), {
    baseDir: 'C:\\Workbook Folder\\',
    accounts: [{ id: 'a1', name: 'Owner' }, { id: 'a2', name: 'Duplicate' }, { id: 'a3', name: 'Duplicate' }]
  });
  const saved = reload().getAll();
  assert.deepEqual(saved.map(item => [item.akun, item.accountId]), [['Owner', 'a1'], ['Missing', ''], ['', ''], ['Duplicate', '']]);
  assert.deepEqual(saved[0].photoPaths, ['C:\\Workbook Folder\\Front door.jpg', 'D:\\My Photos\\Back.jpg', 'C:\\Workbook Folder\\Inside.jpg']);
  assert.deepEqual(saved[1].photoPaths, ['C:\\Workbook Folder\\Only.jpg']);
  assert.deepEqual(store.parseExcelRows(roundTrip(store.exportToAoa()))[0].photos.split('; '), saved[0].photoPaths);
});

test('legacy XLS headers and headerless six-column workbooks preserve single photos', () => {
  for (const header of [[], [['Kategori', 'Judul', 'Harga', 'Lokasi', 'Keterangan', 'Foto']]]) {
    const [store] = createStore();
    const rows = roundTrip([...header, ['Rental', 'Unit', 123, 'City', 'Details', 'Only photo.jpg']], 'biff8');
    const [item] = store.importFromRows(store.parseExcelRows(rows));
    assert.equal(item.title, 'Unit');
    assert.equal(item.price, '123');
    assert.equal(item.accountId, '');
    assert.deepEqual(item.photoPaths, ['Only photo.jpg']);
  }
});
