// 「カラー厳選」タブ
import { h, notice, swatch, sexLabel, badge, creatureName, clear, append } from './dom.js';
import { panel, pageHeader, fold, noteLine, summaryItem } from './panel.js';
import { getColor } from '../colors.js';
import { isBreedable } from '../asb.js';
import { planColors, ownedColorsByRegion, planFinishing, KEEP_STAT_CHANCE } from '../colorPlan.js';
import { drawColoredCreature } from '../colorize.js';
import { averageTries, triesFor, pct, round1, mutatedLevel, wildLevel, mutationsFromLevel, counterTotal } from '../mutation.js';
import { formatInt } from '../int32.js';
import { statName } from '../stats.js';
import { hasMarker } from '../breeding.js';

export function renderColor(app) {
  const frag = document.createDocumentFragment();
  const sp = app.species;
  const regions = sp.colorRegions.map((r) => r.index);
  frag.append(
    ...pageHeader(
      'color',
      'カラー厳選',
      h('p', null, `手持ちの ${sp.nameJa} が持っている色から目標の配色を作り、そのための交配の順番を案内します。`),
      h('p', null, `${sp.nameJa} で使われている部位：`, sp.colorRegions.map((r) => `部位${r.index}「${r.nameJa}」`).join('、'), unusedRegionsText(regions)),
      h('p', null, '一番上の「要約」に、目標の色・今の段階・次の交配をまとめています。画像の色の塗り方は ARK Smart Breeding と同じ方法です。'),
    ),
  );

  if (!app.lib) {
    frag.append(
      h(
        'div',
        { class: 'section empty-state' },
        h('h2', null, 'まずは ASB のファイルを読み込みましょう'),
        h('p', null, '「はじめに」のページで ASB のライブラリファイルを読み込むと、手持ちの色がここに表示されます。サンプルでも試せます。'),
        h('a', { class: 'button', href: '#start' }, '「はじめに」へ'),
      ),
    );
    return frag;
  }

  const all = app.creatures().filter((c) => !c.placeholder);
  if (!all.length) {
    frag.append(notice('warn', null, h('p', null, `読み込んだファイルに ${sp.nameJa} がいません。`)));
    return frag;
  }

  const st = colorState(app, all, sp);
  const pi = computePlan(app, st);
  frag.append(renderColorSummary(st, pi));
  frag.append(renderOwnedList(app, all, sp));
  frag.append(renderSubjectPicker(app, all, sp, st.subject));
  frag.append(renderTargetPicker(app, sp, st.owned, st.target, st.finalSex, st.subject));
  frag.append(renderRoadmapArea(st, pi));
  return frag;
}

/** 画面の状態 (目標の色・色を付けたい個体など)。使われていない部位や、手持ちにない色は外す */
function colorState(app, all, sp) {
  const regions = sp.colorRegions.map((r) => r.index);
  const owned = ownedColorsByRegion(all, regions);
  const target = {};
  for (const r of regions) {
    const id = app.speciesSettings.color.target[r];
    target[r] = id != null && owned[r].has(id) ? id : null;
  }
  return { app, all, sp, regions, owned, target, finalSex: app.speciesSettings.color.finalSex ?? 'any', subject: currentSubject(app, all) };
}

/** ロードマップを1回だけ計算する (要約と ④ で同じ結果を使う) */
function computePlan(app, st) {
  if (st.subject) {
    const prot = protectedStatsFor(app, st.subject, st.sp);
    const sameSex = (app.speciesSettings.color.subjectSex ?? 'same') === 'same';
    const plan = planFinishing({ creatures: st.all, regions: st.regions, target: st.target, subject: st.subject, protectedStats: prot, sameSex, stats: st.sp.mutableStats });
    return { mode: 'finishing', plan, prot, sameSex };
  }
  return { mode: 'colors', plan: planColors({ creatures: st.all, regions: st.regions, target: st.target, finalSex: st.finalSex }) };
}

// ---------- 要約 (一番上) ----------

const parentName = (p) => (p.kind === 'owned' ? creatureName(p.creature) : `ステップ${p.step}の子`);

