const navLinks = [...document.querySelectorAll('.main-nav a')];
const views = [...document.querySelectorAll('[data-route]')];

function renderRoute() {
  const requestedRoute = window.location.hash.slice(1);
  const route = views.some((view) => view.dataset.route === requestedRoute) ? requestedRoute : 'shop';

  for (const view of views) {
    view.hidden = view.dataset.route !== route;
  }

  for (const link of navLinks) {
    if (link.hash === '#' + route) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

window.addEventListener('hashchange', renderRoute);
renderRoute();

const shelfHeading = document.getElementById('shelf-title');

document.querySelector('.hero-action').addEventListener('click', () => {
  shelfHeading.scrollIntoView({ block: 'start' });
  shelfHeading.focus({ preventScroll: true });
});

const featuredIds = ['sv4pt5', 'swsh7', 'base5', 'sv3pt5'];
const previewPrices = { sv4pt5: '$8.40', swsh7: '$10.50', base5: '$25.20', sv3pt5: '$9.10' };
const skins = ['lilac', 'mint', 'coral', 'gold', 'blue', 'pink'];
const setSkins = { sv4pt5: 'lilac', swsh7: 'mint', base5: 'coral', sv3pt5: 'gold', base1: 'blue' };
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const packTileTemplate = document.getElementById('pack-tile-template');
const packGrid = document.querySelector('.pack-grid');
const shelfStatus = document.querySelector('.shelf-status');
const retryButton = document.querySelector('.shelf-retry');

const searchInput = document.getElementById('pack-search');
const decadeButtons = [...document.querySelectorAll('.era')];
const mobileDecade = document.getElementById('mobile-era');
const sortSelect = document.getElementById('shop-sort');
const emptyState = document.querySelector('.shelf-empty');
const resultsFooter = document.querySelector('.results-footer');
const resultsCount = document.querySelector('.results-count');
const moreButton = document.querySelector('.shelf-more');
const pageSize = 12;
let catalogue = [];
let matches = [];
let shown = 0;

function featuredRank(id) {
  const index = featuredIds.indexOf(id);
  return index === -1 ? featuredIds.length : index;
}

function setSkin(id) {
  const total = Array.from(id).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return setSkins[id] ?? skins[total % skins.length];
}

function packSize(set) {
  return set.packSize ?? Number(set.profile.match(/\d+$/)?.[0] ?? 10);
}

function renderPackTile(set) {
  const { id, name, series, year } = set;
  const tile = packTileTemplate.content.firstElementChild.cloneNode(true);
  tile.classList.add('skin-' + setSkin(id));
  tile.querySelector('.ticket-year').textContent = year;
  tile.querySelector('.wrapper-title').textContent = name;
  tile.querySelector('.wrapper-date').textContent = year;
  tile.querySelector('.pack-tile-title').textContent = name;
  tile.querySelector('.pack-meta').textContent = series;
  tile.querySelector('.pack-count').textContent = packSize(set) + ' cards';
  const price = tile.querySelector('.pack-price');
  const displayPrice = previewPrices[id];
  if (displayPrice) {
    price.textContent = displayPrice;
    price.hidden = false;
  }
  return tile;
}

function searchKey(value) {
  return value.normalize('NFD').replace(/[\p{Diacritic}’']/gu, '').trim().toLowerCase();
}

const sortPacks = {
  featured: (a, b) => featuredRank(a.id) - featuredRank(b.id) || collator.compare(b.releaseDate, a.releaseDate),
  newest: (a, b) => collator.compare(b.releaseDate, a.releaseDate),
  oldest: (a, b) => collator.compare(a.releaseDate, b.releaseDate),
  name: (a, b) => collator.compare(a.name, b.name),
};

function appendPage() {
  const tiles = matches.slice(shown, shown + pageSize).map(renderPackTile);
  packGrid.append(...tiles);
  shown += tiles.length;
  resultsCount.textContent = `${shown} of ${matches.length} packs`;
  moreButton.hidden = shown >= matches.length;
  return tiles[0];
}

function updateShelf() {
  const query = searchKey(searchInput.value);
  const decade = mobileDecade.value;
  matches = catalogue.filter((set) =>
    (decade === 'all' || Math.floor(set.year / 10) * 10 === Number(decade)) &&
    searchKey(`${set.name} ${set.series} ${set.year}`).includes(query)
  ).sort(sortPacks[sortSelect.value]);

  for (const button of decadeButtons) {
    button.setAttribute('aria-pressed', String(button.value === decade));
  }

  packGrid.replaceChildren();
  shown = 0;
  emptyState.hidden = matches.length > 0;
  appendPage();
}

searchInput.addEventListener('input', updateShelf);
mobileDecade.addEventListener('change', updateShelf);
sortSelect.addEventListener('change', updateShelf);

for (const button of decadeButtons) {
  button.addEventListener('click', () => {
    mobileDecade.value = button.value;
    updateShelf();
  });
}

emptyState.querySelector('button').addEventListener('click', () => {
  searchInput.value = '';
  mobileDecade.value = 'all';
  sortSelect.value = 'featured';
  updateShelf();
  searchInput.focus();
});

moreButton.addEventListener('click', () => {
  const firstNewTile = appendPage();
  const heading = firstNewTile.querySelector('h3');
  heading.tabIndex = -1;
  heading.focus();
});

async function loadCatalogue() {
  retryButton.hidden = true;
  shelfStatus.textContent = 'Loading the pack shelf…';
  packGrid.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch('./data/catalog.json');
    if (!response.ok) throw new Error('Catalogue request failed');

    catalogue = await response.json();
    updateShelf();
    searchInput.closest('label').hidden = false;
    document.querySelector('.shop-controls').hidden = false;
    resultsFooter.hidden = false;
    shelfStatus.textContent = '';
  } catch (error) {
    shelfStatus.textContent = 'Couldn’t load the pack catalog.';
    retryButton.hidden = false;
  } finally {
    packGrid.setAttribute('aria-busy', 'false');
  }
}

retryButton.addEventListener('click', () => {
  shelfHeading.focus({ preventScroll: true });
  loadCatalogue();
});

loadCatalogue();
