// 「変異ブリーディング」タブ
import { h, section, notice, sexLabel, badge, creatureName } from './dom.js';
import { statName } from '../stats.js';
import { STATUS_LABELS } from '../asb.js';
import { formatInt, addInt32 } from '../int32.js';
import {
  analyzeMutation,
  CATEGORY_LABELS,
  CATEGORY_HELP,
  MAX_MUTATIONS,
  MAX_MUTATED_LEVEL,
  RECOMMENDED_FEMALES,
  ANY_MUTATION_CHANCE,
  COUNTER_LIMIT,
  pct,
  round1,
  averageTries,
  triesFor,
} from '../mutation.js';

const ROLE_LABELS = {
  stack: ['積み上げ役', 'stack'],
  transfer: ['乗せ換え用', 'role'],
  pending: ['変異が出たメス', 'pending'],
  'clean-female': ['クリーンなメス', 'role'],
  'usable-female': ['積み上げ用メス', 'role'],
};

let tableFilter = 'all';
let showUnbreedable = false;

export function renderMutation(app) {
  const frag = document.createDocumentFragment();
  const sp = app.species;
  frag.append(
    h('h1', { class: 'page-title' }, '変異ブリーディング'),
    h('p', { class: 'page-lead' }, `選んだステータスの変異を、1ステータスあたり127回（変異レベル${MAX_MUTATED_LEVEL}）まで積み上げるための道のりを案内します。対象：${sp.nameJa}`),
  );

  if (!app.lib) {
    frag.append(emptyState());
    return frag;
  }
  const creatures = app.creatures();
  if (!creatures.some((c) => !c.placeholder)) {
    frag.append(notice('warn', null, h('p', null, `読み込んだファイルに ${sp.nameJa} がいません。`), h('a', { href: '#start' }, '別のファイルを読み込む')));
    return frag;
  }

  // ① ステータスを選ぶ
  const stat = sp.mutableStats.includes(app.settings.mutation.stat) ? app.settings.mutation.stat : null;
  frag.append(
    section(
      1,
      '変異させたいステータスを選ぶ',
      h('p', { class: 'section-help' }, '積み上げは1ステータスずつ進めるのが基本です（ステータスごとに別の系統で進め、最後に1体へまとめます）。'),
      h(
        'div',
        { class: 'chips', role: 'radiogroup', 'aria-label': '目的ステータス' },
        sp.mutableStats.map((s) =>
          h(
            'label',
            { class: 'chip' },
            h('input', {
              type: 'radio',
              name: 'target-stat',
              value: String(s),
              checked: stat === s,
              onchange: () => {
                app.updateSettings((st) => {
                  st.mutation.stat = s;
                  st.mutation.stackMaleGuid = null;
                  st.mutation.transferMaleGuid = null;
                });
                app.render();
              },
            }),
            statName(s),
          ),
        ),
      ),
    ),
  );

  if (stat == null) {
    frag.append(notice('info', '次にやること', h('p', null, '上から、変異させたいステータスを1つ選んでください。選ぶと、手持ちの恐竜の変異の数と、次にやることが表示されます。')));
    return frag;
  }

  const a = analyzeMutation({
    creatures,
    species: sp,
    stat,
    stackMaleGuid: app.settings.mutation.stackMaleGuid,
    transferMaleGuid: app.settings.mutation.transferMaleGuid,
    serverMultipliers: app.lib.serverMultipliers,
    statName: statName(stat),
  });

  frag.append(renderStatus(app, a, stat));
  frag.append(renderNext(a));
  frag.append(renderChance(a, stat));
  frag.append(renderStages(a));
  frag.append(renderOverflow(app, a));
  frag.append(renderTable(app, a, stat));
  return frag;
}

function emptyState() {
  return h(
    'div',
    { class: 'section empty-state' },
    h('h2', null, 'まずは ASB のファイルを読み込みましょう'),
    h('p', null, '「はじめに」のページで ASB のライブラリファイルを読み込むと、ここに手順が表示されます。ファイルがなくても、サンプルで試せます。'),
    h('a', { class: 'button', href: '#start' }, '「はじめに」へ'),
  );
}

