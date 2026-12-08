// ブラウザ内への保存 (localStorage)。外部には何も送らない。
const KEY_LIBRARY = 'numabri:library:v1';
const KEY_SETTINGS = 'numabri:settings:v1';

export const DEFAULT_SETTINGS = {
  remember: true,
  // 登録したファイルを、アプリを開くたびに自動で読み直す (Chrome・Edge のみ)
  autoLoad: true,
  speciesId: 'tek-giganotosaurus',
  // 厳選済みの親の目印 (ゲーム内で名前の先頭に付ける文字)
  parentMarker: '親_',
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
  // 個体ごとの補正 (guid → { levelsMutated: {ステータス番号: レベル}, mutMat, mutPat, colors: {部位: 色ID} })
  overrides: {},
};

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
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    mutation: { ...DEFAULT_SETTINGS.mutation, ...(s.mutation ?? {}), calcMale: { ...(s.mutation?.calcMale ?? {}) } },
    color: {
      ...DEFAULT_SETTINGS.color,
      ...(s.color ?? {}),
      target: { ...(s.color?.target ?? {}) },
      protect: { ...(s.color?.protect ?? {}) },
    },
    overrides: { ...(s.overrides ?? {}) },
  };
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
