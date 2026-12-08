// 色IDから、名前・画面用の色を調べるための部品。
import { COLOR_TABLE } from './data/colors.js';

const byId = new Map();
for (const [id, name, hex, dye] of COLOR_TABLE) {
  byId.set(id, { id, name, hex, dye, known: true });
}

// 特別な色ID
// 0   … 色が設定されていない (ゲームでは元のテクスチャのまま)
// 255 … ASA の「未定義」の色 (ゲームでは白く表示される)
const SPECIAL = {
  0: { id: 0, name: '色なし', hex: '#7F7F7F', dye: false, known: true, special: true },
  255: { id: 255, name: '未定義の色（白く見えます）', hex: '#FFFFFF', dye: false, known: true, special: true },
};

/** 色IDの情報を返す。表にないIDでも必ず何かを返す。 */
export function getColor(id) {
  const n = Number(id);
  if (SPECIAL[n]) return SPECIAL[n];
  const c = byId.get(n);
  if (c) return c;
  return { id: n, name: '不明な色', hex: '#7F7F7F', dye: false, known: false };
}

/** 色IDを「12 Light Red」のような表示用の文字にする */
export function colorLabel(id) {
  const c = getColor(id);
  return `${c.id} ${c.name}${c.dye ? '（染料色）' : ''}`;
}

/** "#RRGGBB" を [r, g, b] (0〜255) にする */
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** 背景色に対して読みやすい文字色 (黒か白) を返す */
export function textColorOn(hex) {
  const [r, g, b] = hexToRgb(hex);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 150 ? '#111' : '#fff';
}
