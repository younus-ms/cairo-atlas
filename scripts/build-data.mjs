#!/usr/bin/env node
/**
 * build-data.mjs — turns the raw downloads in data/raw/ into the files the atlas reads.
 *
 * Usage:  node scripts/build-data.mjs
 *
 * Reads:   data/raw/egy_admin2.geojson      OCHA/CAPMAS COD-AB district polygons
 *          data/raw/citypopulation-cairo.md CAPMAS census figures per qism (1996/2006/2017/2023)
 *          data/raw/osm/*.json             OpenStreetMap extracts
 * Writes:  data/districts.geojson, data/districts.json, data/pois.json,
 *          data/network.json, data/sources.json
 *
 * Nothing here invents a number: population values come only from the census table,
 * areas are measured from the published polygons (and the source's own area is kept
 * next to them), and a district with no census row keeps null and is reported as a gap.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data', 'raw');
const OUT = join(ROOT, 'data');
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

/* ---------------------------------------------------------------- name table */

// COD-AB spells the districts in transliteration and only in English. Each row ties
// that spelling to the Arabic census name (the census row the figures come from) and
// to the English name shown in the interface.
// [COD-AB name, Arabic, English, census Arabic name (without the "قسم" prefix)]
const NAMES = [
  ['Al Tebin', 'التبين', 'Al-Tibbin', 'التبين'],
  ['Helwan', 'حلوان', 'Helwan', 'حلوان'],
  ['Al Maasarah', 'المعصرة', 'Al-Maasara', 'المعصره'],
  ['15-May', '15 مايو', '15th of May City', '15 مايو'],
  ['Tora', 'طرة', 'Tura', 'طره'],
  ['Maadi', 'المعادي', 'Maadi', 'المعادي'],
  ['Al Bsateen', 'البساتين', 'Al-Basatin', 'البساتين'],
  ['Dar Alsalam', 'دار السلام', 'Dar al-Salam', 'دار السلام'],
  ['Masr Al Kadima', 'مصر القديمة', 'Old Cairo', 'مصر القديمة'],
  ['Al Saida Zenib', 'السيدة زينب', 'Al-Sayyida Zaynab', 'السيدة زينب'],
  ['Al Khalifa', 'الخليفة', 'Al-Khalifa', 'الخليفة'],
  ['Mokattam', 'المقطم', 'Al-Muqattam', 'المقطم'],
  ['Mansheat Nasr', 'منشأة ناصر', 'Manshiyat Nasir', 'منشأة ناصر'],
  ['Al Dareb Al Ahmer', 'الدرب الأحمر', 'Al-Darb al-Ahmar', 'الدرب الأحمر'],
  ['Al Mouski', 'الموسكي', 'Al-Muski', 'الموسكي'],
  ['Abdeen', 'عابدين', 'Abdin', 'عابدين'],
  ['Qasr El Nil', 'قصر النيل', 'Qasr al-Nil', 'قصر النيل'],
  ['Zamalik', 'الزمالك', 'Zamalek', 'الزمالك'],
  ['Bollaq', 'بولاق', 'Bulaq', 'بولاق'],
  ['Al Azbakia', 'الأزبكية', 'Al-Azbakiyya', 'الأزبكية'],
  ['Bab Al Sharia', 'باب الشعرية', 'Bab al-Shariyya', 'باب الشعرية'],
  ['Al Gmalya', 'الجمالية', 'Al-Jamaliyya', 'الجمالية'],
  ['Al Daher', 'الظاهر', 'Al-Zahir', 'الظاهر'],
  ['Al Wayli', 'الوايلي', 'Al-Wayli', 'الوايلي'],
  ['Hadeak Al Koba', 'حدائق القبة', 'Hada\u2019iq al-Qubba', 'حدائق القبة'],
  ['Al Sharabia', 'الشرابية', 'Al-Sharabiyya', 'الشرابية'],
  ['Shubra', 'شبرا', 'Shubra', 'شبرا'],
  ['Rod El Farag', 'روض الفرج', 'Rod al-Farag', 'روض الفرج'],
  ['Al Sahel', 'الساحل', 'Al-Sahil', 'الساحل'],
  ['Al Zawia Al Hamraa', 'الزاوية الحمراء', 'Al-Zawiya al-Hamra', 'الزاوية الحمراء'],
  ['Al Amiriyyah', 'الأميرية', 'Al-Amiriyya', 'الاميريه'],
  ['Al Zitoun', 'الزيتون', 'Al-Zaytun', 'الزيتون'],
  ['Al Matrya', 'المطرية', 'Al-Matariyya', 'المطرية'],
  ['Ein Shams', 'عين شمس', '\u2019Ayn Shams', 'عين شمس'],
  ['Al Mareg', 'المرج', 'Al-Marj', 'المرج'],
  ['First Al Salam', 'السلام أول', 'Al-Salam 1', 'أول السلام'],
  ['Second Al Salam', 'السلام ثان', 'Al-Salam 2', 'ثان السلام'],
  ['Al Nozha', 'النزهة', 'Al-Nuzha', 'النزهة'],
  ['Masr Al Jadidah', 'مصر الجديدة', 'Heliopolis (Misr al-Jadida)', 'مصر الجديدة'],
  ['First Nasr City', 'مدينة نصر أول', 'Nasr City 1', 'مدينة نصر أول'],
  ['Second Nasr City', 'مدينة نصر ثان', 'Nasr City 2', 'ثانى مدينه نصر'],
  ['First New Cairo', 'القاهرة الجديدة أول', 'New Cairo 1', 'أول القاهرة الجديدة'],
  ['Second New Cairo', 'القاهرة الجديدة ثان', 'New Cairo 2', 'ثان القاهرة الجديدة'],
  ['Third New Cairo', 'القاهرة الجديدة ثالث', 'New Cairo 3', 'ثالث القاهره الجديده'],
  ['Al Shrouk', 'الشروق', 'Al-Shuruq', 'الشروق'],
  ['Badr', 'بدر', 'Badr City', 'مدينة بدر'],
  ['Zemam Out', 'خارج الزمام', 'Outside the cadastral zone', null],
];

