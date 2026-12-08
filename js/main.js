// アプリ全体のまとめ役: 読み込んだデータ・設定を持ち、タブに合わせて画面を切り替える。
import { parseLibraryText, LibraryError } from './asb.js';
import { toInt32 } from './int32.js';
import { SPECIES_LIST, getSpeciesById } from './species/index.js';
import * as storage from './storage.js';
import * as fileAccess from './fileAccess.js';
import { h, clear, append } from './ui/dom.js';
import { renderStart } from './ui/startView.js';
import { renderMutation } from './ui/mutationView.js';
import { renderColor } from './ui/colorView.js';
import { renderGlossary } from './ui/glossaryView.js';
import { renderSettings } from './ui/settingsView.js';
import { renderAbout } from './ui/aboutView.js';
import { openOverrideDialog } from './ui/overrideDialog.js';
import { configurePanels } from './ui/panel.js';
import { renderFileBanner, formatDateTime } from './ui/fileUi.js';

const TABS = {
  start: renderStart,
  mutation: renderMutation,
  color: renderColor,
  glossary: renderGlossary,
  settings: renderSettings,
  about: renderAbout,
};

// 画面に戻ってきたときの更新確認は、この間隔より短くは行わない
const UPDATE_CHECK_INTERVAL_MS = 3000;