function counterBadge(total) {
  const cat = total < 0 ? 'of' : total === 0 ? 'clean' : total < COUNTER_LIMIT ? 'ok' : 'over';
  return badge(CATEGORY_LABELS[cat], cat, CATEGORY_HELP[cat]);
}

function renderStatus(app, a, stat) {
  const sm = a.stackMale;
  const pctDone = Math.min(100, (a.mutations / MAX_MUTATIONS) * 100);
  const maleOptions = a.males
    .slice()
    .sort((x, y) => y.level - x.level)
    .map((r) => h('option', { value: r.c.guid, selected: a.stackMalePinned && r === sm }, `${creatureName(r.c)}（変異 ${r.mutations}回・カウンター ${formatInt(r.total)}）`));
  const transferOptions = a.males
    .filter((r) => r !== sm)
    .sort((x, y) => x.total - y.total)
    .map((r) => h('option', { value: r.c.guid, selected: app.settings.mutation.transferMaleGuid === r.c.guid }, `${creatureName(r.c)}（カウンター ${formatInt(r.total)}）`));

  const stackCard = h(
    'div',
    { class: 'card' },
    h('h3', null, '積み上げ役のオス'),
    sm
      ? [
          h('div', { class: 'big' }, creatureName(sm.c)),
          h('div', { class: 'sub' }, `${statName(stat)}の変異 `, h('strong', null, `${sm.mutations}回`), ` / ${MAX_MUTATIONS}回（変異レベル ${sm.level}）`),
          h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(MAX_MUTATIONS), 'aria-valuenow': String(sm.mutations) }, h('span', { style: { width: `${pctDone}%` } })),
          h('div', { class: 'sub' }, 'カウンター合計 ', h('strong', null, formatInt(sm.total)), ' ', counterBadge(sm.total)),
        ]
      : h('p', null, '交配できるオスがいません。'),
    a.males.length > 1
      ? h(
          'label',
          { class: 'small muted', style: { display: 'block', marginTop: '10px' } },
          '積み上げ役を選び直す',
          h(
            'select',
            {
              onchange: (e) => {
                app.updateSettings((s) => {
                  s.mutation.stackMaleGuid = e.target.value || null;
                });
                app.render();
              },
            },
            h('option', { value: '', selected: !a.stackMalePinned }, '自動（変異がいちばん多いオス）'),
            maleOptions,
          ),
        )
      : null,
  );

  const check = (ok, label, detail) =>
    h('li', null, h('span', { style: { color: ok ? 'var(--ok)' : 'var(--amber)', fontWeight: '800' } }, ok ? '✓ ' : '△ '), label, detail ? h('span', { class: 'muted small' }, ` ${detail}`) : null);

  const prepCard = h(
    'div',
    { class: 'card' },
    h('h3', null, '用意する数'),
    h(
      'ul',
      { style: { listStyle: 'none', paddingLeft: 0 } },
      check(!!sm, `積み上げ役のオス：${sm ? 1 : 0} / 1体`),
      check(!!a.transferMale, `乗せ換え用のオス：${a.transferMale ? 1 : 0} / 1体`, a.transferMale ? `（${creatureName(a.transferMale.c)}）` : '（積み上げ役とは別のオス）'),
      check(a.cleanFemales.length >= RECOMMENDED_FEMALES, `クリーンなメス：${a.cleanFemales.length} / 目安${RECOMMENDED_FEMALES}体以上`),
      a.usableFemales.length !== a.cleanFemales.length ? h('li', { class: 'muted small' }, `（カウンター20未満のメスを含めると ${a.usableFemales.length}体）`) : null,
      a.pendingFemales.length ? h('li', null, badge('変異が出たメス', 'pending'), ` ${a.pendingFemales.length}体 → オスへ乗せ換えましょう`) : null,
    ),
    transferOptions.length
      ? h(
          'label',
          { class: 'small muted', style: { display: 'block' } },
          '乗せ換え用のオスを選ぶ',
          h(
            'select',
            {
              onchange: (e) => {
                app.updateSettings((s) => {
                  s.mutation.transferMaleGuid = e.target.value || null;
                });
                app.render();
              },
            },
            h('option', { value: '', selected: !app.settings.mutation.transferMaleGuid }, '自動（カウンターがいちばん少ないオス）'),
            transferOptions,
          ),
        )
      : null,
  );

  return section(2, 'いまの状況', h('div', { class: 'grid-2' }, stackCard, prepCard));
}

