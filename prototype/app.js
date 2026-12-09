{
const D = window.YD;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt$ = (n, d = 0) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('yd.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('yd.' + k, JSON.stringify(v)); } catch {} } };

// ------------------------------------------------------------ clock
const t0 = Date.now(), base = D.SCENARIO.start[0] * 3600 + D.SCENARIO.start[1] * 60 + D.SCENARIO.start[2];
const nowS = () => base + Math.floor((Date.now() - t0) / 1000);
const hhmm = s => `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
const hhmmss = s => `${hhmm(s)}:${String(s % 60).padStart(2, '0')}`;
const toS = t => { const [h, m] = t.split(':').map(Number); return h * 3600 + m * 60; };

// ------------------------------------------------------------ asset runtime
const IDLE_COST = { Earthmoving: 34, Lifting: 41, Vehicle: 24, Power: 9, Lighting: 2, Attachment: 0, Tool: 0, Trailer: 0 };
const seg = r => { const L = [0]; for (let i = 1; i < r.length; i++) L.push(L[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1])); return L; };
function along(r, L, s) {
  s = Math.max(0, Math.min(L[L.length - 1], s));
  let i = 1; while (i < L.length - 1 && L[i] < s) i++;
  const f = (s - L[i - 1]) / (L[i] - L[i - 1] || 1), a = r[i - 1], b = r[i];
  return { pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], heading: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
const START = { 'TR-41': 0.34, 'PU-09': 0.52, 'MX-11': 0.6, 'LT-06': 0.22 };
const assets = D.ASSETS.map(a => {
  const x = { ...a, tel: { ...a.tel }, lastFix: nowS() - Math.floor(Math.random() * 4) };
  if (a.route) { x.L = seg(a.route); x.s = x.L[x.L.length - 1] * (START[a.code] || 0); x.dir = 1; Object.assign(x, along(a.route, x.L, x.s)); }
  else x.pos = a.at.slice();
  return x;
});
const byCode = Object.fromEntries(assets.map(a => [a.code, a]));
const alertState = Object.fromEntries(D.ALERTS.map(a => [a.id, store.get('alert.' + a.id, { status: 'open', log: [] })]));
function refreshAlertFlags() {
  for (const a of assets) a.alert = null;
  for (const al of D.ALERTS) if (al.asset && byCode[al.asset] && alertState[al.id].status !== 'resolved' && al.sev === 'crit') byCode[al.asset].alert = 'crit';
}
refreshAlertFlags();

// today's engine-state segments, 06:00 to now: [state, fromS, toS]
function today(a) {
  const n = nowS(), h = x => toS(x), out = [];
  const add = (st, f, t) => { if (t > f) out.push([st, f, Math.min(t, n)]); };
  let seed = [...a.code].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 2147483647;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  if (a.code === 'EX-209') { add('o', h('06:00'), h('06:42')); add('i', h('06:42'), h('07:00')); add('w', h('07:00'), h('09:05')); add('i', h('09:05'), h('09:20')); add('w', h('09:20'), h('10:27')); add('i', h('10:27'), h('10:41')); add('o', h('10:41'), n); return out; }
  if (a.state === 'off' || a.state === 'down' || !a.tel || a.cat === 'Attachment' || a.cat === 'Tool' || a.cat === 'Trailer') { add('o', h('06:00'), n); return out; }
  let t = h('06:00') + Math.floor(rnd() * 2400);
  add('o', h('06:00'), t);
  const idleFrom = a.state === 'idle' ? (a.code === 'EX-118' ? h('09:15') : n - 3600) : n;
  while (t < Math.min(n, idleFrom)) {
    const w = 1800 + rnd() * 4200, i = 300 + rnd() * 1300;
    add(a.state === 'travel' ? 't' : 'w', t, Math.min(t + w, idleFrom)); t += w;
    if (t < idleFrom) { add('i', t, Math.min(t + i, idleFrom)); t += i; }
  }
  if (a.state === 'idle') add('i', idleFrom, n);
  return out;
}
const sumH = (segs, st) => segs.filter(s => s[0] === st).reduce((t, s) => t + (s[2] - s[1]), 0) / 3600;

function trailFor(a) {
  if (a.route) return a.route.slice(0, 1).concat(a.route.slice(1)).filter((p, i, arr) => i === 0 || Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) > 1);
  const segs = today(a); if (!segs.some(s => s[0] === 'w')) return null;
  let seed = [...a.code].reduce((s, c) => s * 17 + c.charCodeAt(0), 3) % 2147483647;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const st = D.SITES.find(s => s.id === a.site); if (!st) return null;
  const xs = st.poly.map(p => p[0]), ys = st.poly.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) + 16, Math.max(...xs) - 16, Math.min(...ys) + 16, Math.max(...ys) - 16];
  const pts = []; let [x, y] = a.at;
  for (let i = 0; i < 28; i++) { x = Math.max(x0, Math.min(x1, x + (rnd() - .5) * 46)); y = Math.max(y0, Math.min(y1, y + (rnd() - .5) * 46)); pts.push([x, y]); }
  pts.push(a.at.slice()); return pts;
}

// ------------------------------------------------------------ simulation, 5 s position cadence
let lastTick = Date.now();
function step() {
  const dt = (Date.now() - lastTick) / 1000; lastTick = Date.now();
  for (const a of assets) {
    a.prev = a.pos.slice();
    if (a.state === 'travel' && a.route) {
      const v = (a.tel.speed || 40) / 3.6 / 10;          // 1 plan unit = 10 m
      a.s += v * dt * a.dir;
      const end = a.L[a.L.length - 1];
      if (a.s >= end || a.s <= 0) {
        if (a.code === 'TR-41') { a.dir *= -1; a.s = Math.max(0, Math.min(end, a.s)); }
        else { a.s = end; a.state = a.code === 'LT-06' ? 'off' : 'off'; a.tel.speed = 0; }
      }
      Object.assign(a, along(a.route, a.L, a.s));
      a.tel.speed = a.state === 'travel' ? Math.max(8, Math.round((a.tel.speed || 40) + (Math.random() - .5) * 6)) : 0;
    }
    if (a.state === 'working' && a.tel.rpm) a.tel.rpm = Math.round(Math.max(900, Math.min(2100, a.tel.rpm + (Math.random() - .5) * 120)) / 10) * 10;
    if (a.state === 'working' && a.tel.fuel) a.tel.fuel = Math.max(1, +(a.tel.fuel - 0.02).toFixed(2));
    if (a.state === 'working' && a.tel.hours) a.tel.hours = +(a.tel.hours + dt / 3600).toFixed(4);
    if (a.state !== 'off' && a.state !== 'down' && a.cat !== 'Attachment') a.lastFix = nowS();
  }
  animStart = performance.now();
  requestAnimationFrame(animate);
  if (route === 'map') renderDetail();
}
let animStart = 0;
function animate(t) {
  const f = Math.min(1, (t - animStart) / 700), e = 1 - (1 - f) ** 3;
  const list = visible().map(a => ({ ...a, pos: a.prev ? [a.prev[0] + (a.pos[0] - a.prev[0]) * e, a.prev[1] + (a.pos[1] - a.prev[1]) * e] : a.pos }));
  if (map && route === 'map') map.update(list, selected);
  if (f < 1) requestAnimationFrame(animate);
}

// ------------------------------------------------------------ routing
const ROUTES = ['map', 'alerts', 'plan', 'billing', 'projects', 'field', 'devices', 'customer'];
let route = 'map';
const views = {};
function go() {
  const h = location.hash.replace('#', '');
  route = ROUTES.includes(h) ? h : 'map';
  document.querySelectorAll('.nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + route ? 'page' : 'false'));
  for (const r of ROUTES) $('#v-' + r).hidden = r !== route;
  $('.view-host').classList.toggle('map-active', route === 'map');
  views[route]?.();
  $('#v-' + route).scrollTop = 0;
}
window.addEventListener('hashchange', go);

function badge() {
  const n = D.ALERTS.filter(a => a.sev === 'crit' && !['acknowledged', 'resolved'].includes(alertState[a.id].status)).length;
  $('#crit-badge').textContent = n; $('#crit-badge').hidden = !n;
}

// ------------------------------------------------------------ live map
let map = null, selected = store.get('sel', 'EX-209'), filt = { project: 'all', cat: 'all', state: 'all', q: '' }, play = null;
const PNAME = Object.fromEntries(D.PROJECTS.map(p => [p.id, p.name]));
const STATE_L = { working: 'Working', idle: 'Idle', travel: 'Moving', off: 'Off', down: 'Down' };
const OWN_L = { owned: 'Owned', rented_in: 'Rented in', supplier: 'Supplier vehicle', leased: 'Leased' };
function visible() {
  return assets.filter(a => (filt.project === 'all' || a.project === filt.project) && (filt.cat === 'all' || a.cat === filt.cat) &&
    (filt.state === 'all' || a.state === filt.state || (filt.state === 'alert' && a.alert)) &&
    (!filt.q || (a.code + ' ' + a.name + ' ' + a.model + ' ' + (a.op || '')).toLowerCase().includes(filt.q.toLowerCase())));
}
function renderList() {
  const rows = visible().map(a => `<button class="arow" data-code="${esc(a.code)}" aria-selected="${a.code === selected}">
    <i class="dot ${a.state}"></i><span><b>${esc(a.code)}</b> <span class="mute">${esc(a.name)}</span><small>${esc(a.project ? PNAME[a.project] : (a.site === 'YARD' ? 'Main Yard' : '—'))}${a.own === 'rented_in' ? ' · rented' : ''}</small></span>
    <span class="when">${a.alert ? '<span class="tag crit">Alert</span>' : esc(STATE_L[a.state])}</span></button>`).join('') || '<p class="empty">No equipment matches these filters.</p>';
  document.querySelectorAll('.alist').forEach(el => el.innerHTML = rows);
  $('#count').textContent = `${visible().length} of ${assets.length}`;
}
function select(code, focus) {
  selected = code; store.set('sel', code); play = null; map?.trail(null);
  renderList(); renderDetail(true); map?.update(visible(), selected);
  if (focus) map?.focus(byCode[code]);
}
function tile(label, v, unit, warn) {
  return `<div class="${warn ? 'warn' : ''}"><small>${label}</small><strong>${v == null ? '<span class="mute" style="font-size:14px">not reported</span>' : esc(v) + (unit ? `<span class="mute" style="font-size:13px"> ${unit}</span>` : '')}</strong></div>`;
}
function renderDetail(full) {
  const a = byCode[selected], el = $('#detail');
  if (!a) { el.innerHTML = '<p class="empty">Select a machine on the plan or in the list.</p>'; return; }
  const t = a.tel, segs = today(a), n = nowS(), span = n - toS('06:00');
  const wh = sumH(segs, 'w') + sumH(segs, 't'), ih = sumH(segs, 'i'), cost = ih * (IDLE_COST[a.cat] || 0);
  const age = n - a.lastFix;
  const al = D.ALERTS.find(x => x.asset === a.code && alertState[x.id].status !== 'resolved');
  if (!full && el.dataset.code === a.code) {
    // live refresh of the parts that change every 5 s
    const g = $('#gauges'); if (g) g.innerHTML = gauges(a);
    const f = $('#fixage'); if (f) f.textContent = a.state === 'off' || a.state === 'down' ? `${hhmm(a.lastFix)}, parked heartbeat every 15 min` : `${age} s ago, next in ${Math.max(0, 5 - age)} s`;
    return;
  }
  el.dataset.code = a.code;
  el.innerHTML = `
  <div class="dhead"><div class="chips" style="margin-bottom:8px"><span class="tag ${a.state === 'idle' ? 'idle' : a.state === 'down' ? 'crit' : ''}">${STATE_L[a.state]}</span><span class="tag">${OWN_L[a.own] || a.own}</span>${a.contract ? `<span class="tag">${esc(a.contract)}</span>` : ''}</div>
    <h2>${esc(a.code)} · ${esc(a.name)}</h2><div class="mute">${esc(a.model)}</div></div>
  ${al ? `<div class="dsec"><a href="#alerts" data-alert="${al.id}" style="color:inherit;text-decoration:none;display:block"><span class="tag ${al.sev}">${al.sev === 'crit' ? 'Critical' : al.sev === 'high' ? 'High' : 'Info'}</span> <b>${esc(al.title)}</b><div class="mute" style="font-size:13px;margin-top:2px">${al.cost ? 'Estimated ' + fmt$(al.cost) + ' · ' : ''}open alert →</div></a></div>` : ''}
  <div class="dsec"><dl class="kv">
    <dt>Project</dt><dd>${esc(a.project ? PNAME[a.project] : 'Unassigned')}</dd>
    ${a.task ? `<dt>Task</dt><dd>${esc(a.task)}</dd>` : ''}
    ${a.op ? `<dt>Operator</dt><dd>${esc(a.op)}</dd>` : ''}
    <dt>Geofence</dt><dd>${esc(D.SITES.find(s => s.id === a.site)?.name || 'Between sites')}</dd>
    ${a.supplier ? `<dt>${a.own === 'rented_in' ? 'Rented from' : 'Supplier'}</dt><dd>${esc(a.supplier)}</dd>` : ''}
    ${a.parent ? `<dt>Attached to</dt><dd>${esc(a.parent)}</dd>` : ''}
  </dl></div>
  <div class="dsec"><h3>Live readings</h3><div class="gauges" id="gauges">${gauges(a)}</div>
    ${a.stale ? `<p class="mute" style="font-size:13px;margin:8px 0 0">${esc(a.stale)}. Hours are estimated from ignition until the CAN link is repaired.</p>` : ''}</div>
  ${segs.length && a.cat !== 'Attachment' ? `<div class="dsec"><h3>Today, 06:00 to now</h3>
    <div class="strip">${segs.map(s => `<i class="${s[0]}" style="width:${((s[2] - s[1]) / span * 100).toFixed(2)}%" title="${s[0]} ${hhmm(s[1])}–${hhmm(s[2])}"></i>`).join('')}</div>
    <div class="ticks"><span>06:00</span><span>08:00</span><span>10:00</span><span>${hhmm(n)}</span></div>
    <div class="split"><span><i class="sw" style="background:var(--ink)"></i>${a.state === 'travel' || a.route ? 'Driving' : 'Working'} <b class="num">${wh.toFixed(1)} h</b></span><span><i class="sw" style="background:var(--yellow)"></i>Idle <b class="num">${ih.toFixed(1)} h</b></span>${cost >= 1 ? `<span>Idle cost <b class="num">${fmt$(cost)}</b></span>` : ''}</div></div>` : ''}
  ${a.faults ? `<div class="dsec"><h3>Active faults</h3>${a.faults.map(f => `<div class="fault"><b>${esc(f[0])}</b><span>${esc(f[1])}</span><span></span><span class="mute">${esc(f[2])}</span></div>`).join('')}</div>` : ''}
  <div class="dsec"><dl class="kv"><dt>Device</dt><dd>${esc(a.dev)}</dd><dt>Last position</dt><dd id="fixage" class="num">—</dd><dt>Fix quality</dt><dd>${a.dev.startsWith('BLE') ? 'Seen by a nearby gateway' : '3D fix, HDOP 0.9, 14 satellites'}</dd></dl></div>
  <div class="dsec"><h3>Route playback</h3>${trailFor(a) ? `<div style="display:flex;gap:10px;align-items:center"><button class="btn sm" id="playbtn">${play ? 'Pause' : 'Play today'}</button><input type="range" id="scrub" min="0" max="1000" value="${play ? play.v : 1000}" aria-label="Playback position"></div><div class="mute" style="font-size:13px;margin-top:6px" id="playt">Drag to replay 06:00 to now</div>` : '<p class="mute" style="margin:0;font-size:14px">Did not move today.</p>'}</div>`;
  renderDetail(false);
  $('#playbtn')?.addEventListener('click', togglePlay);
  $('#scrub')?.addEventListener('input', e => scrub(+e.target.value));
}
function gauges(a) {
  const t = a.tel;
  const items = [];
  if (a.state === 'travel' || t.speed) items.push(tile('Speed', t.speed ?? 0, 'km/h'));
  if ('rpm' in t) items.push(tile('Engine', t.rpm, 'rpm'));
  if ('cool' in t) items.push(tile('Coolant', t.cool, '°C', t.cool > 103));
  if ('fuel' in t) items.push(tile('Fuel', t.fuel == null ? null : Math.round(t.fuel), '%', t.fuel != null && t.fuel < 15));
  if ('volt' in t) items.push(tile('Battery', t.volt == null ? null : t.volt.toFixed(1), 'V', t.volt === 0));
  if ('hours' in t) items.push(tile('Engine hours', t.hours == null ? null : t.hours.toFixed(1), ''));
  if ('def' in t) items.push(tile('DEF', t.def, '%'));
  if ('load' in t) items.push(tile('Load', t.load, '%'));
  if (!items.length) return tile('Readings', null, '');
  while (items.length % 3) items.push('<div></div>');
  return items.join('');
}
function scrub(v) {
  const a = byCode[selected], tr = trailFor(a); if (!tr) return;
  const L = seg(tr), p = along(tr, L, L[L.length - 1] * v / 1000);
  const n = nowS(), t = toS('06:00') + (n - toS('06:00')) * v / 1000;
  map.trail(tr, v < 1000 ? p.pos : null);
  const el = $('#playt'); if (el) el.textContent = v < 1000 ? `Replaying ${hhmm(Math.round(t))}` : 'Drag to replay 06:00 to now';
  if (play) play.v = v;
}
function togglePlay() {
  if (play) { clearInterval(play.id); play = null; $('#playbtn').textContent = 'Play today'; return; }
  play = { v: 0 }; $('#playbtn').textContent = 'Pause';
  play.id = setInterval(() => { if (!play) return; play.v = Math.min(1000, play.v + 8); const s = $('#scrub'); if (s) s.value = play.v; scrub(play.v); if (play.v >= 1000) { clearInterval(play.id); play = null; const b = $('#playbtn'); if (b) b.textContent = 'Play today'; } }, 40);
}
views.map = () => {
  if (!map) {
    map = YMap.create($('#mapwrap'), D, { onSelect: c => select(c) });
    const sel = $('#f-project'); sel.innerHTML = '<option value="all">All projects</option>' + D.PROJECTS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    const cats = [...new Set(assets.map(a => a.cat))];
    $('#f-cat').innerHTML = '<option value="all">All classes</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
    $('#f-project').addEventListener('change', e => { filt.project = e.target.value; renderList(); map.update(visible(), selected); });
    $('#f-cat').addEventListener('change', e => { filt.cat = e.target.value; renderList(); map.update(visible(), selected); });
    $('#f-q').addEventListener('input', e => { filt.q = e.target.value; renderList(); map.update(visible(), selected); });
    $('#f-state').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; filt.state = b.dataset.s; $('#f-state').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); renderList(); map.update(visible(), selected); });
    document.querySelectorAll('.alist').forEach(l => l.addEventListener('click', e => { const r = e.target.closest('[data-code]'); if (r) select(r.dataset.code, true); }));
    $('#detail').addEventListener('click', e => { const a = e.target.closest('[data-alert]'); if (a) { selAlert = a.dataset.alert; } });
  }
  renderList(); renderDetail(true); map.update(visible(), selected);
};

// ------------------------------------------------------------ alerts
let selAlert = store.get('selAlert', 'A-9031'), alFilter = 'open';
const SEV_L = { crit: 'Critical', high: 'High', info: 'Info' };
const RULES = {
  'Engine fault': [['When', ['an active fault with red stop lamp', 'any active fault', 'an amber warning lamp']], ['is reported by', ['any machine', 'rented-in machines', 'owned machines']], ['for longer than', ['0 s', '30 s', '2 min']], ['raise', ['Critical', 'High']], ['and escalate after', ['10 min', '5 min', '20 min']]],
  'Idle': [['When an engine idles with load under 10% for more than', ['20 min', '10 min', '30 min']], ['on', ['excavators and loaders', 'all earthmoving', 'rented-in machines']], ['at', ['any project', 'Northgate Medical Campus', 'Riverside Interchange']], ['during', ['shift hours', 'any time']], ['raise', ['High', 'Info']], ['then repeat every', ['60 min', '30 min', 'never']]],
  'Security': [['When equipment leaves its geofence', ['without a transfer order', 'outside working hours', 'at any time']], ['or the tracker tamper switch opens, raise', ['Critical', 'High']], ['notify', ['site security, then fleet manager', 'fleet manager only']], ['by', ['push, SMS and phone call', 'push and SMS']]],
  'Commercial': [['When a rental contract reaches', ['90%', '80%', '95%']], ['of its', ['hours allowance', 'amount cap', 'planned end date']], ['raise', ['High', 'Info']], ['for', ['the project manager and finance', 'the fleet manager']]],
};
function alertList() {
  const counts = { crit: 0, high: 0, info: 0 };
  for (const a of D.ALERTS) if (alertState[a.id].status !== 'resolved') counts[a.sev]++;
  const items = D.ALERTS.filter(a => alFilter === 'all' || (alFilter === 'open' ? alertState[a.id].status !== 'resolved' : a.sev === alFilter));
  $('#al-filter').innerHTML = [['open', 'Open'], ['crit', `Critical ${counts.crit}`], ['high', `High ${counts.high}`], ['info', `Info ${counts.info}`], ['all', 'All']].map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${alFilter === k}">${l}</button>`).join('');
  $('#al-list').innerHTML = items.map(a => { const st = alertState[a.id];
    return `<button class="al ${st.status === 'resolved' ? 'done' : ''}" data-id="${a.id}" aria-selected="${a.id === selAlert}">
      <b>${esc(a.title)}</b><span class="num">${a.cost ? fmt$(a.cost, a.cost % 1 ? 2 : 0) : ''}</span>
      <span class="meta"><span class="tag ${a.sev}">${SEV_L[a.sev]}</span><span>${esc(a.type)}</span><span>· ${esc(a.at)}</span>${st.status !== 'open' ? `<span>· ${esc(st.status)}</span>` : ''}${st.assignee ? `<span>· ${esc(st.assignee)}</span>` : ''}</span></button>`; }).join('') || '<p class="empty">Nothing open. Informational alerts also appear in the 17:00 summary.</p>';
}
function logAlert(id, text) { const st = alertState[id]; st.log.push([hhmm(nowS()), text]); store.set('alert.' + id, st); }
function alertBody() {
  const a = D.ALERTS.find(x => x.id === selAlert) || D.ALERTS[0], st = alertState[a.id], n = nowS();
  const steps = (a.steps || []).map(s => {
    let cls = s[2];
    if (cls === 'now' && st.status !== 'open') cls = 'done';
    const left = toS(s[0]) - n;
    const label = s[2] === 'now' && st.status !== 'open' ? s[1].replace(/^Escalate/, 'Not needed: escalate') : s[1];
    return `<li class="${cls}"><span class="t num">${s[0]}</span><span class="m"></span><span>${esc(label)}${cls === 'now' ? `<br><b style="color:var(--crit)" class="num" id="esc-left">${left > 0 ? `in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'escalated, waiting'}</b>` : ''}</span></li>`;
  }).join('');
  const rule = RULES[a.type];
  $('#al-body').innerHTML = `
    <div class="chips" style="margin-bottom:10px"><span class="tag ${a.sev}">${SEV_L[a.sev]}</span><span class="tag">${esc(a.type)}</span><span class="tag">${esc(a.id)}</span><span class="tag">Raised ${esc(a.at)}</span>${a.asset && byCode[a.asset] ? `<a class="tag" href="#map" data-goto="${esc(a.asset)}">Show ${esc(a.asset)} on map</a>` : ''}</div>
    <h1 style="font-size:clamp(24px,2.6vw,32px);line-height:1.1;letter-spacing:-.02em;margin:0 0 12px;font-weight:600;max-width:30ch">${esc(a.title)}</h1>
    <p style="max-width:70ch;margin:0 0 20px">${esc(a.explain)}</p>
    <div class="grid2" style="margin-bottom:20px">
      <div class="card flat"><small class="mute">Estimated cost ${a.sev === 'crit' && a.planLink ? 'at risk today' : ''}</small><div class="cost num">${a.cost ? fmt$(a.cost, a.cost % 1 ? 2 : 0) : 'None yet'}</div>
        ${a.basis.length ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:14px">${a.basis.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>
      <div class="card" style="border-color:var(--ink)"><small class="mute">Recommended action</small><p style="margin:4px 0 12px;font-weight:500">${esc(a.action)}</p>
        <div class="chips">${a.planLink ? '<a class="btn primary" href="#plan">Open recovery options</a>' : ''}${a.billLink ? '<a class="btn primary" href="#billing">Open invoice check</a>' : ''}</div></div>
    </div>
    <div class="chips" style="margin-bottom:18px">
      <button class="btn ${st.status === 'open' ? 'primary' : ''}" data-act="ack" ${st.status !== 'open' ? 'disabled' : ''}>${st.status === 'open' ? 'Acknowledge' : 'Acknowledged'}</button>
      <select data-act="assign" aria-label="Assign to"><option value="">Assign to…</option>${['S. Lindqvist (site lead)', 'J. Ortega (fleet manager)', 'R. Patel (project manager)', 'Finance team'].map(p => `<option ${st.assignee === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
      <select data-act="snooze" aria-label="Snooze"><option value="">Snooze…</option>${(a.sev === 'crit' ? ['15 min'] : ['15 min', '1 h', 'Until tomorrow 07:00']).map(o => `<option>${o}</option>`).join('')}</select>
      <button class="btn" data-act="resolve" ${st.status === 'resolved' ? 'disabled' : ''}>Resolve</button>
    </div>
    <div class="grid2">
      <div><h2>Delivery and escalation</h2>${steps ? `<ol class="steps">${steps}</ol>` : `<p class="mute">${a.sev === 'info' ? 'Informational: shown in the feed and the daily summary at 17:00, no push.' : 'High: push to the assignee, reminder every 30 min until acknowledged.'}</p>`}
        <form id="cform" style="display:flex;gap:8px;margin-top:12px"><input type="text" id="ctext" placeholder="Add a comment" style="flex:1" aria-label="Comment"><button class="btn">Post</button></form>
        <ul class="log" style="margin-top:10px">${[...(a.sev === 'crit' ? [[a.at, 'Created by rule, notifications sent']] : [[a.at, 'Created by rule']]), ...st.log].map(l => `<li><span class="num mute">${esc(l[0])}</span><span>${esc(l[1])}</span></li>`).join('')}</ul></div>
      <div><h2>Rule that raised it</h2>${rule ? `<div class="rule">${rule.map(([t, o]) => `${esc(t)} <select aria-label="${esc(t)}">${o.map(x => `<option>${esc(x)}</option>`).join('')}</select>`).join(' ')}.</div>` : '<p class="mute">Built-in rule; thresholds editable by administrators.</p>'}
        <p class="mute" style="font-size:14px;margin-top:10px">Grouping: events on one machine within 2 min become one alert. Cooldown: 15 min after resolution. Suppressed while the machine has an open work order.</p>
        <p style="font-size:14px">Last 30 days with these settings: <b>14 raised</b>, 9 grouped into existing alerts, 2 suppressed during maintenance.</p></div>
    </div>`;
}
views.alerts = () => { alertList(); alertBody(); };
function alertActions(e) {
  const g = e.target.closest('[data-goto]'); if (g) { selected = g.dataset.goto; store.set('sel', selected); return; }
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const st = alertState[selAlert];
  if (b.dataset.act === 'ack') { st.status = 'acknowledged'; logAlert(selAlert, 'Acknowledged by you; escalation stopped'); }
  if (b.dataset.act === 'resolve') { st.status = 'resolved'; logAlert(selAlert, 'Resolved by you'); }
  refreshAlertFlags(); badge(); views.alerts();
}
function alertChange(e) {
  const s = e.target.closest('select[data-act]'); if (!s || !s.value) return;
  const st = alertState[selAlert];
  if (s.dataset.act === 'assign') { st.assignee = s.value; logAlert(selAlert, 'Assigned to ' + s.value); }
  if (s.dataset.act === 'snooze') { st.status = 'snoozed'; logAlert(selAlert, 'Snoozed for ' + s.value); }
  badge(); views.alerts();
}

// ------------------------------------------------------------ recovery plan
const CREW = 412;
let weights = store.get('weights', { time: 3, cost: 3, cert: 2, fit: 2 }), chosen = store.get('chosen', null);
function scoreOptions() {
  const opts = D.PLAN.options.map(o => ({ ...o, mid: (o.resume[0] + o.resume[1]) / 2, crew: o.idleH * CREW }));
  opts.forEach(o => o.total = o.rental + o.transport + o.crew + o.penalty);
  const r = k => [Math.min(...opts.map(o => o[k])), Math.max(...opts.map(o => o[k]))];
  const [tmin, tmax] = r('mid'), [cmin, cmax] = r('total');
  const W = weights.time + weights.cost + weights.cert + weights.fit || 1;
  for (const o of opts) {
    o.parts = { time: 1 - (o.mid - tmin) / (tmax - tmin || 1), cost: 1 - (o.total - cmin) / (cmax - cmin || 1), cert: 1 - o.risk, fit: o.fit };
    o.score = 100 * (weights.time * o.parts.time + weights.cost * o.parts.cost + weights.cert * o.parts.cert + weights.fit * o.parts.fit) / W;
  }
  return opts.sort((a, b) => b.score - a.score);
}
const UPDATES = {
  A: ['TR-52 and TL-3 dispatched from Main Yard to Harbor Road Culvert, route via Route 9 (avoids 4.1 m rail bridge)', 'EX-131 transfer order TO-7713 created; Harbor Rd foreman L. Fischer notified', 'Harbor Rd 03-150 backfill continues with L-12 only', 'Pipe crew told: resume about 13:05; DL-3392 unchanged', 'EX-209 logged as supplier breakdown with Ridgeway at 10:41; rent stops'],
  B: ['Breakdown and swap request sent to Ridgeway under RC-5547 clause 9', 'Pipe crew moved to pipe bedding prep until 14:40', 'DL-3392 unchanged; site will unload with L-31'],
  C: ['Rental request RQ-2210 sent to Atlas Equipment, 25 t excavator, delivery 13:10', 'PO raised against 02-315 Trenching', 'EX-209 logged as supplier breakdown with Ridgeway'],
  D: ['Ridgeway mechanic booked, on site 11:40', 'Pipe crew on standby; decision review at 13:00 if not repaired'],
  E: ['Crew reassigned to 02-220 backfill at Sta 9+00 with L-31', 'Trench 02-315 moved to Thu 19 Nov; float now 0 days', 'DL-3392 redirected to laydown area B'],
};
views.plan = () => {
  const opts = scoreOptions(), maxT = 300, maxC = Math.max(...opts.map(o => o.total));
  $('#plan-weights').innerHTML = [['time', 'Time to resume'], ['cost', 'Total cost'], ['cert', 'Certainty'], ['fit', 'Fit for the task']].map(([k, l]) => `<label>${l} <b>${weights[k]}</b><input type="range" min="0" max="5" value="${weights[k]}" data-w="${k}"></label>`).join('');
  $('#plan-opts').innerHTML = opts.map((o, i) => {
    const res = n => hhmm(nowS() - (nowS() % 60) + n * 60);
    return `<div class="opt ${i === 0 ? 'best' : ''}">
    <div class="rank">${i + 1}</div>
    <div><span class="tag" style="margin-bottom:4px">${esc(o.kind)}</span>${chosen === o.id ? ' <span class="tag ok">Chosen</span>' : ''}<h3>${esc(o.title)}</h3><p>${esc(o.detail)}</p></div>
    <div class="viz"><div class="mute" style="font-size:13px">Crew working again ${o.resume[0] === o.resume[1] ? `at <b style="color:var(--ink)">${res(o.resume[0])}</b>` : `between <b style="color:var(--ink)">${res(o.resume[0])} and ${res(o.resume[1])}</b>`}</div>
      <div class="resume"><i class="${o.resume[0] !== o.resume[1] ? 'range' : ''}" style="left:0;width:${o.resume[1] / maxT * 100}%"></i></div>
      <div class="mute" style="font-size:13px;margin-top:10px">Cost <b style="color:var(--ink)" class="num">${fmt$(o.total)}</b></div>
      <div class="stack" style="width:${Math.max(6, o.total / maxC * 100)}%">${o.rental + o.transport ? `<i class="rc" style="flex:${o.rental + o.transport}"></i>` : ''}<i class="ic" style="flex:${o.crew}"></i>${o.penalty ? `<i class="pe" style="flex:${o.penalty}"></i>` : ''}</div>
      <div class="money"><span>Rent + transport ${fmt$(o.rental + o.transport)}</span><span>Idle crew ${fmt$(o.crew)}</span><span>Penalty exposure ${fmt$(o.penalty)}</span></div></div>
    <div class="score"><strong class="num">${o.score.toFixed(0)}</strong><span class="mute" style="font-size:12px">score</span><br><button class="btn sm ${i === 0 && !chosen ? 'primary' : ''}" data-choose="${o.id}" style="margin-top:8px">${chosen === o.id ? 'Chosen' : 'Choose'}</button></div></div>`; }).join('');
  const c = opts.find(o => o.id === chosen);
  $('#plan-log').innerHTML = c ? `<h2>Decision recorded</h2><p class="mute" style="margin-top:-6px">${esc(c.title)}. Chosen by you at ${hhmm(store.get('chosenAt', nowS()))}; score ${c.score.toFixed(0)} with weights ${weights.time}/${weights.cost}/${weights.cert}/${weights.fit}. Kept with the incident so the actual restart time can be compared later.</p><ul class="log">${UPDATES[c.id].map((u, i) => `<li><span class="num mute">${hhmm(store.get('chosenAt', nowS()) + i * 20)}</span><span>${esc(u)}</span></li>`).join('')}</ul><button class="btn sm" id="undo" style="margin-top:10px">Undo decision</button>` :
    `<h2>How the ranking works</h2><p class="mute" style="font-size:14px;margin-top:-4px">Each option gets four scores from 0 to 1: time to resume and total cost relative to the other options, certainty (1 minus the chance the plan fails), and fit (machine class and productivity). The weights above set how much each counts. Total cost = rent and transport + crew standing time at ${fmt$(CREW)}/h + expected liquidated damages.</p>`;
};
// ------------------------------------------------------------ billing
function bestBlocks(days, r) {
  const memo = [[0, []]];
  for (let d = 1; d <= days; d++) {
    let best = null;
    for (const [n, size, price] of [['4-week', 28, r.four], ['week', 7, r.weekly], ['day', 1, r.daily]]) {
      const [c, p] = memo[Math.max(0, d - size)];
      const cand = [c + price, p.concat(n)];
      if (!best || cand[0] < best[0] || (cand[0] === best[0] && cand[1].length < best[1].length)) best = cand;
    }
    memo[d] = best;
  }
  const counts = {}; for (const b of memo[days][1]) counts[b] = (counts[b] || 0) + 1;
  return [memo[days][0], counts];
}
let calcIn = store.get('calc', { days: 11, hours: 87.5 });
function calc() {
  const r = D.BILL.contract.rates, [rent, counts] = bestBlocks(calcIn.days, r);
  const allow = (counts['4-week'] || 0) * 160 + (counts.week || 0) * 40 + (counts.day || 0) * 8;
  const ot = Math.max(0, calcIn.hours - allow), otRate = Math.round(rent / allow * 0.5 * 100) / 100;
  const naive = calcIn.days * r.daily;
  $('#calc-out').innerHTML = `<div class="blocks">${Object.entries(counts).map(([k, v]) => Array.from({ length: v }, () => `<span class="${k === 'day' ? 'd' : ''}">${k}</span>`).join('')).join('')}</div>
    <table><tbody><tr><td>Rent, cheapest mix</td><td class="r num">${fmt$(rent, 2)}</td></tr><tr class="sub"><td>Same days at the day rate</td><td class="r num">${fmt$(naive, 2)}</td></tr>
    <tr><td>Hours allowance</td><td class="r num">${allow} h</td></tr><tr><td>Overtime ${ot.toFixed(1)} h × ${fmt$(otRate, 2)}</td><td class="r num">${fmt$(ot * otRate, 2)}</td></tr>
    <tr class="total"><td>Rent + overtime</td><td class="r num">${fmt$(rent + ot * otRate, 2)}</td></tr></tbody></table>`;
}
views.billing = () => {
  const B = D.BILL;
  $('#bill-cal').innerHTML = B.days.map(([d, e, p, i, f]) => {
    const dt = new Date(d + 'T12:00:00'), wd = dt.toLocaleDateString('en-GB', { weekday: 'short' }), dd = dt.getDate();
    const adj = f === 'adj' ? 2.0 : 0, H = 12, px = v => (v / H * 100).toFixed(1) + '%';
    return `<div class="${f === 'brk' ? 'brk' : ''} ${f === 'after' ? 'after' : ''} ${wd === 'Sun' ? 'sun' : ''}"><b>${wd} ${dd}</b><span class="num">${f === 'after' ? 'billed' : f === 'brk' ? 'breakdown' : e ? e.toFixed(1) + ' h' : '—'}</span>
      <span class="col">${p ? `<i class="p" style="height:${px(p - (adj ? 1.6 : 0))}"></i>` : ''}${adj ? `<i class="adj" style="height:${px(1.6)}"></i>` : ''}${i ? `<i class="id" style="height:${px(i)}"></i>` : ''}<span class="capline" style="bottom:${px(8)}"></span></span></div>`; }).join('');
  const tbl = rows => rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="r num">${esc(r[2])} ${esc(r[3])}</td><td class="r num">${esc(r[5])}</td></tr>`).join('');
  $('#bill-exp').innerHTML = tbl(B.expected) + `<tr class="total"><td></td><td>Expected from ledger</td><td></td><td class="r num">$${B.expectedTotal}</td></tr>`;
  $('#bill-sup').innerHTML = tbl(B.billed) + `<tr class="total"><td></td><td>Supplier invoice 88412</td><td></td><td class="r num">$${B.billedTotal}</td></tr>`;
  $('#bill-find').innerHTML = B.findings.map(f => `<div class="finding"><b>${esc(f[0])}: $${esc(f[3])} over</b> <span class="mute">(billed $${esc(f[1])}, expected $${esc(f[2])})</span><br>${esc(f[4])}</div>`).join('');
  $('#bill-ledger').innerHTML = B.ledger.map(r => `<tr><td class="mono" data-l="Entry">${esc(r[0])}</td><td data-l="Day">${esc(r[1])}</td><td data-l="Source">${esc(r[2])}</td><td class="r num" data-l="Engine h">${esc(r[3])}</td><td class="r num" data-l="Productive">${esc(r[4])}</td><td class="r num" data-l="Idle">${esc(r[5])}</td><td data-l="Quality / reason">${esc(r[6])}</td><td data-l="Approved by">${esc(r[7])}</td></tr>`).join('');
  $('#c-days').value = calcIn.days; $('#c-hours').value = calcIn.hours; $('#c-days-v').textContent = calcIn.days; $('#c-hours-v').textContent = calcIn.hours;
  calc();
};
function disputeText() {
  const B = D.BILL;
  return `To: Ridgeway Plant Hire, accounts receivable\nRe: Invoice 88412, contract ${B.contract.id}, ${B.contract.asset} 30 t excavator\n\nWe have approved $${B.expectedTotal} of this invoice and dispute $${B.disputed}:\n\n` +
    B.findings.map(f => `- ${f[0]}: billed $${f[1]}, contract terms give $${f[2]}. ${f[4]}`).join('\n') +
    `\n\nAttached: daily engine-hour records from the machine's CAN bus (11 days), the hour-meter photo for 12 Nov, the call-off confirmation RW-CO-20931 and the breakdown log for 10 Nov.\nPlease send a credit note for $${B.disputed} or a corrected invoice.\n\nHalvorsen Civil, plant accounts`;
}

// ------------------------------------------------------------ projects
views.projects = () => {
  const P = D.PROJECT_WEEK;
  const plan = P.assets.reduce((s, a) => s + a[2], 0), work = P.assets.reduce((s, a) => s + a[3], 0), idle = P.assets.reduce((s, a) => s + a[4], 0);
  const idleCost = P.assets.reduce((s, a) => s + a[4] * a[5], 0), rent = P.assets.filter(a => a[1] === 'rented_in').reduce((s, a) => s + a[6] * 3, 0);
  const act = P.codes.reduce((s, c) => s + c[1], 0), bud = P.codes.reduce((s, c) => s + c[2], 0);
  $('#pj-kpis').innerHTML = `<div><small>Utilisation, working of planned</small><strong>${Math.round(work / plan * 100)}%</strong><em>${work.toFixed(1)} of ${plan} h</em></div>
    <div><small>Idle hours</small><strong>${idle.toFixed(1)} h</strong><em class="bad">${fmt$(idleCost)} in fuel and wear</em></div>
    <div><small>Rented-in cost this week</small><strong>${fmt$(rent)}</strong><em>2 machines from Ridgeway</em></div>
    <div><small>Equipment cost to date</small><strong>${fmt$(act)}</strong><em class="${act > bud ? 'bad' : 'good'}">${act > bud ? fmt$(act - bud) + ' over' : fmt$(bud - act) + ' under'} budget</em></div>`;
  const max = Math.max(...P.assets.map(a => a[2]));
  $('#pj-rows').innerHTML = P.assets.map(([c, own, pl, w, i, ic, rd]) => {
    const u = w / pl, flag = own === 'rented_in' && u < 0.3;
    return `<tr><td data-l="Machine"><b>${esc(c)}</b> <span class="mute">${own === 'rented_in' ? 'rented' : ''}</span></td>
      <td style="width:46%" data-l="Planned vs actual"><div class="bar" style="width:${pl / max * 100}%;outline:1px solid var(--line2)"><i style="width:${w / pl * 100}%"></i><i class="y" style="left:${w / pl * 100}%;width:${i / pl * 100}%"></i></div></td>
      <td class="r num" data-l="Working">${w.toFixed(1)} / ${pl} h</td><td class="r num" data-l="Idle cost">${fmt$(i * ic)}</td>
      <td data-l="Note">${flag ? `<span class="tag crit">Unneeded rental</span>` : u < 0.7 ? '<span class="tag high">Below plan</span>' : ''}</td></tr>`; }).join('');
  const cmax = Math.max(...P.codes.map(c => Math.max(c[1], c[2])));
  $('#pj-codes').innerHTML = P.codes.map(([n, a, b]) => `<tr><td data-l="Cost code">${esc(n)}</td><td style="width:40%" data-l="Actual vs budget"><div class="bar"><i style="width:${a / cmax * 100}%;${a > b ? 'background:var(--crit)' : ''}"></i></div><div style="height:2px;margin-top:3px;background:var(--mute);width:${b / cmax * 100}%"></div></td><td class="r num" data-l="Actual">${fmt$(a)}</td><td class="r num" data-l="Budget">${fmt$(b)}</td></tr>`).join('');
};

// ------------------------------------------------------------ field app
let insp = store.get('insp', { 'Walkaround, leaks': 'p', 'Tracks and rollers': 'p', 'Bucket and teeth': 'f', 'Lights and beacon': 'p', 'Seat belt and ROPS': 'p', 'Fire extinguisher': null }), queued = store.get('queued', 3);
let pod = store.get('pod', { a: 10, r: 2 }), frameT = 0;
views.field = () => {
  $('#insp-list').innerHTML = Object.entries(insp).map(([k, v]) => `<div class="check"><span>${esc(k)}${v === 'f' && k.startsWith('Bucket') ? '<br><small class="mute">2 teeth missing · photo attached</small>' : ''}</span><div class="seg" data-item="${esc(k)}"><button aria-pressed="${v === 'p'}" data-v="p">Pass</button><button class="f" aria-pressed="${v === 'f'}" data-v="f">Fail</button></div></div>`).join('');
  const done = Object.values(insp).every(Boolean);
  $('#insp-submit').disabled = !done; $('#insp-submit').textContent = done ? 'Submit inspection' : 'Answer every item';
  $('#q-count').textContent = queued;
  $('#pod-a').textContent = pod.a; $('#pod-r').textContent = pod.r;
};
function frames() {
  if (route !== 'field' && route !== 'devices') return;
  const F = ['0CF00400 F0 7D A5 90 33 00 FF FF', '18FEEE00 87 FF FF FF FF FF FF FF', '18FEF200 8A 02 FF FF FF FF FF FF', '18FEE500 FD 77 01 00 FF FF FF FF', '18FEFC00 FF B4 FF FF FF FF FF FF', '18FECA00 00 FF 00 00 00 00 FF FF', '18FEF700 FF FF FF FF 2C 02 FF FF'];
  frameT++;
  const f = F[frameT % F.length], el = $('#frames');
  if (el && route === 'field') { el.insertAdjacentHTML('afterbegin', `<div>${hhmmss(nowS())} ${esc(f)}</div>`); while (el.children.length > 8) el.lastChild.remove(); }
  const con = $('#con-rows');
  if (con && route === 'devices') {
    const d = J1939.decode(f);
    const txt = d.dm1 ? (d.dm1.dtcs.length ? d.dm1.dtcs.map(x => `SPN ${x.spn} FMI ${x.fmi}`).join(', ') : 'No active faults') : d.values.map(v => `${v.name} ${v.value == null ? v.q : (+v.value.toFixed(2)) + ' ' + v.unit}`).join(' · ');
    con.insertAdjacentHTML('afterbegin', `<tr><td>${hhmmss(nowS())}</td><td>${esc(f.slice(0, 8))}</td><td>${d.id.pgn} ${esc(d.name)}</td><td>${d.id.sa}</td><td>${esc(f.slice(9))}</td><td style="font-family:inherit">${esc(txt)}</td></tr>`);
    while (con.children.length > 9) con.lastChild.remove();
  }
}

// ------------------------------------------------------------ devices
function decodeBox() {
  const out = $('#dec-out');
  try {
    const d = J1939.decode($('#dec-in').value);
    let h = `<p style="margin:8px 0">PGN <b>${d.id.pgn}</b> (${esc(d.name)}), priority ${d.id.prio}, source address ${d.id.sa}${d.id.da !== 255 ? ', destination ' + d.id.da : ''}</p>`;
    if (d.dm1) h += `<p class="mute" style="margin:0 0 6px">Lamps: ${Object.entries(d.dm1.lamps).map(([k, v]) => `${k} ${v}`).join(', ')}</p>` + (d.dm1.dtcs.length ? `<table><tr><th>SPN</th><th>FMI</th><th>Meaning</th><th class="r">Count</th></tr>${d.dm1.dtcs.map(x => `<tr><td>${x.spn}</td><td>${x.fmi}</td><td>${esc(J1939.FMI[x.fmi] || 'see manufacturer table')}</td><td class="r">${x.oc}</td></tr>`).join('')}</table>` : '<p>No active faults.</p>');
    else if (d.values.length) h += `<table><tr><th>SPN</th><th>Parameter</th><th class="r">Raw</th><th class="r">Value</th><th>Quality</th></tr>${d.values.map(v => `<tr><td>${v.spn}</td><td>${esc(v.name)}</td><td class="r mono">0x${v.raw.toString(16).toUpperCase()}</td><td class="r num">${v.value == null ? '—' : +v.value.toFixed(3) + ' ' + esc(v.unit)}</td><td>${v.q === 'ok' ? '<span class="tag ok">ok</span>' : `<span class="tag high">${esc(v.q)}</span>`}</td></tr>`).join('')}</table>`;
    else h += '<p class="mute">This PGN is stored raw. Manufacturer-specific PGNs are mapped per make and model.</p>';
    out.innerHTML = h;
  } catch (e) { out.innerHTML = `<p style="color:var(--crit)">${esc(e.message)}</p>`; }
}
views.devices = () => {
  $('#dev-rows').innerHTML = D.DEVICES.map(r => `<tr><td data-l="Asset"><b>${esc(r[0])}</b></td><td data-l="Device">${esc(r[1])}<br><span class="mono mute">${esc(r[2])}</span></td><td data-l="Power" class="num">${esc(r[3])}</td><td data-l="Last position" class="num">${esc(r[4])}</td><td data-l="Last CAN" class="num">${esc(r[5])}</td><td data-l="Data this month" class="num">${esc(r[6])}</td><td data-l="Firmware" class="mono">${esc(r[7])}</td><td data-l="Issue">${r[8] ? `<span class="tag high">${esc(r[8])}</span>` : '<span class="tag ok">Healthy</span>'}</td></tr>`).join('');
  decodeBox();
};

// ------------------------------------------------------------ customer
views.customer = () => {
  const C = D.CUSTOMER, mx = byCode['MX-11'];
  const eta = mx.state === 'travel' ? hhmm(nowS() + Math.round((mx.L[mx.L.length - 1] - mx.s) / ((mx.tel.speed || 40) / 36))) : 'Arrived';
  $('#cu-del').innerHTML = C.deliveries.map((d, i) => `<tr><td data-l="Delivery" class="mono">${esc(d[0])}</td><td data-l="Load">${esc(d[1])}</td><td data-l="Status">${i === 0 && mx.state !== 'travel' ? 'On site' : esc(d[2])}</td><td data-l="ETA" class="num">${i === 0 ? esc(eta) : esc(d[3])}</td><td data-l="Gate / proof">${esc(d[4])}</td></tr>`).join('');
  $('#cu-use').innerHTML = C.usage.map(u => `<tr><td data-l="Equipment">${esc(u[0])}</td><td data-l="Working this week" class="r num">${esc(u[1])}</td><td data-l="Idle" class="r num">${esc(u[2])}</td></tr>`).join('');
  $('#cu-inv').innerHTML = C.invoices.map(u => `<tr><td data-l="Invoice" class="mono">${esc(u[0])}</td><td data-l="Period">${esc(u[1])}</td><td data-l="Amount" class="r num">${esc(u[2])}</td><td data-l="Status">${esc(u[3])}</td></tr>`).join('');
};

// ------------------------------------------------------------ events
document.addEventListener('click', e => {
  const al = e.target.closest('#al-list [data-id]'); if (al) { selAlert = al.dataset.id; store.set('selAlert', selAlert); views.alerts(); if (innerWidth < 760) $('#al-body').scrollIntoView({ behavior: 'smooth' }); return; }
  const af = e.target.closest('#al-filter [data-f]'); if (af) { alFilter = af.dataset.f; alertList(); return; }
  if (e.target.closest('#al-body')) alertActions(e);
  const ch = e.target.closest('[data-choose]'); if (ch) { chosen = ch.dataset.choose; store.set('chosen', chosen); store.set('chosenAt', nowS()); views.plan(); $('#plan-log').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  if (e.target.id === 'undo') { chosen = null; store.set('chosen', null); views.plan(); return; }
  if (e.target.id === 'dispute') { $('#dispute-box').hidden = false; $('#dispute-text').textContent = disputeText(); return; }
  if (e.target.id === 'copy-dispute') { navigator.clipboard?.writeText(disputeText()).then(() => e.target.textContent = 'Copied', () => e.target.textContent = 'Select the text to copy'); return; }
  const sg = e.target.closest('.seg[data-item] button'); if (sg) { insp[sg.parentElement.dataset.item] = sg.dataset.v; store.set('insp', insp); views.field(); return; }
  if (e.target.id === 'insp-submit') { queued++; store.set('queued', queued); e.target.textContent = 'Saved on device, queued for sync'; e.target.disabled = true; $('#q-count').textContent = queued; return; }
  const pq = e.target.closest('[data-pod]'); if (pq) { const [k, d] = pq.dataset.pod.split(':'); pod[k] = Math.max(0, Math.min(12, pod[k] + +d)); if (pod.a + pod.r > 12) pod[k === 'a' ? 'r' : 'a'] = 12 - pod[k]; store.set('pod', pod); views.field(); return; }
  if (e.target.id === 'pod-clear') { const c = $('#sig'); c.getContext('2d').clearRect(0, 0, c.width, c.height); return; }
  if (e.target.id === 'pod-submit') { e.target.textContent = `Delivered: ${pod.a} accepted, ${pod.r} rejected`; e.target.disabled = true; return; }
  const pre = e.target.closest('[data-frame]'); if (pre) { $('#dec-in').value = pre.dataset.frame; decodeBox(); return; }
});
document.addEventListener('change', e => { if (e.target.closest('#al-body')) alertChange(e); });
document.addEventListener('input', e => {
  const w = e.target.dataset?.w; if (w) { weights[w] = +e.target.value; store.set('weights', weights); views.plan(); return; }
  if (e.target.id === 'c-days' || e.target.id === 'c-hours') { calcIn[e.target.id === 'c-days' ? 'days' : 'hours'] = +e.target.value; store.set('calc', calcIn); $('#c-days-v').textContent = calcIn.days; $('#c-hours-v').textContent = calcIn.hours; calc(); }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'cform') { e.preventDefault(); const v = $('#ctext').value.trim(); if (v) { logAlert(selAlert, 'You: ' + v); views.alerts(); } }
  if (e.target.id === 'dec-form') { e.preventDefault(); decodeBox(); }
});
// signature pad
{
  const c = $('#sig'), ctx = c.getContext('2d'); let drawing = false;
  const fitC = () => { const r = c.getBoundingClientRect(); if (r.width) { c.width = r.width * 2; c.height = r.height * 2; ctx.scale(2, 2); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = getComputedStyle(c).color; } };
  const ro2 = new ResizeObserver(fitC); ro2.observe(c);
  const p = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', e => { drawing = true; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...p(e)); });
  c.addEventListener('pointermove', e => { if (drawing) { ctx.lineTo(...p(e)); ctx.stroke(); } });
  c.addEventListener('pointerup', () => drawing = false);
}

// clock and cadence
setInterval(() => {
  $('#clock').textContent = hhmmss(nowS());
  if (route === 'alerts') { const el = $('#esc-left'); if (el) { const a = D.ALERTS.find(x => x.id === selAlert); const s = a?.steps?.find(x => x[2] === 'now'); if (s) { const left = toS(s[0]) - nowS(); el.textContent = left > 0 ? `in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'escalated, waiting'; } } }
  if (route === 'map') { const f = $('#fixage'), a = byCode[selected]; if (f && a) { const age = nowS() - a.lastFix; f.textContent = a.state === 'off' || a.state === 'down' ? `${hhmm(a.lastFix)}, parked heartbeat every 15 min` : `${age} s ago, next in ${Math.max(0, 5 - age)} s`; } }
}, 1000);
setInterval(step, 5000);
setInterval(frames, 700);
setInterval(() => { if (route === 'customer') views.customer(); }, 5000);
$('#clockdate').textContent = D.SCENARIO.label;
badge(); go();
}
