// Phase 1 – Datenfundament: Haustüren aus Gebäudeumrissen für Hektare ohne Adressen, jede Tür mit Straße.
// Eingaben: t/h_*.wasm (Kartenkacheln Z14, flächendeckend; Z15 nur teilweise), build/p1/cells.json, build/p1/unnamed.json (Export aus der App).
// Ausgabe: build/p1/doors.json (+ Kennzahlen auf stdout). Aufruf: node build/p1/doors.js
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const M = require(path.join(__dirname, 'mvt.js'));

// ---------- EPSG:3035 (identisch mit der App)
const A = 6378137, F = 1 / 298.257222101, E2 = 2 * F - F * F, E = Math.sqrt(E2);
const LAT0 = 52 * Math.PI / 180, LON0 = 10 * Math.PI / 180, FE = 4321000, FN = 3210000;
const q = (phi) => { const s = Math.sin(phi); return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s))); };
const QP = q(Math.PI / 2), RQ = A * Math.sqrt(QP / 2), B0 = Math.asin(q(LAT0) / QP);
const DD = A * (Math.cos(LAT0) / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2)) / (RQ * Math.cos(B0));
const sB0 = Math.sin(B0), cB0 = Math.cos(B0);
function fwd(lon, lat) {
  const lam = lon * Math.PI / 180, beta = Math.asin(q(lat * Math.PI / 180) / QP);
  const b = RQ * Math.sqrt(2 / (1 + sB0 * Math.sin(beta) + cB0 * Math.cos(beta) * Math.cos(lam - LON0)));
  return [FE + b * DD * Math.cos(beta) * Math.sin(lam - LON0), FN + (b / DD) * (cB0 * Math.sin(beta) - sB0 * Math.cos(beta) * Math.cos(lam - LON0))];
}

// ---------- Regeln (Masterplan Phase 1)
const MIN_AREA = 30;            // m²: kleiner = Garage, Schuppen
const MAX_STREET_DIST = 100;    // m: weiter weg = keine Straße zuordnen
const NONRES = new Set(['industrial', 'commercial', 'retail', 'allotments', 'cemetery', 'military', 'railway', 'garages', 'landfill', 'quarry', 'brownfield', 'construction', 'university', 'school', 'hospital', 'sports_centre', 'stadium', 'parking', 'farmland', 'meadow', 'orchard', 'vineyard', 'golf_course', 'zoo', 'theme_park', 'wastewater_plant', 'pitch']);
// Alle befahr- oder begehbaren Wege mit Namen; Spielstraßen (other/living_street) und Fußgängerzonen zählen ausdrücklich mit
const ROAD_OK = (kd, det) => kd !== 'rail' && kd !== 'ferry' && kd !== 'aerialway' && det !== 'rail' && det !== 'platform';

const cellsIn = JSON.parse(fs.readFileSync(path.join(__dirname, 'cells.json'), 'utf8')).cells; // [c, x, y, doors, hasNamed, nPts, nHn]
const unnamed = JSON.parse(fs.readFileSync(path.join(__dirname, 'unnamed.json'), 'utf8'));      // [i, x, y, cell, hn]
const gk = (x, y) => Math.floor(x / 100) + ',' + Math.floor(y / 100);
const cellByKey = new Map(); for (const c of cellsIn) cellByKey.set(gk(c[1], c[2]), c);

