// Code de la page « Stock Machiavelli », branché sur le site (voir base.js).
import { adresse, envoyer } from '/gestion/base.js';
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // illustration générique (aucun dessin de modèle réel) : métal et cadran choisis selon des indices du nom
  const dials = [['#1E2B7E','#24348F'],['#151515','#202020'],['#E8E8E6','#DCDCDA'],['#24452F','#2C5238'],['#9EA7B3','#AAB2BD'],['#3A2C26','#46352d'],['#EDE6D6','#E3DAC5'],['#2B3B4F','#33465d']];
  function look(w) {
    const t = (w.model + ' ' + w.ref).toLowerCase();
    const metal = /platin|plat/.test(t) ? 'plat' : /or 18|gold|everose|rbr|18238|18248|228238|128396|68278|126283|126331|126231|126303|126301|116523|116505|116515|336239|126715|everose|rose/.test(t) ? (/rose|everose|126331|126231|116505|116515|126715/.test(t) ? 'rose' : 'gold') : 'steel';
    const seed = typeof w.i === 'number' ? w.i : [...String(w.id || '')].reduce((n, c) => n + c.charCodeAt(0), 0);
    const d = dials[(seed * 5 + (w.ref || '').length) % dials.length];
    const bracelet = !/oysterflex|tank|calibre|heritage|vintage|ladymatic|or 18|jaeger|universal|cartier|rado sintra|clifton|classima|promesse|romulus|116515|126655/.test(t + ' ' + w.brand.toLowerCase());
    const bezel = /gmt/.test(t) ? 'duo' : /daytona|black bay|seamaster|admiral|hyperchrome/.test(t) ? 'mono' : /datejust|day-date|sky/.test(t) ? 'fluted' : 'smooth';
    const duo = /bruce|zombie/.test(t) ? ['#1a1a1a','#1E2B7E'] : /pepsi/.test(t) ? ['#1E2B7E','#7a1a1a'] : /sprite/.test(t) ? ['#1a1a1a','#2f5a3a'] : ['#1E2B7E','#1a1a1a'];
    return { metal, d, bracelet, bezel, duo };
  }
  function watchHTML(w, k) {
    const L = look(w);
    const st = `--dial:${L.d[0]};--dial-2:${L.d[1]};--b1:${L.duo[0]};--b2:${L.duo[1]};--k:${k};${L.bracelet ? '' : '--strap:#1c1917;'}`;
    return `<div class="watch ${L.metal} ${L.bracelet ? 'bracelet' : ''}" style="${st}" aria-hidden="true"><span class="strap t"></span><span class="strap b"></span><span class="face"><span class="case"><span class="bezel ${L.bezel === 'fluted' ? '' : L.bezel}"></span><span class="dial"><span class="idx"></span><span class="hand hh"></span><span class="hand mm"></span><span class="hand ss"></span><span class="pin"></span></span></span></span><span class="crown"></span></div>`;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const euro = (n) => '€ ' + n.toLocaleString('fr-BE').replace(/ |\s/g, '.');
  const syncSeconds = (root) => { const s = new Date().getSeconds(); root.querySelectorAll('.ss').forEach((h) => h.style.setProperty('--sd', `-${s}s`)); };
  const photoURL = (id) => adresse(id);
  const phHTML = (w, k) => (w.photos && w.photos.length ? `<img src="${adresse(w.photos[0], true)}" alt="${esc(w.brand + ' ' + w.model)}" loading="lazy">` : watchHTML(w, k));
  const cardName = (w) => { const m = String(w.model || ''), n = String(w.dia || '').replace(/\s*mm$/i, ''); return (/rolex/i.test(w.brand || '') && n && /(Datejust|Oyster Perpetual)/i.test(m) && !new RegExp('\\b' + n.replace(',', '[.,]') + '\\b').test(m)) ? m.replace(/(Datejust|Oyster Perpetual)/i, '$1 ' + n) : m; };
  const metaHTML = (w) => `<span class="meta"><span class="ref">${esc(w.ref || 'Réf. à préciser')}</span><span class="nm">${esc(w.brand)} ${esc(cardName(w))}</span><span class="pr">${w.price === null ? 'Réservée' : euro(w.price)}</span></span>`;
  // ---------- base partagée du stock + espace vendeur (#gestion) ----------
  const adm = document.getElementById('adm');
  const admStatus = document.getElementById('adm-status');
  const admForm = document.getElementById('adm-form');
  const admList = document.getElementById('adm-list');
  const admThumbs = document.getElementById('adm-thumbs');
  const admErr = document.getElementById('adm-err');
  let DB = null, ASSETS = null, canWrite = false, ALL = null, editing = null, draftPhotos = [], admY = 0;
  const OPT_ADM = {
    etatadm: ['Neuve', 'Comme neuve', 'Très bon état', 'Bon état', 'État d’usage', 'Non communiqué'],
    setadm: ['Full set (boîte et papiers)', 'Boîte seulement', 'Papiers seulement', 'Montre seule'],
  };
  document.querySelectorAll('select[data-options^="etatadm"], select[data-options^="setadm"]').forEach((sel) => {
    sel.innerHTML = OPT_ADM[sel.dataset.options].map((o) => `<option>${esc(o)}</option>`).join('');
  });
  const thumbOf = (w) => (w.photos && w.photos.length ? `<img src="${photoURL(w.photos[0])}" alt="" loading="lazy">` : watchHTML(w, 0));
  function docToWatch(d) {
    const x = d.data() || {};
    return { id: d.id, brand: x.brand || '', model: x.model || '', ref: x.ref || '', dia: x.dia || '', price: typeof x.price === 'number' ? x.price : null,
      year: x.year || 'Non communiquée', set: x.set || 'Non communiqué', cond: x.cond || 'Non communiqué', photos: Array.isArray(x.photos) ? x.photos : [],
      info: x.info || '', added: x.added || 0, updated: x.updated || x.added || 0, deleted: !!x.deleted, hidden: !!x.hidden, deletedAt: x.deletedAt || 0, orig: x.orig || {}, video: x.video || null, videos: x.videos || null };
  }
  const pv = (w) => (w.price === null ? -1 : w.price);
  const SORTS = { new: (a, b) => b.added - a.added, old: (a, b) => a.added - b.added, pdesc: (a, b) => pv(b) - pv(a), pasc: (a, b) => pv(a) - pv(b),
    brand: (a, b) => (a.brand + ' ' + a.model).localeCompare(b.brand + ' ' + b.model, 'fr') };
  function paintAdmin() {
    if (adm.hidden || !ALL) return;
    const term = document.getElementById('adm-q').value.trim().toLowerCase();
    const live = ALL.filter((w) => !w.deleted && (!term || (w.brand + ' ' + w.model + ' ' + w.ref).toLowerCase().includes(term))).sort(SORTS[document.getElementById('adm-sort').value] || SORTS.new);
    const card = (w, acts, sub) => `<article class="adm-card${w.hidden && !w.deleted ? ' is-hidden' : ''}"><span class="sfr"><span class="hc" aria-hidden="true"></span><span class="ph">${phHTML(w, 0)}</span><span class="ledbox" aria-hidden="true"></span></span>${metaHTML(w).replace('<span class="pr">', () => `<span class="yr">${w.year && w.year !== 'Non communiquée' ? esc(w.year) : 'Année non communiquée'}</span><span class="pr">`)}<span class="adm-sub">${sub}</span><span class="acts">${acts}</span></article>`;
    admList.innerHTML = live.length ? live.map((w) => card(w, `<button type="button" data-edit="${esc(w.id)}">Modifier</button><button type="button" class="ghost" data-hide="${esc(w.id)}">${w.hidden ? 'Afficher' : 'Masquer'}</button><button type="button" class="ghost" data-dup="${esc(w.id)}">Dupliquer</button><button type="button" class="ghost" data-del="${esc(w.id)}">Supprimer</button>`, `${w.hidden ? '<b class="hid">Masquée</b> · ' : ''}${esc(w.cond)} · ${esc(w.set)}${((vs) => !vs.length ? '' : vs.some((v) => v.status === 'error') ? ' · vidéo : échec' : vs.every((v) => v.status === 'done') ? ` · ${vs.length > 1 ? vs.length + ' vidéos' : 'vidéo'} ✓` : ' · vidéo en préparation')(vidsOf(w))}`)).join('') : '<div class="empty">Aucune montre.</div>';
    const trash = ALL.filter((w) => w.deleted).sort((a, b) => b.deletedAt - a.deletedAt);
    document.getElementById('adm-trash-n').textContent = trash.length ? `(${trash.length})` : '';
    document.getElementById('adm-trash-list').innerHTML = trash.length ? trash.map((w) => card(w, `<button type="button" data-restore="${esc(w.id)}">Restaurer</button>`, `Supprimée le ${new Date(w.deletedAt).toLocaleDateString('fr-BE')}`)).join('') : '<div class="empty">Aucune montre supprimée.</div>';
    syncSeconds(adm);
  }
  function paintThumbs() {
    admThumbs.innerHTML = draftPhotos.map((p, i) => `<div class="adm-thumb"><img src="${p.url || photoURL(p.id)}" alt="Photo ${i + 1}"><span class="k">${i + 1}</span><div class="tb"><button type="button" data-ph="left" data-i="${i}" aria-label="Avancer la photo ${i + 1}">←</button><button type="button" data-ph="del" data-i="${i}" aria-label="Retirer la photo ${i + 1}">×</button><button type="button" data-ph="right" data-i="${i}" aria-label="Reculer la photo ${i + 1}">→</button></div></div>`).join('');
  }
  function openWatchForm(w) {
    editing = w ? w.id : null;
    admErr.textContent = '';
    document.getElementById('adm-form-title').textContent = w ? `Modifier · ${w.brand} ${w.model}` : 'Nouvelle montre';
    const f = admForm.elements;
    f.brand.value = w ? w.brand : ''; f.model.value = w ? w.model : ''; f.ref.value = w ? w.ref : ''; f.dia.value = w ? (w.dia || '') : '';
    f.year.value = w && w.year !== 'Non communiquée' ? w.year : '';
    f.cond.value = w ? w.cond : 'Très bon état'; f.set.value = w ? w.set : 'Full set (boîte et papiers)';
    f.price.value = w && w.price !== null ? w.price : ''; f.reserved.checked = !!(w && w.price === null);
    f.info.value = w ? w.info : '';
    draftPhotos = (w ? w.photos : []).map((id) => ({ id, orig: ((w && w.orig) || {})[id] }));
    paintThumbs();
    draftVideos = w ? vidsOf(w).map((v) => ({ ...v })) : []; paintVideo();
    document.getElementById('adm-delete').hidden = !w;
    admForm.hidden = false;
    admForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    f.brand.focus({ preventScroll: true });
  }
  async function softDelete(id) {
    if (!DB || !canWrite) return;
    try { await DB.collection('watches').doc(id).update({ deleted: true, deletedAt: Date.now(), updated: Date.now() }); admStatus.textContent = 'Montre retirée. Elle disparaîtra du site à la prochaine mise à jour ; vous pouvez la restaurer en bas de page.'; }
    catch (e) { admStatus.textContent = 'La suppression a échoué. Réessayez.'; }
  }
  admList.addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit]'); if (ed) { openWatchForm(ALL.find((w) => w.id === ed.dataset.edit)); return; }
    const dl = e.target.closest('[data-del]'); if (dl) { softDelete(dl.dataset.del); return; }
    const hd = e.target.closest('[data-hide]');
    if (hd && DB && canWrite) {
      const w = ALL.find((x) => x.id === hd.dataset.hide); if (!w) return;
      DB.collection('watches').doc(w.id).update({ hidden: !w.hidden, updated: Date.now() })
        .then(() => { admStatus.textContent = w.hidden ? 'Montre de nouveau affichée. Elle réapparaîtra sur le site à la prochaine mise en ligne.' : 'Montre masquée. Elle disparaîtra du site à la prochaine mise en ligne, sans être supprimée.'; })
        .catch(() => { admStatus.textContent = 'L’opération a échoué. Réessayez.'; });
      return;
    }
    const dp = e.target.closest('[data-dup]');
    if (dp && DB && canWrite) {
      const w = ALL.find((x) => x.id === dp.dataset.dup); if (!w) return;
      const now = Date.now(), nid = 'w' + now.toString(36);
      const copy = { brand: w.brand, model: w.model, ref: w.ref, dia: w.dia || '', year: w.year, cond: w.cond, set: w.set, price: w.price, info: w.info,
        photos: [...w.photos], orig: { ...(w.orig || {}) }, video: null,
        videos: vidsOf(w).filter((v) => v.status === 'done').map((v, i) => ({ ...v, vid: 'v' + now.toString(36) + i, hideStory: true })),
        hidden: true, added: now, updated: now, deleted: false, deletedAt: 0 };
      DB.collection('watches').doc(nid).set(copy)
        .then(() => { admStatus.textContent = 'Copie créée et masquée : modifiez-la, puis cliquez sur « Afficher » pour la mettre en ligne.'; openWatchForm({ id: nid, ...copy }); })
        .catch(() => { admStatus.textContent = 'La duplication a échoué. Réessayez.'; });
    }
  });
  document.getElementById('adm-trash-list').addEventListener('click', async (e) => {
    const r = e.target.closest('[data-restore]'); if (!r || !DB) return;
    try { await DB.collection('watches').doc(r.dataset.restore).update({ deleted: false, deletedAt: 0, updated: Date.now() }); admStatus.textContent = 'Montre restaurée sur le site.'; }
    catch (err) { admStatus.textContent = 'La restauration a échoué. Réessayez.'; }
  });
  document.getElementById('adm-q').addEventListener('input', paintAdmin);
  document.getElementById('adm-sort').addEventListener('change', paintAdmin);
  document.getElementById('adm-add').addEventListener('click', () => openWatchForm(null));
  document.getElementById('adm-cancel').addEventListener('click', () => { admForm.hidden = true; editing = null; });
  document.getElementById('adm-delete').addEventListener('click', async () => { if (editing) { await softDelete(editing); admForm.hidden = true; editing = null; } });
  admThumbs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ph]'); if (!b) return;
    const i = +b.dataset.i, a = b.dataset.ph;
    if (a === 'del') draftPhotos.splice(i, 1);
    if (a === 'left' && i > 0) [draftPhotos[i - 1], draftPhotos[i]] = [draftPhotos[i], draftPhotos[i - 1]];
    if (a === 'right' && i < draftPhotos.length - 1) [draftPhotos[i + 1], draftPhotos[i]] = [draftPhotos[i], draftPhotos[i + 1]];
    paintThumbs();
  });
  // photos : les formats iPhone (HEIC / HEIF) et les fichiers très lourds sont convertis en JPEG avant l'envoi,
  // pour que tout le monde (et le site public) puisse les afficher. Toutes les photos sont ramenées à 1080 × 1920 au plus
  // (1920 × 1080 en paysage) : assez pour les fiches et les stories, et un site plus léger.
  const isHeic = (f) => /\.(heic|heif)$/i.test(f.name || '') || /image\/hei[cf]/i.test(f.type || '');
  const HEIC_LIB = '/vendor/heic-to-1.6.6.min.js';
  async function decodeImage(blob) {
    try { return await createImageBitmap(blob); }
    catch (e) { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); } }
  }
  async function toJpeg(file) {
    let src;
    try { src = await decodeImage(file); }
    catch (e) {
      if (!isHeic(file)) throw e;
      const { heicTo } = await import(HEIC_LIB);   // décodeur HEIC (navigateurs qui ne lisent pas ce format)
      src = await decodeImage(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
    }
    const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, 1920 / Math.max(w, h), 1080 / Math.min(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('jpeg'))), 'image/jpeg', 0.9));
    return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  }
  const needsConvert = () => true;   // chaque photo est convertie et redimensionnée avant l'envoi
  // ---- recherche du cadran : transformée de Hough par gradient sur une version réduite de la photo.
  // Renvoie le centre du cadran en proportions de l'image (0-1), ou le centre de l'image si rien n'est trouvé.
  function detectDial(src) {
    const W0 = src.naturalWidth || src.width, H0 = src.naturalHeight || src.height, sc = 320 / Math.max(W0, H0);
    const w = Math.max(8, Math.round(W0 * sc)), h = Math.max(8, Math.round(H0 * sc));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true });
    x.filter = 'blur(1px)'; x.drawImage(src, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let i = 1; i < w - 1; i++) {
      const k = y * w + i;
      const a = g[k - w - 1], b = g[k - w], c = g[k - w + 1], dd = g[k - 1], f = g[k + 1], p = g[k + w - 1], q = g[k + w], r = g[k + w + 1];
      gx[k] = (c + 2 * f + r) - (a + 2 * dd + p); gy[k] = (p + 2 * q + r) - (a + 2 * b + c); mag[k] = Math.hypot(gx[k], gy[k]);
    }
    const sorted = Array.from(mag).sort((u, v) => v - u), thr = Math.max(40, sorted[Math.floor(w * h * 0.1)]);
    const m = Math.min(w, h), rmin = Math.round(m * 0.08), rmax = Math.round(m * 0.48), acc = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let i = 1; i < w - 1; i++) {
      const k = y * w + i; if (mag[k] < thr) continue;
      const ux = gx[k] / mag[k], uy = gy[k] / mag[k];
      for (const s of [-1, 1]) for (let rr = rmin; rr <= rmax; rr++) {
        const X = Math.round(i + s * ux * rr), Y = Math.round(y + s * uy * rr);
        if (X < 0 || Y < 0 || X >= w || Y >= h) break;
        acc[Y * w + X] += 1;
      }
    }
    // lissage et pic
    let best = -1, bx = w / 2, by = h / 2; const R = 3;
    for (let y = R; y < h - R; y++) for (let i = R; i < w - R; i++) {
      let s = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) s += acc[(y + v) * w + i + u];
      if (s > best) { best = s; bx = i; by = y; }
    }
    return { cx: bx / w, cy: by / h };
  }
  // fiche produit : recadrage 4:5 centré sur le cadran, sans zoom (zoom minimal seulement si le cadran est trop près d'un bord)
  async function cropDial(file) {
    const src = await decodeImage(file), W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    const { cx, cy } = detectDial(src), X = cx * W, Y = cy * H;
    let cw = W / H > 0.8 ? H * 0.8 : W, ch = cw * 1.25, best = null;
    for (let z = 1; z <= 1.3001; z += 0.02) {   // on n'agrandit que si le centrage est impossible autrement
      const w = cw / z, h = ch / z, x = Math.min(Math.max(X - w / 2, 0), W - w), y = Math.min(Math.max(Y - h / 2, 0), H - h);
      const err = Math.hypot(x + w / 2 - X, y + h / 2 - Y) / w;
      best = { x, y, w, h }; if (err < 0.03) break;
    }
    const k = Math.min(1, 1080 / best.w), c = document.createElement('canvas'); c.width = Math.round(best.w * k); c.height = Math.round(best.h * k);
    c.getContext('2d').drawImage(src, best.x, best.y, best.w, best.h, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('jpeg'))), 'image/jpeg', 0.9));
    return new File([blob], file.name.replace(/\.jpg$/, '') + '-4x5.jpg', { type: 'image/jpeg' });
  }
  document.getElementById('adm-files').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!ASSETS) { admErr.textContent = 'L’ajout de photos est réservé aux éditeurs du site.'; return; }
    for (const file of files) {
      const tmp = document.createElement('div'); tmp.className = 'adm-thumb up'; tmp.textContent = 'Envoi…'; admThumbs.appendChild(tmp);
      try { tmp.textContent = 'Préparation…'; const full = await toJpeg(file), cut = await cropDial(full); tmp.textContent = 'Envoi…';
        const r = await ASSETS.upload(cut), o = await ASSETS.upload(full); draftPhotos.push({ id: r.id, url: r.url, orig: o.id }); }
      catch (err) { admErr.textContent = err && err.code === 'too_large' ? 'Photo trop lourde (20 Mo maximum).' : err && err.code === 'unsupported_type' ? 'Format non accepté : JPG, PNG, WEBP ou HEIC.' : err && err.message === 'heic' ? 'Cette photo HEIC n’a pas pu être lue.' : 'Une photo n’a pas pu être envoyée.'; }
      paintThumbs();
    }
  });
  admForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!DB || !canWrite) { admErr.textContent = 'Enregistrement impossible : accès en lecture seule.'; return; }
    const f = admForm.elements;
    const brand = f.brand.value.trim(), model = f.model.value.trim();
    const priceN = parseInt(String(f.price.value).replace(/[^0-9]/g, ''), 10);
    if (!brand || !model) { admErr.textContent = 'Indiquez au moins la marque et le nom du modèle.'; return; }
    if (!f.reserved.checked && isNaN(priceN)) { admErr.textContent = 'Indiquez un prix, ou cochez « Réservée ».'; return; }
    const body = { brand, model: String(model || '').replace(/\s*\b(2[4-9]|3\d|4\d|50)\b\s*/, ' ').replace(/\s+/g, ' ').trim() || model, ref: f.ref.value.trim(), dia: (f.dia.value.trim() ? (/^\d+([.,]\d+)?\s*(mm)?$/i.test(f.dia.value.trim()) ? f.dia.value.trim().replace(/\s*mm$/i, '').replace('.', ',') + ' mm' : f.dia.value.trim()) : guessDia(brand, model, f.ref.value)), year: f.year.value.trim() || 'Non communiquée', cond: f.cond.value, set: f.set.value,
      price: f.reserved.checked ? null : priceN, info: f.info.value.trim(), photos: draftPhotos.map((p) => p.id), updated: Date.now(),
      orig: Object.fromEntries(draftPhotos.filter((p) => p.orig).map((p) => [p.id, p.orig])),
      video: null,
      videos: draftVideos.filter((v) => v.status !== 'uploading').map((v) => (v.status === 'uploaded' ? { vid: v.vid, name: v.name, size: v.size, type: v.type, chunks: v.chunks, status: 'queued', at: Date.now() } : (({ pct, ...rest }) => rest)(v))) };
    if (draftVideos.some((v) => v.status === 'uploading')) { admErr.textContent = 'Attendez la fin de l’envoi des vidéos.'; return; }
    const btn = document.getElementById('adm-save'); btn.disabled = true;
    // photos ajoutées lors de cette modification : seules elles reçoivent une nouvelle story « photo et logo »
    const before = editing ? (((ALL || []).find((x) => x.id === editing) || {}).photos || []) : [];
    const photosChanged = !editing || before.length !== body.photos.length || before.some((id, i) => id !== body.photos[i]);
    try {
      const wid = editing || 'w' + Date.now().toString(36);
      if (editing) await DB.collection('watches').doc(editing).update(body);
      else await DB.collection('watches').doc(wid).set({ ...body, added: Date.now(), deleted: false, deletedAt: 0 });
      queueStory({ id: wid, ...body }, editing ? 'modif' : 'ajout', photosChanged);
      if (body.videos.some((v) => v.status === 'queued')) kickVideo(wid);
      admStatus.textContent = editing ? 'Modifications enregistrées. Elles seront en ligne à la prochaine mise à jour du site.' : 'Montre ajoutée. Elle sera en ligne à la prochaine mise à jour du site.';
      admForm.hidden = true; editing = null;
    } catch (err) {
      admErr.textContent = err && err.code === 'quota_exceeded' ? 'La base est pleine : supprimez définitivement d’anciennes montres.' : 'L’enregistrement a échoué. Réessayez.';
    } finally { btn.disabled = false; }
  });

  // ---------- stories Instagram automatiques (modèle « Entrée en stock du jour ») ----------
  const stGrid = document.getElementById('st-grid'), stGrid2 = document.getElementById('st-grid2');
  let STORIES = null, DL = null, XV = [];
  const loadImg = (src) => new Promise((ok, ko) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = ko; i.src = src; });
  const setShort = (v) => (/^full set/i.test(v) ? 'Full set' : v);
  function trackW(ctx, t, tr) { let w = 0; for (const ch of t) w += ctx.measureText(ch).width + tr; return w - tr; }
  function trackT(ctx, t, x, y, tr) { for (const ch of t) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + tr; } }
  async function makeStory(w) {
    await Promise.all(['300 118px "MWC Light"', 'italic 400 118px "MWC Italic"', '500 84px "MWC Medium"', '20px Alike', '25px Alike'].map((f) => document.fonts.load(f)));
    const C = document.createElement('canvas'); C.width = 1080; C.height = 1920; const c = C.getContext('2d');
    c.fillStyle = '#6E6E6F'; c.fillRect(0, 0, 1080, 1920);
    let bg = null, hasPhoto = !!(w.storySrc || (w.photos && w.photos.length));
    try { bg = await loadImg(w.storySrc && photoURL(w.storySrc) ? photoURL(w.storySrc) : hasPhoto ? photoURL(w.photos[0]) : '/img/inox.jpg'); } catch (e) { hasPhoto = false; try { bg = await loadImg('/img/inox.jpg'); } catch (e2) {} }
    if (bg) {
      // le cadran se place au milieu, entre le bloc du haut (titre) et celui du bas (prix + fiche), avec le moins de zoom possible
      const nRows = [w.ref, w.year && w.year !== 'Non communiquée', w.set && w.set !== 'Non communiqué', w.cond && w.cond !== 'Non communiqué'].filter(Boolean).length;
      const mdl = (w.model || '').trim(); let S0 = 118; c.font = `300 ${S0}px "MWC Light"`; while (c.measureText(mdl).width > 900 && S0 > 60) { S0 -= 2; c.font = `300 ${S0}px "MWC Light"`; }
      const TX = 540, TY = ((335 + S0) + (1637 - 50 * nRows - 92)) / 2 + (w.lay === 2 ? 50 : 0);
      const W = bg.naturalWidth, H = bg.naturalHeight, d = hasPhoto ? detectDial(bg) : { cx: 0.5, cy: 0.5 };
      // recadrage sans zoom : échelle minimale pour remplir le cadre, aucun agrandissement supplémentaire
      const k = Math.max(1080 / W, 1920 / H);
      const dx = Math.min(0, Math.max(1080 - W * k, TX - d.cx * W * k)), dy = Math.min(0, Math.max(1920 - H * k, TY - d.cy * H * k));
      c.drawImage(bg, dx, dy, W * k, H * k);
    }
    let g = c.createLinearGradient(0, 0, 0, 720); g.addColorStop(0, 'rgba(34,32,30,.88)'); g.addColorStop(.55, 'rgba(34,32,30,.62)'); g.addColorStop(1, 'rgba(34,32,30,0)'); c.fillStyle = g; c.fillRect(0, 0, 1080, 720);
    g = c.createLinearGradient(0, 1920, 0, 1280); g.addColorStop(0, 'rgba(34,32,30,.92)'); g.addColorStop(.6, 'rgba(34,32,30,.75)'); g.addColorStop(1, 'rgba(34,32,30,0)'); c.fillStyle = g; c.fillRect(0, 1280, 1080, 640);
    // verrouillage du logo
    c.save(); if (w.lay === 2) c.translate(0, 50);   // mise en page 2 (27/11) : tout le contenu descendu de 50 px
    // logo horizontal comme en haut à gauche du site (MW | MACHIAVELLI / WATCHES), placé sous la zone du nom d'utilisateur Instagram
    try { const m = await loadImg('/img/monogramme.png'); c.drawImage(m, 90, 175, 54 * m.naturalWidth / m.naturalHeight, 54); } catch (e) {}
    c.fillStyle = '#fff'; c.fillRect(168, 177, 1, 50);
    c.textBaseline = 'alphabetic'; c.font = '15px Alike'; trackT(c, 'MACHIAVELLI', 187, 196, 4.2); trackT(c, 'WATCHES', 187, 216, 4.2);
    c.save(); c.translate(0, 34);   // en-tête décalé sous le logo empilé
    // surtitre lumineux, maison, modèle
    c.save(); c.shadowColor = 'rgba(255,200,127,.45)'; c.shadowBlur = 14; c.fillStyle = '#FFEACB'; c.font = '20px Alike'; trackT(c, 'MONTRE DU JOUR', 90, 266, 6); c.restore();
    c.fillStyle = '#E4DED6'; c.font = '20px Alike'; trackT(c, (w.brand || '').toUpperCase(), 90, 317, 6);
    const md = (w.model || '').trim(); let a = md, b = '';
    const q = md.match(/^(.*?)(«.*»)\s*$/);
    if (q) { a = q[1]; b = q[2]; } else { const p = md.split(/\s+/); if (p.length > 1) { b = p.pop(); a = p.join(' ') + ' '; } }
    let S = 118;
    const tw = () => { c.font = `300 ${S}px "MWC Light"`; const x = c.measureText(a).width; c.font = `italic 400 ${S}px "MWC Italic"`; return x + c.measureText(b).width; };
    while (tw() > 900 && S > 60) S -= 2;
    c.fillStyle = '#fff'; c.font = `300 ${S}px "MWC Light"`; c.fillText(a, 90, 335 + S * .78); const ax = c.measureText(a).width;
    c.font = `italic 400 ${S}px "MWC Italic"`; c.fillText(b, 90 + ax, 335 + S * .78);
    c.restore();
    // bas : prix, fiche à pointillés, site
    const rows = [];
    if (w.ref) rows.push(['Référence', w.ref]);
    if (w.dia) rows.push(['Diamètre', w.dia]);
    if (w.year && w.year !== 'Non communiquée') rows.push(['Année', w.year]);
    if (w.set && w.set !== 'Non communiqué') rows.push(['Boîte & papiers', setShort(w.set)]);
    if (w.cond && w.cond !== 'Non communiqué') rows.push(['État', w.cond]);
    const top0 = 1637 - 50 * rows.length;
    if (w.price === null) { c.save(); c.shadowColor = 'rgba(255,200,127,.5)'; c.shadowBlur = 18; c.fillStyle = '#FFEACB'; c.font = 'italic 400 84px "MWC Italic"'; c.fillText('Réservée', 90, top0 - 32); c.restore(); }
    else { c.fillStyle = '#fff'; c.font = '500 84px "MWC Medium"'; c.fillText(euro(w.price), 90, top0 - 32); }
    rows.forEach(([k, v], i) => {
      const y = top0 + 50 * i, base = y + 34;
      c.font = '25px Alike'; c.fillStyle = '#E4DED6'; c.fillText(k, 90, base); const kw = c.measureText(k).width;
      c.fillStyle = '#fff'; const vw = c.measureText(v).width; c.fillText(v, 990 - vw, base);
      c.save(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(90 + kw + 14, y + 27); c.lineTo(990 - vw - 14, y + 27); c.stroke(); c.restore();
    });
    c.fillStyle = '#FFEACB'; c.font = '20px Alike';
    const cta = 'PLUS D’INFORMATIONS SUR WWW.MACHIAVELLIWATCHES.COM'; let tr = 4.4; while (trackW(c, cta, tr) > 900 && tr > 0) tr -= .4; trackT(c, cta, 90, 1684, tr);
    c.restore();
    return await new Promise((ok, ko) => C.toBlob((bl) => (bl ? ok(bl) : ko(new Error('png'))), 'image/png'));
  }
  // photo seule au format story (1080 × 1920) : cadran centré avec le moins de zoom possible, monogramme MW et « Machiavelli Watches » centrés en haut (≈ 1/5,5 de la hauteur)
  async function makePhotoLogo(w, src) {
    const C = document.createElement('canvas'); C.width = 1080; C.height = 1920; const c = C.getContext('2d');
    c.fillStyle = '#6E6E6F'; c.fillRect(0, 0, 1080, 1920);
    const id = src || w.storySrc || (w.photos && w.photos[0]);
    if (!id) throw new Error('photo');
    const bg = await loadImg(photoURL(id)), W = bg.naturalWidth, H = bg.naturalHeight;
    if (w.fit !== false) {   // règle de Tom : story photo + logo jamais zoomée ni recadrée, image intacte (fond flou seulement si elle n'est pas en 9:16)
      if (Math.abs(W / H - 1080 / 1920) > 0.01) { const kc = Math.max(1080 / W, 1920 / H); c.save(); c.filter = 'blur(40px) brightness(.7)'; c.drawImage(bg, (1080 - W * kc) / 2, (1920 - H * kc) / 2, W * kc, H * kc); c.restore(); }
      const kf = Math.min(1080 / W, 1920 / H); c.drawImage(bg, (1080 - W * kf) / 2, (1920 - H * kf) / 2, W * kf, H * kf);
    } else {
    const d = detectDial(bg);
    let k = Math.max(1080 / W, 1920 / H), dx = 0, dy = 0;
    for (let i = 0; i < 26; i++, k *= 1.02) {
      dx = Math.min(0, Math.max(1080 - W * k, 540 - d.cx * W * k)); dy = Math.min(0, Math.max(1920 - H * k, 960 - d.cy * H * k));
      if (Math.hypot(dx + d.cx * W * k - 540, dy + d.cy * H * k - 960) < 10) break;
    }
    c.drawImage(bg, dx, dy, W * k, H * k);
    }
    const g = c.createLinearGradient(0, 0, 0, 640); g.addColorStop(0, 'rgba(34,32,30,.6)'); g.addColorStop(1, 'rgba(34,32,30,0)'); c.fillStyle = g; c.fillRect(0, 0, 1080, 640);
    // monogramme + « Machiavelli Watches » (Alike, casse mixte, comme la carte de visite), bloc centré vers 1/5,5 de la hauteur
    // logo de référence (monogramme + MACHIAVELLI WATCHES empilés, validé le 23/11), monogramme de 165 px, centré vers 1/5,5
    c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 24;
    try { const m = await loadImg('/gestion/logo-empile.png'), lh = 165 * LOGO_R, lw = lh * m.naturalWidth / m.naturalHeight; c.drawImage(m, 540 - lw / 2, 350 - lh / 2, lw, lh); } catch (e) {}
    c.restore();
    return await new Promise((ok, ko) => C.toBlob((bl) => (bl ? ok(bl) : ko(new Error('png'))), 'image/png'));
  }
  const LOGO_R = 1.3285;   // hauteur du logo empilé / hauteur du monogramme seul
  // les stories ne sont jamais stockées en fichier : seule la fiche (privée, réservée aux éditeurs) est gardée,
  // l'image est recomposée dans le navigateur du vendeur à l'affichage et au téléchargement.
  // diamètre automatique d'après la référence (si le champ est laissé vide)
  const DIA_EXACT = {'5726':'40,5','5711':'40','5712':'40','5167':'40','5980':'40,5','15202':'39','15500':'41','15400':'41','26331':'41','26470':'42','26400':'44','69173':'26','6917':'26','6827':'31','68273':'31','68278':'31','1601':'36','1603':'36','1600':'36','1500':'34','16220':'36','16234':'36','16233':'36','16200':'36','16014':'36','16013':'36','14270':'36','18238':'36','18038':'36','18239':'36','16610':'40','16613':'40','16618':'40','16710':'40','16700':'40','16520':'40','16570':'40','14060':'40','16600':'40','16622':'40','16628':'40','79000':'37','79030':'39','79230':'41','79360':'41','79733':'41','79470':'39','79500':'39','7941':'41','79220':'41','79250':'41','79540':'41'};
  const DIA_R4 = {'1262':'36','1263':'41','2782':'31','2783':'31','2792':'28','2791':'28','1242':'34','1243':'41','1260':'36','1340':'41','1343':'41','1242':'34','1242':'34','1242':'34','1242':'34','2772':'31','2762':'28','1242':'34','1242':'34','1242':'34','1242':'34','1242':'34','1242':'34','2242':'40','2265':'42','1266':'41','1240':'41','1166':'40','1140':'40','1366':'44','1260':'36','1265':'40','1165':'40','2282':'40','2283':'40','1282':'36','1283':'36','1182':'36','1183':'36','2182':'41','2183':'41','3269':'42','3262':'42','3369':'42','3362':'42','2266':'42','1266':'41','2686':'37','1166':'40','1273':'40','1272':'36','1169':'40','1269':'40','1164':'40','1163':'41','1162':'36','1160':'36','1772':'31','1782':'31','1792':'26','1167':'40','1267':'40','1246':'41'};
  const DIA_R6 = {'126600':'43','126603':'43','116600':'40','126660':'44','136660':'44','116660':'44','126610':'41','126613':'41','126618':'41','126619':'41','124060':'41','116610':'40','116613':'40','116618':'40','116619':'40','124270':'36','224270':'40','226570':'42','216570':'42','126621':'40','126622':'40','126655':'40','116621':'40','116622':'40','116655':'40','226627':'42','226659':'42','226658':'42','127334':'40','127234':'36','127235':'36','127236':'36','116900':'40','126900':'40','116400':'40','126000':'36','116000':'36','277200':'31','177200':'31','276200':'28','176200':'26','124200':'34','124300':'41','134300':'41','114300':'39','114200':'34','126283':'36','128396':'36'};
  function guessDia(brand, model, ref) {
    const r = String(ref || '').toUpperCase().replace(/[\s.\-\/]/g, '');
    const d = (r.match(/^\d+/) || [''])[0];
    let v = (d && (DIA_EXACT[d] || DIA_R6[d.slice(0, 6)] || DIA_EXACT[d.slice(0, 4)] || DIA_EXACT[d.slice(0, 5)])) || '';
    if (!v && /rolex/i.test(brand || '') && d.length === 6) v = DIA_R4[d.slice(0, 4)] || '';
    if (!v) { const m = String(model || '').match(/\b(2[4-9]|3\d|4\d|50)\b/); if (m) v = m[1]; }
    return v ? v + ' mm' : '';
  }
  // une seule entrée de stories par montre (document « st-<id> ») : à chaque modification, la story avec fiche est
  // remplacée ; les stories photo + logo ne sont refaites que si les photos ont changé (ajout, retrait ou ordre).
  // pause de la génération des stories (config/stories : { paused, until }) — reprise automatique à la date « until »
  let PAUSE = null;
  const storiesPaused = () => !!(PAUSE && PAUSE.paused && (!PAUSE.until || Date.now() < Date.parse(PAUSE.until)));
  async function queueStory(w, kind, photosChanged) {
    if (!DB || !canWrite) return;
    const keepFiche = storiesPaused() && (PAUSE.keep || []).includes('fiche');
    if (storiesPaused() && !keepFiche) { admStatus.textContent = 'Fiche enregistrée. Génération des stories en pause : aucune story créée.'; return; }
    const sid = 'st-' + w.id, now = Date.now();
    const prev = (STORIES || []).filter((x) => x.watch === w.id), old = prev.find((x) => x.id === sid) || prev[0];
    const keepPhotos = old && !photosChanged;
    const snap = { lay: 2, brand: w.brand, model: w.model, ref: w.ref || '', dia: w.dia || '', year: w.year, set: w.set, cond: w.cond, price: w.price, photos: (w.photos || []).slice(0, 1), storySrc: ((w.orig || {})[(w.photos || [])[0]]) || null, photoSrcs: (w.photos || []).map((id) => (w.orig || {})[id] || id) };
    const doc = { watch: w.id, w: snap, kind, at: now, photoAt: keepPhotos ? (old.photoAt || old.at || now) : now, hidePhotos: keepFiche ? Array.from({ length: Math.max(50, (w.photos || []).length) }, (_, i) => i) : keepPhotos ? (old.hidePhotos || []) : [] };
    try {
      await DB.collection('stories').doc(sid).set(doc);
      for (const x of prev) if (x.id !== sid) { try { await DB.collection('stories').doc(x.id).delete(); } catch (e) {} }
      admStatus.textContent = kind === 'modif' ? (photosChanged ? 'Story et photos avec logo régénérées avec les nouvelles informations.' : 'Story avec fiche régénérée avec les nouvelles informations.') : 'Stories créées : retrouvez-les dans « Voir toutes les stories ».';
    } catch (e) { admStatus.textContent = 'Les stories n’ont pas pu être créées. Réessayez en enregistrant la fiche.'; }
  }
  const fileName = (x) => ([x.ref, 'Story', x.brand, x.model].filter(Boolean).join('-')).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/-$/, '') + '.png';
  const stBlobs = new Map(); let stBusy = false;
  const ck = (x) => `${x.id}:${x.at || 0}:${x.photoAt || 0}`;
  // une story avec fiche par montre, et une story « photo et logo » pour chaque photo de la montre
  const srcsOf = (w) => (Array.isArray(w.photoSrcs) ? w.photoSrcs : [w.storySrc || (w.photos || [])[0]].filter(Boolean));
  const keysOf = (x) => ['story', ...srcsOf(x.w).map((_, i) => 'p' + i)];
  const visible = (x, t) => (t === 'story' ? !x.noStory : !(x.hidePhotos || []).includes(+t.slice(1)));
  const render = (x, t) => (t === 'story' ? makeStory(x.w) : makePhotoLogo(x.w, srcsOf(x.w)[+t.slice(1)]));
  async function stRenderQueue() {
    if (stBusy) return; stBusy = true;
    try {
      for (const x of STORIES || []) {
        const v = stBlobs.get(ck(x)) || {}; stBlobs.set(ck(x), v);
        for (const t of keysOf(x)) {
          if (t in v || !visible(x, t) || (stSub === 'fiche') !== (t === 'story') || !['fiche', 'photo'].includes(stSub)) continue;
          try { const bl = await render(x, t); v[t] = { blob: bl, url: URL.createObjectURL(bl) }; } catch (e) { v[t] = null; }
          const img = stPage.querySelector(`[data-st="${CSS.escape(x.id)}"][data-t="${t}"]`);
          if (img && v[t]) { img.src = v[t].url; img.closest('.fr').classList.remove('wait'); }
        }
      }
    } finally { stBusy = false; }
  }
  function paintStories() {
    if (!stGrid) return;
    const card = (x, t) => { const v = stBlobs.get(ck(x)) || {}, w = x.w, n = srcsOf(w).length, nm = `${esc(w.brand)} ${esc(w.model)}`;
      const lbl = t === 'story' ? '' : n > 1 ? ` · photo ${+t.slice(1) + 1}/${n}` : '';
      return `<article class="st-card"><span class="fr${v[t] ? '' : ' wait'}"><img data-st="${esc(x.id)}" data-t="${t}" ${v[t] ? `src="${v[t].url}"` : ''} alt="${t === 'story' ? 'Story' : 'Photo'} ${nm}"><span class="ledbox" aria-hidden="true"></span></span><span class="lb"><span class="nm">${nm}${lbl}</span><span class="dt">${x.kind === 'modif' ? 'Mise à jour' : x.kind === 'ajout' ? 'Photo ajoutée' : 'Entrée en stock'} · ${new Date(t === 'story' ? x.at : (x.photoAt || x.at)).toLocaleDateString('fr-BE')}</span></span><span class="acts"><button type="button" data-dl="${esc(x.id)}" data-t="${t}">Télécharger</button><button type="button" class="ghost" data-stdel="${esc(x.id)}" data-t="${t}">Retirer</button></span></article>`; };
    const all = STORIES || [];
    paintStCount();
    if (stPage.hidden) return;
    paintStTiles();
    stGrid.innerHTML = all.filter((x) => visible(x, 'story')).map((x) => card(x, 'story')).join('') || '<div class="empty">Aucune story pour le moment.</div>';
    paintVideoStories();
    const byPhoto = [...all].sort((p, q) => (q.photoAt || q.at || 0) - (p.photoAt || p.at || 0));
    stGrid2.innerHTML = byPhoto.flatMap((x) => keysOf(x).slice(1).filter((t) => visible(x, t)).map((t) => card(x, t))).join('') || '<div class="empty">Aucune photo pour le moment.</div>';
    stRenderQueue();
  }
  const onStClick = async (e) => {
    const d = e.target.closest('[data-dl]'), r = e.target.closest('[data-stdel]');
    const sid = d ? d.dataset.dl : r ? r.dataset.stdel : null;
    const x = sid && STORIES && STORIES.find((s) => s.id === sid);
    if (!x) return;
    if (d) {
      const t = d.dataset.t, base = fileName(x.w), n = srcsOf(x.w).length;
      const name = t === 'story' ? base : base.replace(/(^|-)Story-/, '$1Photo-').replace(/\.png$/, n > 1 ? `-${+t.slice(1) + 1}.png` : '.png');
      try {
        const v = stBlobs.get(ck(x)) || {}; const blob = v[t] ? v[t].blob : await render(x, t);
        if (DL) { await DL.save({ filename: name, data: blob }); return; }
        const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      } catch (err) { if (!err || err.code !== 'declined') admStatus.textContent = 'Le téléchargement n’a pas abouti. Réessayez.'; }
    }
    if (r) {
      const t = r.dataset.t, hp = [...(x.hidePhotos || [])], noStory = t === 'story' ? true : !!x.noStory;
      if (t !== 'story') hp.push(+t.slice(1));
      const left = keysOf(x).filter((k) => (k === 'story' ? !noStory : !hp.includes(+k.slice(1)))).length;
      try {
        if (!left) await DB.collection('stories').doc(x.id).delete();
        else await DB.collection('stories').doc(x.id).update(t === 'story' ? { noStory: true } : { hidePhotos: hp });
        admStatus.textContent = t === 'story' ? 'Story retirée de la librairie.' : 'Photo retirée de la librairie.';
      } catch (err) { admStatus.textContent = 'L’élément n’a pas pu être retiré.'; }
    }
  };
  stGrid.addEventListener('click', onStClick); stGrid2.addEventListener('click', onStClick);
  // ---------- téléchargement groupé : tout ce qui a été généré ces dernières 24 heures, dans un fichier ZIP ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  async function makeZip(files) {
    const enc = new TextEncoder(), now = new Date(), parts = [], cen = []; let off = 0;
    const dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)), dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate());
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer()), nm = enc.encode(f.name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true);
      parts.push(h, nm, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(c, nm); off += 30 + nm.length + data.length;
    }
    const size = cen.reduce((a, p) => a + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, e], { type: 'application/zip' });
  }
  const DAY = 24 * 3600e3;
  async function recentFiles(kind) {
    const since = Date.now() - DAY, out = [], used = new Set();
    const uniq = (n) => { let k = n, i = 2; while (used.has(k)) k = n.replace(/(\.\w+)$/, `-${i++}$1`); used.add(k); return k; };
    if (kind === 'video') {
      for (const x of readyVids().filter((y) => (y.v.doneAt || 0) >= since))
        out.push({ name: uniq(vName(x)), blob: await (await fetch(photoURL(x.v.logo))).blob() });
      return out;
    }
    for (const x of (STORIES || []).filter((y) => ((kind === 'story' ? y.at : (y.photoAt || y.at)) || 0) >= since)) {
      const keys = kind === 'story' ? ['story'] : keysOf(x).slice(1);
      for (const t of keys.filter((k) => visible(x, k))) {
        const v = stBlobs.get(ck(x)) || {}, blob = v[t] ? v[t].blob : await render(x, t), base = fileName(x.w), n = srcsOf(x.w).length;
        out.push({ name: uniq(t === 'story' ? base : base.replace(/(^|-)Story-/, '$1Photo-').replace(/\.png$/, n > 1 ? `-${+t.slice(1) + 1}.png` : '.png')), blob });
      }
    }
    return out;
  }
  // « Enregistrer les dernières 24 h » : fichiers séparés (PNG / MP4), vers Photos via la feuille de partage du téléphone.
  // 1er appui : préparation ; 2e appui : partage immédiat (le téléphone exige un geste récent pour ouvrir le partage).
  const stReady = {};
  const asFiles = (files) => files.map((f) => new File([f.blob], f.name, { type: /\.mp4$/i.test(f.name) ? 'video/mp4' : 'image/png' }));
  const ZIPTXT = 'Enregistrer les dernières 24 h';
  document.getElementById('st-page').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-zip]'); if (!b) return;
    const kind = b.dataset.zip;
    if (stReady[kind]) {
      const fl = stReady[kind]; delete stReady[kind]; b.textContent = ZIPTXT;
      // plusieurs fichiers : un seul envoi, à ouvrir avec le raccourci iPhone « Stories → Photos » (tout va dans Photos d'un coup)
      if (fl.length > 1 && DL) {
        const d = new Date(), nm = `Stories-${{ story: 'fiche', photo: 'photo', video: 'video' }[kind] || kind}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${fl.length}.zip`;
        try { await DL.save({ filename: nm, data: await makeZip(fl.map((f) => ({ name: f.name, blob: f }))) }); admStatus.textContent = `${fl.length} fichiers envoyés en un seul : choisissez « Stories → Photos » dans la feuille de partage pour tout ranger dans Photos.`; }
        catch (err) { if (!err || err.code !== 'declined') admStatus.textContent = 'L’enregistrement n’a pas abouti. Réessayez.'; }
        return;
      }
      if (navigator.share && navigator.canShare && navigator.canShare({ files: fl })) {
        try { await navigator.share({ files: fl }); admStatus.textContent = `${fl.length} fichier${fl.length > 1 ? 's' : ''} partagé${fl.length > 1 ? 's' : ''}. Sur iPhone, choisissez « Enregistrer ${fl.length > 1 ? 'les images / vidéos' : 'l’image / la vidéo'} » pour les ranger dans Photos.`; return; }
        catch (err) { if (err && err.name === 'AbortError') return; }
      }
      // pas de feuille de partage ici : un fichier après l'autre
      let n = 0;
      for (const f of fl) {
        try {
          if (DL) await DL.save({ filename: f.name, data: f });
          else { const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); await new Promise((r) => setTimeout(r, 450)); }
          n++;
        } catch (err) { if (err && err.code === 'declined') break; }
      }
      admStatus.textContent = n ? `${n} fichier${n > 1 ? 's' : ''} téléchargé${n > 1 ? 's' : ''} séparément.` : 'Téléchargement annulé.';
      return;
    }
    b.disabled = true; b.textContent = 'Préparation…';
    try {
      const files = await recentFiles(kind);
      if (!files.length) { admStatus.textContent = 'Aucun élément généré ces dernières 24 heures dans cette section.'; b.textContent = ZIPTXT; return; }
      stReady[kind] = asFiles(files);
      b.textContent = `Enregistrer ${files.length} fichier${files.length > 1 ? 's' : ''} →`;
      admStatus.textContent = 'Prêt : touchez à nouveau le bouton pour enregistrer.';
    } catch (err) { admStatus.textContent = 'La préparation n’a pas abouti. Réessayez.'; b.textContent = ZIPTXT; }
    finally { b.disabled = false; }
  });
  // III · une story vidéo + logo par fiche qui a une vidéo prête (générée dans le cloud, 1080 × 1920)
  const stGrid3 = document.getElementById('st-grid3');
  // toutes les vidéos prêtes, toutes fiches confondues : [{ w, v, k }]
  const xw = (d) => ({ id: d.id, brand: 'Ajout', model: String(d.name || 'video').replace(/\.[^.]+$/, ''), ref: '' });
  const readyVids = () => [...(ALL || []).filter((w) => !w.deleted).flatMap((w) => vidsOf(w).map((v, i) => ({ w, v, i, k: w.id + ':' + (v.vid || 'v0') }))), ...(XV || []).map((d) => ({ w: xw(d), v: d, i: 0, k: 'x:' + d.id, x: true }))].filter((x) => x.v.status === 'done' && x.v.logo && !x.v.hideStory).sort((p, q) => (q.v.doneAt || 0) - (p.v.doneAt || 0));
  const vName = (x) => fileName(x.w).replace(/(^|-)Story-/, '$1Video-').replace(/\.png$/, vidsOf(x.w).length > 1 ? `-${x.i + 1}.mp4` : '.mp4');
  function paintVideoStories() {
    const vids = readyVids();
    const busy = [...(ALL || []).filter((w) => !w.deleted).flatMap((w) => vidsOf(w).filter((v) => ['queued', 'processing'].includes(v.status)).map((v) => ({ w, v }))), ...(XV || []).filter((d) => ['queued', 'processing'].includes(d.status)).map((d) => ({ w: xw(d), v: d }))];
    const xerr = (XV || []).filter((d) => d.status === 'error');
    stGrid3.innerHTML = xerr.map((d) => `<article class="st-card"><span class="fr wait"><span class="ledbox" aria-hidden="true"></span></span><span class="lb"><span class="nm">${esc(xw(d).model)}</span><span class="dt">Échec : ${esc(d.error || 'vidéo illisible')}</span></span><span class="acts"><button type="button" class="ghost" data-xdel="${esc(d.id)}">Retirer</button></span></article>`).join('') + busy.map(({ w }) => `<article class="st-card"><span class="fr wait"><span class="ledbox" aria-hidden="true"></span></span><span class="lb"><span class="nm">${esc(w.brand)} ${esc(w.model)}</span><span class="dt">Préparation en cours…</span></span></article>`).join('')
      + vids.map((x) => `<article class="st-card"><span class="fr"><video src="${photoURL(x.v.logo)}" ${x.v.poster ? `poster="${photoURL(x.v.poster)}"` : ''} muted playsinline loop preload="metadata" autoplay></video><span class="ledbox" aria-hidden="true"></span></span><span class="lb"><span class="nm">${esc(x.w.brand)} ${esc(x.w.model)}</span><span class="dt">Vidéo${vidsOf(x.w).length > 1 ? ' ' + (x.i + 1) : ''} · ${new Date(x.v.doneAt || x.w.updated || Date.now()).toLocaleDateString('fr-BE')}</span></span><span class="acts"><button type="button" data-vdl="${esc(x.k)}">Télécharger</button><button type="button" class="ghost" data-vhide="${esc(x.k)}">Retirer</button></span></article>`).join('')
      || '<div class="empty">Aucune vidéo pour le moment.</div>';
  }
  stGrid3.addEventListener('click', async (e) => {
    const xd = e.target.closest('[data-xdel]');
    if (xd) { try { await DB.collection('xvideos').doc(xd.dataset.xdel).delete(); } catch (err) {} return; }
    const d = e.target.closest('[data-vdl]'), r = e.target.closest('[data-vhide]');
    const key = d ? d.dataset.vdl : r ? r.dataset.vhide : null;
    const x = readyVids().find((y) => y.k === key); if (!x) return;
    if (d) {
      try {
        const blob = await (await fetch(photoURL(x.v.logo))).blob();
        if (DL) { await DL.save({ filename: vName(x), data: blob }); return; }
        const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = vName(x); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      } catch (err) { if (!err || err.code !== 'declined') admStatus.textContent = 'Le téléchargement n’a pas abouti. Réessayez.'; }
    }
    if (r && x.x) { try { await DB.collection('xvideos').doc(x.v.id).delete(); admStatus.textContent = 'Vidéo retirée de la librairie.'; } catch (err) { admStatus.textContent = 'La vidéo n’a pas pu être retirée.'; } return; }
    if (r) {
      try {
        const w = x.w, upd = w.videos && w.videos.length ? { videos: w.videos.map((v) => ((v.vid || 'v0') === (x.v.vid || 'v0') ? { ...v, hideStory: true } : v)) } : { video: { ...w.video, hideStory: true } };
        await DB.collection('watches').doc(w.id).update(upd); admStatus.textContent = 'Vidéo retirée de la librairie (elle reste sur la fiche).';
      } catch (err) { admStatus.textContent = 'La vidéo n’a pas pu être retirée.'; }
    }
  });
  const stPage = document.getElementById('st-page');
  function paintStCount() {
    const el = document.getElementById('st-count'); if (!el || !STORIES) return;
    const n = STORIES.length, l = STORIES[0];
    el.textContent = n ? `${n} stor${n > 1 ? 'ies' : 'y'} · dernière : ${l.w.brand} ${l.w.model}, le ${new Date(l.at).toLocaleDateString('fr-BE')}` : 'Les stories créées à chaque ajout ou modification apparaîtront ici.';
  }
  let stSub = '';
  function showStories(sub) {
    adm.hidden = true; stPage.hidden = false; stPage.scrollTop = 0; stSub = sub || '';
    document.getElementById('st-home').hidden = !!stSub;
    stPage.querySelectorAll('.st-sec').forEach((x) => (x.hidden = x.dataset.sec !== stSub));
    paintStories();
  }
  function paintStTiles() {
    const n = (k) => { const el = stPage.querySelector(`[data-n="${k}"]`); return el; };
    const all = STORIES || [], day = Date.now() - 24 * 3600e3;
    const cnt = { story: all.filter((x) => visible(x, 'story')), photo: [...all].sort((p, q) => (q.photoAt || q.at || 0) - (p.photoAt || p.at || 0)).flatMap((x) => keysOf(x).slice(1).filter((t) => visible(x, t)).map(() => x)), video: readyVids() };
    const recent = { story: cnt.story.filter((x) => (x.at || 0) >= day).length, photo: cnt.photo.filter((x) => (x.photoAt || x.at || 0) >= day).length, video: cnt.video.filter((x) => (x.v.doneAt || 0) >= day).length };
    for (const k of ['story', 'photo', 'video']) { const el = n(k); if (el) el.textContent = `${cnt[k].length} élément${cnt[k].length > 1 ? 's' : ''}${recent[k] ? ` · ${recent[k]} ces dernières 24 h` : ''}`; }
    paintStPreviews(cnt);
  }
  // aperçu du dernier élément généré, à droite de chaque cadre
  let prevBusy = false;
  async function paintStPreviews(cnt) {
    const box = (k) => stPage.querySelector(`[data-prev="${k}"]`);
    const v = cnt.video[0], vb = box('video'), vkey = v ? v.v.logo : '';
    if (vb && vb.dataset.k !== vkey) { vb.dataset.k = vkey; vb.innerHTML = v ? `<video src="${photoURL(v.v.logo)}" ${v.v.poster ? `poster="${photoURL(v.v.poster)}"` : ''} muted loop autoplay playsinline></video>` : ''; }
    if (prevBusy) return; prevBusy = true;
    try {
      const xs = cnt.story[0], xp = cnt.photo[0];
      const tp = xp ? keysOf(xp).slice(1).find((t) => visible(xp, t)) : null;
      for (const [k, x, t] of [['story', xs, 'story'], ['photo', xp, tp]]) {
        const b = box(k), key = x ? x.id + ':' + t : '';
        if (!b || b.dataset.k === key) continue;
        if (!x) { b.dataset.k = ''; b.innerHTML = ''; continue; }
        const c = stBlobs.get(ck(x)) || {}; stBlobs.set(ck(x), c);
        if (!c[t]) { try { const bl = await render(x, t); c[t] = { blob: bl, url: URL.createObjectURL(bl) }; } catch (e) { continue; } }
        b.dataset.k = key; b.innerHTML = `<img src="${c[t].url}" alt="">`;
      }
    } finally { prevBusy = false; }
  }
  function showAdmin() { stPage.hidden = true; adm.hidden = false; paintAdmin(); }
  const route = () => { const m = location.hash.match(/^#stories(?:\/(fiche|photo|video))?$/); return m ? showStories(m[1]) : showAdmin(); };
  addEventListener('hashchange', route);
  route();

  // ---------- vidéo de la fiche : envoi par morceaux de 19 Mo, puis préparation automatique dans le cloud ----------
  let draftVideos = [];
  // vidéos d'une fiche : liste « videos » (ancienne fiche : un seul champ « video »)
  function vidsOf(w) { return w && w.videos && w.videos.length ? w.videos : (w && w.video ? [{ vid: 'v0', ...w.video }] : []); }
  const admVid = document.getElementById('adm-vid');
  const vStatus = (v) => !v ? '' : v.status === 'done' ? 'Prête pour la fiche produit.' : v.status === 'error' ? `<b>La préparation a échoué</b>${v.error ? ' : ' + esc(v.error) : ''}. Retirez-la et renvoyez-la.` : v.status === 'uploading' ? `${v.etape || 'Envoi'}… ${v.pct || 0} %` : v.status === 'uploaded' ? 'Envoyée. Elle sera préparée après l’enregistrement de la fiche.' : 'Préparation en cours (quelques minutes)…';
  function paintVideo() {
    admVid.innerHTML = draftVideos.map((v, i) => `<div class="adm-vrow">${v.status === 'done' && v.web ? `<video src="${photoURL(v.web)}" ${v.poster ? `poster="${photoURL(v.poster)}"` : ''} muted playsinline loop autoplay></video>` : ''}<span class="vs">${i + 1}. ${esc(v.name || 'Vidéo')} · ${vStatus(v)}</span>${v.status !== 'uploading' ? `<button type="button" data-vdel="${i}">Retirer</button>` : ''}</div>`).join('');
  }
  admVid.addEventListener('click', (e) => { const b = e.target.closest('[data-vdel]'); if (b) { draftVideos.splice(+b.dataset.vdel, 1); paintVideo(); } });
  document.getElementById('adm-video').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    if (!ASSETS) { admErr.textContent = 'L’ajout de vidéos est réservé aux éditeurs.'; return; }
    window.occupe = (window.occupe || 0) + files.length;
    for (const file of files) {
      const v = { vid: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: file.name, size: file.size, type: file.type || '', status: 'uploading', etape: 'Préparation', pct: 0, ...(storiesPaused() ? { hideStory: true } : {}) }, liste = draftVideos;
      const dire = (etape, p) => { const n = Math.round(p * 100); if (v.pct === n && v.etape === etape) return; v.etape = etape; v.pct = n; if (liste === draftVideos) paintVideo(); };
      liste.push(v); paintVideo();
      try {
        const { preparer } = await import('/gestion/video.js');
        const r = await preparer(file, detectDial, (p) => dire('Préparation', p));
        const web = await envoyer(r.web, (p) => dire('Envoi', p * .95)), poster = await envoyer(r.poster);
        delete v.etape; delete v.pct;
        Object.assign(v, { status: 'done', web: web.id, poster: poster.id, muted: true, crop45: true, nozoom: true, width: 1080, height: 1350, duration: r.duration, doneAt: Date.now() });
      } catch (err) { const i = liste.indexOf(v); if (i >= 0) liste.splice(i, 1); admErr.textContent = `${file.name} : ${(err && err.message) || 'vidéo illisible'}.`; }
      window.occupe--; if (liste === draftVideos) paintVideo();
    }
  });
  // ---------- « + Ajouter » dans les stories : photos et vidéos données à part, hors stock ----------
  const stId = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  document.getElementById('st-addp').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!ASSETS || !DB) { admStatus.textContent = 'L’ajout est réservé aux éditeurs.'; return; }
    let ok = 0;
    for (const [i, file] of files.entries()) {
      admStatus.textContent = `Ajout de la photo ${i + 1} / ${files.length}…`;
      try {
        const full = await toJpeg(file), o = await ASSETS.upload(full), now = Date.now();
        await DB.collection('stories').doc(stId()).set({ extra: true, noStory: true, kind: 'ajout', at: now, photoAt: now, hidePhotos: [], w: { fit: true, brand: 'Ajout', model: file.name.replace(/\.[^.]+$/, ''), ref: '', photos: [], storySrc: o.id, photoSrcs: [o.id] } });
        ok++;
      } catch (err) { admStatus.textContent = err && err.code === 'quota_or_state' ? 'Stockage plein.' : `${file.name} n’a pas pu être ajoutée.`; }
    }
    if (ok) admStatus.textContent = `${ok} photo${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''} : story photo + logo créée${ok > 1 ? 's' : ''}.`;
  });
  document.getElementById('st-addv').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    if (!ASSETS || !DB) { admStatus.textContent = 'L’ajout est réservé aux éditeurs.'; return; }
    admStatus.textContent = 'Stories vidéo + logo en pause : aucune vidéo ajoutée.';
  });
  async function kickVideo(wid) {
    try {
      MCP = MCP || (await claude.use('mcp'));
      if (MCP && CFG.videoTrigger) await MCP.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: CFG.videoTrigger, text: 'VIDEO ' + wid });
    } catch (e) { admStatus.textContent = 'Vidéo enregistrée : sa préparation démarrera à la prochaine mise à jour automatique (autorisez « Claude Code Remote » pour la lancer tout de suite).'; }
  }
  // ---------- mise en ligne du site public ----------
  const pubTxt = document.getElementById('pub-txt'), pubBtn = document.getElementById('pub-btn');
  let SYNC = null, CFG = {}, MCP = null;
  const when = (t) => new Date(t).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long' }) + ' à ' + new Date(t).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
  function paintPub() {
    if (!SYNC && !ALL) return;
    const s = SYNC || {}, last = s.doneAt || 0;
    const pending = (ALL || []).filter((w) => (w.updated || 0) > last || (w.deleted && (w.deletedAt || 0) > last)).length;
    const running = (s.status === 'requested' || s.status === 'running') && Date.now() - (s.requestedAt || s.startedAt || 0) < 30 * 60e3;
    pubBtn.disabled = running;
    if (running) { pubTxt.innerHTML = `<span class="run" aria-hidden="true"></span>Mise en ligne en cours… le site public sera à jour d’ici quelques minutes.`; return; }
    const head = last ? `Dernière mise en ligne le ${when(last)}${s.count ? ` · ${s.count} montres en ligne` : ''}.` : 'Aucune mise en ligne depuis cet espace pour l’instant.';
    const err = s.status === 'error' ? ' <b>La dernière tentative a échoué : réessayez.</b>' : '';
    pubTxt.innerHTML = head + (pending ? ` <b>${pending} modification${pending > 1 ? 's' : ''} en attente.</b>` : last ? ' Tout est à jour.' : '') + err;
  }
  pubBtn.addEventListener('click', async () => {
    if (!DB || !canWrite) return;
    pubBtn.disabled = true;
    try {
      await DB.collection('config').doc('sync').set({ ...(SYNC || {}), status: 'requested', requestedAt: Date.now() });
      MCP = MCP || (await claude.use('mcp'));
      if (!MCP) throw new Error('mcp');
      await MCP.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: CFG.trigger, text: 'SYNC' });
      admStatus.textContent = 'Mise en ligne lancée.';
    } catch (e) {
      admStatus.textContent = (e && e.message) || 'Le lancement n’a pas abouti. Réessayez.';
      try { await DB.collection('config').doc('sync').set({ ...(SYNC || {}), status: (SYNC && SYNC.status === 'error') ? 'error' : 'done' }); } catch (e2) {}
      pubBtn.disabled = false;
    }
  });

  // ---- ménage automatique de l'espace de stockage (1 Go) ----
  // supprime les photos et vidéos qu'aucune fiche ni story n'utilise plus, et celles des montres retirées depuis plus de 30 jours
  let swept = false;
  async function sweep() {
    if (swept || !ASSETS || !DB) return; swept = true;
    try {
      const all = async (c) => { const q = await DB.collection(c).limit(1000).get(); const d = (q.docs || []).map((x) => ({ id: x.id, ...(x.data() || {}) })); if (d.length >= 1000) throw new Error('trop de fiches : ménage annulé par prudence'); return d; };
      const [ws, ss, xs] = await Promise.all([all('watches'), all('stories'), all('xvideos')]);
      if (!ALL || ws.length < ALL.length) return;   // lecture incomplète : on ne touche à rien
      let cfg = []; try { cfg = await all('config'); } catch (e) {}
      const limit = Date.now() - 30 * 24 * 3600 * 1000;
      const purge = ws.filter((w) => w.deleted && w.deletedAt && w.deletedAt < limit);
      const pid = new Set(purge.map((w) => w.id));
      const keepDocs = [...ws.filter((w) => !pid.has(w.id)), ...ss.filter((x) => ![...pid].some((id) => JSON.stringify(x).includes(id))), ...xs, ...cfg];
      const used = new Set((JSON.stringify(keepDocs).match(/[0-9a-f]{32}/g)) || []);
      // vidéo du site déjà recopiée sur le site public et le site de travail : l'exemplaire du stock n'est plus utile
      for (const w of ws) for (const v of [...(w.videos || []), ...(w.video ? [w.video] : [])]) if (v && v.webGh && v.web) used.delete(v.web);
      const old = Date.now() - 24 * 3600 * 1000;   // jamais un fichier de moins de 24 h (envoi ou traitement en cours)
      const r = await ASSETS.list();
      for (const a of (r && r.assets) || []) {
        const t = Date.parse(a.createdAt || '') || 0;
        if (!used.has(a.id) && t && t < old) { try { await ASSETS.delete(a.id); } catch (e) {} }
      }
      for (const x of ss) if ([...pid].some((id) => JSON.stringify(x).includes(id))) { try { await DB.collection('stories').doc(x.id).delete(); } catch (e) {} }
      for (const w of purge) { try { await DB.collection('watches').doc(w.id).delete(); } catch (e) {} }
    } catch (e) {}
  }

  (async () => {
    if (!window.claude || typeof window.claude.use !== 'function') { admStatus.textContent = 'Base indisponible ici : ouvrez Stock Machiavelli depuis Claude.'; return; }
    const [db, user, assets] = await Promise.all([claude.use('db'), claude.use('user'), claude.use('assets')]);
    DB = db; ASSETS = assets;
    canWrite = !!(user && (await user.canEdit()));
    document.getElementById('adm-locked').hidden = canWrite;
    document.getElementById('adm-main').hidden = !canWrite;
    if (!db) { admStatus.textContent = 'Connectez-vous pour accéder à la base du stock.'; return; }
    claude.use('downloads').then((d) => { DL = d; }).catch(() => {});
    if (canWrite) { db.collection('config').doc('app').get().then((d) => { CFG = (d.exists && d.data()) || {}; }).catch(() => {});
      db.collection('config').doc('sync').onSnapshot((d) => { SYNC = (d.exists && d.data()) || {}; paintPub(); }, () => {});
      db.collection('config').doc('stories').onSnapshot((d) => { PAUSE = (d.exists && d.data()) || null; const n = document.getElementById('st-pause'); if (n) { n.hidden = !storiesPaused(); n.textContent = storiesPaused() ? ((PAUSE.keep || []).includes('fiche') ? `Stories photo + logo et vidéo + logo en pause${PAUSE.until ? ' jusqu’au ' + new Date(PAUSE.until).toLocaleDateString('fr-BE') : ''} : seule la story fiche est créée.` : `Génération des stories en pause${PAUSE.until ? ' jusqu’au ' + new Date(PAUSE.until).toLocaleDateString('fr-BE') : ''} : les fiches ajoutées ou modifiées ne créent aucune story.`) : ''; } }, () => {}); }
    if (canWrite) db.collection('xvideos').onSnapshot((snap) => { XV = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })); if (!stPage.hidden) { paintVideoStories(); paintStTiles(); } }, () => {});
    if (canWrite) db.collection('stories').onSnapshot((snap) => {
      STORIES = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })).filter((x) => x.w && x.w.brand).sort((p, q) => (q.at || 0) - (p.at || 0));
      paintStories();
    }, () => {});
    const timer = setTimeout(() => { if (!ALL) admStatus.textContent = 'La base ne répond pas encore. Rechargez la page.'; }, 10000);
    db.collection('watches').onSnapshot((snap) => {
      clearTimeout(timer);
      ALL = snap.docs.map(docToWatch);
      if (!snap.metadata.fromCache && canWrite) setTimeout(sweep, 4000);
      if (!snap.metadata.fromCache) admStatus.textContent = canWrite ? `${ALL.filter((w) => !w.deleted).length} montres au stock.` : '';
      paintAdmin(); paintPub(); if (!stPage.hidden) { paintVideoStories(); paintStTiles(); }
    }, () => { clearTimeout(timer); admStatus.textContent = 'Connexion à la base interrompue. Rechargez la page.'; });
  })();
})();