function renderNext(a) {
  const items = a.steps.map((s) =>
    h('li', { class: s.kind }, h('span', { class: 'mark', 'aria-hidden': 'true' }, s.kind === 'action' ? '▶' : '!'), h('div', null, s.kind === 'tip' ? h('span', { class: 'muted small' }, 'ヒント：') : null, s.text)),
  );
  return section(
    3,
    '次にやること',
    items.length ? h('ol', { class: 'next-list' }, items) : h('p', null, '特にありません。'),
    a.warnings.length ? h('div', { class: 'mt' }, a.warnings.map((w) => notice('warn', '注意', h('p', null, w)))) : null,
    h(
      'details',
      { class: 'more' },
      h('summary', null, '変異が出た子はどうすればいい？'),
      h(
        'ul',
        null,
        h('li', null, h('strong', null, 'オスに出たら：'), '今までの変異も受け継いでいれば（目的ステータスの変異レベルが積み上げ役より高ければ）、その子が新しい積み上げ役です。前の積み上げ役と交代させます。'),
        h('li', null, h('strong', null, 'メスに出たら：'), '乗せ換え用のオスと掛けて、変異を受け継いだオスの子を作ります。受け継ぐ確率55% × オスの確率50% で、卵1個あたり約27.5%です。'),
        h('li', null, h('strong', null, 'ほかのステータスに出たら：'), '今の積み上げには使いません（別のステータスの系統に回すこともできます）。'),
        h('li', null, '変異が起きると、色もどこか1部位がランダムに変わります。色が親と違っていても異常ではありません。'),
      ),
    ),
  );
}

function renderChance(a, stat) {
  const c = a.chance;
  if (!c) return section(4, '当たりが出る確率の目安', h('p', null, '積み上げ役のオスが決まると表示されます。'));
  const p = c.pSuccess;
  const cycle = a.outlook?.cycleHours;
  const rows = [
    ['オス・メスとも20未満', a.refChance.normal.pSuccess],
    ['オスが20以上（メスは20未満）', a.refChance.over.pSuccess],
    ['オスがOF済み（メスはクリーン）', a.refChance.normal.pSuccess],
  ];
  return section(
    4,
    '当たりが出る確率の目安',
    h(
      'div',
      { class: 'grid-2' },
      h(
        'div',
        { class: 'card' },
        h('h3', null, '今の組み合わせで、卵1個あたり'),
        h('div', { class: 'prob-big' }, pct(p)),
        h('p', { class: 'sub' }, `${statName(stat)}に新しい変異が乗り、しかも今までの変異も受け継いだ子が生まれる確率です。`),
        h(
          'dl',
          { class: 'kv' },
          h('dt', null, '平均'),
          h('dd', null, `約${round1(averageTries(p))}個に1回`),
          h('dt', null, '9割の確率で'),
          h('dd', null, `${formatInt(triesFor(p, 0.9))}個以内`),
          a.outlook
            ? [
                h('dt', null, 'メスの数で割ると'),
                h('dd', null, `メス${a.outlook.females}体なら 約${round1(a.outlook.cyclesPerMutation)}回の交配サイクル${cycle ? `（1サイクル約${Math.round(cycle)}時間）` : ''}`),
              ]
            : null,
        ),
        c.femaleIsAssumed ? h('p', { class: 'small muted' }, '※ 積み上げに使えるメスがいないため、クリーンなメスと掛けた場合で計算しています。') : null,
      ),
      h(
        'div',
        { class: 'card' },
        h('h3', null, '参考：オスの状態ごとの違い'),
        h(
          'table',
          null,
          h('thead', null, h('tr', null, h('th', null, '状態'), h('th', { class: 'num' }, '卵1個あたり'), h('th', { class: 'num' }, '平均'))),
          h('tbody', null, rows.map(([label, v]) => h('tr', null, h('td', { style: { whiteSpace: 'normal' } }, label), h('td', { class: 'num' }, pct(v)), h('td', { class: 'num' }, `${round1(averageTries(v))}個`)))),
        ),
        h('p', { class: 'small muted mt' }, `計算の前提：変異の抽選は子1体につき3回、1回2.5%（両親とも20未満なら子1体で何かの変異が出る確率は約${pct(ANY_MUTATION_CHANCE, 2)}）。変異するステータスは ${a.statCount}種類から均等に選ばれ、出どころの親はそのステータスが強い方が55%。今までの変異を受け継ぐのも55%。`),
      ),
    ),
    a.outlook
      ? h(
          'p',
          { class: 'mt' },
          `127回まで残り ${a.outlook.remaining}回。今の確率のままなら、1回分あたり平均 約${round1(a.outlook.eggsPerMutation)}個の卵（メスに出たときの乗せ換えを含む）が目安です。`,
        )
      : null,
  );
}

