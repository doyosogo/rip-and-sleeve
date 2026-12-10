import { hasBonusEnergy, packSize, priceFor, simulateEnergy, simulatePack } from './packs.js';
import { createStore, dailyAllowance, localDay, starterBonus } from './storage.js';
import { questsForDay } from './quests.js';

const navLinks = [...document.querySelectorAll('.main-nav a')];
const views = [...document.querySelectorAll('[data-route]')];

function renderRoute() {
  const [requestedRoute, binderKey] = window.location.hash.slice(1).split('/');
  const route = views.some((view) => view.dataset.route === requestedRoute) ? requestedRoute : 'shop';
  const nextBinder = route === 'binders' ? binderKey : undefined;
  if (nextBinder !== activeBinderKey) binderPage = 0;
  activeBinderKey = nextBinder;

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

  if (route === 'binders') renderBinders();
}

const mainContent = document.getElementById('content');
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  mainContent.focus();
});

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
  tile.querySelector('.wrapper').classList.toggle('wrapper-long-title', name.length > 24);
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
  if (originatingTile?.isConnected && !originatingTile.closest('[hidden]')) originatingTile.focus({ preventScroll: true });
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

function focusNewResult(result) {
  if (!result) return;
  result.scrollIntoView({ block: 'nearest' });
  result.focus({ preventScroll: true });
}

moreButton.addEventListener('click', () => {
  focusNewResult(appendPage());
});

async function loadCatalogue() {
  retryButton.hidden = true;
  cataloguePending = true;
  shelfStatus.textContent = 'Loading the pack shelf…';
  packGrid.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch('./data/catalog.json');
    if (!response.ok) throw new Error('Catalogue request failed');

    catalogue = await response.json();
    setsById = new Map(catalogue.map(set => [set.id, set]));
    renderAllowance();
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
    cataloguePending = false;
    refreshBinders();
    packGrid.setAttribute('aria-busy', 'false');
  }
}

retryButton.addEventListener('click', () => {
  shelfHeading.focus({ preventScroll: true });
  loadCatalogue();
});


const headerBalance = document.getElementById('balance');
const dailyTitle = document.getElementById('daily-title');
const dailyReset = document.getElementById('daily-reset');
const dailyQuests = document.getElementById('daily-quests');
const allowanceDialog = document.getElementById('allowance-dialog');
const allowanceIntro = document.getElementById('allowance-intro');
const allowanceCards = [...document.querySelectorAll('[data-allowance]')].map(card => ({
  button: card.querySelector('[data-claim]'),
  status: card.querySelector('[data-allowance-status]'),
  countdown: card.querySelector('[data-countdown]'),
  error: card.closest('.daily-board, dialog').querySelector('[data-allowance-error]'),
}));
const walletStatus = document.getElementById('wallet-status');
let walletStore;
let walletBalance = 0;
let claimDays = [];
let questProgress = {};
let renderedQuestDay;
let renderedQuestProgress;
let renderedQuestCatalogue;
let claimingAllowance = false;
let movingToDaily = false;
let walletStatusTimer;

function renderWallet(wallet) {
  walletBalance = wallet.balance;
  claimDays = wallet.dailyClaims ?? [];
  questProgress = wallet.questProgress ?? {};
  headerBalance.textContent = formatPrice(walletBalance);
  renderAllowance();
}

function showWalletStatus(message) {
  clearTimeout(walletStatusTimer);
  walletStatus.textContent = message;
  walletStatusTimer = setTimeout(() => { walletStatus.textContent = ''; }, 4200);
}

function renderAllowance() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const seconds = Math.max(0, Math.ceil((midnight - now) / 1000));
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  const day = localDay(now);
  const claimed = claimDays.includes(day);
  dailyReset.textContent = `Resets in ${time}`;
  renderQuests(day);

  for (const { button, status, countdown } of allowanceCards) {
    const message = claimed ? 'Today’s allowance has been claimed.' : 'Claim $100 in play funds each day.';
    if (status.textContent !== message) status.textContent = message;
    button.disabled = !walletStore || claimed || claimingAllowance;
    button.textContent = claimingAllowance ? 'Claiming…' : claimed ? 'Claimed today' : 'Claim $100';
    if (countdown) countdown.textContent = `${claimed ? 'Next allowance in' : 'Resets in'} ${time} at local midnight`;
  }
}

