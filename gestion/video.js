// Prépare une vidéo dans le navigateur, comme le faisait la tâche automatique : sans le son, sans zoom,
// cadre 4:5 de toute la hauteur centré sur le cadran, 1080 × 1350, 30 images/s au plus, 18 Mo au plus.
import { Input, Output, ALL_FORMATS, BlobSource, BufferTarget, Mp4OutputFormat, CanvasSink, CanvasSource, canEncodeVideo } from '/vendor/mediabunny-1.66.8.min.mjs';
const pair = (n) => Math.max(2, Math.round(n / 2) * 2), borne = (n, a, b) => Math.min(Math.max(n, a), b), milieu = (t) => [...t].sort((a, b) => a - b)[Math.floor(t.length / 2)];
export async function preparer(file, detecter, suivi) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    let piste; try { piste = await input.getPrimaryVideoTrack(); } catch { throw new Error('format non reconnu'); }
    if (!piste) throw new Error('aucune image trouvée');
    if (!(await piste.canDecode())) throw new Error('ce navigateur ne lit pas ce format : réessayez avec Safari, sur iPhone ou Mac');
    const debut = Math.max(0, await piste.getFirstTimestamp()), duree = (await piste.computeDuration()) - debut;
    if (duree > 180) throw new Error('3 minutes maximum');
    // chaque image est d'abord dessinée en entier et à l'endroit, puis découpée : certains appareils ignorent
    // une découpe demandée directement sur la vidéo et tassent toute l'image dans le cadre
    const vues = new CanvasSink(piste), cx = [], cy = []; let W = 0, H = 0;
    for (let i = 0; i < 8; i++) { const v = await vues.getCanvas(debut + duree * (i + .5) / 8); if (v) { W = v.canvas.width; H = v.canvas.height; const d = detecter(v.canvas); cx.push(d.cx); cy.push(d.cy); } }
    if (!W || !H) throw new Error('aucune image lisible');
    const X = milieu(cx) * W, Y = milieu(cy) * H, large = W / H > .8;
    const width = large ? pair(H * .8) : W, height = large ? H : pair(W * 1.25), left = large ? Math.round(borne(X - width / 2, 0, W - width)) : 0, top = large ? 0 : Math.round(borne(Y - height / 2, 0, H - height));
    const bitrate = Math.round(Math.min(5e6, 17e6 * 8 / Math.max(duree, 1)));
    if (!(await canEncodeVideo('avc', { width: 1080, height: 1350, bitrate }))) throw new Error('ce navigateur ne sait pas préparer les vidéos : réessayez avec Safari ou Chrome à jour');
    const cadre = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 }), g = cadre.getContext('2d'); g.imageSmoothingQuality = 'high';
    const couper = (c) => { if (c.width !== W || c.height !== H) throw new Error('le format change en cours de vidéo'); g.drawImage(c, left, top, width, height, 0, 0, 1080, 1350); };
    const mini = (src) => { const c = Object.assign(document.createElement('canvas'), { width: 36, height: 45 }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, 36, 45); return x.getImageData(0, 0, 36, 45).data; };
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), piste2 = new CanvasSource(cadre, { codec: 'avc', bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(piste2, { frameRate: 30 }); await output.start();
    const stats = await piste.computePacketStats(90).catch(() => null), n = Math.max(1, Math.round(duree * 30));
    const instants = (async function* () { for (let i = 0; i < n; i++) yield debut + i / 30; })();
    const images = stats && stats.averagePacketRate <= 31 ? vues.canvases(debut) : vues.canvasesAtTimestamps(instants);
    let i = 0, dernier = -1, poster = null, temoin = null;
    for await (const v of images) {
      const t = stats && stats.averagePacketRate <= 31 ? Math.round((v ? v.timestamp - debut : 0) * 30) : i; i++;
      if (!v || t <= dernier) continue;            // 30 images par seconde au plus
      couper(v.canvas); await piste2.add(t / 30, 1 / 30); dernier = t; suivi(Math.min(1, t / n));
      if (!poster && t >= Math.min(30, n - 1) - 1) { temoin = { t: t / 30, px: mini(cadre) }; poster = await new Promise((ok) => cadre.toBlob(ok, 'image/jpeg', .9)); }
    }
    if (!poster) { temoin = null; poster = await new Promise((ok) => cadre.toBlob(ok, 'image/jpeg', .9)); }
    await output.finalize();
    const web = new File([output.target.buffer], 'web.mp4', { type: 'video/mp4' });
    // contrôle : la vidéo obtenue doit montrer exactement le cadre voulu, sinon on n'envoie rien
    const fin = new Input({ formats: ALL_FORMATS, source: new BlobSource(web) });
    try {
      const im = temoin && await new CanvasSink(await fin.getPrimaryVideoTrack()).getCanvas(temoin.t + .005);
      if (im) { const a = mini(im.canvas), b = temoin.px; let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(a[k] - b[k]); if (im.canvas.width !== 1080 || im.canvas.height !== 1350 || d / (a.length * .75) > 14) throw new Error('la préparation a déformé l’image : réessayez depuis un autre appareil'); }
    } finally { fin.dispose?.(); }
    return { web, poster: new File([poster], 'poster.jpg', { type: 'image/jpeg' }), duration: Math.round(duree * 100) / 100 };
  } finally { input.dispose?.(); }
}
