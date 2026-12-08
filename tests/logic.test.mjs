// 計算部分の自動テスト。実行: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { addInt32, toInt32, INT32_MIN } from '../js/int32.js';
import { parseLibraryText, LibraryError, isBreedable } from '../js/asb.js';
import { findSpecies } from '../js/species/index.js';
import {
  counterTotal,
  counterCategory,
  targetMutationChance,
  generationsToOverflow,
  analyzeMutation,
  ANY_MUTATION_CHANCE,
  triesFor,
} from '../js/mutation.js';
import { planColors, ownedColorsByRegion } from '../js/colorPlan.js';
import { getColor } from '../js/colors.js';
import { regionOpacity } from '../js/colorize.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sampleText = readFileSync(path.join(here, '../sample/sample-library.json'), 'utf8');
const tek = findSpecies('/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP');

test('32bit の足し算はゲームと同じく反転する', () => {
  assert.equal(addInt32(2147483647, 1), INT32_MIN);
  assert.equal(addInt32(1073741824, 1073741824), INT32_MIN);
  assert.equal(addInt32(-2147483619, -2147483619), 58); // マイナスどうしで反転してプラスに戻る
  assert.equal(addInt32(22, -2147483619), -2147483597);
  assert.equal(toInt32(4294967296), 0);
});

test('カウンターの判定', () => {
  assert.equal(counterCategory(0), 'clean');
  assert.equal(counterCategory(19), 'ok');
  assert.equal(counterCategory(20), 'over'); // 20ちょうどは変異の出どころになれない
  assert.equal(counterCategory(-5), 'of');
  assert.equal(counterTotal({ mutMat: 1, mutPat: -2147483620 }), -2147483619);
});

test('種類の判定 (TEK ギガと通常ギガを区別する)', () => {
  assert.equal(tek?.id, 'tek-giganotosaurus');
  assert.equal(findSpecies('/Game/PrimalEarth/Dinos/Giganotosaurus/Gigant_Character_BP.Gigant_Character_BP'), null);
  assert.equal(findSpecies('/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP_Malfunctioned.BionicGigant_Character_BP_Malfunctioned'), null);
  assert.equal(findSpecies("Blueprint'/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP_C'")?.id, 'tek-giganotosaurus');
});

test('サンプルのライブラリを読み取れる', () => {
  const lib = parseLibraryText(sampleText, 'sample.json');
  assert.equal(lib.game, 'ASA');
  assert.equal(lib.formatVersion, '1.13');
  assert.equal(lib.speciesCounts['tek-giganotosaurus'], 16);
  assert.equal(lib.creatures.length, 17); // TEK ギガ16体＋仮の個体1体
  const over = lib.creatures.find((c) => c.name === 'オーバー');
  assert.equal(over.mutPat, -2147483620);
  assert.equal(over.sex, 'male');
  const zero = lib.creatures.find((c) => c.name === 'ゼロ');
  assert.equal(zero.mutMat, 0); // 省略された項目は 0
  assert.deepEqual(zero.colors, [1, 0, 12, 0, 35, 12]);
  const dead = lib.creatures.find((c) => c.name === 'シボウ');
  assert.equal(dead.status, 'dead');
  assert.equal(isBreedable(dead), false);
  const neutered = lib.creatures.find((c) => c.name === 'キョセイ');
  assert.equal(isBreedable(neutered), false);
  const ph = lib.creatures.find((c) => c.name === 'ゼンダイ');
  assert.equal(ph.placeholder, true);
  const child = lib.creatures.find((c) => c.name === 'ツミアゲ');
  assert.equal(child.fatherGuid, ph.guid);
});

test('読み込めないファイルには分かりやすいエラーを出す', () => {
  assert.throws(() => parseLibraryText(''), LibraryError);
  assert.throws(() => parseLibraryText('<xml></xml>'), /古い形式/);
  assert.throws(() => parseLibraryText('{"a":1}'), /ライブラリファイルではない/);
  assert.throws(() => parseLibraryText('not json'), LibraryError);
});

test('変異の確率 (wiki の数字と一致する)', () => {
  assert.ok(Math.abs(ANY_MUTATION_CHANCE - 0.0731) < 0.0001);
  // 両親とも20未満、6ステータス、狙い1つ: wiki の「0.67%」(.0731*(1/6)*.55) とほぼ同じ
  const normal = targetMutationChance({ statCount: 6, fatherMut: 2, motherMut: 0, fatherStrength: 2, motherStrength: 0, fatherOk: true, motherOk: true });
  assert.ok(Math.abs(normal.pSuccess - 0.00685) < 0.0001, normal.pSuccess);
  // オスが20以上: 弱い方 (メス) が出どころに選ばれる45%だけ
  const over = targetMutationChance({ statCount: 6, fatherMut: 2, motherMut: 0, fatherStrength: 2, motherStrength: 0, fatherOk: false, motherOk: true });
  assert.ok(Math.abs(over.pSuccess - 0.00309) < 0.0001, over.pSuccess);
  // 最初の1回 (オスにまだ変異がない) は、受け継ぎを気にしなくてよい
  const first = targetMutationChance({ statCount: 6, fatherMut: 0, motherMut: 0, fatherStrength: 0, motherStrength: 0, fatherOk: true, motherOk: true });
  assert.ok(Math.abs(first.pSuccess - 0.01245) < 0.0001, first.pSuccess);
  assert.equal(triesFor(0.5, 0.9), 4);
});

test('OF までの世代数', () => {
  assert.equal(generationsToOverflow(2 ** 30), 2); // 1世代目 2^30、2世代目 2^31 で反転
  assert.equal(generationsToOverflow(2 ** 31), 1);
  assert.equal(generationsToOverflow(2), 31);
  assert.equal(generationsToOverflow(60), 27);
  assert.equal(generationsToOverflow(0), Infinity);
});