function renderQuests(day) {
  const progress = questProgress[day];
  if (day === renderedQuestDay && progress === renderedQuestProgress && setsById === renderedQuestCatalogue) return;
  renderedQuestDay = day;
  renderedQuestProgress = progress;
  renderedQuestCatalogue = setsById;

  dailyQuests.innerHTML = questsForDay(day).map(quest => {
    const count = progress?.[quest.id] ?? 0;
    const completed = count === quest.target;
    const reward = '$' + quest.reward / 100;
    const hints = quest.hintSets?.map(id => setsById.get(id)?.name).filter(Boolean);
    return `<article class="quest-card" data-quest="${quest.id}">
      <h3>${quest.title}</h3>
      <p class="quest-reward">${completed ? `<span aria-hidden="true">✓</span> ${reward} added` : `${reward} reward`}</p>
      ${hints?.length ? `<p class="quest-hint">Try ${escapeHTML(hints.join(', '))}.</p>` : ''}
      <div class="quest-progress">
        <progress aria-label="${quest.title} progress" max="${quest.target}" value="${count}"></progress>
        <span>${count}/${quest.target}</span>
      </div>
    </article>`;
  }).join('');
}

function focusDailyBoard() {
  dailyTitle.scrollIntoView({ block: 'start' });
  dailyTitle.focus({ preventScroll: true });
}

document.querySelector('.daily-link').addEventListener('click', () => {
  if (!document.querySelector('[data-route="shop"]').hidden) {
    focusDailyBoard();
  } else {
    movingToDaily = true;
    location.hash = 'shop';
  }
});

function showAllowanceForPack(balance) {
  allowanceIntro.textContent = 'You need ' + formatPrice(boosterPrice(selectedPack) - balance) + ' more to open this pack.';
  allowanceCards[1].error.textContent = '';
  renderAllowance();
  allowanceDialog.showModal();
  allowanceDialog.scrollTop = 0;
  document.getElementById('allowance-dialog-title').focus({ preventScroll: true });
}

function returnToPack() {
  if (packDialog.open) openPackButton.focus({ preventScroll: true });
}

allowanceDialog.querySelector('.dialog-close').addEventListener('click', () => allowanceDialog.close());
allowanceDialog.addEventListener('close', returnToPack);

async function claimAllowance({ button, error }) {
  if (!walletStore || claimingAllowance) return;
  claimingAllowance = true;
  error.textContent = '';
  renderAllowance();

  try {
    const { wallet, awarded } = await walletStore.claimDailyAllowance();
    renderWallet(wallet);
    if (awarded) saveCommitted();
    if (allowanceDialog.open && wallet.balance >= boosterPrice(selectedPack)) {
      allowanceDialog.close();
      returnToPack();
    }
    if (awarded) showWalletStatus(formatPrice(dailyAllowance) + ' added to your play balance.');
  } catch (problem) {
    error.textContent = 'Couldn’t claim today’s allowance. Please try again.';
    console.warn('Could not save the daily allowance.', problem);
    recoverWriteConnection(problem);
  } finally {
    claimingAllowance = false;
    renderAllowance();
    if (error.textContent) button.focus({ preventScroll: true });
    else if (!allowanceDialog.open && !packDialog.open) dailyTitle.focus({ preventScroll: true });
  }
}

for (const card of allowanceCards) card.button.addEventListener('click', () => claimAllowance(card));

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
  openPackButton.disabled = pending || !walletStore;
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
      const snapshot = await refreshSavedState();
      if (!snapshot) throw new Error('Could not verify the current wallet');
      if (walletBalance < cost) {
        showAllowanceForPack(walletBalance);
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
    renderWallet(saved.wallet);
    for (const [key, card] of saved.cards) ownedCards.set(key, card);
    updateCollection(saved.wallet.opened);
    refreshBinders();
    saveCommitted();
    if (saved.questReward) showWalletStatus(formatPrice(saved.questReward) + ' in daily quest rewards added.');
    receipt = { set, pulls, owned: saved.cards, revealed: 0 };
  } catch (error) {
    if (error.code === 'insufficient-funds') {
      void refreshSavedState();
      showAllowanceForPack(error.balance);
    } else {
      packError.textContent = failureMessage;
      console.warn('Could not open booster.', error);
      recoverWriteConnection(error);
    }
  } finally {
    setPurchasing(false);
  }

  if (receipt) showReveal();
  else if (!allowanceDialog.open) openPackButton.focus();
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

const alternateCardScans = new Map([
  ['sv4pt5-42', 'https://assets.tcgdex.net/en/sv/sv04.5/042/high.webp'],
]);

