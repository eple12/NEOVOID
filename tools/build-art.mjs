// Builds art/atlas.px.js with pxl and copies the sheet into assets/.
//   node tools/build-art.mjs [--pxl <path to pxl/bin/pxl.js>]
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--pxl');
const pxl = i > 0 ? process.argv[i + 1] : process.env.PXL ?? join(root, '..', '_refs', 'pxl', 'bin', 'pxl.js');
if (!existsSync(pxl)) { console.error('pxl not found at ' + pxl + ' (git clone https://github.com/uilianks/pxl, then pass --pxl)'); process.exit(1); }
const out = join(root, 'art', 'out');
execFileSync(process.execPath, [pxl, 'build', join(root, 'art', 'atlas.px.js'), '--out', out, '--no-preview'], { stdio: 'inherit' });
mkdirSync(join(root, 'assets'), { recursive: true });
copyFileSync(join(out, 'atlas.png'), join(root, 'assets', 'atlas.png'));
copyFileSync(join(out, 'atlas.json'), join(root, 'assets', 'atlas.json'));
console.log('assets/atlas.png + atlas.json updated');
