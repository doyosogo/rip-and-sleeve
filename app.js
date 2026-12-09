import { hasBonusEnergy, packSize, priceFor, simulateEnergy, simulatePack } from './packs.js';
import { createStore } from './storage.js';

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
const skins = ['lilac', 'mint', 'coral', 'gold', 'blue', 'pink'];
const setSkins = { sv4pt5: 'lilac', swsh7: 'mint', base5: 'coral', sv3pt5: 'gold', base1: 'blue' };
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const packTileTemplate = document.getElementById('pack-tile-template');
const packDialog = document.getElementById('pack-dialog');
const dialogTitle = document.getElementById('pack-dialog-title');
const packDetails = packDialog.querySelector('.pack-dialog-body');
const packReveal = packDialog.querySelector('.pack-reveal');
const packError = packDialog.querySelector('.pack-error');
const packProgress = packDialog.querySelector('.dialog-progress');
const packClose = packDialog.querySelector('.dialog-close');
const openPackButton = packDialog.querySelector('.open-pack');
const pools = new Map();
let selectedPack;
let receipt;
let purchasing = false;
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
let originatingTile;

const pricingYear = new Date().getFullYear();
const boosterPrice = (set) => priceFor(set, pricingYear);
const formatPrice = (cents) => '$' + (cents / 100).toFixed(2);

function featuredRank(id) {
  const index = featuredIds.indexOf(id);
  return index === -1 ? featuredIds.length : index;
}

function setSkin(id) {
  const total = Array.from(id).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return setSkins[id] ?? skins[total % skins.length];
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
  tile.querySelector('.pack-price').textContent = formatPrice(boosterPrice(set));
  tile.addEventListener('click', () => showPackDetails(set, tile));
  return tile;
}

function showPackDetails(set, tile) {
  originatingTile = tile;
  selectedPack = set;
  receipt = null;
  packDialog.classList.remove('dialog-reveal');
  packDetails.hidden = false;
  packReveal.hidden = true;
  packReveal.replaceChildren();
  packError.textContent = '';
  openPackButton.disabled = !walletStore;
  dialogTitle.textContent = set.name;
  packDialog.querySelector('.pack-dialog-meta').textContent = `${set.series} · ${set.year}`;
  packDialog.querySelector('.pack-dialog-count').textContent = `${packSize(set)} cards`;
  packDialog.querySelector('.pack-dialog-format').textContent = hasBonusEnergy(set)
    ? ' plus one Basic Energy.'
    : ' per simulated booster.';
  packDialog.querySelector('.pack-dialog-price strong').textContent = formatPrice(boosterPrice(set));

  const wrapper = tile.querySelector('.wrapper').cloneNode(true);
  const stage = packDialog.querySelector('.pack-dialog-stage');
  stage.className = 'pack-dialog-stage skin-' + setSkin(set.id);
  stage.replaceChildren(wrapper);

  if (!packDialog.open) packDialog.showModal();
  packDialog.scrollTop = 0;
  dialogTitle.focus({ preventScroll: true });
}

packClose.addEventListener('click', () => packDialog.close());
packDialog.addEventListener('cancel', (event) => {
  if (purchasing) event.preventDefault();
});
packDialog.addEventListener('close', () => {
  if (packDialog.open) return;
  if (originatingTile?.isConnected) originatingTile.focus({ preventScroll: true });
  originatingTile = null;
  receipt = null;
});

