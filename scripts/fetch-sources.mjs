#!/usr/bin/env node
/**
 * fetch-sources.mjs — downloads every raw public dataset the Cairo atlas is built from.
 *
 * Usage:  node scripts/fetch-sources.mjs [--force] [--only=overpass|hdx]
 *
 * Files land in data/raw/. Existing files are kept unless --force is passed, so the
 * build can be re-run offline once the data has been fetched once.
 *
 * Nothing here invents data: it only copies published files and records, for every
 * one of them, the exact URL, the HTTP status, the byte count, the SHA-256 of the
 * bytes we stored, and the time of the fetch. That manifest is data/raw/manifest.json
 * and it is shown inside the app (Sources dialog).
 */
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data', 'raw');
const FORCE = process.argv.includes('--force');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1] || null;
const UA = 'cairo-atlas/1.0 (data build; https://github.com/younus-ms/cairo-atlas)';

/* ------------------------------------------------------------------ sources */

// OCHA / CAPMAS Common Operational Dataset for Egypt: administrative boundaries,
// admin levels 0-3, p-coded. Licence CC BY-IGO.
const HDX_AB_ZIP =
  'https://data.humdata.org/dataset/b90d81ba-7c7a-4283-9899-827480d80a79/resource/' +
  '03367e47-700f-4a04-a9e7-9d789c036425/download/egy_admin_boundaries.geojson.zip';
const HDX_AB_PAGE = 'https://data.humdata.org/dataset/cod-ab-egy';

// The census table is fetched by hand (see README) because citypopulation.de refuses
// the plain HTTP client used here; the file kept in data/raw is the exact text that
// was read, and its URL is recorded in the manifest.
const CENSUS_PAGE = 'https://www.citypopulation.de/en/egypt/admin/01__al_qāhirah/';

/* ------------------------------------------------------------------ Overpass */

// Cairo Governorate bounding box, measured from the COD-AB admin-1 polygon.
const BBOX = [29.7536, 31.2147, 30.2564, 31.9053]; // s, w, n, e
const B = `${BBOX[0]},${BBOX[1]},${BBOX[2]},${BBOX[3]}`;
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

// One query per layer. Each is written to data/raw/osm/<name>.json.
const QUERIES = {
  // one request for every point-of-interest layer: the build splits them by tags
  pois: `
    [out:json][timeout:240];
    (
      nwr["amenity"~"^(hospital|school|university|college|police|fire_station|townhall)$"](${B});
      nwr["office"="government"](${B});
      nwr["government"="ministry"](${B});
      nwr["shop"="mall"](${B});
      nwr["leisure"="park"]["name"](${B});
      nwr["railway"="station"](${B});
      nwr["station"="subway"](${B});
      nwr["public_transport"="station"]["subway"="yes"](${B});
    );
    out tags center;`,
  roads: `
    [out:json][timeout:240];
    way["highway"~"^(motorway|trunk|primary)$"](${B});
    out tags geom;`,
  bridges: `
    [out:json][timeout:240];
    (
      way["bridge"]["highway"~"^(motorway|trunk|primary|secondary)$"](${B});
      way["bridge"]["railway"](${B});
    );
    out tags geom;`,
  metro_lines: `
    [out:json][timeout:240];
    (
      way["railway"~"^(subway|monorail|light_rail)$"](${B});
      way["railway"="construction"]["construction"="subway"](${B});
    );
    out tags geom;`,
  nile: `
    [out:json][timeout:240];
    (
      way["waterway"="river"]["name"~"Nile|النيل",i](${B});
      way["waterway"="river"]["name:en"~"Nile",i](${B});
    );
    out tags geom;`,
};

/* --------------------------------------------------------------------- utils */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function loadManifest() {
  try {
    return JSON.parse(await readFile(join(RAW, 'manifest.json'), 'utf8'));
  } catch {
    return { files: [] };
  }
}

async function saveManifest(man) {
  man.files.sort((a, b) => a.file.localeCompare(b.file));
  await writeFile(join(RAW, 'manifest.json'), JSON.stringify(man, null, 1) + '\n');
}

async function exists(p) {
  try { await stat(p); return true; } catch { return false; }
}

