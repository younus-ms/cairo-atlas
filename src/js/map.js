/* map.js — the SVG map: projection fit, zoom/pan, district choropleth, layers, hover and selection. */
(function () {
  const Atlas = (window.Atlas = window.Atlas || {});
  const G = Atlas.geo;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs, parent) => {
    const n = document.createElementNS(SVG_NS, name);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };

  // ~1.2 km across, fine enough to follow district shapes at street zoom
  const HEX_RADIUS = 0.011;

  const POI_STYLE = {
    hospitals: { color: '#e2574c', shape: 'cross', r: 3.2 },
    schools: { color: '#cfe0d6', shape: 'circle', r: 2.1 },
    universities: { color: '#e8cf7a', shape: 'square', r: 2.8 },
    police: { color: '#7fb2e0', shape: 'square', r: 2.6 },
    fire: { color: '#e08a4a', shape: 'square', r: 2.6 },
    parks: { color: '#6fa356', shape: 'circle', r: 2.6 },
    malls: { color: '#c58ac8', shape: 'circle', r: 2.4 },
    government: { color: '#b9b2a0', shape: 'square', r: 2.3 },
    metroStations: { color: '#e2574c', shape: 'ring', r: 3.2 },
    railStations: { color: '#8fd0c9', shape: 'ring', r: 2.6 },
  };

  class AtlasMap {
    constructor(svg, opts = {}) {
      this.svg = svg;
      this.onSelect = opts.onSelect || (() => {});
      this.onHover = opts.onHover || (() => {});
      this.onView = opts.onView || (() => {});
      this.metric = null;
      this.layers = {};
      this.data = null;
      this.selection = null;
      this.view = null;
      this.W = 900; this.H = 700;

      svg.innerHTML = `
        <defs>
          <pattern id="sea" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="9" stroke="#14212b" stroke-width="1.4"/>
          </pattern>
        </defs>
        <rect id="sea-bg" x="0" y="0" width="100%" height="100%" fill="url(#sea)" opacity="0.5"/>
        <g id="geo">
          <g id="hexes"></g>
          <g id="districts"></g>
          <g id="nile"></g>
          <g id="roads"></g>
          <g id="metro"></g>
          <g id="bridges"></g>
          <g id="sel-halo"></g>
        </g>
        <g id="overlay">
          <g id="parks"></g>
          <g id="malls"></g>
          <g id="government"></g>
          <g id="schools"></g>
          <g id="universities"></g>
          <g id="hospitals"></g>
          <g id="police"></g>
          <g id="fire"></g>
          <g id="railStations"></g>
          <g id="metroStations"></g>
          <g id="labels"></g>
        </g>`;
      this.geoG = svg.querySelector('#geo');
      this.hexG = svg.querySelector('#hexes');
      this.districtG = svg.querySelector('#districts');
      this.nileG = svg.querySelector('#nile');
      this.roadG = svg.querySelector('#roads');
      this.metroG = svg.querySelector('#metro');
      this.bridgeG = svg.querySelector('#bridges');
      this.haloG = svg.querySelector('#sel-halo');

      this._bindEvents();
      this._observeSize();
    }

    /* ------------------------------------------------------------- sizing */

    _observeSize() {
      const measure = () => {
        const r = this.svg.parentElement.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const w = Math.max(320, Math.round(r.width));
        const h = Math.max(320, Math.round(r.height));
        const changed = w !== this.W || h !== this.H;
        this.W = w; this.H = h;
        this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        if (!this.view) this.fit();
        else if (changed) {
          const cx = this.view.x + this.view.w / 2;
          const cy = this.view.y + this.view.h / 2;
          const zoom = this.base.w / this.view.w;
          const nw = this.base.w / zoom;
          const nh = nw / (w / h);
          this.view = { x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh };
          this._applyView();
        }
      };
      this._measure = measure;
      measure();
      if (window.ResizeObserver) new ResizeObserver(measure).observe(this.svg.parentElement);
      else window.addEventListener('resize', measure);
      requestAnimationFrame(measure);
    }

    get scale() { return this.view ? this.W / this.view.w : 1; }
    // Frame the census districts: the governorate also holds a large desert
    // fringe outside the cadastral zone, and fitting to it would leave the city
    // a small patch in the corner. The fringe is still drawn, just off the
    // default view, and the reset button returns here.
    get extent() {
      const items = (this.data && this.data.districts && this.data.districts.items) || [];
      const withPop = items.filter((d) => d.pop && d.pop.y2017);
      if (!withPop.length) return [G.BB.w, G.BB.s, G.BB.e, G.BB.n];
      let w = 180, s = 90, e = -180, n = -90;
      for (const d of withPop) {
        if (d.bbox[0] < w) w = d.bbox[0];
        if (d.bbox[1] < s) s = d.bbox[1];
        if (d.bbox[2] > e) e = d.bbox[2];
        if (d.bbox[3] > n) n = d.bbox[3];
      }
      return [w, s, e, n];
    }

    fit() {
      const [w0, s0, e0, n0] = this.extent;
      const [x0, y0] = G.project(w0, n0);
      const [x1, y1] = G.project(e0, s0);
      let w = (x1 - x0) * 1.02;
      let h = (y1 - y0) * 1.02;
      const aspect = this.W / this.H;
      if (w / h < aspect) w = h * aspect; else h = w / aspect;
      this.base = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
      this.view = { ...this.base };
      this._applyView();
    }

    reset() { this.fit(); }

    zoomBy(f, cx, cy) {
      const mx = cx === undefined ? this.W / 2 : cx;
      const my = cy === undefined ? this.H / 2 : cy;
      const s = this.scale;
      const px = this.view.x + mx / s;
      const py = this.view.y + my / s;
      let w = this.view.w / f;
      w = Math.min(this.base.w * 1.2, Math.max(this.base.w / 90, w));
      const h = w / (this.W / this.H);
      this.view = { x: px - mx / (this.W / w), y: py - my / (this.W / w), w, h };
      this._clampView();
      this._applyView();
    }

    _clampView() {
      const b = this.base;
      const padX = b.w * 0.2, padY = b.h * 0.2;
      const cx = this.view.x + this.view.w / 2;
      const cy = this.view.y + this.view.h / 2;
      const ccx = Math.min(b.x + b.w + padX, Math.max(b.x - padX, cx));
      const ccy = Math.min(b.y + b.h + padY, Math.max(b.y - padY, cy));
      this.view.x = ccx - this.view.w / 2;
      this.view.y = ccy - this.view.h / 2;
    }

    _applyView() {
      if (!this.view) return;
      const s = this.scale;
      this.geoG.setAttribute('transform', `translate(${-this.view.x * s} ${-this.view.y * s}) scale(${s})`);
      this._placeOverlay();
      this._updateLabelScale();
      this.onView(this.view, s);
    }

    toScreen(lon, lat) {
      const [px, py] = G.project(lon, lat);
      const s = this.scale;
      return [(px - this.view.x) * s, (py - this.view.y) * s];
    }

    /* --------------------------------------------------------------- data */

    setData(data) {
      this.data = data;
      this.fit();
      this._buildGeo();
      this._buildOverlay();
      this._applyView();
    }

    _buildGeo() {
      // the Nile, then roads, then the metro, then bridges on top of them
      this.nileG.innerHTML = '';
      for (const seg of this.data.network.nile) {
        el('path', {
          d: G.linePath(seg.coords, G.project), fill: 'none', stroke: '#1d4a63',
          'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          'vector-effect': 'non-scaling-stroke', 'stroke-opacity': 0.9,
        }, this.nileG);
      }

      this.roadG.innerHTML = '';
      const ROAD_W = { motorway: 1.5, trunk: 1.2, primary: 0.9 };
      for (const r of this.data.network.roads) {
        el('path', {
          d: G.linePath(r.coords, G.project), fill: 'none',
          stroke: r.cls === 'motorway' ? '#5d6b75' : '#4a555e',
          'stroke-width': ROAD_W[r.cls] || 0.9,
          'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke', 'stroke-opacity': 0.75,
        }, this.roadG);
      }

      this.metroG.innerHTML = '';
      for (const line of this.data.network.metro) {
        for (const seg of line.segs) {
          el('path', {
            d: G.linePath(seg, G.project), fill: 'none', stroke: line.colour,
            'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            'vector-effect': 'non-scaling-stroke', 'stroke-opacity': 0.95,
          }, this.metroG);
        }
      }

      this.bridgeG.innerHTML = '';
      for (const b of this.data.network.bridges) {
        el('path', {
          d: G.linePath(b.coords, G.project), fill: 'none',
          stroke: b.overNile ? '#e8cf7a' : '#6b7780',
          'stroke-width': b.overNile ? 2.4 : 1.6,
          'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
          'stroke-opacity': b.overNile ? 0.95 : 0.5,
        }, this.bridgeG);
      }

      this.districtG.innerHTML = '';
      this.districtPaths = {};
      for (const f of this.data.geojson.features) {
        const p = el('path', {
          d: G.geometryPath(f.geometry, G.project),
          class: 'district',
          'data-id': f.properties.id,
          'fill-rule': 'evenodd',
        }, this.districtG);
        this.districtPaths[f.properties.id] = p;
      }
      this._buildHexes();
    }

    _buildHexes() {
      this.hexG.innerHTML = '';
      const [w0, s0, e0, n0] = this.extent;
      const cells = G.hexGrid(HEX_RADIUS, this.data.geojson.features, { w: w0, s: s0, e: e0, n: n0 });
      this.hexCells = cells;
      const frag = document.createDocumentFragment();
      for (const c of cells) {
        const [x, y] = G.project(c.lon, c.lat);
        const path = el('path', {
          d: G.hexPath(x, y, HEX_RADIUS * 0.95),
          class: 'hex',
          'data-id': c.id,
          fill: '#22303a',
          stroke: '#0b141a',
          'stroke-width': 0.5,
          'vector-effect': 'non-scaling-stroke',
        });
        frag.appendChild(path);
        c.node = path;
      }
      this.hexG.appendChild(frag);
    }

    _buildOverlay() {
      const frag = {};
      for (const layer of Object.keys(POI_STYLE)) {
        const g = this.svg.querySelector('#' + layer);
        if (!g) continue;
        g.innerHTML = '';
        frag[layer] = document.createDocumentFragment();
        const style = POI_STYLE[layer];
        const items = (this.data.pois.layers[layer] || { items: [] }).items;
        items.forEach((item, i) => {
          let node;
          const a = { fill: style.color, stroke: '#0b141a', 'stroke-width': 0.9, cx: 0, cy: 0 };
          if (style.shape === 'circle' || style.shape === 'cross') {
            node = el('circle', { ...a, r: style.r }, frag[layer]);
          } else if (style.shape === 'ring') {
            node = el('circle', { ...a, r: style.r, fill: '#0b141a', stroke: style.color, 'stroke-width': 1.8 }, frag[layer]);
          } else {
            const r = style.r;
            node = el('rect', { ...a, x: -r, y: -r, width: r * 2, height: r * 2, rx: 0.6 }, frag[layer]);
          }
          node.dataset.layer = layer;
          node.dataset.index = i;
          node.setAttribute('class', 'pt');
          item._node = node;
        });
        g.appendChild(frag[layer]);
      }

      const labelG = this.svg.querySelector('#labels');
      labelG.innerHTML = '';
      for (const d of this.data.districts.items) {
        const t = el('text', {
          class: 'countrylabel', 'data-id': d.id, 'text-anchor': 'middle',
          'dominant-baseline': 'middle',
        }, labelG);
        d._label = t;
      }
    }

    /* ------------------------------------------------------------ overlay */

    _placeOverlay() {
      if (!this.data || !this.view) return;
      const W = this.W, H = this.H, m = 40;
      for (const layer of Object.keys(POI_STYLE)) {
        const items = (this.data.pois.layers[layer] || { items: [] }).items;
        for (const item of items) {
          if (!item._node) continue;
          const [x, y] = this.toScreen(item.lon, item.lat);
          if (x < -m || y < -m || x > W + m || y > H + m) {
            item._node.style.display = 'none';
            continue;
          }
          item._node.style.display = '';
          item._node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        }
      }
    }

    _updateLabelScale() {
      if (!this.data || !this.base || !this.view) return;
      const s = this.scale;
      const zoom = s / (this.W / this.base.w);
      const placed = [];
      const fits = (x, y, w, h) => {
        const r = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        for (const q of placed) {
          if (!(r[2] < q[0] || r[0] > q[2] || r[3] < q[1] || r[1] > q[3])) return null;
        }
        return r;
      };

      const order = this.data.districts.items
        .map((d) => ({
          d,
          sel: this.selection && this.selection.type === 'district' && this.selection.id === d.id,
          area: (d.bbox[2] - d.bbox[0]) * (d.bbox[3] - d.bbox[1]),
        }))
        .sort((a, b) => (b.sel ? 1 : 0) - (a.sel ? 1 : 0) || b.area - a.area);

      for (const { d, sel } of order) {
        const t = d._label;
        if (!t) continue;
        const name = Atlas.i18n.pick(d, 'name');
        if (t.textContent !== name) t.textContent = name;
        const [x, y] = this.toScreen(d.centroid[0], d.centroid[1]);
        const bw = (d.bbox[2] - d.bbox[0]) * s;
        const bh = (d.bbox[3] - d.bbox[1]) * s;
        const fs = Math.min(13, Math.max(9, Math.sqrt(Math.max(bw, 1)) * 0.42));
        const w = name.length * fs * 0.55;
        const h = fs * 1.25;
        const minBw = zoom > 2 ? 22 : 48;
        let visible = this.layers.labels !== false && bw > minBw && bw > w * 1.15 && bh > h * 1.1 &&
          x > -70 && x < this.W + 70 && y > -20 && y < this.H + 20;
        if (visible) {
          const rect = fits(x, y, w, h);
          if (!rect && !sel) visible = false;
          else if (rect) placed.push(rect);
        }
        t.style.display = visible ? '' : 'none';
        if (visible) {
          t.setAttribute('x', x.toFixed(1));
          t.setAttribute('y', y.toFixed(1));
          t.style.fontSize = fs.toFixed(1) + 'px';
        }
      }
    }

    /* ------------------------------------------------------------ styling */

    setMetric(metric) {
      this.metric = metric;
      this.paint();
    }

    setLayers(layers) {
      this.layers = layers;
      const show = (id, on) => {
        const g = this.svg.querySelector('#' + id);
        if (g) g.style.display = on ? '' : 'none';
      };
      for (const k of Object.keys(POI_STYLE)) show(k, layers[k]);
      show('roads', layers.roads);
      show('metro', layers.metro);
      show('bridges', layers.bridges);
      show('nile', layers.nile);
      show('hexes', layers.grid);
      show('labels', layers.labels);
      this.paint();
      this._updateLabelScale();
    }

    paint() {
      if (!this.data || !this.metric) return;
      const scale = G.colorScale(this.data.districts.items.map(this.metric.get), this.metric.scale);
      this.colorOf = {};
      for (const d of this.data.districts.items) this.colorOf[d.id] = scale.fn(this.metric.get(d));
      const gridOn = this.layers.grid !== false;
      for (const d of this.data.districts.items) {
        const path = this.districtPaths[d.id];
        if (path) {
          path.setAttribute('fill', gridOn ? 'rgba(0,0,0,0)' : this.colorOf[d.id]);
          path.setAttribute('stroke', this.layers.borders === false ? 'none' : 'rgba(6,12,16,0.6)');
          path.setAttribute('stroke-width', 0.8);
          path.setAttribute('vector-effect', 'non-scaling-stroke');
        }
      }
      if (this.hexCells) {
        for (const c of this.hexCells) c.node.setAttribute('fill', this.colorOf[c.id] || '#22303a');
      }
      this._paintSelection();
    }

    select(sel) {
      this.selection = sel;
      this._paintSelection();
      this._updateLabelScale();
    }

    _paintSelection() {
      for (const d of this.data.districts.items) {
        const path = this.districtPaths[d.id];
        if (!path) continue;
        const on = this.selection && this.selection.type === 'district' && this.selection.id === d.id;
        path.setAttribute('stroke', on ? '#ffe9a8' : (this.layers.borders === false ? 'none' : 'rgba(6,12,16,0.6)'));
        path.setAttribute('stroke-width', on ? 2.4 : 0.8);
        if (this.layers.grid === false) path.setAttribute('fill-opacity', on ? 1 : 0.92);
      }
      this.haloG.innerHTML = '';
      if (this.selection && this.selection.type === 'district') {
        const path = this.districtPaths[this.selection.id];
        if (path) {
          const clone = el('path', {
            d: path.getAttribute('d'), fill: 'none', stroke: '#ffe9a8',
            'stroke-width': 8, 'stroke-opacity': 0.2, 'stroke-linejoin': 'round',
            'vector-effect': 'non-scaling-stroke',
          }, this.haloG);
          clone.style.pointerEvents = 'none';
        }
      }
      for (const layer of Object.keys(POI_STYLE)) {
        const items = (this.data.pois.layers[layer] || { items: [] }).items;
        for (const it of items) {
          if (!it._node) continue;
          it._node.classList.toggle('selected', !!(this.selection && this.selection.type === layer && this.selection.item === it));
        }
      }
    }

    focus(lon, lat, factor = 4) {
      const w = this.base.w / factor;
      const h = w / (this.W / this.H);
      const [px, py] = G.project(lon, lat);
      this.view = { x: px - w / 2, y: py - h / 2, w, h };
      this._clampView();
      this._applyView();
    }

    zoomLevel() {
      if (!this.base || !this.view) return 1;
      return Math.round((this.base.w / this.view.w) * 10) / 10;
    }

    /* ------------------------------------------------------------- events */

    _bindEvents() {
      const svg = this.svg;
      let dragging = false, moved = false, lx = 0, ly = 0;

      svg.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = svg.getBoundingClientRect();
        this.zoomBy(Math.exp(-e.deltaY * 0.0016), e.clientX - rect.left, e.clientY - rect.top);
      }, { passive: false });

      svg.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true; moved = false;
        lx = e.clientX; ly = e.clientY;
        svg.setPointerCapture(e.pointerId);
        svg.classList.add('dragging');
      });

      svg.addEventListener('pointermove', (e) => {
        if (dragging) {
          const dx = e.clientX - lx, dy = e.clientY - ly;
          if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
          lx = e.clientX; ly = e.clientY;
          const s = this.scale;
          this.view.x -= dx / s; this.view.y -= dy / s;
          this._clampView();
          this._applyView();
          return;
        }
        const t = e.target;
        if (!t || !t.dataset) { this.onHover(null, e); return; }
        if (t.dataset.id && (t.classList.contains('district') || t.classList.contains('hex'))) {
          const d = this.data.districts.items.find((x) => x.id === t.dataset.id);
          this.onHover({ kind: 'district', district: d }, e);
        } else if (t.dataset.layer) {
          const item = this._layerItem(t.dataset.layer, Number(t.dataset.index));
          if (item) this.onHover({ kind: t.dataset.layer, item }, e);
          else this.onHover(null, e);
        } else this.onHover(null, e);
      });

      const end = (e) => {
        if (!dragging) return;
        dragging = false;
        svg.classList.remove('dragging');
        if (!moved) this._clickAt(e);
      };
      svg.addEventListener('pointerup', end);
      svg.addEventListener('pointercancel', () => { dragging = false; svg.classList.remove('dragging'); });
      svg.addEventListener('pointerleave', () => this.onHover(null, null));
      svg.addEventListener('dblclick', (e) => {
        const rect = svg.getBoundingClientRect();
        this.zoomBy(1.8, e.clientX - rect.left, e.clientY - rect.top);
      });
    }

    _layerItem(layer, index) {
      const l = this.data.pois.layers[layer];
      return l ? l.items[index] : null;
    }

    _clickAt(e) {
      const t = e.target;
      if (!t || !t.dataset) { this.onSelect(null); return; }
      if (t.dataset.id && (t.classList.contains('district') || t.classList.contains('hex'))) {
        this.onSelect({ type: 'district', id: t.dataset.id });
      } else if (t.dataset.layer) {
        const item = this._layerItem(t.dataset.layer, Number(t.dataset.index));
        if (item) this.onSelect({ type: t.dataset.layer, item });
      } else {
        this.onSelect(null);
      }
    }
  }

  Atlas.Map = AtlasMap;
  Atlas.POI_STYLE = POI_STYLE;
})();
