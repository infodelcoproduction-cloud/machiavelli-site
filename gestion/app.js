import { guessDia, decodeImage, toJpeg, cropDial } from '/gestion/montre.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (n) => '€ ' + String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const ETATS = ['Neuve', 'Comme neuve', 'Très bon état', 'Bon état', 'État d’usage', 'Non communiqué'];
const COFFRETS = ['Full set (boîte et papiers)', 'Boîte seulement', 'Papiers seulement', 'Montre seule', 'Non communiqué'];
const NC = /^Non communiquée?$/;
const pl = (n, un, des) => `${n} ${n > 1 ? des : un}`;

let STOCK = [], RETIREES = [], FILE = new Map(), brouillon = null, envois = 0, enPublication = false, info = '';
const apercus = new Map();                       // photos pas encore visibles sur le site
const GARDE = 'gestion-en-attente';

// ---------- échanges avec le serveur ----------
async function api(action, x = {}) {
  let r, d = {};
  try { r = await fetch('/api/gestion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...x }) }); }
  catch { throw new Error('Pas de connexion internet. Réessayez.'); }
  try { d = await r.json(); } catch {}
  if (r.status === 401 && action !== 'connexion') { montrerPorte('Votre session est terminée. Reconnectez-vous : vos changements sont gardés.'); throw new Error('Reconnectez-vous.'); }
  if (!r.ok) throw new Error(d.erreur || 'Une erreur est survenue. Réessayez.');
  return d;
}
function montrerPorte(msg = '') {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  $('espace').hidden = true; $('porte').hidden = false; $('cx-err').textContent = msg;
}
$('connexion').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements, b = e.target.querySelector('button'); b.disabled = true; $('cx-err').textContent = '';
  try { await api('connexion', { identifiant: f.identifiant.value, motdepasse: f.motdepasse.value }); f.motdepasse.value = ''; await charger(); }
  catch (x) { $('cx-err').textContent = x.message; }
  finally { b.disabled = false; }
});
$('sortir').addEventListener('click', async () => {
  if (FILE.size && !confirm('Des changements ne sont pas encore publiés. Ils resteront enregistrés sur cet appareil. Se déconnecter ?')) return;
  try { await api('deconnexion'); montrerPorte(); } catch (x) { $('etat').textContent = x.message; }
});

// ---------- changements en attente, gardés sur l'appareil ----------
function garder() {
  try { FILE.size ? localStorage.setItem(GARDE, JSON.stringify([...FILE.values()])) : localStorage.removeItem(GARDE); } catch {}
}
function reprendre() {
  try { for (const o of JSON.parse(localStorage.getItem(GARDE) || '[]')) { FILE.set(o.id, o); for (const p of o.nouvellesPhotos || []) apercus.set(p.id, p.apercu); } } catch {}
}
async function charger() {
  const d = await api('stock');
  STOCK = d.stock; RETIREES = d.retirees; $('essai').hidden = !d.essai;
  const la = new Set(STOCK.map((w) => w.id)), ex = new Set(RETIREES.map((w) => w.id));
  for (const [id, o] of FILE) if ((o.type === 'retirer' && !la.has(id)) || (o.type === 'remettre' && !ex.has(id)) || (o.type === 'enregistrer' && !o.nouvelle && !la.has(id))) FILE.delete(id);
  garder(); $('porte').hidden = true; $('espace').hidden = false; peindre();
}

