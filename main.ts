// main.ts: the hand-in. Copies game/ and screenshots/ from this repository into the output directory
// (MAKEFUN_OUTPUT_DIR, /output under the grader, ./out locally) and writes dossier.json there with
// buildDossier from vendor/makefun-game.ts, so what the grader reads is exactly what the repository
// holds. Node 22, standard library only: `node main.ts`. There is no build step, no dependency and no
// network request, and two runs over the same files write the same bytes.
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

/** The bounty's caps, exactly as the gate names them (gate.json). */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** The two folders the entry hands in; everything the grader reads comes from them. */
const FOLDERS = ['game', 'screenshots'] as const;

/** This repository's root: main.ts sits at it. */
const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));

/** Where the hand-in writes: MAKEFUN_OUTPUT_DIR (absolute, or relative to the repository), else ./out. */
function outDirOf(): string {
  const requested = process.env.MAKEFUN_OUTPUT_DIR?.trim() ?? '';
  return requested === '' ? join(REPO_ROOT, 'out') : resolve(REPO_ROOT, requested);
}

/**
 * Copies one folder of the entry into the output directory, replacing whatever an earlier run left there,
 * so a second run over unchanged files writes an identical dossier instead of merging with stale copies.
 * Symbolic links are copied as they are; buildDossier then refuses them, which is the gate's own rule.
 */
function copyFolder(name: string, outDir: string): void {
  const from = join(REPO_ROOT, name);
  if (!existsSync(from) || !statSync(from).isDirectory()) {
    throw new Error(`${name}/: no such directory beside main.ts: the hand-in copies ${name}/ as it is`);
  }
  const to = join(outDir, name);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

function main(): void {
  const outDir = outDirOf();
  mkdirSync(outDir, { recursive: true });
  for (const name of FOLDERS) copyFolder(name, outDir);
  const dossier = buildDossier(outDir, CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`copied ${FOLDERS.map((name) => `${name}/`).join(' and ')} to ${outDir}`);
  console.log(`wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused${err.limit === null ? '' : ` (${err.limit})`}: ${err.message}`);
  } else {
    console.error(`hand-in failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exitCode = 1;
}
