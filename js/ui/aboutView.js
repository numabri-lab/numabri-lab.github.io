// 「このアプリについて」タブ
import { h, section } from './dom.js';
import { SPECIES_LIST } from '../species/index.js';

export const APP_VERSION = '1.3.0';

export function renderAbout() {
  const frag = document.createDocumentFragment();
  const link = (href, text) => h('a', { href, rel: 'noopener noreferrer' }, text);
  frag.append(
    h('h1', { class: 'page-title' }, 'このアプリについて'),
    section(
      null,
      'ARK ヌマート ブリーディング（ヌマブリ）',
      h('p', null, 'ARK: Survival Ascended（ASA）向けのブリーディング支援ツールです。名前は ARK Smart Breeding（スマブリ）のもじりで、「ARK の沼にどっぷりハマるための道具」という意味をこめています。'),
      h('p', null, `対応している生物：${SPECIES_LIST.map((s) => s.nameJa).join('、')}（ASA 版）`),
      h('p', { class: 'small muted' }, `別の種類として扱い、混ぜないもの：${SPECIES_LIST.flatMap((s) => s.separateFrom ?? []).join('、')} など`),
      h('p', { class: 'small muted' }, `バージョン ${APP_VERSION}`),
    ),
    section(
      null,
      'データの扱い',
      h(
        'ul',
        null,
        h('li', null, '読み込んだファイルはブラウザの中だけで処理し、外部へは送信しません（ページの設定で外部への通信を禁止しています）。'),
        h('li', null, 'ASB のファイルを書き換えることはありません。自動読み込みでも、求めるのは「読む」許可だけです。'),
        h('li', null, '目標や補正などのアプリ独自のデータは、このブラウザの中（localStorage）に保存します。自動読み込みのために登録したファイルの情報（どのファイルか）も、このブラウザの中（IndexedDB）にだけ保存します。「設定」タブからいつでも消せます。'),
      ),
    ),
    section(
      null,
      '計算の前提と出典',
      h(
        'ul',
        null,
        h('li', null, '変異の仕組み：', link('https://ark.wiki.gg/wiki/Mutations', 'ark.wiki.gg「Mutations」'), '（2026年12月に確認）。変異の抽選は子1体につき3回・1回2.5%、出どころの親のカウンター合計が20未満のときだけ変異が起きる、など。'),
        h('li', null, 'ASB のファイル形式・色の塗り方・色の定義：', link('https://github.com/cadon/ARKStatsExtractor', 'ARK Smart Breeding のソースコード'), '（MIT ライセンス）。'),
        h('li', null, '色IDと色の対応：ASB のデータを使用。', link('https://ark.wiki.gg/wiki/Color_IDs', 'ark.wiki.gg「Color IDs」'), '（ASA 版）と全件一致することを確認しています。'),
        h('li', null, '生物ごとの変異の対象ステータス・繁殖の時間・ゲーム内部の名前：ASB の種データ（ASA 用データ 97.0.1 版、2026年11月）。どの生物も、移動速度は ASA ではレベルが入らないため対象外です。'),
        h('li', null, '生物ごとに使われる色の部位：ASB の種データ（ASA 用）、', link('https://ark.wiki.gg/wiki/Giganotosaurus', 'ark.wiki.gg「Giganotosaurus」'), '・', link('https://ark.wiki.gg/wiki/Rex', '「Rex」'), '・', link('https://ark.wiki.gg/wiki/Snow_Owl', '「Snow Owl」'), ' の ASA 版の配色欄、arkutils/species-images の色分け用の画像（2026年12月に確認）。'),
        h('li', null, '確率や日数はあくまで目安です。ゲームのアップデートで仕様が変わることがあります。'),
      ),
    ),
    section(
      null,
      'クレジット',
      h(
        'ul',
        null,
        h('li', null, '生物の画像：', link('https://github.com/arkutils/species-images', 'arkutils/species-images'), '（MIT ライセンス、Copyright (c) 2025 arkutils contributors）'),
        h('li', null, '色のデータ：', link('https://github.com/cadon/ARKStatsExtractor', 'ARK Smart Breeding'), '（MIT ライセンス、Copyright (c) 2015 cadon）'),
      ),
      h('p', { class: 'small muted' }, 'ライセンスの全文は、このアプリのリポジトリの THIRD_PARTY_NOTICES.md にあります。'),
    ),
    section(
      null,
      'おことわり',
      h('p', null, 'このアプリは個人が作った非公式のツールです。ARK: Survival Ascended の開発元（Studio Wildcard）や ARK Smart Breeding の開発者とは関係ありません。ARK: Survival Ascended は Studio Wildcard の商標です。'),
    ),
  );
  return frag;
}
