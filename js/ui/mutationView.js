// 「変異ブリーディング」タブ
// ASB には「厳選済みの親」(名前の先頭に目印) だけを登録する前提で、選んだステータスの変異の積み上げを案内する。
import { h, section, notice, sexLabel, badge, creatureName } from './dom.js';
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
  COUNTER_STATE_LABELS,
  FEMALE_STEPS,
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
    h('h1', { class: 'page-title' }, '変異ブリーディング'),
    h(
      'p',
      { class: 'page-lead' },
      `選んだステータスの変異を、1ステータスあたり127回（変異レベル${MAX_MUTATED_LEVEL}）まで積み上げるための道のりを案内します。対象：${sp.nameJa}`,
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

  // ① ステータスを選ぶ
  const stat = sp.mutableStats.includes(app.speciesSettings.mutation.stat) ? app.speciesSettings.mutation.stat : null;
  frag.append(
    section(
      1,
      '変異させたいステータスを選ぶ',
      h('p', { class: 'section-help' }, '積み上げは1ステータスずつ進めるのが基本です（ステータスごとに別の系統で進め、最後に1体へまとめます）。移動速度は ASA ではレベルが入らないため、選べません。'),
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
    ),
  );

  if (stat == null) {
    frag.append(notice('info', '次にやること', h('p', null, '上から、変異させたいステータスを1つ選んでください。選ぶと、目印の付いた親の個体値・変異の数と、変異が出る確率が表示されます。')));
    return frag;
  }

  const a = analyzeParents({
    creatures,
    species: sp,
    stat,
    marker: app.settings.parentMarker,
    calcMaleGuid: app.speciesSettings.mutation.calcMale?.[stat] ?? null,
  });

  frag.append(renderParents(app, a, stat));
  frag.append(renderReadiness(a, stat));
  frag.append(renderOdds(app, a, stat));
  frag.append(renderJudge(a, stat));
  frag.append(renderStages(app, a, creatures));
  frag.append(renderOverflow(app, a, creatures));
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
      h('li', null, `ゲーム内で、積み上げ用のオスと、クリーンなメスの代表1体の名前の先頭に「${m}」を付けます（例：${m}ツミアゲ）。`),
      h('li', null, 'ゲーム内でその個体をエクスポートし、ASB に取り込みます（いつもの登録と同じ手順です）。'),
      h('li', null, 'ASB でライブラリファイルを保存すると、このアプリに反映されます（自動読み込みなら画面右上の「再読み込み」、そうでなければファイルを読み込み直します）。'),
    ),
    notice(
      'info',
      '覚えておくこと',
      h(
        'ul',
        null,
        h('li', null, '名前は ASB の中ではなく、ゲーム内で変えてください。ASB で変えても、次に取り込んだときにゲーム内の名前で上書きされます。'),
        h('li', null, 'ASB で、取り込むときに名前を自動で付ける設定（名前のパターン）を使っている場合は、取り込みのときに名前が変わることがあります。目印が消えていないか確かめてください。'),
        h('li', null, '積み上げ用オスを交代したら、新しいオスの名前にも目印を付けて、エクスポートと ASB への取り込みをやり直してください。前のオスは目印を外して取り込み直すと、見分けやすくなります。'),
        h('li', null, 'クリーンなメスは、代表の1体だけ登録すれば十分です。何体いるかは ④ で入力します。'),
      ),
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

  if (!a.marker) {
    return section(
      2,
      '厳選済みの親',
      notice('warn', '目印が空になっています', h('p', null, '目印が設定されていないため、厳選済みの親を見分けられません。', settingsLink, 'で目印を入力してください（初期値は「親_」）。')),
    );
  }

  children.push(h('p', { class: 'section-help' }, `名前の先頭に目印「${a.marker}」が付いた個体を、厳選済みの親として表示しています（全角・半角の違いは区別しません）。目印は`, settingsLink, 'で変えられます。'));

  const total = a.males.length + a.females.length;
  if (total === 0 && a.unusable.length === 0) {
    children.push(
      notice('info', `目印「${a.marker}」の付いた個体がまだいません`, h('p', null, 'ASB には、手持ちの全部ではなく「積み上げ用のオス」と「クリーンなメスの代表1体」だけを登録します。次の手順で登録してください。')),
      ...markerGuide(a.marker),
    );
    return section(2, '厳選済みの親（目印の付いた個体）', ...children);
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
    children.push(notice('warn', null, h('p', null, `目印の付いたオスがいません。積み上げ用のオスの名前に「${a.marker}」を付けて、ASB に取り込んでください。`)));
  } else if (a.calcReason === 'choose') {
    children.push(notice('info', '計算に使うオスを選んでください', h('p', null, `目印の付いたオスが ${a.males.length}体います。計算に使うオスのカードで「このオスで計算する」を押してください。選んだオスは、ステータスごとにこのブラウザに保存されます。`)));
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

  children.push(h('details', { class: 'more' }, h('summary', null, '目印の付け方と、ASB への登録のしかた'), ...markerGuide(a.marker)));
  return section(2, '厳選済みの親（目印の付いた個体）', ...children);
}

// ---------- ③ 準備状況 ----------

function check(ok, label) {
  return h('li', null, h('span', { class: ok ? 'check-ok' : 'check-ng', 'aria-hidden': 'true' }, ok ? '✓ ' : '△ '), h('span', { class: 'visually-hidden' }, ok ? 'OK：' : '要確認：'), label);
}

function renderReadiness(a, stat) {
  const m = a.calcMale;
  const r = a.readiness;
  if (!m) {
    const text =
      a.calcReason === 'choose'
        ? '② で「このオスで計算する」を押して、計算に使うオスを選ぶと、準備状況を確かめます。'
        : '目印の付いたオスを ASB に登録すると、準備状況を確かめます。';
    return section(3, '準備状況', h('p', null, text));
  }
  const rep = a.rep;
  const parts = [];
  parts.push(
    h(
      'ul',
      { class: 'check-list' },
      check(true, `積み上げ用オス：${creatureName(m.c)}`),
      check(!!rep, rep ? `メス代表：${creatureName(rep.c)}` : 'メス代表：目印の付いたメスがいません'),
      rep ? check(r.wildOk, `${statName(stat)}の個体値がそろっている（オス ${m.wild} ／ メス代表 ${rep.wild}）`) : null,
      rep ? check(r.counterOk, `メス代表のカウンターが0（いま ${formatInt(rep.counter)}）`) : null,
    ),
  );

  if (m.level >= MAX_MUTATED_LEVEL) {
    parts.push(notice('ok', `${statName(stat)}は完成しています`, h('p', null, `変異が127回（変異レベル${MAX_MUTATED_LEVEL}）に到達しています。このステータスの積み上げはここで止めましょう。`)));
  } else if (r.ready) {
    parts.push(notice('ok', '準備完了：変異の積み上げを始められます', h('p', null, `積み上げ用オス「${creatureName(m.c)}」とクリーンなメスで卵を産ませ、⑤ の見分け方で使える子を探しましょう。`)));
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
    parts.push(notice('warn', '目印の付いたメスどうしで、値がそろっていません', h('ul', null, items), h('p', { class: 'small' }, 'メス代表の値を、クリーンなメス全員の値として計算に使います。')));
  }
  return section(3, '準備状況', ...parts);
}

// ---------- ④ メスの頭数と確率 ----------

function renderOdds(app, a, stat) {
  const saved = app.speciesSettings.mutation.femaleCount;
  const input = h('input', {
    type: 'number',
    id: 'female-count',
    min: '1',
    max: '9999',
    step: '1',
    inputmode: 'numeric',
    class: 'count-input',
    value: saved != null ? String(saved) : '',
    'aria-describedby': 'female-count-help',
    oninput: (e) => {
      const raw = e.target.value.trim();
      const n = raw === '' ? null : Number(raw);
      const valid = n != null && Number.isInteger(n) && n >= 1 && n <= 9999;
      app.updateSettings((_, s) => {
        s.mutation.femaleCount = valid ? n : null;
      });
      const box = document.getElementById('odds-result');
      if (box) box.replaceWith(oddsResult(app, a, stat, raw !== '' && !valid));
    },
  });
  return section(
    4,
    'クリーンなメスの頭数と、変異が出る確率',
    h('p', { id: 'female-count-help', class: 'section-help' }, '積み上げ用オスと交配させる、クリーンなメス（メス代表と同じ値のメス）が全部で何体いるかを入力してください。メス代表も1体として数えます。入力した数はこのブラウザに保存され、すぐに計算し直します。'),
    h('div', { class: 'count-row' }, h('label', { for: 'female-count' }, 'クリーンなメスの頭数'), input, h('span', null, '体')),
    oddsResult(app, a, stat, false),
  );
}

const STATE_HELP = {
  under: '両親とも変異の出どころになれるので、いちばん変異が出やすい状態です。',
  over: 'オスからは変異が起きないため、メスが出どころに選ばれたときだけ変異します（確率が下がります）。',
  of: 'OF済みのオスは「20未満」と同じ扱いなので、変異が出やすい状態です。',
};

function pctDiff(now, base) {
  const d = (now - base) * 100;
  return `+${d >= 1 ? d.toFixed(1) : d.toFixed(2)}ポイント`;
}

function oddsResult(app, a, stat, invalid) {
  const wrap = (...children) => h('div', { id: 'odds-result', 'aria-live': 'polite' }, ...children);
  const m = a.calcMale;
  const n = app.speciesSettings.mutation.femaleCount;
  if (invalid) return wrap(notice('warn', null, h('p', null, 'クリーンなメスの頭数は、1以上の整数で入力してください。')));
  if (n == null) return wrap(notice('info', null, h('p', { class: 'strong-line' }, 'クリーンなメスの頭数を入力してください')));
  if (!m) return wrap(h('p', null, a.calcReason === 'choose' ? '② で「このオスで計算する」を押すと、確率を計算します。' : '目印の付いたオスを ASB に登録すると、確率を計算します。'));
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
  parts.push(
    h(
      'p',
      { class: 'state-line' },
      `積み上げ用オス「${creatureName(m.c)}」のカウンター：`,
      h('strong', null, COUNTER_STATE_LABELS[odds.state]),
      `（合計 ${formatInt(m.counter)}）。`,
      STATE_HELP[odds.state],
    ),
  );

  const perChild = h(
    'div',
    { class: 'card' },
    h('h3', null, '子1体あたり'),
    h(
      'dl',
      { class: 'kv odds-kv' },
      h('dt', null, '1. どこかのステータスに変異が出る'),
      h('dd', null, pct(odds.pAny)),
      h('dt', null, `2. ${name}に変異が出る`),
      h('dd', null, pct(odds.pStat)),
      h('dt', null, '3. 使える子が生まれる'),
      h('dd', null, pct(odds.pUsable), h('span', { class: 'cell-sub' }, `オスの変異を受け継ぐ ${pct(odds.pKeep, 0)} × ${name}に変異 ${pct(odds.pStat)} × オス ${pct(odds.pMale, 0)}`)),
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
      h('dt', null, `4. ${name}に変異が出る子が1体以上`),
      h('dd', null, pct(now.pStat)),
      h('dt', null, '4. 使える子が1体以上'),
      h('dd', null, pct(now.pUsable)),
      h('dt', null, '5. 50%の確率で出る回数'),
      h('dd', null, `交配 ${formatInt(now.matings50)}回以内`, daysText(now.matings50) ? h('span', { class: 'cell-sub' }, daysText(now.matings50)) : null),
      h('dt', null, '5. 90%の確率で出る回数'),
      h('dd', null, `交配 ${formatInt(now.matings90)}回以内`, daysText(now.matings90) ? h('span', { class: 'cell-sub' }, daysText(now.matings90)) : null),
    ),
    hours ? h('p', { class: 'small muted' }, `日数は、メスが次に交配できるまでの間隔（平均 約${Math.round(hours)}時間${app.lib.serverMultipliers?.matingInterval ? `、交配間隔の倍率 ×${app.lib.serverMultipliers.matingInterval}` : ''}）で数えた目安です。`) : null,
  );

  parts.push(h('div', { class: 'grid-2' }, perChild, perMatingCard));

  // メスを増やした場合
  parts.push(
    h('h3', { class: 'mt' }, 'あと何体増やすと、1回の交配で変異が出る確率がどれだけ上がるか'),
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
    h(
      'div',
      { class: 'verbatim-notes' },
      h('p', null, 'メスの頭数を増やしても1体あたりの確率は変わりませんが、1回の交配で抽選できる回数が増えるため、変異個体が産まれるまでの期間が短くなります'),
      h('p', null, '確率は wiki の仕組みをもとにした目安です'),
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
    h(
      'details',
      { class: 'more' },
      h('summary', null, '参考：オスのカウンターの状態ごとの違い'),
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
      h('p', { class: 'small muted' }, 'OF済みは「20未満」と同じ扱いなので、確率も同じです。カウンターが20以上になったら、OF済みの個体へ積み上げを移すと、確率を元に戻せます（⑥・⑦）。'),
    ),
  );

  parts.push(
    h(
      'details',
      { class: 'more' },
      h('summary', null, '計算の前提'),
      h(
        'ul',
        null,
        h('li', null, `変異の抽選は子1体につき${MUTATION_ROLLS}回、1回${pct(MUTATION_CHANCE_PER_ROLL, 1)}。出どころに選ばれた親のカウンター合計が20未満（マイナスを含む）のときだけ変異します。`),
        h('li', null, `変異するステータスは、${sp.mutableStats.map(statName).join('・')} の${sp.mutableStats.length}種類から均等に選ばれます（移動速度は含めません）。`),
        h('li', null, '出どころの親は、そのステータスが強い方（野生＋変異）が55%、弱い方が45%。同じ強さなら半々として計算しています。'),
        h('li', null, '子は55%で「高い方の野生と高い方の変異」、45%で「低い方どうし」を受け継ぎます。使える子は、オスの変異を受け継ぎ（55%）、しかも選んだステータスに変異が乗ったオスの子（50%）です。'),
        h('li', null, `メス ${n}体と1回ずつ交配して、1体あたりの確率 p から「1 −（1 − p）の${n}乗」で計算しています。`),
        a.rep ? null : h('li', null, 'メス代表が登録されていないため、オスと同じ個体値で、変異なし・カウンター0のメスとして計算しています。'),
      ),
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
        h('p', { class: 'judge-rule' }, `子の${name}のポイントが、積み上げ用オスより2多ければ使える子です。`),
        h('p', null, `積み上げ用オス「${creatureName(m.c)}」の${name}のポイントは `, h('strong', null, String(m.total)), `（野生 ${m.wild}＋変異 ${m.level}）です。子の${name}が `, h('strong', null, String(m.total + 2)), ' なら、使える子です。'),
      ),
      h(
        'ul',
        { class: 'small' },
        h('li', null, 'ゲーム内で、生まれた子のステータス画面で確かめます。比べるのは、自分でポイントを振る前の数です。'),
        h('li', null, '積み上げ用オスに自分でポイントを振っている場合は、振った分を除いた数（上の野生＋変異の値）と比べてください。'),
        h('li', null, `${name}が同じなら、変異が出なかったか、ほかのステータスに変異が出た子です。少ない場合は、メス側の値を受け継いだ子です。`),
      ),
    );
  } else {
    parts.push(h('p', null, `計算に使うオスが決まると、「子の${name}のポイントがいくつなら使える子か」を表示します。`));
  }
  parts.push(
    h(
      'details',
      { class: 'more' },
      h('summary', null, '使える子が生まれたら'),
      h(
        'ul',
        null,
        h('li', null, h('strong', null, 'オスなら：'), '新しい積み上げ用オスです。ゲーム内で名前の先頭に目印を付けてエクスポートし、ASB に取り込みます。前の積み上げ用オスは、目印を外して取り込み直すと見分けやすくなります。'),
        h('li', null, h('strong', null, 'メスなら：'), `カウンター0のクリーンなオス（個体値がそろったオス）と掛けて、変異を受け継いだオスの子を作ります。受け継ぐ55% × オス50% で、卵1個あたり約${pct(TRANSFER_CHANCE, 1)}です。`),
        h('li', null, '変異が起きると、色もどこか1部位がランダムに変わります。色が親と違っていても異常ではありません。'),
      ),
    ),
  );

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
              h('span', { class: 'cell-sub' }, r.c.sex === 'male' ? '新しい積み上げ用オスの候補です。目印を付けて取り込み直しましょう。' : r.c.sex === 'female' ? 'クリーンなオスと掛けて、オスへ移しましょう。' : ''),
            ),
          ),
        ),
      );
    } else {
      parts.push(h('p', null, `目印の付いた親の子 ${a.children.length}体には、${name}の変異は見つかりませんでした。`));
    }
  } else {
    parts.push(h('p', { class: 'small muted mt' }, '目印の付いた親の子を ASB に登録すると、ここで変異があるかを自動で確かめます（登録しなくても、上の見分け方で判断できます）。'));
  }
  return section(5, '使える子の見分け方', ...parts);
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
  return section(
    6,
    '全体の道のり',
    h('p', { class: 'section-help' }, `最終目標は、選んだステータスの変異127回（変異レベル${MAX_MUTATED_LEVEL}）です。「いまここ」は、計算に使うオスの状態から判断しています。`),
    h(
      'ol',
      { class: 'stage-list' },
      stages.map((s, i) => {
        const [label, kind] = stateLabel[s.state];
        let extra = null;
        if (s.id === 'stack' && s.state === 'current' && m) {
          extra = h('p', { class: 'stage-extra' }, `${creatureName(m.c)} のカウンター合計：${m.counter}（20になるまで、あと約${COUNTER_LIMIT - m.counter}回の積み上げ）。今のうちに OF 用の系統づくりを並行して始めると、あとが楽です。`);
        }
        if (s.id === 'of-grow' && s.state === 'current') {
          extra = h('p', { class: 'stage-extra' }, '⑦ で、OF までにかかる世代数を計算できます。仲間がOF済みの個体を持っていれば、それと掛けるだけでこの作業は不要です。');
        }
        if (s.id === 'of-transfer' && s.state === 'current') {
          extra = h('p', { class: 'stage-extra' }, `積み上げ用オス × OF済みのメスで、変異を受け継いだオスの子を作ります（卵1個あたり約${pct(TRANSFER_CHANCE, 1)}）。OF済みのオスしかいない場合は、まずそのオスとクリーンなメスで、OF済みのメスを作ります。`);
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
  parts.push(
    h(
      'p',
      null,
      '変異カウンターは、子に「父の合計」「母の合計」がそのまま引き継がれます。そのため、カウンターの大きい個体どうし（きょうだいなど）を掛け続けると、世代ごとにほぼ2倍に増えます。2,147,483,647 を超えるとマイナスに反転し（オーバーフロー）、「20未満」扱いになって再び変異の出どころになれます。',
    ),
  );

  if (m && m.counter < 0) {
    parts.push(notice('ok', null, h('p', null, `積み上げ用オス「${creatureName(m.c)}」はOF済みです（カウンター合計 ${formatInt(m.counter)}）。相手はカウンター0のクリーンなメスにしましょう。`)));
  } else if (m && m.counter >= COUNTER_LIMIT) {
    parts.push(notice('warn', null, h('p', null, `積み上げ用オス「${creatureName(m.c)}」のカウンター合計は ${formatInt(m.counter)} で、20以上です。OF済みの個体へ積み上げを移すと、変異の出やすさを元に戻せます。`)));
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
    h('h3', { class: 'mt' }, 'OF までにかかる世代数を計算する'),
    h('p', { class: 'section-help' }, 'OF用の系統で、最初に掛け合わせるオスとメスのカウンター合計（母系＋父系）を入力してください。ゲーム内の個体の情報や ASB で確認できます。入力した数はこのブラウザに保存されます。'),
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
          `参考：ASB に登録されている中で、カウンター合計がいちばん大きいのは、オス ${gm ? `「${creatureName(gm)}」（${formatInt(counterTotal(gm))}）` : 'なし'}、メス ${gf ? `「${creatureName(gf)}」（${formatInt(counterTotal(gf))}）` : 'なし'} です。 `,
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
        h('p', null, 'この個体と掛けて生まれる子は、相手のカウンターが大きすぎなければマイナスのまま（OF済み）になります。'),
      ),
    );
  }

  parts.push(
    h(
      'details',
      { class: 'more' },
      h('summary', null, 'OF用の系統の進め方'),
      h(
        'ol',
        null,
        h('li', null, 'カウンターの大きいオス × カウンターの大きいメスを掛けて、オスとメスの子を1体ずつ以上作ります（卵3個ほどで両方そろうことが多いです）。'),
        h('li', null, '生まれたきょうだい（オス×メス）を大人まで育てて掛け、また子のオスとメスを1体ずつ作ります。これを繰り返すと、カウンターが毎世代ほぼ2倍になります。'),
        h('li', null, '子のカウンターがマイナスになったら完成です。積み上げ用オスと掛けて、変異の積み上げとマイナスのカウンターを両方持つオスを作ります。'),
        h('li', null, 'この系統は選んだステータスと関係ないので、変異の積み上げと同時に進められます。仲間がOF済みの個体を持っていれば、それと掛けるだけでこの作業は不要です。'),
      ),
    ),
    notice(
      'warn',
      'OF済みどうしは掛けないでください',
      h('p', null, 'マイナスどうしを足すと再び反転して、子のカウンターがプラスの大きな数に戻ってしまいます（wiki にも記載があります）。OF済みの個体の相手は、カウンターがプラス（0以上）の個体にしましょう。'),
    ),
  );

  return section(7, 'オーバーフロー（OF）の計算', ...parts);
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

  return section(
    8,
    '手持ちの一覧',
    h('p', { class: 'section-help' }, '変異回数 ＝ 変異レベル ÷ 2。カウンターは「母系」「父系」とその合計です。合計が20未満（マイナスを含む）なら変異の出どころになれます。値が間違っているときは「補正」で直せます（ASB のファイルは変わりません）。'),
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
    ...group('子（目印の付いた親から生まれた個体）', children, 'child', `${statName(stat)}の変異レベルが親より高い子に「変異あり」と表示します。`),
    h(
      'details',
      { class: 'more', open: others.length > 0 && parents.length === 0 },
      h('summary', null, `そのほかの個体（${others.length}体）`),
      others.length ? rowsTable(app, others, stat, 'other') : h('p', { class: 'small muted' }, '該当する個体はいません。'),
    ),
  );
}

