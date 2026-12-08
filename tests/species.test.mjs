// 生物の設定と、生物ごとに分けて扱う仕組みのテスト。実行: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { SPECIES_LIST, findSpecies, getSpeciesById } from '../js/species/index.js';
import { parseLibraryText } from '../js/asb.js';
import { analyzeParents, mutationOdds } from '../js/breeding.js';
import { ownedColorsByRegion } from '../js/colorPlan.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const lib = parseLibraryText(readFileSync(path.join(root, 'sample/sample-library.json'), 'utf8'));
const of = (id) => lib.creatures.filter((c) => c.speciesId === id);

test('対応している生物は4種類で、設定に抜けがない', () => {
  assert.deepEqual(SPECIES_LIST.map((s) => s.id), ['tek-giganotosaurus', 'tek-rex', 'enigmasaur', 'snow-owl']);
  for (const sp of SPECIES_LIST) {
    assert.ok(sp.nameJa && sp.nameEn && sp.shortNameJa, sp.id);
    assert.ok(Array.isArray(sp.blueprints) && sp.blueprints.length > 0, sp.id);
    assert.ok(Array.isArray(sp.separateFrom), sp.id);
    // 変異の対象: 気絶値 (2) と移動速度 (9) は含めない
    assert.ok(!sp.mutableStats.includes(2) && !sp.mutableStats.includes(9), sp.id);
    // 部位は 0〜5 で、重複しない
    const idx = sp.colorRegions.map((r) => r.index);
    assert.equal(new Set(idx).size, idx.length, sp.id);
    assert.ok(idx.every((i) => i >= 0 && i <= 5), sp.id);
    assert.ok(sp.colorRegions.every((r) => r.nameJa && r.nameEn), sp.id);
    // 画像が実際にある
    assert.ok(existsSync(path.join(root, sp.image.base)), sp.image.base);
    assert.ok(existsSync(path.join(root, sp.image.mask)), sp.image.mask);
    assert.ok(sp.breeding.incubationSec > 0 && sp.breeding.maturationSec > 0, sp.id);
    assert.ok(sp.imageNote === null || typeof sp.imageNote === 'string', sp.id);
  }
});

