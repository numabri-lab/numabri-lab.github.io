// 個体ごとの「補正」: ASB に正しく記録されていない値を、このアプリの中だけで直す。
// ASB のファイルは変わらない。補正はブラウザ内に保存される。
import { h, swatch, creatureName } from './dom.js';
import { statName } from '../stats.js';
import { getColor } from '../colors.js';
import { toInt32 } from '../int32.js';

export function openOverrideDialog(app, creature) {
  const sp = app.species;
  const original = app.lib.creatures.find((c) => c.guid === creature.guid) ?? creature;
  const ov = app.settings.overrides[creature.guid] ?? {};

  const num = (value, attrs = {}) => h('input', { type: 'number', step: '1', value: String(value ?? 0), ...attrs });

  const mutInputs = new Map();
  const statRows = sp.mutableStats.map((s) => {
    const cur = creature.levelsMutated ? creature.levelsMutated[s] : 0;
    const input = num(cur, { min: '0', max: '255', id: `ov-mut-${s}` });
    mutInputs.set(s, input);
    return [h('label', { for: `ov-mut-${s}` }, `${statName(s)}の変異レベル`), input];
  });

  const matInput = num(creature.mutMat, { id: 'ov-mat', min: '-2147483648', max: '2147483647' });
  const patInput = num(creature.mutPat, { id: 'ov-pat', min: '-2147483648', max: '2147483647' });

  const colorInputs = new Map();
  const colorRows = sp.colorRegions.map((r) => {
    const cur = Array.isArray(creature.colors) ? creature.colors[r.index] : 0;
    const sw = swatch(cur, true);
    const name = h('span', { class: 'small muted' }, getColor(cur).name);
    const input = num(cur, {
      min: '0',
      max: '255',
      id: `ov-col-${r.index}`,
      oninput: (e) => {
        const c = getColor(Number(e.target.value));
        sw.style.backgroundColor = c.hex;
        name.textContent = c.name;
      },
    });
    colorInputs.set(r.index, input);
    return [h('label', { for: `ov-col-${r.index}` }, `部位${r.index}「${r.nameJa}」の色ID `, sw, ' ', name), input];
  });

  const dialog = h('dialog', { 'aria-labelledby': 'ov-title' });
  const close = () => {
    dialog.close();
    dialog.remove();
  };

  const save = () => {
    const next = {};
    const levels = {};
    for (const [s, input] of mutInputs) {
      const v = Math.max(0, Math.min(255, Math.trunc(Number(input.value)) || 0));
      const orig = original.levelsMutated ? original.levelsMutated[s] : 0;
      if (v !== orig || !original.levelsMutated) levels[s] = v;
    }
    if (Object.keys(levels).length) next.levelsMutated = levels;
    const mat = toInt32(matInput.value);
    const pat = toInt32(patInput.value);
    if (mat !== original.mutMat) next.mutMat = mat;
    if (pat !== original.mutPat) next.mutPat = pat;
    const colors = {};
    for (const [r, input] of colorInputs) {
      const v = Math.max(0, Math.min(255, Math.trunc(Number(input.value)) || 0));
      const orig = Array.isArray(original.colors) ? original.colors[r] : null;
      if (v !== orig) colors[r] = v;
    }
    if (Object.keys(colors).length) next.colors = colors;
    close();
    app.setOverride(creature.guid, Object.keys(next).length ? next : null);
  };

  dialog.append(
    h('h2', { id: 'ov-title' }, `補正：${creatureName(creature)}`),
    h('p', { class: 'small muted' }, 'ASB に正しく記録されていない値を、このアプリの中だけで直せます。ASB のファイルは変わりません。補正はこのブラウザに保存されます。'),
    h('h3', null, '変異レベル'),
    h('div', { class: 'form-grid' }, statRows),
    h('h3', { class: 'mt' }, '変異カウンター'),
    h('div', { class: 'form-grid' }, h('label', { for: 'ov-mat' }, '母系'), matInput, h('label', { for: 'ov-pat' }, '父系'), patInput),
    h('h3', { class: 'mt' }, '色'),
    h('div', { class: 'form-grid' }, colorRows),
    h(
      'div',
      { class: 'button-row mt' },
      h('button', { type: 'button', class: 'button', onclick: save }, '保存する'),
      h('button', { type: 'button', class: 'button button-secondary', onclick: close }, 'やめる'),
      Object.keys(ov).length
        ? h(
            'button',
            {
              type: 'button',
              class: 'button button-danger button-small',
              onclick: () => {
                close();
                app.setOverride(creature.guid, null);
              },
            },
            '補正を消して元に戻す',
          )
        : null,
    ),
  );
  dialog.addEventListener('cancel', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
