// Page de gestion privée (/gestion) : la page « Stock Machiavelli », hébergée sur le site, avec connexion.
// Aucun identifiant ici : ils sont dans Vercel (Settings > Environment Variables)
//   GESTION_IDENTIFIANT, GESTION_MOT_DE_PASSE (12 caractères minimum), GESTION_CLE_GITHUB
// Deux dépôts :
//   PRIVE : le stock complet (fiches masquées, supprimées, stories) et les fichiers envoyés. Doit rester privé.
//   SITE  : ce que voient les visiteurs. Il n'est modifié que par « Mettre en ligne maintenant ».
// En production on écrit sur « main » ; dans une version d'essai, sur la branche d'essai du site et sur « essai » du dépôt privé.
import { createHmac, createHash, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';

const SITE = 'infodelcoproduction-cloud/machiavelli-site', PRIVE = 'infodelcoproduction-cloud/machiavelli-gestion';
const COOKIE = '__Host-gestion';
const DUREE = 12 * 3600;                 // session de 12 heures
const HEX32 = /^[0-9a-f]{32}$/, HEX40 = /^[0-9a-f]{40}$/, ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/, COLL = ['watches', 'stories', 'config', 'xvideos'];

class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- réglages ----------
function reglages() {
  const e = process.env, user = (e.GESTION_IDENTIFIANT || '').trim(), pass = e.GESTION_MOT_DE_PASSE || '', cle = (e.GESTION_CLE_GITHUB || '').trim();
  if (!user || !pass || !cle) throw new Err(503, 'La page n’est pas encore configurée dans Vercel.');
  if (pass.length < 12) throw new Err(503, 'Le mot de passe choisi dans Vercel est trop court : 12 caractères minimum.');
  const branche = e.VERCEL_ENV === 'production' ? 'main' : e.VERCEL_GIT_COMMIT_REF;
  if (!branche || (e.VERCEL_ENV !== 'production' && branche === 'main')) throw new Err(503, 'Branche d’essai introuvable : publication bloquée par prudence.');
  return { user, pass, cle, branche, coffre: branche === 'main' ? 'main' : 'essai' };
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
async function gh(r, depot, chemin, { methode = 'GET', corps, brut, vide } = {}) {
  const rep = await fetch(`https://api.github.com/repos/${depot}/${chemin}`, { method: methode, cache: 'no-store',
    headers: { Authorization: `Bearer ${r.cle}`, Accept: brut ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'machiavelli-gestion', ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined });
  if (rep.status === 404 && vide !== undefined) return vide;
  if (rep.status === 401 || rep.status === 403) throw new Err(502, 'La clé GitHub ne marche plus (expirée ou retirée). Il faut en créer une nouvelle et la mettre dans Vercel.');
  if (rep.status === 404 && depot === PRIVE) throw new Err(503, 'Le stockage privé « machiavelli-gestion » est introuvable : vérifiez qu’il existe et que la clé GitHub y a accès.');
  if (!rep.ok) { const x = new Err(502, 'GitHub ne répond pas correctement. Réessayez dans quelques minutes.'); x.http = rep.status; throw x; }
  return brut ? Buffer.from(await rep.arrayBuffer()) : rep.json();
}
const ref = (b) => b.split('/').map(encodeURIComponent).join('/');
const tete = async (r, depot, branche) => (await gh(r, depot, `git/ref/heads/${ref(branche)}`)).object.sha;
const lireBlob = (r, depot, sha) => gh(r, depot, `git/blobs/${sha}`, { brut: true });
const creerBlob = async (r, depot, buf) => (await gh(r, depot, 'git/blobs', { methode: 'POST', corps: { content: buf.toString('base64'), encoding: 'base64' } })).sha;
async function arbreDe(r, depot, commit) {
  const t = await gh(r, depot, `git/trees/${commit}?recursive=1`);
  if (t.truncated) throw new Err(502, 'Trop de fichiers dans le stockage : publication arrêtée par prudence.');
  return { sha: t.sha, f: new Map(t.tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.sha])) };
}
// recommence sur la version la plus récente si quelqu'un d'autre a enregistré au même moment
async function enregistrer(r, depot, branche, preparer) {
  for (let essai = 0; ; essai++) {
    const h = await tete(r, depot, branche), p = await preparer(h);
    if (!p.tree.length) return { ...p, tete: h };
    const base = (await gh(r, depot, `git/commits/${h}`)).tree.sha;
    const t = await gh(r, depot, 'git/trees', { methode: 'POST', corps: { base_tree: base, tree: p.tree } });
    const c = await gh(r, depot, 'git/commits', { methode: 'POST', corps: { message: p.message, tree: t.sha, parents: [h] } });
    try { await gh(r, depot, `git/refs/heads/${ref(branche)}`, { methode: 'PATCH', corps: { sha: c.sha, force: false } }); return { ...p, tete: c.sha }; }
    catch (x) { if ((x.http === 422 || x.http === 409) && essai < 4) { await attendre(300 * (essai + 1) + Math.random() * 300); continue; } throw x; }
  }
}
const lireEtat = async (r, commit) => JSON.parse(await gh(r, PRIVE, `contents/etat.json?ref=${commit}`, { brut: true }));
const fichier = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });
const ecrit = (path, content) => ({ path, mode: '100644', type: 'blob', content });
const shaGit = (txt) => { const b = Buffer.from(txt); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };

