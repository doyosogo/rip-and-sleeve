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

const equals = (card, rarity) => card.rarity.toLowerCase() === rarity;
const basicEnergy = (card) => card.basicEnergy === true || (
  card.category === 'Energy' &&
  !card.subset &&
  /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy$/i.test(card.name)
);
const isFoil = (card) => /holo|illustration|shiny|shining|ultra|hyper|secret|rainbow|double rare|ace spec|special art|amazing|pikachu rare|black white rare|radiant|prism star|break|rare ace|rare prime|legend|rare ex|mega attack|rgb rare|futuristic rare/i.test(card.rarity);

export function simulatePack(set, cards, random = Math.random) {
  if (!cards.length) throw new Error('This pack has no available cards.');

  const profile = set.profile;
  if (!['vintage11', 'legendary11', 'classic9'].includes(profile)) {
    throw new RangeError(`Unsupported pack profile: ${profile}`);
  }

  const size = packSize(set);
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

  function rareSlot(premiumChance, holoChance) {
    if (premium.length && random() < premiumChance) draw(premium, 'holo');
    else if (foil.length && random() < holoChance) draw(foil, 'holo');
    else {
      const fallback = rare.length ? rare : foil.length ? foil : uncommon;
      draw(fallback);
    }
  }

  if (profile === 'vintage11' || profile === 'legendary11') {
    const energySlots = dedicatedEnergy ? 2 : 0;
    const reverseSlots = set.id === 'base6' || profile === 'legendary11' ? 1 : 0;
    drawSlots(size - 4 - energySlots - reverseSlots, common);
    drawSlots(3, uncommon);
    drawSlots(energySlots, energy);
    if (reverseSlots) draw(regular, 'reverse');
    rareSlot(0.035, 0.33);
  } else {
    const gallery = cards.filter((card) => card.subset && /gallery|shiny|radiant|vault/i.test(card.subset));
    drawSlots(5, common);
    drawSlots(size - 7, uncommon);
    if (gallery.length && random() < 0.12) draw(gallery, 'holo');
    else draw(regular, 'reverse');
    rareSlot(0.13, 0.33);
  }
  return pulls;
}
