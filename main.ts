// Paper Plane Post hand-in for make.fun's best flight game bounty (Node 22, standard library only).
// Copies the playable game (game/) and its screenshots (screenshots/) into the output folder and
// writes dossier.json with the kit's vendored library, exactly as the grader rebuilds it.
//
// Grader: `node /bot/main.ts` writes to /output. Locally: MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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

/** Width and height from a PNG's IHDR chunk or a JPEG's start-of-frame marker; null if unreadable. */
function imageSize(file: string): { w: number; h: number } | null {
  const b = readFileSync(file);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC), carry the frame size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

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
    // The gate also wants the long side at most 1280 pixels and the short side at least 480.
    const size = imageSize(join(shotsDir, name));
    if (!size) problems.push(`screenshots/${name}: cannot read its size`);
    else if (Math.max(size.w, size.h) > 1280 || Math.min(size.w, size.h) < 480) problems.push(`screenshots/${name} is ${size.w}x${size.h} (long side at most 1280, short side at least 480)`);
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