// ---------- ce qui part sur le site public ----------
const texte = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max);
const videosDe = (x) => (Array.isArray(x.videos) && x.videos.length ? x.videos : x.video ? [x.video] : []);
export function listePublique(watches) {
  return Object.entries(watches).filter(([, x]) => !x.deleted && !x.hidden).map(([id, x]) => {
    const w = { id, brand: texte(x.brand, 80), model: texte(x.model, 160), ref: texte(x.ref, 80) };
    if (x.dia) w.dia = texte(x.dia, 30);
    w.price = Number.isFinite(x.price) ? x.price : null;
    w.year = texte(x.year, 60) || 'Non communiquée'; w.set = texte(x.set, 60) || 'Non communiqué'; w.cond = texte(x.cond, 60) || 'Non communiqué'; w.info = texte(x.info, 5000);
    w.photos = (Array.isArray(x.photos) ? x.photos : []).filter((p) => HEX32.test(p)); w.added = Number(x.added) || 0;
    const v = videosDe(x).filter((y) => y.status === 'done' && HEX32.test(y.web) && HEX32.test(y.poster)).map((y) => ({ web: y.web, poster: y.poster }));
    if (v.length) w.videos = v;
    return w;
  }).sort((a, b) => b.added - a.added);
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


// ---------- actions ----------
const actions = {
  async etat(r) {
    const h = await tete(r, PRIVE, r.coffre), [etat, coffre, site] = await Promise.all([lireEtat(r, h), arbreDe(r, PRIVE, h), tete(r, SITE, r.branche).then((c) => arbreDe(r, SITE, c))]);
    return { version: h, etat, publics: [...site.f.keys()].filter((p) => /^(photos|videos)\//.test(p)), prives: [...coffre.f.keys()].filter((p) => p.startsWith('f/')).map((p) => p.slice(2)), essai: r.branche !== 'main' };
  },
  async version(r) { return { version: await tete(r, PRIVE, r.coffre) }; },
  // un morceau de fichier (3 Mo au plus) ; rien n'est enregistré tant qu'une fiche ne l'utilise pas
  async morceau(r, c) {
    const b = Buffer.from(String(c.donnees || ''), 'base64');
    if (!b.length || b.length > 3.2e6) throw new Err(400, 'Fichier illisible.');
    const sha = await creerBlob(r, PRIVE, b); return { sha, sceau: signer(r, `morceau:${sha}`) };
  },
  async assembler(r, c) {
    const m = Array.isArray(c.morceaux) ? c.morceaux : [];
    if (!m.length || m.length > 9 || m.some((x) => !HEX40.test(x?.sha) || !pareil(x.sceau, signer(r, `morceau:${x.sha}`)))) throw new Err(400, 'Fichier incomplet : recommencez.');
    const b = m.length > 1 ? Buffer.concat(await Promise.all(m.map((x) => lireBlob(r, PRIVE, x.sha)))) : null;
    const debut = b || await lireBlob(r, PRIVE, m[0].sha), jpg = debut[0] === 0xff && debut[1] === 0xd8 && debut[2] === 0xff, mp4 = debut.subarray(4, 8).toString('latin1') === 'ftyp';
    if (!jpg && !mp4) throw new Err(400, 'Format non accepté.');
    const sha = b ? await creerBlob(r, PRIVE, b) : m[0].sha, id = randomBytes(16).toString('hex'), vignette = HEX40.test(c.vignette?.sha) && pareil(c.vignette.sceau, signer(r, `morceau:${c.vignette.sha}`)) ? c.vignette.sha : '';
    return { id, sha, vignette, sceau: signer(r, `fichier:${id}:${sha}:${vignette}`) };
  },
  async ecrire(r, c) {
    const ops = Array.isArray(c.ops) ? c.ops : [], fichiers = Array.isArray(c.fichiers) ? c.fichiers : [];
    if (!ops.length || ops.length > 300 || fichiers.length > 100) throw new Err(400, 'Rien à enregistrer.');
    for (const o of ops) if (!o || !COLL.includes(o.c) || !ID.test(o.id || '') || !['set', 'update', 'delete'].includes(o.op) || (o.op !== 'delete' && (!o.data || typeof o.data !== 'object' || Array.isArray(o.data) || JSON.stringify(o.data).length > 1e5))) throw new Err(400, 'Enregistrement illisible.');
    const tree = [];
    for (const f of fichiers) {
      if (!f || !HEX32.test(f.id) || !HEX40.test(f.sha) || !pareil(f.sceau, signer(r, `fichier:${f.id}:${f.sha}:${f.vignette || ''}`))) throw new Err(400, 'Un fichier n’est plus valable : ajoutez-le à nouveau.');
      tree.push(fichier(`f/${f.id}`, f.sha)); if (f.vignette) tree.push(fichier(`t/${f.id}`, f.vignette));
    }
    const res = await enregistrer(r, PRIVE, r.coffre, async (h) => {
      const etat = await lireEtat(r, h);
      for (const o of ops) {
        const col = (etat[o.c] ||= {}), la = Object.hasOwn(col, o.id);
        if (o.op === 'delete') delete col[o.id];
        else if (o.op === 'set') col[o.id] = o.data;
        else if (la) Object.assign(col[o.id], o.data);
        else throw new Err(409, 'Cette fiche n’existe plus. Rechargez la page.');
      }
      return { tree: [...tree, ecrit('etat.json', JSON.stringify(etat))], message: `Stock : ${[...new Set(ops.map((o) => `${o.op} ${o.c}/${o.id}`))].slice(0, 4).join(', ')}` };
    });
    return { version: res.tete };
  },
  async publier(r) {
    const hp = await tete(r, PRIVE, r.coffre), [etat, coffre] = await Promise.all([lireEtat(r, hp), arbreDe(r, PRIVE, hp)]);
    const liste = listePublique(etat.watches), json = JSON.stringify(liste), copies = new Map();
    const res = await enregistrer(r, SITE, r.branche, async (h) => {
      const [site, conf] = await Promise.all([arbreDe(r, SITE, h), gh(r, SITE, `contents/data/site.json?ref=${h}`, { brut: true })]), base = JSON.parse(conf).base.replace(/\/+$/, '') + '/', tree = [];
      const mettre = (path, txt) => { if (site.f.get(path) !== shaGit(txt)) tree.push(ecrit(path, txt)); };
      const besoin = [];                 // fichiers à copier du stockage privé vers le site
      for (const w of liste) {
        const nom = `${w.brand} ${w.model}`;
        for (const p of w.photos) besoin.push([`photos/${p}.jpg`, `f/${p}`, nom, true]);
        for (const v of w.videos || []) besoin.push([`videos/${v.web}.mp4`, `f/${v.web}`, nom, true], [`photos/${v.poster}.jpg`, `f/${v.poster}`, nom, true]);
        for (const p of [w.photos[0], w.videos?.[0].poster]) if (p) besoin.push([`photos/t/${p}.jpg`, `t/${p}`, nom, false]);
        mettre(`m/${w.id}.html`, pagePartage(w, base));
      }
      for (const [dest, src, nom, requis] of new Map(besoin.map((x) => [x[0], x])).values()) {
        if (site.f.has(dest)) continue;
        const sha = coffre.f.get(src) || (requis ? null : coffre.f.get(src.replace('t/', 'f/')) || site.f.get(dest.replace('photos/t/', 'photos/')));
        if (!sha) throw new Err(409, `Il manque un fichier (photo ou vidéo) pour ${nom}. Ouvrez sa fiche, remettez-le, puis réessayez.`);
        if (![...site.f.values()].includes(sha) && !copies.has(sha)) copies.set(sha, await creerBlob(r, SITE, await lireBlob(r, PRIVE, sha)));
        tree.push(fichier(dest, sha));
      }
      mettre('data/stock.json', json);
      // ménage : on ne retire que ce qu'aucune fiche n'utilise plus (masquées et récemment supprimées comprises)
      const utiles = new Set(JSON.stringify(etat).match(/[0-9a-f]{32}/g)), ids = new Set(liste.map((w) => w.id));
      for (const path of site.f.keys()) {
        const m = path.match(/^(?:photos\/(?:t\/)?|videos\/)([0-9a-f]{32})\.(?:jpg|mp4)$/), n = path.match(/^m\/([\w-]+)\.html$/);
        if ((m && !utiles.has(m[1])) || (n && !ids.has(n[1]))) tree.push(fichier(path, null));
      }
      return { tree, message: 'Mise à jour du stock (page de gestion)' };
    });
    const fait = { status: 'done', doneAt: Date.now(), count: liste.length };
    const v = await actions.ecrire(r, { ops: [{ c: 'config', id: 'sync', op: 'set', data: fait }] });
    return { ...fait, version: v.version, change: res.tree.length > 0, empreinte: createHash('sha256').update(json).digest('hex') };
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Content-Type-Options', 'nosniff');
  const rendre = (code, x) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(x)); };
  try {
    if (req.method === 'GET') {                 // photo ou vidéo privée, seulement pour une personne connectée
      const r = reglages(), id = new URL(req.url, 'http://x').searchParams.get('f') || '';
      if (!connecte(req, r)) throw new Err(401, 'Connectez-vous.');
      if (!HEX32.test(id)) throw new Err(400, 'Fichier inconnu.');
      const b = await gh(r, PRIVE, `contents/f/${id}?ref=${r.coffre}`, { brut: true, vide: null });
      if (!b) throw new Err(404, 'Fichier introuvable.');
      if (b.length > 4.2e6) throw new Err(413, 'Visible après la mise en ligne.');
      res.setHeader('Content-Type', b[0] === 0xff ? 'image/jpeg' : 'video/mp4'); res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      return res.end(b);
    }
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