// ---------- affichage ----------
const adresse = (id) => apercus.get(id) || `/photos/t/${id}.jpg`;
document.addEventListener('error', (e) => {      // seules les premières photos ont une vignette
  const i = e.target; if (i.tagName !== 'IMG' || !i.src.includes('/photos/t/')) return; i.src = i.src.replace('/photos/t/', '/photos/');
}, true);
function vue() {                                  // le stock tel qu'il sera après publication
  const l = STOCK.map((w) => { const o = FILE.get(w.id); return o ? (o.type === 'enregistrer' ? { ...w, ...o.watch, note: 'Modifiée' } : { ...w, part: true, note: 'Sera retirée' }) : w; });
  for (const o of FILE.values()) if (o.nouvelle) l.push({ ...o.watch, id: o.id, added: o.cree, note: 'Nouvelle' });
    else if (o.type === 'remettre') { const w = RETIREES.find((x) => x.id === o.id); if (w) l.push({ ...w, note: 'Sera remise en ligne' }); }
  return l;
}
const pv = (w) => (w.price === null ? -1 : w.price);
const TRIS = { new: (a, b) => b.added - a.added, old: (a, b) => a.added - b.added, pdesc: (a, b) => pv(b) - pv(a), pasc: (a, b) => pv(a) - pv(b), brand: (a, b) => (a.brand + ' ' + a.model).localeCompare(b.brand + ' ' + b.model, 'fr') };
const carte = (w, boutons) => `<article class="m${w.part ? ' part' : ''}"><div class="im">${w.photos?.length ? `<img src="${esc(adresse(w.photos[0]))}" alt="" loading="lazy">` : '<span class="sans">Sans photo</span>'}${w.note ? `<span class="tag">${w.note}</span>` : ''}</div><h2>${esc(w.brand)} ${esc(w.model)}</h2><p class="sub">${esc([w.ref, NC.test(w.year) ? '' : w.year].filter(Boolean).join(' · ') || 'Sans référence')}</p><p class="prix">${w.price === null ? 'Réservée' : euro(w.price)}</p><div class="act">${boutons}</div></article>`;
const bt = (a, id, t, nom) => `<button class="lien" type="button" data-a="${a}" data-id="${esc(id)}" aria-label="${esc(t + ' : ' + nom)}">${t}</button>`;
function peindre() {
  const t = $('q').value.trim().toLowerCase(), tout = vue();
  const l = tout.filter((w) => !t || `${w.brand} ${w.model} ${w.ref}`.toLowerCase().includes(t)).sort(TRIS[$('tri').value]);
  $('liste').innerHTML = l.map((w) => { const n = w.brand + ' ' + w.model, f = FILE.get(w.id);
    return carte(w, w.part || f?.type === 'remettre' ? bt('annuler', w.id, 'Annuler', n) : bt('modifier', w.id, 'Modifier', n) + bt('retirer', w.id, 'Retirer du site', n)); }).join('') || `<p class="vide">${t ? 'Aucune montre ne correspond à cette recherche.' : 'Aucune montre sur le site. Ajoutez la première.'}</p>`;
  const r = RETIREES.filter((w) => !FILE.has(w.id));
  $('retirees').hidden = !r.length; $('ret-n').textContent = `(${r.length})`;
  $('ret-liste').innerHTML = r.map((w) => carte(w, bt('remettre', w.id, 'Remettre en ligne', w.brand + ' ' + w.model))).join('');
  $('etat').textContent = info || `${pl(STOCK.length, 'montre', 'montres')} sur le site`;
  $('marques').innerHTML = [...new Set(tout.map((w) => w.brand))].sort().map((b) => `<option value="${esc(b)}">`).join('');
  $('publier').hidden = !FILE.size; $('pub-txt').textContent = `${pl(FILE.size, 'changement', 'changements')} à publier`; $('pub-btn').disabled = enPublication;
}
$('q').addEventListener('input', peindre); $('tri').addEventListener('change', peindre);
$('ajouter').addEventListener('click', () => ouvrir(null));
$('espace').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return; const { a, id } = b.dataset;
  if (a === 'modifier') return ouvrir(vue().find((w) => w.id === id));
  if (a === 'retirer') { FILE.get(id)?.nouvelle ? confirm('Cette montre n’est pas encore sur le site. Abandonner cette fiche ?') && FILE.delete(id) : FILE.set(id, { id, type: 'retirer' }); }
  if (a === 'remettre') FILE.set(id, { id, type: 'remettre' });
  if (a === 'annuler') FILE.delete(id);
  garder(); peindre();
});

