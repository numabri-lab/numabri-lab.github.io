// 変異ブリーディングの計算 (画面を持たない部品。テストからも使う)。
//
// 前提とするゲーム仕様 (ark.wiki.gg「Mutations」ページ、ASB のソースコードで確認):
// - 子1体ごとに変異の抽選が3回ある。1回ごとに
//     ① 変異するステータスを1つ選ぶ (その生物でレベルが入るステータスから均等に)
//     ② 変異の出どころの親を選ぶ (そのステータスが強い方の親が55%、弱い方が45%)
//     ③ 出どころの親の変異カウンター合計が「20未満」なら、2.5%で変異が起きる
// - 両親とも20未満なら、子1体で1回以上変異が起きる確率は約7.31%
// - 変異1回で、そのステータスの変異レベルが +2 (ASA)
// - 子のカウンター: 母系 = 母の合計 (+母が出どころの新しい変異数)、父系 = 父の合計 (+父が出どころの新しい変異数)
// - ASA では、55%で「両親の高い方の野生レベル＋高い方の変異レベル」、45%で「低い方どうし」を受け継ぐ
// - カウンターは32bit整数。上限を超えるとマイナスに反転 (オーバーフロー, OF) し、「20未満」扱いで再び変異の出どころになれる

import { addInt32, OVERFLOW_AT } from './int32.js';

export const MUTATION_CHANCE_PER_ROLL = 0.025;
export const MUTATION_ROLLS = 3;
export const PROB_HIGHER = 0.55;
export const COUNTER_LIMIT = 20;
export const LEVELS_PER_MUTATION = 2;
export const MAX_MUTATED_LEVEL = 254;
export const MAX_MUTATIONS = 127;
/** 変異が出たメスから、変異を受け継いだオスの子が生まれる確率 (受け継ぐ55% × オス50%) */
export const TRANSFER_CHANCE = PROB_HIGHER * 0.5;

/** 変異カウンターの合計 (母系＋父系、ゲームと同じく32bitで計算) */
export function counterTotal(c) {
  return addInt32(c.mutMat, c.mutPat);
}

/** カウンター合計の判定 */
export function counterCategory(total) {
  if (total < 0) return 'of';
  if (total === 0) return 'clean';
  if (total < COUNTER_LIMIT) return 'ok';
  return 'over';
}

export const CATEGORY_LABELS = {
  clean: 'クリーン',
  ok: '20未満',
  over: '20以上',
  of: 'OF済み',
};

export const CATEGORY_HELP = {
  clean: 'カウンター合計が0。変異の出どころになれます。',
  ok: 'カウンター合計が20未満。変異の出どころになれます。',
  over: 'カウンター合計が20以上。この個体からは変異が起きません（相手が20未満なら、相手から変異が起きることはあります）。',
  of: 'カウンターが反転してマイナスになった個体。「20未満」扱いなので、再び変異の出どころになれます。',
};

/** 変異の出どころになれるか (合計が20未満。マイナスも含む) */
export function canBeSource(total) {
  return total < COUNTER_LIMIT;
}

/** ステータスの変異レベル (記録がなければ 0) */
export function mutatedLevel(c, stat) {
  return c.levelsMutated ? c.levelsMutated[stat] ?? 0 : 0;
}

/** ステータスの野生レベル (記録がなければ 0) */
export function wildLevel(c, stat) {
  return c.levelsWild ? c.levelsWild[stat] ?? 0 : 0;
}

/** 変異レベルから変異回数を出す (変異1回で +2) */
export function mutationsFromLevel(level) {
  return Math.floor(Math.max(0, level) / LEVELS_PER_MUTATION);
}

/** 確率 p の出来事が、confidence (例 0.9) の確率で1回は起きるまでに必要な回数 */
export function triesFor(p, confidence = 0.9) {
  if (!(p > 0)) return Infinity;
  if (p >= 1) return 1;
  return Math.ceil(Math.log(1 - confidence) / Math.log(1 - p));
}

