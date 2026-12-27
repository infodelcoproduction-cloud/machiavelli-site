// Page de gestion privée (/gestion) : connexion, lecture du stock, envoi de photos et publication.
// Aucun identifiant ici : ils sont dans Vercel (Settings > Environment Variables)
//   GESTION_IDENTIFIANT, GESTION_MOT_DE_PASSE (12 caractères minimum), GESTION_CLE_GITHUB
// En production on écrit sur « main ». Dans une version d'essai, uniquement sur la branche d'essai.
import { createHmac, createHash, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';

const DEPOT = 'infodelcoproduction-cloud/machiavelli-site';
const COOKIE = '__Host-gestion';
const DUREE = 12 * 3600;                 // session de 12 heures
const HEX32 = /^[0-9a-f]{32}$/, HEX40 = /^[0-9a-f]{40}$/, ID = /^[A-Za-z0-9_-]{1,40}$/;
const ETATS = ['Neuve', 'Comme neuve', 'Très bon état', 'Bon état', 'État d’usage', 'Non communiqué'];
const COFFRETS = ['Full set (boîte et papiers)', 'Boîte seulement', 'Papiers seulement', 'Montre seule', 'Non communiqué'];

class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- réglages ----------
function reglages() {
  const e = process.env, user = (e.GESTION_IDENTIFIANT || '').trim(), pass = e.GESTION_MOT_DE_PASSE || '', cle = (e.GESTION_CLE_GITHUB || '').trim();
  if (!user || !pass || !cle) throw new Err(503, 'La page n’est pas encore configurée dans Vercel.');
  if (pass.length < 12) throw new Err(503, 'Le mot de passe choisi dans Vercel est trop court : 12 caractères minimum.');
  const branche = e.VERCEL_ENV === 'production' ? 'main' : e.VERCEL_GIT_COMMIT_REF;
  if (!branche || (e.VERCEL_ENV !== 'production' && branche === 'main')) throw new Err(503, 'Branche d’essai introuvable : publication bloquée par prudence.');
  return { user, pass, cle, branche };
}
let memo = null;
function cleSession(r) {                  // changer le mot de passe déconnecte tout le monde
  const k = createHash('sha256').update(JSON.stringify([r.user, r.pass, r.cle])).digest('hex');
  if (!memo || memo.k !== k) memo = { k, v: scryptSync(r.pass, 'gestion:' + r.cle, 32) };
  return memo.v;
}
const signer = (r, txt) => createHmac('sha256', cleSession(r)).update(txt).digest('base64url');
const pareil = (a, b) => { const h = (x) => createHash('sha256').update(String(x)).digest(); return timingSafeEqual(h(a), h(b)); };

// ---------- session ----------
function ouvrir(r) { const p = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + DUREE, n: randomBytes(8).toString('hex') })).toString('base64url'); return p + '.' + signer(r, 'session:' + p); }
function connecte(req, r) {
  const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  const [p, s] = m ? m.slice(COOKIE.length + 1).split('.') : [];
  if (!p || !s || !pareil(s, signer(r, 'session:' + p))) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url')).exp > Date.now() / 1000; } catch { return false; }
}
const poserCookie = (res, v, age) => res.setHeader('Set-Cookie', `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`);

// freine les essais répétés (en plus d'un mot de passe long)
const essais = new Map();
function freiner(ip) {
  const t = Date.now(), v = (essais.get(ip) || []).filter((x) => t - x < 15 * 60e3);
  if (essais.size > 5000) essais.clear();
  essais.set(ip, v);
  if (v.length >= 8) throw new Err(429, 'Trop d’essais. Réessayez dans 15 minutes.');
  return v;
}

