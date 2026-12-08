// 「厳選済みの親」を使った変異ブリーディングの計算 (画面を持たない部品。テストからも使う)。
//
// 考え方:
// - ASB には、手持ちの全部ではなく「積み上げ用のオス」と「クリーンなメスの代表1体」だけを登録する。
// - その個体は、ゲーム内で名前の先頭に目印 (初期値「親_」) を付けておく。アプリは目印で見分ける。
// - メス代表の値は、クリーンなメス全員の値の代わりとして使う。メスの頭数は画面で入力する。
// - 個体値 ＝ 野生レベル (ドメスティックレベルや刷り込みは含まない)。変異レベルは別に扱う。
//
// 確率の前提 (ark.wiki.gg「Mutations」):
// - 子1体ごとに変異の抽選が3回。1回ごとに
//     ① 変異するステータスを1つ選ぶ (レベルが入るステータスから均等に。数は生物ごとの mutableStats。今の4種はどれも6種類)
//     ② 出どころの親を選ぶ (そのステータスが強い方の親が55%。同じなら半々とみなす)
//     ③ 出どころの親のカウンター合計が20未満 (マイナスを含む) なら、2.5%で変異する
// - ASA では、55%で「高い方の野生レベル＋高い方の変異レベル」、45%で「低い方どうし」を受け継ぐ。
//   これは変異の出どころとは別の抽選。

import { isBreedable } from './asb.js';
import { addInt32, OVERFLOW_AT } from './int32.js';
import {
  counterTotal,
  counterCategory,
  canBeSource,
  mutatedLevel,
  wildLevel,
  mutationsFromLevel,
  triesFor,
  generationsToOverflow,
  MAX_MUTATED_LEVEL,
  MAX_MUTATIONS,
  MUTATION_CHANCE_PER_ROLL,
  MUTATION_ROLLS,
  PROB_HIGHER,
  COUNTER_LIMIT,
} from './mutation.js';

export const DEFAULT_MARKER = '親_';
/** オスが生まれる確率 */
export const MALE_CHANCE = 0.5;
/** メスの頭数の比較で、何体増やした場合を出すか */
export const FEMALE_STEPS = [5, 10];

/** 名前などを比べやすい形にする (全角・半角の違いをなくし、前後の空白を取る) */
export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .trim();
}

/** 名前の先頭に目印が付いているか */
export function hasMarker(name, marker) {
  const m = normalizeText(marker);
  if (!m) return false;
  return normalizeText(name).startsWith(m);
}

/** 1ステータス分の値 (個体値・変異・合計・最終到達見込み) */
export function statValues(c, stat) {
  const wild = wildLevel(c, stat);
  const level = mutatedLevel(c, stat);
  const mutations = mutationsFromLevel(level);
  return {
    stat,
    wild,
    level,
    mutations,
    total: wild + level,
    final: wild + MAX_MUTATED_LEVEL,
    progress: Math.min(1, mutations / MAX_MUTATIONS),
  };
}

function byName(a, b) {
  return a.c.name.localeCompare(b.c.name, 'ja', { numeric: true });
}

/** メスどうしの値の違い (レベルが入るステータスの個体値・変異レベルと、カウンター合計) */
export function femaleDiffs(a, b, stats) {
  const diffs = [];
  for (const s of stats) {
    if (wildLevel(a, s) !== wildLevel(b, s)) diffs.push({ kind: 'wild', stat: s });
    if (mutatedLevel(a, s) !== mutatedLevel(b, s)) diffs.push({ kind: 'mutated', stat: s });
  }
  if (counterTotal(a) !== counterTotal(b)) diffs.push({ kind: 'counter' });
  return diffs;
}

function signature(c, stats) {
  return [...stats.map((s) => `${wildLevel(c, s)}/${mutatedLevel(c, s)}`), counterTotal(c)].join(',');
}

