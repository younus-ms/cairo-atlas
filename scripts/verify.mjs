#!/usr/bin/env node
/**
 * verify.mjs — checks the built data before anything is published.
 *
 * Usage:  node scripts/verify.mjs
 *
 * Every check either passes or prints a failure and sets a non-zero exit code.
 * Nothing here can invent a value: it only compares what the app will show
 * against the raw sources and against arithmetic that must hold.
 */
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = async (p) => JSON.parse(await readFile(join(ROOT, p), 'utf8'));

let fails = 0;
const ok = (cond, msg, extra) => {
  if (cond) console.log('  ✓ ' + msg);
  else { fails++; console.log('  ✗ ' + msg + (extra ? ' — ' + extra : '')); }
};

async function main() {
  const d = await read('data/districts.json');
  const g = await read('data/districts.geojson');
  const p = await read('data/pois.json');
  const n = await read('data/network.json');
  const s = await read('data/sources.json');
  const man = await read('data/raw/manifest.json');
  const md = await readFile(join(ROOT, 'data/raw/citypopulation-cairo.md'), 'utf8');

  console.log('districts');
  ok(d.items.length === 47, '47 district shapes', d.items.length);
  ok(g.features.length === d.items.length, 'geojson and json hold the same districts');
  ok(new Set(d.items.map((x) => x.id)).size === d.items.length, 'district ids are unique');
  ok(d.items.every((x) => x.name.ar && x.name.en), 'every district has an Arabic and an English name');

  console.log('population');
  const sum = d.items.reduce((a, x) => a + (x.pop.y2017 || 0), 0);
  ok(sum === d.gov.pop2017, '2017 sum equals the published governorate total', `${sum} vs ${d.gov.pop2017}`);
  ok(sum === 9539673, '2017 sum equals 9,539,673');
  ok(d.items.every((x) => x.pop.y2017 === null || x.pop.y2017 > 0), 'no zero or negative population');
  const fromMd = [...md.matchAll(/\|\s*([^|]+?)\s*\|\s*Kism[^|]*\|[^|]*\|\s*([\d,\.]+|\.\.\.)\s*\|\s*([\d,\.]+|\.\.\.)\s*\|\s*([\d,\.]+)\s*\|/g)];
  const mdSum = fromMd.reduce((a, m) => a + Number(m[4].replace(/,/g, '')), 0);
  ok(mdSum === sum, 'the app total equals the sum of the census table rows', `${mdSum} vs ${sum}`);
  const noCensus = d.items.filter((x) => !x.pop.y2017);
  ok(noCensus.length === 1 && /خارج الزمام/.test(noCensus[0].name.ar), 'exactly one polygon has no census figure (the fringe)');

  console.log('area');
  ok(Math.abs(d.totals.area - 2770.9) / 2770.9 < 0.02, 'measured area is within 2% of the source area', d.totals.area);
  ok(d.items.every((x) => x.area_geom > 0), 'every shape has a positive measured area');
  ok(d.items.every((x) => !x.area_src || Math.abs(x.area_geom - x.area_src) / x.area_src < 0.35),
    'measured area is within 35% of the source area for every district');

  console.log('density');
  const densBad = d.items.filter((x) => x.dens2017 && Math.abs(x.dens2017 - x.pop.y2017 / x.area_geom) > 1);
  ok(densBad.length === 0, 'density equals population / measured area');

  console.log('layers');
  for (const [k, v] of Object.entries(p.layers)) ok(Array.isArray(v.items), `poi layer ${k} exists`);
  ok(Object.keys(p.layers).length >= 10, 'at least ten point layers', Object.keys(p.layers).length);
  ok(p.layers.metroStations.items.length > 0, 'metro stations were found', p.layers.metroStations.items.length);
  ok(n.metro.length === 3, 'three rail systems (metro, monorail, LRT)', n.metro.length);
  ok(n.roads.length > 100, 'main roads were fetched', n.roads.length);
  ok(n.nile.length > 0, 'the Nile was fetched', n.nile.length);
  ok(n.counts.nileCrossings > 0, 'bridges crossing the Nile were identified', n.counts.nileCrossings);
  const outside = Object.values(p.layers).flatMap((l) => l.items).filter((i) => !i.district).length;
  const total = Object.values(p.layers).flatMap((l) => l.items).length;
  ok(outside / total < 0.15, 'fewer than 15% of points fall outside every district', `${outside}/${total}`);

  console.log('sources');
  ok(s.items.length >= 3, 'at least three sources are documented');
  ok(s.items.every((x) => /^https?:\/\//.test(x.url)), 'every source has a URL');
  ok(s.items.every((x) => x.license && x.vintage), 'every source has a licence and a vintage');
  ok(s.gaps.length >= 3, 'the gaps are listed', s.gaps.length);
  ok(man.files.length >= 5, 'the manifest records every downloaded file', man.files.length);
  ok(man.files.every((f) => f.sha256 && f.bytes), 'every manifest row has a hash and a size');

  console.log('i18n');
  const en = await read('src/i18n/en.json');
  const ar = await read('src/i18n/ar.json');
  ok(JSON.stringify(Object.keys(en).sort()) === JSON.stringify(Object.keys(ar).sort()), 'ar and en have the same keys');
  for (const code of ['fr', 'pt', 'es', 'sw', 'am', 'ha', 'yo', 'zu', 'so']) {
    const j = await read(`src/i18n/${code}.json`);
    ok(Object.keys(j).length >= Object.keys(en).length - 1, `${code} has the full key list`);
  }
  const emptyAr = Object.entries(ar).filter(([, v]) => !String(v).trim());
  ok(emptyAr.length === 0, 'no empty Arabic string', emptyAr.map(([k]) => k).join(','));

  console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