/** 要約の「今の段階」と「次の交配」 */
function summaryStage(st, pi) {
  const { plan } = pi;
  const none = { stage: ['—', '③で目標の色を選ぶと表示'], next: null };
  if (plan.status === 'no-target') return none;
  if (pi.mode === 'colors') {
    if (plan.status === 'owned') return { stage: ['交配は不要', `すでに持っています：${plan.owned.map(creatureName).slice(0, 2).join('、')}`], next: null };
    if (plan.status !== 'ok') return { stage: ['組み立てられません', '④を見てください'], next: null };
    const s1 = plan.steps[0];
    return { stage: [`ステップ1 / 全${plan.steps.length}ステップ`, `卵の合計の目安 約${round1(plan.totalExpectedEggs)}個`], next: [pct(s1.pTotal, 1), `${parentName(s1.father)} × ${parentName(s1.mother)}`] };
  }
  const sName = creatureName(st.subject);
  if (plan.status === 'already') return { stage: ['交配は不要', `「${sName}」はすでに目標の配色です`], next: null };
  if (plan.status !== 'ok') return { stage: ['組み立てられません', '④を見てください'], next: null };
  const st1 = plan.stage1;
  if (st1.status === 'ok') {
    const s1 = st1.steps[0];
    return { stage: ['段階1：色の土台作り', `ステップ1 / 全${st1.steps.length}ステップ`], next: [pct(s1.pTotal, 1), `${parentName(s1.father)} × ${parentName(s1.mother)}`] };
  }
  const base = st1.status === 'owned' ? creatureName(plan.candidates[0].creature) : `${sexName(plan.baseSex)}の土台`;
  const pair = st.subject.sex === 'male' ? `${sName} × ${base}` : `${base} × ${sName}`;
  return { stage: ['段階2：仕上げの交配', st1.status === 'owned' ? '土台は手持ちにいます' : null], next: [pct(plan.stage2.pTotal, 2), pair] };
}

function renderColorSummary(st, pi) {
  const chosen = st.sp.colorRegions.filter((r) => st.target[r.index] != null);
  const items = [
    summaryItem(
      '目標の色',
      chosen.length
        ? h(
            'div',
            { class: 'summary-swatches' },
            chosen.map((r) => h('span', { class: 'summary-swatch', title: `部位${r.index}「${r.nameJa}」` }, h('span', { class: 'muted' }, `部位${r.index}`), swatch(st.target[r.index], true), colorName(st.target[r.index]))),
          )
        : '未選択',
      chosen.length ? null : '③で選んでください',
    ),
  ];
  if (st.subject) items.push(summaryItem('色を付けたい個体', creatureName(st.subject), sexName(st.subject.sex)));
  const { stage, next } = summaryStage(st, pi);
  items.push(summaryItem('今の段階', stage[0], stage[1]));
  items.push(next ? summaryItem('次の交配の成功確率', next[0], next[1]) : summaryItem('次の交配の成功確率', '—', stage[0] === '—' ? null : '交配はありません'));
  return panel({ id: 'color-summary', title: '要約', className: 'summary-panel' }, h('div', { class: 'summary-grid' }, items));
}

function regionHexMap(sp, colors) {
  const map = {};
  for (const r of sp.colorRegions) {
    const id = colors?.[r.index];
    map[r.index] = id != null && id !== 0 ? getColor(id).hex : null;
  }
  return map;
}

/** キャンバスに色を塗る (順番に少しずつ描いて、画面が固まらないようにする) */
const drawQueue = [];
let drawing = false;
function queueDraw(canvas, sp, hexMap) {
  drawQueue.push([canvas, sp, hexMap]);
  if (!drawing) {
    drawing = true;
    // 画面に置かれてから描き始める (作った直下ではまだ画面に入っていない)
    setTimeout(runQueue, 0);
  }
}
// 画面に見えてきた画像だけを描く (個体が多くても重くならないように)
const lazyJobs = new WeakMap();
let lazyObserver = null;
function drawWhenVisible(canvas, sp, hexMap) {
  if (typeof IntersectionObserver === 'undefined') {
    queueDraw(canvas, sp, hexMap);
    return;
  }
  if (!lazyObserver) {
    lazyObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          lazyObserver.unobserve(e.target);
          const job = lazyJobs.get(e.target);
          if (job) queueDraw(e.target, ...job);
        }
      },
      { rootMargin: '300px' },
    );
  }
  lazyJobs.set(canvas, [sp, hexMap]);
  // 画面に置かれてから見張り始める
  setTimeout(() => {
    if (canvas.isConnected) lazyObserver.observe(canvas);
  }, 0);
}

