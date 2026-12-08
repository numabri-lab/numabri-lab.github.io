// 自動読み込みの判断部分の自動テスト。実行: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { startupAction, classifyReadError, isSupported } from '../js/fileAccess.js';
import { formatDateTime } from '../js/ui/fileUi.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('アプリを開いたときの動き', () => {
  const base = { supported: true, autoLoad: true, registered: true };
  assert.equal(startupAction({ ...base, permission: 'granted' }), 'read');
  assert.equal(startupAction({ ...base, permission: 'prompt' }), 'ask');
  assert.equal(startupAction({ ...base, permission: 'denied' }), 'ask');
  assert.equal(startupAction({ ...base, autoLoad: false, permission: 'granted' }), 'none');
  assert.equal(startupAction({ ...base, registered: false, permission: 'granted' }), 'none');
  assert.equal(startupAction({ ...base, supported: false, permission: 'granted' }), 'none');
});

test('読めなかった理由の分類', () => {
  const err = (name) => Object.assign(new Error(name), { name });
  assert.equal(classifyReadError(err('NotFoundError')), 'not-found');
  assert.equal(classifyReadError(err('NotAllowedError')), 'need-permission');
  assert.equal(classifyReadError(err('NotReadableError')), 'unreadable');
  assert.equal(classifyReadError(undefined), 'unreadable');
});

test('対応していない環境では使えないと判定する', () => {
  globalThis.window = { isSecureContext: true };
  globalThis.window.self = globalThis.window;
  globalThis.window.top = globalThis.window;
  assert.equal(isSupported(), false); // showOpenFilePicker がない (Firefox・Safari と同じ)
  delete globalThis.window;
});

test('日時の表示', () => {
  const thisYear = new Date().getFullYear();
  assert.equal(formatDateTime(new Date(thisYear, 11, 8, 14, 32).getTime()), '12月8日 14:32');
  assert.equal(formatDateTime(new Date(2020, 0, 2, 3, 4).toISOString()), '2020年1月2日 03:04');
  assert.equal(formatDateTime(null), '—');
});

test('ASB のファイルを書き換える機能を使っていない', () => {
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.js')) files.push(p);
    }
  };
  walk(path.join(root, 'js'));
  files.push(path.join(root, 'sw.js'));
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/createWritable|createSyncAccessHandle|mode:\s*['"]readwrite['"]/.test(src), `${path.basename(f)} に書き込みの処理があります`);
  }
});
