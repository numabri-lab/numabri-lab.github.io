// 対応している生物の一覧。
// 生物を追加するときは、js/species/ に1ファイル作り、ここに import と一覧への追加をする
// (手順は docs/adding-species.md)。一覧の順番が、画面の切り替えボタンの並び順になる。
import tekGiganotosaurus from './tek-giganotosaurus.js';
import tekRex from './tek-rex.js';
import enigmasaur from './enigmasaur.js';
import snowOwl from './snow-owl.js';

export const SPECIES_LIST = [tekGiganotosaurus, tekRex, enigmasaur, snowOwl];

/** ゲーム内部の名前 (例: /Game/.../BionicGigant_Character_BP.BionicGigant_Character_BP) の最後の部分を取り出す */
function className(blueprint) {
  if (!blueprint) return '';
  let s = String(blueprint).trim();
  s = s.replace(/^Blueprint'/, '').replace(/'$/, '');
  const dot = s.lastIndexOf('.');
  if (dot >= 0) s = s.slice(dot + 1);
  else s = s.slice(s.lastIndexOf('/') + 1);
  return s.replace(/_C$/, '');
}

const byClass = new Map();
for (const sp of SPECIES_LIST) {
  for (const bp of sp.blueprints) {
    const key = className(bp).toLowerCase();
    // 同じ名前を2つの生物に登録してしまう間違いを防ぐ
    if (byClass.has(key)) throw new Error(`生物の設定で、ゲーム内部の名前が重複しています: ${bp}`);
    byClass.set(key, sp);
  }
}

/** ライブラリの speciesBlueprint から、対応している生物を探す。対応していなければ null */
export function findSpecies(blueprint) {
  return byClass.get(className(blueprint).toLowerCase()) ?? null;
}

export function getSpeciesById(id) {
  return SPECIES_LIST.find((s) => s.id === id) ?? null;
}

/** 表示用: 対応していない生物の名前を、ゲーム内部の名前から作る */
export function blueprintDisplayName(blueprint) {
  const c = className(blueprint);
  return c ? c.replace(/_character_bp/i, '').replace(/_/g, ' ') : '不明';
}