const app = {
  lib: null,
  settings: storage.loadSettings(),
  message: null, // 読み込み結果などのお知らせ (「はじめに」に表示)

  // ----- 自動読み込み -----
  fileSupport: fileAccess.isSupported(),
  registered: null, // 登録したファイル { handle, name, registeredAt }
  // 'idle' | 'loading' | 'ok' | 'ask' (クリックが必要) | 'denied' | 'not-found' | 'unreadable'
  fileState: 'idle',
  fileError: null,
  lastUpdateCheck: 0,
  checking: false,

  // ----- インストール -----
  installPrompt: null,

  get species() {
    return getSpeciesById(this.settings.speciesId) ?? SPECIES_LIST[0];
  },

  /** 今の生物の設定 (変異ブリーディング・カラー厳選の目標など。生物ごとに別々に保存) */
  get speciesSettings() {
    return storage.speciesSettings(this.settings, this.species.id);
  },

  /** 自動読み込みが動く状態か (対応ブラウザで、設定がオン) */
  get autoLoadActive() {
    return this.fileSupport && this.settings.autoLoad;
  },

  /** 今の生物の個体一覧 (補正を反映済み) */
  creatures() {
    if (!this.lib) return [];
    const sp = this.species;
    return this.lib.creatures
      .filter((c) => c.speciesId === sp.id)
      .map((c) => applyOverride(c, this.settings.overrides[c.guid]));
  },

  /** 親の名前を調べる */
  creatureByGuid(guid) {
    if (!this.lib || !guid) return null;
    return this.lib.creatures.find((c) => c.guid === guid) ?? null;
  },

  /** 設定を変えて保存する。fn には (全体の設定, 今の生物の設定) が渡される */
  updateSettings(fn) {
    fn(this.settings, this.speciesSettings);
    storage.saveSettings(this.settings);
  },

  /** 画面で扱う生物を切り替える (読み込んだファイルはそのまま) */
  setSpecies(id) {
    const sp = getSpeciesById(id);
    if (!sp || sp.id === this.species.id) return;
    this.updateSettings((s) => {
      s.speciesId = sp.id;
    });
    this.toast(`${sp.nameJa}に切り替えました。`);
    this.render();
  },

  /** 手動で選んだファイルを読む (登録はしない) */
  async loadFile(file) {
    try {
      const text = await file.text();
      const lib = parseLibraryText(text, file.name);
      lib.fileModifiedAt = file.lastModified;
      this.pauseAutoFollow();
      this.setLibrary(lib);
    } catch (e) {
      this.message = { kind: 'danger', text: e instanceof LibraryError ? e.message : `ファイルを読み込めませんでした。（${e.message}）` };
      this.render();
    }
  },

  async loadSample() {
    try {
      const res = await fetch('sample/sample-library.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const lib = parseLibraryText(await res.text(), 'サンプル（架空のデータ）');
      lib.isSample = true;
      this.pauseAutoFollow();
      this.setLibrary(lib);
    } catch (e) {
      this.message = { kind: 'danger', text: `サンプルを読み込めませんでした。（${e.message}）` };
      this.render();
    }
  },

  /** 登録したファイル以外を表示している間は、画面に戻ったときの自動読み直しを止める */
  pauseAutoFollow() {
    if (this.fileState !== 'loading') this.fileState = 'idle';
    this.fileError = null;
  },

  setLibrary(lib, { note = null } = {}) {
    this.lib = lib;
    const count = lib.speciesCounts[this.species.id] ?? 0;
    let saved = true;
    if (this.settings.remember) saved = storage.saveLibrary(lib);
    // 対応している生物ごとの数 (いない生物は書かない)
    const found = SPECIES_LIST.map((sp) => [sp, lib.speciesCounts[sp.id] ?? 0]).filter(([, n]) => n > 0);
    const list = found.map(([sp, n]) => `${sp.nameJa} ${n}体`).join('・');
    this.message = {
      kind: count > 0 ? 'ok' : 'warn',
      text:
        count > 0
          ? `読み込みました：${list}${lib.isSample ? '（サンプル）' : ''}`
          : found.length
            ? `読み込みました：${list}。いま選んでいる${this.species.nameJa}はいません。画面上部の「生物」の行で切り替えてください。`
            : `読み込みましたが、対応している生物（${SPECIES_LIST.map((sp) => sp.nameJa).join('・')}）が見つかりませんでした。`,
      extra: [note, saved ? null : 'ファイルが大きいため、このブラウザへの保存はできませんでした（次回は読み込み直してください）。'].filter(Boolean).join(' ') || null,
    };
    this.render();
  },

  // ---------- 自動読み込み ----------

  /** アプリを開いたとき: 登録したファイルがあれば、許可が残っている場合だけ自動で読む */
  async initFileAccess() {
    if (!this.fileSupport) return;
    this.registered = await fileAccess.getRegistered();
    if (!this.registered) return;
    const permission = this.settings.autoLoad ? await fileAccess.permissionState(this.registered.handle) : null;
    const action = fileAccess.startupAction({
      supported: this.fileSupport,
      autoLoad: this.settings.autoLoad,
      registered: !!this.registered,
      permission,
    });
    if (action === 'read') {
      await this.readRegistered('auto');
    } else if (action === 'ask') {
      // 許可が切れている。ブラウザの決まりで、許可の取り直しにはクリックが必要。
      this.fileState = permission === 'denied' ? 'denied' : 'ask';
      this.render();
    } else {
      this.render();
    }
  },

  /** 登録したファイルの最新の内容を読む (許可がある前提) */
  async readRegistered(reason) {
    const rec = this.registered;
    if (!rec) return false;
    this.fileState = 'loading';
    renderLibraryStatus(this);
    let file;
    let text;
    try {
      ({ file, text } = await fileAccess.readLatest(rec.handle));
    } catch (e) {
      this.fileState = fileAccess.classifyReadError(e);
      this.fileError = e?.message ?? null;
      this.render();
      return false;
    }
    let lib;
    try {
      lib = parseLibraryText(text, file.name);
    } catch (e) {
      // 同期の途中などで、中身がそろっていないことがある
      this.fileState = 'unreadable';
      this.fileError = e?.message ?? null;
      this.render();
      return false;
    }
    lib.fileModifiedAt = file.lastModified;
    lib.fromRegistered = true;
    this.fileState = 'ok';
    this.fileError = null;
    this.setLibrary(lib);
    if (reason === 'auto') this.toast(`登録したファイル「${file.name}」を自動で読み込みました。`);
    else if (reason === 'update') this.toast(`ファイルが更新されていたので、読み直しました（${formatDateTime(file.lastModified)} 保存）。`);
    else if (reason === 'manual') this.toast(`最新の内容を読み込みました（${formatDateTime(file.lastModified)} 保存）。`);
    return true;
  },

  /** ボタンから呼ぶ: 読む許可をもらってから、登録したファイルを読み直す */
  async reloadRegistered() {
    const rec = this.registered;
    if (!rec) return;
    // すでに許可があれば確認画面は出ない。切れていれば、ブラウザが確認画面を出す。
    const permission = await fileAccess.requestRead(rec.handle);
    if (permission !== 'granted') {
      this.fileState = permission === 'denied' ? 'denied' : 'ask';
      this.render();
      return;
    }
    await this.readRegistered('manual');
  },

  /** ボタンから呼ぶ: ファイルを選んで登録する */
  async pickAndRegister() {
    let handle;
    try {
      handle = await fileAccess.pickFile();
    } catch (e) {
      this.message = { kind: 'danger', text: `ファイルを選べませんでした。（${e.message}）` };
      this.render();
      return;
    }
    if (handle) await this.registerHandle(handle);
  },

  /** 選んだ (またはドロップした) ファイルを確かめてから登録する */
  async registerHandle(handle) {
    let file;
    let lib;
    try {
      const r = await fileAccess.readLatest(handle);
      file = r.file;
      lib = parseLibraryText(r.text, file.name);
    } catch (e) {
      // ASB のファイルでなければ登録しない
      this.message = { kind: 'danger', text: e instanceof LibraryError ? e.message : `ファイルを読み込めませんでした。（${e.message}）` };
      this.render();
      return;
    }
    let note = null;
    try {
      this.registered = await fileAccess.register(handle);
      note = '次からは、アプリを開くだけでこのファイルを自動で読み込みます。';
    } catch {
      this.registered = null;
      note = 'このブラウザにファイルを登録できなかったため、次回はもう一度選んでください。';
    }
    lib.fileModifiedAt = file.lastModified;
    lib.fromRegistered = !!this.registered;
    this.fileState = this.registered ? 'ok' : 'idle';
    this.fileError = null;
    this.setLibrary(lib, { note });
  },

  /** 登録を解除する (ASB のファイルそのものには何もしない) */
  async forgetRegistered() {
    await fileAccess.unregister();
    this.registered = null;
    this.fileState = 'idle';
    this.fileError = null;
    if (this.lib) {
      this.lib.fromRegistered = false;
      if (this.settings.remember) storage.saveLibrary(this.lib);
    }
    this.toast('ファイルの登録を解除しました。ASB のファイルはそのままです。');
    this.render();
  },

  /** 自動読み込みのオン／オフ */
  async setAutoLoad(on) {
    this.updateSettings((s) => {
      s.autoLoad = on;
    });
    if (!on) {
      this.fileState = 'idle';
      this.fileError = null;
      this.toast('自動読み込みをオフにしました。');
      this.render();
      return;
    }
    this.toast('自動読み込みをオンにしました。');
    // スイッチを押した直後なので、許可が切れていてもここで取り直せる
    if (this.registered) await this.reloadRegistered();
    else this.render();
  },

  /** 画面に戻ってきたとき: ファイルが更新されていれば読み直す */
  async checkForUpdate() {
    if (!this.autoLoadActive || !this.registered || this.checking) return;
    if (!['ok', 'unreadable', 'not-found'].includes(this.fileState)) return;
    const now = Date.now();
    if (now - this.lastUpdateCheck < UPDATE_CHECK_INTERVAL_MS) return;
    this.lastUpdateCheck = now;
    this.checking = true;
    try {
      const permission = await fileAccess.permissionState(this.registered.handle);
      if (permission !== 'granted') {
        this.fileState = permission === 'denied' ? 'denied' : 'ask';
        this.render();
        return;
      }
      let modified;
      try {
        modified = await fileAccess.lastModified(this.registered.handle);
      } catch (e) {
        const state = fileAccess.classifyReadError(e);
        if (state !== this.fileState) {
          this.fileState = state;
          this.fileError = e?.message ?? null;
          this.render();
        }
        return;
      }
      if (this.fileState !== 'ok' || !this.lib?.fromRegistered || modified !== this.lib.fileModifiedAt) {
        await this.readRegistered('update');
      }
    } finally {
      this.checking = false;
    }
  },

  // ---------- そのほか ----------

  async clearAllData() {
    storage.clearAll();
    await fileAccess.unregister();
    this.registered = null;
    this.fileState = 'idle';
    this.fileError = null;
    this.lib = null;
    this.settings = storage.loadSettings();
    // 消した直後に、今のタブを保存し直さないようにする
    this.settings.ui.lastTab = this.currentTab();
    this.toast('このブラウザに保存していたデータをすべて消しました。ASB のファイルはそのままです。');
    this.render();
  },

  setRemember(on) {
    this.updateSettings((s) => {
      s.remember = on;
    });
    if (on && this.lib) storage.saveLibrary(this.lib);
    if (!on) storage.clearLibrary();
  },

  isInstalled() {
    return ['standalone', 'window-controls-overlay', 'minimal-ui'].some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches);
  },

  async promptInstall() {
    const p = this.installPrompt;
    if (!p) return;
    p.prompt();
    try {
      await p.userChoice;
    } catch {
      /* 何もしない */
    }
    this.installPrompt = null;
    this.render();
  },

  /** 画面の下に短いお知らせを出す */
  toast(text) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 6000);
  },

  openOverride(creature) {
    openOverrideDialog(this, creature);
  },

  setOverride(guid, override) {
    this.updateSettings((s) => {
      if (override) s.overrides[guid] = override;
      else delete s.overrides[guid];
    });
    this.render();
  },

  go(tab) {
    if (location.hash !== `#${tab}`) location.hash = `#${tab}`;
    else this.render(false);
  },

  currentTab() {
    const t = location.hash.replace('#', '');
    return TABS[t] ? t : 'start';
  },

  render(keepScroll = true) {
    const tab = this.currentTab();
    // 次に開いたとき、このタブから表示する
    if (this.settings.ui?.lastTab !== tab) {
      this.updateSettings((s) => {
        s.ui.lastTab = tab;
      });
    }
    for (const a of document.querySelectorAll('.tabs a')) {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    renderLibraryStatus(this);
    renderSpeciesSwitcher(this);
    const main = document.getElementById('main');
    const scrollY = window.scrollY;
    clear(main);
    try {
      append(main, renderFileBanner(this));
      append(main, TABS[tab](this));
    } catch (e) {
      console.error(e);
      append(main, h('div', { class: 'notice notice-danger' }, h('p', { class: 'notice-title' }, '表示中に問題が起きました'), h('p', null, String(e.message))));
    }
    window.scrollTo({ top: keepScroll ? scrollY : 0 });
  },
};