/** 確率 p の出来事が起きるまでの平均回数 */
export function averageTries(p) {
  if (!(p > 0)) return Infinity;
  return 1 / p;
}

/**
 * 1個の卵で「目的ステータスに新しい変異が乗り、しかも今までの変異も受け継いだ子」が生まれる確率。
 * @param {object} o
 * @param {number} o.statCount 変異が入りうるステータスの数 (生物ごとの mutableStats の数。今の4種はどれも6)
 * @param {number} o.fatherMut 父の目的ステータスの変異レベル
 * @param {number} o.motherMut 母の目的ステータスの変異レベル
 * @param {number} o.fatherStrength 父の目的ステータスの強さ (野生＋変異レベル)
 * @param {number} o.motherStrength 母の目的ステータスの強さ (野生＋変異レベル)
 * @param {boolean} o.fatherOk 父が変異の出どころになれるか (カウンター20未満)
 * @param {boolean} o.motherOk 母が変異の出どころになれるか
 */
export function targetMutationChance(o) {
  let pFather;
  if (o.fatherStrength > o.motherStrength) pFather = PROB_HIGHER;
  else if (o.fatherStrength < o.motherStrength) pFather = 1 - PROB_HIGHER;
  else pFather = 0.5;
  const pMother = 1 - pFather;
  const pSourceOk = (o.fatherOk ? pFather : 0) + (o.motherOk ? pMother : 0);
  const perRoll = (1 / o.statCount) * pSourceOk * MUTATION_CHANCE_PER_ROLL;
  const pAtLeastOne = 1 - (1 - perRoll) ** MUTATION_ROLLS;
  // 高い方の変異レベルを受け継ぐ確率。同じなら気にしなくてよい。
  const pKeep = o.fatherMut === o.motherMut ? 1 : PROB_HIGHER;
  return { perRoll, pAtLeastOne, pKeep, pSuccess: pAtLeastOne * pKeep, pSourceOk };
}

/** 両親とも変異の出どころになれるとき、子1体で1回以上変異が起きる確率 (約7.31%) */
export const ANY_MUTATION_CHANCE = 1 - (1 - MUTATION_CHANCE_PER_ROLL) ** MUTATION_ROLLS;

/**
 * カウンター合計 s1 の子が生まれてから、きょうだいどうしを掛け続けて
 * 何世代目でカウンターがマイナスに反転するか。
 * 1世代目 = 最初の掛け合わせで生まれる子 (合計 s1)。そのあとは毎世代2倍になる。
 */
export function generationsToOverflow(s1) {
  if (!(s1 > 0)) return Infinity;
  let g = 1;
  let s = s1;
  while (s < OVERFLOW_AT) {
    s *= 2;
    g++;
  }
  return g;
}

/** サーバー倍率から、1世代 (卵が孵って大人になるまで) にかかる日数の目安を出す */
export function daysPerGeneration(species, sm) {
  const b = species.breeding;
  if (!b) return null;
  const hatch = sm?.eggHatchSpeed ?? 1;
  const mature = sm?.babyMatureSpeed ?? 1;
  return (b.incubationSec / hatch + b.maturationSec / mature) / 86400;
}

/** 交配の間隔 (メスが次に交配できるまで) の平均時間の目安 (時間) */
export function hoursPerMatingCycle(species, sm) {
  const b = species.breeding;
  if (!b) return null;
  const mult = sm?.matingInterval ?? 1;
  return ((b.matingCooldownMinSec + b.matingCooldownMaxSec) / 2) * mult / 3600;
}

export function pct(p, digits = null) {
  if (!Number.isFinite(p)) return '—';
  const v = p * 100;
  const d = digits ?? (v >= 10 ? 1 : v >= 1 ? 2 : 3);
  return `${v.toFixed(d)}%`;
}

export function round1(x) {
  if (!Number.isFinite(x)) return '—';
  return x >= 100 ? Math.round(x).toLocaleString('ja-JP') : (Math.round(x * 10) / 10).toString();
}

export function fmtSigned(n) {
  return Number(n).toLocaleString('ja-JP');
}
