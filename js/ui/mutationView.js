// 「変異ブリーディング」タブ
// ASB には「厳選済みの親」(名前の先頭に目印) だけを登録する前提で、選んだステータスの変異の積み上げを案内する。
import { h, notice, sexLabel, badge, creatureName } from './dom.js';
import { panel, pageHeader, fold, warnLine, noteLine, summaryItem } from './panel.js';
import { statName } from '../stats.js';
import { STATUS_LABELS, isBreedable } from '../asb.js';
import { formatInt } from '../int32.js';
import {
  CATEGORY_LABELS,
  CATEGORY_HELP,
  MAX_MUTATIONS,
  MAX_MUTATED_LEVEL,
  COUNTER_LIMIT,
  TRANSFER_CHANCE,
  MUTATION_CHANCE_PER_ROLL,
  MUTATION_ROLLS,
  pct,
  round1,
  daysPerGeneration,
  hoursPerMatingCycle,
  counterTotal,
} from '../mutation.js';
import {
  analyzeParents,
  mutationOdds,
  matingTable,
  assumedFemale,
  currentStage,
  stageList,
  overflowPlan,
  counterState,
  COUNTER_STATE_LABELS,
} from '../breeding.js';

// 個体に付けるバッジ: [表示, 色の種類, 説明]
const BADGES = {
  'best-progress': ['変異の進捗が一番進んでいる', 'stack', '目印の付いたオスのうち、選んだステータスの変異レベルがいちばん高いオスです。'],
  'best-final': ['最終到達見込みが一番高い', 'ok', '目印の付いたオスのうち、選んだステータスの野生のポイント（個体値）がいちばん高いオスです。127回積み上げたときに、いちばん高くなります。'],
  calc: ['計算に使うオス', 'pending', 'このオスの値で、準備状況と確率を計算しています。'],
  rep: ['メス代表（計算に使う）', 'role', 'このメスの値を、クリーンなメス全員の値として計算に使います。'],
  'female-differs': ['ほかのメス代表と値が違う', 'over', '目印の付いたメスどうしで、個体値・変異・カウンターのどれかが違います。'],
  'wild-mismatch': ['個体値がそろっていない', 'over', '選んだステータスの野生のポイント（個体値）が、オスとメスで違います。'],
  'female-counter': ['カウンターが0ではない', 'over', 'クリーンなメスは、変異カウンターの合計が0の個体です。'],
};

let showAllStats = false;
let tableFilter = 'all';
let showUnbreedable = false;

export function renderMutation(app) {
  const frag = document.createDocumentFragment();
  const sp = app.species;
  frag.append(
    ...pageHeader(
      'mutation',
      '変異ブリーディング',
      h('p', null, `選んだステータスの変異を、127回（変異レベル${MAX_MUTATED_LEVEL}）まで積み上げる道のりを案内します。対象：${sp.nameJa}`),
      h('p', null, '一番上の「要約」に、いつも見る数字と次にやることをまとめています。各見出しの「？」で説明が開き、「▶」の付いた見出しは押すと開閉できます。'),
    ),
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

  const stat = sp.mutableStats.includes(app.speciesSettings.mutation.stat) ? app.speciesSettings.mutation.stat : null;
  let ctx = { app, stat, a: null, stageId: null };
  if (stat != null) {
    const a = analyzeParents({
      creatures,
      species: sp,
      stat,
      marker: app.settings.parentMarker,
      calcMaleGuid: app.speciesSettings.mutation.calcMale?.[stat] ?? null,
    });
    ctx = { app, stat, a, stageId: currentStage(a, hasOfCreature(a, creatures)) };
  }

  frag.append(renderSummary(ctx));
  frag.append(renderStatPicker(app, sp, stat));
  if (stat == null) return frag;

  const { a } = ctx;
  frag.append(renderParents(app, a, stat));
  frag.append(renderReadiness(a, stat));
  frag.append(renderOdds(ctx));
  frag.append(renderJudge(a, stat));
  frag.append(renderStages(app, a, creatures));
  frag.append(renderOverflow(app, a, creatures));
  frag.append(renderTable(app, a, stat));
  return frag;
}

// ---------- 要約 (一番上) ----------

/**
 * 「次にやること」の1行。全体の道のりの「いまここ」に合わせる。
 * @param {object|null} a analyzeParents の結果 (ステータス未選択なら null)
 * @param {number|null} stat 選んでいるステータス
 * @param {string|null} stageId currentStage の結果
 */
export function nextActionText(a, stat, stageId) {
  if (stat == null || !a) return '①で、変異させたいステータスを選ぶ';
  if (!a.marker) return '「設定」タブで、親の目印を入力する';
  const name = statName(stat);
  const m = a.calcMale;
  switch (stageId) {
    case 'prepare': {
      if (!a.males.length) return `積み上げ用オスの名前に「${a.marker}」を付けて、ASB に取り込む`;
      if (!m) return '②で「このオスで計算する」を押して、計算に使うオスを選ぶ';
      if (!a.rep) return `クリーンなメス1体の名前に「${a.marker}」を付けて、ASB に取り込む`;
      const want = [];
      if (!a.readiness.wildOk) want.push(`${name}の個体値が ${m.wild}`);
      if (!a.readiness.counterOk) want.push('カウンター0');
      return `メス代表を、${want.join('、')}のメスにする`;
    }
    case 'stack':
      return `積み上げ用オス × クリーンなメスで卵を産ませる。子の${name}が ${m.total + 2} なら使える子`;
    case 'of-stack':
      return `OF済みの積み上げ用オス × クリーンなメスで卵を産ませる。子の${name}が ${m.total + 2} なら使える子`;
    case 'of-grow':
      return 'カウンターが20以上。⑦で OF 用の系統を作る（OF済みの個体がいれば不要）';
    case 'of-transfer':
      return '積み上げ用オス × OF済みのメスで、変異を受け継いだオスの子を作る';
    case 'done':
      return `${name}は完成（127回）。①で次のステータスを選ぶ`;
    default:
      return '';
  }
}

/** 1回の交配で使える子が出る確率 (④ と同じ計算) */
function matingOdds(ctx) {
  const { app, a, stat } = ctx;
  const m = a?.calcMale;
  const n = app.speciesSettings.mutation.femaleCount;
  if (!m || n == null) return null;
  const female = a.rep ? a.rep.c : assumedFemale(m.c);
  const odds = mutationOdds({ stats: app.species.mutableStats, stat, male: m.c, female });
  return { odds, now: matingTable(odds, n, [])[0], n };
}

function renderSummary(ctx) {
  const { app, a, stat, stageId } = ctx;
  const m = a?.calcMale ?? null;
  const items = [];
  items.push(summaryItem('ステータス', stat == null ? '未選択' : statName(stat), stat == null ? '①で選びます' : app.species.nameJa));
  if (m) {
    const pctDone = m.progress * 100;
    items.push(
      summaryItem(
        '積み上げ用オスの変異',
        `${m.mutations}回 / ${MAX_MUTATIONS}回`,
        `${creatureName(m.c)}（${pctDone.toFixed(0)}%）`,
        h('div', { class: 'progress', role: 'progressbar', 'aria-label': '変異の進み具合', 'aria-valuemin': '0', 'aria-valuemax': String(MAX_MUTATIONS), 'aria-valuenow': String(m.mutations) }, h('span', { style: { width: `${pctDone}%` } })),
      ),
      summaryItem('オスのカウンター', COUNTER_STATE_LABELS[counterState(m.counter)], `合計 ${formatInt(m.counter)}`),
    );
    const mo = m.level >= MAX_MUTATED_LEVEL ? null : matingOdds(ctx);
    items.push(
      m.level >= MAX_MUTATED_LEVEL
        ? summaryItem('1回の交配で使える子', '完成', '127回に到達しています')
        : mo
          ? summaryItem('1回の交配で使える子', pct(mo.now.pUsable), `メス ${mo.n}体と1回ずつ交配したとき`)
          : summaryItem('1回の交配で使える子', '—', '④でメスの頭数を入れると表示'),
    );
  } else if (stat != null) {
    items.push(summaryItem('積み上げ用オスの変異', '—', a?.calcReason === 'choose' ? '②で計算に使うオスを選びます' : '目印の付いたオスがいません'));
  }
  return panel(
    { id: 'mut-summary', title: '要約', className: 'summary-panel' },
    h('div', { class: 'summary-grid' }, items),
    h('p', { class: 'next-action' }, h('span', { class: 'next-action-label' }, '次にやること'), h('span', null, nextActionText(a, stat, stageId))),
    warnLine('OF済みどうしは掛けないでください（子のカウンターがプラスに戻ります）'),
  );
}

/** 要約を、画面全体を描き直さずに更新する (メスの頭数の入力中など) */
function refreshSummary(ctx) {
  const el = document.querySelector('[data-panel="mut-summary"]');
  if (el) el.replaceWith(renderSummary(ctx));
}

// ---------- ① ステータスを選ぶ ----------

function renderStatPicker(app, sp, stat) {
  return panel(
    {
      id: 'mut-stat',
      no: 1,
      title: '変異させたいステータスを選ぶ',
      help: [
        h('p', null, '積み上げは1ステータスずつ進めます（ステータスごとに別の系統で進め、最後に1体へまとめます）。'),
        h('p', null, '移動速度は ASA ではレベルが入らないため、選べません。'),
      ],
    },
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': '変異させたいステータス' },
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
              app.updateSettings((_, st) => {
                st.mutation.stat = s;
              });
              app.render();
            },
          }),
          statName(s),
        ),
      ),
    ),
  );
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

