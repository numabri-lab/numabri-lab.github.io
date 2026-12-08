// 「設定」タブ: 自動読み込み、アクセス許可の案内、厳選済みの親の目印、インストール、保存したデータ。
import { h, section, notice } from './dom.js';
import { NOT_SUPPORTED_TEXT, renderRegisteredBox } from './fileUi.js';
import { markerGuide } from './mutationView.js';
import { DEFAULT_MARKER, normalizeText } from '../breeding.js';

export function renderSettings(app) {
  const frag = document.createDocumentFragment();
  frag.append(
    h('h1', { class: 'page-title' }, '設定'),
    h('p', { class: 'page-lead' }, 'ファイルの自動読み込みや、厳選済みの親の目印、このブラウザに保存するデータの設定です。設定はこのブラウザの中に保存されます。'),
  );
  // 表示する区切りだけに、上から順に番号を振る
  let no = 0;
  const next = () => ++no;
  for (const render of [renderAutoLoad, renderPermissionGuide, renderMarker, renderInstall, renderData]) {
    const el = render(app, no + 1);
    if (el) {
      next();
      frag.append(el);
    }
  }
  return frag;
}

function renderMarker(app, no) {
  const example = h('p', { class: 'small muted', 'aria-live': 'polite' });
  const showExample = (value) => {
    const m = normalizeText(value);
    example.replaceChildren(
      m
        ? `いまの目印：「${m}」　名前の例：${m}ツミアゲ`
        : h('span', { class: 'warn-text' }, '目印が空です。空のままだと、厳選済みの親を見分けられません。'),
    );
  };
  const input = h('input', {
    type: 'text',
    id: 'marker-input',
    maxlength: '20',
    autocomplete: 'off',
    spellcheck: 'false',
    value: app.settings.parentMarker ?? DEFAULT_MARKER,
    'aria-describedby': 'marker-help',
    oninput: (e) => {
      app.updateSettings((s) => {
        s.parentMarker = e.target.value;
      });
      showExample(e.target.value);
    },
  });
  showExample(input.value);
  return section(
    no,
    '厳選済みの親の目印',
    h(
      'p',
      { id: 'marker-help' },
      'ゲーム内で名前の先頭に付ける目印です。名前がこの目印で始まる個体を、「変異ブリーディング」タブで厳選済みの親（積み上げ用のオスと、クリーンなメスの代表）として扱います。全角・半角の違いは区別しません。',
    ),
    h(
      'div',
      { class: 'marker-row' },
      h('label', { for: 'marker-input' }, '目印'),
      input,
      h(
        'button',
        {
          type: 'button',
          class: 'button button-secondary button-small',
          onclick: () => {
            app.updateSettings((s) => {
              s.parentMarker = DEFAULT_MARKER;
            });
            input.value = DEFAULT_MARKER;
            showExample(DEFAULT_MARKER);
            app.toast(`目印を初期値「${DEFAULT_MARKER}」に戻しました。`);
          },
        },
        `初期値（${DEFAULT_MARKER}）に戻す`,
      ),
    ),
    example,
    h('details', { class: 'more' }, h('summary', null, '目印の付け方と、ASB への登録のしかた'), ...markerGuide(app.settings.parentMarker)),
  );
}

function renderAutoLoad(app, no) {
  if (!app.fileSupport) {
    return section(
      no,
      'ファイルの自動読み込み',
      notice('info', null, h('p', null, NOT_SUPPORTED_TEXT), h('p', null, 'このブラウザでは、今までどおりアプリを開くたびに「はじめに」タブでファイルを選んでください。')),
      h('p', { class: 'small muted' }, 'Firefox や Safari、スマートフォンのブラウザでは、ブラウザの仕組み上この機能を使えません。'),
    );
  }

  const on = app.settings.autoLoad;
  const sw = h(
    'label',
    { class: 'switch' },
    h('input', {
      type: 'checkbox',
      role: 'switch',
      checked: on,
      'aria-describedby': 'autoload-help',
      onchange: (e) => app.setAutoLoad(e.target.checked),
    }),
    h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-thumb' })),
    h('span', { class: 'switch-label' }, '自動読み込み：', h('strong', null, on ? 'オン' : 'オフ')),
  );

  return section(
    no,
    'ファイルの自動読み込み',
    h(
      'p',
      { id: 'autoload-help' },
      '一度選んだ ASB のファイルをこのブラウザが覚えておき、アプリを開くたびに最新の内容を読み直します。OneDrive で共有しているファイルなら、仲間が更新した内容もそのまま反映されます。',
    ),
    h('div', { class: 'button-row' }, sw),
    h('p', { class: 'small muted' }, on ? 'オフにすると、今までどおりアプリを開くたびにファイルを選びます。登録したファイルは覚えたままなので、またオンにすればすぐ使えます。' : 'オンにすると、「はじめに」タブで選んだファイルを登録し、次からは自動で読み込みます。'),
    app.registered
      ? renderRegisteredBox(app, { showForget: true })
      : h(
          'div',
          { class: 'card registered-box' },
          h('p', { class: 'registered-title' }, '登録中のファイル'),
          h('p', null, 'まだ登録していません。'),
          h(
            'div',
            { class: 'button-row' },
            h('button', { type: 'button', class: 'button', onclick: () => app.pickAndRegister() }, 'ファイルを選んで登録する'),
          ),
        ),
    app.registered ? h('p', { class: 'small muted' }, '「登録解除」を押すと、このブラウザはファイルのことを忘れます。ASB のファイルそのものは消えたり変わったりしません。') : null,
    h(
      'details',
      { class: 'more' },
      h('summary', null, '自動読み込みのしくみ'),
      h(
        'ul',
        null,
        h('li', null, 'アプリを開いたとき：読む許可が残っていれば、登録したファイルの最新の内容を自動で読み込みます。'),
        h('li', null, 'アプリの画面に戻ってきたとき：ファイルが更新されていれば、自動で読み直します。'),
        h('li', null, '画面右上の「再読み込み」を押すと、いつでも今すぐ読み直せます。'),
        h('li', null, 'このブラウザに覚えさせるのは「どのファイルか」という情報だけです。ファイルの中身を外部へ送ることはありません。'),
        h('li', null, '求めるのは「読む」許可だけです。ファイルを書き換える許可は求めません。'),
      ),
    ),
  );
}