/** 補正を反映した個体を返す (元のデータは変えない) */
function applyOverride(c, ov) {
  if (!ov) return c;
  const n = { ...c, overridden: true };
  if (ov.levelsMutated && Object.keys(ov.levelsMutated).length) {
    n.levelsMutated = [...(c.levelsMutated ?? new Array(12).fill(0))];
    for (const [k, v] of Object.entries(ov.levelsMutated)) n.levelsMutated[Number(k)] = Math.max(0, Math.trunc(Number(v)) || 0);
  }
  if (ov.mutMat != null) n.mutMat = toInt32(ov.mutMat);
  if (ov.mutPat != null) n.mutPat = toInt32(ov.mutPat);
  if (ov.colors && Object.keys(ov.colors).length) {
    n.colors = [...(c.colors ?? new Array(6).fill(0))];
    for (const [k, v] of Object.entries(ov.colors)) n.colors[Number(k)] = Math.max(0, Math.min(255, Math.trunc(Number(v)) || 0));
  }
  return n;
}

/** 画面上部: 生物の切り替えボタン (どのタブからでも切り替えられる) */
function renderSpeciesSwitcher(app) {
  const el = document.getElementById('species-switcher');
  if (!el) return;
  clear(el);
  const current = app.species;
  const counts = app.lib?.speciesCounts ?? null;
  append(
    el,
    h('span', { class: 'species-switcher-label', id: 'species-switcher-label' }, '生物'),
    h(
      'div',
      { class: 'species-buttons', role: 'group', 'aria-labelledby': 'species-switcher-label' },
      ...SPECIES_LIST.map((sp) => {
        const n = counts ? counts[sp.id] ?? 0 : null;
        const selected = sp.id === current.id;
        return h(
          'button',
          {
            type: 'button',
            class: `species-button${selected ? ' is-selected' : ''}${n === 0 ? ' is-empty' : ''}`,
            'aria-pressed': selected ? 'true' : 'false',
            title: `${sp.nameJa}（${sp.nameEn}）${n == null ? '' : `：読み込んだファイルに ${n}体`}`,
            onclick: () => app.setSpecies(sp.id),
          },
          h('img', { class: 'species-thumb', src: sp.image.base, alt: '', width: 32, height: 32, loading: 'lazy' }),
          h('span', { class: 'species-name' }, sp.shortNameJa),
          n == null ? null : h('span', { class: 'species-count' }, `${n}体`),
        );
      }),
    ),
  );
}