test('生物ごとの変異の対象ステータスと部位 (調査結果どおり)', () => {
  // 4種とも 体力・スタミナ・酸素量・食料・重量・近接攻撃力 の6種類
  for (const id of ['tek-giganotosaurus', 'tek-rex', 'enigmasaur', 'snow-owl']) {
    assert.deepEqual(getSpeciesById(id).mutableStats, [0, 1, 3, 4, 7, 8], id);
  }
  const regions = (id) => getSpeciesById(id).colorRegions.map((r) => r.index);
  assert.deepEqual(regions('tek-giganotosaurus'), [0, 2, 4]);
  assert.deepEqual(regions('tek-rex'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(regions('enigmasaur'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(regions('snow-owl'), [0, 2, 4, 5]);
  // エニグマサウルスだけ、変身についての注意書きがある
  assert.match(getSpeciesById('enigmasaur').imageNote, /変身中の見た目とは異なります/);
  assert.equal(getSpeciesById('snow-owl').imageNote, null);
});

test('種の識別名で見分け、似た別の種類は混ぜない', () => {
  assert.equal(findSpecies('/Game/PrimalEarth/Dinos/Rex/BionicRex_Character_BP.BionicRex_Character_BP')?.id, 'tek-rex');
  assert.equal(findSpecies('/Game/ASA/Dinos/Chameleon/Chameleon_Character_BP.Chameleon_Character_BP')?.id, 'enigmasaur');
  assert.equal(findSpecies('/Game/Extinction/Dinos/Owl/Owl_Character_BP.Owl_Character_BP')?.id, 'snow-owl');
  // 別の種類
  for (const bp of [
    '/Game/PrimalEarth/Dinos/Rex/Rex_Character_BP.Rex_Character_BP', // 通常のティラノ
    '/Game/Genesis/Dinos/MissionVariants/Gauntlet/Lunar/BionicRex_Character_BP_Malfunctioned_Gauntlet.BionicRex_Character_BP_Malfunctioned_Gauntlet', // 故障 TEK ティラノ
    '/Game/Genesis2/Dinos/BiomeVariants/Owl_Character_BP_Eden.Owl_Character_BP_Eden', // R-雪フクロウ
    '/Game/Extinction/Dinos/Owl/Ghost_Owl_Character_BP.Ghost_Owl_Character_BP', // 雪フクロウの幽霊
    '/Game/LostColony/Missions/Overworld/Outpost/Dinos/Owl_Character_BP_Outpost.Owl_Character_BP_Outpost', // 拠点用
    '/Game/Genesis/Dinos/MissionVariants/Gauntlet/Arctic/Owl_Character_BP_Gauntlet.Owl_Character_BP_Gauntlet', // ミッション用
  ]) {
    assert.equal(findSpecies(bp), null, bp);
  }
});

test('サンプルのライブラリを生物ごとに数える', () => {
  assert.equal(lib.speciesCounts['tek-giganotosaurus'], 18);
  assert.equal(lib.speciesCounts['tek-rex'], 4);
  assert.equal(lib.speciesCounts['enigmasaur'], 3);
  assert.equal(lib.speciesCounts['snow-owl'], 3);
  // 別の種類は「そのほか」として数え、個体は残さない
  assert.equal(lib.speciesCounts['other:Rex'], 1);
  assert.equal(lib.speciesCounts['other:Owl Eden'], 1);
  assert.equal(lib.creatures.length, 19 + 4 + 3 + 3);
  assert.ok(!lib.creatures.some((c) => c.name === 'アール雪フクロウ' || c.name === 'ふつうのティラノ'));
});

test('目印の付いた親は、選んだ生物の中だけから探す', () => {
  const rex = getSpeciesById('tek-rex');
  const a = analyzeParents({ creatures: of('tek-rex'), species: rex, stat: 8, marker: '親_' });
  assert.deepEqual(a.males.map((r) => r.c.name), ['親_ティラノ']);
  assert.deepEqual(a.females.map((r) => r.c.name), ['親_ティラノメス']);
  assert.equal(a.calcMale.c.name, '親_ティラノ');
  assert.equal(a.readiness.ready, true);
  assert.deepEqual(a.children.filter((r) => r.mutated).map((r) => r.c.name), ['ティラノの息子']);

  const owl = getSpeciesById('snow-owl');
  const b = analyzeParents({ creatures: of('snow-owl'), species: owl, stat: 1, marker: '親_' });
  assert.deepEqual(b.males.map((r) => r.c.name), ['親_フクロウ']);
  assert.deepEqual(b.females.map((r) => r.c.name), ['親_フクロウメス']);
});

test('確率は生物ごとの対象ステータスの数で計算する', () => {
  const rex = getSpeciesById('tek-rex');
  const a = analyzeParents({ creatures: of('tek-rex'), species: rex, stat: 8, marker: '親_' });
  const odds = mutationOdds({ stats: rex.mutableStats, stat: 8, male: a.calcMale.c, female: a.rep.c });
  // 両親とも20未満なので、1回の抽選で目的のステータスに変異が起きる確率は (1/6) × 2.5%。抽選は3回
  assert.ok(Math.abs(odds.pStat - (1 - (1 - 0.025 / 6) ** 3)) < 1e-12, odds.pStat);
  // 仮に対象が4種類の生物なら (1/4) × 2.5% になる (数を生物ごとに使っていることの確認)
  const four = mutationOdds({ stats: [0, 1, 7, 8], stat: 8, male: a.calcMale.c, female: a.rep.c });
  assert.ok(Math.abs(four.pStat - (1 - (1 - 0.025 / 4) ** 3)) < 1e-12, four.pStat);
});

test('色の候補は、その生物の使われている部位だけ', () => {
  const owl = getSpeciesById('snow-owl');
  const owned = ownedColorsByRegion(of('snow-owl'), owl.colorRegions.map((r) => r.index));
  assert.deepEqual(Object.keys(owned).map(Number).sort(), [0, 2, 4, 5]);
  assert.ok(owned[4].has(18)); // 親_フクロウ の部位4 は White (18)
  // R-雪フクロウの色 (部位0 = NearBlack 56) は混ざらない
  assert.ok(!owned[0].has(56));
});

test('1.2.0 までの設定は TEK ギガ用として引き継ぎ、生物ごとに別々に保存する', async () => {
  // ブラウザの保存場所 (localStorage) のかわり
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const storage = await import('../js/storage.js');
  store.set(
    'numabri:settings:v1',
    JSON.stringify({
      remember: true,
      autoLoad: false,
      speciesId: 'tek-giganotosaurus',
      parentMarker: '親_',
      mutation: { stat: 0, calcMale: { 0: 'guid-a' }, femaleCount: 12 },
      color: { target: { 0: 14 }, finalSex: 'male', protect: { 'guid-a': [0] } },
      overrides: { x: { mutMat: 1 } },
    }),
  );
  const s = storage.loadSettings();
  assert.equal(s.autoLoad, false);
  assert.equal(s.parentMarker, '親_');
  assert.equal(s.mutation, undefined); // 古い置き場所は使わない
  const giga = storage.speciesSettings(s, 'tek-giganotosaurus');
  assert.equal(giga.mutation.stat, 0);
  assert.equal(giga.mutation.femaleCount, 12);
  assert.deepEqual(giga.mutation.calcMale, { 0: 'guid-a' });
  assert.deepEqual(giga.color.target, { 0: 14 });
  assert.equal(giga.color.finalSex, 'male');
  assert.equal(giga.color.subjectSex, 'same'); // 足りない項目は初期値
  assert.deepEqual(s.overrides, { x: { mutMat: 1 } });

  // ほかの生物は、まっさらな設定から始まる
  const owl = storage.speciesSettings(s, 'snow-owl');
  assert.equal(owl.mutation.stat, null);
  assert.deepEqual(owl.color.target, {});
  owl.color.target[5] = 28;
  storage.saveSettings(s);

  // 保存して読み直しても、生物ごとに分かれている
  const again = storage.loadSettings();
  assert.deepEqual(storage.speciesSettings(again, 'snow-owl').color.target, { 5: 28 });
  assert.deepEqual(storage.speciesSettings(again, 'tek-giganotosaurus').color.target, { 0: 14 });
  assert.equal(JSON.parse(store.get('numabri:settings:v1')).mutation, undefined);
  delete globalThis.localStorage;
});
