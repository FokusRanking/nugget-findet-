/* Nugget-Finder · Gebiet zeichnen 2.0 · Treffsicherheit · Briefing-Story. Wird aus dem App-Bereich installiert: window.__gznInstall(scope). */
window.__gznInstall = function (S) { with (S) {

// ============================================================ Gebiet zeichnen 2.0 · Treffsicherheit · Briefing-Story (je eigener Bereich; Fehler hier legen die App nie lahm)
try { (() => {
// ------------------------------------------------------------ Gebiet zeichnen 2.0: Präzisions-Umrandung (Rechenkern)
/* Die gezeichnete Linie ist nur die Absicht. Gesucht werden alle Hauseingänge darin; Randhäuser werden nach festen Regeln
 * dazu- oder herausgenommen (Straße am Rand → beide Seiten, angeschnittener Block, Toleranzsaum, Antippen). Dann wächst um
 * jedes Haus und sein Gebäude eine Fläche, die an Straßen stoppt (Grenze auf der Straßenmitte), zwischen zwei Häusern in der
 * Gartenmitte endet und leeres Land weiter als gut 30 m vom nächsten Haus draußen lässt. Ergebnis: ein Umriss, der jede
 * gemeinte Tür enthält und keine leeren Flächen. Alles in Metern (EPSG:3035), auf einem Raster von 3 m (große Gebiete gröber). */
const GZN_CFG = { street: { dmax: 30, close: 12 }, house: { dmax: 12, close: 16 }, side: 45, sideRun: 120, block: [.7, .25], blockReach: 60, minusEdge: 18, maxCells: 420000, margin: 140 };

/** Hauseingänge im Ausschnitt (roh, mit Dubletten), mit Fußpunkt auf der Straße */
function gznAddrs(X0, Y0, X1, Y1) {
  const AD = A.AD, D = A.D, UN = D && D.UN, x0 = D.meta.x0, y0 = D.meta.y0, out = { k: [], x: [], y: [], st: [], fx: [], fy: [], cell: [] };
  if (!AD) return out;
  for (let gy = Math.floor((Y0 - y0) / 100) - 1; gy <= Math.ceil((Y1 - y0) / 100) + 1; gy++) for (let gx = Math.floor((X0 - x0) / 100) - 1; gx <= Math.ceil((X1 - x0) / 100) + 1; gx++) {
    const c = D.cellAt(gx, gy); if (c < 0) continue; const r = AD.start.get(c); if (!r) continue;
    for (let k = r[0]; k < r[1]; k++) {
      const x = AD.x[k], y = AD.y[k]; if (x < X0 || x > X1 || y < Y0 || y > Y1) continue;
      const hasF = UN && UN.pdx && !isNaN(UN.pdx[k]);
      out.k.push(k); out.x.push(x); out.y.push(y); out.st.push(AD.street[k]); out.cell.push(c);
      out.fx.push(hasF ? x + UN.pdx[k] : NaN); out.fy.push(hasF ? y + UN.pdy[k] : NaN);
    }
  }
  return out;
}
/** Straßen des Ausschnitts aus den Kartenkacheln (Zoom 15): Haupt- und Wohnstraßen, benannte Erschließungsstraßen. */
async function gznRoads(X0, Y0, X1, Y1) {
  const ll = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]].map(([x, y]) => NG.inverse(x, y));
  const lo0 = Math.min(...ll.map(p => p[0])), lo1 = Math.max(...ll.map(p => p[0])), la0 = Math.min(...ll.map(p => p[1])), la1 = Math.max(...ll.map(p => p[1]));
  const n2 = Math.pow(2, BLK_Z), tx = (lon) => Math.floor((lon + 180) / 360 * n2), ty = (lat) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n2);
  const TX0 = tx(lo0), TX1 = tx(lo1), TY0 = ty(la1), TY1 = ty(la0);
  if ((TX1 - TX0 + 1) * (TY1 - TY0 + 1) > 140) return null;
  const segs = [];
  for (let x = TX0; x <= TX1; x++) for (let y = TY0; y <= TY1; y++) {
    const s = await blkTile(x, y); if (!s) continue;
    for (let i = 0; i < s.length; i += 7) {
      const cls = s[i + 4]; if (cls === 2 || cls === 5 || (cls === 3 && !s[i + 6])) continue;
      const ext = s[i + 5], a = NG.forward(gxToLon(s[i], BLK_Z, ext), gyToLat(s[i + 1], BLK_Z, ext)), b = NG.forward(gxToLon(s[i + 2], BLK_Z, ext), gyToLat(s[i + 3], BLK_Z, ext));
      if (Math.max(a[0], b[0]) < X0 || Math.min(a[0], b[0]) > X1 || Math.max(a[1], b[1]) < Y0 || Math.min(a[1], b[1]) > Y1) continue;
      segs.push(a[0], a[1], b[0], b[1], cls, s[i + 6]);
    }
  }
  return segs;
}
/** Gebäudeumrisse aus den geladenen Kartenkacheln (ab Straßenzoom), in Metern */
function gznFootprints(X0, Y0, X1, Y1) {
  const out = [];
  try {
    if (typeof map === 'undefined' || !map || !map.getSource('pm') || map.getZoom() < 13.6) return out;
    const seen = new Set();
    for (const f of map.querySourceFeatures('pm', { sourceLayer: 'buildings' })) {
      const g = f.geometry; if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const pc of polys) {
        const ring = pc[0]; if (!ring || ring.length < 4) continue;
        const R = ring.map(p => NG.forward(p[0], p[1])); let cx = 0, cy = 0; for (const p of R) { cx += p[0]; cy += p[1]; } cx /= R.length; cy /= R.length;
        if (cx < X0 || cx > X1 || cy < Y0 || cy > Y1) continue;
        const key = Math.round(cx) + ',' + Math.round(cy); if (seen.has(key)) continue; seen.add(key);
        out.push(R);
      }
    }
  } catch (e) { /* ohne Gebäude geht es auch */ }
  return out;
}
/** Strecke im Raster: alle berührten Zellen (lückenlos über Kanten verbunden – trennt das Raster sicher) */
function gznLine(bar, W, H, ax, ay, bx, by, v = 1) {
  let ix = Math.floor(ax), iy = Math.floor(ay); const ex = Math.floor(bx), ey = Math.floor(by), dx = bx - ax, dy = by - ay, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (sx > 0 ? ix + 1 - ax : ax - ix) * tdx : Infinity, ty = dy !== 0 ? (sy > 0 ? iy + 1 - ay : ay - iy) * tdy : Infinity;
  for (let g = 0; g < 100000; g++) {
    if (ix >= 0 && iy >= 0 && ix < W && iy < H) bar[iy * W + ix] = v;
    if (ix === ex && iy === ey) break;
    if (tx < ty) { if (tx > 1) break; tx += tdx; ix += sx; } else { if (ty > 1) break; ty += tdy; iy += sy; }
  }
}
/** Umriss einer Rastermaske (Zellkanten, Fläche links) im Fenster [bx0, by0, bx1, by1]; gibt die Ringe als Zellecken zurück */
function gznTrace(m, W, H, bx0 = 0, by0 = 0, bx1 = W - 1, by1 = H - 1) {
  const CW = W + 1, nxt = new Map(), at = (ix, iy) => ix >= bx0 && iy >= by0 && ix <= bx1 && iy <= by1 && m[iy * W + ix] === 1;
  const add = (ax, ay, bx, by) => nxt.set(ay * CW + ax, by * CW + bx);
  for (let iy = by0; iy <= by1; iy++) for (let ix = bx0; ix <= bx1; ix++) {
    if (!at(ix, iy)) continue;
    if (!at(ix, iy - 1)) add(ix, iy, ix + 1, iy);
    if (!at(ix + 1, iy)) add(ix + 1, iy, ix + 1, iy + 1);
    if (!at(ix, iy + 1)) add(ix + 1, iy + 1, ix, iy + 1);
    if (!at(ix - 1, iy)) add(ix, iy + 1, ix, iy);
  }
  const rings = [];
  for (const start of nxt.keys()) {
    if (!nxt.has(start)) continue;
    const ring = []; let c = start, g = 0;
    while (nxt.has(c) && g++ < 4e6) { ring.push(c); const n = nxt.get(c); nxt.delete(c); c = n; if (c === start) break; }
    // nur Ecken behalten, an denen sich die Richtung ändert
    const pts = ring.map(id => [id % CW, Math.floor(id / CW)]), out = [];
    for (let i = 0; i < pts.length; i++) { const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], d = pts[(i + 1) % pts.length]; if ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) !== 0) out.push(b); }
    if (out.length >= 3) rings.push(out);
  }
  return rings;
}
const gznArea = (R) => { let s = 0; for (let i = 0, n = R.length; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/** Zwei Durchläufe Chamfer-Abstand (in Zellen) zur nächsten 1-Zelle der Maske */
function gznDist(m, W, H) {
  const N = W * H, d = new Float32Array(N), INF = 1e9, s2 = Math.SQRT2;
  for (let i = 0; i < N; i++) d[i] = m[i] ? 0 : INF;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i]; if (!v) continue; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0) { v = Math.min(v, d[i - W] + 1); if (x > 0) v = Math.min(v, d[i - W - 1] + s2); if (x < W - 1) v = Math.min(v, d[i - W + 1] + s2); } d[i] = v; }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i]; if (!v) continue; if (x < W - 1) v = Math.min(v, d[i + 1] + 1); if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + s2); if (x > 0) v = Math.min(v, d[i + W - 1] + s2); } d[i] = v; }
  return d;
}