// ---------- Kacheln lesen
const packs = fs.readdirSync(path.join(ROOT, 't')).filter(f => /^h_\d+_\d+_\d+\.wasm$/.test(f));
const bld = [];          // [x, y, area, key]
const segs = new Map();  // Raster 50 m -> [[x1,y1,x2,y2,nameId,major]]
const names = [], nameId = new Map(); const nid = (s) => { let i = nameId.get(s); if (i === undefined) { i = names.length; names.push(s); nameId.set(s, i); } return i; };
const lus = [];          // nicht bewohnte Flächen: {bb, ring}
const seenTile = new Set(), seenSeg = new Set();
const G = 50, sk = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
function addSeg(a, b, n, major) {
  const key = Math.round(a[0]) + ',' + Math.round(a[1]) + ',' + Math.round(b[0]) + ',' + Math.round(b[1]) + ',' + n; if (seenSeg.has(key)) return; seenSeg.add(key);
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) { const k = gx + ',' + gy; let L = segs.get(k); if (!L) segs.set(k, L = []); L.push([a[0], a[1], b[0], b[1], n, major]); }
}
const tileLL = (z, x, y) => { const n = 2 ** z, lon0 = x / n * 360 - 180, lon1 = (x + 1) / n * 360 - 180, lat = (yy) => Math.atan(Math.sinh(Math.PI * (1 - 2 * yy / n))) * 180 / Math.PI; return [lon0, lat(y + 1), lon1, lat(y)]; };
let tiles = 0;
for (const f of packs) {
  const P = M.openPack(path.join(ROOT, 't', f));
  for (const k of P.idx.keys()) {
    const [z, x, y] = k.split('/').map(Number); if ((z !== 14 && z !== 15) || seenTile.has(k)) continue; seenTile.add(k); tiles++;
    const [w, s, e, n] = tileLL(z, x, y);
    const fe = M.decodeTile(M.tileBytes(P, z, x, y), z, x, y, ['buildings', 'roads', 'landuse']);
    for (const ft of fe) {
      if (ft.layer === 'buildings' && ft.type === 3 && z === 15) {
        const ring = ft.lines[0]; if (!ring || ring.length < 4) continue;
        const pr = ring.map(([lo, la]) => fwd(lo, la)); let a2 = 0, cx = 0, cy = 0;
        for (let i = 0; i < pr.length - 1; i++) { const [x1, y1] = pr[i], [x2, y2] = pr[i + 1], cr = x1 * y2 - x2 * y1; a2 += cr; cx += (x1 + x2) * cr; cy += (y1 + y2) * cr; }
        if (Math.abs(a2) < 1e-6) continue; cx /= 3 * a2; cy /= 3 * a2; const area = Math.abs(a2) / 2;
        // Nur zählen, wenn der Schwerpunkt in der eigenen Kachel liegt (Kachelrand-Puffer sonst doppelt)
        let lo = 0, la = 0; for (const [a_, b_] of ring) { lo += a_; la += b_; } lo /= ring.length; la /= ring.length;
        if (lo < w || lo >= e || la < s || la >= n) continue;
        bld.push([cx, cy, area, gk(cx, cy)]);
      } else if (ft.layer === 'roads' && ft.type === 2) {
        const nm = ft.props.name, kd = ft.props.kind; if (!nm || !(process.env.ALLKINDS || ROAD_OK(kd, ft.props.kind_detail))) continue;
        if (process.env.ALLKINDS) nid(nm + ' [' + kd + '/' + (ft.props.kind_detail || '') + ']'); const id = nid(process.env.ALLKINDS ? nm + ' [' + kd + '/' + (ft.props.kind_detail || '') + ']' : nm), major = kd === 'major_road' || kd === 'highway' ? 1 : 0;
        for (const L of ft.lines) { const pr = L.map(([lo, la]) => fwd(lo, la)); for (let i = 0; i < pr.length - 1; i++) addSeg(pr[i], pr[i + 1], id, major); }
      } else if (ft.layer === 'landuse' && ft.type === 3 && z === 14 && NONRES.has(ft.props.kind)) {
        for (const R of ft.lines) { const pr = R.map(([lo, la]) => fwd(lo, la)); let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (const [a_, b_] of pr) { x0 = Math.min(x0, a_); x1 = Math.max(x1, a_); y0 = Math.min(y0, b_); y1 = Math.max(y1, b_); } lus.push({ bb: [x0, y0, x1, y1], ring: pr, kind: ft.props.kind }); }
      }
    }
  }
}
// Flächen-Raster für Punkt-in-Fläche
const luG = new Map(); lus.forEach((L, i) => { for (let gx = Math.floor(L.bb[0] / 200); gx <= Math.floor(L.bb[2] / 200); gx++) for (let gy = Math.floor(L.bb[1] / 200); gy <= Math.floor(L.bb[3] / 200); gy++) { const k = gx + ',' + gy; let a = luG.get(k); if (!a) luG.set(k, a = []); a.push(i); } });
const inRing = (x, y, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [xi, yi] = R[i], [xj, yj] = R[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const nonres = (x, y) => { const L = luG.get(Math.floor(x / 200) + ',' + Math.floor(y / 200)); if (!L) return null; for (const i of L) { const u = lus[i]; if (x < u.bb[0] || x > u.bb[2] || y < u.bb[1] || y > u.bb[3]) continue; if (inRing(x, y, u.ring)) return u.kind; } return null; };
function clip(sg, x0, y0, x1, y1) { let [ax, ay, bx, by] = sg, t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; const P = [-dx, dx, -dy, dy], Q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
  for (let i = 0; i < 4; i++) { if (P[i] === 0) { if (Q[i] < 0) return null; continue; } const r = Q[i] / P[i]; if (P[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy]; }
const segDist = (px, py, s) => { const [x1, y1, x2, y2] = s, dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy; let t = L2 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)); };
function nearestTwo(x, y, R) {
  const best = new Map(); const r = Math.ceil(R / G), gx = Math.floor(x / G), gy = Math.floor(y / G);
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const L = segs.get((gx + dx) + ',' + (gy + dy)); if (!L) continue; for (const s of L) { const d = segDist(x, y, s); if (d <= R && (!best.has(s[4]) || d < best.get(s[4]))) best.set(s[4], d); } }
  return [...best.entries()].sort((a, b) => a[1] - b[1]);
}
function nearestStreet(x, y, R = MAX_STREET_DIST) {
  let best = -1, bd = R, maj = 0; const r = Math.ceil(R / G), gx = Math.floor(x / G), gy = Math.floor(y / G);
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const L = segs.get((gx + dx) + ',' + (gy + dy)); if (!L) continue; for (const s of L) { const d = segDist(x, y, s); if (d < bd) { bd = d; best = s[4]; maj = s[5]; } } }
  return best < 0 ? null : { n: best, d: bd, major: maj };
}