async function runQueue() {
  while (drawQueue.length) {
    const [canvas, sp, hexMap] = drawQueue.shift();
    if (!canvas.isConnected) continue;
    try {
      await drawColoredCreature(canvas, sp, hexMap);
    } catch (e) {
      console.warn(e);
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  drawing = false;
}

function colorLine(region, id) {
  const c = getColor(id);
  return h('div', { class: 'cc-color' }, h('span', { class: 'region' }, `部位${region}`), swatch(id, true), h('span', null, `${c.id} ${c.name}${c.dye ? '（染料）' : ''}`));
}

/** 使われていない部位の説明 (6か所すべて使う生物では、そう書く) */
function unusedRegionsText(regions) {
  const unused = [0, 1, 2, 3, 4, 5].filter((i) => !regions.includes(i));
  if (!unused.length) return ` の${regions.length}か所すべてを使います。`;
  return ` の${regions.length}か所です。ほかの部位（${unused.join('・')}）はこの生物では使われていないため、表示しません。`;
}

/** 生物の画像についての注意書き (エニグマサウルスの「変身中の見た目とは異なります」など) */
function imageNote(sp) {
  return sp.imageNote ? h('p', { class: 'image-note' }, sp.imageNote) : null;
}

const OWNED_PAGE = 24;
let ownedShown = OWNED_PAGE;

function renderOwnedList(app, all, sp) {
  const breedable = all.filter(isBreedable).sort((a, b) => (a.sex === b.sex ? a.name.localeCompare(b.name, 'ja', { numeric: true }) : a.sex === 'male' ? -1 : 1));
  const others = all.filter((c) => !isBreedable(c));

  const card = (c, muted) => {
    const cv = h('canvas', { width: 256, height: 256, role: 'img', 'aria-label': `${creatureName(c)} の配色イメージ` });
    if (Array.isArray(c.colors)) drawWhenVisible(cv, sp, regionHexMap(sp, c.colors));
    return h(
      'div',
      { class: `creature-card${muted ? ' muted' : ''}` },
      cv,
      h(
        'div',
        null,
        h('div', { class: 'cc-name' }, creatureName(c), ' ', c.overridden ? badge('補正あり', 'muted') : null),
        h('div', { class: 'small' }, sexLabel(c.sex), muted ? h('span', { class: 'muted' }, c.neutered ? '・去勢済み' : c.status === 'dead' ? '・死亡' : '') : null),
        Array.isArray(c.colors)
          ? h('div', { class: 'cc-colors' }, sp.colorRegions.map((r) => colorLine(r.index, c.colors[r.index])))
          : h('p', { class: 'small muted' }, '色が記録されていません'),
        h('button', { type: 'button', class: 'button button-secondary button-small', style: { marginTop: '6px' }, onclick: () => app.openOverride(c) }, '補正'),
      ),
    );
  };

  return panel(
    {
      id: 'color-owned',
      no: 1,
      title: '手持ちの色',
      fold: true,
      defaultOpen: false,
      help: [h('p', null, '交配できる個体の、部位ごとの色ID・色の名前・色見本です。左の画像はその配色のイメージです。値が間違っているときは「補正」で直せます（ASB のファイルは変わりません）。')],
    },
    imageNote(sp),
    breedable.length ? h('div', { class: 'creature-cards' }, breedable.slice(0, ownedShown).map((c) => card(c, false))) : h('p', null, '交配できる個体がいません。'),
    breedable.length > ownedShown
      ? h(
          'div',
          { class: 'button-row mt' },
          h(
            'button',
            {
              type: 'button',
              class: 'button button-secondary',
              onclick: () => {
                ownedShown += OWNED_PAGE;
                app.render();
              },
            },
            `もっと見る（残り ${breedable.length - ownedShown}体）`,
          ),
        )
      : null,
    others.length
      ? fold(
          'color-owned-unusable',
          `交配に使えない個体（死亡・去勢済み ${others.length}体）`,
          false,
          h('p', { class: 'small muted' }, 'この個体だけが持っている色は、目標の候補に出しません。'),
          h('div', { class: 'creature-cards' }, others.slice(0, OWNED_PAGE).map((c) => card(c, true))),
          others.length > OWNED_PAGE ? h('p', { class: 'small muted' }, `ほか ${others.length - OWNED_PAGE}体`) : null,
        )
      : null,
  );
}

function renderTargetPicker(app, sp, owned, target, finalSex, subject) {
  const previewCanvas = h('canvas', { width: 256, height: 256, role: 'img', 'aria-label': '目標の配色のプレビュー' });
  const previewColors = h('div', { class: 'preview-colors' });

  const updatePreview = () => {
    drawColoredCreature(previewCanvas, sp, regionHexMap(sp, sp.colorRegions.reduce((acc, r) => ((acc[r.index] = target[r.index] ?? 0), acc), []))).catch((e) => console.warn(e));
    clear(previewColors);
    append(
      previewColors,
      sp.colorRegions.map((r) =>
        target[r.index] != null ? colorLine(r.index, target[r.index]) : h('div', { class: 'cc-color' }, h('span', { class: 'region' }, `部位${r.index}`), h('span', { class: 'muted' }, '指定なし（元の画像のまま）')),
      ),
    );
  };

  const setTarget = (region, id) => {
    target[region] = id;
    app.updateSettings((_, s) => {
      if (id == null) delete s.color.target[region];
      else s.color.target[region] = id;
    });
    // プレビューはその場で更新し、要約とロードマップは描き直す
    updatePreview();
    refreshRoadmap(app, sp);
  };

  const pickers = sp.colorRegions.map((r) => {
    const options = [...owned[r.index].entries()].sort((a, b) => a[0] - b[0]);
    return h(
      'div',
      { class: 'region-picker', role: 'radiogroup', 'aria-label': `部位${r.index} ${r.nameJa}` },
      h('h3', null, `部位${r.index}「${r.nameJa}」`, h('small', null, `${r.nameEn}／手持ちにある色 ${options.length}種類`)),
      h(
        'div',
        { class: 'chips' },
        h(
          'label',
          { class: 'chip color-chip' },
          h('input', { type: 'radio', name: `region-${r.index}`, checked: target[r.index] == null, onchange: () => setTarget(r.index, null) }),
          h('span', { class: 'swatch swatch-none', 'aria-hidden': 'true' }),
          '指定なし',
        ),
        options.map(([id, list]) => {
          const c = getColor(id);
          return h(
            'label',
            { class: 'chip color-chip', title: list.map(creatureName).join('、') },
            h('input', { type: 'radio', name: `region-${r.index}`, checked: target[r.index] === id, onchange: () => setTarget(r.index, id) }),
            swatch(id),
            `${c.id} ${c.name}${c.dye ? '（染料）' : ''}`,
            h('span', { class: 'chip-count' }, `${list.length}体`),
          );
        }),
      ),
    );
  });

  const sexPicker = subject
    ? finishSexPicker(app, subject)
    : h(
    'div',
    { class: 'region-picker' },
    h('h3', null, '欲しい個体の性別'),
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': '欲しい個体の性別' },
      [
        ['any', 'どちらでもよい'],
        ['male', 'オスが欲しい'],
        ['female', 'メスが欲しい'],
      ].map(([v, label]) =>
        h(
          'label',
          { class: 'chip' },
          h('input', {
            type: 'radio',
            name: 'final-sex',
            checked: finalSex === v,
            onchange: () => {
              app.updateSettings((_, s) => {
                s.color.finalSex = v;
              });
              app.render();
            },
          }),
          label,
        ),
      ),
    ),
  );

  setTimeout(updatePreview, 0);

  return panel(
    {
      id: 'color-target',
      no: 3,
      title: '目標の配色を選ぶ',
      help: [
        h('p', null, '部位ごとに、手持ちの個体がその部位に持っている色だけを選べます（交配できない個体の色は出ません）。こだわらない部位は「指定なし」のままにします。'),
        h('p', null, '色の名前にマウスを重ねると（スマホでは長押し）、その色を持つ個体の名前が出ます。右の数は、その色を持つ個体の数です。'),
      ],
    },
    noteLine('色の候補は、ASB に登録した個体の色だけです'),
    h(
      'div',
      { class: 'preview-layout' },
      h('div', null, pickers, sexPicker, h('button', {
        type: 'button',
        class: 'button button-secondary button-small',
        onclick: () => {
          app.updateSettings((_, s) => {
            s.color.target = {};
          });
          app.render();
        },
      }, '選択をすべて「指定なし」に戻す')),
      h(
        'div',
        { class: 'preview-box' },
        h('div', { class: 'small muted' }, 'プレビュー'),
        previewCanvas,
        imageNote(sp),
        previewColors,
        h('p', { class: 'preview-note' }, '色は目安です（ゲーム内では光の当たり方で見え方が変わります）'),
      ),
    ),
  );
}

function parentView(p) {
  if (p.kind === 'owned') {
    const c = p.creature;
    return h(
      'div',
      { class: 'parent' },
      h('div', { class: 'small muted' }, c.sex === 'male' ? '父（オス）' : '母（メス）'),
      h('strong', null, creatureName(c)),
      p.alternatives?.length ? h('div', { class: 'small muted' }, `同じ色の組み合わせ：${p.alternatives.map(creatureName).slice(0, 3).join('、')}${p.alternatives.length > 3 ? ' など' : ''}`) : null,
    );
  }
  return h('div', { class: 'parent' }, h('div', { class: 'small muted' }, '前のステップで生まれた子'), h('strong', null, `ステップ${p.step}の子`));
}

const ROADMAP_HELP_COMMON = [
  h('p', null, '手持ちの個体どうしの交配だけで組み立てています（色の変異は使いません）。部位ごとに父か母の色を半々の確率で受け継ぎ、両親が同じ色なら確定します。'),
  h('p', null, '「ステップNの子」は、そのステップで狙いどおりに生まれた子のことです。育ってから次のステップで使います。'),
  h('p', null, '「1回」は卵1個（子1体）のことです。'),
];

/** ④ の区切り (配色だけを作るときと、完成個体に色を付けるときで共通) */
function roadmapPanel(title, help, ...children) {
  const s = panel({ id: 'color-roadmap', no: 4, title, help }, ...children);
  s.id = 'color-roadmap';
  return s;
}

function renderRoadmap(st, pi) {
  const { plan } = pi;
  const wrap = (...children) => roadmapPanel('目標の配色を作るロードマップ', ROADMAP_HELP_COMMON.map((n) => n.cloneNode(true)), ...children);

  if (plan.status === 'no-target') {
    return wrap(h('p', null, '③で、少なくとも1つの部位の色を選ぶと、ここに交配の順番が表示されます。'));
  }
  if (plan.status === 'owned') {
    return wrap(notice('ok', 'すでに持っています（交配は不要です）', h('p', null, `目標の配色の個体：${plan.owned.map(creatureName).join('、')}`)));
  }
  if (plan.status === 'impossible') {
    return wrap(notice('warn', null, h('p', null, IMPOSSIBLE_TEXT[plan.reason] ?? IMPOSSIBLE_TEXT.unreachable)));
  }
  return wrap(h('p', null, `全部で ${plan.steps.length}ステップ、卵の合計の目安は 約${round1(plan.totalExpectedEggs)}個です。`), planStepsView(plan));
}

/** 交配のステップ (planColors の結果) を画面の部品にする */
function planStepsView(plan, { finalLabel = '目標の個体ができます' } = {}) {
  const sexText = (s) => (s === 'male' ? 'オスの子' : s === 'female' ? 'メスの子' : '子（オス・メスどちらでも）');
  return plan.steps.map((st) => {
    const avg = averageTries(st.pTotal);
    return h(
      'div',
      { class: `roadmap-step${st.isFinal ? ' final' : ''}` },
      h('h3', null, h('span', { class: 'step-no' }, String(st.no)), st.isFinal ? '最後のステップ' : `ステップ${st.no}`, st.isFinal ? badge(finalLabel, 'pending') : null),
      h('div', { class: 'pair' }, parentView(st.father), h('span', { class: 'times', 'aria-label': 'かける' }, '×'), parentView(st.mother)),
      h('p', null, '狙い：', h('strong', null, sexText(st.childSex)), ' で、次の色がそろったもの'),
      h(
        'div',
        { class: 'region-results' },
        st.regions
          .filter((r) => r.wanted)
          .map((r) =>
            h(
              'div',
              { class: 'region-result' },
              h('span', { class: 'muted' }, `部位${r.region}`),
              swatch(r.color, true),
              `${getColor(r.color).id} ${getColor(r.color).name}`,
              r.how === 'certain' ? badge('両親とも持っているので確定', 'clean') : badge(`${r.fromFather ? '父' : '母'}だけが持っている → 50%`, 'ok'),
            ),
          ),
      ),
      h(
        'dl',
        { class: 'kv' },
        h('dt', null, '狙いの子が出る確率'),
        h('dd', null, st.pSex < 1 ? `${pct(st.pTotal, 1)}（色がそろう ${pct(st.pColor, 1)} × 性別 ${pct(st.pSex, 0)}）` : pct(st.pTotal, 1)),
        h('dt', null, '試す回数の目安'),
        h('dd', null, `平均 約${round1(avg)}回（9割の確率で ${formatInt(triesFor(st.pTotal, 0.9))}回以内）`),
      ),
    );
  });
}

// ---------- 色を付けたい個体 (完成個体) ----------

const byNameCmp = (a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true });
const sexName = (sex) => (sex === 'male' ? 'オス' : sex === 'female' ? 'メス' : '性別不明');

