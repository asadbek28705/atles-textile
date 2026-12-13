/* Garment recolouring on <canvas>.
   Each product photo has a ready-made mask (assets/pN-mask.png, made with Apple Vision "lift subject"):
     red channel   = how much of the pixel is garment (0..255, soft edges),
     green channel = garment id * 40 (two garments in one photo get different ids).
   The garment brightness is normalised per garment, so folds and shadows stay while the colour changes.
   Needs the page to be served over http(s) (same origin), not opened as file://. */
window.Colorize = (() => {
  const MAX = 900;

  function pixels(img, w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', {willReadFrequently: true});
    cx.drawImage(img, 0, 0, w, h);
    return cx.getImageData(0, 0, w, h);
  }

  // Otsu threshold on a list of luminance values (0..1)
  function otsu(v) {
    const hist = new Array(64).fill(0);
    v.forEach(x => hist[Math.min(63, (x * 64) | 0)]++);
    let total = v.length, sum = 0; hist.forEach((c, i) => sum += i * c);
    let sumB = 0, wB = 0, best = 0, th = 32;
    for (let i = 0; i < 64; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
      if (between > best) { best = between; th = i; }
    }
    return (th + 0.5) / 64;
  }

  function prepare(img, maskImg, opt) {
    opt = Object.assign({minSpread: 0.2, split: false}, opt || {});
    const s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s), n = w * h;
    const src = pixels(img, w, h), d = src.data;
    const md = pixels(maskImg, w, h).data;

    const mask = new Float32Array(n), id = new Uint8Array(n), L = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let a = md[i * 4] / 255;
      a = Math.max(0, Math.min(1, (a - 0.15) / 0.7)); // tighten the soft edge a little: no colour halo outside
      mask[i] = a;
      id[i] = Math.round(md[i * 4 + 1] / 40);
      L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    }

    // two garments of different shade merged into one id (e.g. navy + grey shorts): split by brightness
    if (opt.split) {
      const v = []; for (let i = 0; i < n; i += 2) if (mask[i] > 0.9) v.push(L[i]);
      const th = otsu(v);
      // coarse vote, so thin details (drawstrings) follow the garment they sit on
      const B = 24, gw = Math.ceil(w / B), gh = Math.ceil(h / B), dark = new Float32Array(gw * gh), cnt = new Float32Array(gw * gh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (mask[i] < 0.9) continue;
        const g = ((y / B) | 0) * gw + ((x / B) | 0); cnt[g]++; if (L[i] < th) dark[g]++;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!id[i]) continue;
        const g = ((y / B) | 0) * gw + ((x / B) | 0);
        id[i] = cnt[g] && dark[g] / cnt[g] > 0.5 ? 1 : 2;
      }
    }

    // brightness statistics per garment id: median -> 0.5, p5..p95 -> about 0.22..0.78
    const groups = {};
    for (let i = 0; i < n; i += 2) if (id[i] && mask[i] > 0.9) (groups[id[i]] = groups[id[i]] || []).push(L[i]);
    const par = {};
    Object.keys(groups).forEach(k => {
      const v = groups[k].sort((a, b) => a - b), q = p => v[Math.min(v.length - 1, Math.floor(p * v.length))];
      par[k] = {med: q(0.5), k: 0.56 / Math.max(opt.minSpread, q(0.95) - q(0.05))};
    });
    const any = par[Object.keys(par)[0]] || {med: 0.5, k: 1};
    const N = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const c = par[id[i]] || any;
      N[i] = Math.max(0.03, Math.min(0.98, 0.5 + (L[i] - c.med) * c.k));
    }
    return {w, h, src, mask, N};
  }

  function hex(c) { c = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16) / 255); }

  function paint(canvas, P, color) {
    canvas.width = P.w; canvas.height = P.h;
    const cx = canvas.getContext('2d');
    if (!color) { cx.putImageData(P.src, 0, 0); return; }
    const out = cx.createImageData(P.w, P.h), o = out.data, s = P.src.data;
    const [r, g, b] = hex(color);
    // light target colours (white, cream): soften the contrast so the fabric grain does not look noisy
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b, con = lum > 0.8 ? 0.5 : lum > 0.6 ? 0.8 : 1;
    for (let i = 0, n = P.w * P.h; i < n; i++) {
      const m = P.mask[i], j = i * 4;
      if (m <= 0) { o[j] = s[j]; o[j + 1] = s[j + 1]; o[j + 2] = s[j + 2]; o[j + 3] = 255; continue; }
      const l = 0.5 + (P.N[i] - 0.5) * con;
      // below mid-tone: darken the colour; above: lift it towards white (keeps folds and highlights)
      let R, G, B;
      if (l < 0.5) { const t = l * 2; R = r * t; G = g * t; B = b * t; }
      else { const t = (l - 0.5) * 2 * 0.85; R = r + (1 - r) * t; G = g + (1 - g) * t; B = b + (1 - b) * t; }
      o[j]     = s[j]     * (1 - m) + R * 255 * m;
      o[j + 1] = s[j + 1] * (1 - m) + G * 255 * m;
      o[j + 2] = s[j + 2] * (1 - m) + B * 255 * m;
      o[j + 3] = 255;
    }
    cx.putImageData(out, 0, 0);
  }

  return {prepare, paint};
})();