/** 画面上部: 読み込み中のファイル名・日時・再読み込みボタン */
function renderLibraryStatus(app) {
  const el = document.getElementById('library-status');
  clear(el);
  const canReload = app.autoLoadActive && app.registered;
  const reloadButton = canReload
    ? h(
        'button',
        {
          type: 'button',
          class: 'button button-secondary button-small',
          disabled: app.fileState === 'loading',
          onclick: () => app.reloadRegistered(),
          title: `登録したファイル「${app.registered.name}」の最新の内容を読み込みます`,
        },
        app.fileState === 'loading' ? '読み込み中…' : '再読み込み',
      )
    : null;

  if (!app.lib) {
    append(
      el,
      h('div', null, 'まだファイルを読み込んでいません ', h('a', { href: '#start' }, '読み込む')),
      reloadButton ? h('div', { class: 'status-actions' }, reloadButton) : null,
    );
    return;
  }
  const lib = app.lib;
  const count = lib.speciesCounts[app.species.id] ?? 0;
  const following = lib.fromRegistered && app.autoLoadActive && app.registered;
  append(
    el,
    h(
      'div',
      null,
      'ファイル: ',
      h('strong', null, lib.fileName || '（名前なし）'),
      lib.isSample ? h('span', { class: 'sample-badge' }, 'サンプル') : null,
      following ? h('span', { class: 'auto-badge', title: 'アプリを開くたびに、このファイルを自動で読み込みます' }, '自動読み込み') : null,
    ),
    h(
      'div',
      { class: 'status-times' },
      `最後に読み込んだ日時: ${formatDateTime(lib.loadedAt)}`,
      lib.fileModifiedAt ? h('span', { class: 'status-sub' }, `（ファイルの保存: ${formatDateTime(lib.fileModifiedAt)}）`) : null,
    ),
    h(
      'div',
      { class: 'status-actions' },
      h('span', null, `${app.species.nameJa} ${count}体`),
      reloadButton,
      h('a', { href: '#start' }, '別のファイルを読み込む'),
    ),
  );
}

