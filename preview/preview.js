const listings = [
  { category: 'Furniture', title: 'Oak writing desk', price: 750000, location: 'Bandung', description: 'Compact desk with two drawers.', status: 'Draft example' },
  { category: 'Home goods', title: 'Ceramic table lamp', price: 180000, location: 'Jakarta', description: 'Matte white shade and ceramic base.', status: 'Ready example' },
].map((listing) => ({ ...listing, profile: 'Sample studio', account: 'Facebook · Demo account A', photos: [] }));

const byId = (id) => document.getElementById(id);
const list = byId('listings');
const editor = byId('editor');
const photoInput = byId('photos');
const photoError = byId('photo-error');
const fields = ['title', 'description', 'price', 'location', 'profile', 'account'];
const priceFormat = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const photoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
let editingIndex = null;
let draftPhotos = [];

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showPhotos(container, photos) {
  container.replaceChildren(...photos.map(({ url, name }) => {
    const item = element('li', '');
    const image = document.createElement('img');
    image.alt = '';
    image.src = url;
    image.addEventListener('error', () => image.replaceWith(element('span', 'Preview unavailable')));
    item.append(image, element('span', name));
    return item;
  }));
  container.hidden = photos.length === 0;
}

function renderListings() {
  const buttons = [];
  list.replaceChildren(...listings.map((listing, index) => {
    const article = document.createElement('article');
    const description = element('p', listing.description);
    description.className = 'description';
    const photos = document.createElement('ul');
    photos.className = 'photos';
    photos.setAttribute('aria-label', 'Listing photos');
    showPhotos(photos, listing.photos);
    const edit = element('button', 'Edit listing');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Edit ${listing.title}`);
    edit.addEventListener('click', () => openEditor(index));
    buttons.push(edit);
    article.append(element('p', listing.category), element('h2', listing.title),
      element('p', `${priceFormat.format(listing.price)} · ${listing.location}`), description,
      element('p', `Profile: ${listing.profile}`), element('p', `Account target: ${listing.account}`),
      element('strong', listing.status), photos, edit);
    return article;
  }));
  return buttons;
}

function revokeRemoved(previous, retained) {
  for (const photo of previous) {
    if (!retained.includes(photo)) URL.revokeObjectURL(photo.url);
  }
}

function replaceDraftPhotos(photos) {
  revokeRemoved(draftPhotos, listings[editingIndex].photos);
  draftPhotos = photos;
  showPhotos(byId('draft-photos'), draftPhotos);
  byId('clear-photos').disabled = photos.length === 0;
}

function openEditor(index) {
  editingIndex = index;
  for (const field of fields) byId(field).value = listings[index][field];
  photoInput.value = '';
  photoError.textContent = '';
  byId('status').textContent = '';
  replaceDraftPhotos(listings[index].photos);
  list.hidden = true;
  editor.hidden = false;
  byId('title').focus();
}

function closeEditor(save) {
  const index = editingIndex;
  const listing = listings[index];
  if (save) {
    revokeRemoved(listing.photos, draftPhotos);
    for (const field of fields) listing[field] = byId(field).value.trim();
    listing.photos = draftPhotos;
  } else {
    revokeRemoved(draftPhotos, listing.photos);
  }
  draftPhotos = [];
  editingIndex = null;
  editor.reset();
  showPhotos(byId('draft-photos'), []);
  editor.hidden = true;
  list.hidden = false;
  renderListings()[index].focus();
  byId('status').textContent = save ? 'Listing saved in this tab.' : 'Changes discarded.';
}

photoInput.addEventListener('change', () => {
  const files = Array.from(photoInput.files);
  photoInput.value = '';
  if (!files.length) return;
  if (files.length > 6 || files.some((file) => !photoTypes.has(file.type) || file.size === 0 || file.size > 10_000_000)) {
    photoError.textContent = 'Choose up to 6 nonempty JPEG, PNG or WebP files under or equal to 10 MB each. Current photos were kept.';
    return;
  }
  photoError.textContent = '';
  replaceDraftPhotos(files.map((file) => ({ name: file.name, url: URL.createObjectURL(file) })));
});

byId('clear-photos').addEventListener('click', () => {
  photoError.textContent = '';
  replaceDraftPhotos([]);
  photoInput.focus();
});
byId('cancel').addEventListener('click', () => closeEditor(false));
editor.addEventListener('submit', (event) => {
  event.preventDefault();
  closeEditor(true);
});

// Browser releases remaining object URLs when the document unloads.
renderListings();