// ---------- GitHub ----------
async function gh(r, chemin, { methode = 'GET', corps, brut, vide } = {}) {
  const rep = await fetch(`https://api.github.com/repos/${DEPOT}/${chemin}`, { method: methode, cache: 'no-store',
    headers: { Authorization: `Bearer ${r.cle}`, Accept: brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'machiavelli-gestion', ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined });
  if (rep.status === 404 && vide !== undefined) return vide;
  if (rep.status === 401 || rep.status === 403) throw new Err(502, 'La clé GitHub ne marche plus (expirée ou retirée). Il faut en créer une nouvelle et la mettre dans Vercel.');
  if (!rep.ok) { const x = new Err(502, 'GitHub ne répond pas correctement. Réessayez dans quelques minutes.'); x.http = rep.status; throw x; }
  return brut ? rep.text() : rep.json();
}
async function lire(r) {
  const tete = (await gh(r, `git/ref/heads/${r.branche.split('/').map(encodeURIComponent).join('/')}`)).object.sha;
  const [stock, gestion, site, pages] = await Promise.all([
    gh(r, `contents/data/stock.json?ref=${tete}`, { brut: true }).then(JSON.parse),
    gh(r, `contents/data/gestion.json?ref=${tete}`, { brut: true, vide: '{}' }).then(JSON.parse),
    gh(r, `contents/data/site.json?ref=${tete}`, { brut: true }).then(JSON.parse),
    gh(r, `contents/m?ref=${tete}`, { vide: [] }),
  ]);
  if (!Array.isArray(stock)) throw new Err(502, 'La liste des montres est illisible.');
  return { tete, stock, retirees: gestion.retirees || [], changements: gestion.changements || [], base: site.base.replace(/\/+$/, '') + '/', pages: new Set(pages.map((p) => p.name)) };
}

// ---------- fiches ----------
const texte = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
function fiche(x, avant) {
  const w = { id: avant.id, brand: texte(x.brand, 60), model: texte(x.model, 120), ref: texte(x.ref, 60) }, dia = texte(x.dia, 20);
  if (!w.brand || !w.model) throw new Err(400, 'Il manque la marque ou le modèle.');
  if (dia) w.dia = dia;
  if (x.price !== null && !(Number.isInteger(x.price) && x.price > 0 && x.price < 1e8)) throw new Err(400, `Prix incorrect pour ${w.brand} ${w.model}.`);
  w.price = x.price;
  w.year = texte(x.year, 40) || 'Non communiquée';
  w.set = COFFRETS.includes(x.set) ? x.set : avant.set || 'Non communiqué';
  w.cond = ETATS.includes(x.cond) ? x.cond : avant.cond || 'Non communiqué';
  w.info = texte(x.info, 3000);
  if (!Array.isArray(x.photos) || x.photos.length > 20 || x.photos.some((p) => !HEX32.test(p))) throw new Err(400, 'Photos incorrectes.');
  w.photos = [...new Set(x.photos)];
  w.added = avant.added;
  if (avant.videos && avant.videos.length) w.videos = avant.videos;
  return w;
}
// identique à scripts/gen_share.py : la petite page d'aperçu WhatsApp / Instagram de chaque montre
const e = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
export function pagePartage(w, base) {
  const titre = `${w.brand || ''} ${w.model || ''}`.trim(), prix = w.price === null || w.price === undefined ? 'Réservée' : '€ ' + String(w.price).replace(/\B(?=(\d{3})+$)/g, '.') + ' TTC';
  const desc = [w.ref ? 'Réf. ' + w.ref : '', w.year !== 'Non communiquée' ? w.year : '', w.set !== 'Non communiqué' ? w.set : '', w.cond !== 'Non communiqué' ? w.cond : '', prix].filter(Boolean).join(' · ');
  const img = w.photos && w.photos.length ? `${base}photos/${w.photos[0]}.jpg` : `${base}img/og.jpg`, url = `${base}m/${w.id}.html`, but = `../#montre-${w.id}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(titre)} — Machiavelli Watches</title><meta name="description" content="${e(desc)}"><meta name="robots" content="noindex,follow">
<meta property="og:type" content="product"><meta property="og:site_name" content="Machiavelli Watches"><meta property="og:locale" content="fr_BE">
<meta property="og:title" content="${e(titre)} — ${e(prix)}"><meta property="og:description" content="${e(desc)}"><meta property="og:image" content="${e(img)}"><meta property="og:url" content="${e(url)}">
<meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${e(base)}#montre-${e(w.id)}"><link rel="icon" type="image/png" href="../img/favicon.png">
<meta http-equiv="refresh" content="0; url=${e(but)}"><script>location.replace(${JSON.stringify(but)})</script></head>
<body style="margin:0;background:#2e2c2a;color:#f4efe8;font-family:Georgia,serif;display:grid;place-items:center;min-height:100vh"><a href="${e(but)}" style="color:#f4efe8">${e(titre)} — Machiavelli Watches</a></body></html>
`;
}

// applique les modifications à la dernière version du site (jamais à une copie ancienne)
function appliquer(r, etat, ops, maintenant) {
  const stock = new Map(etat.stock.map((w) => [w.id, w])), retirees = new Map(etat.retirees.map((w) => [w.id, w]));
  const chg = new Map(etat.changements.map((c) => [c.id, c])), connues = new Set(), arbre = [], noms = [], touchees = new Set();
  for (const w of [...etat.stock, ...etat.retirees]) for (const p of w.photos || []) connues.add(p);
  ops.forEach((o, i) => {
    if (!o || !ID.test(o.id || '')) throw new Err(400, 'Modification illisible.');
    const at = maintenant + i, la = stock.get(o.id), ex = retirees.get(o.id);
    if (o.type === 'retirer') {
      if (!la) return;                    // déjà retirée entre-temps
      stock.delete(o.id); retirees.set(o.id, { ...la, retireLe: at }); chg.set(o.id, { id: o.id, type: 'retirer', at });
      noms.push(`retrait ${la.brand} ${la.model}`);
    } else if (o.type === 'remettre') {
      if (!ex) return;
      const { retireLe, ...w } = ex; retirees.delete(o.id); stock.set(o.id, w); chg.set(o.id, { id: o.id, type: 'enregistrer', at, watch: w });
      noms.push(`remise en ligne ${w.brand} ${w.model}`);
    } else if (o.type === 'enregistrer') {
      if (!la && ex) throw new Err(409, `${ex.brand} ${ex.model} a été retirée entre-temps. Rechargez la page.`);
      if (!la && !o.nouvelle) throw new Err(409, 'Une montre modifiée n’est plus sur le site. Rechargez la page.');
      for (const p of Array.isArray(o.nouvellesPhotos) ? o.nouvellesPhotos : []) {
        if (!p || !HEX32.test(p.id) || !HEX40.test(p.grande) || !HEX40.test(p.petite) || !pareil(p.sceau, signer(r, `photo:${p.id}:${p.grande}:${p.petite}`))) throw new Err(400, 'Une photo n’est plus valable : ajoutez-la à nouveau.');
        if (!(o.watch?.photos || []).includes(p.id) || connues.has(p.id)) continue;
        connues.add(p.id);
        for (const [path, sha] of [[`photos/${p.id}.jpg`, p.grande], [`photos/t/${p.id}.jpg`, p.petite]]) arbre.push({ path, mode: '100644', type: 'blob', sha });
      }
      const w = fiche(o.watch || {}, la || { id: o.id, added: at });
      if (w.photos.some((p) => !connues.has(p))) throw new Err(400, 'Une photo est introuvable : ajoutez-la à nouveau.');
      stock.set(o.id, w); chg.set(o.id, { id: o.id, type: 'enregistrer', at, watch: w });
      noms.push(`${la ? 'modification' : 'ajout'} ${w.brand} ${w.model}`);
    } else throw new Err(400, 'Modification inconnue.');
    touchees.add(o.id);
  });
  if (!noms.length) return null;
  const liste = [...stock.values()].sort((a, b) => (b.added || 0) - (a.added || 0)), json = JSON.stringify(liste);
  const mettre = (path, content) => arbre.push({ path, mode: '100644', type: 'blob', content });
  mettre('data/stock.json', json);
  mettre('data/gestion.json', JSON.stringify({ retirees: [...retirees.values()].sort((a, b) => b.retireLe - a.retireLe).slice(0, 200), changements: [...chg.values()] }));
  for (const id of touchees) {
    if (stock.has(id)) mettre(`m/${id}.html`, pagePartage(stock.get(id), etat.base));
    else if (etat.pages.has(`${id}.html`)) arbre.push({ path: `m/${id}.html`, mode: '100644', type: 'blob', sha: null });
  }
  return { arbre, json, message: `Page de gestion : ${noms.length > 3 ? `${noms.length} modifications` : noms.join(', ')}`.slice(0, 200) };
}

// ---------- actions ----------
const actions = {
  async stock(r) { const s = await lire(r); return { stock: s.stock, retirees: s.retirees, essai: r.branche !== 'main' }; },
  async photo(r, c) {
    const lireImg = (v, max) => { const b = Buffer.from(String(v || ''), 'base64'); if (b.length < 500 || b.length > max || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new Err(400, 'Cette photo n’a pas pu être lue.'); return b.toString('base64'); };
    const [g, p] = [lireImg(c.grande, 2.2e6), lireImg(c.petite, 6e5)];
    const [grande, petite] = (await Promise.all([g, p].map((content) => gh(r, 'git/blobs', { methode: 'POST', corps: { content, encoding: 'base64' } })))).map((x) => x.sha);
    const id = randomBytes(16).toString('hex');
    return { id, grande, petite, sceau: signer(r, `photo:${id}:${grande}:${petite}`) };
  },
  async publier(r, c) {
    if (!Array.isArray(c.modifications) || !c.modifications.length || c.modifications.length > 100) throw new Err(400, 'Rien à publier.');
    for (let essai = 0; ; essai++) {
      const etat = await lire(r), res = appliquer(r, etat, c.modifications, Date.now());
      if (!res) return { rien: true };
      const parent = await gh(r, `git/commits/${etat.tete}`);
      const arbre = await gh(r, 'git/trees', { methode: 'POST', corps: { base_tree: parent.tree.sha, tree: res.arbre } });
      const commit = await gh(r, 'git/commits', { methode: 'POST', corps: { message: res.message, tree: arbre.sha, parents: [etat.tete] } });
      try { await gh(r, `git/refs/heads/${r.branche.split('/').map(encodeURIComponent).join('/')}`, { methode: 'PATCH', corps: { sha: commit.sha, force: false } }); }
      catch (x) { if ((x.http === 422 || x.http === 409) && essai < 3) { await attendre(400 * (essai + 1)); continue; } throw x; }   // le site a changé pendant ce temps : on recommence sur la version à jour
      return { ok: true, empreinte: createHash('sha256').update(res.json).digest('hex') };
    }
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Content-Type-Options', 'nosniff');
  const rendre = (code, x) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(x)); };
  try {
    if (req.method !== 'POST') throw new Err(405, 'Méthode refusée.');
    // la demande doit venir de la page elle-même
    let hote = ''; try { hote = new URL(req.headers.origin || '').host; } catch {}
    if (!hote || hote !== (req.headers['x-forwarded-host'] || req.headers.host) || !/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Err(403, 'Demande refusée.');
    const c = req.body && typeof req.body === 'object' ? req.body : {}, r = reglages();
    if (c.action === 'connexion') {
      const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '?').split(',')[0].trim(), v = freiner(ip);
      const bon = pareil(String(c.identifiant || '').trim().toLowerCase(), r.user.toLowerCase()) & pareil(c.motdepasse || '', r.pass);
      if (!bon) { v.push(Date.now()); await attendre(700); throw new Err(401, 'Identifiant ou mot de passe incorrect.'); }
      essais.delete(ip); poserCookie(res, ouvrir(r), DUREE); return rendre(200, { ok: true });
    }
    if (c.action === 'deconnexion') { poserCookie(res, '', 0); return rendre(200, { ok: true }); }
    if (!connecte(req, r)) throw new Err(401, 'Connectez-vous.');
    if (!Object.hasOwn(actions, c.action)) throw new Err(400, 'Action inconnue.');
    return rendre(200, await actions[c.action](r, c));
  } catch (x) {
    if (!(x instanceof Err)) console.error(x);
    return rendre(x instanceof Err ? x.code : 500, { erreur: x instanceof Err ? x.message : 'Une erreur est survenue. Réessayez.' });
  }
}