// ---------- 1) Hektare ohne Adressen: Türen auf Wohngebäude verteilen
const byCell = new Map(); for (const b of bld) { const c = cellByKey.get(b[3]); if (!c || c[4]) continue; let L = byCell.get(c[0]); if (!L) byCell.set(c[0], L = []); L.push(b); }
const covered = new Set(); { // Zellen innerhalb gelesener Kacheln: Zellmitte in einer Z15-Kachel
  const tileOf = (lon, lat) => { const n = 2 ** 15, x = Math.floor((lon + 180) / 360 * n), r = lat * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); return '15/' + x + '/' + y; };
  // Rückprojektion grob über benachbarte Gebäude: eine Zelle gilt als abgedeckt, wenn ein Gebäude der Kachelmenge im Umkreis von 1 km liegt
  const near = new Set(); for (const k of segs.keys()) { const [gx, gy] = k.split(',').map(Number); near.add(Math.floor(gx * G / 1000) + ',' + Math.floor(gy * G / 1000)); }
  for (const c of cellsIn) if (near.has(Math.floor(c[1] / 1000) + ',' + Math.floor(c[2] / 1000))) covered.add(c[0]);
}
const out = { names, doors: [], cells: {} };
const st = { cellsPlaceholder: 0, cellsCovered: 0, doorsPlaceholder: 0, doorsCovered: 0, cellsWithHouses: 0, doorsAssigned: 0, doorsNoStreet: 0, doorsNoHouse: 0, houses: 0, housesNoStreet: 0, dropSmall: 0, dropNonres: 0, majorShare: 0 };
for (const c of cellsIn) {
  if (c[4]) continue; st.cellsPlaceholder++; st.doorsPlaceholder += c[3];
  if (!covered.has(c[0])) continue; st.cellsCovered++; st.doorsCovered += c[3];
  const all = byCell.get(c[0]) || [];
  let res = all.filter(b => { if (b[2] < MIN_AREA) { st.dropSmall++; return false; } if (nonres(b[0], b[1])) { st.dropNonres++; return false; } return true; });
  if (!res.length && all.length) res = [all.reduce((a, b) => (b[2] > a[2] ? b : a))];   // Zensus sagt: hier wohnt jemand – größtes Gebäude nehmen
  if (!res.length) {   // Methode B: keine Gebäude in den Daten – Türen anteilig auf die Straßen im Hektar
    const x0 = c[1] - 50, y0 = c[2] - 50, x1 = c[1] + 50, y1 = c[2] + 50, len = new Map(), mid = new Map(), seen2 = new Set();
    for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++) for (const sg of segs.get(gx + ',' + gy) || []) {
      const kk = sg.join(','); if (seen2.has(kk)) continue; seen2.add(kk);
      const cl = clip(sg, x0, y0, x1, y1); if (!cl) continue; const L = Math.hypot(cl[2] - cl[0], cl[3] - cl[1]); if (L < 1) continue;
      len.set(sg[4], (len.get(sg[4]) || 0) + L); if (!mid.has(sg[4]) || L > mid.get(sg[4])[2]) mid.set(sg[4], [(cl[0] + cl[2]) / 2, (cl[1] + cl[3]) / 2, L]);
    }
    if (!len.size) { const s0 = nearestStreet(c[1], c[2], 60); if (s0) { len.set(s0.n, 1); mid.set(s0.n, [c[1], c[2], 1]); } }
    if (!len.size) { st.doorsNoHouse += c[3]; continue; }
    const tl = [...len.values()].reduce((a, b) => a + b, 0); st.cellsByStreets = (st.cellsByStreets || 0) + 1;
    for (const [n, L] of len) { const w = c[3] * L / tl, m = mid.get(n); st.doorsAssigned += w; st.doorsByStreets = (st.doorsByStreets || 0) + w; out.doors.push([c[0], Math.round(m[0] * 10) / 10, Math.round(m[1] * 10) / 10, n, Math.round(w * 100) / 100, 0, -2]); }
    continue;
  }
  st.cellsWithHouses++;
  const tot = res.reduce((a, b) => a + b[2], 0); const list = [];
  for (const b of res) {
    const w = c[3] * b[2] / tot, s = nearestStreet(b[0], b[1]); st.houses++;
    if (!s) { st.housesNoStreet++; st.doorsNoStreet += w; } else { st.doorsAssigned += w; if (s.major) st.majorShare += w; }
    out.doors.push([c[0], Math.round(b[0] * 10) / 10, Math.round(b[1] * 10) / 10, s ? s.n : -1, Math.round(w * 100) / 100, Math.round(b[2]), s ? Math.round(s.d) : -1]);
  }
}
// ---------- 2) Adressen mit Hausnummer, aber ohne Straße: nächste benannte Straße
const nearB = new Set(); for (const k of segs.keys()) { const [gx, gy] = k.split(',').map(Number); nearB.add(Math.floor(gx * G / 300) + ',' + Math.floor(gy * G / 300)); }
const inCov = (x, y) => { const gx = Math.floor(x / 300), gy = Math.floor(y / 300); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (nearB.has((gx + dx) + ',' + (gy + dy))) return true; return false; };
const hnFix = []; let hnN = 0, hnOk = 0, covPts = 0, covHn = 0, covHnOk = 0, covNoHn = 0, covNoHnOk = 0;
for (const [i, x, y, c, hn] of unnamed) { if (!inCov(x, y)) continue; covPts++; const s2 = nearestStreet(x, y, 80); if (hn) { covHn++; if (s2) covHnOk++; } else { covNoHn++; if (s2) covNoHnOk++; } }
console.error(JSON.stringify({ unnamedInOperatingArea: covPts, withNumber: covHn, withNumberStreetFound: covHnOk, withoutNumber: covNoHn, withoutNumberStreetFound: covNoHnOk }));
let hn2 = 0;
for (const [i, x, y, c, hn] of unnamed) {
  if (!inCov(x, y)) continue;
  if (!hn && Math.abs(x - (Math.floor(x / 100) * 100 + 50)) < 1 && Math.abs(y - (Math.floor(y / 100) * 100 + 50)) < 1) continue;   // Hektar-Ersatzpunkt: über Methode B
  hnN++;   // mit und ohne Hausnummer: im Einsatzgebiet sind das echte Gebäude
  const s = nearestStreet(x, y, 80); if (s) { hnOk++; hnFix.push([i, s.n, Math.round(s.d), 0]); continue; }
  const two = nearestTwo(x, y, 150); if (two.length && (two.length === 1 || two[1][1] - two[0][1] > 30)) { hn2++; hnFix.push([i, two[0][0], Math.round(two[0][1]), 1]); }
}
console.error(JSON.stringify({ stage2_unique_150m: hn2 }));
out.hnFix = hnFix;
fs.writeFileSync(path.join(__dirname, 'doors.json'), JSON.stringify(out));
{ const used = new Map(), nm = []; const fx = hnFix.map(([i, n, d, k]) => { let j = used.get(n); if (j === undefined) { j = nm.length; nm.push(names[n]); used.set(n, j); } return [i, j, d, k]; });
  fs.writeFileSync(path.join(ROOT, 'streetfix.json'), JSON.stringify({ v: 1, N: 617206, names: nm, fix: fx })); }