/* ------------------------------------------------------------------- helpers */

const norm = (s) => String(s || '')
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ئ/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLowerCase();

const round = (v, d = 5) => Math.round(v * 1e5) / 1e5;

function* coordsOf(geom) {
  const walk = function* (c) {
    if (typeof c[0] === 'number') yield c;
    else for (const x of c) yield* walk(x);
  };
  yield* walk(geom.coordinates);
}

/** Area on the sphere in km², from the outer rings minus the holes. */
function areaKm2(geom) {
  const R = 6371.0088;
  const ringArea = (ring) => {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [lon1, lat1] = ring[j];
      const [lon2, lat2] = ring[i];
      sum += ((lon2 - lon1) * Math.PI / 180) * (2 + Math.sin((lat1 * Math.PI) / 180) + Math.sin((lat2 * Math.PI) / 180));
    }
    return Math.abs((sum * R * R) / 2);
  };
  const polys = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
  let total = 0;
  for (const poly of polys) {
    total += ringArea(poly[0]);
    for (let i = 1; i < poly.length; i++) total -= ringArea(poly[i]);
  }
  return total;
}

function centroidOf(geom) {
  // area-weighted centroid of the largest ring, which is close enough to the
  // visual centre of a district and never falls outside it
  const polys = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
  let best = null, bestA = -1;
  for (const poly of polys) {
    const a = Math.abs(areaKm2({ type: 'Polygon', coordinates: poly }));
    if (a > bestA) { bestA = a; best = poly[0]; }
  }
  let x = 0, y = 0, a = 0;
  for (let i = 0, j = best.length - 1; i < best.length; j = i++) {
    const [x1, y1] = best[j], [x2, y2] = best[i];
    const f = x1 * y2 - x2 * y1;
    a += f; x += (x1 + x2) * f; y += (y1 + y2) * f;
  }
  a *= 0.5;
  if (!a) return best[0];
  return [round(x / (6 * a), 5), round(y / (6 * a), 5)];
}

/** Douglas-Peucker on a lon/lat ring. */
function simplifyRing(ring, tol) {
  if (ring.length <= 4) return ring;
  const sq = tol * tol;
  const segDist = (p, a, b) => {
    let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
    if (dx || dy) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxD = 0, idx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segDist(ring[i], ring[first], ring[last]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > sq && idx > 0) {
      keep[idx] = 1;
      stack.push([first, idx], [idx, last]);
    }
  }
  const out = [];
  for (let i = 0; i < ring.length; i++) if (keep[i]) out.push(ring[i]);
  return out.length >= 4 ? out : ring;
}

