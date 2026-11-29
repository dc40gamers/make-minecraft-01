// Hands the entry in: copy the playable game and its screenshots into the output directory, then
// write the dossier make.fun's scorer rebuilds byte for byte. Node 22 runs this file directly, and
// the only imports are the standard library plus the vendored dossier builder.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? './out');

// A rerun must reflect the current game. cpSync only overwrites, so clearing first drops a module
// that has been deleted from game/ instead of letting the dossier count a stale file. The guard
// keeps a bad MAKEFUN_OUTPUT_DIR from wiping the repository or a filesystem root. The directory
// itself is never removed: on the grader it is a mount point, and rmdir on a mount fails with EROFS,
// so its entries are cleared and it is recreated only when missing.
if (outDir === root || root.startsWith(outDir + sep) || outDir === dirname(outDir)) {
  throw new Error(`refusing to clear unsafe output directory: ${outDir}`);
}
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

for (const dir of ['game', 'screenshots']) {
  cpSync(join(root, dir), join(outDir, dir), { recursive: true, force: true });
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

const dossierPath = join(outDir, 'dossier.json');
writeFileSync(dossierPath, dossier);
console.log(`wrote ${dossierPath} (${dossier.length} bytes)`);
