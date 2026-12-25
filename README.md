# tidebound-isles

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/YOUR-GITHUB-USER/tidebound-isles/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/YOUR-GITHUB-USER/tidebound-isles/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

Tidebound Isles is a golden-hour, low-poly open-world sailing game. Take the tiller of a small boat, wake five sleeping islands, light three lighthouses, deliver a letter, and race the last light through ten floating rings. Everything — the terrain, landmarks, boat, captain, water, sky, chart and chimes — is generated procedurally and runs offline in a desktop browser.

## Run it

```sh
node serve.ts
```

Open http://localhost:8080 in a modern desktop browser. You can also open `game/index.html` directly from disk (all scripts are plain classic scripts and nothing is fetched from the network).

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Sail and steer |
| `Shift` | Wind boost (hold, drains the gold boost bar) |
| `E` | Interact: collect, light, deliver, start the regatta |
| `Tab` | Switch the tracked voyage / course |
| `M` | Open or fold the fullscreen sea chart |
| `Esc` | Pause / close the chart |
| Mouse drag · wheel | Orbit the camera · zoom |

## The voyage

- **The Postmaster's Letter** — collect the sealed letter at the Lantern Cay dock, then deliver it to the blue mailbox at Windmill Rise.
- **Kindle the Coast** — light the Grand Lighthouse on Lantern Cay, Westwatch Light on Windmill Rise and Cormorant Light on Wreckers' Rest.
- **Regatta at Sunset** — start at the gold regatta gate south-east of Lantern Cay, then fly through all 10 floating rings before the 65-second clock runs out.
- **Chart the Five Isles** — a fourth discovery voyage: sail near all five island landmarks (lighthouse, windmill, shrine, shipwreck, volcano).

The five islands are Lantern Cay, Windmill Rise, Emberpeak, Shrine of Tides and Wreckers' Rest. A brass minimap sits top-right; `M` opens the full parchment chart. The HUD voyage log, tracked-course arrow, light pillar, location banner and toasts give the state of every quest. The world is built from a fixed seed (20261225) so every run is identical.

## Screenshot notes

`screenshots/originals-1920x1080/` holds the four real 1920×1080 gameplay captures taken with headless Chrome against the running game (never composited or retouched). The four matching top-level files are the same frames scaled to 1280×720 and kept under 256 KiB, because make.fun's dossier gate caps screenshots at a 1280-long side; `main.ts` copies those top-level files into its output.

1. `01-archipelago-hero.jpg` — the cover: Lantern Cay, its Grand Lighthouse and the boat, with the voyage log and tracked Light the Grand Lighthouse course visible.
2. `02-lighthouse-closeup.jpg` — the Grand Lighthouse after lighting (1/3), its beams across the sky, with the boat at the shore and the HUD.
3. `03-regatta-quest.jpg` — Regatta at Sunset in progress at Ring 4 / 10 with timer, tracked-course arrow, light pillar and voyage log.
4. `04-sea-chart.jpg` — the fullscreen Chart of the Tidebound Isles with all five islands charted, sailing lanes, ring course, landmarks, legend and compass rose.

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

## Before you push (entrant checklist)

1. Replace every `YOUR-GITHUB-USER` in this README with the GitHub account that will own the public repository; the repository is expected to be named `tidebound-isles`.
2. `git init` is already done and the history starts with the kit anchor commit (`.makefun/freshness.json`). Create the public GitHub repository after 2026-12-24, push this history, and set the GitHub About (homepage and topics) exactly as the bounty's `repo_about` says.
3. Run `node cli/makefun.mjs bundle ...` from the kit to build `transcripts.tar.gz`, then `node cli/makefun.mjs check ...` and submit the chosen commit with `node cli/makefun.mjs submit ...`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
