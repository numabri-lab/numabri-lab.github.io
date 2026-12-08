// TEK ギガノトサウルスの情報。
// 新しい生物を追加するときは、このファイルをまねて1ファイル作り、
// js/species/index.js の一覧に加えてください (手順は docs/adding-species.md)。
export default {
  id: 'tek-giganotosaurus',
  nameJa: 'TEK ギガノトサウルス',
  nameEn: 'Tek Giganotosaurus',
  shortNameJa: 'TEK ギガ',

  // ASB のライブラリファイルの speciesBlueprint に記録される、ゲーム内部の名前。
  // 通常のギガノトサウルス (Gigant_Character_BP) とは別の種類として扱う
  // (TEK 種と通常種は掛け合わせできないため)。
  blueprints: [
    '/Game/PrimalEarth/Dinos/Giganotosaurus/BionicGigant_Character_BP.BionicGigant_Character_BP',
  ],
  // 画面に「別の種類として扱うもの」として出す名前
  separateFrom: ['通常のギガノトサウルス'],

  // 野生レベル・変異が入るステータス (ASA)。
  // 0 体力 / 1 スタミナ / 3 酸素量 / 4 食料 / 7 重量 / 8 近接攻撃力
  // 移動速度 (9) は ASA ではレベルが入らないため含めない。
  // 出典: ASB の種データ (values.json / ASA-values.json の skipWildLevelStats など)
  mutableStats: [0, 1, 3, 4, 7, 8],

  // ASA で使われている色の部位。
  // 出典: ark.wiki.gg「Giganotosaurus」ページの ASA 版 Tek Giganotosaurus の配色欄
  //       (部位 1・3・5 は大型アップデート (TLC) 以降は使われていない、と記載)。
  //       species-images のマスク画像も部位 0・2・4 だけが塗り分けられている。
  colorRegions: [
    { index: 0, nameJa: '第二装甲', nameEn: 'Secondary Plating' },
    { index: 2, nameJa: '第三装甲', nameEn: 'Tertiary Plating' },
    { index: 4, nameJa: 'メイン装甲', nameEn: 'Main Plating' },
  ],

  // 画像 (arkutils/species-images, MIT License)
  //   Tek Giganotosaurus_ASA.png / Tek Giganotosaurus_ASA_m.png
  image: {
    base: 'img/species/tek-giganotosaurus.png',
    mask: 'img/species/tek-giganotosaurus_m.png',
  },
  // 色のプレビューの下に出す注意書き (なければ null)
  imageNote: null,

  // 繁殖にかかる時間 (サーバー倍率 1 倍のとき、秒)。出典: ASB の ASA 用データ
  breeding: {
    incubationSec: 179985.601,
    maturationSec: 878348.704,
    matingCooldownMinSec: 64800,
    matingCooldownMaxSec: 172800,
  },
};
