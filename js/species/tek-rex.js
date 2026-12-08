// TEK ティラノサウルスの情報。書き方は tek-giganotosaurus.js と同じ
// (各項目の意味は docs/adding-species.md を参照)。
export default {
  id: 'tek-rex',
  nameJa: 'TEK ティラノサウルス',
  nameEn: 'Tek Rex',
  shortNameJa: 'TEK ティラノ',

  // ASB のライブラリファイルの speciesBlueprint に記録される、ゲーム内部の名前。
  // 次のものは名前が違う別の種類なので、混ざらない (掛け合わせできないため):
  //   通常のティラノサウルス (Rex_Character_BP)
  //   故障した TEK ティラノサウルス (BionicRex_Character_BP_Malfunctioned_…、ジェネシスのミッション用)
  blueprints: ['/Game/PrimalEarth/Dinos/Rex/BionicRex_Character_BP.BionicRex_Character_BP'],
  separateFrom: ['通常のティラノサウルス', '故障した TEK ティラノサウルス（ミッション用）'],

  // 野生レベル・変異が入るステータス (ASA)。
  // 0 体力 / 1 スタミナ / 3 酸素量 / 4 食料 / 7 重量 / 8 近接攻撃力
  // 移動速度 (9) は ASA ではレベルが入らないため含めない。
  // 出典: ASB の種データ (values.json の fullStatsRaw、ASA-values.json の skipWildLevelStats = 512)
  mutableStats: [0, 1, 3, 4, 7, 8],

  // ASA で使われている色の部位 (6か所すべて)。
  // 出典: ASB の ASA 用データ (ASA-values.json) で6か所すべてに名前と色の一覧がある。
  //       ark.wiki.gg「Rex」ページの ASA 版 Tek Rex の配色欄も6か所すべてに色の一覧がある。
  //       部位の名前は、マスク画像の塗り分けと合う ASB の ASA 用の名前を使う
  //       (wiki の ASA 欄の名前は旧作 (ASE) と同じで、画像と合わない)。
  //       部位 1〜3 は画像の上では小さい範囲にしか見えない。
  colorRegions: [
    { index: 0, nameJa: 'メイン装甲', nameEn: 'Main Plates' },
    { index: 1, nameJa: 'お腹とシマ', nameEn: 'Belly & Stripes' },
    { index: 2, nameJa: '側面', nameEn: 'Sides' },
    { index: 3, nameJa: 'シマ', nameEn: 'Stripes' },
    { index: 4, nameJa: 'アクセント装甲', nameEn: 'Accent Plates' },
    { index: 5, nameJa: 'ライト', nameEn: 'Lights' },
  ],

  // 画像 (arkutils/species-images, MIT License)
  //   Tek Rex_ASA.png / Tek Rex_ASA_m.png
  image: {
    base: 'img/species/tek-rex.png',
    mask: 'img/species/tek-rex_m.png',
  },
  imageNote: null,

  // 繁殖にかかる時間 (サーバー倍率 1 倍のとき、秒)。
  // 出典: ASB の種データ (ASA 用データに上書きがないため values.json の値)
  breeding: {
    incubationSec: 17998.5601,
    maturationSec: 333333.333,
    matingCooldownMinSec: 64800,
    matingCooldownMaxSec: 172800,
  },
};
