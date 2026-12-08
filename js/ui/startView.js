// 「はじめに」タブ: アプリの説明、ファイルの読み込み、ファイルの探し方。
import { h, section, notice } from './dom.js';
import * as fileAccess from '../fileAccess.js';
import { NOT_SUPPORTED_TEXT, permissionHint, renderRegisteredBox } from './fileUi.js';
import { blueprintDisplayName, SPECIES_LIST } from '../species/index.js';

export function renderStart(app) {
  const frag = document.createDocumentFragment();

  frag.append(
    h('h1', { class: 'page-title' }, 'ARK ヌマート ブリーディングへようこそ'),
    h(
      'p',
      { class: 'page-lead' },
      'ARK: Survival Ascended（ASA）のブリーディングを手伝うツールです。ARK Smart Breeding（ASB）に登録した生物の情報を読み込んで、「次に何をすればいいか」を案内します。',
    ),
  );

  if (app.message) {
    const m = app.message;
    frag.append(notice(m.kind, null, h('p', null, m.text), m.extra ? h('p', null, m.extra) : null));
  }

  // できること
  frag.append(
    h(
      'div',
      { class: 'grid-2', style: { marginBottom: '20px' } },
      h(
        'div',
        { class: 'card feature-card' },
        h('h3', null, '変異ブリーディング'),
        h('p', null, '名前に目印（初期値「親_」）を付けて ASB に登録した厳選済みの親から、選んだステータスの個体値・変異の進み具合・変異が出る確率を表示し、127回（変異レベル254）までの道のりを案内します。オーバーフロー（OF）にも対応しています。'),
        app.lib ? h('a', { class: 'button', href: '#mutation' }, '変異ブリーディングへ') : null,
      ),
      h(
        'div',
        { class: 'card feature-card' },
        h('h3', null, 'カラー厳選'),
        h('p', null, '手持ちの生物が持っている色から目標の配色を選ぶと、画像で配色を確かめられます。変異を積み上げた完成個体に色を付けるまでの道のり（色の土台作り → 仕上げの交配）も計算します。'),
        app.lib ? h('a', { class: 'button', href: '#color' }, 'カラー厳選へ') : null,
      ),
    ),
  );

  // 読み込み
  frag.append(renderLoader(app));

  // 読み込み結果
  if (app.lib) frag.append(renderSummary(app));

  // ファイルの探し方
  frag.append(
    section(
      app.lib ? null : 2,
      'ASB のファイルの探し方',
      h('p', null, 'ASB は、登録した生物の情報を「ライブラリファイル」（拡張子 ', h('strong', null, '.asb'), '）に保存しています。次の手順で見つけられます。'),
      h(
        'ol',
        { class: 'howto-steps' },
        h('li', null, 'パソコンで ASB（ARK Smart Breeding）を開きます。画面のいちばん上（タイトル部分）に、今開いているファイルの名前が表示されています。'),
        h('li', null, '左上のメニュー ', h('span', { class: 'kbd' }, 'ファイル'), '（英語表示では ', h('span', { class: 'kbd' }, 'File'), '）を押し、', h('span', { class: 'kbd' }, 'Open folder of current file…'), ' を押します。'),
        h('li', null, 'ファイルが保存されているフォルダが開きます。タイトルに表示されていたのと同じ名前の ', h('strong', null, '.asb'), ' ファイルが、読み込むファイルです。'),
        h('li', null, 'そのファイルを、上の「ファイルを選ぶ」の枠にドラッグ＆ドロップするか、枠を押して選んでください。'),
        h('li', null, 'OneDrive で仲間とファイルを共有している場合は、エクスプローラーの「OneDrive」フォルダの中にある .asb ファイルを選んでください。'),
      ),
      h(
        'details',
        { class: 'more' },
        h('summary', null, 'うまく見つからないときは'),
        h(
          'ul',
          null,
          h('li', null, '名前に「backup」や日付が付いたファイルは、ASB が自動で作った古い控えです。最新のものを選んでください。'),
          h('li', null, '拡張子（.asb）が表示されない場合は、エクスプローラーの「表示」から「ファイル名拡張子」をオンにすると見えるようになります。'),
          h('li', null, 'ASB で生物を追加・変更したら、ASB で保存（', h('span', { class: 'kbd' }, 'Ctrl'), '＋', h('span', { class: 'kbd' }, 'S'), '）してください。自動読み込みがオンなら、このアプリの画面に戻ったときに自動で読み直します。すぐ反映したいときは、画面右上の「再読み込み」を押してください。'),
          h('li', null, 'OneDrive の「空き容量を増やす」でファイルがクラウドだけにあると、読み込みに時間がかかることがあります。エクスプローラーでファイルを右クリックし、「このデバイス上に常に保持する」を選んでおくと確実です。'),
          h('li', null, 'スマートフォンでも、ファイルを端末に保存しておけば読み込めます。'),
        ),
      ),
    ),
  );

  // 安心のための説明 (保存したデータの設定は「設定」タブ)
  frag.append(
    section(
      null,
      'データの扱いについて',
      h(
        'ul',
        null,
        h('li', null, '読み込んだファイルは、お使いのブラウザの中だけで読み取ります。インターネット上のどこにも送信しません。'),
        h('li', null, 'ASB のファイルを書き換えることはありません（読み込むだけです）。自動読み込みでも、求めるのは「読む」許可だけです。'),
        h('li', null, '目標の設定や、次に開いたときのための読み込み結果、自動読み込みのために登録したファイルの情報（どのファイルか）は、このブラウザの中にだけ保存します。'),
      ),
      h('p', null, '保存の設定や、保存したデータを消すボタンは ', h('a', { href: '#settings' }, '「設定」タブ'), ' にあります。'),
    ),
  );

  return frag;
}