function cardScanSources(card) {
  const original = sourceURL(card.art);
  const alternate = alternateCardScans.get(card.id);
  return { primary: original || alternate, fallback: original && original !== alternate ? alternate : undefined };
}

function cardFace(card, lazy = false) {
  const [skin, glyph] = cardThemes[card.type] ?? cardThemes.Colorless;
  const foil = card.finish !== 'regular';
  const { primary, fallback } = cardScanSources(card);
  return `<span class="card-face skin-${skin}${foil ? ' card-foil' : ''}">
    <span class="card-number">#${escapeHTML(card.number)}</span>
    <span class="card-emblem" aria-hidden="true">${glyph}</span>
    <strong>${escapeHTML(card.name)}</strong>
    <span class="card-kind">${escapeHTML(card.type)}${foil ? ' · ' + finishNames[card.finish] : ''}</span>
    ${primary ? `<img class="card-scan" src="${escapeHTML(primary)}" alt="" decoding="async"${lazy ? ' loading="lazy"' : ''}
      ${fallback ? `data-fallback-src="${escapeHTML(fallback)}"` : ''}>` : ''}
  </span>`;
}

document.addEventListener('load', (event) => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains('card-scan')) {
    event.target.parentElement.classList.add('card-scan-loaded');
  }
}, true);

document.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.classList.contains('card-scan')) return;

  const fallback = image.dataset.fallbackSrc;
  if (fallback) {
    delete image.dataset.fallbackSrc;
    image.src = fallback;
  } else {
    image.remove();
  }
}, true);

