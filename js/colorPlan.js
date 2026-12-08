// カラー厳選の交配ロードマップを計算する部品 (画面を持たない。テストからも使う)。
//
// 色の遺伝のルール (今回の前提):
// - 部位ごとに、父か母の色を 50:50 で受け継ぐ
// - 両親が同じ部位に同じ色を持っていれば、その部位は確定
// - 色の変異は使わない
//
// 考え方:
// 目標で色を指定した部位だけを見て、各個体を「目標の色を持っている部位の集まり」に置き換える。
// 手持ちの個体から出発して、「どのオス×どのメスで、どの部位がそろった子を作るか」を
// 卵の数の期待値が少なくなるように探す (部位は最大6か所なので、全部の組み合わせを調べられる)。

import { isBreedable } from './asb.js';

/** 1回の掛け合わせ (1世代) を増やすことの重み (卵何個分として扱うか)。世代が少ない計画を少し優先する */
const GENERATION_PENALTY = 3;
const MAX_ROUNDS = 12;

function popcount(x) {
  let n = 0;
  while (x) {
    n += x & 1;
    x >>= 1;
  }
  return n;
}

/**
 * @param {object} o
 * @param {Array} o.creatures 個体 (補正を反映済み)
 * @param {number[]} o.regions 使われている部位の番号
 * @param {object} o.target 部位番号 → 色ID (指定なしは null)
 * @param {'any'|'male'|'female'} o.finalSex 最後に欲しい個体の性別
 */