function renderLoader(app) {
  const auto = app.autoLoadActive;

  // 自動読み込みがオフのとき・使えないブラウザでは、今までどおりの選び方
  const input = auto
    ? null
    : h('input', {
        type: 'file',
        id: 'file-input',
        class: 'visually-hidden',
        accept: '.asb,.json,application/json',
        onchange: (e) => {
          const f = e.target.files?.[0];
          if (f) app.loadFile(f);
          e.target.value = '';
        },
      });
  const zone = auto
    ? h(
        'button',
        { type: 'button', class: 'dropzone', onclick: () => app.pickAndRegister() },
        h('span', { class: 'dz-main' }, app.registered ? 'ここを押して 別の ASB のファイルを選ぶ' : 'ここを押して ASB のファイルを選ぶ'),
        h('span', { class: 'dz-sub' }, 'または、ファイル（.asb）をこの枠にドラッグ＆ドロップ'),
      )
    : h(
        'label',
        { class: 'dropzone', for: 'file-input' },
        h('span', { class: 'dz-main' }, 'ここを押して ASB のファイルを選ぶ'),
        h('span', { class: 'dz-sub' }, 'または、ファイル（.asb）をこの枠にドラッグ＆ドロップ'),
      );
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('dragover');
    // ファイルの目印は、ドロップの直後にしか取り出せないので先に取っておく
    const handlePromise = auto ? fileAccess.handleFromDrop(e.dataTransfer) : null;
    const f = e.dataTransfer?.files?.[0];
    if (handlePromise) {
      handlePromise.then((handle) => {
        if (handle) app.registerHandle(handle);
        else if (f) app.loadFile(f);
      });
    } else if (f) {
      app.loadFile(f);
    }
  });

  let autoNote;
  if (!app.fileSupport) {
    autoNote = notice('info', null, h('p', null, `${NOT_SUPPORTED_TEXT}このブラウザでは、アプリを開くたびにファイルを選んでください。`));
  } else if (!app.settings.autoLoad) {
    autoNote = h('p', { class: 'small muted' }, '自動読み込みはオフです。アプリを開くたびにファイルを選んでください（', h('a', { href: '#settings' }, '「設定」タブ'), 'でオンにできます）。');
  } else {
    autoNote = h(
      'div',
      { class: 'small' },
      h('p', null, '自動読み込みがオンです。選んだファイルはこのブラウザに登録され、次からはアプリを開くだけで最新の内容を自動で読み込みます（', h('a', { href: '#settings' }, '「設定」タブ'), 'でオフにできます）。'),
      permissionHint(),
    );
  }

  const hasRegistered = auto && app.registered;
  return section(
    app.lib ? null : 1,
    hasRegistered ? 'ASB のファイル' : app.lib ? '別のファイルを読み込む' : 'ASB のファイルを読み込む',
    hasRegistered ? renderRegisteredBox(app) : null,
    input,
    zone,
    autoNote,
    h(
      'div',
      { class: 'button-row mt' },
      h('span', { class: 'muted small' }, 'ファイルがなくても試せます：'),
      h('button', { type: 'button', class: 'button button-secondary button-small', onclick: () => app.loadSample() }, 'サンプル（架空のデータ）で試す'),
    ),
  );
}