// ---------- fiche ----------
const F = $('form').elements;
F.cond.innerHTML = ETATS.map((x) => `<option>${x}</option>`).join(''); F.set.innerHTML = COFFRETS.map((x) => `<option>${x}</option>`).join('');
const instantane = () => JSON.stringify([...['brand', 'model', 'ref', 'dia', 'year', 'cond', 'set', 'price', 'info'].map((k) => F[k].value), F.reserved.checked, brouillon.photos]);
function ouvrir(w) {
  brouillon = { id: w ? w.id : null, photos: w ? [...(w.photos || [])] : [], nouvelles: [] };
  $('fiche-t').textContent = w ? `${w.brand} ${w.model}` : 'Nouvelle montre'; $('f-err').textContent = '';
  for (const k of ['brand', 'model', 'ref', 'dia', 'info']) F[k].value = w?.[k] || '';
  F.year.value = w && !NC.test(w.year) ? w.year : ''; F.cond.value = w ? w.cond : 'Très bon état'; F.set.value = w ? w.set : COFFRETS[0];
  F.price.value = w && w.price !== null ? w.price : ''; F.reserved.checked = !!w && w.price === null;
  vignettes(); brouillon.depart = instantane(); $('fiche').showModal(); $('fiche').scrollTop = 0;
}
function vignettes() {
  const p = brouillon.photos;
  $('vign').innerHTML = p.map((id, i) => `<div class="v"><img src="${esc(adresse(id))}" alt="Photo ${i + 1}"><div class="bt"><button type="button" data-p="g" data-i="${i}" aria-label="Avancer la photo ${i + 1}"${i ? '' : ' disabled'}>←</button><button type="button" data-p="x" data-i="${i}" aria-label="Enlever la photo ${i + 1}">×</button></div></div>`).join('') + '<div class="v"><div class="att">Envoi…</div></div>'.repeat(envois);
  $('garder').disabled = envois > 0;
}
$('vign').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]'); if (!b) return; const i = +b.dataset.i, p = brouillon.photos;
  if (b.dataset.p === 'x') p.splice(i, 1); else if (i) [p[i - 1], p[i]] = [p[i], p[i - 1]];
  vignettes();
});
const b64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(blob); });
async function reduire(file, max, q) {
  const s = await decodeImage(file), w = s.naturalWidth || s.width, h = s.naturalHeight || s.height, k = Math.min(1, max / w), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(s, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error())), 'image/jpeg', q));
}
$('fichiers').addEventListener('change', async (e) => {
  const fs = [...e.target.files], b = brouillon; e.target.value = ''; $('f-err').textContent = '';
  if (b.photos.length + fs.length > 20) { $('f-err').textContent = '20 photos maximum par montre.'; return; }
  envois += fs.length; vignettes();
  for (const f of fs) {
    try {
      let grande, petite;
      try { const c = await cropDial(await toJpeg(f)); grande = await b64(await reduire(c, 1080, .88)); petite = await b64(await reduire(c, 540, .78)); }
      catch { throw new Error(`« ${f.name} » n’a pas pu être lue. Essayez une photo JPG.`); }
      const r = await api('photo', { grande: grande.split(',')[1], petite: petite.split(',')[1] });
      apercus.set(r.id, petite); b.photos.push(r.id); b.nouvelles.push({ ...r, apercu: petite });
    } catch (x) { $('f-err').textContent = x.message; }
    envois--; if (brouillon === b) vignettes();
  }
});
function fermerFiche() { if (instantane() !== brouillon.depart && !confirm('Abandonner ce que vous avez rempli ?')) return; $('fiche').close(); }
$('fiche').addEventListener('cancel', (e) => { e.preventDefault(); fermerFiche(); });
$('form').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });   // évite une validation involontaire
document.querySelectorAll('[data-fermer]').forEach((b) => b.addEventListener('click', () => (b.closest('dialog').id === 'fiche' ? fermerFiche() : b.closest('dialog').close())));
$('form').addEventListener('submit', (e) => {
  e.preventDefault(); if (envois) return;
  const v = (k) => F[k].value.trim(), refuser = (m, k) => { $('f-err').textContent = m; F[k].focus(); };
  if (!v('brand')) return refuser('Indiquez la marque.', 'brand');
  if (!v('model')) return refuser('Indiquez le modèle.', 'model');
  // « 13.900 », « 13 900 € » et « 13900,00 » donnent tous 13900
  const chiffres = v('price').replace(/[\s€]/g, '').replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''), prix = /^\d+$/.test(chiffres) ? +chiffres : 0;
  if (!F.reserved.checked && !(prix > 0 && prix < 1e8)) return refuser('Indiquez le prix en euros, ou cochez « Réservée ».', 'price');
  const modele = v('model').replace(/\s*\b(2[4-9]|3\d|4\d|50)\b\s*/, ' ').replace(/\s+/g, ' ').trim() || v('model'), d = v('dia');
  const watch = { brand: v('brand'), model: modele, ref: v('ref'), dia: d ? (/^\d+([.,]\d+)?\s*(mm)?$/i.test(d) ? d.replace(/\s*mm$/i, '').replace('.', ',') + ' mm' : d) : guessDia(v('brand'), v('model'), v('ref')),
    price: F.reserved.checked ? null : prix, year: v('year'), set: F.set.value, cond: F.cond.value, info: v('info'), photos: brouillon.photos };
  if (brouillon.id && instantane() === brouillon.depart) return $('fiche').close();
  const id = brouillon.id || 'w' + Date.now().toString(36), avant = FILE.get(id);
  FILE.set(id, { id, type: 'enregistrer', nouvelle: !brouillon.id || !!avant?.nouvelle, cree: avant?.cree || Date.now(), watch, nouvellesPhotos: [...(avant?.nouvellesPhotos || []), ...brouillon.nouvelles].filter((p) => watch.photos.includes(p.id)) });
  garder(); $('fiche').close(); peindre();
});