/** Einrasten: gezeichnete Linie (Länge/Breite) → genaue Grenze. mode 'street' | 'house'; force: Map(Adresse → 1 drin / 0 draußen) */
async function gznSnap(drawnLL, mode = 'street', force = new Map(), opts = {}) {
  const t0 = performance.now(), Pm = drawnLL.map(gcXY), precise = drawnLL.length > 60 || !!opts.precise;
  let bx0 = 1e12, by0 = 1e12, bx1 = -1e12, by1 = -1e12; for (const [x, y] of Pm) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
  const Mg = GZN_CFG.margin, X0 = bx0 - Mg, Y0 = by0 - Mg, X1 = bx1 + Mg, Y1 = by1 + Mg;
  let r = 3; while (((X1 - X0) / r) * ((Y1 - Y0) / r) > GZN_CFG.maxCells) r *= 1.12;
  const W = Math.ceil((X1 - X0) / r) + 1, H = Math.ceil((Y1 - Y0) / r) + 1, N = W * H;
  const fcx = (x) => (x - X0) / r, fcy = (y) => (y - Y0) / r, cellOf = (x, y) => { const ix = Math.floor(fcx(x)), iy = Math.floor(fcy(y)); return ix < 0 || iy < 0 || ix >= W || iy >= H ? -1 : iy * W + ix; };
  // 1. Häuser und Straßen
  const ad = gznAddrs(X0, Y0, X1, Y1), n = ad.k.length; if (!n) return null;
  const segs = mode === 'street' ? await gznRoads(X0, Y0, X1, Y1) : [];
  const fps = gznFootprints(X0, Y0, X1, Y1);
  const t1 = performance.now();
  // 2. Straßenraster und Blöcke (zusammenhängende Flächen zwischen Straßen)
  const bar = new Uint8Array(N);
  if (segs) for (let i = 0; i < segs.length; i += 6) gznLine(bar, W, H, fcx(segs[i]), fcy(segs[i + 1]), fcx(segs[i + 2]), fcy(segs[i + 3]));
  const blk = new Int32Array(N).fill(-1), bBorder = [], bBox = [], st = new Int32Array(N); let nb = 0;
  for (let s = 0; s < N; s++) {
    if (bar[s] || blk[s] >= 0) continue;
    const b = nb++; let top = 0; st[top++] = s; blk[s] = b; let border = false, mx0 = W, my0 = H, mx1 = 0, my1 = 0;
    while (top) {
      const c = st[--top], x = c % W, y = (c - x) / W;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
      if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y;
      if (x > 0 && !bar[c - 1] && blk[c - 1] < 0) { blk[c - 1] = b; st[top++] = c - 1; }
      if (x < W - 1 && !bar[c + 1] && blk[c + 1] < 0) { blk[c + 1] = b; st[top++] = c + 1; }
      if (y > 0 && !bar[c - W] && blk[c - W] < 0) { blk[c - W] = b; st[top++] = c - W; }
      if (y < H - 1 && !bar[c + W] && blk[c + W] < 0) { blk[c + W] = b; st[top++] = c + W; }
    }
    bBorder.push(border); bBox.push([mx0, my0, mx1, my1]);
  }
  // Zelle jedes Hauses (liegt ein Hauspunkt auf der Straße, die nächste freie Zelle daneben)
  const acell = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let c = cellOf(ad.x[i], ad.y[i]); if (c >= 0 && bar[c]) {
      const x = c % W, y = (c - x) / W; let best = -1, bd = 1e9;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (bar[j]) continue; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = j; } }
      if (best >= 0) c = best;
    }
    acell[i] = c;
  }
  // 3. Regeln: drin, Straße am Rand, Toleranzsaum, angeschnittener Block, Antippen
  const inside = new Uint8Array(n), edge = new Float32Array(n), inc = new Uint8Array(n), why = new Uint8Array(n), footIn = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) { inside[i] = gcInside(Pm, ad.x[i], ad.y[i]) ? 1 : 0; inc[i] = inside[i]; edge[i] = gcEdgeDist(Pm, ad.x[i], ad.y[i]); if (!isNaN(ad.fx[i])) footIn[i] = gcInside(Pm, ad.fx[i], ad.fy[i]) ? 1 : 0; }
  const tol = clamp(opts.tol || 20, 8, 45);
  if (!precise) {
    const bySt = new Map(); for (let i = 0; i < n; i++) if (ad.st[i] >= 0 && footIn[i] >= 0) { let L = bySt.get(ad.st[i]); if (!L) bySt.set(ad.st[i], L = []); L.push(i); }
    for (let i = 0; i < n; i++) {
      if (inc[i] || edge[i] > GZN_CFG.side || footIn[i] !== 1) continue;
      // Straßenmitte überwiegend im Lasso → gegenüberliegende Seite dazu
      let a = 0, b = 0; for (const j of bySt.get(ad.st[i]) || []) { if (Math.hypot(ad.fx[j] - ad.fx[i], ad.fy[j] - ad.fy[i]) > GZN_CFG.sideRun) continue; b++; if (footIn[j] === 1) a++; }
      if (b && a / b >= .5) { inc[i] = 1; why[i] = 1; }
      else if (edge[i] <= tol) { inc[i] = 1; why[i] = 3; }
    }
    // Blöcke: fast ganz drin → ganz; kaum drin und nur am Rand angeschnitten → raus
    const bIn = new Map(), bTot = new Map(); let nInc = 0;
    for (let i = 0; i < n; i++) { const c = acell[i]; if (c < 0) continue; const b = blk[c]; if (b < 0) continue; bTot.set(b, (bTot.get(b) || 0) + 1); if (inc[i]) { bIn.set(b, (bIn.get(b) || 0) + 1); nInc++; } }
    for (let i = 0; i < n; i++) {
      const c = acell[i]; if (c < 0) continue; const b = blk[c]; if (b < 0 || bBorder[b]) continue;
      const tot = bTot.get(b) || 0, ins = bIn.get(b) || 0, sh = tot ? ins / tot : 0;
      if (!inc[i] && sh >= GZN_CFG.block[0] && edge[i] <= GZN_CFG.blockReach) { inc[i] = 1; why[i] = 2; }
      else if (inc[i] && inside[i] && !why[i] && tot >= 4 && sh <= GZN_CFG.block[1] && ins <= .15 * nInc && edge[i] <= GZN_CFG.minusEdge) { inc[i] = 0; why[i] = 5; }
    }
  }
  for (let i = 0; i < n; i++) { const f = force.get(ad.k[i]); if (f === 1 && !inc[i]) { inc[i] = 1; why[i] = 4; } else if (f === 0 && inc[i]) { inc[i] = 0; why[i] = 4; } }
  // gleiche Adresse (Straße + Nummer) zählt einheitlich
  { const AD = A.AD, key = (i) => { const nr = AD.dict.hn[AD.hn[ad.k[i]]] || ''; return nr ? ad.st[i] + '|' + nr.toLowerCase() : null; }, any = new Map();
    for (let i = 0; i < n; i++) { const kk = key(i); if (kk && inc[i]) any.set(kk, 1); }
    for (let i = 0; i < n; i++) { const kk = key(i); if (kk && any.has(kk) && !inc[i] && force.get(ad.k[i]) !== 0) { inc[i] = 1; why[i] = why[i] || 3; } } }
  let nInc = 0; for (let i = 0; i < n; i++) nInc += inc[i]; if (!nInc) return null;
  // 4. Saat: Häuser und ihre Gebäude; jede Gebäudezelle gehört zum nächsten Hauseingang des Gebäudes
  const lab = new Uint8Array(N), dist = new Int32Array(N).fill(2147483647), DM = Math.round((mode === 'street' ? GZN_CFG.street.dmax : GZN_CFG.house.dmax) / r * 10);
  const Q = []; for (let d = 0; d <= DM + 15; d++) Q.push([]);
  const seed = (c, L) => { if (c < 0 || dist[c] === 0 || (mode === 'street' && bar[c])) return; dist[c] = 0; lab[c] = L; Q[0].push(c); };
  for (let i = 0; i < n; i++) if (acell[i] >= 0 && inc[i]) seed(acell[i], 1);
  for (let i = 0; i < n; i++) if (acell[i] >= 0 && !inc[i]) seed(acell[i], 2);
  if (fps.length) {
    const G = new Map(), gk = (x, y) => Math.floor(x / 30) + ',' + Math.floor(y / 30);
    for (let i = 0; i < n; i++) { const k = gk(ad.x[i], ad.y[i]); let L = G.get(k); if (!L) G.set(k, L = []); L.push(i); }
    for (const R of fps) {
      let fx0 = 1e12, fy0 = 1e12, fx1 = -1e12, fy1 = -1e12; for (const [x, y] of R) { fx0 = Math.min(fx0, x); fy0 = Math.min(fy0, y); fx1 = Math.max(fx1, x); fy1 = Math.max(fy1, y); }
      if (fx1 - fx0 > 400 || fy1 - fy0 > 400) continue;
      const near = []; for (let gx = Math.floor((fx0 - 12) / 30); gx <= Math.floor((fx1 + 12) / 30); gx++) for (let gy = Math.floor((fy0 - 12) / 30); gy <= Math.floor((fy1 + 12) / 30); gy++) for (const i of G.get(gx + ',' + gy) || []) { if (gcInside(R, ad.x[i], ad.y[i]) || gcEdgeDist(R, ad.x[i], ad.y[i]) <= 12) near.push(i); }
      if (!near.length) continue;
      const iy0 = Math.max(0, Math.floor(fcy(fy0))), iy1 = Math.min(H - 1, Math.floor(fcy(fy1)));
      for (let iy = iy0; iy <= iy1; iy++) {
        const yy = Y0 + (iy + .5) * r, xs = [];
        for (let a = 0, b = R.length - 1; a < R.length; b = a++) { const p = R[a], q = R[b]; if ((p[1] > yy) !== (q[1] > yy)) xs.push(p[0] + (yy - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
        xs.sort((u, v) => u - v);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let ix = Math.max(0, Math.ceil(fcx(xs[k]) - .5)); ix <= Math.min(W - 1, Math.floor(fcx(xs[k + 1]) - .5)); ix++) {
          const c = iy * W + ix; if (dist[c] === 0) continue; const xx = X0 + (ix + .5) * r;
          let bi = near[0], bd = 1e18; for (const i of near) { const d = (ad.x[i] - xx) ** 2 + (ad.y[i] - yy) ** 2; if (d < bd) { bd = d; bi = i; } }
          seed(c, inc[bi] ? 1 : 2);
        }
      }
    }
  }
  // 5. Wachsen: jede Zelle gehört zum nächsten Haus (an Straßen gestoppt), höchstens dmax weit
  const pass = mode === 'street' ? (c) => !bar[c] : () => true;
  for (let d = 0; d <= DM; d++) {
    const B = Q[d];
    for (let q = 0; q < B.length; q++) {
      const c = B[q]; if (dist[c] !== d) continue; const x = c % W, y = (c - x) / W, L = lab[c];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const nc = yy * W + xx; if (!pass(nc)) continue; if (dx && dy && (!pass(y * W + xx) || !pass(yy * W + x))) continue;
        const nd = d + (dx && dy ? 14 : 10); if (nd > DM || nd >= dist[nc]) continue;
        dist[nc] = nd; lab[nc] = L; Q[nd].push(nc);
      }
    }
  }
  const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = lab[i] === 1 ? 1 : 0;
  // 6. Straßen: beide Seiten im Gebiet → Straße gehört dazu; nur eine Seite → Grenze bleibt auf der Mitte
  const sideLab = (px, py, nx, ny) => { for (let k = 1; k <= 7; k++) { const c = cellOf(px + nx * k * r, py + ny * k * r); if (c < 0) return 0; if (!bar[c]) return lab[c]; } return 0; };
  if (mode === 'street' && segs) for (let i = 0; i < segs.length; i += 6) {
    const ax = segs[i], ay = segs[i + 1], bx = segs[i + 2], by = segs[i + 3], L = Math.hypot(bx - ax, by - ay); if (L < .1) continue;
    const ux = (bx - ax) / L, uy = (by - ay) / L, steps = Math.max(1, Math.ceil(L / (r * .7)));
    for (let s = 0; s <= steps; s++) {
      const px = ax + ux * L * s / steps, py = ay + uy * L * s / steps;
      if (sideLab(px, py, -uy, ux) !== 1 || sideLab(px, py, uy, -ux) !== 1) continue;
      const ix = Math.floor(fcx(px)), iy = Math.floor(fcy(py)), R2 = 2;
      for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) { if (dx * dx + dy * dy > R2 * R2 + 1) continue; const xx = ix + dx, yy = iy + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const c = yy * W + xx; if (bar[c] || lab[c] !== 2) m[c] = 1; }
    }
  }
  // 7. Weich schließen (Hauskante: Lücken bis ~30 m, Straßengenau: kleine Kerben), aber nie über fremde Häuser
  {
    const R = (mode === 'house' ? GZN_CFG.house.close : GZN_CFG.street.close) / r, d1 = gznDist(m, W, H), dil = new Uint8Array(N); for (let i = 0; i < N; i++) dil[i] = d1[i] <= R && lab[i] !== 2 ? 1 : 0;
    const inv = new Uint8Array(N); for (let i = 0; i < N; i++) inv[i] = dil[i] ? 0 : 1;
    const d2 = gznDist(inv, W, H); for (let i = 0; i < N; i++) m[i] = (d2[i] > R || m[i]) && dil[i] ? 1 : 0;
  }
  // 7b. Glätten: Ränder ohne Straße weich und ruhig (Unschärfe + Schwelle), aber nie über eine Straße hinweg, nie über
  // fremde Gärten und nie weg von den eigenen Häusern
  {
    const okB = new Uint8Array(nb + 1); for (let i = 0; i < N; i++) if (m[i] && blk[i] >= 0) okB[blk[i]] = 1;
    let f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = m[i];
    const R = Math.max(2, Math.round(10 / r)), tmp = new Float32Array(N), box = (src, dst, horiz) => {
      const L = horiz ? W : H, M2 = horiz ? H : W, st2 = horiz ? 1 : W, ln = horiz ? W : 1;
      for (let a = 0; a < M2; a++) { const o = a * ln; let s = 0, n2 = 0; for (let k = 0; k <= R && k < L; k++) { s += src[o + k * st2]; n2++; }
        for (let k = 0; k < L; k++) { dst[o + k * st2] = s / n2; const add = k + R + 1, rem = k - R; if (add < L) { s += src[o + add * st2]; n2++; } if (rem >= 0) { s -= src[o + rem * st2]; n2--; } } }
    };
    for (let p = 0; p < 2; p++) { box(f, tmp, true); box(tmp, f, false); }
    for (let i = 0; i < N; i++) {
      if (bar[i] && mode === 'street') continue;
      let v = f[i] >= .5 ? 1 : 0;
      if (mode === 'street' && blk[i] >= 0 && !okB[blk[i]]) v = 0;
      if (lab[i] === 2) v = 0;
      if (lab[i] === 1 && dist[i] <= 30) v = 1;
      m[i] = v;
    }
  }
  // 8. Aufräumen: Einzelzacken weg, kleine Kerben zu
  for (let pass2 = 0; pass2 < 2; pass2++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const c = y * W + x; let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) s += m[c + dy * W + dx];
    if (!m[c] && s >= 6 && lab[c] !== 2) m[c] = 1; else if (m[c] && s <= 1 && lab[c] !== 1) m[c] = 0;
  }
  // 9.–10. Topologie: Teile verbinden, Löcher schließen oder ausschneiden – auch nach jeder Reparatur erneut
  const exCell = new Uint8Array(N); for (let i = 0; i < n; i++) if (!inc[i] && acell[i] >= 0) exCell[acell[i]] = 1;
  let top = 0, bridges = 0;
  const topo = () => {
  // 9. Teile: nur Teile mit gemeinten Häusern; mehrere Teile mit schmalem Steg verbinden
  const comp = new Int32Array(N).fill(-1), comps = []; top = 0;
  for (let s = 0; s < N; s++) {
    if (!m[s] || comp[s] >= 0) continue; const id = comps.length, cells = []; comp[s] = id; st[top++] = s;
    while (top) { const c = st[--top]; cells.push(c); const x = c % W, y = (c - x) / W; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (m[j] && comp[j] < 0) { comp[j] = id; st[top++] = j; } } }
    comps.push({ cells, has: 0 });
  }
  for (let i = 0; i < n; i++) if (inc[i] && acell[i] >= 0 && comp[acell[i]] >= 0) comps[comp[acell[i]]].has++;
  const keep = comps.map((c, id) => ({ ...c, id })).filter(c => c.has > 0);
  for (const c of comps) if (!c.has) for (const j of c.cells) m[j] = 0;
  if (keep.length > 1) {
    keep.sort((a, b) => b.cells.length - a.cells.length);
    const sample = (cells) => { const s = []; const step = Math.max(1, Math.floor(cells.length / 350)); for (let k = 0; k < cells.length; k += step) s.push(cells[k]); return s; };
    let main = sample(keep[0].cells); const rest = keep.slice(1).map(c => ({ c, s: sample(c.cells) }));
    // Stege suchen sich einen Weg: durchs eigene Gebiet frei, entlang Straßen günstig, nie über fremde Häuser
    const near = new Uint8Array(N); for (let i = 0; i < N; i++) if (exCell[i]) { const x = i % W, y = (i - x) / W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) near[yy * W + xx] = 1; } }
    const tgt = new Int32Array(N).fill(-1); rest.forEach((o, q) => { for (const cc of o.c.cells) tgt[cc] = q; });
    let guard = 0;
    while (rest.length && guard++ < 12) {
      const cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [];
      const push = (cc, d) => { heap.push([d, cc]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const t0 = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { const a2 = 2 * i + 1, b2 = a2 + 1; let k = i; if (a2 < heap.length && heap[a2][0] < heap[k][0]) k = a2; if (b2 < heap.length && heap[b2][0] < heap[k][0]) k = b2; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return t0; };
      for (let i = 0; i < N; i++) if (m[i] && tgt[i] < 0) { cost[i] = 0; push(i, 0); }
      let hit = -1;
      while (heap.length) {
        const [d, cc] = pop(); if (d > cost[cc]) continue; if (tgt[cc] >= 0) { hit = cc; break; }
        const x = cc % W, y = (cc - x) / W;
        for (const j of [x > 0 ? cc - 1 : -1, x < W - 1 ? cc + 1 : -1, y > 0 ? cc - W : -1, y < H - 1 ? cc + W : -1]) {
          if (j < 0 || (exCell[j] && tgt[j] < 0)) continue; const nd = d + (m[j] ? .2 : near[j] ? 25 : bar[j] ? 1 : 3); if (nd < cost[j]) { cost[j] = nd; prev[j] = cc; push(j, nd); }
        }
      }
      if (hit < 0) {   // kein Weg um fremde Häuser herum: gerader Steg
        const o = rest[0], a0 = o.c.cells[0], ax = a0 % W, ay = (a0 - ax) / W; let bb = -1, bd2 = Infinity; for (let i = 0; i < N; i += 3) if (m[i] && tgt[i] < 0) { const x = i % W, y = (i - x) / W, dd = (x - ax) ** 2 + (y - ay) ** 2; if (dd < bd2) { bd2 = dd; bb = i; } }
        if (bb >= 0) { const bx = bb % W, by = (bb - bx) / W; for (let ox = -2; ox <= 2; ox++) for (let oy = -2; oy <= 2; oy++) if (ox * ox + oy * oy <= 5) gznLine(m, W, H, ax + .5 + ox * .5, ay + .5 + oy * .5, bx + .5 + ox * .5, by + .5 + oy * .5, 1); }
        for (const cc of o.c.cells) tgt[cc] = -1; rest.splice(0, 1); rest.forEach((o2, q2) => { for (const cc of o2.c.cells) tgt[cc] = q2; }); bridges++; continue;
      }
      const q = tgt[hit];
      for (let cc = hit; cc >= 0 && cost[cc] > 0; cc = prev[cc]) { const x = cc % W, y = (cc - x) / W; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (!exCell[j] && !(near[j] && (dx || dy))) m[j] = 1; } m[cc] = 1; }
      for (const cc of rest[q].c.cells) tgt[cc] = -1; rest.splice(q, 1); rest.forEach((o, q2) => { for (const cc of o.c.cells) tgt[cc] = q2; }); bridges++;
    }
  }
  // 10. Löcher füllen (ein Umriss), diagonale Berührungen schließen
  const fixDiag = () => { for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = y * W + x, b = a + 1, c = a + W, d = c + 1; if (m[a] && m[d] && !m[b] && !m[c]) m[b] = 1; else if (m[b] && m[c] && !m[a] && !m[d]) m[a] = 1; } };
  fixDiag();
  { const out = new Uint8Array(N); top = 0; for (let x = 0; x < W; x++) for (const y of [0, H - 1]) { const c = y * W + x; if (!m[c] && !out[c]) { out[c] = 1; st[top++] = c; } } for (let y = 0; y < H; y++) for (const x of [0, W - 1]) { const c = y * W + x; if (!m[c] && !out[c]) { out[c] = 1; st[top++] = c; } }
    while (top) { const c = st[--top], x = c % W, y = (c - x) / W; if (x > 0 && !m[c - 1] && !out[c - 1]) { out[c - 1] = 1; st[top++] = c - 1; } if (x < W - 1 && !m[c + 1] && !out[c + 1]) { out[c + 1] = 1; st[top++] = c + 1; } if (y > 0 && !m[c - W] && !out[c - W]) { out[c - W] = 1; st[top++] = c - W; } if (y < H - 1 && !m[c + W] && !out[c + W]) { out[c + W] = 1; st[top++] = c + W; } }
    // Löcher: kleine füllen; große (Park, Feld, Gewerbe im Block) bleiben draußen – über eine schmale Schneise zum Rand,
    // bevorzugt entlang einer Straße, damit der Umriss ein einziger Ring bleibt
    const hole = new Int32Array(N).fill(-1), holes = [];
    for (let s = 0; s < N; s++) { if (m[s] || out[s] || hole[s] >= 0) continue; const id = holes.length, cells = []; hole[s] = id; st[top++] = s;
      while (top) { const c = st[--top], x = c % W, y = (c - x) / W; cells.push(c); for (const j of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) if (j >= 0 && !m[j] && !out[j] && hole[j] < 0) { hole[j] = id; st[top++] = j; } }
      holes.push(cells); }
    for (const cells of holes) {
      if (cells.length * r * r < 12000 && !cells.some(c => exCell[c])) { for (const c of cells) m[c] = 1; continue; }
      const cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [];
      const push = (c, d) => { heap.push([d, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top0 = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let k = i; if (a < heap.length && heap[a][0] < heap[k][0]) k = a; if (b < heap.length && heap[b][0] < heap[k][0]) k = b; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top0; };
      for (const c of cells) { cost[c] = 0; push(c, 0); }
      let hit = -1;
      while (heap.length) {
        const [d, c] = pop(); if (d > cost[c]) continue; const x = c % W, y = (c - x) / W;
        if (m[c] && ((x > 0 && out[c - 1]) || (x < W - 1 && out[c + 1]) || (y > 0 && out[c - W]) || (y < H - 1 && out[c + W]))) { hit = c; break; }
        for (const j of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) {
          if (j < 0 || !m[j] || (dist[j] === 0 && lab[j] === 1)) continue;
          const nd = d + (bar[j] ? 1 : 6); if (nd < cost[j]) { cost[j] = nd; prev[j] = c; push(j, nd); }
        }
      }
      if (hit < 0 || cost[hit] > 400) { for (const c of cells) m[c] = 1; continue; }
      for (let c = hit; c >= 0 && m[c]; c = prev[c]) { m[c] = 0; out[c] = 1; }
      for (const c of cells) out[c] = 1;
    } }
  };
  topo();
  // 11. Umriss, glätten, prüfen: jede gemeinte Tür drin, jede andere draußen
  const toM = (p) => [X0 + p[0] * r, Y0 + p[1] * r];
  // Straßenachsen für das Einrasten der Grenze (Raster 40 m)
  const RI = new Map(), RC = 40;
  if (mode === 'street' && segs) for (let i = 0; i < segs.length; i += 6) { const a0 = Math.floor(Math.min(segs[i], segs[i + 2]) / RC), a1 = Math.floor(Math.max(segs[i], segs[i + 2]) / RC), b0 = Math.floor(Math.min(segs[i + 1], segs[i + 3]) / RC), b1 = Math.floor(Math.max(segs[i + 1], segs[i + 3]) / RC); for (let gx = a0; gx <= a1; gx++) for (let gy = b0; gy <= b1; gy++) { const k = gx + ',' + gy; let L = RI.get(k); if (!L) RI.set(k, L = []); L.push(i); } }
  const onRoad = (p, lim) => {
    const gx = Math.floor(p[0] / RC), gy = Math.floor(p[1] / RC); let best = null, bd = lim;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of RI.get((gx + dx) + ',' + (gy + dy)) || []) {
      const ax = segs[i], ay = segs[i + 1], ux = segs[i + 2] - ax, uy = segs[i + 3] - ay, L = ux * ux + uy * uy; if (L < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * ux + (p[1] - ay) * uy) / L)), qx = ax + t * ux, qy = ay + t * uy, d = Math.hypot(qx - p[0], qy - p[1]);
      if (d < bd) { bd = d; best = [qx, qy]; }
    }
    return best;
  };
  const build = (smooth, snap = true) => {
    const rings = gznTrace(m, W, H); if (!rings.length) return null;
    let R = rings.sort((a, b) => Math.abs(gznArea(b)) - Math.abs(gznArea(a)))[0].map(toM);
    if (gznArea(R) < 0) R.reverse();
    // Treppen weg, weich runden, an Straßen exakt auf die Mittellinie, dann gerade Stücke zusammenfassen
    R = gcSimplifyRing(R, smooth ? Math.max(r * 1.15, 3.6) : r * .55, 4000);
    if (smooth) { R = gcChaikin(gcChaikin(R)); if (mode === 'house') R = gcChaikin(R); }
    if (RI.size && snap) R = R.map(p => onRoad(p, r * 1.4 + 1) || p);
    R = gcSimplifyRing(R, smooth ? .7 : r * .3, 4000);
    return R;
  };
  const selfX = (P) => { const n2 = P.length; if (n2 > 1500) return false; const o = (p, q, s) => Math.sign((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0])); for (let i = 0; i < n2; i++) { const a = P[i], b = P[(i + 1) % n2]; for (let j = i + 2; j < n2; j++) { if (i === 0 && j === n2 - 1) continue; const c2 = P[j], d = P[(j + 1) % n2]; if (o(a, b, c2) * o(a, b, d) < 0 && o(c2, d, a) * o(c2, d, b) < 0) return true; } } return false; };
  let ring = null, bad = [];
  for (let it = 0; it < 4; it++) {
    ring = build(it < 2, it < 3); if (!ring) return null; bad = [];
    if (selfX(ring)) { if (it < 3) continue; }
    for (let i = 0; i < n; i++) { if (acell[i] < 0) continue; const ins = gcInside(ring, ad.x[i], ad.y[i]); if (inc[i] && !ins) bad.push([i, 1]); else if (!inc[i] && ins && edge[i] < 1e9) bad.push([i, 0]); }
    if (!bad.length) break;
    for (const [i, v] of bad) { const ix = Math.floor(fcx(ad.x[i])), iy = Math.floor(fcy(ad.y[i])); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = ix + dx, yy = iy + dy; if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue; if (dx * dx + dy * dy <= 5) m[yy * W + xx] = v; } }
    topo();
  }
  // 12. Ergebnis: Liste für die Auswertung, Anteil je Hektar (nach Türen, nicht nach Fläche)
  const AD = A.AD, seen = new Set(), list = [], plus = [], minus = [], cov = new Map(), incN = new Map();
  for (let i = 0; i < n; i++) {
    if (inc[i]) incN.set(ad.cell[i], (incN.get(ad.cell[i]) || 0) + 1);
    if (inc[i] && !inside[i]) plus.push(i); else if (!inc[i] && inside[i]) minus.push(i);
    if (!inc[i]) continue;
    const nr = AD.dict.hn[AD.hn[ad.k[i]]] || '';
    if (nr) { const kk = ad.st[i] + '|' + nr.toLowerCase(); if (seen.has(kk)) continue; seen.add(kk); }
    list.push({ k: ad.k[i], opp: why[i] === 1 });
  }
  for (const [c, k] of incN) { const rr = AD.start.get(c); const tot = rr ? rr[1] - rr[0] : k; cov.set(c, clamp(k / Math.max(tot, 1), 0, 1)); }
  for (const c of new Set(ad.cell)) if (!incN.has(c)) cov.set(c, 0);   // nur fremde Häuser in diesem Hektar: keine Türen fürs Gebiet
  const poly = ring.map(([x, y]) => NG.inverse(x, y));
  return { poly, P: ring, mode, precise, list, cov, ad, inc, inside, why, acell, plus, minus, bad: bad.length, bridges, n, nInc,
    grid: { m, blk, bBox, W, H, r, X0, Y0, nb }, drawn: drawnLL, area: Math.abs(gznArea(ring)), roads: segs ? segs.length / 6 : -1, fps: fps.length,
    ms: Math.round(performance.now() - t0), msLoad: Math.round(t1 - t0) };
}
/** Blöcke des Gebiets als Flächen (für die Block-Karte): Teil des Umrisses je Block, mit seinen Hauseingängen */
function gznBlocks(S) {
  if (S.blocks) return S.blocks;
  const { m, blk, bBox, W, H, r, X0, Y0 } = S.grid, by = new Map();
  for (let i = 0; i < S.n; i++) { if (!S.inc[i] || S.acell[i] < 0) continue; const b = blk[S.acell[i]]; if (b < 0) continue; let L = by.get(b); if (!L) by.set(b, L = []); L.push(i); }
  const out = [], mm = new Uint8Array(W * H);
  for (const [b, L] of by) {
    const [x0, y0, x1, y1] = bBox[b]; if ((x1 - x0) * (y1 - y0) > 4e5) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = y * W + x; mm[c] = m[c] && blk[c] === b ? 1 : 0; }
    const rings = gznTrace(mm, W, H, x0, y0, x1, y1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mm[y * W + x] = 0;
    if (!rings.length) continue;
    let R = rings.sort((a, c) => Math.abs(gznArea(c)) - Math.abs(gznArea(a)))[0].map(p => [X0 + p[0] * r, Y0 + p[1] * r]);
    R = gcSimplifyRing(R, r * .6, 600); if (R.length < 3) continue;
    out.push({ b, idx: L, ring: R.map(([x, y]) => NG.inverse(x, y)), P: R });
  }
  return (S.blocks = out);
}

