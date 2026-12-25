// Tidebound Isles — the grader entrypoint (Node 22, standard library only).
// It copies the static game and the dossier-sized screenshots into /output,
// then writes /output/dossier.json using the kit's vendored buildDossier.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
// The grader gives a fresh empty directory; clearing entries keeps local reruns clean
// without trying to remove the mount point itself.
for (const name of readdirSync(out)) rmSync(join(out, name), { recursive: true, force: true });

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });

// Full-resolution captures stay in screenshots/ for the repository. The copies in
// dossier-shots/ are the same captures at the dossier gate's 1280-long-side cap.
const dossierShots = existsSync(join(here, 'dossier-shots')) ? join(here, 'dossier-shots') : join(here, 'screenshots');
cpSync(dossierShots, join(out, 'screenshots'), { recursive: true });

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Tidebound Isles dossier written: ${dossier.length} bytes; game/ and screenshots/ copied to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
