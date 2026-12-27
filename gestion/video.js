// Prépare une vidéo dans le navigateur, comme le faisait la tâche automatique : sans le son, sans zoom,
// cadre 4:5 de toute la hauteur centré sur le cadran, 1080 × 1350, 30 images/s au plus, 18 Mo au plus.
import { Input, Output, Conversion, ALL_FORMATS, BlobSource, BufferTarget, Mp4OutputFormat, CanvasSink, canEncodeVideo } from '/vendor/mediabunny-1.66.8.min.mjs';
const pair = (n) => Math.max(2, Math.round(n / 2) * 2), borne = (n, a, b) => Math.min(Math.max(n, a), b), milieu = (t) => [...t].sort((a, b) => a - b)[Math.floor(t.length / 2)];
export async function preparer(file, detecter, suivi) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    let piste; try { piste = await input.getPrimaryVideoTrack(); } catch { throw new Error('format non reconnu'); }
    if (!piste) throw new Error('aucune image trouvée');
    if (!(await piste.canDecode())) throw new Error('ce navigateur ne lit pas ce format : réessayez avec Safari, sur iPhone ou Mac');
    const W = await piste.getDisplayWidth(), H = await piste.getDisplayHeight(), debut = Math.max(0, await piste.getFirstTimestamp()), duree = (await piste.computeDuration()) - debut;
    if (duree > 180) throw new Error('3 minutes maximum');
    const vues = new CanvasSink(piste, { width: 320 }), cx = [], cy = [];
    for (let i = 0; i < 8; i++) { const v = await vues.getCanvas(debut + duree * (i + .5) / 8); if (v) { const d = detecter(v.canvas); cx.push(d.cx); cy.push(d.cy); } }
    const X = (cx.length ? milieu(cx) : .5) * W, Y = (cy.length ? milieu(cy) : .5) * H, large = W / H > .8;
    const width = large ? pair(H * .8) : W, height = large ? H : pair(W * 1.25), left = large ? Math.round(borne(X - width / 2, 0, W - width)) : 0, top = large ? 0 : Math.round(borne(Y - height / 2, 0, H - height));
    const bitrate = Math.round(Math.min(5e6, 17e6 * 8 / Math.max(duree, 1)));
    if (!(await canEncodeVideo('avc', { width: 1080, height: 1350, bitrate }))) throw new Error('ce navigateur ne sait pas préparer les vidéos : réessayez avec Safari ou Chrome à jour');
    const stats = await piste.computePacketStats(90).catch(() => null), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const conv = await Conversion.init({ input, output, audio: { discard: true }, tags: {}, video: { crop: { left, top, width, height }, width: 1080, height: 1350, fit: 'fill', codec: 'avc', bitrate, forceTranscode: true, allowTransformationMetadata: false, ...(stats && stats.averagePacketRate > 31 ? { frameRate: 30 } : {}) } });
    if (!conv.isValid) throw new Error('cette vidéo ne peut pas être préparée ici');
    conv.onProgress = (p) => suivi(p); await conv.execute();
    const web = new File([output.target.buffer], 'web.mp4', { type: 'video/mp4' });
    const fin = new Input({ formats: ALL_FORMATS, source: new BlobSource(web) }), p2 = await fin.getPrimaryVideoTrack(), im = await new CanvasSink(p2, { width: 1080, height: 1350, fit: 'fill' }).getCanvas(duree > 1.2 ? 1 : await p2.getFirstTimestamp());
    const poster = await new Promise((ok) => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; c.getContext('2d').drawImage(im.canvas, 0, 0); c.toBlob(ok, 'image/jpeg', .9); }); fin.dispose?.();
    return { web, poster: new File([poster], 'poster.jpg', { type: 'image/jpeg' }), duration: Math.round(duree * 100) / 100 };
  } finally { input.dispose?.(); }
}
