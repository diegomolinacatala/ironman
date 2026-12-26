#!/usr/bin/env node
/**
 * Compiles the Garmin watch face (docs/ARCHITECTURE.md §40).
 *
 *   node scripts/garmin/build-face.mjs fr265            # garmin/face/bin/fr265.prg, for the simulator
 *   node scripts/garmin/build-face.mjs fr265 --test     # the same with its unit tests
 *   node scripts/garmin/build-face.mjs --release        # garmin/face/bin/RoadTo.iq, for Garmin's store
 *
 * Environment: EXPO_PUBLIC_SUPABASE_URL (where the face asks; the address is not in the repository), CIQ_SDK (folder of
 * the Connect IQ SDK), CIQ_KEY (developer key .der: keep it out of the repository, without it there are no updates)
 * and JAVA (optional, a Java 11+ executable).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FACE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'garmin', 'face');
const args = process.argv.slice(2);
const release = args.includes('--release');
const device = args.find((a) => !a.startsWith('--'));
const { EXPO_PUBLIC_SUPABASE_URL: url, CIQ_SDK: sdk, CIQ_KEY: key, JAVA: java = 'java' } = process.env;

if (!sdk || !key || (!release && !device)) throw new Error('Usage: CIQ_SDK=… CIQ_KEY=… build-face.mjs <device> [--test] | --release');
if (!/^https:\/\/[a-z0-9.-]+$/i.test(url ?? '')) throw new Error('EXPO_PUBLIC_SUPABASE_URL has to be https://<host>');

writeFileSync(join(FACE, 'source', 'Server.mc'), `// Written by scripts/garmin/build-face.mjs.\n(:background) const SERVER_URL = "${url}/functions/v1/watch-face";\n`);
mkdirSync(join(FACE, 'bin'), { recursive: true });
const output = join(FACE, 'bin', release ? 'RoadTo.iq' : `${device}.prg`);
const mode = release ? ['-e', '-r'] : ['-d', device, ...(args.includes('--test') ? ['-t'] : [])];
execFileSync(java, ['-Xms256m', '-Dfile.encoding=UTF-8', '-jar', join(sdk, 'bin', 'monkeybrains.jar'), '-f', join(FACE, 'monkey.jungle'), '-o', output, '-y', key, '-w', ...mode], { stdio: 'inherit' });
process.stdout.write(`${output}\n`);