function roleBadges(row) {
  return row.badges.map((key) => badge(BADGES[key][0], BADGES[key][1], BADGES[key][2]));
}

function diffText(diffs, row, rep) {
  return diffs
    .map((d) => {
      if (d.kind === 'counter') return `カウンター合計（${formatInt(row.counter)} と ${formatInt(rep.counter)}）`;
      const mine = row.all.find((v) => v.stat === d.stat);
      const theirs = rep.all.find((v) => v.stat === d.stat);
      return d.kind === 'wild'
        ? `${statName(d.stat)}の個体値（${mine.wild} と ${theirs.wild}）`
        : `${statName(d.stat)}の変異レベル（${mine.level} と ${theirs.level}）`;
    })
    .join('、');
}

// ---------- ② 厳選済みの親 ----------

/** 目印の付け方の案内 (ASB への登録のしかた) */
export function markerGuide(marker) {
  const m = marker || '親_';
  return [
    h(
      'ol',
      { class: 'howto-steps' },
      h('li', null, `ゲーム内で、積み上げ用オスとクリーンなメスの代表1体の名前の先頭に「${m}」を付けます（例：${m}ツミアゲ）。`),
      h('li', null, 'その個体をエクスポートして、ASB に取り込みます（いつもの登録と同じです）。'),
      h('li', null, 'ASB で保存すると、このアプリに反映されます（画面右上の「再読み込み」、またはファイルの読み込み直し）。'),
    ),
    h(
      'ul',
      { class: 'small' },
      h('li', null, 'ASB の名前を自動で付ける設定（名前のパターン）を使っていると、取り込みで目印が消えることがあります。'),
      h('li', null, '積み上げ用オスを交代したら、新しいオスに目印を付けて取り込み直します。前のオスは目印を外して取り込み直すと見分けやすくなります。'),
      h('li', null, 'クリーンなメスは代表の1体だけ登録すれば十分です。頭数は ④ で入力します。'),
    ),
  ];
}

function statTile(label, value, sub) {
  return h('div', { class: 'stat-tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value' }, value), sub ? h('div', { class: 'tile-sub' }, sub) : null);
}

function allStatsTable(row, stat) {
  return h(
    'div',
    { class: 'table-wrap all-stats' },
    h(
      'table',
      null,
      h('thead', null, h('tr', null, h('th', null, 'ステータス'), h('th', { class: 'num' }, '野生'), h('th', { class: 'num' }, '変異'), h('th', { class: 'num' }, '合計'), h('th', { class: 'num' }, '最終見込み'))),
      h(
        'tbody',
        null,
        row.all.map((v) =>
          h(
            'tr',
            { class: v.stat === stat ? 'current-row' : null },
            h('td', null, statName(v.stat)),
            h('td', { class: 'num' }, String(v.wild)),
            h('td', { class: 'num' }, `${v.mutations}回`, h('span', { class: 'cell-sub' }, `レベル ${v.level}`)),
            h('td', { class: 'num' }, String(v.total)),
            h('td', { class: 'num' }, String(v.final)),
          ),
        ),
      ),
    ),
  );
}