// ---------- publication ----------
function resumer() {
  const nom = (id) => { const w = vue().find((x) => x.id === id); return w ? `${w.brand} ${w.model}` : 'Montre'; };
  $('recap-l').innerHTML = [...FILE.values()].map((o) => `<li><div><b>${esc(nom(o.id))}</b><small>${o.nouvelle ? 'Ajoutée au site' : { enregistrer: 'Modifiée', retirer: 'Retirée du site', remettre: 'Remise en ligne' }[o.type]}</small></div><button class="lien" type="button" data-id="${esc(o.id)}" aria-label="Annuler ce changement : ${esc(nom(o.id))}">Annuler</button></li>`).join('');
}
$('pub-btn').addEventListener('click', () => { resumer(); $('r-err').textContent = ''; $('recap').showModal(); });
$('recap-l').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (!b || enPublication) return;
  if (FILE.get(b.dataset.id)?.nouvelle && !confirm('Cette nouvelle fiche sera perdue. Continuer ?')) return;
  FILE.delete(b.dataset.id); garder(); peindre(); FILE.size ? resumer() : $('recap').close(); });
$('envoyer').addEventListener('click', async () => {
  const b = $('envoyer'); b.disabled = enPublication = true; b.textContent = 'Publication…'; $('r-err').textContent = '';
  try {
    const r = await api('publier', { modifications: [...FILE.values()].map(({ nouvellesPhotos, cree, ...o }) => ({ ...o, nouvellesPhotos: (nouvellesPhotos || []).map(({ apercu, ...p }) => p) })) });
    FILE.clear(); garder(); $('recap').close();
    if (r.ok) suivre(r.empreinte); else enPublication = false;
    await charger();
  } catch (x) { enPublication = false; $('r-err').textContent = x.message; peindre(); }
  finally { b.disabled = false; b.textContent = 'Publier sur le site'; }
});
let suivi = 0;
async function suivre(empreinte) {                // attend que le site public montre la nouvelle version
  const moi = ++suivi; enPublication = false; const dire = (t) => { if (moi === suivi) { info = t; $('etat').textContent = t; } };
  dire('Changements envoyés. Le site se met à jour…');
  for (let i = 0; i < 60 && moi === suivi; i++) {
    try {
      const t = await (await fetch(`/data/stock.json?t=${Date.now()}`, { cache: 'no-store' })).arrayBuffer();
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', t))].map((x) => x.toString(16).padStart(2, '0')).join('');
      if (h === empreinte) return dire('C’est en ligne : le site est à jour.');
    } catch {}
    await new Promise((ok) => setTimeout(ok, 10000));
  }
  dire('Changements enregistrés, mais le site met plus de temps que prévu à se mettre à jour. Vérifiez-le dans quelques minutes.');
}

reprendre();
charger().catch((x) => { if ($('porte').hidden) montrerPorte(x.message); else if (/session est terminée/.test($('cx-err').textContent)) $('cx-err').textContent = FILE.size ? 'Reconnectez-vous : vos changements sont gardés.' : ''; });
