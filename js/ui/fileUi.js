// 自動読み込みまわりの、いくつかのタブで使う画面の部品。
import { h, notice } from './dom.js';

/** 日時を「12月8日 14:32」の形にする (今年でなければ年も付ける) */
export function formatDateTime(value) {
  if (value == null || value === '') return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat('ja-JP', {
    year: sameYear ? undefined : 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export const NOT_SUPPORTED_TEXT = '自動読み込みは パソコン版の Chrome か Edge で使えます。';

/** Chrome で許可を求められたときの案内 (短い版) */
export function permissionHint() {
  return h(
    'p',
    { class: 'small' },
    'Chrome でファイルへのアクセス許可を求められたら、',
    h('strong', null, '「毎回のアクセスで許可する」'),
    'を選んでください。次からは確認なしで自動で読み込みます。',
  );
}

function pickAgainButton(app) {
  return h('button', { type: 'button', class: 'button button-secondary', onclick: () => app.pickAndRegister() }, 'ファイルを選び直す');
}

function shownNote(app) {
  if (!app.lib) return null;
  return h('p', { class: 'small muted' }, `いまは、前回読み込んだ内容（${formatDateTime(app.lib.loadedAt)} に読み込み）を表示しています。`);
}

/**
 * 登録したファイルを自動で読めなかったときのお知らせ (どのタブでも上に出す)。
 * エラーにはせず、クリックで読み込めるボタンを出す。
 */
export function renderFileBanner(app) {
  if (!app.autoLoadActive || !app.registered) return null;
  const name = app.registered.name;
  const reloadLabel = 'クリックして読み込む';

  switch (app.fileState) {
    case 'ask':
      return h(
        'div',
        { class: 'file-banner' },
        notice(
          'info',
          `登録したファイル「${name}」を読み込むには、ボタンを押してください`,
          h('p', null, 'ブラウザの決まりで、ファイルを読む許可を取り直すにはクリックが必要です。'),
          permissionHint(),
          shownNote(app),
          h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'button', onclick: () => app.reloadRegistered() }, reloadLabel)),
        ),
      );
    case 'denied':
      return h(
        'div',
        { class: 'file-banner' },
        notice(
          'warn',
          `登録したファイル「${name}」を読む許可がありません`,
          h('p', null, 'もう一度「クリックして読み込む」を押してください。確認が出たら「毎回のアクセスで許可する」を選びます。うまくいかないときは「ファイルを選び直す」から選んでください。'),
          shownNote(app),
          h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'button', onclick: () => app.reloadRegistered() }, reloadLabel), pickAgainButton(app)),
        ),
      );
    case 'not-found':
      return h(
        'div',
        { class: 'file-banner' },
        notice(
          'warn',
          `登録したファイル「${name}」が見つかりませんでした`,
          h('p', null, 'ファイルが移動・名前の変更・削除された可能性があります。OneDrive の同期中の場合は、少し待ってから「再読み込み」を押してください。直らないときは「ファイルを選び直す」から選んでください。'),
          shownNote(app),
          h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'button', onclick: () => app.reloadRegistered() }, '再読み込み'), pickAgainButton(app)),
        ),
      );
    case 'unreadable':
      return h(
        'div',
        { class: 'file-banner' },
        notice(
          'warn',
          `登録したファイル「${name}」を読めませんでした`,
          h('p', null, 'OneDrive の同期中や、ASB が保存している最中かもしれません。少し待ってから「再読み込み」を押してください。'),
          app.fileError ? h('p', { class: 'small muted' }, `くわしい理由：${app.fileError}`) : null,
          shownNote(app),
          h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'button', onclick: () => app.reloadRegistered() }, '再読み込み'), pickAgainButton(app)),
        ),
      );
    default:
      return null;
  }
}

/** 登録中のファイルの情報とボタン (「はじめに」と「設定」で使う) */
export function renderRegisteredBox(app, { showForget = false } = {}) {
  const rec = app.registered;
  if (!rec) return null;
  const following = app.lib?.fromRegistered;
  const stateText = {
    idle: app.settings.autoLoad ? '待機中（「再読み込み」で読み込みます）' : '自動読み込みはオフです',
    loading: '読み込み中…',
    ok: '読み込めています',
    ask: 'クリックして読み込む必要があります',
    denied: '読む許可がありません',
    'not-found': 'ファイルが見つかりません',
    unreadable: '読めませんでした（少し待って再読み込み）',
  }[app.fileState];

  return h(
    'div',
    { class: 'card registered-box' },
    h('p', { class: 'registered-title' }, '登録中のファイル'),
    h('p', { class: 'registered-name' }, rec.name),
    h(
      'dl',
      { class: 'kv' },
      h('dt', null, '状態'),
      h('dd', null, stateText ?? ''),
      h('dt', null, '登録した日時'),
      h('dd', null, formatDateTime(rec.registeredAt)),
      following ? [h('dt', null, '最後に読み込んだ日時'), h('dd', null, formatDateTime(app.lib.loadedAt))] : null,
      following && app.lib.fileModifiedAt ? [h('dt', null, 'ファイルが保存された日時'), h('dd', null, formatDateTime(app.lib.fileModifiedAt))] : null,
    ),
    h(
      'div',
      { class: 'button-row mt' },
      app.settings.autoLoad
        ? h('button', { type: 'button', class: 'button', disabled: app.fileState === 'loading', onclick: () => app.reloadRegistered() }, '再読み込み')
        : null,
      h('button', { type: 'button', class: 'button button-secondary', onclick: () => app.pickAndRegister() }, '別のファイルに変える'),
      showForget
        ? h('button', { type: 'button', class: 'button button-danger button-small', onclick: () => app.forgetRegistered() }, '登録解除')
        : null,
    ),
  );
}
