#!/usr/bin/env node
/**
 * screenshot.mjs — renders dist/cairo-atlas.html in headless Chrome and writes
 * docs/screenshot.png, so the README shows the real running app.
 *
 * Usage:  node scripts/screenshot.mjs [--lang=ar] [--width=1600] [--height=1000]
 *                                   [--hash=#table] [--out=docs/screenshot.png]
 */
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};

const lang = arg('lang', 'ar');
const hash = arg('hash', '');
const width = arg('width', '1600');
const height = arg('height', '1000');
const out = arg('out', join(ROOT, 'docs', 'screenshot.png'));
const chrome = process.env.CHROME || 'google-chrome';

async function main() {
  await mkdir(join(ROOT, 'docs'), { recursive: true });
  const url = 'file://' + join(ROOT, 'dist', 'cairo-atlas.html') + `?lang=${lang}` + (hash ? hash : '');
  await run(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--window-size=' + width + ',' + height,
    '--virtual-time-budget=9000', '--screenshot=' + out, url,
  ], { timeout: 120000 });
  console.log('wrote ' + out);
}

main().catch((e) => { console.error(e); process.exit(1); });
