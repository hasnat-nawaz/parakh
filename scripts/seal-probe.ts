import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { sealProbeArchive } from '../server/probeArchive';

const path = process.argv[2] ?? 'server/assets/ParakhProbe.zip';
const config = execFileSync('tar', ['-xOf', path, 'ParakhProbe/parakh-config.json'], { encoding: 'utf8' });
const probeKey: unknown = JSON.parse(config.replace(/^\uFEFF/, '')).probeKey;
if (typeof probeKey !== 'string' || !/^[a-f0-9]{64}$/i.test(probeKey)) {
  throw new Error('The configured ZIP must use a 32-byte random probe key in hex.');
}

const archive = sealProbeArchive(await readFile(path), probeKey);
await writeFile('server/assets/ParakhProbe.sealed.json', JSON.stringify(archive, null, 2) + '\n');