function renderPermissionGuide(app, no) {
  if (!app.fileSupport) return null;
  return section(
    no,
    'アクセス許可について',
    h('p', null, 'ブラウザは、安全のため「このページがパソコンのファイルを読んでよいか」を確認します。次のように選ぶと、毎回の手間がなくなります。'),
    h(
      'ol',
      { class: 'howto-steps' },
      h('li', null, '初めてファイルを選んだときは、確認なしでそのまま読み込めます。'),
      h(
        'li',
        null,
        '次にアプリを開いたとき、画面の上に「クリックして読み込む」ボタンが出ることがあります。押すと、Chrome がファイルを読む許可を求めてきます。',
      ),
      h('li', null, 'そのとき、', h('strong', null, '「毎回のアクセスで許可する」'), 'を選んでください。次からは、アプリを開くだけで自動で読み込みます。'),
    ),
    notice(
      'info',
      '覚えておくと安心なこと',
      h(
        'ul',
        null,
        h('li', null, '「今回のみ許可」を選ぶと、ブラウザを閉じるたびに「クリックして読み込む」が出ます。'),
        h('li', null, 'ブラウザの判断で許可が切れることがあります（しばらく使わなかった、閲覧データを消した など）。そのときも、エラーにはならず「クリックして読み込む」ボタンが出るので、押せば読み込めます。'),
        h('li', null, 'Edge でも同じような確認が出ます。「毎回許可する」にあたるものを選んでください。'),
        h('li', null, '「許可しない」を選んでしまったときは、もう一度「クリックして読み込む」を押すか、「別のファイルに変える」から選び直してください。'),
      ),
    ),
  );
}

function renderInstall(app, no) {
  const installed = app.isInstalled();
  const children = [
    h('p', null, 'このアプリをパソコンにインストールすると、デスクトップやスタートメニューから、ふつうのアプリのように開けます。インストールして使うと、ファイルの読み込み許可も残りやすくなります。'),
  ];
  if (installed) {
    children.push(notice('ok', null, h('p', null, 'いまはインストールしたアプリで開いています。')));
  } else if (app.installPrompt) {
    children.push(
      h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'button', onclick: () => app.promptInstall() }, 'このアプリをインストールする')),
      h('p', { class: 'small muted' }, '押すとブラウザの確認が出るので、「インストール」を押してください。'),
    );
  } else {
    children.push(
      h('p', null, 'インストールのしかた：'),
      h(
        'ul',
        null,
        h('li', null, h('strong', null, 'Chrome：'), 'アドレスバー（URL が表示されている欄）の右端にある、インストールのマーク（パソコンの画面に下向き矢印のマーク）を押し、「インストール」を押します。見つからないときは、右上の「⋮」から「キャスト、保存、共有」→「ページをアプリとしてインストール」を選びます。'),
        h('li', null, h('strong', null, 'Edge：'), '右上の「…」から「アプリ」→「このサイトをアプリとしてインストール」を選びます。'),
      ),
      h('p', { class: 'small muted' }, 'ブラウザのバージョンによって、表示の言葉や場所が少し違うことがあります。すでにインストール済みの場合は、マークが表示されません。'),
    );
  }
  return section(no, 'アプリとしてインストール', ...children);
}

// 確認のダイアログを出さずに、2回押しで消す (誤操作防止)
let clearArmedUntil = 0;

function renderData(app, no) {
  return section(
    no,
    '保存したデータ',
    h(
      'ul',
      null,
      h('li', null, '目標の設定・補正・親の目印・メスの頭数・次に開いたときのための読み込み結果・登録したファイルの情報は、このブラウザの中にだけ保存します。インターネット上のどこにも送信しません。'),
      h('li', null, 'ASB のファイルを書き換えることはありません。'),
    ),
    h(
      'div',
      { class: 'button-row' },
      h(
        'label',
        { class: 'checkbox' },
        h('input', {
          type: 'checkbox',
          checked: app.settings.remember,
          onchange: (e) => app.setRemember(e.target.checked),
        }),
        '読み込んだ内容をこのブラウザに保存して、次回も使う',
      ),
    ),
    h('p', { class: 'small muted' }, '自動読み込みで許可が切れているときも、保存しておいた前回の内容を表示できます。'),
    h(
      'div',
      { class: 'button-row mt' },
      h(
        'button',
        {
          type: 'button',
          class: 'button button-danger button-small',
          onclick: () => {
            const now = Date.now();
            if (now < clearArmedUntil) {
              clearArmedUntil = 0;
              app.clearAllData();
              return;
            }
            clearArmedUntil = now + 5000;
            app.toast('本当に消す場合は、5秒以内にもう一度「すべて消す」ボタンを押してください。（ASB のファイル自体は消えません）');
          },
        },
        'このブラウザに保存したデータをすべて消す',
      ),
    ),
    h('p', { class: 'small muted' }, '消すと、目標の設定・補正・親の目印の設定・メスの頭数・登録したファイルの情報もなくなります。'),
  );
}
