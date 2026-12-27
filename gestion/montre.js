// Repris de la page « Stock Machiavelli » : mêmes diamètres, même conversion et même centrage des photos.
const isHeic = (f) => /\.(heic|heif)$/i.test(f.name || '') || /image\/hei[cf]/i.test(f.type || '');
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
  async function decodeImage(blob) {
    try { return await createImageBitmap(blob); }
    catch (e) { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); } }
  }
  async function toJpeg(file) {
    let src;
    try { src = await decodeImage(file); }
    catch (e) {
      if (!isHeic(file)) throw e;
      const { heicTo } = await import('/vendor/heic-to-1.6.6.min.js');   // décodeur HEIC (navigateurs qui ne lisent pas ce format)
      src = await decodeImage(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
    }
    const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, 1920 / Math.max(w, h), 1080 / Math.min(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('jpeg'))), 'image/jpeg', 0.9));
    return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  }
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
export { guessDia, decodeImage, toJpeg, cropDial };
