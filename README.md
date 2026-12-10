# RIP AND SLEEVE

RIP AND SLEEVE is an unofficial Pokémon booster simulator for desktop and mobile. Browse and filter 159 English booster pools, claim fictional play funds, open packs, and reveal your pulls one at a time or all at once. Search your collection, browse automatic nine-pocket set binders, and create custom binders from your owned cards.

https://ripnsleeve.vercel.app/

## Screenshots

![Desktop pack shop with the illustrated hero, claimed allowance, quest progress, and a $25 Stage 2 reward](docs/screenshots/daily-pulls/01-pack-shop.png)

*Pack shop. Daily pulls shows an earned Stage 2 reward and progress toward the other quests.*

![Paldean Fates reveal dialog showing a decoded Pineco card scan beside the next face-down card](docs/screenshots/daily-pulls/02-pack-reveal.png)

*Pack reveal. The first pull is visible, with Flip card and Reveal all still available.*

![Collection grid showing real card scans from a Paldean Fates pack, including its bonus Energy card](docs/screenshots/daily-pulls/03-collection.png)

*Collection. The opened pack and its bonus Energy are saved with their owned quantities.*

![Paldean Fates set binder with nine decoded card scans and page controls](docs/screenshots/daily-pulls/04-binder.png)

*Set binder. The first nine pockets show owned scans in collector-number order.*

![Mobile Daily pulls board with a completed Stage 2 quest, progress bars, and fixed bottom navigation](docs/screenshots/daily-pulls/05-mobile.png)

*Mobile Daily pulls. The allowance and quests stack above the shelf, with navigation within reach.*

## Run locally

Run this command from the repository root.

```bash
python3 -m http.server 8001 --bind 127.0.0.1
```

Open [RIP AND SLEEVE on port 8001](http://127.0.0.1:8001/). Press **Control+C** to stop the server. The static site uses HTML, CSS, JavaScript modules, and bundled JSON. It runs directly over HTTP with its bundled fonts and artwork.

## Play funds, packs, and saves

- A fresh save starts with $500 in fictional play funds. Existing saves receive the $500 starter bonus once and keep their balance, pulls, and binders.
- Open **Daily pulls** to claim $100 once per local calendar day. The first claim is available on day one. Your wallet balance carries forward, and any unclaimed allowance expires at local midnight.
- Each local day also has three quests that pay $15, $25, and $35 automatically as you open packs and pull matching cards. The allowance and all three quests earn up to $175 per day. Progress resets at local midnight, and earned rewards stay in your wallet. Stage 2 and Legendary quests include examples of matching sets. Mythical Pokémon have a separate classification. Full Art is outside the rotation until it has a verified printing tag.
- If you’re short on play funds, the pack dialog offers the daily claim or shows when it resets. After claiming enough, confirm the purchase on the selected pack.
- A pack costs $7.00 plus $0.70 for each year since its English release. Current-year and future-dated releases cost $7.00. In 2026, a 2020 pack costs $11.20 and 1999 Base Set costs $25.90.
- Booster recipes use era-specific slots and estimated pull rates. Supported boosters include a Basic Energy pull outside the advertised count. Card details link to the original scan when available.
- Each owned finish has its own quantity. Set binders count a card ID once toward completion. Custom binders use the selected order.
- IndexedDB saves the wallet, collection, and custom binders for the current browser profile and origin. Tabs at the same origin share the save. A different protocol, host, port, browser profile, or device uses a separate save. Clearing this site's browser data removes its save.

## Catalogue and sources

The bundled snapshot covers 159 English physical booster pools from Base Set in January 1999 through Mega Evolution—Delta Reign in November 2026. It includes main and special expansions, POP Series, Play! Pokémon Prize Packs, and selected promotional packs. The catalogue index lists each set, and separate JSON files hold its card pool and the shared Basic Energy pool. [Full scope and source credits](data/SOURCES.txt)

### Rebuild the catalogue

1. Download and extract the Pokémon TCG Data snapshot pinned in the [source credits](data/SOURCES.txt).
2. Pass the extracted snapshot directory to the builder from the repository root. The builder reads `tools/booster-supplements.json` and writes the index and pools into `data/` by default.

```bash
python3 tools/build_catalog.py /path/to/extracted/pokemon-tcg-data
```

Use `--output /path/to/output` to write the generated files elsewhere. To regenerate the offline quest tags after rebuilding the bundled pools, download the pinned PokéAPI species CSV listed in the source credits and run:

```bash
python3 tools/build_quest_tags.py /path/to/extracted/pokemon-tcg-data /path/to/pokemon_species.csv
```

## GitHub Pages

After review and push, set the repository's Pages source to **Deploy from a branch**, then select **main** and **/ (root)**. The root `.nojekyll` file serves the static files directly, and relative URLs work under `/rip-and-sleeve/`. [GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

Pokémon names and marks belong to their respective owners.