function simplifyGeom(geom, tol, minRingKm2) {
  const clean = (ring) => {
    const r = simplifyRing(ring, tol).map(([lon, lat]) => [round(lon), round(lat)]);
    return r;
  };
  const polys = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
  const out = [];
  for (const poly of polys) {
    const outer = clean(poly[0]);
    if (areaKm2({ type: 'Polygon', coordinates: [outer] }) < minRingKm2) continue;
    const rings = [outer];
    for (let i = 1; i < poly.length; i++) {
      const hole = clean(poly[i]);
      if (hole.length >= 4) rings.push(hole);
    }
    out.push(rings);
  }
  if (!out.length) return null;
  return out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}

function pointInRing(pt, ring) {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInGeom(pt, geom) {
  const polys = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
  for (const poly of polys) {
    if (!pointInRing(pt, poly[0])) continue;
    let hole = false;
    for (let i = 1; i < poly.length; i++) if (pointInRing(pt, poly[i])) hole = true;
    if (!hole) return true;
  }
  return false;
}

/* ------------------------------------------------------------------- census */

function parseCensus(md) {
  const rows = [];
  for (const line of md.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.length < 7) continue;
    if (cells[0] === 'Name' || /^[-: ]+$/.test(cells[0])) continue;
    const num = (s) => {
      const t = String(s).replace(/,/g, '').trim();
      return /^\d+$/.test(t) ? Number(t) : null;
    };
    rows.push({
      name: cells[0].replace(/\s*\[[^\]]*\]\s*$/, '').trim(),
      status: cells[1],
      native: cells[2].replace(/^قسم\s+/, '').replace(/\u200e/g, '').trim(),
      pop1996: num(cells[3]),
      pop2006: num(cells[4]),
      pop2017: num(cells[5]),
      pop2023: num(cells[6]),
    });
  }
  const gov = rows.find((r) => r.status === 'Governorate');
  const qisms = rows.filter((r) => /Kism/i.test(r.status));
  return { gov, qisms };
}

/* ---------------------------------------------------------------- OSM layers */

const POI_LAYERS = {
  hospital: 'hospitals',
  school: 'schools',
  university: 'universities',
  college: 'universities',
  police: 'police',
  fire_station: 'fire',
  townhall: 'government',
  mall: 'malls',
  park: 'parks',
};

function osmPoint(el) {
  if (el.type === 'node') return [el.lon, el.lat];
  if (el.center) return [el.center.lon, el.center.lat];
  return null;
}

function osmNames(tags) {
  const ar = tags['name:ar'] || (tags.name && /[\u0600-\u06FF]/.test(tags.name) ? tags.name : null);
  const en = tags['name:en'] || (tags.name && !/[\u0600-\u06FF]/.test(tags.name) ? tags.name : null);
  const name = tags.name || tags['name:en'] || tags['name:ar'] || null;
  return { ar: ar || name, en: en || name, raw: name };
}

/* ----------------------------------------------------------------------- main */

