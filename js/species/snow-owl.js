// 雪フクロウの情報 (通常種のみ)。書き方は tek-giganotosaurus.js と同じ
// (各項目の意味は docs/adding-species.md を参照)。
export default {
  id: 'snow-owl',
  nameJa: '雪フクロウ',
  nameEn: 'Snow Owl',
  shortNameJa: '雪フクロウ',

  // ASB のライブラリファイルの speciesBlueprint に記録される、ゲーム内部の名前。
  // 次のものは名前が違う別の種類なので、混ざらない (掛け合わせできないため):
  //   R-雪フクロウ (Owl_Character_BP_Eden、ジェネシス2)
  //   雪フクロウの幽霊 (Ghost_Owl_Character_BP)
  //   ミッション・拠点用の雪フクロウ (Owl_Character_BP_Gauntlet / _STA / _Outpost)
  //   ※ _Outpost (ロストコロニー) は ASB でも「Snow Owl」と表示されるが、別の種類。
  blueprints: ['/Game/Extinction/Dinos/Owl/Owl_Character_BP.Owl_Character_BP'],
  separateFrom: ['R-雪フクロウ', '雪フクロウの幽霊', 'ミッション・拠点用の雪フクロウ'],

  // 野生レベル・変異が入るステータス (ASA)。
  // 0 体力 / 1 スタミナ / 3 酸素量 / 4 食料 / 7 重量 / 8 近接攻撃力
  // 移動速度 (9) は ASA ではレベルが入らないため含めない。
  // 出典: ASB の種データ (values.json の fullStatsRaw、ASA-values.json の skipWildLevelStats = 512)
  mutableStats: [0, 1, 3, 4, 7, 8],

  // ASA で使われている色の部位 (0・2・4・5 の4か所。1・3 は使われていない)。
  // 出典: ASB の ASA 用データ (部位 1・3 は空欄)、ark.wiki.gg「Snow Owl」の ASA 版の配色欄、
  //       species-images のマスク画像 (部位 1・3 は塗り分けがない)。
  //       名前は ASB の ASA 用の名前を使う。
  colorRegions: [
    { index: 0, nameJa: '体と翼', nameEn: 'Body & Wing' },
    { index: 2, nameJa: '翼の模様', nameEn: 'Wing Highlights' },
    { index: 4, nameJa: 'お腹と顔', nameEn: 'Belly & Face' },
    { index: 5, nameJa: '体の模様', nameEn: 'Body Highlights' },
  ],

  // 画像 (arkutils/species-images, MIT License)
  //   Snow Owl_ASA.png / Snow Owl_ASA_m.png
  image: {
    base: 'img/species/snow-owl.png',
    mask: 'img/species/snow-owl_m.png',
  },
  imageNote: null,

  // 繁殖にかかる時間 (サーバー倍率 1 倍のとき、秒)。
  // 出典: ASB の種データ (ASA 用データに上書きがないため values.json の値)
  breeding: {
    incubationSec: 10587.3883,
    maturationSec: 196078.431,
    matingCooldownMinSec: 64800,
    matingCooldownMaxSec: 172800,
  },
};
