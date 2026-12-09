/* Plan-style live map: static geometry in world units, markers and labels in screen units. */
window.YMap = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const W0 = 2000, H0 = 1300;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pts = p => p.map(q => q.join(',')).join(' ');

  function staticLayer(D) {
    let seed = 7;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    let s = '';
    s += `<rect x="-400" y="-400" width="${W0 + 800}" height="${H0 + 800}" fill="var(--land)"/>`;
    for (const p of D.PARKS) s += `<polygon points="${pts(p)}" fill="var(--park)"/>`;
    // building footprints give the plan its texture
    for (const [x0, y0, x1, y1] of D.BLOCKS) {
      for (let x = x0; x < x1; x += 30) for (let y = y0; y < y1; y += 26) {
        if (rnd() < 0.28) continue;
        const w = 10 + rnd() * 14, h = 8 + rnd() * 12;
        s += `<rect x="${(x + rnd() * 6).toFixed(1)}" y="${(y + rnd() * 6).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="var(--concrete)" opacity=".75"/>`;
      }
    }
    s += `<path d="${D.RIVER}" fill="none" stroke="var(--water)" stroke-width="58" stroke-linecap="round"/>`;
    s += `<path d="${D.RIVER}" fill="none" stroke="var(--land)" stroke-opacity=".35" stroke-width="2" stroke-dasharray="2 14" transform="translate(0,12)"/>`;
    // sites under roads so access roads read on top
    for (const st of D.SITES) {
      const sup = st.kind === 'supplier';
      s += `<polygon points="${pts(st.poly)}" fill="${sup ? 'none' : 'var(--concrete)'}" fill-opacity=".55" stroke="var(--ink)" stroke-width="1.4" stroke-dasharray="${sup ? '2 4' : '7 4'}" vector-effect="non-scaling-stroke"/>`;
    }
    s += `<polyline points="${pts(D.RAIL)}" fill="none" stroke="var(--mute)" stroke-width="5"/>`;
    s += `<polyline points="${pts(D.RAIL)}" fill="none" stroke="var(--land)" stroke-width="3" stroke-dasharray="10 10"/>`;
    const order = ['loc', 'art', 'hwy'];
    const wid = { loc: [9, 6], art: [15, 11], hwy: [24, 18] };
    for (const k of order) for (const r of D.ROADS.filter(r => r.k === k)) {
      s += `<polyline points="${pts(r.p)}" fill="none" stroke="var(--casing)" stroke-width="${wid[k][0]}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    for (const k of order) for (const r of D.ROADS.filter(r => r.k === k)) {
      s += `<polyline points="${pts(r.p)}" fill="none" stroke="var(--road)" stroke-width="${wid[k][1]}" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (k === 'hwy') s += `<polyline points="${pts(r.p)}" fill="none" stroke="var(--casing)" stroke-width="1" stroke-dasharray="14 10" vector-effect="non-scaling-stroke"/>`;
      if (r.restricted) s += `<polyline points="${pts(r.p)}" fill="none" stroke="var(--crit)" stroke-width="1.5" stroke-dasharray="3 5" vector-effect="non-scaling-stroke"/>`;
    }
    return s;
  }

  function create(el, D, opts) {
    el.innerHTML = `<svg role="img" aria-label="Live plan of sites, roads and equipment"><g class="w"></g><g class="trail-w"></g><g class="ov"></g></svg>
      <div class="feedinfo">Simulated feed, a position every 5 s while moving</div>
      <div class="maptools"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button><button data-z="fit" aria-label="Fit all" style="font-size:13px">Fit</button></div>
      <div class="legend"><span><i class="dot working"></i>Working</span><span><i class="dot idle"></i>Idle</span><span><i class="dot travel"></i>Moving</span><span><i class="dot off"></i>Off</span><span><i class="dot down"></i>Down</span><span><svg width="22" height="10"><line x1="0" y1="5" x2="22" y2="5" stroke="currentColor" stroke-dasharray="6 3"/></svg>Geofence</span></div>`;
    const svg = el.querySelector('svg'), gw = el.querySelector('.w'), gt = el.querySelector('.trail-w'), ov = el.querySelector('.ov');
    gw.innerHTML = staticLayer(D);
    let k = 0.5, tx = 0, ty = 0, items = [], selected = null, trail = null, ghost = null;

    const size = () => [svg.clientWidth || 800, svg.clientHeight || 500];
    function fit(pad = 24) {
      const [w, h] = size();
      if (w < 600 && items.length) {                    // phones: start on the selected machine
        const a = items.find(i => i.code === selected) || items[0];
        k = 0.62; tx = w / 2 - a.pos[0] * k; ty = h / 2 - a.pos[1] * k; draw(); return;
      }
      const minx = 150, miny = 120, maxx = 1900, maxy = 1110;
      k = Math.min((w - pad * 2) / (maxx - minx), (h - pad * 2) / (maxy - miny));
      tx = (w - (maxx - minx) * k) / 2 - minx * k;
      ty = (h - (maxy - miny) * k) / 2 - miny * k;
      draw();
    }
    function zoomAt(f, cx, cy) {
      const nk = Math.max(0.2, Math.min(4, k * f));
      tx = cx - (cx - tx) * (nk / k); ty = cy - (cy - ty) * (nk / k); k = nk; draw();
    }
    function focus(x, y, minK = 1.1) {
      const [w, h] = size();
      k = Math.max(k, minK); tx = w / 2 - x * k; ty = h / 2 - y * k; draw();
    }
    const S = ([x, y]) => [x * k + tx, y * k + ty];

    function marker(a, x, y, crowded) {
      const sel = a.code === selected;
      const lbl = crowded && !sel && a.state !== 'travel' && !a.alert ? '' : `<text x="${x + 12}" y="${y + 4.5}" font-size="13" font-weight="${sel ? 700 : 600}" fill="var(--ink)">${esc(a.code)}</text>`;
      let m = '';
      if (sel) m += `<circle cx="${x}" cy="${y}" r="15" fill="none" stroke="var(--ink)" stroke-width="2.5"/>`;
      if (a.alert === 'crit') m += `<circle cx="${x}" cy="${y}" r="11.5" fill="none" stroke="var(--crit)" stroke-width="2.5"/>`;
      if (a.state === 'travel') {
        const r = (a.heading || 0) * 180 / Math.PI;
        m += `<path d="M 9 0 L -6 -6.5 L -3 0 L -6 6.5 Z" transform="translate(${x} ${y}) rotate(${r.toFixed(1)})" fill="var(--ink)" stroke="var(--land)" stroke-width="1.5"/>`;
      } else {
        const fill = { working: 'var(--ink)', idle: 'var(--yellow)', off: 'var(--land)', down: 'var(--crit)' }[a.state];
        const stroke = { working: 'var(--land)', idle: '#111110', off: 'var(--faint)', down: 'var(--land)' }[a.state];
        m += `<circle cx="${x}" cy="${y}" r="${a.cat === 'Attachment' || a.cat === 'Tool' ? 4.5 : 7}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
      }
      return `<g data-code="${esc(a.code)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="18" fill="transparent"/>${m}${lbl}</g>`;
    }

    function draw() {
      gw.setAttribute('transform', `translate(${tx} ${ty}) scale(${k})`);
      gt.setAttribute('transform', `translate(${tx} ${ty}) scale(${k})`);
      const [w, h] = size();
      let s = '';
      // site and road labels
      for (const st of D.SITES) {
        const [x, y] = S([Math.min(...st.poly.map(p => p[0])), Math.min(...st.poly.map(p => p[1]))]);
        const sup = st.kind === 'supplier';
        if (sup && k < 0.45) continue;
        s += `<text x="${x}" y="${y - 7}" font-size="${sup ? 12 : 13}" font-weight="${sup ? 500 : 700}" fill="${sup ? 'var(--mute)' : 'var(--ink)'}">${esc(sup ? st.name : st.name)}</text>`;
      }
      if (k > 0.42) for (const r of D.ROADS.filter(r => r.name && r.k !== 'loc')) {
        let best = null;
        for (let i = 0; i < r.p.length - 1; i++) {
          const a = S(r.p[i]), b = S(r.p[i + 1]);
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (mx > 40 && mx < w - 40 && my > 30 && my < h - 30 && (!best || len > best.len)) best = { mx, my, len, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
        }
        if (!best || best.len < 120) continue;
        let deg = best.ang * 180 / Math.PI; if (deg > 90) deg -= 180; if (deg < -90) deg += 180;
        s += `<text x="${best.mx}" y="${best.my}" transform="rotate(${deg.toFixed(1)} ${best.mx} ${best.my})" dy="-10" text-anchor="middle" font-size="12" fill="var(--mute)" font-style="italic">${esc(r.name)}</text>`;
      }
      for (const r of D.ROADS.filter(r => r.restricted)) {
        const [x, y] = S(r.p[3]);
        if (k > 0.55) s += `<text x="${x + 10}" y="${y - 8}" font-size="12" font-weight="600" fill="var(--crit)">${esc(r.name)}: ${esc(r.restricted)}</text>`;
      }
      for (const b of D.LOW_BRIDGES) {
        const [x, y] = S(b.at);
        s += `<g transform="translate(${x} ${y})"><rect x="-16" y="-10" width="32" height="20" rx="3" fill="var(--bg)" stroke="var(--crit)" stroke-width="2"/><text x="0" y="5" text-anchor="middle" font-size="11" font-weight="700" fill="var(--crit)" style="stroke:none">4.1m</text></g>`;
        if (k > 0.6) s += `<text x="${x + 22}" y="${y + 18}" font-size="12" fill="var(--crit)">${esc(b.label)}</text>`;
      }
      // markers with screen-space clustering
      const clusterPx = k < 0.36 ? 30 : 14;
      const groups = [];
      for (const a of items) {
        const [x, y] = S(a.pos);
        if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
        let g = clusterPx && a.code !== selected ? groups.find(g => !g.sel && Math.hypot(g.x - x, g.y - y) < clusterPx) : null;
        if (g) { g.list.push(a); g.x = (g.x * (g.list.length - 1) + x) / g.list.length; g.y = (g.y * (g.list.length - 1) + y) / g.list.length; }
        else groups.push({ x, y, list: [a], sel: a.code === selected });
      }
      if (ghost) { const [x, y] = S(ghost); s += `<circle cx="${x}" cy="${y}" r="6" fill="var(--yellow)" stroke="#111110" stroke-width="2"/>`; }
      for (const g of groups) {
        if (g.list.length === 1) { s += marker(g.list[0], g.x, g.y, k < 0.8 && groups.some(o => o !== g && Math.abs(o.y - g.y) < 16 && o.x - g.x > 0 && o.x - g.x < 70)); continue; }
        const idle = g.list.filter(a => a.state === 'idle').length, crit = g.list.some(a => a.alert === 'crit');
        const n = g.list.length, r = 15, frac = idle / n, ang = frac * Math.PI * 2;
        const arc = idle ? (frac === 1 ? `<circle cx="${g.x}" cy="${g.y}" r="${r}" fill="none" stroke="var(--yellow)" stroke-width="4"/>` :
          `<path d="M ${g.x} ${g.y - r} A ${r} ${r} 0 ${ang > Math.PI ? 1 : 0} 1 ${g.x + r * Math.sin(ang)} ${g.y - r * Math.cos(ang)}" fill="none" stroke="var(--yellow)" stroke-width="4"/>`) : '';
        s += `<g data-cluster="${g.x},${g.y}" style="cursor:zoom-in"><circle cx="${g.x}" cy="${g.y}" r="${r}" fill="var(--ink)" stroke="${crit ? 'var(--crit)' : 'var(--land)'}" stroke-width="${crit ? 3 : 2}"/>${arc}<text x="${g.x}" y="${g.y + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--bg)" style="stroke:none">${n}</text></g>`;
      }
      ov.innerHTML = s;
    }

    // pointer pan and pinch
    const ptrs = new Map(); let last = null, pinch = null, moved = 0;
    svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); last = [e.offsetX, e.offsetY]; moved = 0; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } svg.classList.add('drag'); });
    svg.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (ptrs.size === 2 && pinch) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved += 10; return;
      }
      const dx = e.offsetX - last[0], dy = e.offsetY - last[1];
      moved += Math.abs(dx) + Math.abs(dy); tx += dx; ty += dy; last = [e.offsetX, e.offsetY]; draw();
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) svg.classList.remove('drag'); };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
    svg.addEventListener('click', e => {
      if (moved > 6) return;
      const m = e.target.closest('[data-code]'), c = e.target.closest('[data-cluster]');
      if (m) opts.onSelect(m.dataset.code);
      else if (c) { const [x, y] = c.dataset.cluster.split(',').map(Number); zoomAt(2, x, y); }
    });
    el.querySelector('.maptools').addEventListener('click', e => {
      const z = e.target.closest('button')?.dataset.z; const [w, h] = size();
      if (z === 'in') zoomAt(1.5, w / 2, h / 2); else if (z === 'out') zoomAt(1 / 1.5, w / 2, h / 2); else if (z === 'fit') fit();
    });
    const ro = new ResizeObserver(() => { if (!fitted && svg.clientWidth && items.length) { fitted = true; fit(); } else draw(); });
    let fitted = false; ro.observe(svg);

    return {
      update(list, sel) { items = list; selected = sel; if (!fitted && svg.clientWidth) { fitted = true; fit(); } else draw(); },
      focus(a) { if (a) focus(a.pos[0], a.pos[1]); },
      trail(points, at) {
        trail = points; ghost = at;
        gt.innerHTML = points ? `<polyline points="${pts(points)}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : '';
        draw();
      },
      fit,
    };
  }
  return { create };
})();
