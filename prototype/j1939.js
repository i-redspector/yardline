/* Browser port of reference/j1939 (Go). Same scaling, same not-available rules. */
window.J1939 = (() => {
  const DEFS = {
    61444: ['EEC1', [[513,'Actual engine torque','%',2,1,1,-125],[190,'Engine speed','rpm',3,2,0.125,0]]],
    65253: ['HOURS', [[247,'Engine total hours','h',0,4,0.05,0]]],
    65262: ['ET1', [[110,'Coolant temperature','°C',0,1,1,-40],[175,'Oil temperature','°C',2,2,0.03125,-273]]],
    65266: ['LFE1', [[183,'Fuel rate','L/h',0,2,0.05,0]]],
    65276: ['DD1', [[96,'Fuel level','%',1,1,0.4,0]]],
    65265: ['CCVS1', [[84,'Wheel-based speed','km/h',1,2,1/256,0]]],
    65217: ['VDHR', [[917,'Total distance','km',0,4,0.005,0]]],
    65271: ['VEP1', [[168,'Battery potential','V',4,2,0.05,0]]],
    65226: ['DM1', null],
  };
  function parseId(raw) {
    const pf = (raw >>> 16) & 0xff, ps = (raw >>> 8) & 0xff, dp = (raw >>> 24) & 1;
    const pgn = pf < 240 ? (dp << 16) | (pf << 8) : (dp << 16) | (pf << 8) | ps;
    return { prio: (raw >>> 26) & 7, pgn, sa: raw & 0xff, da: pf < 240 ? ps : 0xff };
  }
  function le(b, o, n) { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + b[o + i]; return v; }
  function quality(raw, n) {
    const max = n === 1 ? 0xfa : n === 2 ? 0xfaff : 0xfaffffff;
    const errLo = n === 1 ? 0xfe : n === 2 ? 0xfe00 : 0xfe000000;
    const errHi = n === 1 ? 0xfe : n === 2 ? 0xfeff : 0xfeffffff;
    if (raw <= max) return 'ok';
    if (raw >= errLo && raw <= errHi) return 'error';
    return 'not available';
  }
  function dm1(b) {
    const lamp = s => ['off','on','error','n/a'][s];
    const out = { lamps: { MIL: lamp(b[0] >> 6 & 3), 'Red stop': lamp(b[0] >> 4 & 3), 'Amber warning': lamp(b[0] >> 2 & 3), Protect: lamp(b[0] & 3) }, dtcs: [] };
    for (let i = 2; i + 4 <= b.length; i += 4) {
      const spn = b[i] | (b[i + 1] << 8) | ((b[i + 2] >> 5) << 16), fmi = b[i + 2] & 0x1f, oc = b[i + 3] & 0x7f;
      if ((spn === 0 && fmi === 0) || (spn === 0x7ffff && fmi === 31)) continue;
      out.dtcs.push({ spn, fmi, oc });
    }
    return out;
  }
  function decode(line) {
    const parts = line.trim().split(/[\s#:]+/).filter(Boolean);
    if (parts.length < 2) throw new Error('Expected an identifier followed by data bytes');
    const raw = parseInt(parts[0], 16);
    if (!Number.isFinite(raw) || raw > 0x1fffffff) throw new Error('Identifier must be 29-bit hex, e.g. 18FEEE00');
    let bytes = parts.slice(1);
    if (bytes.length === 1 && bytes[0].length > 2) bytes = bytes[0].match(/../g) || [];
    const b = bytes.map(x => parseInt(x, 16));
    if (b.some(x => !Number.isFinite(x) || x > 255)) throw new Error('Data bytes must be hex 00-FF');
    const id = parseId(raw);
    const def = DEFS[id.pgn];
    const res = { id, name: def ? def[0] : 'not mapped', values: [], dm1: null };
    if (!def) return res;
    if (id.pgn === 65226) { res.dm1 = dm1(b); return res; }
    for (const [spn, name, unit, start, len, scale, off] of def[1]) {
      if (start + len > b.length) throw new Error(`SPN ${spn} needs ${start + len} bytes`);
      const r = le(b, start, len), q = quality(r, len);
      res.values.push({ spn, name, unit, raw: r, q, value: q === 'ok' ? r * scale + off : null });
    }
    return res;
  }
  const FMI = { 0:'above normal, most severe', 1:'below normal, most severe', 2:'erratic or incorrect', 3:'voltage above normal', 4:'voltage below normal', 5:'current below normal', 7:'mechanical system not responding', 15:'above normal, least severe', 16:'above normal, moderately severe', 17:'below normal, least severe', 18:'below normal, moderately severe', 31:'condition exists' };
  return { decode, FMI, DEFS };
})();
