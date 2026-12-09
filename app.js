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

const previewPacks = [
  { name: 'Paldean Fates', series: 'Scarlet & Violet', year: 2024, packSize: 10, displayPrice: '$8.40', theme: 'lilac' },
  { name: 'Evolving Skies', series: 'Sword & Shield', year: 2021, packSize: 10, displayPrice: '$10.50', theme: 'mint' },
  { name: 'Team Rocket', series: 'Base', year: 2000, packSize: 11, displayPrice: '$25.20', theme: 'coral' },
  { name: '151', series: 'Scarlet & Violet', year: 2023, packSize: 10, displayPrice: '$9.10', theme: 'gold' },
];

const packTileTemplate = document.getElementById('pack-tile-template');

function renderPackTile({ name, series, year, packSize, displayPrice, theme }) {
  const tile = packTileTemplate.content.firstElementChild.cloneNode(true);
  tile.classList.add('skin-' + theme);
  tile.querySelector('.ticket-year').textContent = year;
  tile.querySelector('.wrapper-title').textContent = name;
  tile.querySelector('.wrapper-date').textContent = year;
  tile.querySelector('.pack-tile-title').textContent = name;
  tile.querySelector('.pack-meta').textContent = series;
  tile.querySelector('.pack-count').textContent = packSize + ' cards';
  tile.querySelector('.pack-price').textContent = displayPrice;
  return tile;
}

document.querySelector('.pack-grid').append(...previewPacks.map(renderPackTile));
