import { questTags } from './data/quest-tags.js';

const openBoosters = { id: 'boosters', title: 'Open 2 boosters', target: 2, reward: 1500 };

const rarityQuests = [
  { id: 'rare', title: 'Pull a Rare or better', target: 1, reward: 2500,
    matches: card => /\brare\b|^legend$|^classic collection$/i.test(card.rarity) },
  { id: 'reverse', title: 'Pull 2 Reverse Foils', target: 2, reward: 2500,
    matches: card => card.finish === 'reverse' },
];

const typeQuests = ['Fire', 'Water', 'Grass', 'Psychic', 'Lightning', 'Fighting'].map(type => ({
  id: type.toLowerCase(),
  title: `Pull 5 ${type} Pokémon`,
  target: 5,
  reward: 3500,
  matches: card => card.category === 'Pokemon' && card.type === type,
}));

function taggedQuest(id, title, reward) {
  const { ids, sets } = questTags[id];
  const matches = new Set(ids);
  return { id, title, target: 1, reward, hintSets: sets.slice(0, 3),
    matches: card => matches.has(card.id) };
}

const stage2Quest = taggedQuest('stage2', 'Pull a Stage 2 Pokémon', 2500);
const legendaryQuest = taggedQuest('legendary', 'Pull a Legendary Pokémon', 3500);

// Keep existing assignments through December 10, then add the advanced rotation.
const advancedStart = Date.UTC(2026, 11, 11) / 86400000;

// UTC is only used to number local calendar dates, including days around DST.
export function questsForDay(day) {
  const [year, month, date] = day.split('-').map(Number);
  const index = Date.UTC(year, month - 1, date) / 86400000;
  const rarity = rarityQuests[index % rarityQuests.length];
  const type = typeQuests[index % typeQuests.length];
  const daysSinceStart = index - advancedStart;
  if (daysSinceStart < 0) return [openBoosters, rarity, type];
  const turn = daysSinceStart % 4;
  return [openBoosters, turn === 0 ? stage2Quest : rarity, turn === 1 ? legendaryQuest : type];
}

export function advanceQuests(day, previous, pulls) {
  const progress = { ...previous };
  let reward = 0;
  for (const quest of questsForDay(day)) {
    const before = progress[quest.id] ?? 0;
    const count = quest.matches ? pulls.filter(quest.matches).length : 1;
    progress[quest.id] = Math.min(quest.target, before + count);
    if (before < quest.target && progress[quest.id] === quest.target) reward += quest.reward;
  }
  return { progress, reward };
}