// ------------------------------------------------------------ Gebiet zeichnen 2.0: Einrasten, Plus/Minus, Tiefen-Analyse
/* Ablauf: Linie loslassen → „Grenze einrasten“ (Häuser und Straßen suchen) → die Grenze zieht sich wie ein Gummiband um
 * die Häuser → die bekannte Analyse läuft auf genau diesen Häusern. Randentscheidungen sind als ＋/− an den Häusern zu sehen,
 * ein Tipp auf ein Haus schaltet es um. Die Auswertung zählt Türen nach Häusern im Umriss, nicht nach überdeckter Fläche. */
const GZN = { on: loadLocal('nf-gzn-on', true) !== false, mode: loadLocal('nf-gzn-mode', 'street') === 'house' ? 'house' : 'street', force: new Map(), seq: 0, byPoly: new WeakMap(), cur: null, ctx: null, drawn: null, showOrig: false, blkOn: false, boundMap: null, reg: null, regM: null };
const gz0 = { finish: gcFinish, analyze: gcAnalyze, houses: gcHouses, hud: gcHud, markers: gcMarkers, layers: gcLayers, clear: gcClearLayers, drawMode: gcDrawMode, close: gcClose };

gcAnalyze = function (poly, opts = {}) { const prev = GZN.ctx, pc = GC.gzCov; GZN.ctx = GZN.byPoly.get(poly) || null; GC.gzCov = GZN.ctx ? GZN.ctx.cov : null; try { return gz0.analyze(poly, opts); } finally { GZN.ctx = prev; GC.gzCov = pc; } };
gcHouses = function (P) { return GZN.ctx ? GZN.ctx.list : gz0.houses(P); };
gcFinish = function (poly, opts = {}) {
  const S = poly && GZN.byPoly.get(poly);
  if (S) { GZN.cur = S; GZN.drawn = S.drawn; GZN.force = new Map(S.force); const r = gz0.finish(poly, opts); gznAfter(); return r; }
  if (GZN.on && (opts.staged || opts.scan) && !opts.raw && poly && poly.length >= 3) { gznRun(poly, opts); return; }
  GZN.cur = null; const r = gz0.finish(poly, opts); gznAfter(); return r;
};
const gzCoach0 = gcCoach;
gcCoach = function (on) {
  if (on && GZN.cur && GC.poly === GZN.cur.poly) { gzCoach0(false); const n = loadLocal('nf-gzn-coach', 0); if (n < 3) { saveLocal('nf-gzn-coach', n + 1); toast('Haus antippen – nimmt es dazu oder heraus', { icon: 'hand', ms: 3200 }); } return; }
  return gzCoach0(on);
};
gcMarkers = function (on) { if (on && GZN.cur && GC.poly === GZN.cur.poly) return gz0.markers(false); return gz0.markers(on); };
gcDrawMode = function () { ++GZN.seq; GZN.cur = null; GZN.drawn = null; GZN.blkOn = false; GZN.showOrig = false; gznClearSrc(); return gz0.drawMode(); };
gcClose = function () { ++GZN.seq; GZN.cur = null; GZN.drawn = null; GZN.blkOn = false; return gz0.close(); };
gcClearLayers = function () {
  if (map) { ['gzn-mk', 'gzn-mk-halo', 'gzn-ghost', 'gzn-blk-line', 'gzn-blk', 'gzn-dim'].forEach(id => map.getLayer(id) && map.removeLayer(id)); ['gzn-mk', 'gzn-ghost', 'gzn-blk', 'gzn-dim'].forEach(s => map.getSource(s) && map.removeSource(s)); }
  return gz0.clear();
};
gcLayers = function () {
  gz0.layers();
  if (!map || !styleReady) return;
  for (const s of ['gzn-mk', 'gzn-ghost', 'gzn-blk', 'gzn-dim']) if (!map.getSource(s)) map.addSource(s, { type: 'geojson', data: EMPTY });
  const dk = isDark(), add = (l, before) => { if (!map.getLayer(l.id)) map.addLayer(l, before && map.getLayer(before) ? before : undefined); };
  add({ id: 'gzn-dim', type: 'fill', source: 'gzn-dim', paint: { 'fill-color': '#000000', 'fill-opacity': dk ? .32 : .16, 'fill-opacity-transition': { duration: 500 } } }, 'gc-fill');
  add({ id: 'gzn-blk', type: 'fill', source: 'gzn-blk', paint: { 'fill-color': ['get', 'col'], 'fill-opacity': .42 } }, 'gc-cells');
  add({ id: 'gzn-blk-line', type: 'line', source: 'gzn-blk', paint: { 'line-color': dk ? 'rgba(10,12,24,.85)' : 'rgba(255,255,255,.95)', 'line-width': 1.4 } }, 'gc-cells');
  add({ id: 'gzn-ghost', type: 'line', source: 'gzn-ghost', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': dk ? '#ffffff' : '#3b2fb8', 'line-width': 1.6, 'line-opacity': .5, 'line-dasharray': [1.5, 2] } }, 'gc-glow');
  add({ id: 'gzn-mk-halo', type: 'circle', source: 'gzn-mk', minzoom: 14.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14.5, 3.2, 16, 5.2, 18, 8.5], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 14.5, .9, 17, 1.6], 'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.2, .9], 'circle-stroke-color': ['match', ['get', 't'], 'p', '#34d399', '#fb7185'] } });
  add({ id: 'gzn-mk', type: 'circle', source: 'gzn-mk', minzoom: 14.5, filter: ['==', ['get', 't'], 'm'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 1.6, 16, 3, 18, 4.5], 'circle-color': dk ? '#3a3a3c' : '#c7c7cc' } });
  if (GZN.boundMap !== map) { GZN.boundMap = map; map.on('click', gznClick); }
};
function gznClearSrc() { for (const s of ['gzn-mk', 'gzn-ghost', 'gzn-blk', 'gzn-dim']) gcSet(s); }
/** Nach jedem Ergebnis: Abdunkeln außen, ＋/− an den Häusern, Originallinie, Blöcke */
function gznAfter() {
  if (!GC.on) return;
  const poly = GC.poly;
  gcSet('gzn-dim', poly && poly.length >= 3 ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-179, -84], [179, -84], [179, 84], [-179, 84], [-179, -84]], [...poly, poly[0]].slice().reverse()] } }] } : null);
  gznMarks();
  gcSet('gzn-ghost', GZN.cur && GZN.showOrig ? gcPolyFC(GZN.cur.drawn) : null);
  gznBlkPaint();
}
function gznMarks() {
  const S = GZN.cur; if (!S || GC.poly !== S.poly) { gcSet('gzn-mk'); return; }
  const f = [], pt = (i, t) => f.push({ type: 'Feature', properties: { t }, geometry: { type: 'Point', coordinates: NG.inverse(S.ad.x[i], S.ad.y[i]) } });
  S.plus.forEach(i => pt(i, 'p')); S.minus.forEach(i => pt(i, 'm'));
  gcSet('gzn-mk', { type: 'FeatureCollection', features: f });
}