test('サンプルで変異ブリーディングの現在地を判断できる', () => {
  const lib = parseLibraryText(sampleText);
  const a = analyzeMutation({ creatures: lib.creatures, species: tek, stat: 0, serverMultipliers: lib.serverMultipliers, statName: '体力' });
  assert.equal(a.stackMale.c.name, 'ツミアゲ');
  assert.equal(a.mutations, 12);
  assert.equal(a.stageId, 'of-transfer'); // カウンター20以上で、OF済みの個体がいる
  assert.deepEqual(a.pendingFemales.map((r) => r.c.name), ['ツミアゲの娘']);
  assert.equal(a.transferMale.c.name, 'ゼロ');
  assert.equal(a.overflow.growMale.c.name, 'バイバイ');
  assert.equal(a.overflow.generations, 2);
  assert.ok(a.steps.some((s) => s.text.includes('オーバーの娘')));
  // 死亡・去勢・仮の個体は交配の候補にならない
  assert.ok(!a.males.some((r) => r.c.name === 'キョセイ'));
  assert.ok(!a.rows.some((r) => r.c.name === 'ゼンダイ'));

  // OF済みのオスを積み上げ役にすると、OF済みのメスとの掛け合わせを警告する
  const over = lib.creatures.find((c) => c.name === 'オーバー');
  const b = analyzeMutation({ creatures: lib.creatures, species: tek, stat: 8, stackMaleGuid: over.guid, serverMultipliers: lib.serverMultipliers });
  assert.equal(b.stageId, 'of-stack');
  assert.ok(b.warnings.some((w) => w.includes('オーバーの娘')));
  assert.ok(!b.usableFemales.some((r) => r.c.name === 'オーバーの娘'));
});

test('色の選択肢は交配できる個体が持つ色だけ', () => {
  const lib = parseLibraryText(sampleText);
  const owned = ownedColorsByRegion(lib.creatures, [0, 2, 4]);
  // シボウ (死亡) だけが部位0に持つ色 25 は出てこない
  assert.ok(!owned[0].has(25));
  // キョセイ (去勢) だけが部位2に持つ色 25 も出てこない
  assert.ok(!owned[2].has(25));
  assert.ok(owned[4].has(36));
});

test('カラーのロードマップ', () => {
  const lib = parseLibraryText(sampleText);
  // ゼロ♂ は 部位0=1(Red) 部位2=12(Light Red)、メス01 は 部位4=36(Albino)
  const plan = planColors({ creatures: lib.creatures, regions: [0, 2, 4], target: { 0: 1, 2: 12, 4: 36 }, finalSex: 'any' });
  assert.equal(plan.status, 'ok');
  const last = plan.steps.at(-1);
  assert.ok(last.isFinal);
  assert.ok(last.pTotal > 0 && last.pTotal <= 1);
  // すでに持っている組み合わせ
  const have = planColors({ creatures: lib.creatures, regions: [0, 2, 4], target: { 0: 14, 2: 12, 4: 36 }, finalSex: 'any' });
  assert.equal(have.status, 'owned');
  assert.equal(have.owned[0].name, 'メス01');
  // オスが欲しい場合は掛け合わせが必要
  const male = planColors({ creatures: lib.creatures, regions: [0, 2, 4], target: { 0: 14, 2: 12, 4: 36 }, finalSex: 'male' });
  assert.equal(male.status, 'ok');
  // 指定なしだけ
  assert.equal(planColors({ creatures: lib.creatures, regions: [0, 2, 4], target: {}, finalSex: 'any' }).status, 'no-target');
  // 持っていない色
  assert.equal(planColors({ creatures: lib.creatures, regions: [0, 2, 4], target: { 0: 99 }, finalSex: 'any' }).status, 'impossible');
});

test('ロードマップの確率は遺伝のルールどおり', () => {
  const mk = (name, sex, colors) => ({ guid: name, name, sex, status: 'available', neutered: false, placeholder: false, colors });
  const creatures = [
    mk('A', 'male', [1, 0, 2, 0, 3, 0]),
    mk('B', 'female', [1, 0, 5, 0, 6, 0]),
    mk('C', 'female', [7, 0, 8, 0, 3, 0]),
  ];
  // 部位0=1 (両親とも持つ→確定)、部位2=2 (父だけ→50%)
  const p = planColors({ creatures, regions: [0, 2, 4], target: { 0: 1, 2: 2 }, finalSex: 'any' });
  assert.equal(p.status, 'owned'); // A がすでに持っている
  const q = planColors({ creatures, regions: [0, 2, 4], target: { 0: 1, 2: 2 }, finalSex: 'female' });
  assert.equal(q.status, 'ok');
  assert.equal(q.steps.length, 1);
  assert.equal(q.steps[0].pColor, 0.5); // 部位0は確定、部位2は50%
  assert.equal(q.steps[0].pSex, 0.5);
  assert.equal(q.steps[0].father.creature.name, 'A');
  assert.equal(q.steps[0].mother.creature.name, 'B');
});

test('色の表と塗り分け', () => {
  assert.equal(getColor(1).hex, '#FF0000');
  assert.equal(getColor(36).name, 'Dino Albino');
  assert.equal(getColor(128).dye, true);
  assert.equal(getColor(0).name, '色なし');
  assert.equal(regionOpacity(0, 255, 0, 0), 1);
  assert.equal(regionOpacity(4, 255, 255, 0), 1);
  assert.equal(regionOpacity(2, 255, 255, 0), 0);
});
