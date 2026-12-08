// 恐竜の画像に色を塗る部品。
// ASB (ARK Smart Breeding) と同じ方法 (SpeciesImages/CreatureColored.cs の ApplyColorsUnsafe) で塗る。
//
// マスク画像は、部位ごとに次の色で塗り分けられている:
//   部位0 = 赤、部位1 = 緑、部位2 = 青、部位3 = 水色 (緑＋青)、部位4 = 黄 (赤＋緑)、部位5 = 赤紫 (赤＋青)
// 各ピクセルで、その部位らしさ (0〜1) を計算し、元の画像に「グレインマージ」
// (元の色 + 塗る色 − 128) で色を重ねる。

import { hexToRgb } from './colors.js';

const cache = new Map();

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像を読み込めませんでした: ${src}`));
    img.src = src;
  });
}

function toImageData(img, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

/** 生物の元画像とマスク画像を読み込む (一度読んだら覚えておく) */
export function loadSpeciesImages(species) {
  if (cache.has(species.id)) return cache.get(species.id);
  const p = (async () => {
    const [base, mask] = await Promise.all([loadImage(species.image.base), loadImage(species.image.mask)]);
    const w = base.naturalWidth;
    const h = base.naturalHeight;
    return { w, h, base: toImageData(base, w, h), mask: toImageData(mask, w, h) };
  })();
  cache.set(species.id, p);
  return p;
}

/** マスクの色 (r, g, b) から、部位 region らしさ (0〜1) を出す。ASB と同じ式。 */
export function regionOpacity(region, r, g, b) {
  switch (region) {
    case 0: return Math.max(0, r - g - b) / 255;
    case 1: return Math.max(0, g - r - b) / 255;
    case 2: return Math.max(0, b - r - g) / 255;
    case 3: return Math.min(g, b) / 255;
    case 4: return Math.min(r, g) / 255;
    case 5: return Math.min(r, b) / 255;
    default: return 0;
  }
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * 色を塗った画像データを作る。
 * @param {{w:number,h:number,base:ImageData,mask:ImageData}} imgs
 * @param {Object<number,string|null>} regionHex 部位番号 → "#RRGGBB" (塗らない部位は null)
 */
export function colorizeImageData(imgs, regionHex) {
  const { w, h, base, mask } = imgs;
  const out = new ImageData(new Uint8ClampedArray(base.data), w, h);
  const regions = [];
  for (let m = 0; m < 6; m++) {
    const hex = regionHex[m];
    if (hex) regions.push([m, hexToRgb(hex)]);
  }
  if (!regions.length) return out;
  const d = out.data;
  const md = mask.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue; // 透明な部分は塗らない
    const r = md[i];
    const g = md[i + 1];
    const b = md[i + 2];
    let fr = d[i];
    let fg = d[i + 1];
    let fb = d[i + 2];
    for (const [m, rgb] of regions) {
      const o = regionOpacity(m, r, g, b);
      if (o === 0) continue;
      const rMix = clamp255(fr + rgb[0] - 128);
      const gMix = clamp255(fg + rgb[1] - 128);
      const bMix = clamp255(fb + rgb[2] - 128);
      fr = (o * rMix + (1 - o) * fr) | 0;
      fg = (o * gMix + (1 - o) * fg) | 0;
      fb = (o * bMix + (1 - o) * fb) | 0;
    }
    d[i] = fr;
    d[i + 1] = fg;
    d[i + 2] = fb;
  }
  return out;
}

/** キャンバスに色を塗った恐竜を描く */
export async function drawColoredCreature(canvas, species, regionHex) {
  const imgs = await loadSpeciesImages(species);
  canvas.width = imgs.w;
  canvas.height = imgs.h;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(colorizeImageData(imgs, regionHex), 0, 0);
}
