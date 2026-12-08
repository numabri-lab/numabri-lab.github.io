// ゲームの変異カウンターは「32bit整数」(−2,147,483,648 〜 2,147,483,647) で記録される。
// 上限を超えると反転してマイナスになる (オーバーフロー)。ここではゲームと同じ計算をする。

export const INT32_MAX = 2147483647;
export const INT32_MIN = -2147483648;
/** 2^31。カウンターがこの値以上になる足し算をすると、マイナスに反転する */
export const OVERFLOW_AT = 2147483648;

/** 数を 32bit整数として扱う (範囲外なら反転させる) */
export function toInt32(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.trunc(x) | 0;
}

/** 32bit整数どうしの足し算 (ゲームと同じく、上限を超えると反転する) */
export function addInt32(a, b) {
  return (toInt32(a) + toInt32(b)) | 0;
}

/** 数を「1,234,567」のように3桁区切りで表示する */
export function formatInt(n) {
  return Number(n).toLocaleString('ja-JP');
}