export function planColors(o) {
  const targetRegions = o.regions.filter((r) => o.target[r] != null);
  if (targetRegions.length === 0) return { status: 'no-target' };
  const k = targetRegions.length;
  const FULL = (1 << k) - 1;
  const finalSex = o.finalSex ?? 'any';

  const usable = o.creatures.filter((c) => isBreedable(c) && Array.isArray(c.colors));
  const maskOf = (c) => {
    let m = 0;
    targetRegions.forEach((r, i) => {
      if (c.colors[r] === o.target[r]) m |= 1 << i;
    });
    return m;
  };

  // 目標の色を持つ個体がそもそもいない部位
  const missing = targetRegions.filter((r) => !usable.some((c) => c.colors[r] === o.target[r]));
  if (missing.length) return { status: 'impossible', reason: 'missing-color', missing };

  const sexMatches = (s) => finalSex === 'any' || s === finalSex;
  const owned = usable.filter((c) => maskOf(c) === FULL && sexMatches(c.sex));
  if (owned.length) return { status: 'owned', owned, targetRegions };

  const hasMale = usable.some((c) => c.sex === 'male');
  const hasFemale = usable.some((c) => c.sex === 'female');
  if (!hasMale || !hasFemale) return { status: 'impossible', reason: hasMale ? 'no-female' : 'no-male' };

  // 状態 = (そろっている部位, 性別)。best[key] = その状態の個体を手に入れる最小コスト
  const best = new Map();
  const key = (mask, sex) => `${mask}:${sex}`;
  for (const c of usable) {
    const m = maskOf(c);
    const kk = key(m, c.sex);
    const prev = best.get(kk);
    // 同じ状態の手持ちが複数いるときは、名前順で最初の個体を使う (候補は別に覚えておく)
    if (!prev) best.set(kk, { mask: m, sex: c.sex, cost: 0, gens: 0, kind: 'owned', creature: c, alternatives: [c] });
    else if (prev.kind === 'owned') prev.alternatives.push(c);
  }

  // 両親 (mA, mB) から、部位の集まり S がそろう確率
  const chanceFor = (mA, mB, S) => {
    let p = 1;
    for (let i = 0; i < k; i++) {
      const bit = 1 << i;
      if (!(S & bit)) continue;
      const a = (mA & bit) !== 0;
      const b = (mB & bit) !== 0;
      if (a && b) continue;
      if (a || b) p *= 0.5;
      else return 0;
    }
    return p;
  };

  const consider = (kk, node) => {
    const prev = best.get(kk);
    if (!prev || node.cost < prev.cost - 1e-9) {
      best.set(kk, node);
      return true;
    }
    return false;
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let changed = false;
    const nodes = [...best.values()];
    const fathers = nodes.filter((n) => n.sex === 'male');
    const mothers = nodes.filter((n) => n.sex === 'female');
    for (const fa of fathers) {
      for (const mo of mothers) {
        const union = fa.mask | mo.mask;
        // union の部分集合をすべて調べる
        for (let S = union; S > 0; S = (S - 1) & union) {
          const pColor = chanceFor(fa.mask, mo.mask, S);
          if (pColor <= 0) continue;
          const pTotal = pColor * 0.5; // 性別を指定するので 1/2
          const cost = fa.cost + mo.cost + 1 / pTotal + GENERATION_PENALTY;
          for (const sex of ['male', 'female']) {
            const node = { mask: S, sex, cost, gens: Math.max(fa.gens, mo.gens) + 1, kind: 'cross', father: fa, mother: mo, pColor, pSex: 0.5 };
            if (consider(key(S, sex), node)) changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  // 最後の1回: 性別を問わないなら、性別の 1/2 はかからない
  let goal = null;
  for (const sex of ['male', 'female']) {
    const n = best.get(key(FULL, sex));
    if (n && sexMatches(sex) && (!goal || n.cost < goal.cost)) goal = n;
  }
  if (finalSex === 'any') {
    const nodes = [...best.values()];
    for (const fa of nodes.filter((n) => n.sex === 'male')) {
      for (const mo of nodes.filter((n) => n.sex === 'female')) {
        if ((fa.mask | mo.mask) !== FULL) continue;
        const pColor = chanceFor(fa.mask, mo.mask, FULL);
        const cost = fa.cost + mo.cost + 1 / pColor + GENERATION_PENALTY;
        if (!goal || cost < goal.cost - 1e-9) {
          goal = { mask: FULL, sex: 'any', cost, gens: Math.max(fa.gens, mo.gens) + 1, kind: 'cross', father: fa, mother: mo, pColor, pSex: 1 };
        }
      }
    }
  }
  if (!goal) return { status: 'impossible', reason: 'unreachable' };

  // 計画を「ステップの並び」にする (先に必要な子から順に)
  const steps = [];
  const stepOf = new Map();
  const visit = (node) => {
    if (node.kind === 'owned') return;
    if (stepOf.has(node)) return;
    visit(node.father);
    visit(node.mother);
    const regionsDetail = targetRegions.map((r, i) => {
      const bit = 1 << i;
      const inS = (node.mask & bit) !== 0;
      const fromFather = (node.father.mask & bit) !== 0;
      const fromMother = (node.mother.mask & bit) !== 0;
      let how = 'not-needed';
      if (inS) how = fromFather && fromMother ? 'certain' : 'half';
      return { region: r, color: o.target[r], wanted: inS, how, fromFather, fromMother };
    });
    const pTotal = node.pColor * node.pSex;
    const step = {
      no: steps.length + 1,
      father: describeParent(node.father, stepOf),
      mother: describeParent(node.mother, stepOf),
      childSex: node.sex,
      regions: regionsDetail,
      pColor: node.pColor,
      pSex: node.pSex,
      pTotal,
      isFinal: node === goal,
    };
    steps.push(step);
    stepOf.set(node, step);
  };
  visit(goal);

  return {
    status: 'ok',
    steps,
    targetRegions,
    generations: goal.gens,
    totalExpectedEggs: steps.reduce((s, st) => s + 1 / st.pTotal, 0),
  };
}

function describeParent(node, stepOf) {
  if (node.kind === 'owned') {
    return { kind: 'owned', creature: node.creature, alternatives: node.alternatives.filter((c) => c !== node.creature) };
  }
  return { kind: 'bred', step: stepOf.get(node).no };
}

/** 手持ちの個体が、部位ごとにどの色を持っているか (交配できる個体だけ) */
export function ownedColorsByRegion(creatures, regions) {
  const out = {};
  for (const r of regions) out[r] = new Map();
  for (const c of creatures) {
    if (!isBreedable(c) || !Array.isArray(c.colors)) continue;
    for (const r of regions) {
      const id = c.colors[r];
      const m = out[r];
      if (!m.has(id)) m.set(id, []);
      m.get(id).push(c);
    }
  }
  return out;
}

export { popcount };