function parentCard(app, a, row, stat) {
  const isMale = row.c.sex === 'male';
  const isCalc = a.calcMale === row;
  const pctDone = row.progress * 100;
  const issues = row.issues
    .filter((i) => i.kind === 'female-differs' && a.rep)
    .map((i) => h('p', { class: 'small pc-issue' }, `メス代表「${creatureName(a.rep.c)}」と違う値：${diffText(i.diffs, row, a.rep)}`));

  let button = null;
  if (isMale && a.males.length > 1) {
    button = isCalc
      ? h('button', { type: 'button', class: 'button button-small', disabled: true }, 'このオスで計算しています')
      : h(
          'button',
          {
            type: 'button',
            class: 'button button-secondary button-small',
            onclick: () => {
              app.updateSettings((_, s) => {
                s.mutation.calcMale[stat] = row.c.guid;
              });
              app.render();
            },
          },
          'このオスで計算する',
        );
  }

  return h(
    'article',
    { class: `card parent-card${isCalc ? ' is-calc' : ''}`, 'aria-label': creatureName(row.c) },
    h('div', { class: 'pc-head' }, h('h3', null, creatureName(row.c)), sexLabel(row.c.sex)),
    row.badges.length ? h('div', { class: 'badges pc-badges' }, roleBadges(row)) : null,
    h('p', { class: 'pc-stat-name' }, statName(stat)),
    h(
      'div',
      { class: 'stat-tiles' },
      statTile('野生のポイント（個体値）', String(row.wild)),
      statTile('変異', `${row.mutations}回`, `変異レベル ${row.level}`),
      statTile('いまの合計', String(row.total), '野生＋変異'),
      statTile('最終到達見込み', String(row.final), `野生＋${MAX_MUTATED_LEVEL}`),
    ),
    h(
      'div',
      { class: 'pc-progress' },
      h('div', { class: 'small' }, '進み具合 ', h('strong', null, `${row.mutations} / ${MAX_MUTATIONS}回`), `（${pctDone.toFixed(0)}%）`),
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': `${statName(stat)}の変異の進み具合`, 'aria-valuemin': '0', 'aria-valuemax': String(MAX_MUTATIONS), 'aria-valuenow': String(row.mutations) }, h('span', { style: { width: `${pctDone}%` } })),
    ),
    h('p', { class: 'small pc-counter' }, 'カウンター合計 ', h('strong', null, formatInt(row.counter)), `（母系 ${formatInt(row.c.mutMat)}・父系 ${formatInt(row.c.mutPat)}） `, counterBadge(row.counter)),
    row.levelUnknown ? h('p', { class: 'small pc-issue' }, '変異レベルが記録されていません（0として表示しています）。一覧の「補正」で直せます。') : null,
    issues,
    showAllStats ? allStatsTable(row, stat) : null,
    button ? h('div', { class: 'button-row mt' }, button) : null,
  );
}

function renderParents(app, a, stat) {
  const children = [];
  const settingsLink = h('a', { href: '#settings' }, '「設定」タブ');
  const wrap = (...kids) =>
    panel(
      {
        id: 'mut-parents',
        no: 2,
        title: '厳選済みの親（目印の付いた個体）',
        fold: true,
        defaultOpen: true,
        help: [
          h('p', null, `名前の先頭に目印「${a.marker || '（なし）'}」が付いた個体を、厳選済みの親として表示します（全角・半角の違いは区別しません）。`),
          h('p', null, '目印は', settingsLink, 'で変えられます。オスが複数いるときは、計算に使うオスをカードの「このオスで計算する」で選びます（ステータスごとに保存）。'),
        ],
      },
      ...kids,
    );

  if (!a.marker) {
    return wrap(notice('warn', '目印が空になっています', h('p', null, '厳選済みの親を見分けられません。', settingsLink, 'で目印を入力してください（初期値は「親_」）。')));
  }

  const total = a.males.length + a.females.length;
  if (total === 0 && a.unusable.length === 0) {
    return wrap(
      notice('info', `目印「${a.marker}」の付いた個体がまだいません`, h('p', null, 'ASB には「積み上げ用オス」と「クリーンなメスの代表1体」だけを登録します。')),
      ...markerGuide(a.marker),
      warnLine('目印はゲーム内で付けてください（ASB で変えても、取り込み時に上書きされます）'),
    );
  }

  children.push(
    h(
      'div',
      { class: 'button-row' },
      h(
        'button',
        {
          type: 'button',
          class: 'button button-secondary button-small',
          'aria-expanded': showAllStats ? 'true' : 'false',
          onclick: () => {
            showAllStats = !showAllStats;
            app.render();
          },
        },
        showAllStats ? '全ステータスを閉じる' : '全ステータスを表示',
      ),
    ),
  );

  if (!a.males.length) {
    children.push(notice('warn', null, h('p', null, `目印の付いたオスがいません。積み上げ用オスの名前に「${a.marker}」を付けて、ASB に取り込んでください。`)));
  } else if (a.calcReason === 'choose') {
    children.push(notice('info', '計算に使うオスを選んでください', h('p', null, `目印の付いたオスが ${a.males.length}体います。使うオスのカードで「このオスで計算する」を押してください。`)));
  }
  if (!a.females.length) {
    children.push(notice('warn', null, h('p', null, `目印の付いたメスがいません。クリーンなメスの代表1体の名前に「${a.marker}」を付けて、ASB に取り込んでください。`)));
  }

  if (a.males.length) {
    children.push(h('h3', { class: 'mt' }, `オス（${a.males.length}体）`), h('div', { class: 'parent-cards' }, a.males.map((r) => parentCard(app, a, r, stat))));
  }
  if (a.females.length) {
    children.push(h('h3', { class: 'mt' }, `メス（${a.females.length}体）`), h('div', { class: 'parent-cards' }, a.females.map((r) => parentCard(app, a, r, stat))));
  }

  if (a.unusable.length) {
    children.push(
      notice(
        'warn',
        '目印が付いていても、計算に使わない個体',
        h(
          'ul',
          null,
          a.unusable.map((c) => {
            const why = c.status === 'dead' ? '死亡' : c.neutered ? '去勢済み' : c.sex !== 'male' && c.sex !== 'female' ? '性別が不明' : '交配に使えない';
            return h('li', null, `${creatureName(c)}（${why}）`);
          }),
        ),
      ),
    );
  }

  children.push(
    warnLine('目印はゲーム内で付けてください（ASB で変えても、取り込み時に上書きされます）'),
    fold('mut-marker-guide', '目印の付け方と、ASB への登録のしかた', false, ...markerGuide(a.marker)),
  );
  return wrap(...children);
}

// ---------- ③ 準備状況 ----------