const r = (v) => Math.round(v);
console.log(JSON.stringify({ tiles, buildings: bld.length, namedSegmentsCells: segs.size, streetNames: names.length, nonresAreas: lus.length, ...Object.fromEntries(Object.entries(st).map(([k, v]) => [k, r(v)])), hnWithNumber: hnN, hnFixed80: hnOk, hnFixedTotal: hnFix.length }, null, 1));
// ---------- Selbsttest
if (process.env.DEBUG) {
  let ok = 0, n = 0; for (let i = 0; i < bld.length; i += 500) { n++; if (nearestStreet(bld[i][0], bld[i][1])) ok++; }
  const k0 = [...segs.keys()].slice(0, 3), s0 = segs.get(k0[0])[0];
  console.log('Stichprobe Gebäude mit Straße ≤100 m:', ok, '/', n, 'Seg-Beispiel', k0, s0, 'Gebäude', bld[0]);
  const u = unnamed.filter(r => r[4]).slice(0, 3); console.log('Hausnummern ohne Straße, Beispiele', u);
}
if (process.env.DEBUG2) {
  const u = unnamed.filter(r => r[4]).slice(0, 5);
  for (const [i, x, y] of u) { const s = nearestStreet(x, y, 400); const b = bld.filter(b => Math.abs(b[0] - x) < 300 && Math.abs(b[1] - y) < 300).length; console.log(i, x, y, 'nächste Straße ≤400', s && names[s.n], s && Math.round(s.d), 'Gebäude ≤300m', b); }
  const c = cellsIn.filter(c => !c[4]).slice(0, 3); for (const cc of c) { const b = bld.filter(b => Math.abs(b[0] - cc[1]) < 500 && Math.abs(b[1] - cc[2]) < 500).length; console.log('Zelle', cc, 'Gebäude ≤500m', b); }
}
if (process.env.DEBUG3) {
  const [X, Y] = fwd(10.735, 51.84); const U = unnamed.filter(r => Math.abs(r[1] - X) < 1500 && Math.abs(r[2] - Y) < 1500);
  console.log('Darlingerode: Punkte ohne Straße im Umkreis 1,5 km:', U.length, 'davon mit Nr.', U.filter(r => r[4]).length);
  for (const [i, x, y, c, hn] of U.slice(0, 8)) { const s = nearestStreet(x, y, 150); const cc = cellsIn.find(q => q[0] === c); console.log(i, hn || '–', 'Zelle', c, 'Türen', cc && cc[3], 'benannt in Zelle', cc && cc[4], '→', s && names[s.n], s && Math.round(s.d) + ' m'); }
}
if (process.env.DEBUG4) {
  const key = gk(4370350, 3173450), c = cellByKey.get(key); console.log('Zelle', key, c);
  const B = bld.filter(b => Math.abs(b[0] - 4370350) < 150 && Math.abs(b[1] - 3173450) < 150); console.log('Gebäude ±150 m', B.length, B.slice(0, 3));
  console.log('byCell', c && byCell.get(c[0]) && byCell.get(c[0]).length, 'covered', c && covered.has(c[0]));
  const near = out.doors.filter(d => Math.abs(d[1] - 4370350) < 400 && Math.abs(d[2] - 3173450) < 400).length; console.log('synthetische Türen ±400 m', near);
}