function renderStages(a) {
  const stateLabel = { done: ['済み', 'clean'], current: ['いまここ', 'pending'], todo: ['これから', 'muted'], parallel: ['並行して始められます', 'ok'] };
  return section(
    5,
    '全体の道のり',
    h('p', { class: 'section-help' }, '最終目標は、目的ステータスの変異127回（変異レベル254）です。'),
    h(
      'ol',
      { class: 'stage-list' },
      a.stages.map((s, i) => {
        const [label, kind] = stateLabel[s.state];
        let extra = null;
        if (s.id === 'of-grow' && a.overflow.generations && s.state !== 'done') {
          extra = h('p', { class: 'stage-extra' }, `いまの手持ちなら、あと約${a.overflow.generations}世代で反転します（下の計算を参照）。`);
        }
        if (s.id === 'stack' && s.state === 'current' && a.stackMale) {
          extra = h('p', { class: 'stage-extra' }, `${creatureName(a.stackMale.c)} のカウンター合計：${a.stackMale.total}（20になるまであと約${COUNTER_LIMIT - a.stackMale.total}回の積み上げ）`);
        }
        return h(
          'li',
          { class: `stage state-${s.state}` },
          h('span', { class: 'stage-no' }, s.state === 'done' ? '✓' : String(i + 1)),
          h('div', null, h('span', { class: 'stage-title' }, s.title), h('span', { class: 'stage-state' }, badge(label, kind)), h('p', null, s.summary), extra),
        );
      }),
    ),
  );
}

