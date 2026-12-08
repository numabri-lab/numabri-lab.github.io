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
import { isBreedable } from './asb.js';

export const MUTATION_CHANCE_PER_ROLL = 0.025;
export const MUTATION_ROLLS = 3;
export const PROB_HIGHER = 0.55;
export const COUNTER_LIMIT = 20;
export const LEVELS_PER_MUTATION = 2;
export const MAX_MUTATED_LEVEL = 254;
export const MAX_MUTATIONS = 127;
/** 「クリーンなメス」の目安の数 */
export const RECOMMENDED_FEMALES = 10;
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
 * @param {number} o.statCount 変異が入りうるステータスの数 (TEK ギガは6)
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

export const STAGES = [
  {
    id: 'prepare',
    title: '準備',
    summary: '積み上げ役のオス1体と、クリーンなメス（カウンター0）をできるだけ多くそろえます。',
  },
  {
    id: 'stack',
    title: '通常の積み上げ',
    summary: 'オスのカウンターが20未満のあいだ、オス×クリーンなメスで変異を積み上げます。変異が出たオスと交代していきます。',
  },
  {
    id: 'of-grow',
    title: 'OF用の系統づくり（並行作業）',
    summary: 'オスのカウンターが20以上になると当たりが出にくくなります。別の系統で、きょうだいどうしを掛け続けてカウンターを倍々に増やし、マイナスに反転させます。',
  },
  {
    id: 'of-transfer',
    title: '積み上げをOF個体へ移す',
    summary: '反転した（OF済みの）個体と積み上げ役のオスを掛けて、変異の積み上げとマイナスのカウンターを両方持つオスを作ります。',
  },
  {
    id: 'of-stack',
    title: 'OF個体で積み上げ（127回まで）',
    summary: 'OF済みのオス×クリーンなメスで、当たりの出やすさを元に戻して積み上げを続けます。',
  },
  {
    id: 'done',
    title: '完成',
    summary: '目的ステータスの変異が127回（変異レベル254）に到達。そのステータスの積み上げはここで止めます。',
  },
];

function byName(a, b) {
  return a.name.localeCompare(b.name, 'ja', { numeric: true });
}

/**
 * 手持ちの状況から、変異ブリーディングの現在地・次にやることを計算する。
 * @param {object} o
 * @param {Array} o.creatures 対象の生物の個体 (補正を反映済み)
 * @param {object} o.species 生物の情報
 * @param {number} o.stat 目的ステータスの番号
 * @param {string|null} o.stackMaleGuid 積み上げ役のオス (null なら自動で選ぶ)
 * @param {string|null} o.transferMaleGuid 乗せ換え用のオス (null なら自動で選ぶ)
 * @param {object} o.serverMultipliers サーバー倍率
 */