function currentSubject(app, all) {
  const g = app.speciesSettings.color.subjectGuid;
  if (!g) return null;
  return all.find((c) => c.guid === g && isBreedable(c)) ?? null;
}

/** 守りたいステータス (保存がなければ、変異が入っているステータス) */
function protectedStatsFor(app, subject, sp) {
  const saved = app.speciesSettings.color.protect?.[subject.guid];
  if (Array.isArray(saved)) return sp.mutableStats.filter((s) => saved.includes(s));
  return sp.mutableStats.filter((s) => mutatedLevel(subject, s) > 0);
}

/** 要約と ④ を、画面全体を描き直さずに更新する (目標の色や守りたいステータスを変えたとき) */
function refreshRoadmap(app, sp) {
  const all = app.creatures().filter((c) => !c.placeholder);
  const st = colorState(app, all, sp);
  const pi = computePlan(app, st);
  document.getElementById('color-roadmap')?.replaceWith(renderRoadmapArea(st, pi));
  document.querySelector('[data-panel="color-summary"]')?.replaceWith(renderColorSummary(st, pi));
}

function renderSubjectPicker(app, all, sp, subject) {
  const marker = app.settings.parentMarker;
  const breedable = all.filter(isBreedable).sort(byNameCmp);
  const marked = breedable.filter((c) => hasMarker(c.name, marker));
  const rest = breedable.filter((c) => !marked.includes(c));
  const opt = (c) => h('option', { value: c.guid, selected: subject?.guid === c.guid }, `${creatureName(c)}（${sexName(c.sex)}）`);
  const select = h(
    'select',
    {
      id: 'subject-select',
      onchange: (e) => {
        app.updateSettings((_, s) => {
          s.color.subjectGuid = e.target.value || null;
        });
        app.render();
      },
    },
    h('option', { value: '', selected: !subject }, '選ばない（手持ちの個体から、目標の配色だけを作る）'),
    marked.length ? h('optgroup', { label: `目印「${marker}」の付いた親` }, marked.map(opt)) : null,
    rest.length ? h('optgroup', { label: marked.length ? 'そのほかの個体' : '個体' }, rest.map(opt)) : null,
  );

  const children = [h('div', { class: 'subject-row' }, h('label', { for: 'subject-select' }, '色を付けたい個体'), select)];

  if (subject) {
    const cv = h('canvas', { width: 256, height: 256, role: 'img', 'aria-label': `${creatureName(subject)} の配色イメージ` });
    if (Array.isArray(subject.colors)) drawWhenVisible(cv, sp, regionHexMap(sp, subject.colors));
    const total = counterTotal(subject);
    children.push(
      h(
        'div',
        { class: 'creature-card subject-card' },
        cv,
        h(
          'div',
          null,
          h('div', { class: 'cc-name' }, creatureName(subject)),
          h('div', { class: 'small' }, sexLabel(subject.sex), ` ・カウンター合計 ${formatInt(total)}${total < 0 ? '（OF済み）' : ''}`),
          Array.isArray(subject.colors) ? h('div', { class: 'cc-colors' }, sp.colorRegions.map((r) => colorLine(r.index, subject.colors[r.index]))) : null,
          imageNote(sp),
        ),
      ),
    );

    const prot = protectedStatsFor(app, subject, sp);
    children.push(
      h(
        'fieldset',
        { class: 'protect-box' },
        h('legend', null, '守りたいステータス（完成個体の値を受け継がせたいもの）'),
        h(
          'div',
          { class: 'chips' },
          sp.mutableStats.map((st) =>
            h(
              'label',
              { class: 'checkbox protect-item' },
              h('input', {
                type: 'checkbox',
                checked: prot.includes(st),
                onchange: (e) => {
                  const now = protectedStatsFor(app, subject, sp).filter((x) => x !== st);
                  if (e.target.checked) now.push(st);
                  app.updateSettings((_, s) => {
                    s.color.protect[subject.guid] = sp.mutableStats.filter((x) => now.includes(x));
                  });
                  refreshRoadmap(app, sp);
                },
              }),
              `${statName(st)}（野生 ${wildLevel(subject, st)}・変異 ${mutationsFromLevel(mutatedLevel(subject, st))}回）`,
            ),
          ),
        ),
      ),
    );
  }
  return panel(
    {
      id: 'color-subject',
      no: 2,
      title: '色を付けたい個体を選ぶ',
      help: [
        h('p', null, '変異を積み上げた個体など、ステータスはそのままで色だけを変えたい「完成個体」を選びます。選ぶと、その個体に目標の色を付けるまでの道のり（色の土台作り → 仕上げの交配）を案内します。選ばなければ、手持ちの個体から目標の配色だけを作る道のりを案内します。'),
        h('p', null, '一覧では、目印の付いた親が先に並びます。'),
        h('p', null, '「守りたいステータス」は、完成個体の値を子に受け継がせたいステータスです。はじめは、変異が入っているステータスに印を付けています。印が多いほど、仕上げの交配で全部を受け継ぐ確率が下がります（1つにつき55%）。'),
      ],
    },
    ...children,
  );
}

