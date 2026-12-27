// Remplace Claude pour la page « Stock Machiavelli » : connexion, base du stock, fichiers et mise en ligne passent par /api/gestion.
const $ = (id) => document.getElementById(id), copie = (x) => JSON.parse(JSON.stringify(x));
let D = { watches: {}, stories: {}, config: {}, xvideos: {} }, version = '', publics = new Set(), prives = new Set(), pretResolve, enLigne = null;
const pret = new Promise((ok) => { pretResolve = ok; }), locaux = new Map(), attente = new Map(), ecoutes = new Set();
const erreur = (m, code) => Object.assign(new Error(m), { code });

async function api(action, x = {}) {
  let r, d = {};
  try { r = await fetch('/api/gestion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...x }) }); }
  catch { throw erreur('Pas de connexion internet. Réessayez.', 'reseau'); }
  try { d = await r.json(); } catch {}
  if (r.status === 401 && action !== 'connexion') { porte('Votre session est terminée. Reconnectez-vous.'); throw erreur('Reconnectez-vous.', 'session'); }
  if (!r.ok) throw erreur(d.erreur || 'Une erreur est survenue. Réessayez.', 'serveur');
  return d;
}

// ---------- connexion ----------
function porte(msg = '') { $('porte').hidden = false; document.body.classList.add('ferme'); $('cx-err').textContent = msg; }
$('connexion').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target.elements, b = e.target.querySelector('button'); b.disabled = true; $('cx-err').textContent = '';
  try {
    await api('connexion', { identifiant: f.username.value, motdepasse: f.password.value });
    // le navigateur propose d'enregistrer le mot de passe quand la page change après une connexion réussie
    if (window.PasswordCredential) try { await Promise.race([navigator.credentials.store(new PasswordCredential({ id: f.username.value.trim(), password: f.password.value, name: 'Stock Machiavelli' })), new Promise((ok) => setTimeout(ok, 1500))]); } catch {}
    if (!version) return location.reload();        // première ouverture ; session expirée en plein travail : on reste sur la page pour ne rien perdre
    f.password.value = ''; await charger();
  }
  catch (x) { $('cx-err').textContent = x.message; } finally { b.disabled = false; }
});
document.querySelectorAll('[data-sortir]').forEach((b) => b.addEventListener('click', async () => { try { await api('deconnexion'); location.reload(); } catch {} }));

// ---------- base ----------
const col = (c) => (D[c] ||= {}), docSnap = (c, id) => ({ id, exists: Object.hasOwn(col(c), id), data: () => (Object.hasOwn(col(c), id) ? copie(col(c)[id]) : undefined) });
const colSnap = (c) => ({ docs: Object.keys(col(c)).map((id) => docSnap(c, id)), metadata: { fromCache: false } });
const prevenir = (c) => ecoutes.forEach((e) => { if (!c || e.c === c) e.f(e.id ? docSnap(e.c, e.id) : colSnap(e.c)); });
async function charger() {
  const d = await api('etat'); D = d.etat; version = d.version; publics = new Set(d.publics); prives = new Set(d.prives);
  $('essai').hidden = !d.essai; $('porte').hidden = true; document.body.classList.remove('ferme'); pretResolve(); prevenir();
}
let file = [], envoi = null;
function appliquer(o) { const c = col(o.c); if (o.op === 'delete') delete c[o.id]; else if (o.op === 'set') c[o.id] = copie(o.data); else Object.assign(c[o.id] ||= {}, copie(o.data)); }
function ecrire(c, id, op, data) {
  const o = { c, id, op, data: data && copie(data) };
  if (op === 'update' && !Object.hasOwn(col(c), id)) return Promise.reject(erreur('Fiche introuvable.', 'not_found'));
  appliquer(o); prevenir(c);
  return new Promise((ok, ko) => { file.push({ o, ok, ko }); vider(); });
}
async function vider() {                           // un envoi à la fois ; ce qui arrive entre-temps part ensemble au suivant
  if (envoi) return; envoi = true;
  await new Promise((r) => setTimeout(r, 120));
  while (file.length) {
    const lot = file; file = [];
    const txt = JSON.stringify(lot.map((x) => x.o)), fichiers = [...attente.values()].filter((f) => txt.includes(f.id));
    try { version = (await api('ecrire', { ops: lot.map((x) => x.o), fichiers })).version; fichiers.forEach((f) => (attente.delete(f.id), prives.add(f.id))); lot.forEach((x) => x.ok()); }
    catch (e) { const reste = file; file = []; [...lot, ...reste].forEach((x) => x.ko(e)); try { await charger(); } catch {} }
  }
  envoi = null;
}
const refDoc = (c, id) => ({ id, get: async () => { await pret; return docSnap(c, id); }, set: (d) => ecrire(c, id, 'set', d), update: (d) => ecrire(c, id, 'update', d), delete: () => ecrire(c, id, 'delete'),
  onSnapshot: (f) => { const e = { c, id, f }; ecoutes.add(e); pret.then(() => f(docSnap(c, id))); return () => ecoutes.delete(e); } });