function check(ok, label) {
  return h('li', null, h('span', { class: ok ? 'check-ok' : 'check-ng', 'aria-hidden': 'true' }, ok ? '✓ ' : '△ '), h('span', { class: 'visually-hidden' }, ok ? 'OK：' : '要確認：'), label);
}

function renderReadiness(a, stat) {
  const m = a.calcMale;
  const r = a.readiness;
  const wrap = (...kids) =>
    panel(
      {
        id: 'mut-ready',
        no: 3,
        title: '準備状況',
        help: [
          h('p', null, '積み上げを始める前に、次の2つがそろっているかを確かめます。'),
          h(
            'ul',
            null,
            h('li', null, `メス代表の${statName(stat)}の個体値（野生のポイント）が、積み上げ用オスと同じ。`),
            h('li', null, 'メス代表の変異カウンターの合計が0（クリーンなメス）。'),
          ),
          h('p', null, 'メス代表の値を、クリーンなメス全員の値として計算に使います。目印の付いたメスが複数いるときは、値がそろっているかも確かめます。'),
        ],
      },
      ...kids,
    );
  if (!m) {
    return wrap(h('p', null, a.calcReason === 'choose' ? '②で計算に使うオスを選ぶと、ここで確かめます。' : '目印の付いたオスを ASB に登録すると、ここで確かめます。'));
  }
  const rep = a.rep;
  const parts = [];
  parts.push(
    h(
      'ul',
      { class: 'check-list' },
      check(true, `積み上げ用オス：${creatureName(m.c)}`),
      check(!!rep, rep ? `メス代表：${creatureName(rep.c)}` : 'メス代表：目印の付いたメスがいません'),
      rep ? check(r.wildOk, `${statName(stat)}の個体値（オス ${m.wild} ／ メス ${rep.wild}）`) : null,
      rep ? check(r.counterOk, `メスのカウンター合計 ${formatInt(rep.counter)}（0 が条件）`) : null,
    ),
  );

  if (m.level >= MAX_MUTATED_LEVEL) {
    parts.push(notice('ok', `${statName(stat)}は完成しています（変異127回）`, h('p', null, 'このステータスの積み上げはここで止めます。')));
  } else if (r.ready) {
    parts.push(notice('ok', '準備完了：積み上げを始められます', null));
  } else {
    const items = [];
    if (!rep) items.push(h('li', null, 'メス代表（目印の付いたクリーンなメス）が登録されていません。'));
    if (rep && !r.wildOk) items.push(h('li', null, `${statName(stat)}の個体値が、オス（${m.wild}）とメス代表（${rep.wild}）で違います。`));
    if (rep && !r.counterOk) items.push(h('li', null, `メス代表「${creatureName(rep.c)}」のカウンター合計が0ではありません（${formatInt(rep.counter)}）。`));
    parts.push(notice('warn', '準備がまだ整っていません', h('ul', null, items)));
  }

  const otherWild = r.wildMismatch.filter((x) => x !== rep);
  const otherCounter = r.counterNotZero.filter((x) => x !== rep);
  if (otherWild.length || otherCounter.length || r.differing.length) {
    const items = [];
    for (const d of r.differing) items.push(h('li', null, `${creatureName(d.row.c)}：${diffText(d.diffs, d.row, rep)}が、メス代表と違います。`));
    for (const x of otherWild) if (!r.differing.some((d) => d.row === x)) items.push(h('li', null, `${creatureName(x.c)}：${statName(stat)}の個体値がオスと違います（${x.wild}）。`));
    for (const x of otherCounter) if (!r.differing.some((d) => d.row === x)) items.push(h('li', null, `${creatureName(x.c)}：カウンター合計が0ではありません（${formatInt(x.counter)}）。`));
    parts.push(notice('warn', '目印の付いたメスどうしで、値がそろっていません', h('ul', null, items)));
  }
  return wrap(...parts);
}

// ---------- ④ メスの頭数と確率 ----------

const STATE_HELP = {
  under: '20未満：両親とも変異の出どころになれるので、いちばん変異が出やすい状態です。',
  over: '20以上：オスからは変異が起きないため、メスが出どころに選ばれたときだけ変異します（確率が下がります）。',
  of: 'OF済み：「20未満」と同じ扱いなので、変異が出やすい状態です。',
};

function renderOdds(ctx) {
  const { app, a } = ctx;
  const sp = app.species;
  const saved = app.speciesSettings.mutation.femaleCount;
  const hours = hoursPerMatingCycle(sp, app.lib.serverMultipliers);
  const input = h('input', {
    type: 'number',
    id: 'female-count',
    min: '1',
    max: '9999',
    step: '1',
    inputmode: 'numeric',
    class: 'count-input',
    value: saved != null ? String(saved) : '',
    'aria-describedby': 'female-count-hint',
    oninput: (e) => {
      const raw = e.target.value.trim();
      const n = raw === '' ? null : Number(raw);
      const valid = n != null && Number.isInteger(n) && n >= 1 && n <= 9999;
      app.updateSettings((_, s) => {
        s.mutation.femaleCount = valid ? n : null;
      });
      const box = document.getElementById('odds-result');
      if (box) box.replaceWith(oddsResult(ctx, raw !== '' && !valid));
      refreshSummary(ctx);
    },
  });
  return panel(
    {
      id: 'mut-odds',
      no: 4,
      title: 'クリーンなメスの頭数と確率',
      help: [
        h('p', null, '積み上げ用オスと交配させる、クリーンなメス（メス代表と同じ値のメス）の頭数を入れます。メス代表も1体として数えます。入れた数はこのブラウザに保存され、すぐに計算し直します。'),
        h('p', null, 'メスの頭数を増やしても1体あたりの確率は変わりませんが、1回の交配で抽選できる回数が増えるため、変異個体が産まれるまでの期間が短くなります'),
        h('p', null, 'オスのカウンターの状態による違い：'),
        h('ul', null, h('li', null, STATE_HELP.under), h('li', null, STATE_HELP.over), h('li', null, STATE_HELP.of)),
        h('p', null, '計算の前提：'),
        h(
          'ul',
          null,
          h('li', null, `変異の抽選は子1体につき${MUTATION_ROLLS}回、1回${pct(MUTATION_CHANCE_PER_ROLL, 1)}。出どころに選ばれた親のカウンター合計が20未満（マイナスを含む）のときだけ変異します。`),
          h('li', null, `変異するステータスは、${sp.mutableStats.map(statName).join('・')} の${sp.mutableStats.length}種類から均等に選ばれます（移動速度は含めません）。`),
          h('li', null, '出どころの親は、そのステータスが強い方（野生＋変異）が55%、弱い方が45%。同じ強さなら半々として計算しています。'),
          h('li', null, '子は55%で「高い方の野生と高い方の変異」、45%で「低い方どうし」を受け継ぎます。使える子は、オスの変異を受け継ぎ（55%）、しかも選んだステータスに変異が乗ったオスの子（50%）です。'),
          h('li', null, 'メスの頭数を n、1体あたりの確率を p として、1回の交配で1体以上出る確率を「1 −（1 − p）の n 乗」で計算しています。'),
          hours
            ? h('li', null, `日数は、メスが次に交配できるまでの間隔（平均 約${Math.round(hours)}時間${app.lib.serverMultipliers?.matingInterval ? `、交配間隔の倍率 ×${app.lib.serverMultipliers.matingInterval}` : ''}）で数えた目安です。`)
            : null,
        ),
      ],
    },
    h('div', { class: 'count-row' }, h('label', { for: 'female-count' }, 'クリーンなメスの頭数'), input, h('span', null, '体'), h('span', { id: 'female-count-hint', class: 'small muted' }, 'メス代表も含めた数')),
    oddsResult(ctx, false),
    a.rep ? null : noteLine('メス代表がいないため、オスと同じ個体値・変異なし・カウンター0のメスとして計算しています。'),
    noteLine('確率は wiki の仕組みをもとにした目安です'),
  );
}

