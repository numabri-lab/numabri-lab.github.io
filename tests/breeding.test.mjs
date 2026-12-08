// 厳選済みの親 (目印) を使った計算のテスト。実行: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { parseLibraryText } from '../js/asb.js';
import { findSpecies } from '../js/species/index.js';
import {
  hasMarker,
  analyzeParents,
  mutationOdds,
  perMating,
  matingTable,
  overflowPlan,
  currentStage,
  assumedFemale,
  counterState,
  DEFAULT_MARKER,
} from '../js/breeding.js';
import { triesFor } from '../js/mutation.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const lib = parseLibraryText(readFileSync(path.join(here, '../sample/sample-library.json'), 'utf8'));
const tek = findSpecies('/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP');
const byName = (name) => lib.creatures.find((c) => c.name === name);
// アプリと同じく、TEK ギガの個体だけで計算する (サンプルにはほかの生物もいる)
const tekCreatures = lib.creatures.filter((c) => c.speciesId === 'tek-giganotosaurus');
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('目印の判定 (全角・半角の違いは気にしない)', () => {
  assert.equal(DEFAULT_MARKER, '親_');
  assert.equal(hasMarker('親_ツミアゲ', '親_'), true);
  assert.equal(hasMarker('親＿ツミアゲ', '親_'), true); // 全角のアンダーバー
  assert.equal(hasMarker(' 親_ツミアゲ', '親_'), true);
  assert.equal(hasMarker('ツミアゲ親_', '親_'), false);
  assert.equal(hasMarker('親_ツミアゲ', ''), false); // 目印が空なら、どれも親にしない
});

test('目印の付いた親を見つけ、バッジを付ける', () => {
  const a = analyzeParents({ creatures: tekCreatures, species: tek, stat: 0, marker: '親_', calcMaleGuid: null });
  assert.deepEqual(a.males.map((r) => r.c.name), ['親_ツミアゲ', '親_ツミアゲ2']);
  assert.deepEqual(a.females.map((r) => r.c.name).sort(), ['親_メス03', '親_メス代表', '親_メス代表2'].sort());
  const [m1, m2] = a.males;
  // 変異の進み具合が一番 → 親_ツミアゲ (変異レベル24)、最終到達見込みが一番 → 親_ツミアゲ2 (野生42)
  assert.ok(m1.badges.includes('best-progress') && !m1.badges.includes('best-final'));
  assert.ok(m2.badges.includes('best-final') && !m2.badges.includes('best-progress'));
  assert.equal(m1.wild, 40);
  assert.equal(m1.level, 24);
  assert.equal(m1.mutations, 12);
  assert.equal(m1.total, 64);
  assert.equal(m1.final, 294);
  // オスが2体いて、まだ選んでいない → 自動では選ばない
  assert.equal(a.calcMale, null);
  assert.equal(a.calcReason, 'choose');
  assert.equal(a.readiness.ready, false);
  // メス代表: 値のそろった2体のうちの1体。親_メス03 は重量の個体値が違う
  assert.equal(a.rep.c.name, '親_メス代表');
  assert.deepEqual(a.readiness.differing.map((d) => d.row.c.name), ['親_メス03']);
  assert.deepEqual(a.readiness.differing[0].diffs, [{ kind: 'wild', stat: 7 }]);
  // 子: 体力に変異が出たのは ツミアゲの息子 だけ
  assert.deepEqual(a.children.filter((r) => r.mutated).map((r) => r.c.name), ['ツミアゲの息子']);
  assert.equal(a.children.length, 3);
  // そのほか: 目印も親子関係もない個体
  assert.ok(a.others.some((r) => r.c.name === 'ゼロ'));
  assert.ok(!a.others.some((r) => r.c.name === 'ツミアゲの息子'));
});

test('同じ値のオスには、両方にバッジを付ける', () => {
  const base = byName('親_ツミアゲ');
  const twin = { ...base, guid: 'twin', name: '親_ツミアゲ双子' };
  const a = analyzeParents({ creatures: [base, twin], species: tek, stat: 0, marker: '親_' });
  for (const r of a.males) {
    assert.ok(r.badges.includes('best-progress'));
    assert.ok(r.badges.includes('best-final'));
  }
});

test('オスが1体だけなら、そのオスで計算する', () => {
  const list = tekCreatures.filter((c) => c.name !== '親_ツミアゲ2');
  const a = analyzeParents({ creatures: list, species: tek, stat: 0, marker: '親_' });
  assert.equal(a.calcMale.c.name, '親_ツミアゲ');
  assert.equal(a.calcReason, 'only');
  assert.equal(a.readiness.ready, true);
  assert.equal(currentStage(a, false), 'stack'); // カウンター18 (20未満)
});