function renderOverflow(app, a) {
  const o = a.overflow;
  const days = o.daysPerGeneration;
  const sm = app.lib.serverMultipliers ?? {};
  const multText = sm.eggHatchSpeed || sm.babyMatureSpeed
    ? `このファイルのサーバー倍率（孵化 ×${sm.eggHatchSpeed ?? 1}、成長 ×${sm.babyMatureSpeed ?? 1}）で計算`
    : 'サーバー倍率が分からないため、1倍として計算';

  const parts = [];
  parts.push(
    h(
      'p',
      null,
      '変異カウンターは、子に「父の合計」「母の合計」がそのまま引き継がれます。そのため、カウンターの大きい個体どうし（きょうだいなど）を掛け続けると、世代ごとにほぼ2倍に増えます。2,147,483,647 を超えるとマイナスに反転し（オーバーフロー）、「20未満」扱いになって再び変異の出どころになれます。',
    ),
  );

  if (o.ofCreatures.length) {
    parts.push(
      notice(
        'ok',
        'OF済みの個体がいます',
        h('ul', null, o.ofCreatures.map((r) => h('li', null, `${creatureName(r.c)}（${r.c.sex === 'male' ? 'オス' : 'メス'}）カウンター合計 ${formatInt(r.total)}`))),
        h('p', null, 'この個体と掛けて生まれる子は、相手のカウンターが大きすぎなければマイナスのまま（OF済み）になります。'),
      ),
    );
  }

  if (o.s1 > 0) {
    const gm = o.growMale;
    const gf = o.growFemale;
    parts.push(
      h(
        'dl',
        { class: 'kv' },
        h('dt', null, 'カウンターがいちばん大きいオス'),
        h('dd', null, gm ? `${creatureName(gm.c)}（${formatInt(gm.total)}）` : 'なし'),
        h('dt', null, 'カウンターがいちばん大きいメス'),
        h('dd', null, gf ? `${creatureName(gf.c)}（${formatInt(gf.total)}）` : 'なし'),
        h('dt', null, '最初の子のカウンター'),
        h('dd', null, `${formatInt(o.s1)}${o.firstCrossOverflows ? ` → 反転して ${formatInt(addInt32(gm?.total ?? 0, gf?.total ?? 0))}` : ''}`),
        h('dt', null, '反転するまで'),
        h('dd', null, o.firstCrossOverflows ? 'この2体を掛けた子で反転します（1世代）' : `あと約${o.generations}世代`),
        days ? [h('dt', null, 'かかる日数の目安'), h('dd', null, `1世代あたり約${round1(days)}日 → 合計 約${round1(days * o.generations)}日（${multText}）`)] : null,
      ),
    );
    parts.push(
      h(
        'details',
        { class: 'more' },
        h('summary', null, 'OF用の系統の進め方'),
        h(
          'ol',
          null,
          h('li', null, `${gm ? creatureName(gm.c) : 'カウンターの大きいオス'} × ${gf ? creatureName(gf.c) : 'カウンターの大きいメス'} を掛けて、オスとメスの子を1体ずつ以上作ります（卵3個ほどで両方そろうことが多いです）。`),
          h('li', null, '生まれたきょうだい（オス×メス）を大人まで育てて掛け、また子のオスとメスを1体ずつ作ります。これを繰り返すと、カウンターが毎世代ほぼ2倍になります。'),
          h('li', null, '子のカウンターがマイナスになったら完成です。ASB に登録してこのアプリで読み込み直すと、次の段階（積み上げをOF個体へ移す）を案内します。'),
          h('li', null, 'この系統は目的ステータスと関係ないので、変異の積み上げと同時に進められます。仲間がOF済みの個体を持っていれば、それと掛けるだけでこの作業は不要です。'),
        ),
      ),
    );
  } else if (!o.ofCreatures.length) {
    parts.push(
      notice(
        'info',
        null,
        h('p', null, `カウンターが1以上の個体がまだいません。まず変異が入った子（カウンター1以上）をオス・メス1体ずつ作ると、そこから約${o.generationsFromScratch}世代で反転します。`),
      ),
    );
  }

  parts.push(
    notice(
      'warn',
      'OF済みどうしは掛けないでください',
      h('p', null, 'マイナスどうしを足すと再び反転して、子のカウンターがプラスの大きな数に戻ってしまいます（wiki にも記載があります）。OF済みの個体の相手は、カウンターがプラス（0以上）の個体にしましょう。'),
    ),
  );

  return section(6, 'オーバーフロー（OF）の計算', ...parts);
}

// 名前の横に出す状態（ふつうの「生存」は出さない）
function statusNote(c) {
  if (c.neutered) return '去勢済み';
  if (c.status === 'available') return null;
  return STATUS_LABELS[c.status] ?? null;
}

