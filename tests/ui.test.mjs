// 画面の見せ方まわりのテスト (要約の「次にやること」と、画面の状態の保存)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { parseLibraryText } from '../js/asb.js';
import { findSpecies } from '../js/species/index.js';
import { analyzeParents, currentStage } from '../js/breeding.js';
import { nextActionText } from '../js/ui/mutationView.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const lib = parseLibraryText(readFileSync(path.join(here, '../sample/sample-library.json'), 'utf8'));
const tek = findSpecies('/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP');
const tekCreatures = lib.creatures.filter((c) => c.speciesId === 'tek-giganotosaurus');
const byName = (name) => lib.creatures.find((c) => c.name === name);

test('次にやること: ステータス未選択・目印なし', () => {
  assert.equal(nextActionText(null, null, null), '①で、変異させたいステータスを選ぶ');
  const a = analyzeParents({ creatures: tekCreatures, species: tek, stat: 0, marker: '' });
  assert.equal(nextActionText(a, 0, currentStage(a, false)), '「設定」タブで、親の目印を入力する');
});

test('次にやること: 準備の段階 (オスを選ぶ・メスをそろえる)', () => {
  const a = analyzeParents({ creatures: tekCreatures, species: tek, stat: 0, marker: '親_' });
  assert.equal(currentStage(a, false), 'prepare');
  assert.match(nextActionText(a, 0, 'prepare'), /このオスで計算する/);

  const m2 = byName('親_ツミアゲ2');
  const b = analyzeParents({ creatures: tekCreatures, species: tek, stat: 0, marker: '親_', calcMaleGuid: m2.guid });
  assert.equal(nextActionText(b, 0, currentStage(b, false)), 'メス代表を、体力の個体値が 42のメスにする');

  const onlyMale = [byName('親_ツミアゲ')];
  const c = analyzeParents({ creatures: onlyMale, species: tek, stat: 0, marker: '親_' });
  assert.match(nextActionText(c, 0, currentStage(c, false)), /クリーンなメス1体の名前に「親_」/);
});

test('次にやること: 積み上げ中は、使える子の数を示す', () => {
  const list = tekCreatures.filter((c) => c.name !== '親_ツミアゲ2');
  const a = analyzeParents({ creatures: list, species: tek, stat: 0, marker: '親_' });
  const stage = currentStage(a, false);
  assert.equal(stage, 'stack');
  assert.equal(nextActionText(a, 0, stage), `積み上げ用オス × クリーンなメスで卵を産ませる。子の体力が ${a.calcMale.total + 2} なら使える子`);
});

test('次にやること: OF の段階と完成', () => {
  const list = tekCreatures.filter((c) => c.name !== '親_ツミアゲ2');
  const a = analyzeParents({ creatures: list, species: tek, stat: 0, marker: '親_' });
  assert.match(nextActionText(a, 0, 'of-grow'), /⑦で OF 用の系統を作る/);
  assert.match(nextActionText(a, 0, 'of-transfer'), /OF済みのメス/);
  assert.equal(nextActionText(a, 0, 'done'), '体力は完成（127回）。①で次のステータスを選ぶ');
});

test('画面の状態 (開閉・前回のタブ) を保存して読み直す', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const storage = await import('../js/storage.js');
  // 保存がなければ初期値
  const s0 = storage.loadSettings();
  assert.deepEqual(s0.ui, { open: {}, lastTab: null });
  // 保存して読み直す
  s0.ui.open['mut-stages'] = true;
  s0.ui.lastTab = 'mutation';
  storage.saveSettings(s0);
  const s1 = storage.loadSettings();
  assert.equal(s1.ui.open['mut-stages'], true);
  assert.equal(s1.ui.lastTab, 'mutation');
  // 1.3.0 までの設定 (ui がない) でも、ほかの設定はそのまま
  store.set('numabri:settings:v1', JSON.stringify({ parentMarker: '厳選_', autoLoad: false }));
  const s2 = storage.loadSettings();
  assert.equal(s2.parentMarker, '厳選_');
  assert.equal(s2.autoLoad, false);
  assert.deepEqual(s2.ui, { open: {}, lastTab: null });
  // 読み込んだ設定の ui は、初期値と別のもの (初期値を書き換えない)
  s2.ui.open.x = true;
  assert.deepEqual(storage.DEFAULT_SETTINGS.ui, { open: {}, lastTab: null });
});
