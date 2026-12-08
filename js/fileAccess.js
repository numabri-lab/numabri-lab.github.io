// ファイルの登録と自動読み込み (File System Access API)。
// - 求めるのは「読む」許可だけ。ファイルを書き換える機能は使わない。
// - ブラウザに保存するのは「どのファイルか」という目印 (ファイルハンドル) だけ。中身は送信も保存もしない。
// - 目印は IndexedDB (このブラウザの中の保存場所) に置く。

const DB_NAME = 'numabri';
const DB_VERSION = 1;
const STORE = 'files';
const KEY_LIBRARY = 'library';

/** このブラウザで自動読み込みが使えるか */
export function isSupported() {
  try {
    return (
      typeof window.showOpenFilePicker === 'function' &&
      typeof indexedDB !== 'undefined' &&
      window.isSecureContext === true &&
      typeof FileSystemHandle !== 'undefined' &&
      typeof FileSystemHandle.prototype.queryPermission === 'function' &&
      typeof FileSystemHandle.prototype.requestPermission === 'function' &&
      window.self === window.top
    );
  } catch {
    return false;
  }
}

// ---------- IndexedDB ----------
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** 登録してあるファイルの記録 { handle, name, registeredAt } を返す。なければ null */
export async function getRegistered() {
  try {
    const rec = await withStore('readonly', (s) => s.get(KEY_LIBRARY));
    return rec && rec.handle ? rec : null;
  } catch {
    return null;
  }
}

/** ファイルを登録する (前の登録は置き換わる) */
export async function register(handle) {
  const rec = { handle, name: handle.name, registeredAt: new Date().toISOString() };
  await withStore('readwrite', (s) => s.put(rec, KEY_LIBRARY));
  return rec;
}

/** 登録を解除する (ASB のファイルそのものには何もしない) */
export async function unregister() {
  try {
    await withStore('readwrite', (s) => s.delete(KEY_LIBRARY));
  } catch {
    /* 何もしない */
  }
}

// ---------- ファイルを選ぶ ----------
/** ファイルを選ぶ画面を出す。やめた場合は null */
export async function pickFile() {
  try {
    const [handle] = await window.showOpenFilePicker({
      id: 'numabri-library',
      multiple: false,
      types: [{ description: 'ASB のライブラリファイル', accept: { 'application/json': ['.asb', '.json'] } }],
    });
    return handle ?? null;
  } catch (e) {
    if (e && e.name === 'AbortError') return null; // 「キャンセル」を押した
    throw e;
  }
}

/**
 * ドラッグ＆ドロップされたものからファイルの目印を取り出す準備をする。
 * ドロップのイベントの中ですぐに呼ぶ必要がある (あとからでは取り出せないため)。
 */
export function handleFromDrop(dataTransfer) {
  const item = [...(dataTransfer?.items ?? [])].find((i) => i.kind === 'file');
  if (!item || typeof item.getAsFileSystemHandle !== 'function') return null;
  return item
    .getAsFileSystemHandle()
    .then((h) => (h && h.kind === 'file' ? h : null))
    .catch(() => null);
}

// ---------- 許可 ----------
/** 今の許可の状態 ('granted' | 'prompt' | 'denied')。確認画面は出さない */
export async function permissionState(handle) {
  try {
    return await handle.queryPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

/** 読む許可をもらう。必要ならブラウザが確認画面を出す (クリックの直後に呼ぶこと) */
export async function requestRead(handle) {
  try {
    return await handle.requestPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

// ---------- 読む ----------
/** いまディスクにある最新の内容を読む。{ file, text } */
export async function readLatest(handle) {
  const file = await handle.getFile();
  const text = await file.text();
  return { file, text };
}

/** ファイルの更新日時だけを調べる (中身は読まない) */
export async function lastModified(handle) {
  const file = await handle.getFile();
  return file.lastModified;
}

/**
 * 読めなかった理由を、画面に出す状態の名前に置き換える。
 * - 'not-found': ファイルが見つからない (移動・名前の変更・削除)
 * - 'need-permission': 読む許可が切れている
 * - 'unreadable': OneDrive の同期中などで一時的に読めない
 */
export function classifyReadError(e) {
  const name = e?.name ?? '';
  if (name === 'NotFoundError' || name === 'TypeMismatchError') return 'not-found';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'need-permission';
  return 'unreadable';
}

/**
 * アプリを開いたときに何をするか決める。
 * @returns 'none' (何もしない) | 'read' (自動で読む) | 'ask' (「クリックして読み込む」を出す)
 */
export function startupAction({ supported, autoLoad, registered, permission }) {
  if (!supported || !autoLoad || !registered) return 'none';
  return permission === 'granted' ? 'read' : 'ask';
}