function renderTable(app, a, stat) {
  const filterChip = (value, label) =>
    h(
      'label',
      { class: 'chip' },
      h('input', {
        type: 'radio',
        name: 'mut-filter',
        checked: tableFilter === value,
        onchange: () => {
          tableFilter = value;
          app.render();
        },
      }),
      label,
    );

  let rows = a.rows.filter((r) => showUnbreedable || r.breedable);
  if (tableFilter === 'male') rows = rows.filter((r) => r.c.sex === 'male');
  if (tableFilter === 'female') rows = rows.filter((r) => r.c.sex === 'female');
  rows = rows.slice().sort((x, y) => {
    const rx = x.roles.includes('stack') ? 0 : x.roles.includes('pending') ? 1 : 2;
    const ry = y.roles.includes('stack') ? 0 : y.roles.includes('pending') ? 1 : 2;
    return rx - ry || y.level - x.level || x.total - y.total || x.c.name.localeCompare(y.c.name, 'ja', { numeric: true });
  });
  const hidden = a.rows.filter((r) => !r.breedable).length;

  const statTitle = stat != null ? statName(stat) : '目的ステータス';
  return section(
    stat != null ? 7 : null,
    '手持ちの一覧',
    h('p', { class: 'section-help' }, `変異回数 ＝ 変異レベル ÷ 2。カウンターは「母系」「父系」とその合計です。合計が20未満（マイナスを含む）なら変異の出どころになれます。値が間違っているときは「補正」で直せます（ASB のファイルは変わりません）。`),
    h(
      'div',
      { class: 'button-row', style: { marginBottom: '10px' } },
      h('div', { class: 'chips' }, filterChip('all', 'すべて'), filterChip('male', 'オス'), filterChip('female', 'メス')),
      hidden
        ? h(
            'label',
            { class: 'checkbox small' },
            h('input', {
              type: 'checkbox',
              checked: showUnbreedable,
              onchange: (e) => {
                showUnbreedable = e.target.checked;
                app.render();
              },
            }),
            `交配できない個体も表示（死亡・去勢済み ${hidden}体）`,
          )
        : null,
    ),
    h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        null,
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', null, '名前'),
            h('th', null, '性別'),
            h('th', { class: 'num' }, `${statTitle}の変異`),
            h('th', { class: 'num' }, '母系'),
            h('th', { class: 'num' }, '父系'),
            h('th', { class: 'num' }, '合計'),
            h('th', null, '判定'),
            stat != null ? h('th', null, '役割') : null,
            h('th', null, h('span', { class: 'visually-hidden' }, '補正')),
          ),
        ),
        h(
          'tbody',
          null,
          rows.map((r) =>
            h(
              'tr',
              { class: r.breedable ? null : 'row-muted' },
              h(
                'td',
                { class: 'name-cell' },
                creatureName(r.c),
                statusNote(r.c) ? h('span', null, ' ', badge(statusNote(r.c), 'muted')) : null,
                r.c.overridden ? h('span', null, ' ', badge('補正あり', 'muted')) : null,
              ),
              h('td', null, sexLabel(r.c.sex)),
              h(
                'td',
                { class: 'num' },
                r.levelUnknown
                  ? h('span', { class: 'muted', title: '変異レベルが記録されていません' }, '不明')
                  : [h('strong', null, `${r.mutations}回`), h('span', { class: 'cell-sub' }, `レベル ${r.level}`)],
              ),
              h('td', { class: 'num counter-cell' }, formatInt(r.c.mutMat)),
              h('td', { class: 'num counter-cell' }, formatInt(r.c.mutPat)),
              h('td', { class: 'num counter-cell' }, h('strong', null, formatInt(r.total))),
              h('td', null, counterBadge(r.total)),
              stat != null ? h('td', { class: 'roles-cell' }, h('div', { class: 'badges' }, r.roles.map((role) => badge(ROLE_LABELS[role][0], ROLE_LABELS[role][1])))) : null,
              h('td', null, h('button', { type: 'button', class: 'button button-secondary button-small', onclick: () => app.openOverride(r.c), 'aria-label': `${creatureName(r.c)}を補正` }, '補正')),
            ),
          ),
        ),
      ),
    ),
  );
}