function pctDiff(now, base) {
  const d = (now - base) * 100;
  return `+${d >= 1 ? d.toFixed(1) : d.toFixed(2)}ポイント`;
}

function oddsResult(ctx, invalid) {
  const { app, a, stat } = ctx;
  const wrap = (...children) => h('div', { id: 'odds-result', 'aria-live': 'polite' }, ...children);
  const m = a.calcMale;
  const n = app.speciesSettings.mutation.femaleCount;
  if (invalid) return wrap(notice('warn', null, h('p', null, 'クリーンなメスの頭数は、1以上の整数で入力してください。')));
  if (n == null) return wrap(notice('info', null, h('p', { class: 'strong-line' }, 'クリーンなメスの頭数を入力してください')));
  if (!m) return wrap(h('p', null, a.calcReason === 'choose' ? '②で計算に使うオスを選ぶと、確率を計算します。' : '目印の付いたオスを ASB に登録すると、確率を計算します。'));
  if (m.level >= MAX_MUTATED_LEVEL) return wrap(notice('ok', null, h('p', null, `${statName(stat)}はもう完成しています（変異127回）。`)));

  const sp = app.species;
  const female = a.rep ? a.rep.c : assumedFemale(m.c);
  const odds = mutationOdds({ stats: sp.mutableStats, stat, male: m.c, female });
  const rows = matingTable(odds, n);
  const now = rows[0];
  const name = statName(stat);
  const hours = hoursPerMatingCycle(sp, app.lib.serverMultipliers);
  const daysText = (matings) => (hours && Number.isFinite(matings) ? `約${round1((matings * hours) / 24)}日` : null);

  const parts = [];
  parts.push(h('p', { class: 'state-line' }, 'オスのカウンター：', h('strong', null, COUNTER_STATE_LABELS[odds.state]), `（合計 ${formatInt(m.counter)}）`));

  const perChild = h(
    'div',
    { class: 'card' },
    h('h3', null, '子1体あたり'),
    h(
      'dl',
      { class: 'kv odds-kv' },
      h('dt', null, 'どこかのステータスに変異'),
      h('dd', null, pct(odds.pAny)),
      h('dt', null, `${name}に変異`),
      h('dd', null, pct(odds.pStat)),
      h('dt', null, '使える子'),
      h('dd', null, pct(odds.pUsable), h('span', { class: 'cell-sub' }, `受け継ぐ ${pct(odds.pKeep, 0)} × ${name}に変異 ${pct(odds.pStat)} × オス ${pct(odds.pMale, 0)}`)),
    ),
  );

  const perMatingCard = h(
    'div',
    { class: 'card' },
    h('h3', null, `1回の交配で（メス ${n}体と1回ずつ）`),
    h('div', { class: 'prob-big' }, pct(now.pUsable)),
    h('p', { class: 'sub' }, '使える子が1体以上生まれる確率'),
    h(
      'dl',
      { class: 'kv odds-kv' },
      h('dt', null, `${name}に変異が出る子が1体以上`),
      h('dd', null, pct(now.pStat)),
      h('dt', null, '50%の確率で出るまで'),
      h('dd', null, `交配 ${formatInt(now.matings50)}回`, daysText(now.matings50) ? h('span', { class: 'cell-sub' }, daysText(now.matings50)) : null),
      h('dt', null, '90%の確率で出るまで'),
      h('dd', null, `交配 ${formatInt(now.matings90)}回`, daysText(now.matings90) ? h('span', { class: 'cell-sub' }, daysText(now.matings90)) : null),
    ),
  );

  parts.push(h('div', { class: 'grid-2' }, perChild, perMatingCard));

  // メスを増やした場合
  parts.push(
    fold(
      'mut-odds-compare',
      'あと何体増やすと、確率がどれだけ上がるか',
      false,
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'compare-table' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', null, 'メスの頭数'),
              h('th', { class: 'num' }, `1回の交配で${name}に変異が出る`),
              h('th', { class: 'num' }, '1回の交配で使える子が出る'),
              h('th', { class: 'num' }, '50%で出るまで'),
              h('th', { class: 'num' }, '90%で出るまで'),
            ),
          ),
          h(
            'tbody',
            null,
            rows.map((r) =>
              h(
                'tr',
                { class: r.added === 0 ? 'current-row' : null },
                h('td', null, r.added === 0 ? `今の頭数（${r.females}体）` : `あと${r.added}体増やす（${r.females}体）`),
                h('td', { class: 'num' }, pct(r.pStat), r.added ? h('span', { class: 'cell-sub' }, pctDiff(r.pStat, now.pStat)) : null),
                h('td', { class: 'num' }, pct(r.pUsable), r.added ? h('span', { class: 'cell-sub' }, pctDiff(r.pUsable, now.pUsable)) : null),
                h('td', { class: 'num' }, `${formatInt(r.matings50)}回`),
                h('td', { class: 'num' }, `${formatInt(r.matings90)}回`),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  // オスのカウンターの状態ごとの違い (参考)
  const ref = [
    ['under', 0],
    ['over', COUNTER_LIMIT],
    ['of', -1],
  ].map(([state, counter]) => {
    const o = mutationOdds({ stats: sp.mutableStats, stat, male: m.c, female, maleCounter: counter });
    return { state, o, mating: matingTable(o, n, [])[0] };
  });
  parts.push(
    fold(
      'mut-odds-ref',
      'オスのカウンターの状態ごとの違い',
      false,
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          null,
          h('thead', null, h('tr', null, h('th', null, 'オスのカウンター'), h('th', { class: 'num' }, `子1体で${name}に変異`), h('th', { class: 'num' }, '子1体で使える子'), h('th', { class: 'num' }, `1回の交配（${n}体）で使える子`))),
          h(
            'tbody',
            null,
            ref.map((x) =>
              h(
                'tr',
                { class: x.state === odds.state ? 'current-row' : null },
                h('td', null, COUNTER_STATE_LABELS[x.state], x.state === odds.state ? h('span', { class: 'cell-sub' }, 'いまの状態') : null),
                h('td', { class: 'num' }, pct(x.o.pStat)),
                h('td', { class: 'num' }, pct(x.o.pUsable)),
                h('td', { class: 'num' }, pct(x.mating.pUsable)),
              ),
            ),
          ),
        ),
      ),
      h('p', { class: 'small muted' }, '20以上になったら、OF済みの個体へ積み上げを移すと確率が元に戻ります（⑥・⑦）。'),
    ),
  );
  return wrap(...parts);
}

// ---------- ⑤ 使える子の見分け方 ----------

function renderJudge(a, stat) {
  const m = a.calcMale;
  const name = statName(stat);
  const parts = [];
  if (m) {
    parts.push(
      notice(
        'ok',
        null,
        h('p', { class: 'judge-rule' }, `子の${name}が `, h('strong', null, String(m.total + 2)), ' なら使える子'),
        h('p', { class: 'small' }, `積み上げ用オス「${creatureName(m.c)}」の${name}は ${m.total}（野生 ${m.wild}＋変異 ${m.level}）。これより2多い子を探します。`),
      ),
      warnLine('比べるのは、自分でポイントを振る前の数です'),
    );
  } else {
    parts.push(h('p', null, `計算に使うオスが決まると、子の${name}がいくつなら使える子かを表示します。`));
  }

  // ASB に登録されている子
  if (a.children.length) {
    const mutated = a.children.filter((r) => r.mutated);
    parts.push(h('h3', { class: 'mt' }, 'ASB に登録されている子'));
    if (mutated.length) {
      parts.push(
        h(
          'ul',
          { class: 'child-list' },
          mutated.map((r) =>
            h(
              'li',
              null,
              badge('変異あり', 'pending'),
              ' ',
              h('strong', null, creatureName(r.c)),
              '（',
              sexLabel(r.c.sex),
              `）${name}の変異レベル ${r.level}（親より +${r.level - r.parentLevel}）`,
              h('span', { class: 'cell-sub' }, r.c.sex === 'male' ? '新しい積み上げ用オスの候補。目印を付けて取り込み直します。' : r.c.sex === 'female' ? 'クリーンなオスと掛けて、オスへ移します。' : ''),
            ),
          ),
        ),
      );
    } else {
      parts.push(h('p', null, `目印の付いた親の子 ${a.children.length}体には、${name}の変異は見つかりませんでした。`));
    }
  }
  return panel(
    {
      id: 'mut-judge',
      no: 5,
      title: '使える子の見分け方',
      help: [
        h('p', null, 'ゲーム内で、生まれた子のステータス画面で確かめます。'),
        h(
          'ul',
          null,
          h('li', null, '積み上げ用オスに自分でポイントを振っている場合は、振った分を除いた数（野生＋変異）と比べます。'),
          h('li', null, `${name}が同じなら、変異が出なかったか、ほかのステータスに変異が出た子です。少ないなら、メス側の値を受け継いだ子です。`),
          h('li', null, '目印の付いた親の子を ASB に登録すると、変異があるかをここで自動で確かめます（登録しなくても、上の数で判断できます）。'),
        ),
        h('p', null, '使える子が生まれたら：'),
        h(
          'ul',
          null,
          h('li', null, h('strong', null, 'オスなら：'), '新しい積み上げ用オスです。名前の先頭に目印を付けてエクスポートし、ASB に取り込みます。前のオスは目印を外して取り込み直すと見分けやすくなります。'),
          h('li', null, h('strong', null, 'メスなら：'), `カウンター0のクリーンなオス（個体値がそろったオス）と掛けて、変異を受け継いだオスの子を作ります（卵1個あたり約${pct(TRANSFER_CHANCE, 1)}）。`),
          h('li', null, '変異が起きると、色もどこか1部位がランダムに変わります。色が親と違っていても異常ではありません。'),
        ),
      ],
    },
    ...parts,
  );
}

// ---------- ⑥ 全体の道のり ----------

function hasOfCreature(a, creatures) {
  return creatures.some((c) => !c.placeholder && isBreedable(c) && counterTotal(c) < 0 && c !== a.calcMale?.c);
}

function renderStages(app, a, creatures) {
  const stageId = currentStage(a, hasOfCreature(a, creatures));
  const stages = stageList(stageId);
  const stateLabel = { done: ['済み', 'clean'], current: ['いまここ', 'pending'], todo: ['これから', 'muted'], parallel: ['並行して始められます', 'ok'] };
  const m = a.calcMale;
  return panel(
    {
      id: 'mut-stages',
      no: 6,
      title: '全体の道のり',
      fold: true,
      defaultOpen: false,
      help: [
        h('p', null, `最終目標は、選んだステータスの変異127回（変異レベル${MAX_MUTATED_LEVEL}）です。`),
        h('p', null, '「いまここ」は、計算に使うオスの状態（変異の回数とカウンター）から判断しています。要約の「次にやること」も、これに合わせて表示します。'),
      ],
    },
    h(
      'ol',
      { class: 'stage-list' },
      stages.map((s, i) => {
        const [label, kind] = stateLabel[s.state];
        let extra = null;
        if (s.id === 'stack' && s.state === 'current' && m) {
          extra = h('p', { class: 'stage-extra' }, `${creatureName(m.c)} のカウンター合計：${m.counter}（20まで、あと約${COUNTER_LIMIT - m.counter}回の積み上げ）。OF 用の系統づくりを今のうちに並行して始めると、あとが楽です。`);
        }
        if (s.id === 'of-grow' && s.state === 'current') {
          extra = h('p', { class: 'stage-extra' }, '⑦で、OF までの世代数を計算できます。仲間がOF済みの個体を持っていれば、それと掛けるだけで不要です。');
        }
        if (s.id === 'of-transfer' && s.state === 'current') {
          extra = h('p', { class: 'stage-extra' }, `積み上げ用オス × OF済みのメスで、変異を受け継いだオスの子を作ります（卵1個あたり約${pct(TRANSFER_CHANCE, 1)}）。OF済みのオスしかいない場合は、先にそのオスとクリーンなメスでOF済みのメスを作ります。`);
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

// ---------- ⑦ オーバーフロー ----------

function renderOverflow(app, a, creatures) {
  const sp = app.species;
  const days = daysPerGeneration(sp, app.lib.serverMultipliers);
  const sm = app.lib.serverMultipliers ?? {};
  const multText = sm.eggHatchSpeed || sm.babyMatureSpeed ? `このファイルのサーバー倍率（孵化 ×${sm.eggHatchSpeed ?? 1}、成長 ×${sm.babyMatureSpeed ?? 1}）で計算` : 'サーバー倍率が分からないため、1倍として計算';
  const breedable = creatures.filter((c) => !c.placeholder && isBreedable(c));
  const ofCreatures = breedable.filter((c) => counterTotal(c) < 0);
  const biggest = (sex) =>
    breedable
      .filter((c) => c.sex === sex && counterTotal(c) > 0)
      .sort((x, y) => counterTotal(y) - counterTotal(x))[0] ?? null;
  const gm = biggest('male');
  const gf = biggest('female');
  const m = a.calcMale;

  const parts = [];
  if (m && m.counter < 0) {
    parts.push(notice('ok', null, h('p', null, `積み上げ用オス「${creatureName(m.c)}」はOF済みです（カウンター合計 ${formatInt(m.counter)}）。相手はカウンター0のクリーンなメスにします。`)));
  } else if (m && m.counter >= COUNTER_LIMIT) {
    parts.push(notice('warn', null, h('p', null, `積み上げ用オス「${creatureName(m.c)}」のカウンター合計は ${formatInt(m.counter)}（20以上）です。OF済みの個体へ積み上げを移すと、変異の出やすさが元に戻ります。`)));
  }

  // 計算機
  const s = app.speciesSettings.mutation;
  const result = h('div', { id: 'of-result', 'aria-live': 'polite' });
  const fill = () => {
    result.replaceChildren(...ofResult(s.ofMaleCounter, s.ofFemaleCounter, days, multText));
  };
  const numInput = (id, key) =>
    h('input', {
      type: 'number',
      id,
      min: '0',
      max: '2147483647',
      step: '1',
      inputmode: 'numeric',
      class: 'count-input wide',
      value: s[key] != null ? String(s[key]) : '',
      oninput: (e) => {
        const raw = e.target.value.trim();
        const n = raw === '' ? null : Number(raw);
        app.updateSettings((_, st) => {
          st.mutation[key] = n != null && Number.isInteger(n) && n >= 0 ? n : null;
        });
        fill();
      },
    });
  fill();
  parts.push(
    h('h3', { class: 'mt' }, 'OF までの世代数'),
    h(
      'div',
      { class: 'form-grid of-form' },
      h('label', { for: 'of-male' }, 'オスのカウンター合計'),
      numInput('of-male', 'ofMaleCounter'),
      h('label', { for: 'of-female' }, 'メスのカウンター合計'),
      numInput('of-female', 'ofFemaleCounter'),
    ),
    gm || gf
      ? h(
          'p',
          { class: 'small muted' },
          `ASB でカウンター合計がいちばん大きいのは、オス ${gm ? `「${creatureName(gm)}」（${formatInt(counterTotal(gm))}）` : 'なし'}、メス ${gf ? `「${creatureName(gf)}」（${formatInt(counterTotal(gf))}）` : 'なし'}。 `,
          h(
            'button',
            {
              type: 'button',
              class: 'button button-secondary button-small',
              onclick: () => {
                app.updateSettings((_, st) => {
                  st.mutation.ofMaleCounter = gm ? counterTotal(gm) : 0;
                  st.mutation.ofFemaleCounter = gf ? counterTotal(gf) : 0;
                });
                app.render();
              },
            },
            'この値を入れる',
          ),
        )
      : null,
    result,
  );

  if (ofCreatures.length) {
    parts.push(
      notice(
        'ok',
        'ASB に登録されているOF済みの個体',
        h('ul', null, ofCreatures.map((c) => h('li', null, `${creatureName(c)}（${c.sex === 'male' ? 'オス' : 'メス'}）カウンター合計 ${formatInt(counterTotal(c))}`))),
        h('p', null, 'この個体と掛けた子は、相手のカウンターが大きすぎなければOF済み（マイナス）のままです。'),
      ),
    );
  }

  parts.push(warnLine('OF済みどうしは掛けないでください（子のカウンターがプラスに戻ります）'));

  return panel(
    {
      id: 'mut-overflow',
      no: 7,
      title: 'オーバーフロー（OF）の計算',
      fold: true,
      defaultOpen: false,
      help: [
        h('p', null, '変異カウンターは、子に「父の合計」「母の合計」がそのまま引き継がれます。カウンターの大きい個体どうし（きょうだいなど）を掛け続けると、世代ごとにほぼ2倍に増えます。2,147,483,647 を超えるとマイナスに反転し（オーバーフロー）、「20未満」扱いになって再び変異の出どころになれます。'),
        h('p', null, '入力するのは、OF用の系統で最初に掛け合わせるオスとメスのカウンター合計（母系＋父系）です。ゲーム内の個体の情報や ASB で確認できます。入れた数はこのブラウザに保存されます。'),
        h('p', null, 'OF用の系統の進め方：'),
        h(
          'ol',
          null,
          h('li', null, 'カウンターの大きいオス × カウンターの大きいメスを掛けて、オスとメスの子を1体ずつ以上作ります（卵3個ほどで両方そろうことが多いです）。'),
          h('li', null, '生まれたきょうだい（オス×メス）を大人まで育てて掛け、また子のオスとメスを1体ずつ作ります。これを繰り返すと、カウンターが毎世代ほぼ2倍になります。'),
          h('li', null, '子のカウンターがマイナスになったら完成です。積み上げ用オスと掛けて、変異の積み上げとマイナスのカウンターを両方持つオスを作ります。'),
          h('li', null, 'この系統は選んだステータスと関係ないので、変異の積み上げと同時に進められます。仲間がOF済みの個体を持っていれば、それと掛けるだけで不要です。'),
        ),
        h('p', null, 'OF済みどうしを掛けると、マイナスどうしを足して再び反転し、子のカウンターがプラスの大きな数に戻ります（wiki にも記載があります）。OF済みの個体の相手は、カウンターが0以上の個体にします。'),
      ],
    },
    ...parts,
  );
}

function ofResult(male, female, days, multText) {
  if (male == null || female == null) return [h('p', { class: 'muted' }, '2つとも入力すると、反転までの世代数を表示します。')];
  const plan = overflowPlan(male, female);
  if (!plan) return [h('p', null, 'マイナスの値は入力できません。')];
  if (plan.sum === 0) {
    return [notice('info', null, h('p', null, `2体ともカウンター0です。まず変異が入った子（カウンター1以上）をオス・メス1体ずつ作ると、そこから約${overflowPlan(1, 1).generations}世代で反転します。`))];
  }
  return [
    h(
      'dl',
      { class: 'kv' },
      h('dt', null, '最初の子のカウンター'),
      h('dd', null, `${formatInt(plan.sum)}${plan.firstCrossOverflows ? ` → 反転して ${formatInt(plan.childCounter)}` : ''}`),
      h('dt', null, '反転するまで'),
      h('dd', null, plan.firstCrossOverflows ? 'この2体を掛けた子で反転します（1世代）' : `あと約${plan.generations}世代`),
      days ? [h('dt', null, 'かかる日数の目安'), h('dd', null, `1世代あたり約${round1(days)}日 → 合計 約${round1(days * plan.generations)}日（${multText}）`)] : null,
    ),
  ];
}

// ---------- ⑧ 一覧 ----------

// 名前の横に出す状態（ふつうの「生存」は出さない）
function statusNote(c) {
  if (c.neutered) return '去勢済み';
  if (c.status === 'available') return null;
  return STATUS_LABELS[c.status] ?? null;
}

function rowsTable(app, rows, stat, kind) {
  const statTitle = statName(stat);
  return h(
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
          h('th', { class: 'num' }, `${statTitle}の個体値`),
          h('th', { class: 'num' }, `${statTitle}の変異`),
          h('th', { class: 'num' }, '母系'),
          h('th', { class: 'num' }, '父系'),
          h('th', { class: 'num' }, '合計'),
          h('th', null, '判定'),
          kind !== 'other' ? h('th', null, 'メモ') : null,
          h('th', null, h('span', { class: 'visually-hidden' }, '補正')),
        ),
      ),
      h(
        'tbody',
        null,
        rows.map((r) =>
          h(
            'tr',
            { class: isBreedable(r.c) ? null : 'row-muted' },
            h(
              'td',
              { class: 'name-cell' },
              creatureName(r.c),
              statusNote(r.c) ? h('span', null, ' ', badge(statusNote(r.c), 'muted')) : null,
              r.c.overridden ? h('span', null, ' ', badge('補正あり', 'muted')) : null,
            ),
            h('td', null, sexLabel(r.c.sex)),
            h('td', { class: 'num' }, String(r.wild)),
            h(
              'td',
              { class: 'num' },
              r.levelUnknown ? h('span', { class: 'muted', title: '変異レベルが記録されていません' }, '不明') : [h('strong', null, `${r.mutations}回`), h('span', { class: 'cell-sub' }, `レベル ${r.level}`)],
            ),
            h('td', { class: 'num counter-cell' }, formatInt(r.c.mutMat)),
            h('td', { class: 'num counter-cell' }, formatInt(r.c.mutPat)),
            h('td', { class: 'num counter-cell' }, h('strong', null, formatInt(r.counter))),
            h('td', null, counterBadge(r.counter)),
            kind === 'parent' ? h('td', { class: 'roles-cell' }, h('div', { class: 'badges' }, roleBadges(r))) : null,
            kind === 'child' ? h('td', { class: 'roles-cell' }, r.mutated ? badge('変異あり', 'pending', `親（変異レベル ${r.parentLevel}）より高い`) : h('span', { class: 'muted small' }, '—')) : null,
            h('td', null, h('button', { type: 'button', class: 'button button-secondary button-small', onclick: () => app.openOverride(r.c), 'aria-label': `${creatureName(r.c)}を補正` }, '補正')),
          ),
        ),
      ),
    ),
  );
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
  const pass = (r) => (showUnbreedable || isBreedable(r.c)) && (tableFilter === 'all' || r.c.sex === tableFilter);
  const byLevel = (x, y) => y.level - x.level || x.counter - y.counter || x.c.name.localeCompare(y.c.name, 'ja', { numeric: true });

  const parents = a.markedRows.filter(pass);
  const children = a.children.filter(pass);
  const others = a.others.filter(pass).sort(byLevel);
  const hidden = [...a.markedRows, ...a.children, ...a.others].filter((r) => !isBreedable(r.c)).length;

  const group = (title, rows, kind, help) => [
    h('h3', { class: 'mt' }, `${title}（${rows.length}体）`),
    help ? h('p', { class: 'small muted' }, help) : null,
    rows.length ? rowsTable(app, rows, stat, kind) : h('p', { class: 'small muted' }, '該当する個体はいません。'),
  ];

  return panel(
    {
      id: 'mut-table',
      no: 8,
      title: '手持ちの一覧',
      fold: true,
      defaultOpen: false,
      help: [
        h('p', null, '変異回数 ＝ 変異レベル ÷ 2。カウンターは「母系」「父系」とその合計です。合計が20未満（マイナスを含む）なら、変異の出どころになれます。'),
        h('p', null, `子の一覧では、${statName(stat)}の変異レベルが親より高い子に「変異あり」と表示します。`),
        h('p', null, '値が間違っているときは「補正」で直せます（ASB のファイルは変わりません）。'),
      ],
    },
    h(
      'div',
      { class: 'button-row', style: { marginBottom: '6px' } },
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
    ...group('親（目印の付いた個体）', parents, 'parent'),
    ...group('子（目印の付いた親から生まれた個体）', children, 'child'),
    fold(
      'mut-table-others',
      `そのほかの個体（${others.length}体）`,
      others.length > 0 && parents.length === 0,
      others.length ? rowsTable(app, others, stat, 'other') : h('p', { class: 'small muted' }, '該当する個体はいません。'),
    ),
  );
}

