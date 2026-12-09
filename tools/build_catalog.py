import argparse
from collections import Counter
from pathlib import Path
import json
import re

project = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description='Build the English booster catalog from a Pokémon TCG Data snapshot.')
parser.add_argument('source', type=Path, help='Unpacked Pokémon TCG Data directory')
parser.add_argument('--output', type=Path, default=project / 'data', help='Destination card catalog directory')
args = parser.parse_args()
source = args.source
source_cards = source / 'cards' / 'en'
output = args.output
output.mkdir(parents=True, exist_ok=True)

series_profiles = {
    'Base': 'vintage11', 'Gym': 'vintage11', 'Neo': 'vintage11',
    'E-Card': 'classic9', 'EX': 'classic9',
    'Diamond & Pearl': 'standard10', 'Platinum': 'standard10',
    'HeartGold & SoulSilver': 'standard10', 'Black & White': 'standard10', 'XY': 'standard10',
    'Sun & Moon': 'legacy10', 'Sword & Shield': 'legacy10',
    'Scarlet & Violet': 'modern10', 'Mega Evolution': 'modern10',
    'POP': 'pop2',
}
exceptions = {
    'dv1': 'mini5', 'dc1': 'mini7', 'det1': 'mini4', 'cel25': 'celebrations4',
    'swsh12pt5': 'zenith10', 'sv4pt5': 'paldean10', 'me55': 'anniversary5',
    'mcd21': 'mini4', 'mcd22': 'mini4', 'base6': 'legendary11',
}
subset_sets = {
    'sm115': [('sma', 'Shiny Vault')],
    'swsh45': [('swsh45sv', 'Shiny Vault')],
    'swsh9': [('swsh9tg', 'Trainer Gallery')],
    'swsh10': [('swsh10tg', 'Trainer Gallery')],
    'swsh11': [('swsh11tg', 'Trainer Gallery')],
    'swsh12': [('swsh12tg', 'Trainer Gallery')],
    'swsh12pt5': [('swsh12pt5gg', 'Galarian Gallery')],
    'cel25': [('cel25c', 'Classic Collection')],
    'me55': [('me55c', 'Classic Collection')],
}
exclude = {
    'basep', 'si1', 'bp', 'np', 'tk1a', 'tk1b', 'tk2a', 'tk2b', 'dpp',
    'ru1', 'hsp', 'bwp', 'xyp', 'xy0', 'smp', 'swshp', 'fut20', 'svp', 'sve',
    *(nested for group in subset_sets.values() for nested, _ in group),
}
# Alternate prints from ancillary products, rather than their regular expansion boosters.
non_booster_alternates = {'xy7-75a', 'sm10-182a', 'sm10-182b', 'sm10-189a', 'sm10-195a',
                          'sm11-79a', 'sm11-191a', 'sm11-206a', 'g1-28a', 'g1-73a'}
label_overrides = {'base1': 'Base Set', 'swsh12pt5': 'Crown Zenith', 'sv3pt5': '151'}


def read_json(path):
    return json.loads(path.read_text())


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')


def normalize_card(card, subset=None):
    category = {'Pokémon': 'Pokemon', 'Trainer': 'Trainer', 'Energy': 'Energy'}[card['supertype']]
    number = card['number']
    card_type = (card.get('types') or [category])[0]
    rarity = card.get('rarity') or 'Unmarked'
    if rarity == 'MEGA_ATTACK_RARE':
        rarity = 'Mega Attack Rare'
    if card['id'] in {'me55-R', 'me55-G', 'me55-B'}:
        rarity = 'RGB Rare'
    result = {'id': card['id'], 'name': card['name'], 'number': number,
              'type': card_type, 'rarity': rarity, 'category': category}
    images = card.get('images', {})
    art = images.get('large') or images.get('small')
    if art:
        result['art'] = art
    if subset:
        result['subset'] = subset
    elif number.startswith('RC'):
        result['subset'] = 'Radiant Collection'
    return result


def get_cards(set_id, subset=None):
    return [normalize_card(card, subset) for card in read_json(source_cards / f'{set_id}.json')
            if card['id'] not in non_booster_alternates]


catalog = []
all_card_ids = set()


def add_set(set_id, name, series, release_date, profile, cards):
    iso_date = release_date.replace('/', '-')
    if not cards:
        raise ValueError(f'No cards for {set_id}')
    for card in cards:
        if card['id'] in all_card_ids:
            raise ValueError(f'Duplicate card ID {card["id"]}')
        all_card_ids.add(card['id'])
    write_json(output / f'{set_id}.json', cards)
    catalog.append({'id': set_id, 'name': name, 'series': series, 'year': int(iso_date[:4]),
                    'releaseDate': iso_date, 'count': len(cards), 'profile': profile})


for row in read_json(source / 'sets/en.json'):
    set_id = row['id']
    if set_id in exclude:
        continue
    series = row['series']
    profile = exceptions.get(set_id) or series_profiles.get(series)
    if profile is None:
        continue
    cards = get_cards(set_id)
    for subset_set, label in subset_sets.get(set_id, []):
        cards.extend(get_cards(subset_set, label))
    if set_id.startswith('mcd'):
        series = "McDonald's Collection"
    elif set_id == 'cel25':
        series = 'Sword & Shield'
    add_set(set_id, label_overrides.get(set_id, row['name']), series, row['releaseDate'], profile, cards)

extras = project / 'tools' / 'booster-supplements.json'
if extras.exists():
    for extra in read_json(extras):
        add_set(extra['id'], extra['name'], extra['series'], extra['releaseDate'], extra['profile'], extra['cards'])

catalog.sort(key=lambda entry: entry['releaseDate'], reverse=True)
write_json(output / 'catalog.json', catalog)
write_json(output / 'energy.json', get_cards('sve')[:8])
print(f'{len(catalog)} booster sets, {len(all_card_ids)} cards, from {catalog[-1]["releaseDate"]} to {catalog[0]["releaseDate"]}')
print(Counter(row['profile'] for row in catalog))