// ---------- Einrasten mit Animation
async function gznRun(drawn, opts = {}, fromPoly = null) {
  try { return await gznRun1(drawn, opts, fromPoly); } catch (e) { console.warn('Einrasten', e); GZN.cur = null; try { gz0.finish(fromPoly || drawn, fromPoly ? { push: false } : opts); } catch (e2) { console.warn(e2); } }
}
async function gznRun1(drawn, opts = {}, fromPoly = null) {
  const seq = ++GZN.seq; ++GC.seq; cancelAnimationFrame(GC.anim); clearTimeout(GC.liveTm);
  GC.taps = []; GC.stroke = null; gcSet('gc-draw'); gcPad(false); document.body.classList.remove('gcdraw');
  gz0.markers(false); gcSet('gc-cells'); gcSet('gc-bld'); gcSet('gc-sugg'); gcSet('gc-scan'); gcSet('gc-trail'); gcSet('gzn-mk'); gcSet('gzn-blk');
  if (!fromPoly) { GZN.force = new Map(); GZN.drawn = drawn; }
  const from = fromPoly || drawn;
  gcSet('gc-poly', gcPolyFC(from)); gcSet('gzn-ghost', gcPolyFC(GZN.drawn));
  const phase0 = GC.phase; GC.phase = 'snap'; gznHudSnap(fromPoly ? 'Grenze wird angepasst' : 'Häuser und Straßen werden gesucht');
  let S = null; const t0 = performance.now();
  try { S = await gznSnap(GZN.drawn, GZN.mode, GZN.force, { tol: clamp(gcMpp() * 16, 10, 40) }); } catch (e) { console.warn('Einrasten', e); }
  if (seq !== GZN.seq || !GC.on) return;
  if (!S || S.area < 400) {
    GZN.cur = null; GC.phase = phase0 === 'snap' ? 'draw' : phase0;
    if (!fromPoly) toast('Hier wurden keine Häuser gefunden – die Linie bleibt, wie gezeichnet', { icon: 'info' });
    gz0.finish(fromPoly || drawn, fromPoly ? { push: false } : opts); gznAfter(); return;
  }
  S.force = new Map(GZN.force);
  const wait = (fromPoly ? 0 : 520) - (performance.now() - t0); if (wait > 0 && !reduceMotion()) await sleep(wait);
  if (seq !== GZN.seq || !GC.on) return;
  GZN.byPoly.set(S.poly, S); GZN.cur = S;
  gznHudSnap(`${de(S.nInc)} Häuser gefunden`, true);
  if (!reduceMotion()) await gznMorph(from, S.poly, seq, fromPoly ? 420 : 820);
  if (seq !== GZN.seq || !GC.on) return;
  if (!GZN.showOrig) gcSet('gzn-ghost');
  if (fromPoly) haptic(); else haptic('success');
  const o = fromPoly ? { push: true } : { ...opts, fit: true };
  gz0.finish(S.poly, o); gznAfter();
}
/** Gummiband: beide Ringe gleich fein abtasten, gleiche Richtung, beste Zuordnung – dann federnd überblenden */
function gznResample(ll, n) {
  const P = ll.map(gcXY); if (gznArea(P) < 0) { P.reverse(); ll = ll.slice().reverse(); }
  const L = [0]; for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const tot = L[L.length - 1] || 1, out = []; let j = 0;
  for (let k = 0; k < n; k++) { const s = k / n * tot; while (j < P.length - 1 && L[j + 1] < s) j++; const a = P[j], b = P[(j + 1) % P.length], f = (s - L[j]) / Math.max(L[j + 1] - L[j], 1e-9); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  return out;
}
function gznMorph(fromLL, toLL, seq, dur) {
  return new Promise((res) => {
    const n = 180, A0 = gznResample(fromLL, n), B0 = gznResample(toLL, n);
    let best = 0, bd = Infinity; for (let o = 0; o < n; o += 2) { let s = 0; for (let k = 0; k < n; k += 3) { const a = A0[k], b = B0[(k + o) % n]; s += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; } if (s < bd) { bd = s; best = o; } }
    const B = A0.map((_, k) => B0[(k + best) % n]), t0 = performance.now();
    const ease = (k) => { const c1 = .9, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };   // federnd, höchstens ~3 % Überschwingen
    const step = (now) => {
      if (seq !== GZN.seq || !GC.on) return res();
      const k = Math.min(1, (now - t0) / dur), e = ease(k);
      if (k >= 1) { gcSet('gc-poly', gcPolyFC(toLL)); return res(); }
      const ring = A0.map((a, i) => NG.inverse(a[0] + (B[i][0] - a[0]) * e, a[1] + (B[i][1] - a[1]) * e));
      gcSet('gc-poly', gcPolyFC(ring)); GC.anim = requestAnimationFrame(step);
    };
    GC.anim = requestAnimationFrame(step);
  });
}
function gznHudSnap(msg, done) {
  const hud = $('#gchud'); if (!hud) return;
  hud.dataset.ph = 'analyze'; hud.dataset.det = 'full';
  hud.innerHTML = `<header class="gch-head"><div class="gch-tt"><b>Grenze einrasten</b><span>${GZN.mode === 'house' ? 'Hauskante' : 'Straßengenau'}</span></div><button class="gch-b" id="gc-x" aria-label="Schließen">${ic('x')}</button></header>
    <div class="gca"><div class="gca-ring${done ? '' : ' gzn-spin'}"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="gzng" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22b8e8"/></linearGradient></defs><circle class="tr" cx="32" cy="32" r="28"/><circle class="pr" cx="32" cy="32" r="28" pathLength="100" stroke-dasharray="${done ? '100 100' : '28 100'}" transform="rotate(-90 32 32)" stroke="url(#gzng)"/></svg><b class="gzn-ok">${done ? '✓' : ''}</b></div>
      <div class="gca-txt"><b class="in">${esc(msg)}</b><span>${done ? 'Die Grenze legt sich um die Häuser' : 'Jede Tür innerhalb der Linie, Randhäuser nach festen Regeln'}</span><small>Gebiet zeichnen 2.0</small></div></div>`;
  $('#gc-x', hud).onclick = () => gcClose();
}

// ---------- Tippen auf die Karte: Haus dazu oder heraus, Block-Infos
function gznClick(e) {
  if (!GC.on || (GC.phase !== 'result' && GC.phase !== 'snap') || !e || !e.lngLat) return;
  const S = GZN.cur, [x, y] = NG.forward(e.lngLat.lng, e.lngLat.lat), lim = Math.max(6, 22 * gcMpp());
  if (S && (GC.poly === S.poly || GC.phase === 'snap')) {
    let bi = -1, bd = lim; for (let i = 0; i < S.n; i++) { const d = Math.hypot(S.ad.x[i] - x, S.ad.y[i] - y); if (d < bd) { bd = d; bi = i; } }
    if (bi >= 0) {
      const k = S.ad.k[bi], AD = A.AD, nr = AD.dict.hn[AD.hn[k]] || '', st = AD.street[k] >= 0 ? AD.dict.streets[AD.street[k]] : '', was = GZN.force.has(k) ? GZN.force.get(k) === 1 : !!S.inc[bi];   // schnelle Tipps hintereinander: der letzte gewünschte Zustand zählt
      GZN.force.set(k, was ? 0 : 1); haptic();
      toast(`${st ? st + (nr ? ' ' + nr : '') : 'Haus'} ${was ? 'herausgenommen' : 'dazugenommen'}`, { icon: was ? 'undo' : 'check', ms: 1600 });
      gznRun(GZN.drawn || S.drawn, {}, GC.phase === 'snap' ? S.poly : GC.poly); return;
    }
  }
  if (GZN.blkOn && S && S.blocks) {
    const b = S.blocks.find(q => gcInside(q.P, x, y)); if (b && b.v !== undefined) toast(`Block ${b.name || ''}: ${de(b.idx.length)} Eingänge · ${de(b.v, 1)} je 100 Türen`.replace('Block :', 'Block:'), { icon: 'info', ms: 2400 });
  }
}

// ---------- Block-Karte: jeder Block nach erwarteten Neumitgliedern je 100 Türen
function gznBlkPaint() {
  const S = GZN.cur, R = GC.res;
  if (!GZN.blkOn || !S || S.mode !== 'street' || GC.poly !== S.poly || !R || R.error) { gcSet('gzn-blk'); return; }
  const B = gznBlocks(S), pOf = R.pOf || (R.pOf = new Map(R.live.map(c => [c.i, c]))), AD = A.AD, f = [];
  for (const b of B) {
    let s = 0, w = 0; const cnt = new Map();
    for (const i of b.idx) { const c = pOf.get(S.ad.cell[i]); const v = c ? c.p100 : R.per100; s += v; w++; const stn = S.ad.st[i] >= 0 ? AD.dict.streets[S.ad.st[i]] : ''; if (stn) cnt.set(stn, (cnt.get(stn) || 0) + 1); }
    b.v = w ? s / w : R.per100; b.name = [...cnt.entries()].sort((p, q) => q[1] - p[1]).map(p => p[0])[0] || '';
    f.push({ type: 'Feature', properties: { col: gcCol(b.v) }, geometry: { type: 'Polygon', coordinates: [[...b.ring, b.ring[0]]] } });
  }
  gcSet('gzn-blk', { type: 'FeatureCollection', features: f });
}

// ---------- Tiefen-Analyse
const gznW = (L) => { let s = 0, w = 0; for (const [v, k] of L) if (v !== null && v !== undefined && isFinite(v)) { s += v * k; w += k; } return w ? s / w : null; };
const gznNeg = (v) => v === null ? null : -v;
function gznRegion() {
  const key = (A.calcSeq || 0) + '|' + (A.T ? A.T.length : 0) + '|' + (FK.E ? 1 : 0); if (GZN.reg && GZN.reg.key === key) return GZN.reg;
  const num = (v) => typeof v === 'number' && isFinite(v) ? v : undefined;
  const get = { kauf: t => num(t.f && t.f.kauf), own: t => num(t.own), rent: t => num(t.rent), fam: t => num(t.v && t.v.famkids), a70: t => num(t.v && t.v.a70p), vac: t => num(t.vac), lauf: t => num(t.f && t.f.lauf), fk: t => num(t.fkE),
    efh: t => { const s = t.typeShares; return s ? (s.efh || 0) + (s.dhh || 0) + (s.rh || 0) + (s.zfh || 0) : undefined; } };
  const ms = {}; for (const k in get) { const v = (A.T || []).map(get[k]).filter(x => x !== undefined); const m = v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1); ms[k] = { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(v.length, 1)) || 1, n: v.length }; }
  const z = (t, k) => { const v = get[k](t); return v === undefined || ms[k].n < 6 ? null : clamp((v - ms[k].m) / ms[k].sd, -3, 3); };
  const comp = { geld: t => gznW([[z(t, 'kauf'), .5], [z(t, 'rent'), .25], [z(t, 'own'), .25]]), talk: t => gznW([[z(t, 'fam'), .5], [gznNeg(z(t, 'a70')), .3], [gznNeg(z(t, 'vac')), .2]]), walk: t => z(t, 'lauf'), exp: t => z(t, 'fk') };
  const dist = {}; for (const k in comp) dist[k] = (A.T || []).map(comp[k]).filter(v => v !== null).sort((a, b) => a - b);
  return (GZN.reg = { key, get, z, comp, dist });
}
const gznQ = (dist, v) => { if (v === null || !dist.length) return null; let lo = 0, hi = dist.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (dist[mid] < v) lo = mid + 1; else hi = mid; } return lo / dist.length; };
const gznRankTxt = (q) => q === null ? '–' : q >= .9 ? `Top ${Math.max(1, Math.round((1 - q) * 100))} %` : q >= .65 ? 'über Schnitt' : q >= .35 ? 'Mittelfeld' : q >= .12 ? 'unter Schnitt' : 'schwach';
/** Was trägt, was bremst – exakte Zerlegung des Modellwerts je Tür (geometrisches Mittel) in fünf Faktoren, gegen die Region */
function gznDrivers(R) {
  const M = pdModel(), P = M.prep, D = A.D, mi = 1050; if (!P || !M.row) return null;
  const comp = (row) => [1 + .35 * (P.hpd[row] - 1), 1 - .8 * P.vac[row], Math.min(.8, P.ws[row] * PD_PRES.sen[mi] + P.wf[row] * PD_PRES.fam[mi] + P.wm[row] * PD_PRES.mid[mi]), M.tk[row], M.cl[row]];
  const acc = (pairs) => { const s = [0, 0, 0, 0, 0]; let w = 0; for (const [row, wt] of pairs) { if (!(wt > 0)) continue; const c = comp(row); if (!c.every(x => x > 0)) continue; for (let k = 0; k < 5; k++) s[k] += Math.log(c[k]) * wt; w += wt; } return { s, w }; };
  const rk = M.row.size + '|' + M.tk.length;
  if (!GZN.regM || GZN.regM.M !== M || GZN.regM.k !== rk) { const pr = []; for (const [i, row] of M.row) pr.push([row, D.doors[i] || 0]); GZN.regM = { M, k: rk, a: acc(pr) }; }
  const reg = GZN.regM.a, ar = acc(R.live.map(c => [M.row.get(c.i), (D.doors[c.i] || 0) * c.cov]).filter(p => p[0] !== undefined));
  if (!ar.w || !reg.w) return null;
  const L = ['Haushalte je Tür', 'Bewohnte Wohnungen', 'Abends zu Hause', 'Gesprächsbereitschaft', 'Abschlussneigung'];
  const why = [['viele Wohnungen hinter einer Tür', 'meist ein Haushalt je Tür'], ['kaum Leerstand', 'spürbarer Leerstand'], ['viele um 17:30 daheim', 'viele tagsüber unterwegs'], ['Altersmix, der gern redet', 'eher zurückhaltend an der Tür'], ['Profil, das oft unterschreibt', 'Profil, das seltener unterschreibt']];
  const d = ar.s.map((s, k) => s / ar.w - reg.s[k] / reg.w);
  return { tot: Math.exp(d.reduce((a, b) => a + b, 0)), items: d.map((v, k) => ({ l: L[k], f: Math.exp(v) - 1, why: Math.abs(Math.exp(v) - 1) < .05 ? 'etwa wie im Regionsschnitt' : why[k][v >= 0 ? 0 : 1] })).sort((a, b) => Math.abs(b.f) - Math.abs(a.f)) };
}
function gznTwins(R) {
  const G = gznRegion(), keys = ['kauf', 'own', 'fam', 'a70', 'efh'], zt = keys.map(k => G.z(R.t, k)); if (zt.filter(v => v !== null).length < 3) return [];
  const cs = new Set(R.live.map(c => c.i));
  return (A.T || []).filter(x => x.fc && x.cells && x.cells.filter(i => cs.has(i)).length < x.cells.length * .3).map(x => {
    let s = 0, n = 0; keys.forEach((k, j) => { const a = zt[j], b = G.z(x, k); if (a !== null && b !== null) { s += (a - b) ** 2; n++; } });
    return { x, d: n >= 3 ? Math.sqrt(s / n) : 9, km: pdDist([x.lon, x.lat], [R.t.lon, R.t.lat]) };
  }).filter(o => o.d < 1.2).sort((a, b) => (a.d + a.km / 40000) - (b.d + b.km / 40000)).slice(0, 3);
}
function gznDeep(R) {
  if (R.gzDeep) return R.gzDeep;
  const t = R.t, G = gznRegion(), v = t.v || {}, kauf = t.f ? t.f.kauf : null, ts = t.typeShares || {}, efh = (ts.efh || 0) + (ts.dhh || 0) + (ts.rh || 0) + (ts.zfh || 0);
  const fkOn = typeof fkActive === 'function' && fkActive(), rel = fkOn ? fkRelOf(R.live.map(c => c.i)) : null, nRun = t.fkN || 0;
  const qOf = (k) => gznQ(G.dist[k], G.comp[k](t));
  const rows = [
    { k: 'geld', l: 'Geld', q: qOf('geld'), sub: [kauf !== null ? `Kaufkraft ${kauf >= .66 ? 'hoch' : kauf >= .4 ? 'mittel' : 'niedrig'}` : '', isFinite(t.own) ? `${Math.round(t.own)} % Eigentum` : ''].filter(Boolean).join(' · ') },
    { k: 'talk', l: 'Gesprächsklima', q: qOf('talk'), sub: [isFinite(v.famkids) ? `${Math.round(v.famkids)} % Familien mit Kindern` : '', isFinite(v.a70p) ? `${Math.round(v.a70p)} % über 70` : ''].filter(Boolean).join(' · ') },
    { k: 'walk', l: 'Laufeffizienz', q: qOf('walk'), sub: `${pct(efh)} Ein-/Zweifamilienhäuser · ${de(R.entr / Math.max(R.area / 1e4, .1), 0)} Eingänge je ha` },
    { k: 'fresh', l: 'Frische', q: R.bst === undefined || R.bst === null ? null : clamp(1 - R.bst / .4, 0, 1), sub: R.bst === undefined || R.bst === null ? 'keine Bestandsdaten' : R.bst < .05 ? 'praktisch unberührt' : R.bst < .15 ? `kaum besucht (${pct(R.bst)})` : R.bst < .3 ? `teils besucht (${pct(R.bst)})` : `schon viel gelaufen (${pct(R.bst)})`, abs: true },
    { k: 'exp', l: 'Erfahrung', q: fkOn ? qOf('exp') : null, sub: fkOn && rel !== null ? `${de(rel, 2)}× Regionsschnitt je Stunde (Firmen-App)` : 'noch keine Firmen-App-Läufe in dieser Region' },
  ];
  const hours = Math.max(1, (A.agency.shift || 5) - 2 * (t.mins || 0) / 60);
  const conf = !fkOn ? { k: 'low', l: 'niedrig', why: 'Nur Strukturdaten (Zensus 2022, Karte). In dieser Region gibt es noch keine Firmen-App-Läufe, mit denen sich die Prognose eichen ließe.' }
    : nRun >= 150 ? { k: 'high', l: 'hoch', why: `Eigene Läufe genau hier: ${de(nRun)} besuchte Türen in der Firmen-App fließen mit 50 % ein.` }
    : { k: 'mid', l: 'mittel', why: 'Erfahrung aus ähnlichen Gebieten der Region (Firmen-App, 50 % Anteil) – genau hier selbst noch kaum gelaufen.' };
  let drv = null; try { drv = gznDrivers(R); } catch (e) { console.warn('Treiber', e); }
  let twins = []; try { twins = gznTwins(R); } catch (e) { console.warn('Zwillinge', e); }
  return (R.gzDeep = { rows, perH: R.perDay / hours, hours, conf, drv, twins });
}
function gznHudExtra() {
  const hud = $('#gchud'), R = GC.res; if (!hud || GC.phase !== 'result' || !R || R.error) return;
  const S = GZN.cur && GC.poly === GZN.cur.poly ? GZN.cur : null, X = gznDeep(R);
  // Zusammenfassung: eine Zeile zur Grenze
  const say = $('#gc-say', hud);
  if (say && S) say.insertAdjacentHTML('afterend', `<p class="gzn-line">${ic('sparkles', 'tiny')}<span><b>${S.mode === 'house' ? 'Hauskante' : 'Straßengenau'}</b> eingerastet${S.plus.length ? ` · <em class="gzn-p">＋${S.plus.length}</em>` : ''}${S.minus.length ? ` · <em class="gzn-m">−${S.minus.length}</em>` : ''} · Haus antippen zum Umschalten</span></p>`);
  const more = $('.gcr-more', hud); if (!more) return;
  const card = S ? `<h4 class="gl-h">Grenze</h4><div class="gzn-card">${seg('gzn-mode', [['street', 'Straßengenau'], ['house', 'Hauskante']], S.mode)}
      <p class="gzn-note">${S.mode === 'house' ? 'Eng um die Häuser – gut für die Übersicht.' : 'Grenze auf der Straßenmitte oder zwischen den Gärten – so weiß jeder Fundraiser, wo sein Gebiet endet.'} ${de(S.nInc)} Häuser, ${de(S.area / 1e4, 1)} ha.</p>
      ${S.plus.length || S.minus.length ? `<div class="gzn-pm">${S.plus.length ? `<span class="gzn-p">＋ ${S.plus.length} dazugenommen</span>` : ''}${S.minus.length ? `<span class="gzn-m">− ${S.minus.length} herausgenommen</span>` : ''}</div><p class="gzn-note sm">Grün umrandet: außerhalb der Linie, aber dazugenommen (gegenüberliegende Straßenseite, fast ganzer Block). Rot: innerhalb, aber nur ein angeschnittener Block. Ein Tipp aufs Haus schaltet es um.</p>` : ''}
      <div class="pd-btns"><button class="btn plain small" id="gzn-orig">${GZN.showOrig ? 'Originallinie ausblenden' : 'Originallinie zeigen'}</button><button class="btn plain small" id="gzn-edit">Ecken frei bearbeiten</button></div></div>`
    : `<h4 class="gl-h">Grenze</h4><div class="gzn-card"><p class="gzn-note">Die Grenze folgt deiner Linie. Einrasten legt sie genau um die Häuser – ohne leere Flächen.</p><div class="pd-btns"><button class="btn tinted small" id="gzn-snap">${ic('sparkles', 'tiny')}An Häusern einrasten</button></div></div>`;
  more.insertAdjacentHTML('afterbegin', card);
  // Tiefen-Analyse nach „Auf einen Blick“
  const glance = [...$$('h4.gl-h', more)].find(h => /Auf einen Blick/.test(h.textContent)), anchor = glance ? glance.nextElementSibling : null;
  const bar = (r) => { const q = r.q; const cls = q === null ? '' : q >= .65 ? ' hi' : q < .35 ? ' lo' : ''; return `<div class="gzn-row"><span>${r.l}<small>${esc(r.sub || '')}</small></span><span class="gzn-bar${cls}"><i style="width:${q === null ? 0 : Math.round(Math.max(.04, q) * 100)}%"></i></span><b>${r.abs ? (q === null ? '–' : q >= .85 ? 'frisch' : q >= .5 ? 'gut' : q >= .25 ? 'mäßig' : 'abgelaufen') : gznRankTxt(q)}</b></div>`; };
  const D = X.drv, mx = D ? Math.max(.15, ...D.items.map(i => Math.abs(i.f))) : 1;
  const drvHtml = D ? `<h4 class="gl-h">Was trägt, was bremst <small>je Tür, gegen den Regionsschnitt</small></h4><div class="gzn-drv">${D.items.map(i => { const w = Math.min(50, Math.abs(i.f) / mx * 50); return `<div class="gzn-drow"><span>${i.l}<small>${esc(i.why)}</small></span><span class="gzn-dv"><i class="${i.f >= 0 ? 'up' : 'dn'}" style="${i.f >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`}"></i></span><b class="${i.f >= 0 ? 'up' : 'dn'}">${i.f >= 0 ? '+' : '−'}${de(Math.abs(i.f) * 100, 0)} %</b></div>`; }).join('')}
      <div class="gzn-drow tot"><span>Zusammen<small>laut Modell, Tür für Tür</small></span><b>${de(D.tot, 2)}×</b></div></div>` : '';
  const twins = X.twins.length ? `<h4 class="gl-h">Ähnliche Gebiete <small>gleiches Profil</small></h4><div class="gl">${X.twins.map((o, k) => `<button class="gl-row gl-alt" data-twin="${k}"><span>${esc(o.x.street || o.x.name)}<small>${esc(o.x.place)} · ${distTxt(o.km)}</small></span><b>${de(o.x.fc.per100, 1)}</b>${ic('chevR', 'chev')}</button>`).join('')}</div>` : '';
  const html = `<h4 class="gl-h">Tiefen-Analyse <span class="gzn-conf ${X.conf.k}">Vertrauen ${X.conf.l}</span></h4>
    <div class="gzn-prof">${X.rows.map(bar).join('')}</div>
    <div class="gl">${`<div class="gl-row"><span>Pro Stunde<small>bei ${de(X.hours, 1)} Laufstunden am Tag</small></span><b>${de(X.perH, 2)}</b></div>`}
      ${S && S.mode === 'street' ? `<button class="gl-row" id="gzn-blk"><span>Blöcke einfärben<small>${GZN.blkOn ? 'Block antippen für Details' : 'jeder Block nach Neumitgliedern je 100 Türen'}</small></span><b class="gzn-tg${GZN.blkOn ? ' on' : ''}"><i></i></b></button>` : ''}</div>
    ${drvHtml}${twins}<p class="gfoot gzn-cf">${esc(X.conf.why)}</p>`;
  if (anchor) anchor.insertAdjacentHTML('afterend', html); else more.insertAdjacentHTML('beforeend', html);
  const ft = [...$$('.gfoot', more)].find(p => !p.classList.contains('gzn-cf'));
  if (ft && S) ft.textContent = `Punkte sind Hauseingänge – Farbe von violett (schwach) bis gold (stark). Die Grenze ist an den Häusern eingerastet; ein Tipp auf ein Haus nimmt es dazu oder heraus. Türen zählen nach Häusern im Umriss. Grundlage: Zensus 2022, OpenStreetMap und euer Erfahrungswert von ${de(A.agency.k, 1)} je 100 Türen.`;
  // Bedienung
  if (S) bindSeg(hud, 'gzn-mode', (v) => { if (v === GZN.mode) return; GZN.mode = v; saveLocal('nf-gzn-mode', v); haptic(); gznRun(GZN.drawn || S.drawn, {}, GC.poly); });
  const o = $('#gzn-orig', hud); if (o) o.onclick = () => { GZN.showOrig = !GZN.showOrig; gcSet('gzn-ghost', GZN.showOrig && S ? gcPolyFC(S.drawn) : null); haptic(); gcHud(); };
  const ed = $('#gzn-edit', hud); if (ed) ed.onclick = () => { const P = gcSimplifyRing(S.P, 5, 24).map(([x, y]) => NG.inverse(x, y)); GZN.cur = null; haptic(); gz0.finish(P, { push: true }); gznAfter(); toast('Ecken ziehen – rechnet live mit', { icon: 'hand' }); };
  const sn = $('#gzn-snap', hud); if (sn) sn.onclick = () => { GZN.drawn = GC.poly.slice(); GZN.force = new Map(); gznRun(GZN.drawn, {}, GC.poly); };
  const bk = $('#gzn-blk', hud); if (bk) bk.onclick = () => { GZN.blkOn = !GZN.blkOn; haptic(); gznBlkPaint(); gcHud(); };
  on(hud, '[data-twin]', 'click', (e, b) => { const o2 = X.twins[+b.dataset.twin]; if (!o2) return; gcClose(); openTerritory(o2.x); });
}
gcHud = function () {
  if (GC.phase === 'snap') return;
  gz0.hud();
  try { gznHudExtra(); } catch (e) { console.warn('Tiefen-Analyse', e); }
};
// Stil der neuen Elemente
(function gznStyle() {
  if (document.getElementById('gzn-css')) return;
  const s = document.createElement('style'); s.id = 'gzn-css';
  s.textContent = `
.gzn-line{display:flex;gap:6px;align-items:flex-start;margin:8px 0 0;font-size:13px;line-height:1.35;opacity:.82}
.gzn-line .ic{flex:none;margin-top:1px;color:#7c5cff}
.gzn-line em{font-style:normal;font-weight:600}
.gzn-p{color:#0f9f6e;font-weight:600}.gzn-m{color:#e11d48;font-weight:600}
.gzn-card{padding:12px 14px 10px;border-radius:14px;background:rgba(120,120,128,.09);margin:2px 0 8px}
.gzn-card .seg{width:100%}
.gzn-note{font-size:13px;line-height:1.42;margin:10px 0 8px;opacity:.78}
.gzn-note.sm{font-size:12px;margin-top:4px;opacity:.62}
.gzn-pm{display:flex;gap:16px;font-size:13px}
.gzn-card .pd-btns{margin-top:4px}
.gzn-conf{display:inline-block;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:99px;margin-left:8px;vertical-align:1px;letter-spacing:.01em}
.gzn-conf.high{background:rgba(16,185,129,.16);color:#0f9f6e}.gzn-conf.mid{background:rgba(245,158,11,.16);color:#b45309}.gzn-conf.low{background:rgba(120,120,128,.16);opacity:.85}
.gzn-prof{display:flex;flex-direction:column;gap:16px;padding:6px 2px 14px}
.gzn-row,.gzn-drow{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"l v" "b b";column-gap:12px;row-gap:7px;align-items:start;font-size:14.5px}
.gzn-row>span:first-child,.gzn-drow>span:first-child{grid-area:l;min-width:0}
.gzn-row>.gzn-bar,.gzn-drow>.gzn-dv{grid-area:b}
.gzn-row>b,.gzn-drow>b{grid-area:v;white-space:nowrap}
.gzn-row small,.gzn-drow small{display:block;font-size:12px;opacity:.6;margin-top:2px;line-height:1.3}
.gzn-row b,.gzn-drow b{text-align:right;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.gzn-bar{height:6px;border-radius:3px;background:rgba(120,120,128,.18);overflow:hidden}
.gzn-bar i{display:block;height:100%;border-radius:3px;background:rgba(120,120,128,.55);transition:width .6s cubic-bezier(.2,.8,.2,1)}
.gzn-bar.hi i{background:linear-gradient(90deg,#7c5cff,#22b8e8)}.gzn-bar.lo i{background:#f59e0b}
.gzn-drv{display:flex;flex-direction:column;gap:14px;padding:4px 2px 14px}
.gzn-dv{position:relative;height:6px;border-radius:3px;background:rgba(120,120,128,.14)}
.gzn-dv:after{content:'';position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:rgba(120,120,128,.5)}
.gzn-dv i{position:absolute;top:0;height:100%;border-radius:3px}
.gzn-dv i.up,.gzn-drow b.up{background:none}.gzn-dv i.up{background:#22b8e8}.gzn-dv i.dn{background:#f59e0b}
.gzn-drow b.up{color:#0e9bc9}.gzn-drow b.dn{color:#c2700a}
.gzn-drow.tot{border-top:1px solid rgba(120,120,128,.2);padding-top:10px}
.gzn-tg{width:42px;height:26px;border-radius:13px;background:rgba(120,120,128,.28);position:relative;flex:none;transition:background .2s}
.gzn-tg i{position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.gzn-tg.on{background:#34c759}.gzn-tg.on i{transform:translateX(16px)}
.gca-ring.gzn-spin svg{animation:gznspin 1s linear infinite}
.gca-ring b.gzn-ok{font-size:22px;font-weight:600;color:#7c5cff}
@keyframes gznspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.gca-ring.gzn-spin svg{animation:none}}`;
  document.head.appendChild(s);
})();

