export const basePrice = 700;
export const priceStep = 70;

export function priceFor(set, currentYear = new Date().getFullYear()) {
  return basePrice + Math.max(0, currentYear - set.year) * priceStep;
}

export function packSize(set) {
  return set.packSize ?? Number(set.profile.match(/\d+$/)?.[0] ?? 10);
}

export function hasBonusEnergy(set) {
  return ['legacy10', 'modern10', 'paldean10', 'zenith10', 'anniversary5'].includes(set.profile);
}

export function simulateEnergy(set, energy, random = Math.random) {
  const card = energy[Math.floor(random() * energy.length)];
  const finish = set.profile === 'anniversary5' ? 'holo' : 'regular';
  return { ...card, finish, key: card.id + ':' + finish, setId: 'sve' };
}

const equals = (card, rarity) => card.rarity.toLowerCase() === rarity;
const basicEnergy = (card) => card.basicEnergy === true || (
  card.category === 'Energy' &&
  !card.subset &&
  /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy$/i.test(card.name)
);
const isFoil = (card) => /holo|illustration|shiny|shining|ultra|hyper|secret|rainbow|double rare|ace spec|special art|amazing|pikachu rare|black white rare|radiant|prism star|break|rare ace|rare prime|legend|rare ex|mega attack|rgb rare|futuristic rare/i.test(card.rarity);

export function simulatePack(set, cards, random = Math.random) {
  if (!cards.length) throw new Error('This pack has no available cards.');
  const main = cards.filter((card) => !card.subset);
  const energy = main.filter(basicEnergy);
  const dedicatedEnergy = set.id === 'base1' && energy.length > 0;
  const common = main.filter((card) => (
    (equals(card, 'common') || equals(card, 'unmarked')) && (!dedicatedEnergy || !basicEnergy(card))
  ));
  const uncommon = main.filter((card) => equals(card, 'uncommon'));
  const regular = main.filter((card) => !basicEnergy(card) && /^(common|uncommon|rare|rare holo|holo rare)$/i.test(card.rarity));
  const rare = main.filter((card) => equals(card, 'rare'));
  const foil = main.filter((card) => /^(rare holo|holo rare)$/i.test(card.rarity));
  const premium = main.filter((card) => isFoil(card) && !foil.includes(card));
  const standard = main.length ? main : cards;
  const pulls = [];

  function draw(pool, requestedFinish) {
    const finishFor = (card) => requestedFinish ?? (isFoil(card) ? 'holo' : 'regular');
    const eligible = pool.length ? pool : standard;
    const unused = eligible.filter((card) => !pulls.some((pull) => pull.key === card.id + ':' + finishFor(card)));
    const candidates = unused.length ? unused : eligible;
    const card = candidates[Math.floor(random() * candidates.length)];
    const finish = finishFor(card);
    pulls.push({ ...card, finish, key: card.id + ':' + finish, setId: set.id });
  }

  function drawSlots(total, pool, finish) {
    for (let slot = 0; slot < total; slot++) draw(pool, finish);
  }

  function rareSlot(premiumChance, holoChance, hitPool = premium, guaranteedHolo = false) {
    if (hitPool.length && random() < premiumChance) draw(hitPool, 'holo');
    else if (foil.length && random() < holoChance) draw(foil, 'holo');
    else {
      const fallback = rare.length ? rare : foil.length ? foil : uncommon;
      draw(fallback, guaranteedHolo ? 'holo' : undefined);
    }
  }

  const atlas = set.profile;
  const size = packSize(set);
  if (atlas === 'anniversary5') {
    drawSlots(3, standard.filter((card) => !equals(card, 'pikachu rare')), 'holo');
    if (random() < 0.30 && cards.some((card) => card.subset)) {
      draw(cards.filter((card) => card.subset), 'holo');
    } else {
      draw(standard.filter((card) => !equals(card, 'pikachu rare')), 'holo');
    }
    draw(standard.filter((card) => equals(card, 'pikachu rare')), 'holo');
  } else if (atlas === 'celebrations4') {
    drawSlots(3, standard, 'holo');
    const inserts = cards.filter((card) => card.subset);
    draw(inserts.length && random() < 0.34 ? inserts : standard, 'holo');
  } else if (/^partner[1-3]$/.test(set.id) && standard.length === 9) {
    const byNumber = standard.slice().sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));
    const start = Math.floor(random() * 3) * 3;
    for (const card of byNumber.slice(start, start + 3)) draw([card], 'holo');
  } else if (atlas === 'pop2' || atlas.startsWith('mini')) {
    const miniPool = standard.filter((card) => !card.subset);
    drawSlots(size, miniPool);
  } else if (atlas.startsWith('vintage') || atlas === 'legendary11') {
    const energySlots = dedicatedEnergy ? 2 : 0;
    const reverseSlots = set.id === 'base6' || atlas === 'legendary11' ? 1 : 0;
    drawSlots(size - 4 - energySlots - reverseSlots, common);
    drawSlots(3, uncommon);
    drawSlots(energySlots, energy);
    if (reverseSlots) draw(regular, 'reverse');
    rareSlot(0.035, 0.33);
  } else if (atlas.startsWith('classic') || atlas.startsWith('standard') || atlas.startsWith('legacy') || atlas === 'zenith10') {
    const gallery = cards.filter((card) => card.subset && /gallery|shiny|radiant|vault/i.test(card.subset));
    drawSlots(5, common);
    drawSlots(size - 7, uncommon);
    if (gallery.length && random() < (atlas === 'zenith10' ? 0.26 : 0.12)) draw(gallery, 'holo');
    else draw(regular, 'reverse');
    rareSlot(atlas === 'zenith10' ? 0.22 : 0.13, 0.33);
  } else {
    drawSlots(size - 6, common);
    drawSlots(3, uncommon);
    const shiny = standard.filter((card) => equals(card, 'shiny rare'));
    const illustration = standard.filter((card) => equals(card, 'illustration rare'));
    const insert = atlas === 'paldean10' ? shiny : illustration;
    if (insert.length && random() < (atlas === 'paldean10' ? 0.28 : 0.09)) draw(insert, 'holo');
    else draw(regular, 'reverse');
    if (illustration.length && atlas === 'paldean10' && random() < 0.045) draw(illustration, 'holo');
    else draw(regular, 'reverse');
    const hits = premium.filter((card) => !insert.includes(card) && !illustration.includes(card));
    const highestHits = hits.filter((card) => /special illustration|hyper|black white/i.test(card.rarity));
    if (highestHits.length && random() < 0.025) draw(highestHits, 'holo');
    else rareSlot(0.20, 1, hits.filter((card) => !highestHits.includes(card)), true);
  }
  return pulls;
}
