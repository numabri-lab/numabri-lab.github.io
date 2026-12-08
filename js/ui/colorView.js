// 「カラー厳選」タブ
import { h, section, notice, swatch, sexLabel, badge, creatureName, clear, append } from './dom.js';
import { getColor } from '../colors.js';
import { isBreedable } from '../asb.js';
import { planColors, ownedColorsByRegion } from '../colorPlan.js';
import { drawColoredCreature } from '../colorize.js';
import { averageTries, triesFor, pct, round1 } from '../mutation.js';
import { formatInt } from '../int32.js';

export function renderColor(app) {
  const frag = document.createDocumentFragment();
  const sp = app.species;
  const regions = sp.colorRegions.map((r) => r.index);
  frag.append(
    h('h1', { class: 'page-title' }, 'カラー厳選'),
    h('p', { class: 'page-lead' }, `手持ちの ${sp.nameJa} が持っている色から目標の配色を作り、そのための交配の順番を案内します。`),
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

  frag.append(
    notice(
      'info',
      `${sp.nameJa} で使われている部位`,
      h('p', null, sp.colorRegions.map((r) => `部位${r.index}「${r.nameJa}」`).join('、'), ` の${regions.length}か所です。ほかの部位（${[0, 1, 2, 3, 4, 5].filter((i) => !regions.includes(i)).join('・')}）はこの恐竜では使われていないため、表示しません。`),
      h('p', { class: 'small' }, 'ゲーム内では光の当たり方などで見え方が変わるため、色は目安です。'),
    ),
  );

  // 目標の状態 (使われていない部位や、手持ちにない色は外す)
  const owned = ownedColorsByRegion(all, regions);
  const target = {};
  for (const r of regions) {
    const id = app.settings.color.target[r];
    target[r] = id != null && owned[r].has(id) ? id : null;
  }
  const finalSex = app.settings.color.finalSex ?? 'any';

  frag.append(renderOwnedList(app, all, sp));
  frag.append(renderTargetPicker(app, sp, owned, target, finalSex));
  frag.append(renderRoadmap(app, all, sp, regions, target, finalSex));
  frag.append(
    h(
      'p',
      { class: 'small muted' },
      '恐竜の画像：',
      h('a', { href: 'https://github.com/arkutils/species-images', rel: 'noopener noreferrer' }, 'arkutils/species-images'),
      '（MIT ライセンス）。色の塗り方は ARK Smart Breeding と同じ方法です。',
    ),
  );
  return frag;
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

  return section(
    1,
    '手持ちの色',
    h('p', { class: 'section-help' }, '各個体の、部位ごとの色ID・色の名前・色見本です。左の画像はその配色のイメージです。'),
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
      ? h(
          'details',
          { class: 'more' },
          h('summary', null, `交配に使えない個体（死亡・去勢済み ${others.length}体）`),
          h('p', { class: 'small muted' }, 'これらの個体だけが持っている色は、目標の選択肢に出しません。'),
          h('div', { class: 'creature-cards' }, others.slice(0, OWNED_PAGE).map((c) => card(c, true))),
          others.length > OWNED_PAGE ? h('p', { class: 'small muted' }, `ほか ${others.length - OWNED_PAGE}体`) : null,
        )
      : null,
  );
}

function renderTargetPicker(app, sp, owned, target, finalSex) {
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
    app.updateSettings((s) => {
      if (id == null) delete s.color.target[region];
      else s.color.target[region] = id;
    });
    // プレビューはその場で更新し、ロードマップは描き直す
    updatePreview();
    const rm = document.getElementById('color-roadmap');
    if (rm) {
      const fresh = renderRoadmap(app, app.creatures().filter((c) => !c.placeholder), sp, sp.colorRegions.map((r) => r.index), target, app.settings.color.finalSex ?? 'any');
      rm.replaceWith(fresh);
    }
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

  const sexPicker = h(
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
              app.updateSettings((s) => {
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

  return section(
    2,
    '目標の配色を選ぶ',
    h('p', { class: 'section-help' }, '部位ごとに、手持ちの個体がその部位に実際に持っている色だけを選べます（交配できない個体の色は出ません）。こだわらない部位は「指定なし」のままにしてください。'),
    h(
      'div',
      { class: 'preview-layout' },
      h('div', null, pickers, sexPicker, h('button', {
        type: 'button',
        class: 'button button-secondary button-small',
        onclick: () => {
          app.updateSettings((s) => {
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
        previewColors,
        h('p', { class: 'preview-note' }, 'ゲーム内では光の当たり方などで見え方が変わるため、色は目安です。'),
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

function renderRoadmap(app, all, sp, regions, target, finalSex) {
  const plan = planColors({ creatures: all, regions, target, finalSex });
  const wrap = (...children) => {
    const s = section(3, '目標の配色を作るロードマップ', ...children);
    s.id = 'color-roadmap';
    return s;
  };

  if (plan.status === 'no-target') {
    return wrap(h('p', null, '上で、少なくとも1つの部位の色を選んでください。選ぶと、ここに交配の順番が表示されます。'));
  }
  if (plan.status === 'owned') {
    return wrap(
      notice('ok', 'すでに持っています', h('p', null, `目標の配色の個体：${plan.owned.map(creatureName).join('、')}`), h('p', null, '交配は不要です。')),
    );
  }
  if (plan.status === 'impossible') {
    const msg = {
      'missing-color': '選んだ色を持つ、交配できる個体がいません。',
      'no-male': '交配できるオスがいないため、組み立てられません。',
      'no-female': '交配できるメスがいないため、組み立てられません。',
      unreachable: '手持ちの個体だけでは、この配色にたどり着く方法が見つかりませんでした。',
    }[plan.reason];
    return wrap(notice('warn', null, h('p', null, msg)));
  }

  const sexText = (s) => (s === 'male' ? 'オスの子' : s === 'female' ? 'メスの子' : '子（オス・メスどちらでも）');
  const steps = plan.steps.map((st) => {
    const avg = averageTries(st.pTotal);
    return h(
      'div',
      { class: `roadmap-step${st.isFinal ? ' final' : ''}` },
      h('h3', null, h('span', { class: 'step-no' }, String(st.no)), st.isFinal ? '最後のステップ' : `ステップ${st.no}`, st.isFinal ? badge('目標の個体ができます', 'pending') : null),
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

  return wrap(
    h('p', { class: 'section-help' }, `手持ちの個体どうしの交配だけで組み立てています（色の変異は使いません）。部位ごとに父か母の色を半々の確率で受け継ぎ、両親が同じ色なら確定します。全部で ${plan.steps.length}ステップ、卵の合計の目安は 約${round1(plan.totalExpectedEggs)}個です。`),
    steps,
    h('p', { class: 'small muted' }, '「ステップNの子」は、そのステップで狙いどおりに生まれた子のことです。育ってから次のステップで使います。'),
  );
}
