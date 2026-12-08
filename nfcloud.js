/* Nugget-Finder · Team-Speicher über Supabase
 * Ersetzt außerhalb von claude.ai die eingebaute Artefakt-Datenbank: window.claude.use('db' | 'user').
 * Dokumente liegen in public.nf_docs (Pfad wie bisher, z. B. "claims/c123" oder "config/standorte"),
 * Rechte über public.nf_members (admin, team, view, pending) und Row Level Security.
 * Ohne Anmeldung bleibt alles wie bisher auf dem Gerät. */
(function () {
  const SB = { url: 'https://jjvqjmhocwznmpulsned.supabase.co', key: 'sb_publishable_wthoUWh2x0umzp3hxOUW0A_XC7UH-8d' };
  const KEY = 'nf-cloud-v1';
  const st = { sess: null, role: 'none', name: '', subs: new Set(), timer: null };
  try { st.sess = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { st.sess = null; }
  const save = () => { try { st.sess ? localStorage.setItem(KEY, JSON.stringify(st.sess)) : localStorage.removeItem(KEY); } catch { /* ohne Speicher */ } };
  const err = (msg, code) => Object.assign(new Error(msg), { code, userMessage: msg });

  async function authCall(path, body) {
    const r = await fetch(SB.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw err(authText(j), 'auth');
    return j;
  }
  function authText(j) {
    const m = (j && (j.msg || j.error_description || j.message || j.error)) || '';
    if (/invalid login|invalid_credentials/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.';
    if (/already registered|already exists/i.test(m)) return 'Diese E-Mail ist schon registriert. Bitte anmelden.';
    if (/password/i.test(m) && /at least|short|weak/i.test(m)) return 'Das Passwort ist zu kurz (mindestens 8 Zeichen).';
    if (/not confirmed/i.test(m)) return 'Die E-Mail ist noch nicht bestätigt.';
    if (/rate|too many/i.test(m)) return 'Zu viele Versuche. Bitte kurz warten.';
    return m || 'Anmeldung nicht möglich.';
  }
  function takeSession(j) {
    if (!j || !j.access_token) return false;
    st.sess = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id, email: j.user && j.user.email };
    save(); return true;
  }
  async function fresh() {
    if (!st.sess) return null;
    if (Date.now() < st.sess.exp - 60000) return st.sess.at;
    try { const j = await authCall('token?grant_type=refresh_token', { refresh_token: st.sess.rt }); takeSession(j); return st.sess.at; }
    catch (e) { if (navigator.onLine) { st.sess = null; save(); } return null; }
  }
  async function rest(path, { method = 'GET', body, prefer } = {}) {
    const tok = await fresh();
    if (!tok) throw err('Nicht angemeldet', 'revoked');
    const h = { apikey: SB.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    if (prefer) h.Prefer = prefer;
    let r;
    try { r = await fetch(SB.url + '/rest/v1/' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw err('Keine Verbindung', 'unavailable'); }
    if (r.status === 401 || r.status === 403) throw err('Keine Berechtigung', 'permission-denied');
    if (!r.ok) { const t = await r.text().catch(() => ''); throw err('Speichern nicht möglich (' + r.status + ')' + (t ? ': ' + t.slice(0, 120) : ''), r.status >= 500 ? 'unavailable' : 'failed'); }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: args || {} });
  const enc = encodeURIComponent;

  // ------------------------------------------------------------ Dokumente
  const snapDoc = (id, data) => ({ id, exists: data != null, data: () => (data == null ? undefined : JSON.parse(JSON.stringify(data))) });
  const split = (p) => { const i = p.lastIndexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  function docRef(path) {
    const [parent, id] = split(path);
    const ref = {
      id, path,
      async get() { const rows = await rest(`nf_docs?path=eq.${enc(path)}&select=id,data`); return snapDoc(id, rows && rows[0] ? rows[0].data : null); },
      async set(data) { await rest('nf_docs?on_conflict=path', { method: 'POST', body: { path, parent, id, data, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' }); kick(); },
      async update(patch) { const s = await ref.get(); await ref.set({ ...(s.data() || {}), ...patch }); },
      async delete() { await rest(`nf_docs?path=eq.${enc(path)}`, { method: 'DELETE', prefer: 'return=minimal' }); kick(); },
      async acquire({ holder, ttlMs }) { const ok = await rpc('nf_acquire', { p_path: path, p_holder: holder, p_ttl_ms: ttlMs || 8000 }); return { acquired: ok === true }; },
      onSnapshot(cb, onErr) { return subscribe({ kind: 'doc', path, cb, onErr }); },
    };
    return ref;
  }
  function colRef(path) {
    return {
      path,
      doc: (id) => docRef(path + '/' + id),
      async get() { const rows = await rest(`nf_docs?parent=eq.${enc(path)}&select=id,data&order=id`); return { docs: (rows || []).map((r) => snapDoc(r.id, r.data)), size: (rows || []).length, empty: !(rows || []).length }; },
      onSnapshot(cb, onErr) { return subscribe({ kind: 'col', path, cb, onErr }); },
    };
  }
  // Abgleich: alle offenen Abos alle 15 s (sichtbar) und sofort nach eigenen Änderungen; Rückruf nur bei neuem Stand
  function subscribe(s) { s.last = null; st.subs.add(s); poll(s); ensureTimer(); return () => st.subs.delete(s); }
  async function poll(s) {
    try {
      const rows = s.kind === 'doc' ? await rest(`nf_docs?path=eq.${enc(s.path)}&select=id,data,updated_at`) : await rest(`nf_docs?parent=eq.${enc(s.path)}&select=id,data,updated_at&order=id`);
      const sig = JSON.stringify((rows || []).map((r) => [r.id, r.updated_at]));
      if (sig === s.last) return; s.last = sig;
      if (s.kind === 'doc') { const [, id] = split(s.path); s.cb(snapDoc(id, rows && rows[0] ? rows[0].data : null)); }
      else s.cb({ docs: (rows || []).map((r) => snapDoc(r.id, r.data)), metadata: { fromCache: false } });
    } catch (e) { if (s.onErr) s.onErr(e); }
  }
  let kickT = null;
  const kick = () => { clearTimeout(kickT); kickT = setTimeout(() => { for (const s of st.subs) poll(s); }, 250); };
  function ensureTimer() { if (st.timer) return; st.timer = setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) for (const s of st.subs) poll(s); }, 15000); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
  addEventListener('online', kick);
  const DB = { collection: colRef, doc: docRef };

  // ------------------------------------------------------------ Person und Rechte
  const USER = {
    id: async () => st.sess && st.sess.uid,
    name: async () => st.name || (st.sess && st.sess.email ? st.sess.email.split('@')[0] : ''),
    can: async (what) => (what === 'data.write' ? ['admin', 'team'].includes(st.role) : true),
    isOwner: async () => st.role === 'admin',
    canEdit: async () => st.role === 'admin',
    profiles: async (ids) => { const rows = await rest(`nf_members?user_id=in.(${ids.map(enc).join(',')})&select=user_id,name,email`).catch(() => []); const o = {}; for (const r of rows || []) o[r.user_id] = { name: r.name || (r.email || '').split('@')[0] }; return o; },
  };
  const ready = (async () => {
    if (!st.sess) return;
    try { st.role = await rpc('nf_join', { p_name: null }); const me = await rest(`nf_members?user_id=eq.${enc(st.sess.uid)}&select=name`); st.name = (me && me[0] && me[0].name) || ''; }
    catch (e) { if (e.code === 'revoked') st.role = 'none'; else st.role = st.role || 'offline'; }
  })();
  window.claude = window.claude || {};
  if (!window.claude.use) window.claude.use = async (n) => {
    await ready;
    if (n === 'db') return ['admin', 'team', 'view'].includes(st.role) ? DB : null;
    if (n === 'user') return st.sess && st.role !== 'none' ? USER : null;
    return null;
  };

  // ------------------------------------------------------------ Anmelden, Team verwalten
  const css = `.nfc-bg{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.35);display:flex;align-items:flex-end;justify-content:center;font:16px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif}
.nfc{width:100%;max-width:480px;max-height:92vh;overflow:auto;background:#f2f2f7;color:#000;border-radius:16px 16px 0 0;padding:8px 16px calc(20px + env(safe-area-inset-bottom))}
@media (prefers-color-scheme:dark){.nfc{background:#1c1c1e;color:#fff}.nfc .g{background:#2c2c2e}.nfc input,.nfc select{background:#3a3a3c;color:#fff}.nfc .s{color:#aeaeb2}}
@media (min-width:700px){.nfc-bg{align-items:center}.nfc{border-radius:16px}}
.nfc h2{font-size:20px;margin:10px 0 4px}.nfc .s{color:#6c6c70;font-size:14px;margin:0 0 12px}
.nfc .g{background:#fff;border-radius:12px;padding:4px 14px;margin:10px 0}
.nfc label{display:block;font-size:13px;color:inherit;opacity:.75;margin:10px 0 4px}
.nfc input,.nfc select{width:100%;box-sizing:border-box;font:inherit;font-size:17px;border:0;border-radius:10px;background:#e9e9ee;padding:12px;margin-bottom:8px}
.nfc button{font:inherit;border:0;border-radius:12px;min-height:48px;width:100%;margin-top:8px;font-weight:600;cursor:pointer}
.nfc .p{background:#0066cc;color:#fff}.nfc .q{background:transparent;color:#0066cc}.nfc .d{background:transparent;color:#d70015}
.nfc .row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:.5px solid rgba(128,128,128,.3)}.nfc .row:last-child{border-bottom:0}
.nfc .row select{width:auto;margin:0;padding:8px}.nfc .msg{color:#d70015;font-size:14px;min-height:18px}
.nfc .top{display:flex;justify-content:space-between;align-items:center}.nfc .x{width:auto;min-height:44px;background:none;color:#0066cc;margin:0;padding:0 4px}`;
  let modal = null;
  function close() { if (modal) { modal.remove(); modal = null; } }
  function shell(inner) {
    if (!document.getElementById('nfc-css')) { const s = document.createElement('style'); s.id = 'nfc-css'; s.textContent = css; document.head.appendChild(s); }
    close(); modal = document.createElement('div'); modal.className = 'nfc-bg';
    modal.innerHTML = `<div class="nfc" role="dialog" aria-modal="true" aria-label="Team-Anmeldung"><div class="top"><span></span><button class="x" data-x>Fertig</button></div>${inner}</div>`;
    modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-x]')) close(); });
    document.body.appendChild(modal); return modal;
  }
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const roleText = { admin: 'Admin', team: 'Team', view: 'Nur lesen', pending: 'Wartet auf Freischaltung', none: 'Nicht angemeldet', offline: 'Gerade offline' };
  function loginView(mode = 'in') {
    const m = shell(`<h2>${mode === 'in' ? 'Mit dem Team verbinden' : 'Neu registrieren'}</h2><p class="s">Dann sehen alle im Team dieselben Übernahmen, Ergebnisse und Firmen-App-Daten. Ohne Anmeldung bleibt alles auf diesem Gerät.</p>
      <form id="nfc-f"><label for="nfc-e">E-Mail</label><input id="nfc-e" type="email" autocomplete="email" required>
      <label for="nfc-p">Passwort</label><input id="nfc-p" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="8" required>
      ${mode === 'up' ? '<label for="nfc-n">Name im Team</label><input id="nfc-n" autocomplete="name" maxlength="60" required>' : ''}
      <div class="msg" id="nfc-m" role="alert"></div><button class="p" type="submit">${mode === 'in' ? 'Anmelden' : 'Registrieren'}</button></form>
      <button class="q" id="nfc-sw">${mode === 'in' ? 'Noch kein Zugang? Registrieren' : 'Schon registriert? Anmelden'}</button>`);
    m.querySelector('#nfc-sw').onclick = () => loginView(mode === 'in' ? 'up' : 'in');
    m.querySelector('#nfc-f').onsubmit = async (e) => {
      e.preventDefault(); const msg = m.querySelector('#nfc-m'); msg.textContent = '';
      const email = m.querySelector('#nfc-e').value.trim(), pw = m.querySelector('#nfc-p').value, name = mode === 'up' ? m.querySelector('#nfc-n').value.trim() : null;
      try {
        const j = mode === 'in' ? await authCall('token?grant_type=password', { email, password: pw }) : await authCall('signup', { email, password: pw, data: { name } });
        if (!takeSession(j.access_token ? j : j.session || null)) { msg.textContent = 'Registriert. Bitte die E-Mail bestätigen und dann anmelden.'; return; }
        st.role = await rpc('nf_join', { p_name: name });
        location.reload();
      } catch (x) { msg.textContent = x.userMessage || x.message; }
    };
  }
  async function accountView() {
    let list = [];
    if (st.role === 'admin') list = (await rest('nf_members?select=user_id,email,name,role,created_at&order=created_at').catch(() => [])) || [];
    const m = shell(`<h2>Team</h2><p class="s">${esc(st.name || (st.sess && st.sess.email) || '')} · ${roleText[st.role] || st.role}</p>
      ${st.role === 'pending' ? '<div class="g"><p>Ein Admin muss deinen Zugang freischalten. Bis dahin arbeitest du auf diesem Gerät.</p></div>' : ''}
      ${st.role === 'admin' ? `<div class="g">${list.map((u) => `<div class="row"><span><b>${esc(u.name || u.email.split('@')[0])}</b><br><span class="s" style="margin:0">${esc(u.email)}</span></span>${u.user_id === st.sess.uid ? '<span class="s" style="margin:0">Admin (du)</span>' : `<select data-u="${esc(u.user_id)}" aria-label="Rolle von ${esc(u.name || u.email)}">${['pending', 'view', 'team', 'admin'].map((r) => `<option value="${r}"${r === u.role ? ' selected' : ''}>${roleText[r]}</option>`).join('')}</select>`}</div>`).join('') || '<p class="s">Noch niemand außer dir.</p>'}</div><p class="s">Neue Leute registrieren sich selbst in der App und erscheinen hier zum Freischalten.</p>` : ''}
      <button class="d" id="nfc-out">Abmelden</button>`);
    for (const sel of m.querySelectorAll('select[data-u]')) sel.onchange = async () => { try { await rest(`nf_members?user_id=eq.${enc(sel.dataset.u)}`, { method: 'PATCH', body: { role: sel.value }, prefer: 'return=minimal' }); } catch (x) { alertMsg(x); } };
    m.querySelector('#nfc-out').onclick = async () => { try { await fetch(SB.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + (st.sess && st.sess.at) } }); } catch { /* egal */ } st.sess = null; save(); location.reload(); };
  }
  function alertMsg(x) { const m = modal && modal.querySelector('.s'); if (m) m.textContent = x.userMessage || x.message; }
  window.NFCloud = {
    open: () => (st.sess ? accountView() : loginView('in')),
    label: () => (st.sess ? (st.name || (st.sess.email || '').split('@')[0]) : 'Mit dem Team verbinden'),
    sub: () => (st.sess ? roleText[st.role] || st.role : 'Anmelden oder registrieren'),
    ready,
  };
})();
