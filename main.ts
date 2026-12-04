// VELA DRIFT — Atlas Survey: the hand-in program (Node 22, standard library only).
//
// The game is this directory's game/ folder: plain static files a desktop browser loads
// offline (game/index.html plus its ES modules under game/src/, no library, no network
// request). You pilot the survey ship SS Vela across a seeded star chart of twelve systems,
// scan planets for helium-3, alloys and survey data, log discoveries, dodge asteroid fields
// and solar storms, upgrade the ship, and win by charting every system.
//
// This program verifies the entry before handing it in, copies game/ and screenshots/ to
// the output directory, writes dossier.json with the vendored make.fun library, then checks
// the dossier it just wrote. Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the
// others refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Every plain file under a directory, as paths relative to it, in name order. */
function listFiles(root: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listFiles(root, rel));
    else if (entry.isFile()) found.push(rel);
  }
  return found.sort();
}

/**
 * Pre-flight verification, run before anything is copied: the entry must be a complete,
 * offline game — index.html present, no external references anywhere in game/, the vendored
 * library in place, and 3–4 screenshots inside the caps. Returns every problem found; an
 * empty list means the entry is fit to hand in.
 */
function verifyEntry(): string[] {
  const problems: string[] = [];
  const gameDir = join(here, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    problems.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
    return problems;
  }
  if (!existsSync(join(here, 'vendor', 'makefun-game.ts'))) {
    problems.push('vendor/makefun-game.ts is missing (the vendored library buildDossier comes from)');
  }
  // The page must actually boot the game: its module entry has to exist and be referenced.
  const indexText = readFileSync(join(gameDir, 'index.html'), 'utf8');
  if (!existsSync(join(gameDir, 'src', 'main.js'))) {
    problems.push('game/src/main.js is missing (the module game/index.html loads)');
  } else if (!indexText.includes('./src/main.js')) {
    problems.push('game/index.html does not reference ./src/main.js (the page would load no game)');
  }
  // The game must load offline: no http/https references, no protocol-relative URLs, and no
  // network APIs in any source file under game/.
  const externalPattern = /https?:\/\/|["'(]\s*\/\/[a-z0-9.-]+\.[a-z]{2,}/i;
  const networkPattern = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/;
  for (const rel of listFiles(gameDir)) {
    if (!/\.(html|js|mjs|css|json)$/i.test(rel)) continue;
    const text = readFileSync(join(gameDir, rel), 'utf8');
    if (externalPattern.test(text)) problems.push(`game/${rel} references an external URL (the game must load offline)`);
    if (networkPattern.test(text)) problems.push(`game/${rel} uses a network API (the game must make no network requests)`);
  }
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing (it holds 3 or 4 PNG or JPEG renders, the first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    if (shots.length < 3 || shots.length > caps.screenshots!.max) {
      problems.push(`screenshots/ holds ${shots.length} files (an entry hands in 3 or 4)`);
    }
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > caps.screenshots!.max_bytes) {
        problems.push(`screenshots/${name} is ${bytes} bytes (max ${caps.screenshots!.max_bytes})`);
      }
      if (!/\.(png|jpg|jpeg)$/i.test(name)) problems.push(`screenshots/${name} is not a PNG or JPEG`);
      // Extensions can lie; the dossier reads magic bytes, so verify the same way here.
      const head = readFileSync(join(shotsDir, name)).subarray(0, 8);
      const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) problems.push(`screenshots/${name} has neither PNG nor JPEG magic bytes`);
    }
  }
  return problems;
}

const problems = verifyEntry();
if (problems.length > 0) {
  console.error(`main.ts: entry verification failed (${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exit(1);
}

// Post-write check: the dossier on disk must exist, parse as JSON, and name this game's
// screenshots — a silent bad write would otherwise only surface at the scorer.
const dossierPath = join(out, 'dossier.json');
let dossier: { schema?: string; images?: unknown[] };
try {
  dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
} catch (err) {
  console.error(`main.ts: dossier.json was written but does not parse: ${(err as Error).message}`);
  process.exit(1);
}
const gameFiles = listFiles(join(here, 'game'));
const shots = readdirSync(join(here, 'screenshots')).filter((name) => !name.startsWith('.')).sort();
console.log('VELA DRIFT — Atlas Survey: entry verified and handed in.');
console.log(`  game files: ${gameFiles.length} (${gameFiles.join(', ')})`);
console.log(`  screenshots: ${shots.length} (${shots.join(', ')})`);
console.log(`  dossier: ${dossierPath} (${statSync(dossierPath).size} bytes, schema ${dossier.schema ?? 'unknown'}, ${Array.isArray(dossier.images) ? dossier.images.length : 0} images)`);
