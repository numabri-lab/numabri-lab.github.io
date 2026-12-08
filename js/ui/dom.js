// 画面を組み立てるための小さな道具。
// 文字はすべて「テキスト」として入れるので、ファイル内の名前に記号などが入っていても安全に表示できる。
import { getColor } from '../colors.js';

/**
 * 要素を作る。h('div', { class: 'x', onclick: fn }, '文字', 子要素, ...)
 * style はオブジェクトで渡す (例: { backgroundColor: '#fff' })。
 */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'checked' || k === 'value' || k === 'disabled' || k === 'selected') el[k] = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, ...children) {
  for (const ch of [children].flat(Infinity)) {
    if (ch == null || ch === false || ch === true) continue;
    el.append(ch instanceof Node ? ch : document.createTextNode(String(ch)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** 番号付きの見出しのある区切り */
export function section(no, title, ...children) {
  return h('section', { class: 'section' }, h('h2', null, no != null ? h('span', { class: 'step-no' }, String(no)) : null, title), ...children);
}

export function notice(kind, title, ...children) {
  return h('div', { class: `notice notice-${kind}`, role: kind === 'danger' || kind === 'warn' ? 'note' : null }, title ? h('p', { class: 'notice-title' }, title) : null, ...children);
}

/** 色見本 */
export function swatch(colorId, small = false) {
  const c = getColor(colorId);
  const el = h('span', { class: `swatch${small ? ' swatch-sm' : ''}${colorId === 0 ? ' swatch-none' : ''}`, title: `${c.id} ${c.name}`, 'aria-hidden': 'true' });
  if (colorId !== 0) el.style.backgroundColor = c.hex;
  return el;
}

export function sexLabel(sex) {
  if (sex === 'male') return h('span', { class: 'sex-male' }, '♂ オス');
  if (sex === 'female') return h('span', { class: 'sex-female' }, '♀ メス');
  return h('span', { class: 'muted' }, '不明');
}

export function badge(text, kind, title) {
  return h('span', { class: `badge badge-${kind}`, title: title ?? null }, text);
}

export function creatureName(c) {
  return c.name || '（名前なし）';
}
