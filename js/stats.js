// ステータスの番号と名前。ASB のライブラリファイルでは、ステータスは
// 次の順番の12個の数字の並びとして記録されている。
export const STAT_COUNT = 12;

export const STAT_NAMES = [
  '体力',       // 0 Health
  'スタミナ',   // 1 Stamina
  '気絶値',     // 2 Torpidity
  '酸素量',     // 3 Oxygen
  '食料',       // 4 Food
  '水分',       // 5 Water
  '体温',       // 6 Temperature
  '重量',       // 7 Weight
  '近接攻撃力', // 8 Melee Damage
  '移動速度',   // 9 Movement Speed
  '耐性',       // 10 Fortitude
  '作業速度',   // 11 Crafting Speed
];

export function statName(index) {
  return STAT_NAMES[index] ?? `ステータス${index}`;
}
