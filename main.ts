// Hands the entry in: clear the output directory, copy the playable game and its screenshots into
// it, then write the dossier that make.fun's scorer rebuilds from those files. Node 22 runs this
// file as-is; the only imports are the standard library and the vendored dossier builder.
//
// The grader starts this from `/`, so every path here is derived from this file's own location
// (or from an absolute MAKEFUN_OUTPUT_DIR), never from the working directory.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** This file's directory: the repository root, wherever it is checked out. */
const root = dirname(fileURLToPath(import.meta.url));

/** The two things an entry hands in. */
const ENTRY_DIRS = ['game', 'screenshots'];

/** The bounty's dossier caps, as the scorer's gate.json gives them. */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * The output directory: an absolute MAKEFUN_OUTPUT_DIR wins (the grader sets /output), and a
 * relative one, or none, resolves against the repository instead of the calling directory.
 */
const outDir = resolve(root, process.env.MAKEFUN_OUTPUT_DIR ?? 'out');

/**
 * Refuse an output directory the clear below must not touch: the repository itself, anything above
 * it, or a filesystem root. A bad variable should stop the script, not wipe a tree.
 */
function unsafe(out: string): boolean {
  return out === root || root.startsWith(out + sep) || out === dirname(out);
}

if (unsafe(outDir)) throw new Error(`refusing to clear unsafe output directory: ${outDir}`);

mkdirSync(outDir, { recursive: true });

// Clear entry by entry: cpSync overwrites but never removes, so a module deleted from game/ would
// otherwise linger and the dossier would count a file the repository no longer has. The directory
// itself stays, because on the grader it is a mount point that cannot be removed.
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

for (const dir of ENTRY_DIRS) {
  cpSync(join(root, dir), join(outDir, dir), { recursive: true, force: true });
}

const dossier = buildDossier(outDir, CAPS);
const dossierPath = join(outDir, 'dossier.json');
writeFileSync(dossierPath, dossier);
console.log(`wrote ${dossierPath} (${dossier.length} bytes)`);