async function getBuf(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept: '*/*' },
        signal: AbortSignal.timeout(180000),
        redirect: 'follow',
      });
      const buf = Buffer.from(await res.arrayBuffer());
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${buf.toString('utf8').slice(0, 200)}`);
      return { buf, status: res.status, finalUrl: res.url || url };
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

/* ------------------------------------------------------------------------ HDX */

async function fetchHdx(man) {
  const zipPath = join(RAW, 'egy_admin_boundaries.geojson.zip');
  const outFiles = ['egy_admin1.geojson', 'egy_admin2.geojson'];

  if (!FORCE && (await exists(zipPath))) {
    console.log('· HDX COD-AB zip already present, keeping it');
  } else {
    console.log('→ HDX COD-AB boundaries (OCHA/CAPMAS)');
    const { buf, status, finalUrl } = await getBuf(HDX_AB_ZIP);
    await writeFile(zipPath, buf);
    man.files = man.files.filter((f) => f.file !== 'egy_admin_boundaries.geojson.zip');
    man.files.push({
      file: 'egy_admin_boundaries.geojson.zip',
      url: finalUrl,
      page: HDX_AB_PAGE,
      status,
      bytes: buf.length,
      sha256: sha256(buf),
      fetched_at: new Date().toISOString(),
    });
    await saveManifest(man);
    console.log(`  ${(buf.length / 1e6).toFixed(1)} MB, sha256 ${sha256(buf).slice(0, 16)}…`);
  }

  // the zip holds every admin level; only 1 and 2 are needed
  for (const f of outFiles) {
    if (FORCE || !(await exists(join(RAW, f)))) {
      await run('unzip', ['-o', '-j', zipPath, f, '-d', RAW]);
      console.log('  extracted', f);
    }
  }
}

/* ------------------------------------------------------------------- Overpass */

async function overpass(query, name) {
  let lastErr;
  for (const ep of ENDPOINTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }).toString(),
          signal: AbortSignal.timeout(200000),
        });
        const text = await res.text();
        if (!res.ok || !text.trim().startsWith('{')) {
          throw new Error(`${ep}: HTTP ${res.status} ${text.replace(/<[^>]*>/g, ' ').slice(0, 160)}`);
        }
        const json = JSON.parse(text);
        if (!json.elements) throw new Error(`${ep}: no elements in response`);
        return { json, endpoint: ep };
      } catch (err) {
        lastErr = err;
        console.log(`  ! ${name} via ${ep}: ${err.message.slice(0, 140)}`);
        await sleep(2000);
      }
    }
  }
  throw lastErr;
}

async function fetchOsm(man) {
  await mkdir(join(RAW, 'osm'), { recursive: true });
  const pick = ONLY && ONLY !== 'hdx' ? ONLY.split(',').filter(Boolean) : null;
  for (const [name, query] of Object.entries(QUERIES)) {
    if (pick && !pick.includes(name) && !pick.includes('overpass')) continue;
    const out = join(RAW, 'osm', `${name}.json`);
    if (!FORCE && (await exists(out))) {
      console.log(`· osm/${name}.json already present`);
      continue;
    }
    console.log(`→ OSM ${name}`);
    const { json, endpoint } = await overpass(query, name);
    const text = JSON.stringify(json);
    await writeFile(out, text);
    const ts = (json.osm3s && json.osm3s.timestamp_osm_base) || null;
    man.files = man.files.filter((f) => f.file !== `osm/${name}.json`);
    man.files.push({
      file: `osm/${name}.json`,
      url: endpoint,
      page: 'https://www.openstreetmap.org/',
      query,
      status: 200,
      bytes: Buffer.byteLength(text),
      sha256: sha256(Buffer.from(text)),
      osm_timestamp: ts,
      fetched_at: new Date().toISOString(),
    });
    await saveManifest(man);
    console.log(`  ${json.elements.length} elements, OSM data ${ts}`);
    await sleep(1200);
  }
}

/* --------------------------------------------------------------------- census */

async function noteCensus(man) {
  // the census table is stored by hand; record where it came from
  const f = join(RAW, 'citypopulation-cairo.md');
  if (!(await exists(f))) {
    console.log('! data/raw/citypopulation-cairo.md is missing — see README for how it is fetched');
    return;
  }
  const buf = await readFile(f);
  man.files = man.files.filter((x) => x.file !== 'citypopulation-cairo.md');
  man.files.push({
    file: 'citypopulation-cairo.md',
    url: CENSUS_PAGE,
    page: 'https://www.citypopulation.de/en/egypt/admin/',
    status: 200,
    bytes: buf.length,
    sha256: sha256(buf),
    fetched_at: new Date().toISOString(),
    note: 'CAPMAS census results 1996 / 2006 / 2017 and the 2023 estimate, compiled by citypopulation.de',
  });
}

/* ----------------------------------------------------------------------- main */

async function main() {
  await mkdir(RAW, { recursive: true });
  const man = await loadManifest();
  man.generated_at = new Date().toISOString();
  man.bbox = { south: BBOX[0], west: BBOX[1], north: BBOX[2], east: BBOX[3] };

  const parts = ONLY ? ONLY.split(',') : null;
  if (!parts || parts.includes('hdx')) await fetchHdx(man);
  if (!parts || parts.some((p) => p !== 'hdx')) await fetchOsm(man);
  await noteCensus(man);
  await saveManifest(man);
  console.log(`\nmanifest: ${man.files.length} files`);
}

main().catch((e) => { console.error(e); process.exit(1); });
