// ARK Smart Breeding (ASB) のライブラリファイル (.asb) を読み取る部品。
// ファイルは読むだけで、書き換えることはない。
//
// ファイルの形式 (ASB のソースコード cadon/ARKStatsExtractor で確認):
//   中身は JSON。全体は次のような形。
//   {
//     "FormatVersion": "1.13",
//     "Game": "ASA",                      … ASA 用なら "ASA"、ASE 用なら "ASE"
//     "serverMultipliers": { ... },       … サーバー倍率 (成長速度など)
//     "creatures": [ { 1体分 }, ... ]
//   }
//   1体分の主な項目:
//     speciesBlueprint   … 種類 (ゲーム内部の名前)
//     name               … 名前
//     sex                … 0 不明 / 1 オス / 2 メス / 3 指定なし
//     status             … 0 生存 / 1 死亡 / 2 利用不可 / 3 オベリスク / 4 クライオポッド
//     flags              … 128 去勢済み / 256 仮の個体 (親として名前だけ登録されたもの) など
//     guid               … 個体番号
//     fatherGuid / motherGuid … 父・母の個体番号 (不明なら項目なし)
//     levelsWild         … 野生レベル (12個の並び)
//     levelsMutated      … 変異レベル (12個の並び、ASA のみ)
//     mutationsMaternal / mutationsPaternal … 変異カウンター (母系 / 父系)。32bit整数。
//                          0 のときは項目ごと省略される。OF 済みはマイナスの値がそのまま入る。
//     colors             … 色ID (部位0〜5の6個の並び)
//   値が 0 や空の項目は省略されることが多いので、無い場合は 0 として扱う。

import { toInt32 } from './int32.js';
import { STAT_COUNT } from './stats.js';
import { findSpecies, blueprintDisplayName, SPECIES_LIST } from './species/index.js';

const STATUS = ['available', 'dead', 'unavailable', 'obelisk', 'cryopod'];
export const STATUS_LABELS = {
  available: '生存',
  dead: '死亡',
  unavailable: '利用不可',
  obelisk: 'オベリスク',
  cryopod: 'クライオポッド',
};

const FLAG_NEUTERED = 128;
const FLAG_PLACEHOLDER = 256;
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

export const SUPPORTED_FORMAT_VERSION = '1.13';

export class LibraryError extends Error {}

function numArray(arr, len) {
  if (!Array.isArray(arr)) return null;
  const out = new Array(len).fill(0);
  for (let i = 0; i < len && i < arr.length; i++) {
    const v = Number(arr[i]);
    out[i] = Number.isFinite(v) ? Math.trunc(v) : 0;
  }
  return out;
}

function guidOrNull(g) {
  if (typeof g !== 'string' || !g || g === EMPTY_GUID) return null;
  return g.toLowerCase();
}

/** 1体分のデータを、アプリで使いやすい形に整える */
export function normalizeCreature(raw, index) {
  const flags = toInt32(raw.flags ?? 0);
  const statusNum = Number(raw.status ?? 0);
  const sexNum = Number(raw.sex ?? 0);
  return {
    guid: guidOrNull(raw.guid) ?? `no-guid-${index}`,
    name: typeof raw.name === 'string' ? raw.name : '',
    blueprint: typeof raw.speciesBlueprint === 'string' ? raw.speciesBlueprint : '',
    sex: sexNum === 1 ? 'male' : sexNum === 2 ? 'female' : 'unknown',
    status: STATUS[statusNum] ?? 'available',
    neutered: (flags & FLAG_NEUTERED) !== 0,
    placeholder: (flags & FLAG_PLACEHOLDER) !== 0,
    levelsWild: numArray(raw.levelsWild, STAT_COUNT),
    levelsMutated: numArray(raw.levelsMutated, STAT_COUNT),
    mutMat: toInt32(raw.mutationsMaternal ?? 0),
    mutPat: toInt32(raw.mutationsPaternal ?? 0),
    colors: numArray(raw.colors, 6),
    fatherGuid: guidOrNull(raw.fatherGuid),
    motherGuid: guidOrNull(raw.motherGuid),
    isBred: !!raw.isBred,
    generation: Number.isFinite(Number(raw.generation)) ? Number(raw.generation) : 0,
    growingUntil: typeof raw.growingUntil === 'string' ? raw.growingUntil : null,
  };
}

