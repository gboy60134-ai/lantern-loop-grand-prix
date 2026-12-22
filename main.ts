// main.ts — grader entry point for Lantern Loop Grand Prix.
// Copies the static game and screenshots into the output directory and
// writes dossier.json via the kit's buildDossier helper.
// Run: node main.ts   (MAKEFUN_OUTPUT_DIR overrides the /output default)

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countFiles(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFiles(full);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(full).size;
    }
  }
  return { files, bytes };
}

function requirePath(path: string, label: string): void {
  if (!existsSync(path)) {
    throw new Error(`Lantern Loop packaging failed: missing ${label} at ${path}`);
  }
}

function main(): void {
  const gameSource = join(repoRoot, 'game');
  const shotsSource = join(repoRoot, 'screenshots');
  requirePath(join(gameSource, 'index.html'), 'game/index.html');
  requirePath(shotsSource, 'screenshots directory');

  const shotNames = readdirSync(shotsSource)
    .filter((name) => /\.jpe?g$/i.test(name))
    .sort();
  if (shotNames.length === 0) {
    throw new Error('Lantern Loop packaging failed: no screenshots found');
  }
  for (const name of shotNames) {
    const size = statSync(join(shotsSource, name)).size;
    if (size > CAPS.screenshots.max_bytes) {
      throw new Error(`Screenshot ${name} is ${size} bytes, over the ${CAPS.screenshots.max_bytes} cap`);
    }
  }

  // Clear the output contents only — never remove the output dir itself.
  mkdirSync(outputDir, { recursive: true });
  for (const entry of readdirSync(outputDir)) {
    rmSync(join(outputDir, entry), { recursive: true, force: true });
  }

  cpSync(gameSource, join(outputDir, 'game'), { recursive: true });
  cpSync(shotsSource, join(outputDir, 'screenshots'), { recursive: true });

  requirePath(join(outputDir, 'game', 'index.html'), 'output game/index.html');
  for (const name of shotNames) {
    requirePath(join(outputDir, 'screenshots', name), `output screenshot ${name}`);
  }

  // buildDossier reads game/ + screenshots/ from the output directory and
  // returns the canonical dossier JSON bytes.
  const dossier = buildDossier(outputDir, CAPS);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);

  const gameStats = countFiles(join(outputDir, 'game'));
  const shotStats = countFiles(join(outputDir, 'screenshots'));
  console.log('Lantern Loop Grand Prix packaged successfully');
  console.log(`  output dir   : ${outputDir}`);
  console.log(`  game files   : ${gameStats.files} files, ${gameStats.bytes} bytes`);
  console.log(`  screenshots  : ${shotStats.files} files (${shotNames.join(', ')}), ${shotStats.bytes} bytes`);
  console.log(`  dossier.json : ${statSync(dossierPath).size} bytes`);
}

main();