function renderSummary(app) {
  const lib = app.lib;
  const sp = app.species;
  const creatures = app.creatures().filter((c) => !c.placeholder);
  const others = Object.entries(lib.speciesCounts)
    .filter(([k]) => k.startsWith('other:'))
    .reduce((s, [, v]) => s + v, 0);
  // 対応している生物ごとのオス・メスの数 (仮の個体は数えない)
  const perSpecies = SPECIES_LIST.map((x) => {
    const list = lib.creatures.filter((c) => c.speciesId === x.id && !c.placeholder);
    return {
      sp: x,
      n: lib.speciesCounts[x.id] ?? 0,
      males: list.filter((c) => c.sex === 'male').length,
      females: list.filter((c) => c.sex === 'female').length,
    };
  });

  const children = [];
  for (const w of lib.warnings ?? []) children.push(notice('warn', null, h('p', null, w)));
  if (lib.isSample) {
    children.push(notice('info', null, h('p', null, 'いま表示しているのは、動作確認用の架空のデータです。実際の生物を見るには、ASB のファイルを読み込んでください。')));
  }

  children.push(
    h(
      'dl',
      { class: 'kv' },
      h('dt', null, 'ファイル'),
      h('dd', null, lib.fileName || '（名前なし）'),
      h('dt', null, '登録されている生物'),
      h('dd', null, `${lib.totalCreatures}体`),
      ...perSpecies.map(({ sp: x, n, males, females }) => [
        h('dt', null, x.nameJa, x.id === sp.id ? h('span', { class: 'badge badge-ok', style: { marginLeft: '6px' } }, '表示中') : null),
        h('dd', null, n ? `${n}体（オス ${males}・メス ${females}）` : 'なし'),
      ]),
      h('dt', null, 'そのほかの生物'),
      h('dd', null, others ? `${others}体（このアプリではまだ扱えません）` : 'なし'),
    ),
    h('p', { class: 'small muted' }, '生物は、画面上部の「生物」の行のボタンで切り替えられます。生物ごとに分けて表示・計算し、別の生物の個体は混ぜません。'),
  );

  if (others) {
    const names = Object.entries(lib.speciesCounts)
      .filter(([k]) => k.startsWith('other:'))
      .map(([k, v]) => `${k.slice(6)}（${v}）`)
      .slice(0, 8)
      .join('、');
    children.push(
      h(
        'p',
        { class: 'muted small' },
        `そのほかの生物の例：${names}。今は ${SPECIES_LIST.map((x) => x.nameJa).join('・')} に対応しています（TEK 種と通常種、通常種と R 種などは、掛け合わせできない別の種類として扱います）。`,
      ),
    );
  }

  if (creatures.length) {
    children.push(
      h('p', { class: 'mt' }, `次は、使いたい機能を選んでください（いまは ${sp.nameJa} を表示しています）。`),
      h(
        'div',
        { class: 'button-row' },
        h('a', { class: 'button', href: '#mutation' }, '変異ブリーディングへ'),
        h('a', { class: 'button', href: '#color' }, 'カラー厳選へ'),
      ),
    );
  } else {
    const found = perSpecies.filter((x) => x.n > 0);
    children.push(
      notice(
        'warn',
        null,
        h('p', null, `このファイルには ${sp.nameJa} が登録されていません。`),
        found.length
          ? [
              h('p', null, 'このファイルにいる生物に切り替えてください（画面上部の「生物」の行からも切り替えられます）。'),
              h(
                'div',
                { class: 'button-row' },
                found.map((x) => h('button', { type: 'button', class: 'button', onclick: () => app.setSpecies(x.sp.id) }, `${x.sp.nameJa}（${x.n}体）に切り替える`)),
              ),
            ]
          : h('p', null, `ASB で ${sp.nameJa} を登録して保存してから、もう一度読み込んでください。`),
      ),
    );
  }

  return section(null, '読み込んだ内容', ...children);
}

export { blueprintDisplayName };