try { window.__gzn = { GZN, gznSnap, gznBlocks, gznDeep, gznDrivers }; } catch { /* nur für Tests */ }

})(); } catch (e) { console.warn('Gebiet zeichnen 2.0', e); }
try { (() => {
// ------------------------------------------------------------ Treffsicherheit: „Wie genau sind wir?“
/* Jeder echte Fundraiser-Tag aus der Firmen-App (Fundraiser × Datum, mindestens 15 Türen) wird nachträglich vorhergesagt –
 * für genau dieselben Türen zur selben Uhrzeit, und nur mit dem, was die App vor dieser Woche wusste (Eichung aus den
 * Wochen davor). Verglichen wird mit dem echten Ergebnis: je Woche, je Tag, nach Stärke der Vorhersage und je Ort.
 * Grundlage sind die Tageszeilen, die beim Rechnen der Firmen-App-Analyse entstehen (nur Summen, keine Personen). */
const ACC = { key: '', res: null };
function accRows() {
  const a = FK.agg, C = a && a.cal; if (!C || !Array.isArray(C.rows) || C.rows.length < 40) return null;
  return C.rows.map(r => ({ d: r[0], n: r[1], p0: r[2], s0: r[3], Et: r[4], c0: r[5], act: r[6], cell: r[7] })).sort((x, y) => x.d - y.d);
}
const accMon = (d) => { const dow = new Date(d * 864e5).getUTCDay(); return d - ((dow + 6) % 7); };
const accKW = (d) => { const t = new Date(d * 864e5), x = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); const dn = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - dn + 3); const f = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return 1 + Math.round(((x - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7); };
const accDate = (d) => { const t = new Date(d * 864e5); return `${t.getUTCDate()}.${t.getUTCMonth() + 1}.`; };
/** Eichung wie in der App (Niveau k, Trennschärfe b) – nur aus den übergebenen Tagen */
function accFit(rows, w, el) {
  const pr = rows.map(r => { const m = Math.pow(Math.max(1, r.s0 + w * (r.Et - r.s0)) / r.s0, el); return { n: r.n, a: r.act, p: r.p0 * m, c: r.c0 * m }; });
  const P = pr.reduce((s, x) => s + x.p, 0), Aa = pr.reduce((s, x) => s + x.a, 0), k = Aa / Math.max(P, 1e-9);
  const ref = pr.reduce((s, x) => s + x.c * x.n, 0) / Math.max(pr.reduce((s, x) => s + x.n, 0), 1);
  pr.sort((x, y) => x.p / x.n - y.p / y.n); const bins = [];
  for (let q = 0; q < 5; q++) { const sl = pr.slice(Math.floor(q * pr.length / 5), Math.floor((q + 1) * pr.length / 5)), n = sl.reduce((s, x) => s + x.n, 0); if (n) bins.push({ p: 100 * k * sl.reduce((s, x) => s + x.p, 0) / n, a: 100 * sl.reduce((s, x) => s + x.a, 0) / n, n }); }
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (const b of bins) { if (!(b.a > 0) || !(b.p > 0)) continue; const x = Math.log(b.p), y = Math.log(b.a); sw += b.n; sx += b.n * x; sy += b.n * y; sxx += b.n * x * x; sxy += b.n * x * y; }
  const vx = sxx / Math.max(sw, 1) - (sx / Math.max(sw, 1)) ** 2, bb = vx > 1e-9 ? (sxy / sw - (sx / sw) * (sy / sw)) / vx : 0;
  return { k, ref, b: clamp(bb, 0, 1), rate: Aa / Math.max(pr.reduce((s, x) => s + x.n, 0), 1) };
}
const accPred = (r, F, w, el) => { const m = Math.pow(Math.max(1, r.s0 + w * (r.Et - r.s0)) / r.s0, el), p = r.p0 * m, c = r.c0 * m; return c > 0 && F.ref > 0 ? p * F.k * Math.pow(c / F.ref, F.b - 1) : p * F.k; };
/** Mittlerer absoluter Fehler einer perfekten Poisson-Prognose (reiner Zufall) */
function accPoisMAE(l) { if (!(l > 0)) return 0; const f = Math.floor(l); let lg = -l + (f + 1) * Math.log(l); for (let i = 2; i <= f; i++) lg -= Math.log(i); return 2 * Math.exp(lg); }
function accCompute() {
  const rows = accRows(); if (!rows) return null;
  const w = fkActive() ? fkW() : 0, el = A.agency.elasticity ?? 2.2, key = FK.agg.hash + '|' + w + '|' + el;
  if (ACC.key === key) return ACC.res;
  const weeks = [...new Set(rows.map(r => accMon(r.d)))].sort((a, b) => a - b), out = [];
  for (const wk of weeks) {
    const train = rows.filter(r => r.d < wk), test = rows.filter(r => accMon(r.d) === wk);
    if (train.length < 40 || new Set(train.map(r => accMon(r.d))).size < 2 || !test.length) continue;
    const F = accFit(train, w, el);
    for (const r of test) out.push({ ...r, wk, pred: accPred(r, F, w, el), flat: r.n * F.rate });
  }
  if (out.length < 20) { ACC.key = key; ACC.res = { few: true, rows: rows.length }; return ACC.res; }
  // je Woche
  const W = weeks.filter(wk => out.some(r => r.wk === wk)).map(wk => { const L = out.filter(r => r.wk === wk), p = L.reduce((s, r) => s + r.pred, 0), a = L.reduce((s, r) => s + r.act, 0); return { wk, kw: accKW(wk), days: L.length, doors: L.reduce((s, r) => s + r.n, 0), p, a, e: p > 0 ? a / p - 1 : 0 }; });
  const last = W.filter(x => x.days >= 5).slice(-8), mape = last.reduce((s, x) => s + Math.abs(x.e) * x.p, 0) / Math.max(last.reduce((s, x) => s + x.p, 0), 1e-9);
  const bias = last.reduce((s, x) => s + x.a, 0) / Math.max(last.reduce((s, x) => s + x.p, 0), 1e-9) - 1;
  // je Tag
  const maeM = out.reduce((s, r) => s + Math.abs(r.act - r.pred), 0) / out.length, maeF = out.reduce((s, r) => s + Math.abs(r.act - r.flat), 0) / out.length, maeP = out.reduce((s, r) => s + accPoisMAE(r.pred), 0) / out.length;
  const avgAct = out.reduce((s, r) => s + r.act, 0) / out.length, avgPred = out.reduce((s, r) => s + r.pred, 0) / out.length;
  // nach Stärke der Vorhersage (Fünftel)
  const so = out.slice().sort((x, y) => x.pred / x.n - y.pred / y.n), bins = [];
  for (let q = 0; q < 5; q++) { const sl = so.slice(Math.floor(q * so.length / 5), Math.floor((q + 1) * so.length / 5)), n = sl.reduce((s, x) => s + x.n, 0); if (n) bins.push({ p: 100 * sl.reduce((s, x) => s + x.pred, 0) / n, a: 100 * sl.reduce((s, x) => s + x.act, 0) / n, n, days: sl.length }); }
  const spread = bins.length >= 2 ? { p: bins[bins.length - 1].p - bins[0].p, a: bins[bins.length - 1].a - bins[0].a } : null;
  // je Ort (Stadtteil/Ort des Gebiets, in dem der Tag lag)
  const places0 = (A.meta && A.meta.places) || [], placeOf = (c) => { const p = A.D.place ? places0[A.D.place[c]] : null; if (p && p.n) return p.n; const k = A.terrOf ? A.terrOf[c] : -1, x = k >= 0 && A.byIdx ? A.byIdx[k] : null; return x ? (x.place || '') : ''; };
  const byPl = new Map(); for (const r of out) { const pl = placeOf(r.cell); if (!pl) continue; const o = byPl.get(pl) || { pl, days: 0, p: 0, a: 0, n: 0 }; o.days++; o.p += r.pred; o.a += r.act; o.n += r.n; byPl.set(pl, o); }
  const places = [...byPl.values()].filter(o => o.days >= 5 && o.p > 0).map(o => ({ ...o, e: o.a / o.p - 1, z: (o.a - o.p) / Math.sqrt(o.p) })).sort((a, b) => b.z - a.z);
  ACC.key = key; ACC.res = { W, last, mape, bias, maeM, maeF, maeP, avgAct, avgPred, bins, spread, places, days: out.length, doors: out.reduce((s, r) => s + r.n, 0), act: out.reduce((s, r) => s + r.act, 0), w, from: out[0].d, to: out[out.length - 1].d };
  return ACC.res;
}
const accPctTxt = (e) => `${e >= 0 ? '+' : '−'}${de(Math.abs(e) * 100, 0)} %`;
function accHtml(X) {
  const grade = X.mape <= .1 ? ['ok', 'Sehr genau'] : X.mape <= .2 ? ['ok', 'Genau'] : X.mape <= .35 ? ['mid', 'Brauchbar'] : ['low', 'Ungenau'];
  const mx = Math.max(...X.W.map(x => Math.max(x.p, x.a)), 1);
  const wk = X.W.slice(-12).map(x => `<div class="acc-wk"><span class="acc-l">KW ${x.kw}<small>${x.days} Tage</small></span><span class="acc-bars"><i class="p" style="width:${(x.p / mx * 100).toFixed(1)}%"></i><i class="a" style="width:${(x.a / mx * 100).toFixed(1)}%"></i></span><span class="acc-v"><b>${de(x.a)}</b> statt ${de(x.p, 0)}<small class="${Math.abs(x.e) <= .15 ? 'ok' : 'off'}">${accPctTxt(x.e)}</small></span></div>`).join('');
  const bmx = Math.max(...X.bins.map(b => Math.max(b.p, b.a)), .1);
  const bins = X.bins.map((b, q) => `<div class="acc-wk"><span class="acc-l">${['schwächste', 'schwache', 'mittlere', 'starke', 'stärkste'][q] || q + 1}<small>${b.days} Tage</small></span><span class="acc-bars"><i class="p" style="width:${(b.p / bmx * 100).toFixed(1)}%"></i><i class="a" style="width:${(b.a / bmx * 100).toFixed(1)}%"></i></span><span class="acc-v"><b>${de(b.a, 1)}</b> statt ${de(b.p, 1)}</span></div>`).join('');
  const sp = X.spread, spTxt = !sp ? '' : sp.p <= .05 ? 'Die Prognose macht zwischen den Tagen kaum Unterschiede.' : sp.a <= 0 ? `Vorhergesagt war, dass die stärksten Tage ${de(sp.p, 1)} Abschlüsse je 100 Türen mehr bringen als die schwächsten – echt brachten sie nicht mehr. Die Prognose kann gute und schwache Gebiete hier noch nicht trennen; das Niveau stimmt trotzdem.` : `Vorhergesagt: stärkste Tage ${de(sp.p, 1)} je 100 Türen über den schwächsten, echt ${de(sp.a, 1)}. Die Prognose trennt gute und schwache Tage ${sp.a >= sp.p * .7 ? 'gut' : 'teilweise'}.`;
  const hi = X.places.filter(p => p.z >= 2).slice(0, 4), lo = X.places.filter(p => p.z <= -2).slice(-4).reverse();
  const pl = (L, cls) => L.map(p => `<div class="gl-row"><span>${esc(p.pl)}<small>${p.days} Tage · ${de(p.n)} Türen</small></span><b class="${cls}">${de(p.a)} statt ${de(p.p, 0)} (${accPctTxt(p.e)})</b></div>`).join('');
  const skill = X.maeF > 0 ? 1 - X.maeM / X.maeF : 0;
  return `<div class="acc">
    <section class="acc-hero"><span class="acc-tag ${grade[0]}">${grade[1]}</span>
      <div class="acc-big"><b>±${de(X.mape * 100, 0)} %</b><span>So weit lag die Wochenprognose im Schnitt daneben</span></div>
      <p>In den letzten ${X.last.length} Wochen, jede Woche nur mit dem gerechnet, was die App vorher wusste. ${Math.abs(X.bias) < .05 ? 'Keine Schieflage: mal etwas zu hoch, mal etwas zu tief.' : X.bias > 0 ? `Tendenz: ihr schreibt ${de(X.bias * 100, 0)} % mehr als vorhergesagt.` : `Tendenz: die Prognose liegt ${de(-X.bias * 100, 0)} % zu hoch.`}</p></section>
    <h4 class="gl-h">Woche für Woche <small><i class="acc-key p"></i>Prognose <i class="acc-key a"></i>echt</small></h4><div class="acc-list">${wk}</div>
    <h4 class="gl-h">Pro Fundraiser-Tag</h4>
    <div class="gl"><div class="gl-row"><span>Echte Abschlüsse im Schnitt<small>bei den Türen, die wirklich besucht wurden</small></span><b>${de(X.avgAct, 2)}</b></div>
      <div class="gl-row"><span>Abweichung je Tag<small>Prognose gegen echt, im Schnitt</small></span><b>± ${de(X.maeM, 2)}</b></div>
      <div class="gl-row"><span>Davon reiner Zufall<small>so weit läge selbst eine perfekte Prognose daneben</small></span><b>± ${de(X.maeP, 2)}</b></div>
      <div class="gl-row"><span>Gegen „überall gleich“<small>Prognose ohne jeden Gebietsunterschied</small></span><b class="${skill > .02 ? 'ok' : 'off'}">${skill > .02 ? de(skill * 100, 0) + ' % genauer' : skill < -.02 ? de(-skill * 100, 0) + ' % ungenauer' : 'gleich gut'}</b></div></div>
    <h4 class="gl-h">Trennt die Prognose gute von schwachen Tagen? <small>je 100 Türen</small></h4><div class="acc-list">${bins}</div><p class="acc-note">${esc(spTxt)}</p>
    ${hi.length || lo.length ? `<h4 class="gl-h">Wo wir danebenliegen <small>deutlich, nicht Zufall</small></h4><div class="gl">${pl(hi, 'ok')}${pl(lo, 'off')}</div><p class="acc-note">Grün: dort wird mehr geschrieben als vorhergesagt – die Erfahrung der Firmen-App zieht diese Orte mit jedem Import nach oben. Orange: weniger als vorhergesagt.</p>` : ''}
    <p class="acc-note">Grundlage: ${de(X.days)} echte Fundraiser-Tage (${de(X.doors)} Türen, ${de(X.act)} Abschlüsse) vom ${accDate(X.from)} bis ${accDate(X.to)} Jeder Tag wurde für dieselben Türen zur selben Uhrzeit vorhergesagt, geeicht nur mit den Wochen davor – so, wie die App es an dem Morgen gekonnt hätte. Erfahrungsanteil ${de(X.w * 100, 0)} %. Nur Summen, keine Personen.</p></div>`;
}
function accOpen() {
  const X = accCompute(), a = FK.agg;
  Modal.open({ title: 'Wie genau sind wir?', done: 'Fertig', onDone: () => true, render(b) {
    if (!a) { b.innerHTML = `<p class="acc-note">In dieser Region gibt es noch keine Firmen-App-Daten. Sobald ein Bearbeiter den Marker-Export importiert, prüft die App hier jede Woche ihre eigenen Prognosen.</p>`; return; }
    if (!X) { b.innerHTML = `<p class="acc-note">Für die Treffsicherheit braucht die App die Tageszeilen aus der Firmen-App-Analyse.${FK.admin ? '' : ' Ein Bearbeiter muss die Analyse dafür einmal neu rechnen lassen.'}</p>${FK.admin && FK.raw ? `<button class="btn filled full" id="acc-re">Analyse jetzt neu rechnen</button>` : ''}`; const re = $('#acc-re', b); if (re) re.onclick = async () => { re.disabled = true; re.textContent = 'Rechnet …'; try { await fkRebuild({}); } catch (e) { console.warn(e); } ACC.key = ''; Modal.closeAll ? Modal.closeAll() : null; setTimeout(accOpen, 300); }; return; }
    if (X.few) { b.innerHTML = `<p class="acc-note">Noch zu wenig echte Tage für eine faire Prüfung (${de(X.rows)} Tage, mindestens zwei Wochen Vorlauf nötig).</p>`; return; }
    b.innerHTML = accHtml(X);
  } });
}
/** Einstieg oben auf der Firmen-App-Seite: eine Zeile mit dem Ergebnis, Tippen öffnet die Prüfung */
function accEntry(root) {
  if (!root || root.querySelector('#acc-entry')) return;
  const head = root.querySelector('.fkhead'); if (!head) return;
  let X = null; try { X = accCompute(); } catch (e) { console.warn('Treffsicherheit', e); }
  const txt = !X ? 'Wie genau sind die Prognosen? Einmal Analyse neu rechnen, dann prüft die App sich selbst.' : X.few ? 'Noch zu wenig echte Tage für eine faire Prüfung.' : `Wochenprognose lag zuletzt im Schnitt ±${de(X.mape * 100, 0)} % daneben.`;
  head.insertAdjacentHTML('afterend', `<button class="card acc-entry" id="acc-entry"><span class="acc-ei">${ic('flag')}</span><span><b>Wie genau sind wir?</b><small>${esc(txt)}</small></span>${ic('chevR', 'chev')}</button>`);
  root.querySelector('#acc-entry').onclick = () => { haptic(); accOpen(); };
}
(function accWatch() {
  let pend = false;
  const check = () => { pend = false; for (const h of document.querySelectorAll('h1.ltitle')) if (h.textContent.trim() === 'Firmen-App') accEntry(h.parentElement); };
  try { new MutationObserver(() => { if (!pend) { pend = true; requestAnimationFrame(check); } }).observe(document.body, { childList: true, subtree: true }); } catch (e) { console.warn(e); }
})();
(function accStyle() {
  const s = document.createElement('style'); s.id = 'acc-css';
  s.textContent = `
.acc-entry{display:flex;align-items:center;gap:12px;width:100%;text-align:left;font:inherit;color:inherit;border:0;cursor:pointer;padding:14px 16px}
.acc-entry b{display:block;font-size:16px;font-weight:600}.acc-entry small{display:block;font-size:13px;opacity:.65;margin-top:2px;line-height:1.35}
.acc-entry>span:nth-child(2){flex:1;min-width:0}
.acc-ei{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(124,92,255,.14);color:#7c5cff}
.acc{font-size:15px}
.acc-hero{padding:4px 0 6px}
.acc-tag{display:inline-block;font-size:12px;font-weight:600;padding:3px 10px;border-radius:99px}
.acc-tag.ok{background:rgba(16,185,129,.16);color:#0f9f6e}.acc-tag.mid{background:rgba(245,158,11,.16);color:#b45309}.acc-tag.low{background:rgba(244,63,94,.14);color:#e11d48}
.acc-big{display:flex;align-items:center;gap:14px;margin:10px 0 6px}
.acc-big b{font-size:44px;line-height:1;font-weight:700;letter-spacing:-.02em;background:linear-gradient(90deg,#7c5cff,#22b8e8);-webkit-background-clip:text;background-clip:text;color:transparent;white-space:nowrap}
.acc-big span{font-size:15px;font-weight:600;line-height:1.3}
.acc-hero p,.acc-note{font-size:13px;line-height:1.45;opacity:.72;margin:6px 0 4px}
.acc-list{display:flex;flex-direction:column;gap:9px;padding:4px 0 8px}
.acc-wk{display:grid;grid-template-columns:64px minmax(0,1fr) minmax(96px,auto);gap:10px;align-items:center;font-size:14px}
.acc-wk small{display:block;font-size:11.5px;opacity:.55}
.acc-bars{display:flex;flex-direction:column;gap:3px}
.acc-bars i{display:block;height:6px;border-radius:3px}
.acc-bars i.p,.acc-key.p{background:rgba(120,120,128,.45)}.acc-bars i.a,.acc-key.a{background:linear-gradient(90deg,#7c5cff,#22b8e8)}
.acc-key{display:inline-block;width:10px;height:6px;border-radius:3px;margin:0 4px 1px 10px;vertical-align:middle}
.acc-v{text-align:right;font-variant-numeric:tabular-nums;font-size:13px}.acc-v b{font-size:14px}
.acc-v small{display:block;font-weight:600}
.acc .ok{color:#0f9f6e}.acc .off{color:#c2700a}`;
  document.head.appendChild(s);
})();

try { window.__acc = { ACC, accCompute, accOpen, accFit }; } catch { /* Tests */ }
})(); } catch (e) { console.warn('Treffsicherheit', e); }
try { (() => {
// ------------------------------------------------------------ Briefing-Story: der Plan für den nächsten Einsatztag als Vollbild-Story
/* Aus dem Missionsplan wird eine Story wie ein Jahresrückblick: oben die Karte, die Kamera fliegt in 3D über jedes Revier,
 * die Grenze zeichnet sich selbst, unten eine Karte je Folie, Zahlen zählen hoch. Tippen rechts = weiter, links = zurück,
 * Halten = Pause, Wischen nach unten oder ✕ = schließen. Gedacht für die Team-Gruppe: Screenshot je Fundraiser-Folie. */
const BRF = { on: false, i: 0, slides: [], P: null, day: 0, t0: 0, raf: 0, paused: false, dur: 7000, anim: 0, prevView: null };
function brfDayIdx(P) { const now = new Date(); now.setHours(0, 0, 0, 0); const i = P.days.findIndex(d => d.slots.length && d.date >= now); return i >= 0 ? i : Math.max(0, P.days.findIndex(d => d.slots.length)); }
function brfRing(t) { try { const mp = shapeOfT(t) || []; let best = null, ba = -1; for (const poly of mp) { const r = poly && poly[0]; if (!r || r.length < 4) continue; const P = r.map(gcXY); let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = r; } } return best; } catch { return null; } }
function brfBounds(rings, ts) { let a = 180, b = 90, c = -180, d = -90; for (const r of rings) for (const [x, y] of r || []) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } if (a > c) for (const t of ts) { a = Math.min(a, t.lon); c = Math.max(c, t.lon); b = Math.min(b, t.lat); d = Math.max(d, t.lat); } return [[a, b], [c, d]]; }
function brfBuild(P, di) {
  const d = P.days[di], U = miUnit(P.cfg), c = P.cfg, sum = d.slots.reduce((a, s) => a + s.v, 0), zone = P.zone && P.zones && P.zones[d.zone] ? P.zones[d.zone].name : '';
  const places = [...new Set(d.slots.map(s => s.cd.t.place).filter(Boolean))], doors = d.slots.reduce((a, s) => a + (s.doors ?? (s.cd.t.fc ? s.cd.t.fc.doors : 0) ?? 0), 0);
  let sun = null; try { sun = sunTimes(d.date).set; } catch { /* egal */ }
  const ring = d.slots.map(s => brfRing(s.cd.t)), S = [];
  S.push({ k: 'intro', day: d, sum, places, zone, doors, sun, start: miStartOf(d.date, c), people: d.people, n: d.slots.length, U, bounds: brfBounds(ring, d.slots.map(s => s.cd.t)) });
  d.slots.forEach((s, j) => S.push({ k: 'slot', s, t: s.cd.t, ring: ring[j], U, j, col: TEAM_COL(s.team), bounds: brfBounds([ring[j]], [s.cd.t]) }));
  S.push({ k: 'outro', day: d, sum, U, n: d.slots.length, bounds: S[0].bounds, more: P.days.slice(di + 1).some(x => x.slots.length) });
  return S;
}
function brfOpen(P, di) {
  if (!P || P.error || !P.days || !P.days.some(d => d.slots.length)) { toast('Erst eine Mission planen – dann gibt es die Story', { icon: 'info' }); return; }
  BRF.P = P; BRF.day = di ?? brfDayIdx(P); BRF.slides = brfBuild(P, BRF.day); BRF.i = 0; BRF.on = true; BRF.paused = false;
  try { BRF.prevView = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }; } catch { BRF.prevView = null; }
  try { MiMap.show(P, undefined, BRF.day, true); } catch (e) { console.warn(e); }
  brfLayers();
  let el = $('#brf'); if (el) el.remove();
  el = document.createElement('section'); el.id = 'brf'; el.setAttribute('aria-label', 'Briefing'); el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="brf-top"><div class="brf-prog">${BRF.slides.map(() => '<i><b></b></i>').join('')}</div><div class="brf-hd"><span class="brf-brand">${ic('sparkles', 'tiny')}Briefing</span><button class="brf-x" aria-label="Schließen">${ic('x')}</button></div></div>
    <div class="brf-tap l" aria-hidden="true"></div><div class="brf-tap r" aria-hidden="true"></div><div class="brf-card glass" id="brf-card"></div>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  $('.brf-x', el).onclick = (e) => { e.stopPropagation(); brfClose(); };
  let holdT = 0, y0 = null;
  const down = (e) => { y0 = e.clientY; holdT = performance.now(); BRF.paused = true; el.classList.add('hold'); };
  const up = (e, dir) => { const held = performance.now() - holdT, dy = y0 === null ? 0 : e.clientY - y0; y0 = null; BRF.paused = false; el.classList.remove('hold'); if (dy > 70) return brfClose(); if (held < 260) brfGo(BRF.i + dir); };
  for (const [sel, dir] of [['.brf-tap.l', -1], ['.brf-tap.r', 1]]) { const z = $(sel, el); z.addEventListener('pointerdown', down); z.addEventListener('pointerup', (e) => up(e, dir)); z.addEventListener('pointercancel', () => { BRF.paused = false; el.classList.remove('hold'); }); }
  BRF.key = (e) => { if (!BRF.on) return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); brfGo(BRF.i + 1); } else if (e.key === 'ArrowLeft') brfGo(BRF.i - 1); else if (e.key === 'Escape') brfClose(); };
  document.addEventListener('keydown', BRF.key, true);
  haptic('success'); brfShow(0); brfTick();
}
function brfClose() {
  if (!BRF.on) return; BRF.on = false; cancelAnimationFrame(BRF.raf); cancelAnimationFrame(BRF.anim); document.removeEventListener('keydown', BRF.key, true);
  const el = $('#brf'); if (el) { el.classList.remove('in'); setTimeout(() => el.remove(), 380); }
  brfSet('brf-line'); brfSet('brf-glow');
  try { if (BRF.P) MiMap.show(BRF.P, undefined, -1, true); } catch { /* egal */ }
  try { map.easeTo({ pitch: 0, bearing: 0, duration: reduceMotion() ? 0 : 900 }); } catch { /* egal */ }
}
function brfGo(i) {
  if (i < 0) { BRF.t0 = performance.now(); return; }
  if (i >= BRF.slides.length) return brfClose();
  haptic(); brfShow(i);
}
function brfTick() {
  const step = (now) => {
    if (!BRF.on) return;
    if (BRF.paused) BRF.t0 += now - (BRF.last || now);
    BRF.last = now;
    const k = Math.min(1, (now - BRF.t0) / BRF.dur), bars = $$('#brf .brf-prog b');
    bars.forEach((b, j) => { b.style.width = (j < BRF.i ? 100 : j > BRF.i ? 0 : k * 100) + '%'; });
    if (k >= 1 && BRF.i < BRF.slides.length - 1) brfGo(BRF.i + 1);
    BRF.raf = requestAnimationFrame(step);
  };
  BRF.raf = requestAnimationFrame(step);
}
const brfSet = (s, fc) => { try { if (map && map.getSource(s)) map.getSource(s).setData(fc || EMPTY); } catch { /* egal */ } };
function brfLayers() {
  if (!map || !styleReady) return;
  for (const s of ['brf-line', 'brf-glow']) if (!map.getSource(s)) map.addSource(s, { type: 'geojson', data: EMPTY });
  if (!map.getLayer('brf-glow')) map.addLayer({ id: 'brf-glow', type: 'line', source: 'brf-glow', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'col'], 'line-width': 16, 'line-blur': 12, 'line-opacity': .65 } });
  if (!map.getLayer('brf-line')) map.addLayer({ id: 'brf-line', type: 'line', source: 'brf-line', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 3.2 } });
}
/** Grenze zeichnet sich selbst: der Umriss wächst in ~1,4 s vom Startpunkt rundherum */
function brfDraw(ring, col) {
  cancelAnimationFrame(BRF.anim); brfSet('brf-line'); brfSet('brf-glow'); if (!ring || ring.length < 3) return;
  const P = ring.map(gcXY), L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = L[L.length - 1] || 1, t0 = performance.now() + 650, dur = reduceMotion() ? 0 : 1400;
  const fc = (pts) => ({ type: 'FeatureCollection', features: pts.length > 1 ? [{ type: 'Feature', properties: { col }, geometry: { type: 'LineString', coordinates: pts } }] : [] });
  const frame = (now) => {
    if (!BRF.on) return; const k = dur ? Math.max(0, Math.min(1, (now - t0) / dur)) : 1, e = 1 - Math.pow(1 - k, 3), s = e * tot, pts = [];
    for (let i = 0; i < ring.length; i++) { if (L[i] <= s) pts.push(ring[i]); else { const a = P[i - 1], b = P[i], f = (s - L[i - 1]) / Math.max(L[i] - L[i - 1], 1e-9); pts.push(NG.inverse(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)); break; } }
    brfSet('brf-line', fc(pts)); brfSet('brf-glow', fc(pts));
    if (k < 1) BRF.anim = requestAnimationFrame(frame);
  };
  BRF.anim = requestAnimationFrame(frame);
}
/** Kamera: Übersicht flach-schräg, Reviere steil von oben-seitlich, langsame Drehung während der Folie */
function brfCamera(sl) {
  if (!map) return; const mob = matchMedia('(max-width:899px)').matches, card = $('#brf-card'), ch = card ? card.getBoundingClientRect().height : innerHeight * .4;
  const pad = mob ? { top: 96, bottom: Math.round(ch + 40), left: 36, right: 36 } : { top: 90, bottom: 90, left: 80, right: 520 };
  const pitch = sl.k === 'slot' ? 58 : 45, bearing = (map.getBearing() + (sl.k === 'slot' ? 28 : -18)) % 360;
  try {
    const cam = map.cameraForBounds(sl.bounds, { padding: pad, bearing, pitch, maxZoom: sl.k === 'slot' ? 17.2 : 15.2 });
    if (!cam) return;
    map.flyTo({ ...cam, pitch, bearing, duration: reduceMotion() ? 0 : 2400, curve: 1.5, essential: true });
    if (!reduceMotion()) map.once('moveend', () => { if (!BRF.on || BRF.slides[BRF.i] !== sl) return; map.easeTo({ bearing: bearing + 14, duration: BRF.dur, easing: (x) => x }); });
  } catch (e) { console.warn('Kamera', e); }
}
/** Zahl zählt hoch */
function brfCount(el, to, dig) {
  if (!el) return; const t0 = performance.now(), dur = reduceMotion() ? 0 : 1100;
  const f = (now) => { const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 4); el.textContent = de(to * e, dig); if (k < 1 && BRF.on) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
function brfShow(i) {
  BRF.i = i; BRF.t0 = performance.now(); const sl = BRF.slides[i], card = $('#brf-card'); if (!card) return;
  const n = BRF.slides.length - 2;
  if (sl.k === 'intro') {
    const d = sl.day, dt = `${WDL[d.date.getDay()]}, ${d.date.getDate()}. ${MON[d.date.getMonth()]}`, today = new Date(); today.setHours(0, 0, 0, 0);
    const rel = Math.round((new Date(d.date).setHours(0, 0, 0, 0) - today) / 864e5), when = rel === 0 ? 'Heute' : rel === 1 ? 'Morgen' : rel === 2 ? 'Übermorgen' : dt;
    card.innerHTML = `<div class="brf-k">${esc(when)}${when !== dt ? ` · ${esc(dt)}` : ''}</div>
      <div class="brf-big"><b id="brf-n">0</b><span>Neumitglieder<br>erwartet</span></div>
      <p class="brf-lead">${sl.n} ${sl.n === 1 ? 'Revier' : 'Reviere'} in ${esc(sl.zone || sl.places.slice(0, 2).join(' & ') || 'eurem Gebiet')} – ${sl.people} ${sl.people === 1 ? 'Person' : 'Personen'}, ${de(sl.doors)} Türen.</p>
      <div class="brf-row"><div><b>${hm(sl.start * 60)}</b><span>Abfahrt</span></div>${sl.sun ? `<div><b>${hm(sl.sun)}</b><span>Dämmerung</span></div>` : ''}<div><b>${de(sl.sum / Math.max(1, sl.n), 1)}</b><span>je ${esc(sl.U.one || 'Fundraiser')}</span></div></div>
      <p class="brf-hint">Tippe rechts für dein Revier</p>`;
    brfCount($('#brf-n', card), sl.sum, sl.sum < 20 ? 1 : 0); brfSet('brf-line'); brfSet('brf-glow');
    try { MiMap.show(BRF.P, undefined, BRF.day, true); } catch { /* egal */ }
  } else if (sl.k === 'slot') {
    const s = sl.s, t = sl.t, an = t.anspruch != null && typeof miAnsprL === 'function' ? miAnsprL(t.anspruch) : null, bd = (t.border || []).slice(0, 3).map(o => o.n).filter(Boolean);
    const sts = (t.streets && t.streets.length ? t.streets : [t.street]).filter(Boolean).slice(0, 3), dr = s.doors ?? (t.fc ? t.fc.doors : null);
    card.innerHTML = `<div class="brf-k"><i class="brf-dot" style="background:${sl.col}"></i>Revier ${sl.j + 1} von ${n} · ${esc(sl.U.tag(s.team))}</div>
      <h2 class="brf-h">${esc(t.street || t.name)}</h2><p class="brf-sub">${esc(t.place || '')}${s.parts > 1 ? ` · Teil ${s.part} von ${s.parts}` : ''}</p>
      <div class="brf-big sm"><b id="brf-n" style="--c:${sl.col}">0</b><span>Neumitglieder<br>erwartet</span></div>
      <div class="brf-row"><div><b>${hm(s.arrive * 60)}</b><span>los</span></div><div><b>${hm(s.stop * 60)}</b><span>fertig</span></div>${dr ? `<div><b>${de(dr)}</b><span>Türen</span></div>` : ''}${an ? `<div><b>${esc(an.l)}</b><span>Anspruch</span></div>` : ''}</div>
      ${bd.length ? `<p class="brf-line">${ic('route', 'tiny')}<span><em>Grenze</em> ${bd.map(esc).join(' · ')}</span></p>` : ''}
      ${sts.length > 1 ? `<p class="brf-line">${ic('flag', 'tiny')}<span><em>Straßen</em> ${sts.map(esc).join(' · ')}</span></p>` : ''}`;
    brfCount($('#brf-n', card), s.v, 1);
    brfDraw(sl.ring, sl.col);
  } else {
    const d = sl.day;
    card.innerHTML = `<div class="brf-k">Bereit</div><h2 class="brf-h">Viel Erfolg, Team.</h2>
      <p class="brf-lead">${sl.n} ${sl.n === 1 ? 'Revier' : 'Reviere'}, ≈ ${de(sl.sum, sl.sum < 20 ? 1 : 0)} Neumitglieder. Jede Grenze liegt auf der Straßenmitte – deine Straßenseite gehört dir.</p>
      <div class="brf-btns">${sl.more ? `<button class="btn filled" id="brf-next">Nächster Einsatztag</button>` : ''}<button class="btn ${sl.more ? 'tinted' : 'filled'}" id="brf-lz">${ic('doc', 'tiny')}Laufzettel</button><button class="btn plain" id="brf-again">${ic('undo', 'tiny')}Nochmal</button></div>
      <p class="brf-hint">Tipp: Je Revier-Folie einen Screenshot in die Team-Gruppe – dann hat jeder sein Briefing.</p>`;
    const nx = $('#brf-next', card); if (nx) nx.onclick = (e) => { e.stopPropagation(); const P = BRF.P, j = P.days.findIndex((x, k) => k > BRF.day && x.slots.length); brfClose(); setTimeout(() => brfOpen(P, j), 420); };
    $('#brf-lz', card).onclick = (e) => { e.stopPropagation(); const P = BRF.P; brfClose(); try { miLaufzettel(P, e.currentTarget); } catch (err) { console.warn(err); } };
    $('#brf-again', card).onclick = (e) => { e.stopPropagation(); brfShow(0); };
    brfSet('brf-line'); brfSet('brf-glow');
    try { MiMap.show(BRF.P, undefined, BRF.day, true); } catch { /* egal */ }
  }
  card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
  requestAnimationFrame(() => brfCamera(sl));
}
/** Einstieg: in jedem Missionsergebnis ganz oben ein großer Knopf */
(function brfWatch() {
  let pend = false;
  const check = () => { pend = false; const r = document.getElementById('mi-res'); if (!r || r.querySelector('#brf-play') || !MI.res || MI.res.error) return;
    const hero = r.querySelector('.mi-hero'); if (!hero) return;
    hero.insertAdjacentHTML('afterend', `<button class="brf-play" id="brf-play"><span class="brf-pi">${ic('play')}</span><span><b>Briefing-Story abspielen</b><small>Der nächste Einsatztag als Story – Revier für Revier</small></span>${ic('chevR', 'chev')}</button>`);
    r.querySelector('#brf-play').onclick = () => brfOpen(MI.res); };
  try { new MutationObserver(() => { if (!pend) { pend = true; requestAnimationFrame(check); } }).observe(document.body, { childList: true, subtree: true }); } catch (e) { console.warn(e); }
})();
(function brfStyle() {
  const s = document.createElement('style'); s.id = 'brf-css';
  s.textContent = `
.brf-play{display:flex;align-items:center;gap:14px;width:100%;margin:0 0 12px;padding:16px 18px;border:0;border-radius:18px;font:inherit;text-align:left;cursor:pointer;color:#fff;background:linear-gradient(120deg,#5b4bd6,#7c5cff 45%,#22b8e8);box-shadow:0 10px 30px rgba(91,75,214,.35)}
.brf-play b{display:block;font-size:17px;font-weight:700}.brf-play small{display:block;font-size:13px;opacity:.85;margin-top:2px}
.brf-play>span:nth-child(2){flex:1;min-width:0}.brf-play .chev{opacity:.8}
.brf-pi{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.22)}
#brf{position:fixed;inset:0;z-index:9000;pointer-events:none;opacity:0;transition:opacity .35s ease}
#brf.in{opacity:1}
#brf .brf-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top) + 10px) 14px 26px;background:linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,0));pointer-events:auto;z-index:3}
.brf-prog{display:flex;gap:4px}.brf-prog i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.32);overflow:hidden}.brf-prog b{display:block;height:100%;width:0;background:#fff}
.brf-hd{display:flex;align-items:center;justify-content:space-between;margin-top:10px;color:#fff}
.brf-brand{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;letter-spacing:.01em;opacity:.92}
.brf-x{width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.18);color:#fff;display:grid;place-items:center;cursor:pointer;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.brf-tap{position:absolute;top:80px;bottom:0;pointer-events:auto;z-index:1}.brf-tap.l{left:0;width:32%}.brf-tap.r{right:0;width:68%}
.brf-card{position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 12px);z-index:2;pointer-events:auto;border-radius:26px;padding:20px 22px 18px;color:var(--text,#fff);background:rgba(20,20,28,.78);-webkit-backdrop-filter:blur(28px) saturate(1.6);backdrop-filter:blur(28px) saturate(1.6);box-shadow:0 18px 50px rgba(0,0,0,.35);opacity:0;transform:translateY(24px) scale(.985)}
.brf-card.in{opacity:1;transform:none;transition:opacity .45s ease,transform .6s cubic-bezier(.2,.9,.2,1.04)}
#brf.hold .brf-card{transform:scale(.99)}
@media (min-width:900px){.brf-card{left:auto;right:28px;bottom:28px;width:400px}}
.brf-k{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:rgba(235,235,245,.7);text-transform:none}
.brf-dot{width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 3px rgba(255,255,255,.14)}
.brf-h{font-size:26px;line-height:1.15;font-weight:700;margin:10px 0 2px;color:#fff;letter-spacing:-.01em}
.brf-sub{margin:0;font-size:14px;color:rgba(235,235,245,.62)}
.brf-big{display:flex;align-items:center;gap:14px;margin:14px 0 6px}
.brf-big b{font-size:64px;line-height:.95;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums;background:linear-gradient(90deg,var(--c,#7c5cff),#22b8e8);-webkit-background-clip:text;background-clip:text;color:transparent}
.brf-big.sm b{font-size:52px}
.brf-big span{font-size:15px;line-height:1.25;font-weight:600;color:#fff}
.brf-lead{font-size:15px;line-height:1.45;color:rgba(235,235,245,.86);margin:6px 0 12px}
.brf-row{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 6px}.brf-row>div{box-sizing:border-box;flex:1 1 0;min-width:68px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.08)}
@media (max-width:380px){.brf-row>div{flex:1 1 calc(50% - 4px)}.brf-big b{font-size:54px}.brf-big.sm b{font-size:46px}.brf-h{font-size:23px}.brf-card{padding:18px 18px 16px}}
.brf-row b{display:block;font-size:17px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.brf-row span{display:block;font-size:12px;color:rgba(235,235,245,.6);margin-top:2px}
.brf-line{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.4;color:rgba(235,235,245,.85);margin:10px 0 0}
.brf-line em{font-style:normal;font-weight:600;color:#fff;margin-right:4px}
.brf-hint{font-size:12.5px;color:rgba(235,235,245,.5);margin:12px 0 0}
.brf-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.brf-btns .btn{flex:1 1 auto}
@media (prefers-reduced-motion:reduce){.brf-card,.brf-card.in{transition:none;transform:none}}`;
  document.head.appendChild(s);
})();
try { window.__brf = { BRF, brfOpen, brfBuild }; } catch { /* Tests */ }

})(); } catch (e) { console.warn('Briefing-Story', e); }

} };
