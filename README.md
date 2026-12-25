# tidebound-isles

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/Syysean/tidebound-isles/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/Syysean/tidebound-isles/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

Tidebound Isles is a golden-hour, low-poly open-world sailing game with real density: **5 islands, 14 named landmarks, 9 voyages, 10 islanders, 8 tide pearls, 4 postcard viewpoints and a rival-boat race**. Take the tiller of a small boat, wake five sleeping islands, light three lighthouses, deliver a letter, ring a sunken bell, tow a castaway home, and race the last light through ten floating rings. Everything — terrain, landmarks, boat, captain, townsfolk, water, sky, chart and chimes — is generated procedurally and runs offline in a desktop browser.

## Run it

```sh
node serve.ts
```

Open http://localhost:8080 in a modern desktop browser. You can also open `game/index.html` directly from disk — all scripts are plain classic scripts and nothing is fetched from the network.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Sail and steer |
| `Shift` | Wind boost (hold, drains the gold boost bar) |
| `E` | Interact / talk: collect, light, dive, photograph, ring, race, speak |
| `Tab` | Switch the tracked voyage / course |
| `M` | Open or fold the fullscreen sea chart |
| `Esc` | Pause / close the chart / close a dialogue |
| Mouse drag · wheel | Orbit the camera · zoom |

## The nine voyages

1. **The Postmaster's Letter** — collect the sealed letter at the Lantern Cay dock, deliver it to the blue mailbox at Windmill Rise.
2. **Kindle the Coast** — light Grand Lighthouse, Westwatch Light and Cormorant Light.
3. **Regatta at Sunset** — start at the gold regatta gate, fly through all 10 floating rings in 65 seconds.
4. **Chart the Five Isles** — sail close to all five islands.
5. **The Sunken Bell** — ring the old bronze bell on the eastern shoal.
6. **Pearls of the Tide** — dive for all 8 tide pearls hidden along the lanes and coves.
7. **The Castaway's Signal** — talk to Finn on Emberpeak's dock, then tow his dinghy home to Lantern Cay.
8. **The Rival's Wake** — beat Captain Vex's Nightjar from Windmill Rise to the Lantern Cay dock.
9. **Postcards from the Archipelago** — sail into four golden viewpoints and photograph their landmarks.

Alongside the voyages there are **14 named landmarks**, each with a numbered pin and name in the chart's Landmark Register, plus a discovery toast and a Landmarks counter when sailed near: Grand Lighthouse, Highfield Mill, Westwatch Light, Cinder Crown, Tidecaller Shrine, The Broken Meridian, Cormorant Light, The Harbor Cranes, Moonwake Watchtower, The Saltgate Arch, The Whalebone Gate, The Sunken Bell, The Crystal Grotto and The Tidewatchers.

**Ten named townsfolk** stand at the harbours and landmarks and talk with `E`: Maren the Postmistress, Tomas the Harbor Master, Isolde the Lighthouse Keeper, Rowan the Windmill Elder, Brann the Westwatch Keeper, Vex the Rival Captain, Sora the Pearl Diver, Odo the Bell Hermit, Finn the Castaway Sailor and Meg the Wreck Salvager. Some are tied directly to voyages. The HUD also carries a Tide Pearls counter (8), a Townsfolk Met counter (10), a Landmarks counter (14) and the nine-entry Voyage Log.

The five islands are Lantern Cay, Windmill Rise, Emberpeak, Shrine of Tides and Wreckers' Rest. A brass minimap sits top-right; `M` opens the full parchment chart, with its legend, numbered landmark register, voyage tally and compass rose. The world is built from a fixed seed (20261225) so every run is identical. Water is live: the wake and bow foam follow boat speed and heading, wave phase and swell vary across the archipelago (calmer near shore, swell in open water), and sun sparkle responds to view angle.

## Screenshot notes

`screenshots/originals-1920x1080/` holds the four round-2 1920×1080 gameplay captures taken with headless Chrome against the running game (never composited or retouched). The four matching top-level files are the same frames scaled to 1280×720 and kept under 256 KiB, because make.fun's dossier gate caps screenshots at a 1280-long side; `main.ts` copies those top-level files into its output.

1. `01-archipelago-hero.jpg` — the cover: Lantern Cay, Grand Lighthouse, harbor cranes, townsfolk and the 9-entry Voyage Log in the HUD.
2. `02-landmark-closeup.jpg` — a new round-2 landmark up close with its boat and HUD counters.
3. `03-townsfolk-dialogue.jpg` — quest/NPC interaction: a named townsfolk dialogue box, voyage log and live counters.
4. `04-landmark-chart.jpg` — the fullscreen Chart of the Tidebound Isles with its 14 numbered landmark register.

The top-level files are the dossier-gate-sized copies; the full-resolution masters stay alongside them in `screenshots/originals-1920x1080/`.

## Repository layout

- `game/` — the playable static site: `index.html`, `style.css`, `src/math.js`, `src/gl.js`, `src/models.js`, `src/world.js`, `src/map.js`, `src/audio.js`, `src/game.js`.
- `screenshots/` — four gate-sized 1280×720 copies, plus `originals-1920x1080/` with the four 1920×1080 masters.
- `main.ts` — Node 22 grader entrypoint: copies `game/` and the top-level screenshots to `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` with the kit's `buildDossier` from `vendor/makefun-game.ts`.
- `vendor/makefun-game.ts` — the kit's vendored dossier library, byte-for-byte unchanged.
- `serve.ts` — the kit's tiny static dev server for `game/`.
- `shots.json` — capture notes for the four screenshots.
- `LICENSE` — MIT (written by the kit's `init` with the anchor).

## Build / verify locally

```sh
mkdir out
MAKEFUN_OUTPUT_DIR=out node main.ts        # writes out/dossier.json (POSIX)
```

On Windows PowerShell: `$env:MAKEFUN_OUTPUT_DIR='out'; node main.ts`.

Then run the kit's own check from the unpacked kit:

```sh
node cli/makefun.mjs check --kit . --repo ../tidebound-isles --transcripts transcripts.tar.gz
```

## Notes for maintainers

- Round 2 added the landmark register map, nine-quest Voyage Log, townsfolk dialogue, tide pearls, photo viewpoints, rival race and reactive water. See `E:\make.fun\REPORT_2026-12-25.md` for the round-2 report.
- UTF-8 note: the round-1 placeholder-owner edit (PowerShell Get-Content/Set-Content) mis-decoded this file's em dashes and middle dots. Round 2 restored them from the pre-edit revision and the file is written as UTF-8 without a BOM.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
