// Hands the entry in: copy the playable game and its screenshots into the output directory, then
// write the dossier make.fun's scorer rebuilds byte for byte. Node 22 runs this file directly.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? './out');

// The scorer rebuilds the dossier from the handed-in directory, so game/ and screenshots/ are
// copied before buildDossier reads them; a repeated run overwrites the same bytes.
mkdirSync(outDir, { recursive: true });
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
