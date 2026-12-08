# 生物の追加手順

ヌマブリに新しい生物を追加するときの手順です。
生物ごとの情報は **`js/species/` フォルダーの1ファイル** にまとまっていて、ほかのファイルを直す必要はほとんどありません。

## 全体の流れ

1. 生物の情報を調べる（下の「調べること」）
2. 画像を2枚、`img/species/` に入れる
3. 生物の設定ファイルを `js/species/` に1つ作る
4. 一覧（`js/species/index.js`）に1行足す
5. 動作確認して公開する

## 1. 調べること

| 項目 | 調べ方 |
|---|---|
| ゲーム内部の名前（種の識別名） | ASB の種データ（`ASA-values.json` と `values.json`）で、その生物の `blueprintPath` を探す。ASB のライブラリファイルの `speciesBlueprint` にも同じ名前が記録される。 |
| 変異の対象ステータス | ASB の種データで、`fullStatsRaw` が空でないステータスのうち、`skipWildLevelStats` に含まれないもの。気絶値（2）と移動速度（9）は対象外。ASA ではふつう `skipWildLevelStats` が 512 で、移動速度が外れる。 |
| 使われている色の部位 | ASB の種データの `colors`（ASA 用データを優先）で、名前があり、`invisible` でない部位。wiki（ark.wiki.gg）の ASA 版の配色欄と、色分け用の画像（下の「2. 画像」）でも確かめる。 |
| 部位の名前 | ASB の ASA 用データの名前を基本にする。画像の色分けと合っているかも確かめる。 |
| 繁殖の時間 | ASB の種データの `breeding`（卵の時間 `incubationTime`、成長の時間 `maturationTime`、交配の間隔 `matingCooldownMin` / `matingCooldownMax`）。ASA 用データに `breeding` がなければ `values.json` の値を使う。 |
| 混ぜてはいけない別の種類 | ASB の種データで、似た名前の生物（TEK 種と通常種、R 種、ミッション用など）を探す。ゲーム内部の名前が違えば、自動で別の種類として扱われる。 |

ASB の種データは https://github.com/cadon/ARKStatsExtractor の `ARKBreedingStats/json/values/` にあります。

## 2. 画像

1. https://github.com/arkutils/species-images の `images/` から、その生物の ASA 用の2枚を探す
   - `<英語名>_ASA.png`（元の画像）
   - `<英語名>_ASA_m.png`（色分け用の画像。部位0＝赤、1＝緑、2＝青、3＝水色、4＝黄、5＝赤紫）
   - `_v1` などが付いたものはポーズ違い。ほかの生物と同じ横向きのものを選ぶ
2. `img/species/` に、英小文字とハイフンの名前で入れる（例：`snow-owl.png` と `snow-owl_m.png`）

## 3. 生物の設定ファイルを作る

`js/species/tek-rex.js` などをコピーして、`js/species/<生物のid>.js` を作り、中身を書き換えます。

| 項目 | 意味 | 例 |
|---|---|---|
| `id` | 生物の名前（英小文字とハイフン）。設定の保存に使うので、一度決めたら変えない | `'snow-owl'` |
| `nameJa` | 画面に出す日本語名 | `'雪フクロウ'` |
| `nameEn` | 英語名 | `'Snow Owl'` |
| `shortNameJa` | 切り替えボタンに出す短い名前 | `'雪フクロウ'` |
| `blueprints` | ゲーム内部の名前（種の識別名）。ASB のファイルの `speciesBlueprint` と同じもの | `['/Game/Extinction/Dinos/Owl/Owl_Character_BP.Owl_Character_BP']` |
| `separateFrom` | 「別の種類として扱うもの」として画面に出す名前（説明用） | `['R-雪フクロウ']` |
| `mutableStats` | 変異の対象ステータスの番号（0 体力、1 スタミナ、3 酸素量、4 食料、7 重量、8 近接攻撃力、10 耐性、11 作業速度） | `[0, 1, 3, 4, 7, 8]` |
| `colorRegions` | 使われている色の部位（番号と名前）。使われていない部位は書かない | `[{ index: 0, nameJa: '体と翼', nameEn: 'Body & Wing' }, …]` |
| `image` | 2枚の画像の場所 | `{ base: 'img/species/snow-owl.png', mask: 'img/species/snow-owl_m.png' }` |
| `imageNote` | 色のプレビューの下に出す注意書き。なければ `null` | `'変身前の本来の姿です。変身中の見た目とは異なります。'` |
| `breeding` | 繁殖の時間（秒、サーバー倍率1倍） | `{ incubationSec: 10587.3883, maturationSec: 196078.431, matingCooldownMinSec: 64800, matingCooldownMaxSec: 172800 }` |

確率の計算では、`mutableStats` の数（例：6種類なら 1/6）がそのまま使われます。
カラー厳選の一覧・選択・ロードマップには、`colorRegions` に書いた部位だけが出ます。

## 4. 一覧に足す

`js/species/index.js` に、`import` の行と、`SPECIES_LIST` への追加をします。
`SPECIES_LIST` の順番が、画面上部の切り替えボタンの並び順になります。

```js
import snowOwl from './snow-owl.js';

export const SPECIES_LIST = [tekGiganotosaurus, tekRex, enigmasaur, snowOwl];
```

同じゲーム内部の名前を2つの生物に書いてしまうと、アプリの起動時にエラーになって気付けるようにしてあります。

## 5. 動作確認と公開

1. 動作確認用の架空データに、その生物を足す（`tools/make-sample.py` を直して実行すると `sample/sample-library.json` ができる）
2. テストを実行する：`node --test tests/*.test.mjs`
3. 手元で開いて確かめる：`python3 -m http.server 8000` を実行し、`http://localhost:8000/` を開く
   - 画面上部の「生物」の行に、新しい生物のボタンが出る
   - 「カラー厳選」で、画像に色が付き、使われている部位だけが出る
4. 用語集の「部位」の説明は、設定ファイルから自動で作られる。README の「対応している生物」の表は手で更新する
5. `js/ui/aboutView.js` のバージョンと、`sw.js` の `CACHE` の名前を上げてから公開する

## 守ること

- 実物の ASB のファイル（`*.asb`）は、仲間の個体情報を含むのでリポジトリに入れない（`.gitignore` で除外済み）
- ASB のファイルは読むだけで、書き換えない
- 読み込んだファイルを外部に送らない