function searchKey(value) {
  return value.normalize('NFD').replace(/[\p{Diacritic}’']/gu, '').trim().toLowerCase();
}

const sortPacks = {
  featured: (a, b) => featuredRank(a.id) - featuredRank(b.id) || collator.compare(b.releaseDate, a.releaseDate),
  newest: (a, b) => collator.compare(b.releaseDate, a.releaseDate),
  oldest: (a, b) => collator.compare(a.releaseDate, b.releaseDate),
  name: (a, b) => collator.compare(a.name, b.name),
  price: (a, b) => boosterPrice(a) - boosterPrice(b) || collator.compare(a.name, b.name),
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
  appendPage()[0]?.focus();
});

async function loadCatalogue() {
  retryButton.hidden = true;
  shelfStatus.textContent = 'Loading the pack shelf…';
  packGrid.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch('./data/catalog.json');
    if (!response.ok) throw new Error('Catalogue request failed');

    catalogue = await response.json();
    setNames = new Map(catalogue.map(set => [set.id, set.name]));
    updateShelf();
    updateCollectionResults();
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

const headerBalance = document.getElementById('balance');
const addFundsButton = document.querySelector('.add-funds');
const fundsDialog = document.getElementById('funds-dialog');
const fundsTitle = document.getElementById('funds-dialog-title');
const fundsBalance = document.getElementById('funding-balance');
const fundsOptions = [...fundsDialog.querySelectorAll('.button-funds')];
const fundsError = document.getElementById('funds-error');
const walletStatus = document.getElementById('wallet-status');
let walletStore;
let walletBalance = 0;
let addingFunds = false;
let walletStatusTimer;

function renderBalance(cents) {
  walletBalance = cents;
  headerBalance.textContent = formatPrice(cents);
  fundsBalance.textContent = headerBalance.textContent;
}

function showWalletStatus(message) {
  clearTimeout(walletStatusTimer);
  walletStatus.textContent = message;
  walletStatusTimer = setTimeout(() => { walletStatus.textContent = ''; }, 4200);
}

function setAddingFunds(pending) {
  addingFunds = pending;
  fundsDialog.setAttribute('aria-busy', String(pending));
  for (const option of fundsOptions) option.disabled = pending;
}

function showFunds(message = '') {
  fundsError.textContent = message;
  walletStatus.textContent = '';
  fundsDialog.showModal();
  fundsDialog.scrollTop = 0;
  fundsTitle.focus({ preventScroll: true });
}

addFundsButton.addEventListener('click', () => showFunds());
fundsDialog.querySelector('.dialog-close').addEventListener('click', () => fundsDialog.close());
fundsDialog.addEventListener('close', () => {
  const target = packDialog.open ? openPackButton : addFundsButton;
  target.focus({ preventScroll: true });
});

async function addFunds(option) {
  if (addingFunds) return;
  const amount = Number(option.value);
  fundsError.textContent = '';
  setAddingFunds(true);

  let wallet;
  try {
    wallet = await walletStore.addFunds(amount);
  } catch (error) {
    const message = 'Couldn’t add play funds. Please try again.';
    if (fundsDialog.open) fundsError.textContent = message;
    else showWalletStatus(message);
    console.warn('Could not save play funds.', error);
    setAddingFunds(false);
    if (fundsDialog.open) option.focus({ preventScroll: true });
    return;
  }
  setAddingFunds(false);
  renderBalance(wallet.balance);
  if (fundsDialog.open) fundsDialog.close();
  showWalletStatus(formatPrice(amount) + ' added to your play balance.');
}

for (const option of fundsOptions) {
  option.addEventListener('click', () => addFunds(option));
}

async function initialiseStorage() {
  try {
    const store = await createStore();
    const { wallet, cards } = await store.snapshot();
    ownedCards = new Map(cards.map(card => [card.key, card]));
    walletStore = store;
    updateCollection(wallet.opened);
    renderBalance(wallet.balance);
    addFundsButton.disabled = false;
    openPackButton.disabled = false;
  } catch (error) {
    headerBalance.textContent = '–';
    headerBalance.title = 'Saved play balance unavailable';
    collectionLoading.hidden = true;
    collectionView.querySelector('.collection-unavailable').hidden = false;
    console.warn('Could not read browser-local storage.', error);
  }
}

function loadPool(id) {
  if (!pools.has(id)) {
    const request = fetch('./data/' + encodeURIComponent(id) + '.json')
      .then(async (response) => {
        if (!response.ok) throw new Error('Pool request failed');
        const pool = await response.json();
        if (!Array.isArray(pool) || !pool.length) throw new Error('Pool is empty or invalid');
        return pool;
      })
      .catch((error) => {
        pools.delete(id);
        throw error;
      });
    pools.set(id, request);
  }
  return pools.get(id);
}

function setPurchasing(pending) {
  purchasing = pending;
  openPackButton.disabled = pending;
  packClose.disabled = pending;
  packDialog.setAttribute('aria-busy', String(pending));
  packProgress.textContent = pending ? 'Opening your pack…' : '';
}

async function purchasePack() {
  if (!walletStore || !selectedPack || purchasing) return;
  const set = selectedPack;
  const cost = boosterPrice(set);
  packError.textContent = '';
  setPurchasing(true);

  let failureMessage = 'Couldn’t read your play balance. Please try again.';
  try {
    if (walletBalance < cost) {
      const { wallet } = await walletStore.snapshot();
      renderBalance(wallet.balance);
      if (wallet.balance < cost) {
        showFunds('You need ' + formatPrice(cost - wallet.balance) + ' more to open this pack.');
        return;
      }
    }

    failureMessage = 'Couldn’t load this pack’s cards. Please try again.';
    const [pool, energy] = await Promise.all([
      loadPool(set.id),
      hasBonusEnergy(set) ? loadPool('energy') : null,
    ]);
    const pulls = simulatePack(set, pool);
    if (energy) pulls.splice(pulls.length - 1, 0, simulateEnergy(set, energy));

    failureMessage = 'Couldn’t save this pack. Please try again.';
    const saved = await walletStore.buyPack(cost, pulls);
    renderBalance(saved.wallet.balance);
    for (const [key, card] of saved.cards) ownedCards.set(key, card);
    updateCollection(saved.wallet.opened);
    receipt = { set, pulls, owned: saved.cards, revealed: 0 };
  } catch (error) {
    if (error.code === 'insufficient-funds') {
      renderBalance(error.balance);
      showFunds('You need ' + formatPrice(cost - error.balance) + ' more to open this pack.');
    } else {
      packError.textContent = failureMessage;
      console.warn('Could not open booster.', error);
    }
  } finally {
    setPurchasing(false);
  }

  if (receipt) showReveal();
  else if (!fundsDialog.open) openPackButton.focus();
}

openPackButton.addEventListener('click', purchasePack);

const finishNames = { regular: 'Standard', holo: 'Foil', reverse: 'Reverse foil' };
const cardThemes = {
  Grass: ['mint', '✿'], Fire: ['coral', '✸'], Water: ['blue', '≈'],
  Lightning: ['gold', 'ϟ'], Psychic: ['lilac', '✧'], Fighting: ['coral', '✦'],
  Darkness: ['lilac', '☾'], Metal: ['blue', '✢'], Fairy: ['pink', '♥'],
  Colorless: ['gold', '○'], Dragon: ['mint', '❋'], Trainer: ['pink', '✦'], Energy: ['gold', 'ϟ'],
};

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function cardFace(card) {
  const [skin, glyph] = cardThemes[card.type] ?? cardThemes.Colorless;
  const foil = card.finish !== 'regular';
  return `<span class="card-face skin-${skin}${foil ? ' card-foil' : ''}">
    <span class="card-number">#${escapeHTML(card.number)}</span>
    <span class="card-emblem" aria-hidden="true">${glyph}</span>
    <strong>${escapeHTML(card.name)}</strong>
    <span class="card-kind">${escapeHTML(card.type)}${foil ? ' · ' + finishNames[card.finish] : ''}</span>
  </span>`;
}

function cardTile(card, index, showCount = false) {
  const count = showCount ? ', ' + card.count + ' owned' : '';
  return `<button type="button" class="card-tile" data-card-index="${index}"
    aria-label="${escapeHTML(card.name)}, ${escapeHTML(card.rarity)}, ${finishNames[card.finish]}${count}">
    ${cardFace(card)}
    <span class="card-caption">
      <span>${escapeHTML(card.rarity)}</span>${showCount ? `<span>×${card.count}</span>` : ''}
    </span>
  </button>`;
}

function showReveal(focusIndex) {
  const { set, pulls, revealed } = receipt;
  const complete = revealed === pulls.length;
  const previous = pulls[revealed - 1];
  packDialog.classList.add('dialog-reveal');
  packDetails.hidden = true;
  packReveal.hidden = false;
  dialogTitle.textContent = complete ? 'Your pulls' : set.name;

  if (complete) {
    packReveal.innerHTML = `
      <p class="dialog-intro">${escapeHTML(set.name)} · ${pulls.length} cards saved to your collection</p>
      <div class="reveal-grid">${pulls.map((card, index) => cardTile(card, index)).join('')}</div>
      <div class="dialog-actions">
        <button type="button" class="button" data-reveal="another">Open another</button>
        <button type="button" class="button button-coral" data-reveal="collection">View collection</button>
      </div>`;
  } else {
    packReveal.innerHTML = `
      <p class="dialog-intro">Card ${revealed + 1} of ${pulls.length}</p>
      <div class="reveal-stage skin-${setSkin(set.id)}${previous ? '' : ' first-reveal'}">
        ${previous ? `<div class="last-pull">${cardFace(previous)}</div>` : '<div class="tear-pack" aria-hidden="true"></div>'}
        <button type="button" class="card-back" data-reveal="next" aria-label="Reveal card ${revealed + 1}">
          <span class="card-back-mark" aria-hidden="true">✦</span><span>Flip card</span>
        </button>
      </div>
      <div class="dialog-actions">
        <button type="button" class="button" data-reveal="all">Reveal all</button>
        <button type="button" class="button button-coral" data-reveal="next">Reveal next</button>
      </div>`;
    if (!previous) {
      const wrapper = packDetails.querySelector('.wrapper').cloneNode(true);
      packReveal.querySelector('.tear-pack').append(wrapper);
    }
  }

  packDialog.scrollTop = 0;
  const target = focusIndex !== undefined
    ? packReveal.querySelector(`[data-card-index="${focusIndex}"]`)
    : complete ? dialogTitle : packReveal.querySelector('.card-back');
  target.focus();
}

function sourceURL(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function showCardDetails(card, count, pullIndex) {
  const nameOfSet = setName(card.setId);
  const art = sourceURL(card.art);
  dialogTitle.textContent = card.name;
  packDialog.classList.remove('dialog-reveal');
  packDetails.hidden = true;
  packReveal.hidden = false;
  packError.textContent = '';
  packReveal.innerHTML = `
    <div class="card-detail">
      <div>${cardFace(card)}</div>
      <div class="card-detail-copy">
        <p class="dialog-intro">${escapeHTML(nameOfSet)}</p>
        <dl>
          <div><dt>Card number</dt><dd>${escapeHTML(card.number)}</dd></div>
          <div><dt>Type</dt><dd>${escapeHTML(card.type)}</dd></div>
          <div><dt>Rarity</dt><dd>${escapeHTML(card.rarity)}</dd></div>
          <div><dt>Finish</dt><dd>${finishNames[card.finish]}</dd></div>
          <div><dt>Owned</dt><dd>${count}</dd></div>
        </dl>
        ${art ? `<a class="button button-ink" href="${escapeHTML(art)}" target="_blank" rel="noopener noreferrer">View original card</a>` : ''}
      </div>
    </div>
    ${pullIndex === undefined ? '' : `<div class="dialog-actions">
      <button type="button" class="button" data-reveal="back" data-index="${pullIndex}">Back to pulls</button>
    </div>`}`;
  if (!packDialog.open) packDialog.showModal();
  packDialog.scrollTop = 0;
  dialogTitle.focus({ preventScroll: true });
}

packReveal.addEventListener('click', (event) => {
  const control = event.target.closest('button');
  if (!control || !receipt) return;

  switch (control.dataset.reveal) {
    case 'next':
      receipt.revealed++;
      showReveal();
      break;
    case 'all':
      receipt.revealed = receipt.pulls.length;
      showReveal();
      break;
    case 'back':
      showReveal(Number(control.dataset.index));
      break;
    case 'another':
      showPackDetails(receipt.set, originatingTile);
      break;
    case 'collection': {
      const heading = document.getElementById('collection-title');
      packDialog.close();
      location.hash = 'collection';
      renderRoute();
      heading.focus();
      break;
    }
    default:
      if (control.dataset.cardIndex !== undefined) {
        const index = Number(control.dataset.cardIndex);
        const card = receipt.pulls[index];
        showCardDetails(card, receipt.owned.get(card.key).count, index);
      }
  }
});

const collectionView = document.querySelector('[data-route="collection"]');
const collectionLoading = collectionView.querySelector('.collection-loading');
const collectionContent = collectionView.querySelector('.collection-content');
const collectionGrid = collectionView.querySelector('.card-grid');
const collectionNoMatch = collectionView.querySelector('.collection-no-match');
const collectionFooter = collectionView.querySelector('.collection-results');
const collectionMore = collectionView.querySelector('.collection-more');
const cardSearch = document.getElementById('card-search');
const cardType = document.getElementById('card-type');
const cardRarity = document.getElementById('card-rarity');
const cardSort = document.getElementById('card-sort');

const collectionPageSize = 30;
const compare = collator.compare;
const cardSorts = {
  name: (a, b) => compare(a.name, b.name) || compare(a.number, b.number) || compare(a.finish, b.finish),
  'name-desc': (a, b) => compare(b.name, a.name) || compare(a.number, b.number) || compare(a.finish, b.finish),
  rarity: (a, b) => compare(a.rarity, b.rarity) || compare(a.name, b.name),
  number: (a, b) => compare(a.number, b.number) || compare(a.name, b.name),
};
let ownedCards = new Map();
let setNames = new Map();
let matchingCards = [];
let cardsShown = 0;
let collectionLimit = collectionPageSize;

function setName(id) {
  return setNames.get(id) ?? (id === 'sve' ? 'Basic Energy' : 'Pokémon TCG');
}

function populateFilter(select, cards, field) {
  const selected = select.value;
  const values = [...new Set(cards.map(card => card[field]))].sort(compare);
  select.replaceChildren(select.options[0], ...values.map(value => new Option(value, value)));
  if (values.includes(selected)) select.value = selected;
}

function updateCollection(opened) {
  const cards = [...ownedCards.values()];
  document.getElementById('collection-total').textContent = cards.reduce((total, card) => total + card.count, 0);
  document.getElementById('collection-unique').textContent = new Set(cards.map(card => card.id)).size;
  document.getElementById('collection-opened').textContent = opened;
  collectionView.querySelector('.summary').hidden = false;
  collectionLoading.hidden = true;
  collectionView.querySelector('.collection-empty').hidden = cards.length > 0;
  collectionContent.hidden = cards.length === 0;
  populateFilter(cardType, cards, 'type');
  populateFilter(cardRarity, cards, 'rarity');
  updateCollectionResults();
}

function appendCollectionPage() {
  const start = cardsShown;
  const page = matchingCards.slice(start, collectionLimit);
  collectionGrid.insertAdjacentHTML('beforeend', page.map((card, offset) =>
    cardTile(card, start + offset, true)
  ).join(''));
  cardsShown += page.length;
  collectionFooter.querySelector('.results-count').textContent = `${cardsShown} of ${matchingCards.length} card variants`;
  collectionMore.hidden = cardsShown >= matchingCards.length;
  return collectionGrid.children[start];
}

function updateCollectionResults() {
  const query = searchKey(cardSearch.value);
  matchingCards = [...ownedCards.values()].filter(card =>
    (!cardType.value || card.type === cardType.value) &&
    (!cardRarity.value || card.rarity === cardRarity.value) &&
    searchKey(`${card.name} ${setName(card.setId)} ${card.number}`).includes(query)
  ).sort(cardSorts[cardSort.value]);

  collectionNoMatch.hidden = matchingCards.length > 0;
  collectionFooter.hidden = matchingCards.length === 0;
  collectionGrid.replaceChildren();
  cardsShown = 0;
  appendCollectionPage();
}

function resetCollectionPage() {
  collectionLimit = collectionPageSize;
  updateCollectionResults();
}

cardSearch.addEventListener('input', resetCollectionPage);
for (const select of [cardType, cardRarity, cardSort]) {
  select.addEventListener('change', resetCollectionPage);
}

collectionNoMatch.querySelector('button').addEventListener('click', () => {
  cardSearch.value = '';
  cardType.value = '';
  cardRarity.value = '';
  resetCollectionPage();
  cardSearch.focus();
});

collectionMore.addEventListener('click', () => {
  collectionLimit += collectionPageSize;
  appendCollectionPage()?.focus();
});

collectionGrid.addEventListener('click', (event) => {
  const tile = event.target.closest('.card-tile');
  if (!tile) return;
  const card = matchingCards[Number(tile.dataset.cardIndex)];
  originatingTile = tile;
  showCardDetails(card, card.count);
});

initialiseStorage();