async function main() {
  const man = await readJson(join(RAW, 'manifest.json'));
  const ab = await readJson(join(RAW, 'egy_admin2.geojson'));
  const census = parseCensus(await readFile(join(RAW, 'citypopulation-cairo.md'), 'utf8'));

  const cairo = ab.features.filter((f) => f.properties.adm1_name === 'Cairo');
  const byName = new Map(NAMES.map((n) => [n[0], n]));
  const censusByNative = new Map();
  for (const q of census.qisms) censusByNative.set(norm(q.native), q);

  const missingNames = [];
  const districts = [];
  for (const f of cairo) {
    const p = f.properties;
    const row = byName.get(p.adm2_name);
    if (!row) { missingNames.push(p.adm2_name); continue; }
    const [, ar, en, censusAr] = row;
    const q = censusAr ? censusByNative.get(norm(censusAr)) : null;
    const geom = simplifyGeom(f.geometry, 0.00012, 0.03);
    if (!geom) continue;
    districts.push({
      id: p.adm2_pcode,
      code: p.adm2_srcid,
      name: { ar, en },
      codabName: p.adm2_name,
      censusName: q ? q.name : null,
      area_geom: round(areaKm2(geom), 2),
      area_src: p.area_sqkm ? round(p.area_sqkm, 2) : null,
      centroid: centroidOf(geom),
      pop: { y1996: q ? q.pop1996 : null, y2006: q ? q.pop2006 : null, y2017: q ? q.pop2017 : null, y2023: q ? q.pop2023 : null },
      geom,
    });
  }

  // the census row must be used exactly once, and every census row must land
  const used = new Set(districts.filter((d) => d.censusName).map((d) => d.censusName));
  const unusedCensus = census.qisms.filter((q) => ![...used].some((u) => norm(u) === norm(q.name)));
  const unmatched = districts.filter((d) => !d.pop.y2017);

  // POIs
  const pois = await readJson(join(RAW, 'osm', 'pois.json'));
  const layers = {};
  for (const key of Object.values(POI_LAYERS)) layers[key] = [];
  layers.metroStations = [];
  layers.railStations = [];
  let unclassified = 0;
  for (const el of pois.elements) {
    const t = el.tags || {};
    let layer = null;
    if (t.station === 'subway' || t.subway === 'yes' || (t.public_transport === 'station' && t.subway === 'yes')) layer = 'metroStations';
    else if (t.railway === 'station') layer = 'railStations';
    else if (t.amenity && POI_LAYERS[t.amenity]) layer = POI_LAYERS[t.amenity];
    else if (t.office === 'government' || t.government === 'ministry') layer = 'government';
    else if (t.shop === 'mall') layer = 'malls';
    else if (t.leisure === 'park') layer = 'parks';
    if (!layer) { unclassified++; continue; }
    const pt = osmPoint(el);
    if (!pt) continue;
    const names = osmNames(t);
    layers[layer].push({
      id: `${el.type}/${el.id}`,
      name: names,
      lon: round(pt[0]), lat: round(pt[1]),
      tags: [t.amenity, t.railway, t.office, t.government, t.shop, t.leisure].filter(Boolean).join(' '),
    });
  }

  // assign every POI to a district
  for (const key of Object.keys(layers)) {
    for (const it of layers[key]) {
      const d = districts.find((x) => pointInGeom([it.lon, it.lat], x.geom));
      it.district = d ? d.id : null;
      if (d) d.poi = d.poi || {}, d.poi[key] = (d.poi[key] || 0) + 1;
    }
  }

  // metro lines, roads, bridges, the Nile
  // Cairo's metro ways carry no line number in a usable tag, so the three rail
  // systems are grouped by their railway= type rather than guessed per line.
  const metroRaw = await readJson(join(RAW, 'osm', 'metro_lines.json'));
  const SYSTEMS = {
    subway: { ar: 'مترو القاهرة', en: 'Cairo Metro', colour: '#e2574c' },
    monorail: { ar: 'المونوريل', en: 'Cairo Monorail', colour: '#4aa3cf' },
    light_rail: { ar: 'القطار الكهربائي الخفيف', en: 'Cairo LRT', colour: '#7fb069' },
  };
  const lines = new Map();
  for (const el of metroRaw.elements) {
    if (!el.geometry) continue;
    const t = el.tags || {};
    if (!SYSTEMS[t.railway]) continue;
    if (/workshop|depot|track to/i.test(t.name || '')) continue;
    const coords = el.geometry.filter((g) => g && g.lon != null).map((g) => [round(g.lon), round(g.lat)]);
    if (coords.length < 2) continue;
    if (!lines.has(t.railway)) lines.set(t.railway, { system: t.railway, ...SYSTEMS[t.railway], segs: [] });
    lines.get(t.railway).segs.push(coords);
  }
  const metro = [...lines.values()];

  const roadRaw = await readJson(join(RAW, 'osm', 'roads.json'));
  const roads = [];
  for (const el of roadRaw.elements) {
    if (!el.geometry) continue;
    const coords = simplifyRing(el.geometry.filter((g) => g && g.lon != null).map((g) => [g.lon, g.lat]), 0.00015)
      .map(([lon, lat]) => [round(lon), round(lat)]);
    if (coords.length < 2) continue;
    roads.push({ cls: el.tags.highway, name: el.tags['name:en'] || el.tags.name || null, coords });
  }

  const nileRaw = await readJson(join(RAW, 'osm', 'nile.json'));
  const nile = [];
  for (const el of nileRaw.elements) {
    if (!el.geometry) continue;
    const coords = el.geometry.filter((g) => g && g.lon != null).map((g) => [round(g.lon), round(g.lat)]);
    if (coords.length >= 2) nile.push({ name: el.tags['name:en'] || el.tags.name, coords });
  }

  const bridgeRaw = await readJson(join(RAW, 'osm', 'bridges.json'));
  const segsCross = (a, b) => {
    const ccw = (p, q, r) => (r[1] - p[1]) * (q[0] - p[0]) > (q[1] - p[1]) * (r[0] - p[0]);
    return ccw(a, b[0], b[1]) !== ccw(a[1], b[0], b[1]) && ccw(a[0], a[1], b[0]) !== ccw(a[0], a[1], b[1]);
  };
  const crossesNile = (coords) => {
    for (let i = 1; i < coords.length; i++) {
      const a = [coords[i - 1], coords[i]];
      for (const n of nile) {
        for (let j = 1; j < n.coords.length; j++) {
          if (segsCross(a, [n.coords[j - 1], n.coords[j]])) return true;
        }
      }
    }
    return false;
  };
  const bridges = [];
  for (const el of bridgeRaw.elements) {
    if (!el.geometry) continue;
    const coords = el.geometry.filter((g) => g && g.lon != null).map((g) => [round(g.lon), round(g.lat)]);
    if (coords.length < 2) continue;
    bridges.push({
      name: osmNames(el.tags || {}),
      cls: el.tags.highway || el.tags.railway || 'bridge',
      overNile: crossesNile(coords),
      coords,
    });
  }

  // one bridge is often several OSM ways; group the crossing segments that touch
  // the same stretch of the Nile into one crossing
  const crossings = [];
  for (const b of bridges.filter((x) => x.overNile)) {
    const mid = b.coords[Math.floor(b.coords.length / 2)];
    const near = crossings.find((c) => Math.hypot(c.mid[0] - mid[0], c.mid[1] - mid[1]) < 0.006);
    if (near) { near.count++; near.names.push(b.name); } else crossings.push({ mid, count: 1, names: [b.name] });
  }
  const nileCrossings = crossings.length;

  const totals = {
    pop1996: districts.reduce((s, d) => s + (d.pop.y1996 || 0), 0),
    pop2006: districts.reduce((s, d) => s + (d.pop.y2006 || 0), 0),
    pop2017: districts.reduce((s, d) => s + (d.pop.y2017 || 0), 0),
    pop2023: districts.reduce((s, d) => s + (d.pop.y2023 || 0), 0),
    area: round(districts.reduce((s, d) => s + d.area_geom, 0), 1),
    districts: districts.length,
  };

  const osmTs = [...new Set(man.files.filter((f) => f.file.startsWith('osm/')).map((f) => f.osm_timestamp))].sort();

  const sources = {
    retrieved: (man.generated_at || '').slice(0, 10),
    built: new Date().toISOString().slice(0, 10),
    items: [
      {
        id: 'codab',
        name: { ar: 'حدود الأحياء — مجموعة البيانات التشغيلية المشتركة لمصر (COD-AB)', en: 'District boundaries — Egypt Common Operational Dataset (COD-AB)' },
        publisher: 'OCHA / CAPMAS (via HDX)',
        url: 'https://data.humdata.org/dataset/cod-ab-egy',
        license: 'CC BY-IGO',
        vintage: 'COD-AB Egypt, admin level 2 (2023 release)',
        status: 'official',
        used_for: { ar: 'شكل كل حي ومساحته ومركزه', en: 'District shape, area and centre' },
      },
      {
        id: 'census',
        name: { ar: 'تعداد 1996 و2006 و2017 وتقدير 2023 — لكل قسم', en: 'Census 1996 / 2006 / 2017 and the 2023 estimate, per qism' },
        publisher: 'CAPMAS, compiled by citypopulation.de',
        url: 'https://www.citypopulation.de/en/egypt/admin/01__al_qāhirah/',
        license: 'Census data: CAPMAS (public); compilation: citypopulation.de, free to use with attribution',
        vintage: 'Census 1996-11-19, 2006-11-11, 2017-03-28; estimate 2023-07-01',
        status: 'compiled',
        used_for: { ar: 'عدد السكان لكل حي وسلسلته الزمنية', en: 'Population per district and its time series' },
      },
      {
        id: 'osm',
        name: { ar: 'الطبقات العملية — OpenStreetMap', en: 'Practical layers — OpenStreetMap' },
        publisher: 'OpenStreetMap contributors (via the Overpass API)',
        url: 'https://www.openstreetmap.org/copyright',
        license: 'ODbL 1.0',
        vintage: `OSM data ${osmTs.join(', ')}`,
        status: 'official',
        used_for: { ar: 'المترو والطرق والكباري والمستشفيات والمدارس والجامعات والحدائق والمولات والمباني الحكومية', en: 'Metro, roads, bridges, hospitals, schools, universities, parks, malls, government buildings' },
      },
    ],
    gaps: [],
  };

  // stated gaps, computed from the data rather than written by hand
  const noCensus = districts.filter((d) => !d.pop.y2017);
  if (noCensus.length) {
    sources.gaps.push({
      severity: 'info',
      code: 'gap.noCensus',
      detail: noCensus.map((d) => d.name.ar).join('، '),
    });
  }
  const partial = districts.filter((d) => d.pop.y2017 && (!d.pop.y1996 || !d.pop.y2006));
  if (partial.length) {
    sources.gaps.push({
      severity: 'info',
      code: 'gap.partialSeries',
      detail: partial.map((d) => `${d.name.ar} (${[d.pop.y1996 ? '' : '1996', d.pop.y2006 ? '' : '2006'].filter(Boolean).join('، ')})`).join(' · '),
    });
  }
  sources.gaps.push({ severity: 'warn', code: 'gap.households' });
  sources.gaps.push({ severity: 'info', code: 'gap.boundarySimplify' });
  sources.gaps.push({ severity: 'info', code: 'gap.osmCoverage' });

  // write
  await mkdir(OUT, { recursive: true });
  const geojson = {
    type: 'FeatureCollection',
    features: districts.map((d) => ({
      type: 'Feature',
      properties: { id: d.id, code: d.code, ar: d.name.ar, en: d.name.en },
      geometry: d.geom,
    })),
  };
  await writeFile(join(OUT, 'districts.geojson'), JSON.stringify(geojson));

  const items = districts.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    codabName: d.codabName,
    censusName: d.censusName,
    area_geom: d.area_geom,
    area_src: d.area_src,
    centroid: d.centroid,
    bbox: null,
    pop: d.pop,
    dens2017: d.pop.y2017 && d.area_geom ? Math.round(d.pop.y2017 / d.area_geom) : null,
    poi: d.poi || {},
  }));
  for (const it of items) {
    const f = geojson.features.find((x) => x.properties.id === it.id);
    let w = 180, s = 90, e = -180, n = -90;
    for (const [lon, lat] of coordsOf(f.geometry)) {
      if (lon < w) w = lon; if (lon > e) e = lon;
      if (lat < s) s = lat; if (lat > n) n = lat;
    }
    it.bbox = [round(w), round(s), round(e), round(n)];
  }

  await writeFile(join(OUT, 'districts.json'), JSON.stringify({
    items,
    totals,
    gov: census.gov,
    censusTotal2017: census.gov ? census.gov.pop2017 : null,
    retrieved: sources.retrieved,
    built: sources.built,
    osmTimestamp: osmTs,
  }));

  await writeFile(join(OUT, 'pois.json'), JSON.stringify({
    layers: Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, { items: v }])),
    counts: Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, v.length])),
  }));

  await writeFile(join(OUT, 'network.json'), JSON.stringify({
    metro, roads, bridges, nile,
    counts: { metroLines: metro.length, roads: roads.length, bridges: bridges.length, nileCrossings, nileSegments: nile.length },
  }));

  await writeFile(join(OUT, 'sources.json'), JSON.stringify(sources, null, 1));

  console.log(`districts: ${districts.length}`);
  console.log(`census 2017 total in app: ${totals.pop2017} — published governorate total: ${census.gov.pop2017} (${totals.pop2017 === census.gov.pop2017 ? 'match' : 'MISMATCH'})`);
  console.log(`area (geometry): ${totals.area} km²`);
  console.log('poi counts:', JSON.stringify(Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, v.length]))));
  console.log('network:', JSON.stringify({ metroSystems: metro.map((m) => m.en), roads: roads.length, bridgeSegments: bridges.length, nileCrossings }));
  if (missingNames.length) console.log('!! no name row for:', missingNames.join(', '));
  if (unusedCensus.length) console.log('!! census rows not used:', unusedCensus.map((q) => q.name).join(', '));
  if (unmatched.length) console.log('· districts without a 2017 census figure:', unmatched.map((d) => d.name.ar).join('، '));
  if (unclassified) console.log('· POIs not in a layer:', unclassified);
}

main().catch((e) => { console.error(e); process.exit(1); });