function cardTile(card, index, { owned = false, pocket = false } = {}) {
  const count = owned ? ', ' + card.count + ' owned' : '';
  return `<button type="button" class="card-tile" data-card-index="${index}" data-card-key="${escapeHTML(card.key)}"
    aria-label="${escapeHTML(card.name)}, ${escapeHTML(card.rarity)}, ${finishNames[card.finish]}${count}">
    ${cardFace(card, owned)}
    ${pocket ? '' : `<span class="card-caption">
      <span>${escapeHTML(card.rarity)}</span>${owned ? `<span>×${card.count}</span>` : ''}
    </span>`}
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
  const { primary, fallback } = cardScanSources(card);
  const art = fallback || primary;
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
let setsById = new Map();
let matchingCards = [];
let cardsShown = 0;
let collectionLimit = collectionPageSize;

function setName(id) {
  return setsById.get(id)?.name ?? (id === 'sve' ? 'Basic Energy' : 'Pokémon TCG');
}

function populateFilter(select, cards, field) {
  const selected = select.value;
  const values = [...new Set(cards.map(card => card[field]))].sort(compare);
  select.replaceChildren(select.options[0], ...values.map(value => new Option(value, value)));
  if (selected && !values.includes(selected)) select.add(new Option(selected, selected));
  select.value = selected;
}

function updateCollection(opened) {
  openedPacks = opened;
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
    cardTile(card, start + offset, { owned: true })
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
  const focused = document.activeElement;
  const focusKey = collectionGrid.contains(focused) ? focused.dataset.cardKey : undefined;
  const originKey = collectionGrid.contains(originatingTile) ? originatingTile.dataset.cardKey : undefined;
  collectionGrid.replaceChildren();
  cardsShown = 0;
  appendCollectionPage();
  if (focusKey) (findCardTile(collectionGrid, focusKey) ?? cardSearch).focus({ preventScroll: true });
  if (focused === collectionMore && collectionMore.hidden) cardSearch.focus({ preventScroll: true });
  if (originKey) originatingTile = findCardTile(collectionGrid, originKey) ?? cardSearch;
}

function findCardTile(container, key) {
  return container.querySelector(`[data-card-key="${CSS.escape(key)}"]`);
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
  focusNewResult(appendCollectionPage());
});

collectionGrid.addEventListener('click', (event) => {
  const tile = event.target.closest('.card-tile');
  if (!tile) return;
  const card = matchingCards[Number(tile.dataset.cardIndex)];
  originatingTile = tile;
  showCardDetails(card, card.count);
});

const bindersView = document.querySelector('[data-route="binders"]');
const pocketsPerPage = 9;
let activeBinderKey;
let binderPage = 0;
let binderPageCards = [];
let storageUnavailable = false;
let cataloguePending = true;

function automaticBinders() {
  const groups = new Map();
  for (const card of ownedCards.values()) {
    if (!groups.has(card.setId)) groups.set(card.setId, []);
    groups.get(card.setId).push(card);
  }

  return [...groups].map(([id, cards]) => {
    const set = setsById.get(id);
    const unique = new Set(cards.map(card => card.id)).size;
    return {
      key: 'set-' + id,
      name: setName(id),
      skin: set ? setSkin(id) : 'lilac',
      cards: cards.sort(cardSorts.number),
      description: set?.count ? `${unique} / ${set.count} card numbers` : `${unique} card numbers`,
    };
  }).sort((a, b) => compare(a.name, b.name));
}

function binderCover(binder) {
  const glyph = cardThemes[binder.cards[0]?.type]?.[1] ?? '✦';
  return `<a href="#binders/${encodeURIComponent(binder.key)}" class="binder-cover skin-${binder.skin}">
    <span class="binder-spine" aria-hidden="true"></span>
    <span class="binder-cover-art" aria-hidden="true">${glyph}</span>
    <span class="binder-cover-copy"><strong>${escapeHTML(binder.name)}</strong><span>${binder.description}</span></span>
  </a>`;
}

function customBinders() {
  return [...customRecords.values()].sort((a, b) => compare(a.name, b.name)).map(record => {
    const cards = record.keys.map(key => ownedCards.get(key)).filter(Boolean);
    return {
      record,
      key: record.id,
      name: record.name,
      skin: skins.includes(record.colour) ? record.colour : 'lilac',
      cards,
      description: cards.length + (cards.length === 1 ? ' pocket filled' : ' pockets filled'),
    };
  });
}

function renderBinderShelf(binders, custom) {
  let shelf;
  if (storageUnavailable) {
    shelf = `<div class="empty-state">
      <div class="empty-symbol" aria-hidden="true">✦</div>
      <h2>Binders unavailable</h2><p>This browser needs to allow local storage to save your pulls.</p>
    </div>`;
  } else if (!walletStore || (cataloguePending && ownedCards.size)) {
    shelf = '<p class="collection-loading" role="status">Loading your binders…</p>';
  } else {
    shelf = `
    ${activeBinderKey ? '<p class="binder-missing">That binder isn’t available.</p>' : ''}
    <section class="binder-shelf" aria-labelledby="custom-title">
      <div class="sub-heading"><h2 id="custom-title">Custom binders</h2><p>Mix cards from any set and choose their pockets.</p></div>
      <div class="binder-grid">${custom.map(binderCover).join('')}
        <button type="button" class="binder-new" data-binder-action="new">
          <span class="binder-plus" aria-hidden="true">+</span>Create a binder
        </button>
      </div>
    </section>
    <section class="binder-shelf" aria-labelledby="auto-title">
      <div class="sub-heading"><h2 id="auto-title">By set</h2><p>Automatically filled as you pull cards from each set.</p></div>
      ${binders.length ? `<div class="binder-grid">${binders.map(binderCover).join('')}</div>`
        : '<div class="empty-binders"><p>Open a pack to start its set binder.</p><a class="button" href="#shop">Browse packs</a></div>'}
    </section>`;
  }

  bindersView.innerHTML = `<div class="page-banner skin-gold">
    <div><h1 id="binders-title" tabindex="-1">Your binders</h1><p>Fill the pockets. Make it yours.</p></div>
    ${walletStore ? '<button type="button" class="button button-ink binder-create" data-binder-action="new"><span aria-hidden="true">+</span> New binder</button>' : ''}
  </div>${shelf}`;
}

function pageButton(label, step, disabled) {
  const path = step < 0 ? 'm14 5-7 7 7 7' : 'm10 5 7 7-7 7';
  return `<button type="button" class="button" data-page-step="${step}" aria-label="${label}"${disabled ? ' disabled' : ''}>
    <svg class="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>
  </button>`;
}

function renderBinderPage(binder) {
  const pages = Math.max(1, Math.ceil(binder.cards.length / pocketsPerPage));
  binderPage = Math.max(0, Math.min(pages - 1, binderPage));
  const start = binderPage * pocketsPerPage;
  binderPageCards = binder.cards.slice(start, start + pocketsPerPage);
  const pockets = Array.from({ length: pocketsPerPage }, (_, index) => {
    const card = binderPageCards[index];
    return card ? `<div class="pocket">${cardTile(card, index, { owned: true, pocket: true })}</div>`
      : '<div class="pocket pocket-empty" role="img" aria-label="Empty pocket"><span aria-hidden="true">✧</span></div>';
  });

  bindersView.innerHTML = `
    <div class="binder-back"><a href="#binders">All binders</a></div>
    <div class="page-banner skin-${binder.skin}">
      <div><p class="eyebrow">${binder.record ? 'CUSTOM BINDER' : 'SET BINDER'}</p><h1 id="binders-title" tabindex="-1">${escapeHTML(binder.name)}</h1>
        <p>${binder.description}</p></div>
      ${binder.record ? `<button type="button" class="button button-ink binder-edit" data-binder-action="edit"
        data-binder-id="${escapeHTML(binder.record.id)}">Edit binder</button>` : ''}
    </div>
    <div class="binder-book">
      <div class="binder-rings" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="binder-paper">
        <div class="pockets">${pockets.join('')}</div>
        <div class="pagination">
          ${pageButton('Previous binder page', -1, binderPage === 0)}
          <span role="status" tabindex="-1">Page ${binderPage + 1} of ${pages}</span>
          ${pageButton('Next binder page', 1, binderPage === pages - 1)}
        </div>
      </div>
    </div>`;
}

function renderBinders() {
  const binders = automaticBinders();
  const custom = customBinders();
  const selected = [...binders, ...custom].find(binder => encodeURIComponent(binder.key) === activeBinderKey);
  if (selected && !cataloguePending) renderBinderPage(selected);
  else renderBinderShelf(binders, custom);
}

function refreshBinders() {
  if (bindersView.hidden) return;
  const focused = document.activeElement;
  const restoreFocus = bindersView.contains(focused);
  const restoreOrigin = bindersView.contains(originatingTile);
  renderBinders();

  function replacement(control) {
    if (control.dataset.cardKey) return findCardTile(bindersView, control.dataset.cardKey);
    if (control.matches('a[href]')) {
      return [...bindersView.querySelectorAll('a')].find(link => link.hash === control.hash);
    }
    if (control.dataset.pageStep) {
      return bindersView.querySelector(`[data-page-step="${control.dataset.pageStep}"]:enabled`)
        ?? bindersView.querySelector('.pagination [role="status"]');
    }
    if (control.dataset.binderAction) {
      return bindersView.querySelector(control.classList.contains('binder-new') ? '.binder-new'
        : control.dataset.binderAction === 'edit' ? '.binder-edit' : '.binder-create');
    }
    return null;
  }

  const heading = document.getElementById('binders-title');
  if (restoreFocus) (replacement(focused) ?? heading).focus({ preventScroll: true });
  if (restoreOrigin) originatingTile = replacement(originatingTile) ?? heading;
  if (binderDraft && !binderDraft.trigger.isConnected) {
    binderDraft.trigger = replacement(binderDraft.trigger) ?? heading;
  }
}

bindersView.addEventListener('click', (event) => {
  const editorControl = event.target.closest('[data-binder-action]');
  if (editorControl) {
    const binder = customRecords.get(editorControl.dataset.binderId);
    openBinderEditor(binder, editorControl);
    return;
  }
  const pageControl = event.target.closest('[data-page-step]');
  if (pageControl) {
    binderPage += Number(pageControl.dataset.pageStep);
    renderBinders();
    const next = bindersView.querySelector(`[data-page-step="${pageControl.dataset.pageStep}"]:enabled`);
    (next ?? bindersView.querySelector('.pagination [role="status"]')).focus({ preventScroll: true });
    return;
  }

  const tile = event.target.closest('.pocket .card-tile');
  if (tile) {
    const card = binderPageCards[Number(tile.dataset.cardIndex)];
    originatingTile = tile;
    showCardDetails(card, card.count);
  }
});

window.addEventListener('hashchange', () => {
  if (binderEditor.open && !writingBinder) binderEditor.close();
  if (allowanceDialog.open && !claimingAllowance) allowanceDialog.close();
  if (packDialog.open && !purchasing && !allowanceDialog.open) packDialog.close();
  renderRoute();

  if (movingToDaily) {
    movingToDaily = false;
    focusDailyBoard();
  } else if (!document.querySelector('dialog[open]')) {
    window.scrollTo(0, 0);
    mainContent.querySelector('[data-route]:not([hidden]) h1').focus({ preventScroll: true });
  }
});
const binderEditor = document.getElementById('binder-editor');
const binderEditorTitle = document.getElementById('binder-editor-title');
const binderForm = document.getElementById('binder-form');
const binderEditorError = binderEditor.querySelector('.dialog-error');
const deleteConfirmation = binderEditor.querySelector('.delete-confirmation');
const closeBinderEditor = binderEditor.querySelector('.dialog-close');
const pickerPageSize = 40;
let customRecords = new Map();
let binderDraft;
let writingBinder = false;

function openBinderEditor(binder, trigger) {
  if (!walletStore) return;
  binderDraft = { binder, trigger, selected: new Set(binder?.keys ?? []), limit: pickerPageSize };
  const colour = binder?.colour ?? 'lilac';
  binderEditorTitle.textContent = binder ? 'Edit binder' : 'New binder';
  binderEditorError.textContent = '';
  binderForm.hidden = false;
  deleteConfirmation.hidden = true;
  binderForm.innerHTML = `
    <label class="field-label">Binder name
      <input name="name" maxlength="50" required placeholder="e.g. Favorite pulls" value="${escapeHTML(binder?.name)}">
    </label>
    <fieldset class="colour-field"><legend>Cover colour</legend>
      ${skins.map(skin => `<label class="colour-choice">
        <input type="radio" name="colour" value="${skin}" aria-label="${skin}"${colour === skin ? ' checked' : ''}>
        <span class="skin-${skin}" aria-hidden="true"></span>
      </label>`).join('')}
    </fieldset>
    <div class="picker-header"><h3>Fill the pockets</h3><span id="picker-count" role="status"></span></div>
    ${ownedCards.size ? `<label class="search">
      <span class="search-icon" aria-hidden="true"></span>
      <input id="binder-search" type="search" placeholder="Find an owned card" aria-label="Find an owned card" autocomplete="off">
    </label>` : ''}
    <div id="picker-results" class="picker-results"></div>
    <div class="dialog-actions">
      ${binder ? '<button type="button" class="text-button delete-text">Delete binder</button>' : ''}
      <button type="submit" class="button button-coral">${binder ? 'Save changes' : 'Create binder'}</button>
    </div>`;
  renderBinderPicker();
  binderEditor.showModal();
  binderEditor.scrollTop = 0;
  binderForm.elements.namedItem('name').focus({ preventScroll: true });
}

function updatePickerCount() {
  binderForm.querySelector('#picker-count').textContent = binderDraft.selected.size + ' selected';
}

function renderBinderPicker() {
  const query = searchKey(binderForm.querySelector('#binder-search')?.value ?? '');
  const cards = [...ownedCards.values()].filter(card =>
    searchKey(`${card.name} ${setName(card.setId)} ${card.type} ${card.rarity}`).includes(query)
  ).sort(cardSorts.name);
  const shown = cards.slice(0, binderDraft.limit);
  updatePickerCount();
  binderForm.querySelector('#picker-results').innerHTML = shown.length ? `
    <ul class="picker-list">${shown.map(card => `<li><label class="pick-card">
      <input type="checkbox" value="${escapeHTML(card.key)}"${binderDraft.selected.has(card.key) ? ' checked' : ''}>
      <span><strong>${escapeHTML(card.name)}</strong><small>${escapeHTML(setName(card.setId))} · #${escapeHTML(card.number)} · ${finishNames[card.finish]}</small></span>
    </label></li>`).join('')}</ul>
    ${shown.length < cards.length ? '<button type="button" class="button picker-more">Show more cards</button>' : ''}`
    : `<p class="quiet">${ownedCards.size ? 'No cards match that search.' : 'Open a pack to find cards for your binder.'}</p>`;
}

binderForm.addEventListener('input', (event) => {
  if (event.target.id !== 'binder-search') return;
  binderDraft.limit = pickerPageSize;
  renderBinderPicker();
});

binderForm.addEventListener('change', (event) => {
  const checkbox = event.target;
  if (!checkbox.matches('.pick-card input')) return;
  if (checkbox.checked) binderDraft.selected.add(checkbox.value);
  else binderDraft.selected.delete(checkbox.value);
  updatePickerCount();
});

binderForm.addEventListener('click', (event) => {
  if (event.target.closest('.picker-more')) {
    const previous = binderDraft.limit;
    binderDraft.limit += pickerPageSize;
    renderBinderPicker();
    focusNewResult(binderForm.querySelectorAll('.pick-card input')[previous]);
  }
  if (event.target.closest('.delete-text')) {
    binderEditorTitle.textContent = 'Delete binder?';
    binderEditorError.textContent = '';
    binderForm.hidden = true;
    deleteConfirmation.hidden = false;
    deleteConfirmation.querySelector('p').textContent = binderDraft.binder.name;
    deleteConfirmation.querySelector('.cancel-delete').focus();
  }
});

deleteConfirmation.querySelector('.cancel-delete').addEventListener('click', () => {
  binderEditorTitle.textContent = 'Edit binder';
  binderEditorError.textContent = '';
  deleteConfirmation.hidden = true;
  binderForm.hidden = false;
  binderForm.querySelector('.delete-text').focus();
});

function requireCurrentRevision(binder, current) {
  if (binder && (!current || current.revision !== binder.revision)) {
    const error = new Error(current
      ? 'This binder changed in another tab. Close and reopen it to edit the latest version.'
      : 'This binder was deleted in another tab. Close this draft and choose New binder to start again.');
    error.code = 'stale-binder';
    throw error;
  }
}

function setBinderWriting(pending) {
  writingBinder = pending;
  binderEditor.setAttribute('aria-busy', String(pending));
  for (const control of binderEditor.querySelectorAll('button, input')) control.disabled = pending;
}

async function saveBinder(id, update, message) {
  if (writingBinder) return;
  setBinderWriting(true);
  binderEditorError.textContent = '';

  let next;
  try {
    if (!walletStore && !await refreshSavedState()) throw new Error('Storage unavailable');
    next = await walletStore.writeBinder(id, update);
  } catch (error) {
    if (error.code === 'stale-binder') {
      binderEditorError.textContent = error.message;
      await refreshSavedState();
    } else {
      binderEditorError.textContent = 'Couldn’t save this binder change. Please try again.';
      console.warn('Could not write binder.', error);
      recoverWriteConnection(error);
    }
    setBinderWriting(false);
    binderEditorTitle.focus({ preventScroll: true });
    return;
  }

  setBinderWriting(false);
  if (next) customRecords.set(id, next);
  else customRecords.delete(id);
  saveCommitted();
  binderDraft = null;
  binderEditor.close();
  location.hash = next ? 'binders/' + encodeURIComponent(id) : 'binders';
  renderRoute();
  document.getElementById('binders-title').focus();
  showWalletStatus(message);
}

binderForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = new FormData(binderForm);
  const name = String(form.get('name') ?? '').trim();
  if (!name || name.length > 50) {
    binderEditorError.textContent = name ? 'Use 50 characters or fewer.' : 'Give your binder a name first.';
    binderForm.elements.namedItem('name').focus();
    return;
  }

  const { binder, selected } = binderDraft;
  const id = binder?.id ?? 'custom-' + Array.from(crypto.getRandomValues(new Uint32Array(3)),
    value => value.toString(36)).join('-');
  const colour = skins.includes(form.get('colour')) ? form.get('colour') : 'lilac';
  const keys = [...selected];
  saveBinder(id, (current) => {
    requireCurrentRevision(binder, current);
    return { id, name, colour, keys, revision: (current?.revision ?? 0) + 1 };
  }, binder ? 'Binder updated.' : 'Binder created.');
});

deleteConfirmation.querySelector('.confirm-delete').addEventListener('click', () => {
  const { binder } = binderDraft;
  saveBinder(binder.id, (current) => {
    requireCurrentRevision(binder, current);
    return null;
  }, 'Binder deleted.');
});

closeBinderEditor.addEventListener('click', () => binderEditor.close());
binderEditor.addEventListener('cancel', (event) => {
  if (writingBinder || !deleteConfirmation.hidden) event.preventDefault();
  if (!writingBinder && !deleteConfirmation.hidden) {
    deleteConfirmation.querySelector('.cancel-delete').click();
  }
});
binderEditor.addEventListener('close', () => {
  if (binderEditor.open) return;
  const draft = binderDraft;
  binderDraft = null;
  if (draft?.trigger.isConnected) draft.trigger.focus({ preventScroll: true });
});

const storageNotice = document.querySelector('.storage-notice');
const retryStorage = storageNotice.querySelector('button');
let storageConnection;
let snapshotVersion = 0;
let hasConfirmedSave = false;
let openedPacks = 0;
let saveChannel;

try {
  saveChannel = new BroadcastChannel('rip-and-tuck:updates');
  saveChannel.addEventListener('message', (event) => {
    if (event.data === 'changed') void refreshSavedState();
  });
} catch {
  // Visibility changes still trigger a read where BroadcastChannel is unavailable.
}

function notifySave() {
  try {
    saveChannel?.postMessage('changed');
  } catch (error) {
    console.warn('Could not notify other tabs of the save.', error);
  }
}

function saveCommitted() {
  notifySave();
  void refreshSavedState();
}

function recoverWriteConnection(error) {
  if (error.name !== 'InvalidStateError') return;
  storageConnection = undefined;
  void refreshSavedState();
}

function recordsChanged(records, previous, key) {
  return records.length !== previous.size ||
    records.some(record => JSON.stringify(record) !== JSON.stringify(previous.get(record[key])));
}

function warnIfDraftChanged() {
  const binder = binderDraft?.binder;
  if (!binder || writingBinder) return;
  try {
    requireCurrentRevision(binder, customRecords.get(binder.id));
  } catch (error) {
    binderEditorError.textContent = error.message;
  }
}

async function refreshSavedState() {
  const version = ++snapshotVersion;
  let store;
  let snapshot;

  try {
    storageConnection ??= createStore().then(async (store) => {
      const { awarded } = await store.grantStarterBonus();
      if (awarded) notifySave();
      return store;
    }).catch((error) => {
      storageConnection = undefined;
      throw error;
    });
    store = await storageConnection;
    snapshot = await store.snapshot();
  } catch (error) {
    if (version !== snapshotVersion) return;
    if (error.name === 'InvalidStateError') {
      storageConnection = undefined;
      walletStore = undefined;
      renderAllowance();
      openPackButton.disabled = true;
    }

    if (!hasConfirmedSave) {
      headerBalance.textContent = '–';
      headerBalance.title = 'Saved play balance unavailable';
      collectionLoading.hidden = true;
      collectionView.querySelector('.collection-unavailable').hidden = false;
      storageUnavailable = true;
      refreshBinders();
    }

    storageNotice.querySelector('p').textContent = hasConfirmedSave
      ? 'Couldn’t refresh your save. Showing the last confirmed data.'
      : 'Couldn’t read your browser save. You can still browse packs.';
    storageNotice.hidden = false;
    console.warn('Could not read browser-local storage.', error);
    return;
  }

  if (version !== snapshotVersion) return snapshot;
  const { wallet, cards, binders } = snapshot;
  const firstSave = !hasConfirmedSave;
  const cardsChanged = recordsChanged(cards, ownedCards, 'key');
  const bindersChanged = recordsChanged(binders, customRecords, 'id');
  if (cardsChanged) ownedCards = new Map(cards.map(card => [card.key, card]));
  if (bindersChanged) customRecords = new Map(binders.map(binder => [binder.id, binder]));
  const storageRecovered = !walletStore;
  walletStore = store;
  hasConfirmedSave = true;
  storageUnavailable = false;
  storageNotice.hidden = true;
  headerBalance.removeAttribute('title');
  collectionView.querySelector('.collection-unavailable').hidden = true;
  renderWallet(wallet);
  openPackButton.disabled = purchasing;
  if (firstSave || cardsChanged || wallet.opened !== openedPacks) updateCollection(wallet.opened);
  if (firstSave || storageRecovered || cardsChanged || bindersChanged) refreshBinders();
  if (bindersChanged) warnIfDraftChanged();
  return snapshot;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refreshSavedState();
});

retryStorage.addEventListener('click', async () => {
  retryStorage.disabled = true;
  await refreshSavedState();
  retryStorage.disabled = false;
  if (storageNotice.hidden && !document.querySelector('dialog[open]')) {
    const heading = document.querySelector('[data-route]:not([hidden]) h1');
    heading.tabIndex = -1;
    heading.focus();
  } else if (!storageNotice.hidden) {
    retryStorage.focus();
  }
});

const aboutTrigger = document.querySelector('.about-trigger');
const aboutDialog = document.getElementById('about-dialog');

aboutTrigger.addEventListener('click', () => {
  document.getElementById('about-allowance').textContent =
    `Start with ${formatPrice(starterBonus)} and claim ${formatPrice(dailyAllowance)} each local day in Daily pulls.`;
  document.getElementById('about-price-example').textContent =
    `For example, a 2020 pack costs ${formatPrice(boosterPrice({ year: 2020 }))} in ${pricingYear}.`;
  aboutDialog.showModal();
  aboutDialog.scrollTop = 0;
  document.getElementById('about-title').focus({ preventScroll: true });
});

aboutDialog.querySelector('.dialog-close').addEventListener('click', () => aboutDialog.close());
aboutDialog.addEventListener('close', () => aboutTrigger.focus({ preventScroll: true }));

renderRoute();
renderAllowance();
setInterval(renderAllowance, 1000);
loadCatalogue();
refreshSavedState();