test('準備状況: 個体値のずれとメスのカウンター', () => {
  const m2 = byName('親_ツミアゲ2');
  const a = analyzeParents({ creatures: tekCreatures, species: tek, stat: 0, marker: '親_', calcMaleGuid: m2.guid });
  assert.equal(a.calcMale.c.name, '親_ツミアゲ2');
  assert.equal(a.readiness.wildOk, false); // 体力の野生 42 と 40
  assert.equal(a.readiness.ready, false);
  assert.ok(a.calcMale.badges.includes('wild-mismatch'));
  assert.equal(a.readiness.wildMismatch.length, 3);
  assert.equal(currentStage(a, false), 'prepare');

  // メス代表のカウンターが0でない
  const dirty = { ...byName('親_メス代表'), mutMat: 3 };
  const list = [byName('親_ツミアゲ'), dirty];
  const b = analyzeParents({ creatures: list, species: tek, stat: 0, marker: '親_' });
  assert.equal(b.readiness.counterOk, false);
  assert.ok(b.rep.badges.includes('female-counter'));
  assert.equal(b.readiness.ready, false);
});

test('交配に使えない個体に目印が付いていても、計算には使わない', () => {
  const dead = { ...byName('親_ツミアゲ2'), status: 'dead' };
  const list = [byName('親_ツミアゲ'), dead, byName('親_メス代表')];
  const a = analyzeParents({ creatures: list, species: tek, stat: 0, marker: '親_' });
  assert.equal(a.males.length, 1);
  assert.equal(a.unusable.length, 1);
  assert.equal(a.calcMale.c.name, '親_ツミアゲ');
});

test('近接攻撃力を選ぶと、近接攻撃力に変異が出た子を見分ける', () => {
  const a = analyzeParents({ creatures: tekCreatures, species: tek, stat: 8, marker: '親_' });
  assert.deepEqual(a.children.filter((r) => r.mutated).map((r) => r.c.name), ['ツミアゲの娘2']);
});

test('確率: オスのカウンター20未満 (wiki の数字と一致する)', () => {
  const male = byName('親_ツミアゲ');
  const female = byName('親_メス代表');
  const o = mutationOdds({ stats: tek.mutableStats, stat: 0, male, female });
  assert.equal(o.state, 'under');
  near(o.pAny, 0.0731, 1e-4); // 子1体で何かの変異が出る 約7.31%
  near(o.pStat, 1 - (1 - 0.025 / 6) ** 3); // 約1.245%
  assert.equal(o.pKeep, 0.55);
  near(o.pUsable, (1 - (1 - 0.025 / 6) ** 3) * 0.55 * 0.5); // 約0.342%
  // wiki の「.0731 × 1/6 × .55 ≒ 0.67%」(オスかメスかを問わない) とほぼ同じ
  near(o.pStat * o.pKeep, 0.0067, 2e-4);
});

test('確率: オスのカウンター20以上・OF済み', () => {
  const male = byName('親_ツミアゲ');
  const female = byName('親_メス代表');
  const over = mutationOdds({ stats: tek.mutableStats, stat: 0, male, female, maleCounter: 25 });
  assert.equal(over.state, 'over');
  // 体力はオスの方が強い → 出どころがメスになるのは45%。ほかのステータスは同じ強さなので50%
  near(over.pStat, 1 - (1 - (0.45 * 0.025) / 6) ** 3);
  near(over.pAny, 1 - (1 - ((0.45 + 5 * 0.5) / 6) * 0.025) ** 3);
  const of = mutationOdds({ stats: tek.mutableStats, stat: 0, male, female, maleCounter: -2147483600 });
  assert.equal(of.state, 'of');
  const under = mutationOdds({ stats: tek.mutableStats, stat: 0, male, female });
  near(of.pUsable, under.pUsable); // OF済みは「20未満」と同じ扱い
  assert.equal(counterState(20), 'over');
  assert.equal(counterState(19), 'under');
  // 最初の1回 (オスにまだ変異がない) は、受け継ぎを気にしなくてよい
  const first = mutationOdds({ stats: tek.mutableStats, stat: 0, male: female, female: assumedFemale(female) });
  assert.equal(first.pKeep, 1);
});

test('メスの頭数: 1回の交配で1回以上出る確率と、必要な交配回数', () => {
  near(perMating(0.1, 2), 0.19);
  assert.equal(perMating(0.1, 0), 0);
  const male = byName('親_ツミアゲ');
  const female = byName('親_メス代表');
  const o = mutationOdds({ stats: tek.mutableStats, stat: 0, male, female });
  const rows = matingTable(o, 10);
  assert.deepEqual(rows.map((r) => r.females), [10, 15, 20]);
  assert.deepEqual(rows.map((r) => r.added), [0, 5, 10]);
  near(rows[0].pUsable, 1 - (1 - o.pUsable) ** 10);
  assert.equal(rows[0].matings90, triesFor(rows[0].pUsable, 0.9));
  // 頭数を増やすと、1回の交配で出る確率が上がり、必要な交配回数が減る
  assert.ok(rows[1].pUsable > rows[0].pUsable && rows[2].pUsable > rows[1].pUsable);
  assert.ok(rows[2].matings90 < rows[0].matings90);
  assert.ok(rows[0].matings50 < rows[0].matings90);
});