// 起動
async function start() {
  configurePanels(app);
  // 2回目以降は、前回開いていたタブで開く (アドレスにタブの指定があれば、そちらを優先)
  const last = app.settings.ui?.lastTab;
  if (!location.hash && last && last !== 'start' && TABS[last]) {
    history.replaceState(null, '', `#${last}`);
  }
  const saved = app.settings.remember ? storage.loadLibrary() : null;
  if (saved && Array.isArray(saved.creatures)) {
    app.lib = saved;
    // 前のバージョンで読み込んだファイルには、あとから対応した生物の個体が入っていない
    const known = Array.isArray(saved.supportedSpecies) ? saved.supportedSpecies : ['tek-giganotosaurus'];
    const added = SPECIES_LIST.filter((sp) => !known.includes(sp.id));
    if (added.length) {
      app.message = {
        kind: 'warn',
        text: `アプリが更新され、${added.map((sp) => sp.nameJa).join('・')}にも対応しました。これらの生物を表示するには、ASB のファイルをもう一度読み込んでください。`,
        extra: '自動読み込みを使っている場合は、自動で読み直されます（画面右上の「再読み込み」でも読み直せます）。',
      };
    }
  }
  window.addEventListener('hashchange', () => {
    app.render(false);
    document.getElementById('main').focus({ preventScroll: true });
  });

  // インストール (PWA)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.installPrompt = e;
    if (app.currentTab() === 'settings') app.render();
  });
  window.addEventListener('appinstalled', () => {
    app.installPrompt = null;
    app.toast('インストールしました。デスクトップやスタートメニューから開けます。');
    if (app.currentTab() === 'settings') app.render();
  });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* 使えなくても、ふつうのページとして動く */
    });
  }

  app.render();

  // 登録したファイルの自動読み込み
  await app.initFileAccess();

  // 画面に戻ってきたとき、ファイルが更新されていれば読み直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') app.checkForUpdate();
  });
  window.addEventListener('focus', () => app.checkForUpdate());
}

start();

// 動作確認用 (ブラウザの開発者ツールから見られるように)
window.__numabri = app;
