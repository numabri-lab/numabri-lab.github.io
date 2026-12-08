// エニグマサウルスの情報 (2026年11月の ASA アップデートで追加された DLC「Fantastic Tames」の生物)。
// 書き方は tek-giganotosaurus.js と同じ (各項目の意味は docs/adding-species.md を参照)。
export default {
  id: 'enigmasaur',
  nameJa: 'エニグマサウルス',
  nameEn: 'Enigmasaur',
  shortNameJa: 'エニグマ',

  // ASB のライブラリファイルの speciesBlueprint に記録される、ゲーム内部の名前。
  // ゲーム内部では「カメレオン」という名前になっている。
  // ASB は ASA 用データの 97.0.1 版 (2026年11月) から対応。
  blueprints: ['/Game/ASA/Dinos/Chameleon/Chameleon_Character_BP.Chameleon_Character_BP'],
  separateFrom: [],

  // 野生レベル・変異が入るステータス (ASA)。
  // 0 体力 / 1 スタミナ / 3 酸素量 / 4 食料 / 7 重量 / 8 近接攻撃力
  // 移動速度 (9) は ASA ではレベルが入らないため含めない。
  // 出典: ASB の ASA 用データ (fullStatsRaw、skipWildLevelStats = 512)
  mutableStats: [0, 1, 3, 4, 7, 8],

  // ASA で使われている色の部位 (6か所すべて)。
  // 出典: ASB の ASA 用データで6か所すべてに名前と色の一覧がある
  //       (ark.wiki.gg にはまだ配色の情報がない)。
  //       部位 3〜5 は画像の上では薄く重なる程度にしか見えない。
  colorRegions: [
    { index: 0, nameJa: 'ベース', nameEn: 'Base' },
    { index: 1, nameJa: '模様1', nameEn: 'Pattern 1' },
    { index: 2, nameJa: '模様2', nameEn: 'Pattern 2' },
    { index: 3, nameJa: '模様3', nameEn: 'Pattern 3' },
    { index: 4, nameJa: 'お腹', nameEn: 'Belly' },
    { index: 5, nameJa: '背中', nameEn: 'Back' },
  ],

  // 画像 (arkutils/species-images, MIT License)
  //   Enigmasaur_ASA.png / Enigmasaur_ASA_m.png (横向き。変身前の本来の姿)
  //   ※ Enigmasaur_ASA_v1.png はポーズ違い (正面寄り) で、こちらは使わない。
  image: {
    base: 'img/species/enigmasaur.png',
    mask: 'img/species/enigmasaur_m.png',
  },
  // 色のプレビューの下に出す注意書き (変身する生物のため)
  imageNote: '変身前の本来の姿です。変身中の見た目とは異なります。',

  // 繁殖にかかる時間 (サーバー倍率 1 倍のとき、秒)。出典: ASB の ASA 用データ
  breeding: {
    incubationSec: 3999.68003,
    maturationSec: 166666.667,
    matingCooldownMinSec: 64800,
    matingCooldownMaxSec: 172800,
  },
};
