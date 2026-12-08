// 見出しの「？」ボタン (説明を開く) と、見出しを押して開閉する折りたたみの部品。
// - 「？」の説明は、アプリを開いたときはいつも閉じている (開いている間は、画面を描き直しても閉じない)。
// - 折りたたみの開閉は、このブラウザに保存して次回も同じ状態にする (設定の ui.open)。
import { h } from './dom.js';

let uiApp = null;
// 開いている「？」の説明 (保存しない)
const openHelp = new Set();

/** main.js から一度だけ呼ぶ: 開閉状態の保存先 (app.settings.ui.open) を使えるようにする */
export function configurePanels(app) {
  uiApp = app;
}

/** 折りたたみが開いているか (保存がなければ初期値) */
export function isOpen(id, defaultOpen) {
  const v = uiApp?.settings?.ui?.open?.[id];
  return typeof v === 'boolean' ? v : defaultOpen;
}

function saveOpen(id, open) {
  if (!uiApp) return;
  uiApp.updateSettings((s) => {
    if (!s.ui) s.ui = { open: {}, lastTab: null };
    if (!s.ui.open) s.ui.open = {};
    s.ui.open[id] = open;
  });
}

/** 「？」ボタンと、その説明の箱。[ボタン, 箱] を返す */
function helpParts(id, label, helpNodes) {
  const boxId = `help-${id}`;
  const open = openHelp.has(id);
  const box = h('div', { class: 'help-box', id: boxId, hidden: !open }, ...helpNodes);
  const button = h(
    'button',
    {
      type: 'button',
      class: 'help-toggle',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': boxId,
      'aria-label': `「${label}」の説明を${open ? '閉じる' : '開く'}`,
      title: '説明を開く／閉じる',
      onclick: () => {
        const now = box.hidden;
        box.hidden = !now;
        button.setAttribute('aria-expanded', now ? 'true' : 'false');
        button.setAttribute('aria-label', `「${label}」の説明を${now ? '閉じる' : '開く'}`);
        if (now) openHelp.add(id);
        else openHelp.delete(id);
      },
    },
    '？',
  );
  return [button, box];
}

const hasContent = (nodes) => nodes.flat(Infinity).some((n) => n != null && n !== false);

/**
 * 番号付きの見出しのある区切り。
 * @param {object} o
 * @param {string} o.id 区切りの名前 (開閉状態の保存と「？」に使う。ページ内で重ならないこと)
 * @param {number|null} [o.no] 見出しの番号
 * @param {string} o.title 見出し
 * @param {Array} [o.help] 「？」で開く説明 (なければ「？」を出さない)
 * @param {boolean} [o.fold] 見出しを押して開閉できるようにするか
 * @param {boolean} [o.defaultOpen] 折りたたみの最初の状態
 * @param {string} [o.className] 区切りに付ける追加のクラス
 */
export function panel(o, ...children) {
  const help = o.help && hasContent(o.help) ? helpParts(o.id, o.title, o.help) : null;
  const titleParts = [o.no != null ? h('span', { class: 'step-no' }, String(o.no)) : null, h('span', { class: 'section-title-text' }, o.title)];
  const body = h('div', { class: 'section-body', id: `panel-${o.id}` }, ...children);
  let heading;
  if (o.fold) {
    const open = isOpen(o.id, o.defaultOpen ?? false);
    body.hidden = !open;
    const toggle = h(
      'button',
      {
        type: 'button',
        class: 'fold-toggle',
        'aria-expanded': open ? 'true' : 'false',
        'aria-controls': body.id,
        onclick: () => {
          const now = body.hidden;
          body.hidden = !now;
          toggle.setAttribute('aria-expanded', now ? 'true' : 'false');
          section.classList.toggle('is-folded', !now);
          saveOpen(o.id, now);
        },
      },
      h('span', { class: 'fold-mark', 'aria-hidden': 'true' }),
      ...titleParts,
    );
    heading = h('h2', null, toggle);
  } else {
    heading = h('h2', null, ...titleParts);
  }
  const section = h(
    'section',
    { class: `section${o.fold ? ' is-foldable' : ''}${o.fold && body.hidden ? ' is-folded' : ''}${o.className ? ` ${o.className}` : ''}`, 'data-panel': o.id },
    h('div', { class: 'section-head' }, heading, help ? help[0] : null),
    help ? help[1] : null,
    body,
  );
  return section;
}

/** タブの見出し (タブ名の横の「？」に、そのタブの説明を入れる) */
export function pageHeader(id, title, ...helpNodes) {
  const help = hasContent(helpNodes) ? helpParts(`page-${id}`, title, helpNodes) : null;
  return [h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, title), help ? help[0] : null), help ? help[1] : null];
}

/** 区切りの中の小さな折りたたみ (開閉状態を保存する) */
export function fold(id, summary, defaultOpen, ...children) {
  const open = isOpen(id, defaultOpen);
  const d = h('details', { class: 'more', open, 'data-fold': id }, h('summary', null, summary), ...children);
  d.addEventListener('toggle', () => {
    if (isOpen(id, defaultOpen) !== d.open) saveOpen(id, d.open);
  });
  return d;
}

/** 常に表示する短い注意 (1行) */
export function warnLine(...children) {
  return h('p', { class: 'warn-line' }, h('span', { class: 'warn-mark', 'aria-hidden': 'true' }, '⚠'), h('span', { class: 'visually-hidden' }, '注意：'), ...children);
}

/** 常に表示する短い補足 (1行) */
export function noteLine(...children) {
  return h('p', { class: 'note-line' }, ...children);
}

/** 要約の1項目 (見出し・値・補足) */
export function summaryItem(label, value, sub, extra) {
  return h('div', { class: 'summary-item' }, h('div', { class: 'summary-label' }, label), h('div', { class: 'summary-value' }, value), sub ? h('div', { class: 'summary-sub' }, sub) : null, extra ?? null);
}