/** 交配に使える個体か (死亡・去勢済み・仮の個体は使えない) */
export function isBreedable(c) {
  return !c.placeholder && !c.neutered && c.status !== 'dead' && (c.sex === 'male' || c.sex === 'female');
}

function compareVersion(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * ライブラリファイルの中身 (文字) を読み取る。
 * 問題があれば LibraryError を投げる (メッセージはそのまま画面に出せる日本語)。
 */
export function parseLibraryText(text, fileName = '') {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new LibraryError('ファイルが空です。ASB のライブラリファイル（.asb）を選んでください。');
  }
  const body = text.replace(/^﻿/, '').trim();
  if (body.startsWith('<')) {
    throw new LibraryError(
      'これは古い形式（.xml）のファイルのようです。今の ASB で一度開いて保存し直すと、読み込める形式（.asb）になります。',
    );
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new LibraryError(
      'ファイルの中身を読み取れませんでした。ASB のライブラリファイル（拡張子 .asb）を選んでいるか確かめてください。',
    );
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.creatures)) {
    throw new LibraryError(
      'ASB のライブラリファイルではないようです（生物の一覧が見つかりません）。拡張子 .asb のファイルを選んでください。',
    );
  }

  const warnings = [];
  const formatVersion = typeof data.FormatVersion === 'string' ? data.FormatVersion : '';
  if (formatVersion && compareVersion(formatVersion, SUPPORTED_FORMAT_VERSION) > 0) {
    warnings.push(
      `このファイルは新しい形式（${formatVersion}）で保存されています。うまく読めない項目があるかもしれません。`,
    );
  }
  const game = typeof data.Game === 'string' ? data.Game : 'ASE';
  if (game !== 'ASA') {
    warnings.push(
      'このファイルは ARK: Survival Evolved（ASE）用として保存されています。このアプリは ARK: Survival Ascended（ASA）用です。変異レベルが記録されていないため、正しく表示されない部分があります。',
    );
  }

  const all = data.creatures
    .filter((c) => c && typeof c === 'object')
    .map((c, i) => normalizeCreature(c, i));

  // 生物ごとの数を数える (仮の個体は数えない)
  const speciesCounts = new Map();
  for (const c of all) {
    if (c.placeholder) continue;
    const sp = findSpecies(c.blueprint);
    const key = sp ? sp.id : `other:${blueprintDisplayName(c.blueprint)}`;
    speciesCounts.set(key, (speciesCounts.get(key) ?? 0) + 1);
  }

  // 対応している生物だけを残す (親の名前を表示するため、仮の個体も残す)
  const creatures = all
    .map((c) => ({ ...c, speciesId: findSpecies(c.blueprint)?.id ?? null }))
    .filter((c) => c.speciesId);

  const sm = data.serverMultipliers && typeof data.serverMultipliers === 'object' ? data.serverMultipliers : {};
  const pickNum = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const serverMultipliers = {
    eggHatchSpeed: pickNum(sm.EggHatchSpeedMultiplier),
    babyMatureSpeed: pickNum(sm.BabyMatureSpeedMultiplier),
    matingInterval: pickNum(sm.MatingIntervalMultiplier),
  };

  return {
    fileName,
    loadedAt: new Date().toISOString(),
    formatVersion,
    game,
    serverMultipliers,
    totalCreatures: all.filter((c) => !c.placeholder).length,
    speciesCounts: Object.fromEntries(speciesCounts),
    // 読み込んだ時点で対応していた生物 (アプリの更新で生物が増えたかを見分けるため)
    supportedSpecies: SPECIES_LIST.map((sp) => sp.id),
    creatures,
    warnings,
  };
}
