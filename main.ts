// Paper Plane Post hand-in for make.fun's best flight game bounty (Node 22, standard library only).
// Copies the playable game (game/) and its screenshots (screenshots/) into the output folder and
// writes dossier.json with the kit's vendored library, exactly as the grader rebuilds it.
//
// Grader: `node /bot/main.ts` writes to /output. Locally: MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this bounty: 160 KiB of source text, 3 to 4 screenshots of at most
// 256 KiB, at most 993 entries and 48 MiB in game/, paths of at most 1000 bytes.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Problems the gate would refuse, found before buildDossier runs, so a local run says what to fix. */
function preflight(): string[] {
  const problems: string[] = [];
  const shotsDir = join(repoDir, 'screenshots');
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  } catch {
    problems.push('screenshots/ is missing');
  }
  if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/ holds ${shots.length} images; the gate wants 3 or 4`);
  for (const name of shots) {
    if (!/\.(png|jpe?g)$/i.test(name)) problems.push(`screenshots/${name} is not a PNG or JPEG`);
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > CAPS.screenshots!.max_bytes!) problems.push(`screenshots/${name} is ${bytes} bytes (max 262144)`);
  }
  try {
    statSync(join(repoDir, 'game', 'index.html'));
  } catch {
    problems.push('game/index.html is missing');
  }
  return problems;
}

const problems = preflight();
if (problems.length > 0) {
  console.error(`main.ts: the entry is not ready:\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} else {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoDir, 'game'), join(outDir, 'game'), { recursive: true });
  cpSync(join(repoDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, CAPS));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: buildDossier refused the entry: ${err.message}`);
    process.exitCode = 1;
  }
}