test('OF用の系統の計算', () => {
  const p = overflowPlan(268435456, 268435456);
  assert.equal(p.sum, 536870912);
  assert.equal(p.firstCrossOverflows, false);
  assert.equal(p.generations, 3); // 2^29 → 2^30 → 2^31 で反転
  const q = overflowPlan(2 ** 30, 2 ** 30);
  assert.equal(q.firstCrossOverflows, true);
  assert.equal(q.childCounter, -2147483648);
  assert.equal(overflowPlan(-5, 3), null);
  assert.equal(overflowPlan(0, 0).generations, null);
});

test('完成個体の色付けロードマップ', async () => {
  const { planFinishing, rankBases } = await import('../js/colorPlan.js');
  const subject = byName('親_ツミアゲ');
  const regions = [0, 2, 4];
  // 3部位とも持っていない色 → 土台 (メス) を作ってから仕上げ
  const p = planFinishing({ creatures: tekCreatures, regions, target: { 0: 1, 2: 12, 4: 36 }, subject, protectedStats: [0], sameSex: true, stats: tek.mutableStats });
  assert.equal(p.status, 'ok');
  assert.equal(p.baseSex, 'female');
  assert.equal(p.stage1.status, 'ok');
  assert.equal(p.stage1.steps.at(-1).childSex, 'female');
  // 土台作りに、色を付けたい個体そのものは使わない
  for (const st of p.stage1.steps) {
    for (const parent of [st.father, st.mother]) {
      if (parent.kind === 'owned') assert.notEqual(parent.creature.guid, subject.guid);
    }
  }
  near(p.stage2.pColor, 0.125); // 3部位とも土台だけが持つ → 50% × 3
  near(p.stage2.pKeep, 0.55);
  near(p.stage2.pTotal, 0.125 * 0.55 * 0.5);

  // 手持ちの土台がいる場合は、野生の個体値が近い順に候補を出す
  const q = planFinishing({ creatures: tekCreatures, regions, target: { 2: 12 }, subject, protectedStats: [], sameSex: false, stats: tek.mutableStats });
  assert.equal(q.stage1.status, 'owned');
  assert.ok(q.candidates.length >= 2);
  assert.equal(q.candidates[0].distance, 0);
  assert.ok(q.candidates.every((c) => c.creature.sex === 'female'));
  near(q.stage2.pTotal, 0.5); // 色50% × 守るステータスなし × 性別どちらでも

  // すでに目標の配色
  assert.equal(planFinishing({ creatures: tekCreatures, regions, target: { 0: 14 }, subject, protectedStats: [], sameSex: true, stats: tek.mutableStats }).status, 'already');
  assert.equal(planFinishing({ creatures: tekCreatures, regions, target: {}, subject, protectedStats: [], sameSex: true, stats: tek.mutableStats }).status, 'no-target');

  // 色を付けたい個体しか持っていない色は、土台に持たせず50%として計算する
  const mk = (name, sex, colors, wild) => ({ guid: name, name, sex, status: 'available', neutered: false, placeholder: false, colors, levelsWild: wild, mutMat: 0, mutPat: 0 });
  const S = { ...mk('S', 'male', [1, 0, 2, 0, 3, 0], [40, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]), levelsMutated: [10, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0] };
  const F = mk('F', 'female', [5, 0, 2, 0, 9, 0], [40, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]);
  const G = mk('G', 'female', [5, 0, 2, 0, 9, 0], [44, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]);
  const M = mk('M', 'male', [7, 0, 8, 0, 9, 0], [40, 35, 0, 30, 32, 0, 0, 38, 41, 0, 0, 0]);
  const r = planFinishing({ creatures: [S, G, F, M], regions, target: { 0: 1, 2: 2, 4: 9 }, subject: S, protectedStats: [0, 8], sameSex: true, stats: tek.mutableStats });
  assert.deepEqual(r.onlySubject, [0]);
  assert.deepEqual(r.baseRegions, [2, 4]);
  assert.equal(r.stage1.status, 'owned');
  assert.equal(r.candidates[0].creature.name, 'F'); // 体力の個体値が同じ F が先
  // 部位0: 色を付けたい個体だけ (50%)、部位2: 両方 (確定)、部位4: 土台だけ (50%)
  assert.deepEqual(r.stage2.regions.map((d) => d.how), ['half', 'certain', 'half']);
  near(r.stage2.pTotal, 0.25 * 0.55 ** 2 * 0.5);
  assert.equal(rankBases(S, [G, F], [0])[0].creature.name, 'F');

  // 手持ちの土台が守りたいステータスで同じ値を持っていれば、そのステータスは確定 (55%をかけない)
  const t = planFinishing({ creatures: tekCreatures, regions, target: { 2: 12 }, subject, protectedStats: [0], sameSex: true, stats: tek.mutableStats });
  assert.equal(t.candidates[0].creature.name, 'ツミアゲの娘'); // 体力の変異レベルも同じ24
  assert.deepEqual(t.stage2.keep, [{ stat: 0, certain: true }]);
  assert.equal(t.stage2.pKeep, 1);
  near(t.stage2.pTotal, 0.5 * 0.5);
});