/**
 * 目印の付いた親を見つけて、選んだステータスの値・バッジ・準備状況を計算する。
 * @param {object} o
 * @param {Array} o.creatures 対象の生物の個体 (補正を反映済み)
 * @param {object} o.species 生物の情報
 * @param {number} o.stat 選んだステータスの番号
 * @param {string} o.marker 目印 (例: 「親_」)
 * @param {string|null} o.calcMaleGuid 「このオスで計算する」で選んだオス
 */
export function analyzeParents(o) {
  const { species, stat } = o;
  const stats = species.mutableStats;
  const marker = normalizeText(o.marker);
  const list = o.creatures.filter((c) => !c.placeholder);
  const marked = marker ? list.filter((c) => hasMarker(c.name, marker)) : [];
  const markedGuids = new Set(marked.map((c) => c.guid));

  const mkRow = (c) => {
    const total = counterTotal(c);
    return {
      c,
      ...statValues(c, stat),
      all: stats.map((s) => statValues(c, s)),
      counter: total,
      category: counterCategory(total),
      levelUnknown: !c.levelsMutated,
      badges: [],
      issues: [],
    };
  };

  const usable = marked.filter(isBreedable);
  const unusable = marked.filter((c) => !isBreedable(c));
  const males = usable.filter((c) => c.sex === 'male').map(mkRow).sort(byName);
  const females = usable.filter((c) => c.sex === 'female').map(mkRow).sort(byName);

  // --- オスのバッジ (2体以上いるときだけ。同じ値なら全員に付ける) ---
  if (males.length >= 2) {
    const maxLevel = Math.max(...males.map((r) => r.level));
    const maxWild = Math.max(...males.map((r) => r.wild));
    for (const r of males) {
      if (r.level === maxLevel) r.badges.push('best-progress');
      if (r.wild === maxWild) r.badges.push('best-final');
    }
  }

  // --- 計算に使うオス ---
  let calcMale = null;
  let calcReason = 'none';
  if (males.length === 1) {
    calcMale = males[0];
    calcReason = 'only';
  } else if (males.length > 1) {
    calcMale = males.find((r) => r.c.guid === o.calcMaleGuid) ?? null;
    calcReason = calcMale ? 'chosen' : 'choose';
  }
  if (calcMale) calcMale.badges.push('calc');

  // --- メス代表 (値がそろっているグループのうち、いちばん多いもの) ---
  let rep = null;
  const differing = [];
  if (females.length) {
    const groups = new Map();
    for (const r of females) {
      const key = signature(r.c, stats);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    let best = null;
    for (const g of groups.values()) {
      if (!best || g.length > best.length) best = g;
    }
    rep = best[0];
    rep.badges.push('rep');
    for (const r of females) {
      if (best.includes(r)) continue;
      const diffs = femaleDiffs(r.c, rep.c, stats);
      r.badges.push('female-differs');
      r.issues.push({ kind: 'female-differs', diffs });
      differing.push({ row: r, diffs });
    }
  }

  // --- 準備状況 ---
  const wildMismatch = [];
  const counterNotZero = [];
  if (calcMale) {
    for (const r of females) {
      if (r.wild !== calcMale.wild) {
        wildMismatch.push(r);
        r.badges.push('wild-mismatch');
      }
    }
    if (wildMismatch.length) calcMale.badges.push('wild-mismatch');
  }
  for (const r of females) {
    if (r.counter !== 0) {
      counterNotZero.push(r);
      r.badges.push('female-counter');
    }
  }
  const readiness = {
    hasMale: !!calcMale,
    hasFemale: !!rep,
    wildOk: !!(calcMale && rep && rep.wild === calcMale.wild),
    counterOk: !!(rep && rep.counter === 0),
    wildMismatch,
    counterNotZero,
    differing,
  };
  readiness.ready = readiness.hasMale && readiness.hasFemale && readiness.wildOk && readiness.counterOk;

  // --- 目印の付いた親から生まれた子 ---
  const levelOf = (guid) => {
    const p = marked.find((c) => c.guid === guid);
    return p ? mutatedLevel(p, stat) : null;
  };
  const children = list
    .filter((c) => !markedGuids.has(c.guid) && (markedGuids.has(c.fatherGuid) || markedGuids.has(c.motherGuid)))
    .map((c) => {
      const row = mkRow(c);
      const parentLevels = [levelOf(c.fatherGuid), levelOf(c.motherGuid)].filter((v) => v != null);
      row.parentLevel = Math.max(...parentLevels);
      row.mutated = row.level > row.parentLevel;
      return row;
    })
    .sort((a, b) => Number(b.mutated) - Number(a.mutated) || b.level - a.level || byName(a, b));
  const childGuids = new Set(children.map((r) => r.c.guid));
  const others = list.filter((c) => !markedGuids.has(c.guid) && !childGuids.has(c.guid)).map(mkRow);

  return {
    marker,
    stat,
    stats,
    males,
    females,
    unusable,
    calcMale,
    calcReason,
    rep,
    readiness,
    children,
    others,
    markedRows: [...males, ...females, ...unusable.map(mkRow)],
  };
}

/**
 * 子1体あたりの確率。
 * @param {object} o
 * @param {number[]} o.stats 変異が入りうるステータス
 * @param {number} o.stat 選んだステータス
 * @param {object} o.male 積み上げ用オス (個体のデータ)
 * @param {object} o.female メス代表 (個体のデータ)
 * @param {number} [o.maleCounter] オスのカウンター合計 (省略するとオスの値。状態ごとの比較に使う)
 */
export function mutationOdds(o) {
  const { stats, stat, male, female } = o;
  const n = stats.length;
  const maleCounter = o.maleCounter ?? counterTotal(male);
  const femaleCounter = counterTotal(female);
  const maleOk = canBeSource(maleCounter);
  const femaleOk = canBeSource(femaleCounter);

  let anyPerRoll = 0;
  let statPerRoll = 0;
  for (const s of stats) {
    const ms = wildLevel(male, s) + mutatedLevel(male, s);
    const fs = wildLevel(female, s) + mutatedLevel(female, s);
    const pMale = ms > fs ? PROB_HIGHER : ms < fs ? 1 - PROB_HIGHER : 0.5;
    const pSourceOk = (maleOk ? pMale : 0) + (femaleOk ? 1 - pMale : 0);
    const r = (1 / n) * pSourceOk * MUTATION_CHANCE_PER_ROLL;
    anyPerRoll += r;
    if (s === stat) statPerRoll = r;
  }
  const pAny = 1 - (1 - anyPerRoll) ** MUTATION_ROLLS;
  const pStat = 1 - (1 - statPerRoll) ** MUTATION_ROLLS;
  // オスの (高い方の) 変異レベルを受け継ぐ確率。同じなら気にしなくてよい。
  const pKeep = mutatedLevel(male, stat) === mutatedLevel(female, stat) ? 1 : PROB_HIGHER;
  const pUsable = pStat * pKeep * MALE_CHANCE;
  return {
    state: counterState(maleCounter),
    maleOk,
    femaleOk,
    pAny,
    pStat,
    pKeep,
    pMale: MALE_CHANCE,
    pUsable,
  };
}

/** オスのカウンターの状態: 'under' (20未満) / 'over' (20以上) / 'of' (OF済み) */
export function counterState(total) {
  if (total < 0) return 'of';
  return total < COUNTER_LIMIT ? 'under' : 'over';
}

export const COUNTER_STATE_LABELS = {
  under: '20未満',
  over: '20以上',
  of: 'OF済み',
};

/** 1回の交配 (メス N 体と1回ずつ) で、1回以上起きる確率 */
export function perMating(p, females) {
  if (!(females > 0) || !(p > 0)) return 0;
  return 1 - (1 - p) ** females;
}

/** メスの頭数ごとの確率と、使える子が出るまでの交配回数 */
export function matingTable(odds, femaleCount, steps = FEMALE_STEPS) {
  const counts = [femaleCount, ...steps.map((d) => femaleCount + d)];
  return counts.map((females, i) => {
    const pStat = perMating(odds.pStat, females);
    const pUsable = perMating(odds.pUsable, females);
    return {
      females,
      added: i === 0 ? 0 : steps[i - 1],
      pStat,
      pUsable,
      matings50: triesFor(pUsable, 0.5),
      matings90: triesFor(pUsable, 0.9),
    };
  });
}

/** メス代表がいないときに、計算のために仮に置くメス (オスと同じ個体値、変異なし、カウンター0) */
export function assumedFemale(male) {
  return {
    levelsWild: male.levelsWild ? [...male.levelsWild] : null,
    levelsMutated: new Array(12).fill(0),
    mutMat: 0,
    mutPat: 0,
  };
}

export const STAGES = [
  {
    id: 'prepare',
    title: '準備',
    summary: '積み上げ用のオスと、個体値をそろえたクリーンなメス（カウンター0）を用意します。ゲーム内で名前の先頭に目印を付け、オスとメス代表1体を ASB に登録します。',
  },
  {
    id: 'stack',
    title: '通常の積み上げ',
    summary: 'オスのカウンターが20未満のあいだ、積み上げ用オス×クリーンなメスで変異を積み上げます。使える子（オス）が生まれたら、積み上げ用オスを交代します。',
  },
  {
    id: 'of-grow',
    title: 'OF用の系統づくり（並行作業）',
    summary: 'オスのカウンターが20以上になると、変異が出にくくなります。別の系統で、きょうだいどうしを掛け続けてカウンターを倍々に増やし、マイナスに反転させます。',
  },
  {
    id: 'of-transfer',
    title: '積み上げをOF個体へ移す',
    summary: '反転した（OF済みの）個体と積み上げ用オスを掛けて、変異の積み上げとマイナスのカウンターを両方持つオスを作ります。',
  },
  {
    id: 'of-stack',
    title: 'OF個体で積み上げ（127回まで）',
    summary: 'OF済みのオス×クリーンなメスで、変異の出やすさを元に戻して積み上げを続けます。',
  },
  {
    id: 'done',
    title: '完成',
    summary: '選んだステータスの変異が127回（変異レベル254）に到達。そのステータスの積み上げはここで止めます。',
  },
];

/**
 * 今の段階。
 * @param {object} a analyzeParents の結果
 * @param {boolean} hasOfCreature OF済みの個体がいることが分かっているか
 */
export function currentStage(a, hasOfCreature) {
  const m = a.calcMale;
  if (!m) return 'prepare';
  if (m.level >= MAX_MUTATED_LEVEL) return 'done';
  if (!a.readiness.ready) return 'prepare';
  if (m.counter < 0) return 'of-stack';
  if (m.counter < COUNTER_LIMIT) return 'stack';
  return hasOfCreature ? 'of-transfer' : 'of-grow';
}

export function stageList(stageId) {
  const order = STAGES.map((s) => s.id);
  const cur = order.indexOf(stageId);
  return STAGES.map((s, i) => {
    let state;
    if (stageId === 'done' || i < cur) state = 'done';
    else if (i === cur) state = 'current';
    else state = 'todo';
    // 通常の積み上げ中も、OF用の系統づくりは並行して始めてよい
    if (stageId === 'stack' && s.id === 'of-grow') state = 'parallel';
    if (stageId === 'prepare') state = i === 0 ? 'current' : 'todo';
    return { ...s, state };
  });
}

/**
 * OF用の系統の計算。最初に掛け合わせるオスとメスのカウンター合計から、反転までの世代数を出す。
 * どちらかがマイナス (すでにOF済み) なら null。
 */
export function overflowPlan(maleCounter, femaleCounter) {
  const m = Number(maleCounter);
  const f = Number(femaleCounter);
  if (!Number.isFinite(m) || !Number.isFinite(f) || m < 0 || f < 0) return null;
  const sum = m + f;
  return {
    sum,
    firstCrossOverflows: sum >= OVERFLOW_AT,
    childCounter: addInt32(m, f),
    generations: sum > 0 ? generationsToOverflow(sum) : null,
  };
}
