// Minimaler Vector-Tile-Leser für Tests (Node): Paket öffnen, Kachel entpacken, Straßen als Linien in lon/lat
const fs = require('fs'), zlib = require('zlib');
function openPack(file) {
  const u = fs.readFileSync(file), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint32(0, true), idx = new Map(), hdr = 4 + n * 17;
  for (let i = 0; i < n; i++) { const o = 4 + i * 17; idx.set(dv.getUint8(o) + '/' + dv.getUint32(o + 1, true) + '/' + dv.getUint32(o + 5, true), [hdr + dv.getUint32(o + 9, true), dv.getUint32(o + 13, true)]); }
  return { u, idx };
}
function tileBytes(pack, z, x, y) { const e = pack.idx.get(z + '/' + x + '/' + y); if (!e) return null; const b = pack.u.subarray(e[0], e[0] + e[1]); return b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b) : b; }
function reader(buf) {
  let p = 0;
  const varint = () => { let r = 0, s = 0, b; do { b = buf[p++]; r += (b & 0x7f) * Math.pow(2, s); s += 7; } while (b & 0x80); return r; };
  return {
    get pos() { return p; }, set pos(v) { p = v; }, end: buf.length, varint,
    field() { const k = varint(); return [k >> 3, k & 7]; },
    bytes() { const l = varint(); const b = buf.subarray(p, p + l); p += l; return b; },
    skip(w) { if (w === 0) varint(); else if (w === 1) p += 8; else if (w === 2) { const l = varint(); p += l; } else if (w === 5) p += 4; },
    double() { const v = Buffer.from(buf.subarray(p, p + 8)).readDoubleLE(0); p += 8; return v; },
    float() { const v = Buffer.from(buf.subarray(p, p + 4)).readFloatLE(0); p += 4; return v; },
  };
}
const packed = (b) => { const r = reader(b), out = []; while (r.pos < r.end) out.push(r.varint()); return out; };
function decodeTile(buf, z, x, y, want) {
  const R = reader(buf), out = [];
  while (R.pos < R.end) {
    const [f, w] = R.field();
    if (f !== 3) { R.skip(w); continue; }
    const L = reader(R.bytes()); let name = '', extent = 4096; const keys = [], vals = [], feats = [];
    while (L.pos < L.end) {
      const [lf, lw] = L.field();
      if (lf === 1) name = Buffer.from(L.bytes()).toString('utf8');
      else if (lf === 2) feats.push(L.bytes());
      else if (lf === 3) keys.push(Buffer.from(L.bytes()).toString('utf8'));
      else if (lf === 4) { const V = reader(L.bytes()); let v = null; while (V.pos < V.end) { const [vf, vw] = V.field(); if (vf === 1) v = Buffer.from(V.bytes()).toString('utf8'); else if (vf === 2) v = V.float(); else if (vf === 3) v = V.double(); else if (vf === 4 || vf === 5) v = V.varint(); else if (vf === 6) { const n = V.varint(); v = (n >>> 1) ^ -(n & 1); } else if (vf === 7) v = !!V.varint(); else V.skip(vw); } vals.push(v); }
      else if (lf === 5) extent = L.varint();
      else L.skip(lw);
    }
    if (want && !want.includes(name)) continue;
    for (const fb of feats) {
      const F = reader(fb); let tags = [], type = 0, geom = [];
      while (F.pos < F.end) { const [ff, fw] = F.field(); if (ff === 2) tags = packed(F.bytes()); else if (ff === 3) type = F.varint(); else if (ff === 4) geom = packed(F.bytes()); else F.skip(fw); }
      const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
      const lines = []; let cx = 0, cy = 0, cur = null, i = 0;
      while (i < geom.length) {
        const cmd = geom[i] & 7, cnt = geom[i] >> 3; i++;
        if (cmd === 1 || cmd === 2) for (let k = 0; k < cnt; k++) { const dx = (geom[i] >>> 1) ^ -(geom[i] & 1), dy = (geom[i + 1] >>> 1) ^ -(geom[i + 1] & 1); i += 2; cx += dx; cy += dy; if (cmd === 1) { cur = []; lines.push(cur); } cur.push(toLL(cx, cy)); }
        else if (cmd === 7 && cur) cur.push(cur[0]);
      }
      out.push({ layer: name, type, props, lines });
    }
    function toLL(px, py) { const n = Math.pow(2, z), lon = (x + px / extent) / n * 360 - 180, yy = (y + py / extent) / n, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * yy))) * 180 / Math.PI; return [lon, lat]; }
  }
  return out;
}
module.exports = { openPack, tileBytes, decodeTile };