function finishSexPicker(app, subject) {
  const v = app.speciesSettings.color.subjectSex ?? 'same';
  return h(
    'div',
    { class: 'region-picker' },
    h('h3', null, '完成個体の性別'),
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': '完成個体の性別' },
      [
        ['same', `${sexName(subject.sex)}（色を付けたい個体と同じ）`],
        ['any', 'どちらでもよい'],
      ].map(([val, label]) =>
        h(
          'label',
          { class: 'chip' },
          h('input', {
            type: 'radio',
            name: 'subject-sex',
            checked: v === val,
            onchange: () => {
              app.updateSettings((_, s) => {
                s.color.subjectSex = val;
              });
              app.render();
            },
          }),
          label,
        ),
      ),
    ),
  );
}

function renderRoadmapArea(st, pi) {
  return pi.mode === 'finishing' ? renderFinishing(st, pi) : renderRoadmap(st, pi);
}

const IMPOSSIBLE_TEXT = {
  'missing-color': '選んだ色を持つ、交配できる個体がいません。',
  'no-male': '交配できるオスがいないため、組み立てられません。',
  'no-female': '交配できるメスがいないため、組み立てられません。',
  unreachable: '手持ちの個体だけでは、この配色にたどり着く方法が見つかりませんでした。',
  'subject-sex': '色を付けたい個体の性別が分からないため、組み立てられません。',
};