const refCol = (c) => ({ doc: (id) => refDoc(c, id), limit: () => refCol(c), get: async () => { await pret; return colSnap(c); }, onSnapshot: (f) => { const e = { c, f }; ecoutes.add(e); pret.then(() => f(colSnap(c))); return () => ecoutes.delete(e); } });
// changements faits sur un autre appareil
async function rafraichir() {
  if (document.hidden || envoi || file.length || !$('porte').hidden || enLigne) return;
  try { if ((await api('version')).version !== version && !envoi && !file.length) await charger(); } catch {}
}
setInterval(rafraichir, 60000); document.addEventListener('visibilitychange', rafraichir);
addEventListener('beforeunload', (e) => { if (envoi || file.length || window.occupe) e.preventDefault(); });

// ---------- fichiers ----------
export function adresse(id, petite) {
  if (locaux.has(id)) return locaux.get(id);
  if (petite && publics.has(`photos/t/${id}.jpg`)) return `/photos/t/${id}.jpg`;
  return publics.has(`photos/${id}.jpg`) ? `/photos/${id}.jpg` : publics.has(`videos/${id}.mp4`) ? `/videos/${id}.mp4` : prives.has(id) ? `/api/gestion?f=${id}` : '';
}
const b64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = ko; r.readAsDataURL(blob); });
const morceau = async (blob) => api('morceau', { donnees: await b64(blob) });
async function vignette(file) {
  const u = URL.createObjectURL(file), i = new Image(); i.src = u; await i.decode();
  const k = Math.min(1, 540 / i.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', .78));
}
export async function envoyer(file, suivi = () => {}) {
  const M = 3e6, n = Math.ceil(file.size / M), morceaux = [];
  if (n > 9) throw erreur('Fichier trop lourd.', 'too_large');
  for (let i = 0; i < n; i++) { morceaux.push(await morceau(file.slice(i * M, (i + 1) * M))); suivi((i + 1) / n); }
  const f = await api('assembler', { morceaux, vignette: file.type === 'image/jpeg' ? await morceau(await vignette(file)) : null }), url = URL.createObjectURL(file);
  attente.set(f.id, f); locaux.set(f.id, url); return { id: f.id, url };
}

// ---------- mise en ligne ----------
const local = (s) => { enLigne = /requested|running/.test(s.status) ? s : null; col('config').sync = s; prevenir('config'); };
async function publier() {
  while (envoi || file.length) await new Promise((r) => setTimeout(r, 200));
  let r; try { r = await api('publier'); } catch (e) { enLigne = null; col('config').sync = { ...(col('config').sync || {}), status: 'done' }; prevenir('config'); throw e; }
  version = r.version; const fin = { status: 'done', doneAt: r.doneAt, count: r.count };
  if (!r.change) { local(fin); enLigne = null; return; }
  local({ ...fin, status: 'running', startedAt: Date.now(), requestedAt: Date.now() });
  (async () => {                                   // attend que le site public montre la nouvelle version (10 minutes au plus)
    for (let i = 0; i < 75; i++) {
      await new Promise((ok) => setTimeout(ok, i ? 8000 : 1500));
      try {
        const t = await (await fetch(`/data/stock.json?t=${Date.now()}`, { cache: 'no-store' })).arrayBuffer();
        if ([...new Uint8Array(await crypto.subtle.digest('SHA-256', t))].map((x) => x.toString(16).padStart(2, '0')).join('') === r.empreinte) break;
      } catch {}
    }
    local(fin); enLigne = null; charger().catch(() => {});
  })();
}

const outils = {
  db: { collection: (c) => ({ ...refCol(c), doc: (id) => (c === 'config' && id === 'sync' ? { ...refDoc(c, id), set: async (d) => local(d) } : refDoc(c, id)) }) },
  user: { canEdit: async () => true },
  assets: { upload: (f) => envoyer(f), delete: async (id) => { attente.delete(id); }, list: async () => ({ assets: [], usage: null }) },
  mcp: { callTool: async (_s, _t, a) => { if (a.text === 'SYNC') await publier(); } },
};
window.claude = { use: async (n) => { await pret; return outils[n] || null; } };
charger().catch((x) => porte(/Reconnectez/.test(x.message) ? '' : x.message));