export function analyzeMutation(o) {
  const { species, stat } = o;
  const statCount = species.mutableStats.length;
  const list = o.creatures.filter((c) => !c.placeholder);

  const rows = list.map((c) => {
    const level = mutatedLevel(c, stat);
    const total = counterTotal(c);
    return {
      c,
      level,
      mutations: mutationsFromLevel(level),
      strength: level + wildLevel(c, stat),
      total,
      category: counterCategory(total),
      breedable: isBreedable(c),
      levelUnknown: !c.levelsMutated,
      roles: [],
    };
  });
  const rowByGuid = new Map(rows.map((r) => [r.c.guid, r]));
  const males = rows.filter((r) => r.breedable && r.c.sex === 'male');
  const females = rows.filter((r) => r.breedable && r.c.sex === 'female');

  // --- 積み上げ役のオス ---
  let stackMale = o.stackMaleGuid ? males.find((r) => r.c.guid === o.stackMaleGuid) ?? null : null;
  const autoStackMale = [...males].sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    const aOk = canBeSource(a.total) ? 1 : 0;
    const bOk = canBeSource(b.total) ? 1 : 0;
    if (bOk !== aOk) return bOk - aOk;
    const aOf = a.total < 0 ? 1 : 0;
    const bOf = b.total < 0 ? 1 : 0;
    if (bOf !== aOf) return bOf - aOf;
    return a.total - b.total;
  })[0] ?? null;
  const stackMalePinned = !!stackMale;
  if (!stackMale) stackMale = autoStackMale;
  const L = stackMale ? stackMale.level : 0;
  const M = mutationsFromLevel(L);
  const stackOf = stackMale ? stackMale.total < 0 : false;

  // --- 乗せ換え用のオス (変異が出たメスから、オスへ変異を移すときに使う) ---
  let transferMale = o.transferMaleGuid
    ? males.find((r) => r.c.guid === o.transferMaleGuid && r !== stackMale) ?? null
    : null;
  if (!transferMale) {
    transferMale = males
      .filter((r) => r !== stackMale && r.total >= 0)
      .sort((a, b) => a.total - b.total || a.level - b.level)[0] ?? null;
  }

  // --- メスの分類 ---
  const pendingFemales = females.filter((r) => stackMale && r.level > L).sort((a, b) => b.level - a.level);
  const poolFemales = females.filter((r) => !pendingFemales.includes(r));
  const cleanFemales = poolFemales.filter((r) => r.total === 0);
  // 積み上げに使えるメス: 変異の出どころになれる (20未満)。
  // ただし積み上げ役が OF 済みなら、OF 済みのメスは使わない (子のカウンターが反転してプラスに戻るため)。
  const usableFemales = poolFemales.filter((r) => canBeSource(r.total) && !(stackOf && r.total < 0));
  const overFemales = poolFemales.filter((r) => r.total >= COUNTER_LIMIT);
  const ofFemalesDanger = stackOf ? poolFemales.filter((r) => addInt32(stackMale.total, r.total) >= 0 && r.total < 0) : [];

  // もっと変異の多いオス (積み上げ役を手動で選んだときだけ起こりうる)
  const betterMales = males.filter((r) => stackMale && r !== stackMale && r.level > L);

  // 役割の印
  if (stackMale) stackMale.roles.push('stack');
  if (transferMale) transferMale.roles.push('transfer');
  for (const r of pendingFemales) r.roles.push('pending');
  for (const r of usableFemales) r.roles.push(r.total === 0 ? 'clean-female' : 'usable-female');

  // --- 確率 ---
  let chance = null;
  if (stackMale) {
    const rep = [...usableFemales].sort((a, b) => a.total - b.total || a.level - b.level)[0];
    const female = rep ?? { level: 0, strength: 0, total: 0 };
    chance = targetMutationChance({
      statCount,
      fatherMut: stackMale.level,
      motherMut: female.level,
      fatherStrength: stackMale.strength,
      motherStrength: female.strength,
      fatherOk: canBeSource(stackMale.total),
      motherOk: canBeSource(female.total),
    });
    chance.femaleIsAssumed = !rep;
  }
  // 参考: オスが20以上になったとき / OF済みのとき
  const refChance = {
    normal: targetMutationChance({ statCount, fatherMut: 2, motherMut: 0, fatherStrength: 2, motherStrength: 0, fatherOk: true, motherOk: true }),
    over: targetMutationChance({ statCount, fatherMut: 2, motherMut: 0, fatherStrength: 2, motherStrength: 0, fatherOk: false, motherOk: true }),
  };

  // --- OF (オーバーフロー) ---
  const ofCreatures = rows.filter((r) => r.breedable && r.total < 0);
  const posMales = males.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const posFemales = females.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const growMale = posMales[0] ?? null;
  const growFemale = posFemales[0] ?? null;
  const s1 = (growMale?.total ?? 0) + (growFemale?.total ?? 0);
  const overflow = {
    ofCreatures,
    growMale,
    growFemale,
    s1,
    firstCrossOverflows: s1 >= OVERFLOW_AT,
    generations: s1 > 0 ? generationsToOverflow(s1) : null,
    generationsFromScratch: generationsToOverflow(2),
    daysPerGeneration: daysPerGeneration(species, o.serverMultipliers),
  };

  // --- 現在の段階 ---
  let stageId;
  if (!stackMale || usableFemales.length === 0) stageId = 'prepare';
  else if (M >= MAX_MUTATIONS) stageId = 'done';
  else if (stackOf) stageId = 'of-stack';
  else if (stackMale.total < COUNTER_LIMIT) stageId = 'stack';
  else if (ofCreatures.some((r) => r !== stackMale)) stageId = 'of-transfer';
  else stageId = 'of-grow';
  if (stackMale && M >= MAX_MUTATIONS) stageId = 'done';

  const order = STAGES.map((s) => s.id);
  const curIdx = order.indexOf(stageId);
  const stages = STAGES.map((s, i) => {
    let state;
    if (stageId === 'done') state = 'done';
    else if (i < curIdx) state = 'done';
    else if (i === curIdx) state = 'current';
    else state = 'todo';
    // 通常の積み上げ中も、OF用の系統づくりは並行して始めてよい
    if (stageId === 'stack' && s.id === 'of-grow') state = 'parallel';
    // 準備中に、すでに OF 済みの積み上げ役がいる場合など
    if (stageId === 'prepare') state = i === 0 ? 'current' : 'todo';
    return { ...s, state };
  });

  // --- 次にやること ---
  const steps = [];
  const warnings = [];
  const nm = (r) => r.c.name || '（名前なし）';
  const statLabel = o.statName ?? '目的ステータス';

  if (!stackMale) {
    steps.push({
      kind: 'action',
      text: `交配できる${species.shortNameJa}のオスがいません。オスを ASB に登録してから、もう一度ファイルを読み込んでください。`,
    });
  }
  for (const r of betterMales.slice(0, 2)) {
    steps.push({
      kind: 'action',
      text: `${nm(r)}（オス）は、今の積み上げ役 ${nm(stackMale)} より${statLabel}の変異が多いです（${r.mutations}回）。積み上げ役を ${nm(r)} に替えましょう。`,
    });
  }
  for (const r of pendingFemales.slice(0, 2)) {
    const partner = transferMale ? `乗せ換え用のオス ${nm(transferMale)}` : `オス（積み上げ役の ${nm(stackMale)} でもかまいません）`;
    steps.push({
      kind: 'action',
      text: `${nm(r)}（メス）に新しい変異が出ています（${statLabel}の変異 ${r.mutations}回）。${partner}と掛けて、この変異を受け継いだ「オスの子」を作りましょう。卵1個あたり約${pct(TRANSFER_CHANCE)}（平均${round1(averageTries(TRANSFER_CHANCE))}個）です。できたオスが新しい積み上げ役です。`,
    });
  }

  if (stackMale && stageId !== 'done') {
    if (usableFemales.length === 0) {
      steps.push({
        kind: 'action',
        text: 'クリーンなメス（カウンター合計0）を用意しましょう。カウンター0のオスとメスから生まれた子は、変異が出なければカウンター0のままです。',
      });
    } else if (stageId === 'of-transfer') {
      const ofFemale = ofCreatures.find((r) => r.c.sex === 'female');
      const ofMale = ofCreatures.find((r) => r.c.sex === 'male' && r !== stackMale);
      if (ofFemale) {
        steps.push({
          kind: 'action',
          text: `積み上げ役 ${nm(stackMale)} × OF済みのメス ${nm(ofFemale)} を掛けて、${statLabel}の変異 ${M}回を受け継いだ「オスの子」を作りましょう（卵1個あたり約${pct(TRANSFER_CHANCE)}）。子のカウンターは ${fmtSigned(addInt32(stackMale.total, ofFemale.total))} になり、マイナスのままです。`,
        });
      } else if (ofMale) {
        steps.push({
          kind: 'action',
          text: `① OF済みのオス ${nm(ofMale)} × クリーンなメスで「メスの子」を1体作ります（卵1個あたり50%）。この子のカウンターもマイナス（OF済み）になります。`,
        });
        steps.push({
          kind: 'action',
          text: `② 積み上げ役 ${nm(stackMale)} × ①で生まれたメスを掛けて、${statLabel}の変異 ${M}回を受け継いだ「オスの子」を作ります（卵1個あたり約${pct(TRANSFER_CHANCE)}）。これが新しい積み上げ役です。`,
        });
      }
    } else {
      const nextLevel = L + LEVELS_PER_MUTATION;
      steps.push({
        kind: 'action',
        text: `積み上げ役の ${nm(stackMale)} と、メス ${usableFemales.length}体で卵を産ませましょう。${statLabel}の変異レベルが ${nextLevel}（変異 ${mutationsFromLevel(nextLevel)}回）以上の子が「当たり」です。当たりがオスなら積み上げ役と交代、メスなら乗せ換えます。`,
      });
      if (stageId === 'of-grow') {
        steps.push({
          kind: 'action',
          text: `${nm(stackMale)} のカウンターが20以上なので、当たりが出にくくなっています。並行して「OF用の系統づくり」を進めましょう（下の「オーバーフロー（OF）の計算」を見てください）。`,
        });
      }
    }
  }
  if (stackMale && stageId !== 'done' && cleanFemales.length < RECOMMENDED_FEMALES) {
    steps.push({
      kind: 'tip',
      text: `クリーンなメスは今 ${cleanFemales.length}体です。目安の${RECOMMENDED_FEMALES}体に近づけるほど、早く当たりが出ます。`,
    });
  }
  if (stackMale && !transferMale && stageId !== 'done') {
    steps.push({
      kind: 'tip',
      text: '乗せ換え用のオス（積み上げ役とは別のオス）を1体用意しておくと、メスに変異が出たときにすぐ移せます。',
    });
  }
  if (stageId === 'stack' && stackMale) {
    const left = COUNTER_LIMIT - stackMale.total;
    steps.push({
      kind: 'tip',
      text: `${nm(stackMale)} のカウンター合計は ${stackMale.total} です。積み上げ1回ごとに1以上増えるので、あと約${left}回で20に達し、当たりが出にくくなります。今のうちに OF 用の系統づくりを並行して始めると、あとが楽です。`,
    });
    if (ofCreatures.some((r) => r !== stackMale)) {
      steps.push({
        kind: 'tip',
        text: 'すでにOF済みの個体がいます。積み上げをOF個体へ移しておくと、この先ずっと当たりの出やすさを保てます。',
      });
    }
  }
  if (stageId === 'done') {
    steps.push({
      kind: 'action',
      text: `${statLabel}の変異が127回（変異レベル254）に到達しました。このステータスの積み上げはここで止めましょう。別のステータスを選ぶと、次の積み上げを案内します。`,
    });
  }

  if (ofFemalesDanger.length) {
    warnings.push(
      `OF済みのメス ${ofFemalesDanger.map(nm).join('、')} は、OF済みの積み上げ役 ${nm(stackMale)} と掛けないでください。マイナスどうしを足すと反転して、子のカウンターがプラスの大きな数に戻ってしまいます。`,
    );
  }
  if (overFemales.length && stackMale) {
    warnings.push(
      `カウンター合計が20以上のメスが ${overFemales.length}体います（${overFemales.slice(0, 5).map(nm).join('、')}${overFemales.length > 5 ? ' など' : ''}）。このメスからは変異が起きないので、積み上げには使わない方が効率的です。`,
    );
  }
  const unknownCount = rows.filter((r) => r.levelUnknown).length;
  if (unknownCount) {
    warnings.push(
      `${unknownCount}体は変異レベルが記録されていません（0として扱っています）。ASB で正しく取り込み直すか、一覧の「補正」から入力してください。`,
    );
  }

  // --- 全体の見通し ---
  let outlook = null;
  if (stackMale && chance && chance.pSuccess > 0 && M < MAX_MUTATIONS) {
    const remaining = MAX_MUTATIONS - M;
    const eggsPerMutation = averageTries(chance.pSuccess) + 0.5 * averageTries(TRANSFER_CHANCE);
    const females = Math.max(1, usableFemales.length);
    const cycleHours = hoursPerMatingCycle(species, o.serverMultipliers);
    outlook = {
      remaining,
      eggsPerMutation,
      cyclesPerMutation: averageTries(chance.pSuccess) / females,
      cycleHours,
      females,
    };
  }

  return {
    rows,
    rowByGuid,
    males,
    females,
    stackMale,
    stackMalePinned,
    autoStackMale,
    transferMale,
    pendingFemales,
    usableFemales,
    cleanFemales,
    overFemales,
    level: L,
    mutations: M,
    stageId,
    stages,
    steps,
    warnings,
    chance,
    refChance,
    overflow,
    outlook,
    statCount,
  };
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