function colorName(id) {
  const c = getColor(id);
  return `${c.id} ${c.name}`;
}

function keepText(s2) {
  if (!s2.keep.length) return '守りたいステータスなし（100%）';
  const sure = s2.keep.filter((x) => x.certain).map((x) => statName(x.stat));
  const half = s2.keep.filter((x) => !x.certain).map((x) => statName(x.stat));
  const parts = [];
  if (half.length) parts.push(`${pct(KEEP_STAT_CHANCE, 0)} の${half.length}乗：${half.join('・')}`);
  if (sure.length) parts.push(`${sure.join('・')}は土台も同じ値以上なので確定`);
  return `${pct(s2.pKeep, 1)}（${parts.join('。')}）`;
}

function renderFinishing(st, pi) {
  const { subject, target } = st;
  const { plan, prot, sameSex } = pi;
  const sName = creatureName(subject);
  const wrap = (...children) =>
    roadmapPanel(
      '完成個体の色付けロードマップ',
      [
        h('p', null, `「${sName}」に目標の色を付けるため、まず反対の性別で目標の色を持つ「色の土台」を用意し（段階1）、最後に「${sName}」と掛け合わせます（段階2）。土台作りには「${sName}」自身は使いません。`),
        ...ROADMAP_HELP_COMMON.map((n) => n.cloneNode(true)),
        h('p', null, '段階2の確率は、守りたいステータス × 色 × 性別 をかけ合わせたものです。'),
        h('p', null, `土台の選び方：野生の個体値が「${sName}」に近いものを選びます。個体値が違うステータスは、45%の確率で低い方の値を受け継ぐため、守りたいステータス以外も変わることがあります。`),
      ],
      ...children,
    );

  if (plan.status === 'no-target') {
    return wrap(h('p', null, `③で、少なくとも1つの部位の色を選ぶと、「${sName}」に色を付けるまでの道のりが表示されます。`));
  }
  if (plan.status === 'already') {
    return wrap(notice('ok', `「${sName}」は、すでに目標の配色です`, h('p', null, '交配は不要です。')));
  }
  if (plan.reason === 'subject-sex') return wrap(notice('warn', null, h('p', null, IMPOSSIBLE_TEXT['subject-sex'])));

  const baseSexName = sexName(plan.baseSex);
  const parts = [h('p', null, `段階1：${baseSexName}の色の土台を用意 → 段階2：「${sName}」と掛け合わせ`)];

  // ----- 段階1 -----
  const st1 = plan.stage1;
  const stage1 = [
    h('h3', { class: 'stage-head' }, badge('段階1', 'pending'), ' 色の土台作り'),
    h('p', null, `${baseSexName}で、次の色を持つ個体を用意します。`),
    h('div', { class: 'region-results' }, plan.baseRegions.map((r) => h('div', { class: 'region-result' }, h('span', { class: 'muted' }, `部位${r}`), swatch(target[r], true), colorName(target[r])))),
  ];
  if (plan.onlySubject.length) {
    stage1.push(
      notice(
        'info',
        null,
        h('p', null, `${plan.onlySubject.map((r) => `部位${r}の色（${colorName(target[r])}）`).join('、')}は、「${sName}」しか持っていないため、土台には持たせられません。仕上げの交配では、この部位は50%になります。`),
      ),
    );
  }
  let baseLabel = '段階1で作った土台';
  let baseCreature = null;
  if (st1.status === 'owned') {
    const best = plan.candidates[0];
    baseCreature = best.creature;
    baseLabel = creatureName(best.creature);
    stage1.push(
      notice('ok', `手持ちに、条件に合う${baseSexName}がいます（交配は不要です）`, h('p', null, '野生の個体値が完成個体に近い順に並べています。')),
      h(
        'div',
        { class: 'base-candidates' },
        plan.candidates.slice(0, 5).map((cand, i) =>
          h(
            'div',
            { class: `card base-candidate${i === 0 ? ' is-best' : ''}` },
            h('div', { class: 'pc-head' }, h('strong', null, creatureName(cand.creature)), sexLabel(cand.creature.sex)),
            i === 0 ? h('div', { class: 'badges' }, badge('個体値がいちばん近い', 'stack')) : null,
            h('p', { class: 'small' }, cand.differing === 0 ? '個体値は、比べたステータスがすべて同じです。' : `個体値の違い：${cand.diffs.filter((d) => d.subject !== d.base).map((d) => `${statName(d.stat)}（${d.subject} と ${d.base}）`).join('、')}`),
            h('p', { class: 'small muted' }, `カウンター合計 ${formatInt(counterTotal(cand.creature))}`),
          ),
        ),
      ),
      plan.candidates.length > 5 ? h('p', { class: 'small muted' }, `ほか ${plan.candidates.length - 5}体`) : null,
    );
  } else if (st1.status === 'ok') {
    baseLabel = `ステップ${st1.steps.at(-1).no}の子（色の土台）`;
    stage1.push(
      h('p', null, `手持ちの個体どうしで、${baseSexName}の土台を作ります。全部で ${st1.steps.length}ステップ、卵の合計の目安は 約${round1(st1.totalExpectedEggs)}個です。`),
      ...planStepsView(st1, { finalLabel: '色の土台ができます' }),
    );
  } else if (st1.status === 'no-target') {
    baseLabel = `${baseSexName}（色は問いません）`;
    stage1.push(notice('info', null, h('p', null, `目標の色はすべて「${sName}」だけが持っているため、土台は${baseSexName}ならどの個体でも使えます。`)));
  } else {
    stage1.push(notice('warn', null, h('p', null, IMPOSSIBLE_TEXT[plan.reason] ?? IMPOSSIBLE_TEXT.unreachable)));
  }
  parts.push(h('div', { class: 'roadmap-stage' }, ...stage1));

  // ----- 段階2 -----
  if (plan.status === 'ok') {
    const s2 = plan.stage2;
    const avg = averageTries(s2.pTotal);
    const subjectParent = h('div', { class: 'parent' }, h('div', { class: 'small muted' }, `色を付けたい個体（${sexName(subject.sex)}）`), h('strong', null, sName));
    const baseParent = h('div', { class: 'parent' }, h('div', { class: 'small muted' }, `色の土台（${baseSexName}）`), h('strong', null, baseLabel));
    const pair = subject.sex === 'male' ? [subjectParent, baseParent] : [baseParent, subjectParent];
    const stage2 = [
      h('h3', { class: 'stage-head' }, badge('段階2', 'pending'), ' 仕上げの交配'),
      h('div', { class: 'pair' }, pair[0], h('span', { class: 'times', 'aria-label': 'かける' }, '×'), pair[1]),
      h('p', null, '狙い：', h('strong', null, sameSex ? `${sexName(subject.sex)}の子` : '子（オス・メスどちらでも）'), prot.length ? ' で、守りたいステータスを受け継ぎ、次の色がそろったもの' : ' で、次の色がそろったもの'),
      h(
        'div',
        { class: 'region-results' },
        s2.regions.map((d) =>
          h(
            'div',
            { class: 'region-result' },
            h('span', { class: 'muted' }, `部位${d.region}`),
            swatch(d.color, true),
            colorName(d.color),
            d.how === 'certain' ? badge('両親とも持っているので確定', 'clean') : badge(`${d.subjectHas ? '色を付けたい個体' : '土台'}だけが持っている → 50%`, 'ok'),
          ),
        ),
      ),
      h(
        'dl',
        { class: 'kv' },
        h('dt', null, '守りたいステータスを受け継ぐ'),
        h('dd', null, keepText(s2)),
        h('dt', null, '色がそろう'),
        h('dd', null, pct(s2.pColor, 1)),
        h('dt', null, '性別'),
        h('dd', null, sameSex ? `${pct(s2.pSex, 0)}（${sexName(subject.sex)}）` : '100%（どちらでもよい）'),
        h('dt', null, '1回で完成個体が生まれる確率'),
        h('dd', null, h('span', { class: 'prob-inline' }, pct(s2.pTotal, 2))),
        h('dt', null, '試す回数の目安'),
        h('dd', null, `平均 約${round1(avg)}回（50%の確率で ${formatInt(triesFor(s2.pTotal, 0.5))}回以内、90%の確率で ${formatInt(triesFor(s2.pTotal, 0.9))}回以内）`),
      ),
    ];
    parts.push(h('div', { class: 'roadmap-stage final' }, ...stage2));

    parts.push(
      notice(
        'warn',
        '変異と色について',
        h('p', null, 'オーバーフロー済みの個体は新しい変異が起きる可能性があり、変異が起きると色の部位がランダムに1か所変わります'),
        h('p', null, '土台側も、カウンターが20未満なら変異が起きることがあり、そのときも色の部位がランダムに1か所変わります'),
      ),
    );
    if (baseCreature && counterTotal(subject) < 0 && counterTotal(baseCreature) < 0) {
      parts.push(notice('danger', 'OF済みどうしの掛け合わせになります', h('p', null, '子のカウンターがプラスの大きな数に戻ってしまいます。土台はカウンターが0以上の個体にしましょう。')));
    }
  }
  return wrap(...parts);
}
