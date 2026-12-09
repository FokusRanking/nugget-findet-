(() => {
  const A = __nfT.A(), NG = __nfT.NG, AD = A.AD, T = A.T;
  const city = (t) => t.place || '';
  // 1) Straßen über mehrere Gebiete verteilt
  const st = new Map(); let doorsAll = 0;
  const streetOf = (i) => AD.street[i] >= 0 ? AD.dict.streets[AD.street[i]] : '';
  T.forEach((t, ti) => { if (!t.ai) return; for (const i of t.ai) { const s = streetOf(i); if (!s) continue; const k = city(t) + '|' + s; let m = st.get(k); if (!m) st.set(k, m = new Map()); m.set(ti, (m.get(ti) || 0) + 1); doorsAll++; } });
  let split = 0, splitAddr = 0, streets = 0, smallSplit = 0, shortSplit = [];
  for (const [k, m] of st) { streets++; const tot = [...m.values()].reduce((a, b) => a + b, 0); if (m.size > 1) { split++; const mx = Math.max(...m.values()); splitAddr += tot - mx; if (tot <= 40) { smallSplit++; if (shortSplit.length < 12) shortSplit.push(k + ' (' + tot + ' Adr. in ' + m.size + ' Gebieten)'); } } }
  // 2) Mehrteilige Gebiete
  let multi = 0, ex = [];
  T.forEach((t) => { const n = t.shape ? t.shape.length : 0; if (n > 1) { multi++; if (ex.length < 6) ex.push(t.name + ' (' + n + ' Teile)'); } });
  // 3) Gebiet aus dem Bild
  const tt = T.find(t => t.code === 'DAR-03440641');
  let detail = null;
  if (tt) { const m = new Map(); for (const i of tt.ai) { const s = streetOf(i); m.set(s, (m.get(s) || 0) + 1); } const rows = []; for (const [s, n] of m) { const k = city(tt) + '|' + s; const all = st.get(k); const tot = all ? [...all.values()].reduce((a, b) => a + b, 0) : n; rows.push(s + ': ' + n + ' von ' + tot + (all && all.size > 1 ? ' (verteilt auf ' + all.size + ' Gebiete)' : '')); } detail = { name: tt.name, doors: tt.fc && tt.fc.doors, adr: tt.ai.length, units: tt.units, parts: tt.shape ? tt.shape.length : 0, streets: rows };
    // Nachbarn: welche Gebiete teilen Straßen mit diesem
  }
  // 4) Größe
  const sizes = T.map(t => t.fc ? t.fc.doors : 0).sort((a, b) => a - b);
  return JSON.stringify({ territories: T.length, streets, splitStreets: split, splitShare: +(split / streets).toFixed(3), addrOnMinorSide: splitAddr, addrTotal: doorsAll, smallStreetsSplit: smallSplit, examplesSmallSplit: shortSplit, multiPart: multi, multiEx: ex, sizeP10: sizes[Math.floor(sizes.length * .1)], sizeMed: sizes[Math.floor(sizes.length / 2)], sizeP90: sizes[Math.floor(sizes.length * .9)], cfgSize: A.cfg.size, detail }, null, 1);
})()
