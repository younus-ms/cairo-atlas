/* app.js — state, data loading, metrics, search, tooltip, exports, wiring. */
(function () {
  const Atlas = window.Atlas;
  const I = Atlas.i18n;
  const G = Atlas.geo;
  const UI = Atlas.ui;
  const t = (k) => I.t(k);

  const DATA_FILES = ['districts.json', 'districts.geojson', 'pois.json', 'network.json', 'sources.json', 'manifest.json'];
  const DEFAULT_LANG = 'ar';
  const YEARS = [1996, 2006, 2017, 2023];
  const POP_KEY = { 1996: 'y1996', 2006: 'y2006', 2017: 'y2017', 2023: 'y2023' };

  const state = {
    metric: 'pop2017',
    popYear: 2017,
    lang: DEFAULT_LANG,
    defaultLang: DEFAULT_LANG,
    layers: {
      grid: true, borders: true, labels: true,
      metro: true, metroStations: true, railStations: false,
      hospitals: true, schools: false, universities: true, police: false, fire: false,
      parks: true, malls: false, government: false,
      roads: true, bridges: false, nile: true,
    },
    selection: null,
    tableSort: { key: 'p2017', dir: 'desc' },
  };

  let data = null;
  let map = null;
  let metrics = [];
  let searchIndex = [];

  /* --------------------------------------------------------------- loading */

  async function loadData() {
    if (window.__ATLAS_DATA__) return window.__ATLAS_DATA__;
    const out = {};
    const results = await Promise.all(DATA_FILES.map(async (f) => {
      const res = await fetch('../data/' + f);
      if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
      return [f, await res.json()];
    }));
    for (const [f, json] of results) out[f] = json;
    return out;
  }

  function unpack(raw) {
    return {
      districts: raw['districts.json'],
      geojson: raw['districts.geojson'],
      pois: raw['pois.json'],
      network: raw['network.json'],
      sources: raw['sources.json'],
      manifest: raw['manifest.json'],
      retrieved: raw['districts.json'].retrieved,
      built: raw['districts.json'].built,
      osm: raw['districts.json'].osmTimestamp || [],
    };
  }

  /* --------------------------------------------------------------- metrics */

  const popAt = (d, year) => d.pop[POP_KEY[year]];

  function buildMetricDefs() {
    const def = (id, get, scale, format, vintage) => {
      const m = { id, get, scale, format, vintageLabel: vintage };
      m.colorOf = (d) => (m._scale ? m._scale.fn(get(d)) : '#2a2f36');
      return m;
    };
    const count = (k) => (d) => (d.poi && d.poi[k]) || 0;
    return [
      def('pop2017', (d) => popAt(d, 2017), 'sqrt', (v) => I.num(v) + ' ' + t('unit.person'), '2017'),
      def('dens', (d) => d.dens2017, 'log', (v) => I.num(v) + ' ' + t('unit.perKm2'), '2017'),
      def('pop2023', (d) => popAt(d, 2023), 'sqrt', (v) => I.num(v) + ' ' + t('unit.person'), '2023'),
      def('pop1996', (d) => popAt(d, 1996), 'sqrt', (v) => I.num(v) + ' ' + t('unit.person'), '1996'),
      def('pop2006', (d) => popAt(d, 2006), 'sqrt', (v) => I.num(v) + ' ' + t('unit.person'), '2006'),
      def('area', (d) => d.area_geom, 'linear', (v) => I.num(v, 1) + ' ' + t('unit.km2'), t('metric.boundary')),
      def('hospitals', count('hospitals'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('schools', count('schools'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('universities', count('universities'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('parks', count('parks'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('malls', count('malls'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('government', count('government'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('police', count('police'), 'sqrt', (v) => I.num(v), t('metric.osm')),
      def('metroStations', count('metroStations'), 'sqrt', (v) => I.num(v), t('metric.osm')),
    ];
  }

  const currentMetric = () => metrics.find((m) => m.id === state.metric) || metrics[0];

  function refreshScales() {
    for (const m of metrics) m._scale = G.colorScale(data.districts.items.map(m.get), m.scale);
  }

  /* ---------------------------------------------------------------- render */

  function renderAll() {
    UI.applyI18n();
    UI.buildMetrics(document.getElementById('metric'), metrics, state.metric, onMetricChange);
    UI.buildTimeline(document.getElementById('timeline'), YEARS, state.popYear, (y) => {
      state.popYear = y;
      const id = 'pop' + y;
      if (metrics.some((m) => m.id === id)) {
        state.metric = id;
        document.getElementById('metric').value = id;
        onMetricChange(id);
      }
    });
    document.getElementById('metric-note').textContent = t('timeline.title');
    UI.buildLayers(document.getElementById('layers'), state.layers, layerCounts(), onLayerChange);
    renderMetricSide();
    renderDetail();
    renderCity();
    map.setLayers(state.layers);
    map.setMetric(currentMetric());
    map.paint();
    renderStatus();
  }

  function renderMetricSide() {
    const m = currentMetric();
    const scale = m._scale || G.colorScale(data.districts.items.map(m.get), m.scale);
    m._scale = scale;
    UI.renderLegend(document.getElementById('legend'), scale, m);
    UI.renderRank(document.getElementById('rank'), data.districts.items, m,
      state.selection && state.selection.type === 'district' ? state.selection.id : null,
      (id) => select({ type: 'district', id }, true));
  }

  function seriesPoints(d) {
    return YEARS
      .map((y) => [y, popAt(d, y)])
      .filter((p) => Number.isFinite(p[1]));
  }

  function renderDetail() {
    UI.renderDetail(document.getElementById('detail'), state.selection, {
      data, sources: data.sources, seriesPoints,
      onFocus: (d) => map.focus(d.centroid[0], d.centroid[1], 5),
      onPickDistrict: (id) => select({ type: 'district', id }, true),
    });
  }

  function renderCity() {
    UI.renderCity(document.getElementById('continent'), document.getElementById('continent-chart'), data);
  }

  function layerCounts() {
    const c = data.pois.counts || {};
    const n = data.network.counts || {};
    return {
      metro: n.metroLines, metroStations: c.metroStations, railStations: c.railStations,
      hospitals: c.hospitals, schools: c.schools, universities: c.universities,
      police: c.police, fire: c.fire, parks: c.parks, malls: c.malls,
      government: c.government, roads: n.roads, bridges: n.bridges, nile: n.nileSegments,
    };
  }

  function renderStatus() {
    if (!map || !data) return;
    const counts = layerCounts();
    let visible = 0, total = 0;
    for (const k of Object.keys(counts)) {
      if (k === 'roads' || k === 'bridges' || k === 'nile' || k === 'metro') continue;
      total += counts[k] || 0;
      if (state.layers[k]) visible += counts[k] || 0;
    }
    document.getElementById('status-visible').textContent =
      `${t('status.visible')}: ${I.num(visible + data.districts.items.length)} ${t('status.of')} ${I.num(total + data.districts.items.length)}`;
    document.getElementById('status-zoom').textContent = `${t('status.zoom')} ${I.num(map.zoomLevel(), 1)}×`;
    document.getElementById('status-built').textContent = `${t('status.data')} ${data.retrieved} · ${t('status.built')} ${data.built}`;
  }

  /* --------------------------------------------------------------- actions */

  function onMetricChange(id) {
    state.metric = id;
    const m = currentMetric();
    m._scale = G.colorScale(data.districts.items.map(m.get), m.scale);
    const year = /^pop(\d{4})$/.exec(id);
    if (year) state.popYear = Number(year[1]);
    map.setMetric(m);
    renderMetricSide();
    UI.buildTimeline(document.getElementById('timeline'), YEARS, state.popYear, (y) => {
      state.popYear = y;
      const pid = 'pop' + y;
      if (metrics.some((x) => x.id === pid)) {
        state.metric = pid;
        document.getElementById('metric').value = pid;
        onMetricChange(pid);
      }
    });
    renderStatus();
  }

  function onLayerChange(key, on) {
    state.layers[key] = on;
    map.setLayers(state.layers);
    renderStatus();
  }

  function select(sel, focus) {
    state.selection = sel;
    if (sel && sel.type === 'district') {
      map.select(sel);
      if (focus) {
        const d = data.districts.items.find((x) => x.id === sel.id);
        if (d) map.focus(d.centroid[0], d.centroid[1], 4);
      }
    } else if (sel) {
      map.select(sel);
      map.focus(sel.item.lon, sel.item.lat, 6);
    } else {
      map.select(null);
    }
    renderDetail();
    renderMetricSide();
  }

  /* --------------------------------------------------------------- tooltip */

  function showTooltip(hit, ev) {
    const tip = document.getElementById('tooltip');
    if (!hit || !ev) { tip.hidden = true; return; }
    const m = currentMetric();
    let html = '';
    if (hit.kind === 'district') {
      const d = hit.district;
      const v = m.get(d);
      html = `<b>${UI.escapeHtml(I.pick(d, 'name'))}</b><br>
        <span class="tt-sub">${t('metric.' + m.id)} · ${m.vintageLabel || ''}</span><br>${Number.isFinite(v) ? m.format(v) : '—'}`;
    } else {
      const it = hit.item;
      const d = it.district ? data.districts.items.find((x) => x.id === it.district) : null;
      html = `<b>${UI.escapeHtml(I.pick(it, 'name') || t('detail.unnamed'))}</b><br>
        <span class="tt-sub">${UI.escapeHtml(t('layers.' + hit.kind))}</span><br>${UI.escapeHtml(d ? I.pick(d, 'name') : '')}`;
    }
    tip.innerHTML = html;
    tip.hidden = false;
    const wrap = document.getElementById('mapwrap').getBoundingClientRect();
    const x = ev.clientX - wrap.left, y = ev.clientY - wrap.top;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > wrap.width - 8) left = x - w - 14;
    if (top + h > wrap.height - 8) top = y - h - 14;
    tip.style.left = Math.max(6, left) + 'px';
    tip.style.top = Math.max(6, top) + 'px';
  }

  /* ---------------------------------------------------------------- search */

  function buildSearchIndex() {
    const idx = [];
    for (const d of data.districts.items) {
      idx.push({
        kind: 'district', label: I.pick(d, 'name'),
        alt: `${d.name.ar} ${d.name.en} ${d.codabName || ''} ${d.censusName || ''} ${d.code}`,
        sub: t('search.district'),
        sel: { type: 'district', id: d.id },
      });
    }
    for (const [layer, payload] of Object.entries(data.pois.layers)) {
      for (const it of payload.items) {
        idx.push({
          kind: layer,
          label: I.pick(it, 'name') || t('detail.unnamed'),
          alt: `${(it.name && it.name.ar) || ''} ${(it.name && it.name.en) || ''} ${it.tags || ''}`,
          sub: t('layers.' + layer),
          sel: { type: layer, item: it },
        });
      }
    }
    for (const e of idx) e._n = G.norm(e.label + ' ' + e.alt);
    searchIndex = idx;
  }

  function runSearch(q) {
    const box = document.getElementById('searchresults');
    const query = G.norm(q);
    if (query.length < 2) { box.hidden = true; return; }
    const hits = searchIndex
      .filter((e) => e._n.includes(query))
      .sort((a, b) => (a.kind === 'district' ? -1 : 0) - (b.kind === 'district' ? -1 : 0) || a.label.length - b.label.length)
      .slice(0, 14);
    if (!hits.length) {
      box.innerHTML = `<div class="sr-empty">${t('search.noResults')}</div>`;
      box.hidden = false;
      return;
    }
    box.innerHTML = hits.map((h, i) =>
      `<button type="button" class="sr-item" data-i="${i}">
        <span class="sr-kind">${UI.escapeHtml(h.sub)}</span>
        <span>${UI.escapeHtml(h.label)}</span>
      </button>`).join('');
    box.hidden = false;
    box.querySelectorAll('.sr-item').forEach((btn) => {
      btn.onclick = () => {
        const h = hits[Number(btn.dataset.i)];
        box.hidden = true;
        document.getElementById('search').value = '';
        select(h.sel, true);
      };
    });
  }

  /* --------------------------------------------------------------- exports */

  function allPoiRows() {
    const rows = [];
    for (const [layer, payload] of Object.entries(data.pois.layers)) {
      for (const it of payload.items) {
        const d = it.district ? data.districts.items.find((x) => x.id === it.district) : null;
        rows.push([layer, I.pick(it, 'name') || '', d ? d.name.ar : '', d ? d.name.en : '', it.lon, it.lat, it.tags || '']);
      }
    }
    return rows;
  }

  function buildExportMenu(anchor) {
    const existing = document.getElementById('exportmenu');
    if (existing) { existing.remove(); return; }
    const menu = document.createElement('div');
    menu.id = 'exportmenu';
    menu.className = 'menu';
    const items = [
      [t('export.csv'), () => { UI.exportDistricts(data); UI.toast(t('export.done')); }],
      [t('export.points'), () => {
        UI.download(`cairo-atlas-pois-${new Date().toISOString().slice(0, 10)}.csv`,
          UI.toCSV(['layer', 'name', 'district_ar', 'district_en', 'lon', 'lat', 'osm_tags'], allPoiRows()),
          'text/csv;charset=utf-8');
        UI.toast(t('export.done'));
      }],
      [t('export.json'), () => {
        UI.download(`cairo-atlas-data-${new Date().toISOString().slice(0, 10)}.json`,
          JSON.stringify({
            districts: data.districts, geojson: data.geojson,
            pois: data.pois, network: data.network, sources: data.sources,
          }, null, 2), 'application/json');
        UI.toast(t('export.done'));
      }],
    ];
    for (const [label, fn] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.textContent = label;
      b.onclick = () => { menu.remove(); fn(); };
      menu.appendChild(b);
    }
    anchor.parentElement.appendChild(menu);
    const r = anchor.getBoundingClientRect();
    const pr = anchor.parentElement.getBoundingClientRect();
    menu.style.top = (r.bottom - pr.top + 6) + 'px';
    menu.style.left = (r.left - pr.left) + 'px';
    setTimeout(() => {
      const close = (e) => {
        if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('pointerdown', close); }
      };
      document.addEventListener('pointerdown', close);
    }, 0);
  }

  /* ------------------------------------------------------------- scale bar */

  function updateScaleBar() {
    if (!map || !map.view) return;
    const el = document.getElementById('scalebar');
    const lat = 30;
    const kmPerPx = (map.view.w / map.W) * 111.32 * Math.cos((lat * Math.PI) / 180);
    const target = kmPerPx * 110;
    const nice = [0.5, 1, 2, 5, 10, 20, 50].reduce(
      (best, v) => (Math.abs(v - target) < Math.abs(best - target) ? v : best), 0.5);
    const px = nice / kmPerPx;
    el.innerHTML = `<i style="width:${px.toFixed(0)}px"></i><span>${I.num(nice, nice < 1 ? 1 : 0)} km</span>`;
  }

  /* -------------------------------------------------------- language picker */

  function fillLangSelect() {
    const sel = document.getElementById('lang');
    sel.innerHTML = I.LANGS.map((l) => `<option value="${l.code}">${l.native}</option>`).join('');
    sel.value = state.lang;
    sel.onchange = () => setLang(sel.value, true);
  }

  function setLang(code, remember) {
    state.lang = I.set(code);
    if (remember) { try { localStorage.setItem('cairo-atlas.lang', state.lang); } catch (e) { /* ignore */ } }
    fillLangSelect();
    refreshScales();
    buildSearchIndex();
    renderAll();
    document.getElementById('lang').value = state.lang;
  }

  /* ------------------------------------------------------------------- boot */

  async function boot() {
    try {
      const raw = await loadData();
      data = unpack(raw);
    } catch (err) {
      document.getElementById('mapwrap').innerHTML =
        `<div style="padding:24px;color:#dc8f7c">${UI.escapeHtml(err.message)}</div>`;
      return;
    }

    await I.load();

    let savedLang = null, savedDefault = null;
    try {
      savedLang = localStorage.getItem('cairo-atlas.lang');
      savedDefault = localStorage.getItem('cairo-atlas.defaultLang');
    } catch (e) { /* ignore */ }
    state.defaultLang = savedDefault || DEFAULT_LANG;
    const qLang = new URLSearchParams(location.search).get('lang');
    state.lang = I.set(qLang || savedLang || state.defaultLang);

    metrics = buildMetricDefs();
    refreshScales();

    if (window.innerWidth <= 860) document.body.classList.add('panel-hidden');

    map = new Atlas.Map(document.getElementById('map'), {
      onSelect: (sel) => select(sel),
      onHover: showTooltip,
      onView: () => { renderStatus(); updateScaleBar(); },
    });
    map.setData({
      geojson: data.geojson, districts: data.districts, pois: data.pois, network: data.network,
    });
    map.setLayers(state.layers);
    map.setMetric(currentMetric());

    fillLangSelect();
    buildSearchIndex();
    renderAll();

    // open on the most populous district so the panel is never empty
    const top = [...data.districts.items].sort((a, b) => (b.pop.y2017 || 0) - (a.pop.y2017 || 0))[0];
    if (top) select({ type: 'district', id: top.id });

    document.getElementById('btn-export').onclick = (e) => buildExportMenu(e.currentTarget);
    document.getElementById('btn-sources').onclick = () => {
      UI.renderSources(document.getElementById('sources-body'), data.sources, {
        retrieved: data.retrieved, built: data.built, files: (data.manifest && data.manifest.files) || [],
      });
      document.getElementById('dlg-sources').showModal();
    };
    document.getElementById('btn-about').onclick = () => {
      UI.renderAbout(document.getElementById('about-body'),
        { retrieved: data.retrieved, built: data.built, version: '1.0.0', osm: data.osm },
        state.lang, state.defaultLang,
        (code) => {
          state.defaultLang = code;
          try { localStorage.setItem('cairo-atlas.defaultLang', code); } catch (e) { /* ignore */ }
          UI.toast(t('about.defaultLang') + ': ' + code);
        });
      document.getElementById('dlg-about').showModal();
    };
    document.getElementById('btn-export-table').onclick = () => { UI.exportDistricts(data); UI.toast(t('export.done')); };

    const sortHandler = (key) => {
      state.tableSort = { key, dir: state.tableSort.key === key && state.tableSort.dir === 'desc' ? 'asc' : 'desc' };
      UI.renderTable(document.getElementById('table-body'), data, state.tableSort, sortHandler);
    };
    document.getElementById('btn-table').onclick = () => {
      UI.renderTable(document.getElementById('table-body'), data, state.tableSort, sortHandler);
      document.getElementById('dlg-table').showModal();
    };

    document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
    document.querySelectorAll('dialog').forEach((d) => {
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    });

    document.getElementById('btn-zoom-in').onclick = () => map.zoomBy(1.6);
    document.getElementById('btn-zoom-out').onclick = () => map.zoomBy(1 / 1.6);
    document.getElementById('btn-reset').onclick = () => map.reset();
    document.getElementById('btn-panel').onclick = () => document.body.classList.toggle('panel-hidden');

    const input = document.getElementById('search');
    let searchTimer = null;
    input.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runSearch(input.value), 120);
    });
    input.addEventListener('focus', () => { if (input.value.trim().length >= 2) runSearch(input.value); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.getElementById('searchresults').hidden = true;
      if (e.key === '/' && document.activeElement !== input) { e.preventDefault(); input.focus(); }
    });
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.searchwrap')) document.getElementById('searchresults').hidden = true;
    });

    const q = new URLSearchParams(location.search).get('q');
    if (q) { document.getElementById('search').value = q; runSearch(q); }
    if (location.hash === '#sources') document.getElementById('btn-sources').click();
    if (location.hash === '#table') document.getElementById('btn-table').click();
    if (location.hash === '#about') document.getElementById('btn-about').click();
    if (location.hash === '#detail') {
      const card = document.getElementById('detail-card');
      if (card) setTimeout(() => card.scrollIntoView({ block: 'start' }), 60);
    }
  }

  // Android shell hook: the hardware back button asks this first. It closes an
  // open dialog, then clears the selection, and only an empty screen returns ''
  // so the shell can leave the app.
  window.AtlasBridge = {
    back: function () {
      const open = document.querySelector('dialog[open]');
      if (open) { open.close(); return 'dialog'; }
      const box = document.getElementById('searchresults');
      if (box && !box.hidden) { box.hidden = true; return 'search'; }
      if (state.selection) { select(null); return 'selection'; }
      return '';
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
