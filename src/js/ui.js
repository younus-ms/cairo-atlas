/* ui.js — sidebar widgets, detail panel, dialogs, table, sources and exports. */
(function () {
  const Atlas = (window.Atlas = window.Atlas || {});
  const I = Atlas.i18n;
  const C = Atlas.charts;
  const esc = C.escapeHtml;
  const t = (k) => I.t(k);

  /* ------------------------------------------------------------ static text */

  function applyI18n(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = t(n.dataset.i18n); });
    root.querySelectorAll('[data-i18n-ph]').forEach((n) => { n.placeholder = t(n.dataset.i18nPh); });
    root.querySelectorAll('[data-i18n-title]').forEach((n) => { n.title = t(n.dataset.i18nTitle); });
  }

  /* ----------------------------------------------------------------- widgets */

  function buildMetrics(select, metrics, current, onChange) {
    select.innerHTML = '';
    for (const m of metrics) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = t('metric.' + m.id);
      if (m.id === current) o.selected = true;
      select.appendChild(o);
    }
    select.onchange = () => onChange(select.value);
  }

  function buildTimeline(container, years, current, onPick) {
    container.innerHTML = '';
    for (const y of years) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tchip' + (y === current ? ' is-on' : '');
      b.textContent = I.num(y);
      b.onclick = () => onPick(y);
      container.appendChild(b);
    }
  }

  function buildLayers(container, layers, counts, onChange) {
    container.innerHTML = '';
    for (const key of Object.keys(layers)) {
      const label = document.createElement('label');
      label.className = 'layer-toggle';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = layers[key];
      input.onchange = () => onChange(key, input.checked);
      const span = document.createElement('span');
      span.textContent = t('layers.' + key);
      label.append(input, span);
      if (counts && counts[key] != null) {
        const c = document.createElement('span');
        c.className = 'layer-count';
        c.textContent = I.num(counts[key]);
        label.append(c);
      }
      container.appendChild(label);
    }
  }

  function renderLegend(container, scale, metric) {
    container.innerHTML = `
      <div class="legend-bar"></div>
      <div class="legend-scale">
        <span>${metric.format(scale.min)}</span>
        <span>${metric.format(scale.max)}</span>
      </div>
      <div class="legend-extra"><span class="legend-chip">${esc(t('metric.vintage'))}: ${esc(metric.vintageLabel || '—')}</span></div>`;
  }

  function renderRank(container, items, metric, selectedId, onPick) {
    const rows = items
      .map((d) => ({
        key: d.id,
        label: I.pick(d, 'name'),
        value: metric.get(d),
        color: metric.colorOf ? metric.colorOf(d) : undefined,
      }))
      .sort((a, b) => {
        const av = Number.isFinite(a.value) ? a.value : -Infinity;
        const bv = Number.isFinite(b.value) ? b.value : -Infinity;
        return bv - av;
      });
    C.bars(container, rows, { selected: selectedId, format: (v) => metric.format(v), onPick });
  }

  /* ------------------------------------------------------------------ detail */

  const tile = (label, value, unit) => `<div class="tile"><span class="tile-label">${esc(label)}</span>
      <span class="tile-value">${value}</span> <span class="tile-unit">${esc(unit || '')}</span></div>`;

  const kv = (label, value) => `<dt>${esc(label)}</dt><dd>${value}</dd>`;

  function chips(ids, sources) {
    const items = sources.items.filter((s) => ids.includes(s.id));
    if (!items.length) return '';
    return `<div class="srcchips">${items.map((s) =>
      `<a class="srchip" data-status="${s.status}" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(I.pick(s, 'name').split('—')[0].trim())}</a>`).join('')}</div>`;
  }

  /** "value (year)" — every figure in the panel carries the year it belongs to. */
  function withYear(v, year, digits, unitKey) {
    if (!Number.isFinite(v)) return '—';
    const unit = unitKey ? ' ' + t('unit.' + unitKey) : '';
    return `${I.num(v, digits)}${unit}${year ? ` <span class="yr">${I.num(year)}</span>` : ''}`;
  }

  const LAYER_LABEL = (k) => t('layers.' + k);

  function renderDetail(container, sel, ctx) {
    const { data, sources, onFocus, onPickDistrict, seriesPoints } = ctx;
    if (!sel) {
      container.innerHTML = `<p class="detail-empty">${t('detail.empty')}</p>`;
      return;
    }

    if (sel.type === 'district') {
      const d = data.districts.items.find((x) => x.id === sel.id);
      if (!d) return;
      const p = d.pop;
      const series = seriesPoints(d);
      const poiRows = Object.keys(d.poi || {}).length
        ? Object.entries(d.poi).sort((a, b) => b[1] - a[1])
            .map(([k, v]) => kv(LAYER_LABEL(k), I.num(v))).join('')
        : `<dt>${esc(t('detail.poi'))}</dt><dd>${esc(t('detail.noPoi'))}</dd>`;
      container.innerHTML = `
        <div class="detail-head">
          <h3>${esc(I.pick(d, 'name'))}</h3>
          <span class="detail-code">${esc(d.code || '')}</span>
        </div>
        ${!p.y2017 ? `<div class="area-warn">${esc(t('gap.noCensusShort'))}</div>` : ''}
        <div class="tiles">
          ${tile(`${t('detail.pop')} 2017`, p.y2017 ? I.num(p.y2017) : '—', t('unit.person'))}
          ${tile(t('detail.dens'), d.dens2017 ? I.num(d.dens2017) : '—', t('unit.perKm2'))}
          ${tile(t('detail.area'), I.num(d.area_geom, 1), t('unit.km2'))}
          ${tile(t('detail.households'), '—', '')}
        </div>
        <dl class="kv">
          ${kv(`${t('detail.pop')} 1996`, p.y1996 ? I.num(p.y1996) : '—')}
          ${kv(`${t('detail.pop')} 2006`, p.y2006 ? I.num(p.y2006) : '—')}
          ${kv(`${t('detail.pop')} 2017`, p.y2017 ? I.num(p.y2017) : '—')}
          ${kv(`${t('detail.pop')} 2023`, p.y2023 ? `${I.num(p.y2023)} <span class="yr">${esc(t('detail.estimate'))}</span>` : '—')}
          ${kv(t('detail.areaSrc'), d.area_src ? `${I.num(d.area_src, 1)} ${t('unit.km2')}` : '—')}
          ${kv(t('detail.code'), esc(d.code || '—'))}
          ${kv(t('detail.pcode'), esc(d.id))}
          ${kv(t('detail.censusName'), esc(d.censusName || '—'))}
        </dl>
        <h3 class="subhead">${t('detail.history')}</h3>
        <div class="detail-chart" id="chart-pop"></div>
        <h3 class="subhead">${t('detail.poi')}</h3>
        <dl class="kv">${poiRows}</dl>
        <div class="srcchips"><a class="srchip" href="#" id="detail-focus">${t('detail.zoom')}</a></div>
        <p class="note">${t('detail.sources')}</p>
        ${chips(['codab', 'census'], sources)}`;

      const popEl = container.querySelector('#chart-pop');
      if (popEl && series.length > 1) {
        C.line(popEl, [{ name: 'pop', color: '#e0b44a', points: series }], {
          height: 110, area: true, xFormat: (v) => String(Math.round(v)), yFormat: (v) => I.compact(v),
        });
      } else if (popEl) {
        popEl.innerHTML = `<p class="note">${esc(t('gap.noSeries'))}</p>`;
      }
      const f = container.querySelector('#detail-focus');
      if (f) f.onclick = (e) => { e.preventDefault(); onFocus(d); };
      return;
    }

    // a point layer: hospital, school, station, park …
    const it = sel.item;
    const d = it.district ? data.districts.items.find((x) => x.id === it.district) : null;
    container.innerHTML = `
      <div class="detail-head"><h3>${esc(I.pick(it, 'name') || t('detail.unnamed'))}</h3></div>
      <p class="note" style="margin-top:0">${esc(LAYER_LABEL(sel.type))}</p>
      <dl class="kv">
        ${kv(t('detail.district'), d ? `<a href="#" id="pt-district">${esc(I.pick(d, 'name'))}</a>` : esc(t('detail.outside')))}
        ${kv(t('detail.osmTags'), esc(it.tags || '—'))}
        <dt>lat, lon</dt><dd>${I.num(it.lat, 5)}, ${I.num(it.lon, 5)}</dd>
      </dl>
      <p class="note">${t('detail.sources')}</p>
      ${chips(['osm'], sources)}`;
    const link = container.querySelector('#pt-district');
    if (link && d) link.onclick = (e) => { e.preventDefault(); onPickDistrict(d.id); };
  }

  /* --------------------------------------------------------------- city totals */

  function renderCity(cards, chartEl, data) {
    const tot = data.districts.totals;
    cards.innerHTML = `
      <div class="ncard"><b>${I.num(tot.pop2017)}</b><span>${t('cont.pop')} · 2017</span></div>
      <div class="ncard"><b>${I.num(tot.pop2023)}</b><span>${t('cont.pop')} · 2023 ${esc(t('detail.estimate'))}</span></div>
      <div class="ncard"><b>${I.num(tot.districts)}</b><span>${t('cont.districts')}</span></div>
      <div class="ncard"><b>${I.num(tot.area, 0)}</b><span>${t('cont.area')} ${t('unit.km2')}</span></div>`;
    const series = [
      [1996, tot.pop1996], [2006, tot.pop2006], [2017, tot.pop2017], [2023, tot.pop2023],
    ].filter((p) => Number.isFinite(p[1]));
    if (series.length > 1) {
      C.line(chartEl, [{ name: 'pop', color: '#4aa3cf', points: series }], {
        height: 116, xFormat: (v) => String(Math.round(v)), yFormat: (v) => I.compact(v),
      });
    } else chartEl.innerHTML = '';
  }

  /* ------------------------------------------------------------------- table */

  const POI_COLS = ['hospitals', 'schools', 'universities', 'police', 'fire', 'parks', 'malls', 'government', 'metroStations'];

  function columns() {
    return [
      { key: 'name', label: t('table.col.district'), get: (d) => I.pick(d, 'name'), text: true },
      { key: 'code', label: t('table.col.code'), get: (d) => d.code, text: true },
      { key: 'area', label: t('table.col.area'), get: (d) => d.area_geom, digits: 1 },
      { key: 'p1996', label: t('table.col.p1996'), get: (d) => d.pop.y1996 },
      { key: 'p2006', label: t('table.col.p2006'), get: (d) => d.pop.y2006 },
      { key: 'p2017', label: t('table.col.p2017'), get: (d) => d.pop.y2017 },
      { key: 'p2023', label: t('table.col.p2023'), get: (d) => d.pop.y2023 },
      { key: 'dens', label: t('table.col.dens'), get: (d) => d.dens2017 },
      ...POI_COLS.map((k) => ({ key: k, label: t('layers.' + k), get: (d) => (d.poi && d.poi[k]) || 0 })),
    ];
  }

  function renderTable(container, data, sort, onSort) {
    const cols = columns();
    const items = data.districts.items;
    const rows = [...items].sort((a, b) => {
      const col = cols.find((x) => x.key === sort.key) || cols[0];
      const av = col.get(a), bv = col.get(b);
      const d = col.text
        ? String(av || '').localeCompare(String(bv || ''), I.lang)
        : (Number.isFinite(av) ? av : -Infinity) - (Number.isFinite(bv) ? bv : -Infinity);
      return sort.dir === 'asc' ? d : -d;
    });
    const cell = (col, d) => {
      const v = col.get(d);
      if (col.text) return esc(v || '');
      return Number.isFinite(v) ? I.num(v, col.digits || 0) : '—';
    };
    const sum = (key) => items.reduce((s, d) => s + (Number.isFinite(key(d)) ? key(d) : 0), 0);
    container.innerHTML = `
      <p class="note" style="margin-top:0">${t('table.hint')}</p>
      <table class="dtable">
        <thead><tr>${cols.map((col) =>
          `<th data-key="${col.key}" aria-sort="${sort.key === col.key ? sort.dir : 'none'}">${esc(col.label)}${sort.key === col.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((d) => `<tr>${cols.map((col) => `<td>${cell(col, d)}</td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr>
          <td>${t('table.total')}</td><td></td>
          <td>${I.num(sum((d) => d.area_geom), 1)}</td>
          <td>${I.num(sum((d) => d.pop.y1996))}</td>
          <td>${I.num(sum((d) => d.pop.y2006))}</td>
          <td>${I.num(sum((d) => d.pop.y2017))}</td>
          <td>${I.num(sum((d) => d.pop.y2023))}</td>
          <td></td>
          ${POI_COLS.map((k) => `<td>${I.num(sum((d) => (d.poi && d.poi[k]) || 0))}</td>`).join('')}
        </tr></tfoot>
      </table>`;
    container.querySelectorAll('th').forEach((th) => { th.onclick = () => onSort(th.dataset.key); });
  }

  /* ----------------------------------------------------------------- sources */

  function renderSources(container, sources, meta) {
    const rows = sources.items.map((s) => `
      <tr>
        <td><b>${esc(I.pick(s, 'name'))}</b><br><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></td>
        <td>${esc(s.publisher)}<br><span class="faint">${esc(s.license)}</span></td>
        <td>${esc(s.vintage)}</td>
        <td><span class="badge" data-status="${s.status}">${t('status.' + s.status)}</span></td>
        <td>${esc(I.pick(s, 'used_for'))}</td>
      </tr>`).join('');
    const gaps = sources.gaps.map((g) => `
      <li data-severity="${g.severity}"><b>${g.severity === 'warn' ? t('sources.gaps') : 'info'}</b>${esc(t(g.code))}${g.detail ? `<br><span class="faint">${esc(g.detail)}</span>` : ''}</li>`).join('');
    const files = meta.files.map((f) => `
      <tr>
        <td>${esc(f.file)}</td>
        <td><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.url.length > 90 ? f.url.slice(0, 90) + '…' : f.url)}</a></td>
        <td>${I.num(f.bytes)}</td>
        <td class="mono">${esc((f.sha256 || '').slice(0, 16))}…</td>
        <td>${esc((f.fetched_at || '').slice(0, 10) || '—')}</td>
      </tr>`).join('');
    container.innerHTML = `
      <p class="note" style="margin-top:0">${t('sources.intro')}</p>
      <p class="note">${t('sources.retrieved')}: <b>${esc(meta.retrieved)}</b> · ${t('sources.built')}: <b>${esc(meta.built)}</b></p>
      <table class="src-table">
        <thead><tr>
          <th>${t('sources.name')}</th><th>${t('sources.publisher')}</th>
          <th>${t('sources.vintage')}</th><th>${t('sources.status')}</th><th>${t('sources.usedFor')}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <h3 class="subhead">${t('sources.gaps')}</h3>
      <ul class="notes">${gaps}</ul>
      <h3 class="subhead">${t('sources.files')}</h3>
      <table class="src-table files">
        <thead><tr><th>file</th><th>URL</th><th>${t('sources.bytes')}</th><th>${t('sources.hash')}</th><th>${t('sources.retrieved')}</th></tr></thead>
        <tbody>${files}</tbody>
      </table>`;
  }

  /* ------------------------------------------------------------------- about */

  function renderAbout(container, meta, currentLang, defaultLang, onChange) {
    const langs = I.LANGS.map((l) =>
      `<option value="${l.code}"${l.code === defaultLang ? ' selected' : ''}>${esc(l.native)}${l.reviewed === false ? ' *' : ''}</option>`).join('');
    container.innerHTML = `
      <p class="note" style="margin-top:0">${esc(t('about.body'))}</p>
      <dl class="kv">
        <dt>${t('about.data')}</dt><dd>${esc(meta.retrieved)}</dd>
        <dt>${t('about.build')}</dt><dd>${esc(meta.built)}</dd>
        <dt>${t('about.version')}</dt><dd>${esc(meta.version)}</dd>
        <dt>${t('about.osm')}</dt><dd>${esc((meta.osm || []).join(' · '))}</dd>
      </dl>
      <h3 class="subhead">${t('about.langs')}</h3>
      <label class="field">
        <span>${t('about.defaultLang')}</span>
        <select id="default-lang" class="select">${langs}</select>
      </label>
      <p class="note">${esc(t('about.unreviewed'))}</p>
      <ul class="langlist">${I.LANGS.map((l) => `<li><b>${esc(l.native)}</b> <span class="faint">${esc(l.code)}</span></li>`).join('')}</ul>`;
    const sel = container.querySelector('#default-lang');
    sel.onchange = () => onChange(sel.value);
  }

  /* ------------------------------------------------------------------ export */

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function toCSV(header, rows) {
    const q = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '\uFEFF' + [header.map(q).join(','), ...rows.map((r) => r.map(q).join(','))].join('\r\n');
  }

  function exportDistricts(data) {
    const cols = columns();
    const header = cols.map((c) => c.label);
    const rows = data.districts.items.map((d) => cols.map((col) => {
      const v = col.get(d);
      if (col.text) return v;
      return v === null || v === undefined ? '' : (col.digits ? Number(v).toFixed(col.digits) : v);
    }));
    download(`cairo-atlas-districts-${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(header, rows), 'text/csv;charset=utf-8');
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  Atlas.ui = {
    escapeHtml: esc, applyI18n, buildMetrics, buildTimeline, buildLayers, renderLegend, renderRank,
    renderDetail, renderCity, renderTable, renderSources, renderAbout,
    download, toCSV, exportDistricts, toast, columns, POI_COLS,
  };
})();
