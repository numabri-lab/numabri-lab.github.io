// ブラウザ内への保存 (localStorage)。外部には何も送らない。
const KEY_LIBRARY = 'numabri:library:v1';
const KEY_SETTINGS = 'numabri:settings:v1';

// 生物ごとに分けて保存する設定 (変異ブリーディング・カラー厳選)。
// 生物ごとに個体も目標も違うため、ほかの生物の設定とは混ぜない。
export const DEFAULT_SPECIES_SETTINGS = {
  mutation: {
    stat: null,
    // ステータスごとに「このオスで計算する」で選んだオス (ステータス番号 → guid)
    calcMale: {},
    // クリーンなメスの頭数 (入力された数。未入力なら null)
    femaleCount: null,
    // OF の計算に使う、最初に掛け合わせるオス・メスのカウンター合計 (入力された数)
    ofMaleCounter: null,
    ofFemaleCounter: null,
  },
  color: {
    target: {},
    finalSex: 'any',
    // 色を付けたい個体 (guid)。null なら、配色だけを作るロードマップ
    subjectGuid: null,
    // 守りたいステータス (個体の guid → ステータス番号の並び)
    protect: {},
    // 完成個体の性別: 'same' (色を付けたい個体と同じ) / 'any'
    subjectSex: 'same',
  },
};

// バージョン 1.2.0 までは TEK ギガノトサウルスだけだったので、
// そのころの設定 (生物ごとに分かれていない) は TEK ギガ用として引き継ぐ。
const LEGACY_SPECIES_ID = 'tek-giganotosaurus';

export const DEFAULT_SETTINGS = {
  remember: true,
  // 登録したファイルを、アプリを開くたびに自動で読み直す (Chrome・Edge のみ)
  autoLoad: true,
  // 画面で選んでいる生物
  speciesId: 'tek-giganotosaurus',
  // 厳選済みの親の目印 (ゲーム内で名前の先頭に付ける文字。全生物で共通)
  parentMarker: '親_',
  // 生物ごとの設定 (生物の id → DEFAULT_SPECIES_SETTINGS と同じ形)
  species: {},
  // 個体ごとの補正 (guid → { levelsMutated: {ステータス番号: レベル}, mutMat, mutPat, colors: {部位: 色ID} })
  overrides: {},
  // 画面の状態: 折りたたみの開閉 (区切りの名前 → 開いているか) と、前回開いていたタブ
  ui: { open: {}, lastTab: null },
};

/** 生物ごとの設定を、足りない項目を補って作る */
function normalizeSpeciesSettings(v) {
  const x = v && typeof v === 'object' ? v : {};
  const d = DEFAULT_SPECIES_SETTINGS;
  return {
    mutation: { ...d.mutation, ...(x.mutation ?? {}), calcMale: { ...(x.mutation?.calcMale ?? {}) } },
    color: {
      ...d.color,
      ...(x.color ?? {}),
      target: { ...(x.color?.target ?? {}) },
      protect: { ...(x.color?.protect ?? {}) },
    },
  };
}

function readJson(key) {
  try {
    const s = localStorage.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  const s = readJson(KEY_SETTINGS) ?? {};
  const { mutation, color, species: savedSpecies, ...rest } = s;
  const species = {};
  if (savedSpecies && typeof savedSpecies === 'object') {
    for (const [id, v] of Object.entries(savedSpecies)) species[id] = normalizeSpeciesSettings(v);
  }
  // 1.2.0 までの設定を TEK ギガ用として引き継ぐ
  if ((mutation || color) && !species[LEGACY_SPECIES_ID]) {
    species[LEGACY_SPECIES_ID] = normalizeSpeciesSettings({ mutation, color });
  }
  return {
    ...DEFAULT_SETTINGS,
    ...rest,
    species,
    overrides: { ...(s.overrides ?? {}) },
    ui: { ...DEFAULT_SETTINGS.ui, ...(s.ui ?? {}), open: { ...(s.ui?.open ?? {}) } },
  };
}

/** 生物ごとの設定を返す (まだなければ作る) */
export function speciesSettings(settings, speciesId) {
  if (!settings.species) settings.species = {};
  if (!settings.species[speciesId]) settings.species[speciesId] = normalizeSpeciesSettings(null);
  return settings.species[speciesId];
}

export function saveSettings(settings) {
  return writeJson(KEY_SETTINGS, settings);
}

export function loadLibrary() {
  return readJson(KEY_LIBRARY);
}

/** 読み込んだライブラリを保存する。容量オーバーなどで保存できなければ false */
export function saveLibrary(lib) {
  return writeJson(KEY_LIBRARY, lib);
}

export function clearLibrary() {
  try {
    localStorage.removeItem(KEY_LIBRARY);
  } catch {
    /* 何もしない */
  }
}

/** このアプリがブラウザに保存したものをすべて消す */
export function clearAll() {
  try {
    localStorage.removeItem(KEY_LIBRARY);
    localStorage.removeItem(KEY_SETTINGS);
  } catch {
    /* 何もしない */
  }
}
