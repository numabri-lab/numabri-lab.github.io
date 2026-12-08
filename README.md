# ARK ヌマート ブリーディング（ヌマブリ）

ARK: Survival Ascended（ASA）向けのブリーディング支援ツールです。
名前は ARK Smart Breeding（スマブリ）のもじりで、「ARK の沼にどっぷりハマるための道具」という意味をこめています。

**使う：** https://numabri-lab.github.io/

## できること

- **変異ブリーディング**：ARK Smart Breeding（ASB）のライブラリファイルを読み込み、名前の先頭に目印（初期値「親_」）を付けた厳選済みの親（積み上げ用オスとメス代表）から、選んだステータスの個体値・変異の進み具合・準備状況・変異が出る確率（クリーンなメスの頭数を入力）を表示します。127回（変異レベル254）までの道のりと、オーバーフロー（OF）の計算も案内します。
- **カラー厳選**：手持ちの恐竜が持っている色から目標の配色を選ぶと、画像で配色を確かめられ、目標の配色を作るための交配の順番（どのオス × どのメスか、確率、試す回数の目安）を計算します。「色を付けたい個体」（完成個体）を選ぶと、色の土台作りから仕上げの交配まで（守りたいステータス・色・性別の確率つき）を案内します。
- **自動読み込み**（パソコン版の Chrome・Edge）：一度選んだ ASB のファイルを覚えておき、アプリを開くたびに最新の内容を自動で読み直します。OneDrive などで仲間と共有しているファイルの更新もそのまま反映されます。画面右上の「再読み込み」でいつでも読み直せます。
- **アプリとしてインストール**：パソコンにインストールして、ふつうのアプリのように使えます。

いまは **TEK ギガノトサウルス** に対応しています（順次追加予定）。

## データの扱い

- 読み込んだファイルはブラウザの中だけで処理し、外部へは送信しません。
- ASB のファイルを書き換えることはありません。
- 目標や補正などのアプリ独自のデータは、ブラウザの中（localStorage）にだけ保存します。
- 自動読み込みで求めるのは「読む」許可だけです。登録したファイルの情報（どのファイルか）は、ブラウザの中（IndexedDB）にだけ保存します。

## 開発者向けメモ

- ビルド不要の静的サイトです（HTML / CSS / JavaScript のみ）。GitHub Pages（main ブランチ / ルート）で公開しています。
- 手元で動かす：`python3 -m http.server 8000` を実行し、`http://localhost:8000/` を開きます。
- テスト：`node --test tests/*.test.mjs`
- 色の表：`tools/build-colors.py` で ASB の値ファイルから `js/data/colors.js` を作っています。
- 動作確認用の架空データ：`sample/sample-library.json`（`tools/make-sample.py` で作成）
- 実物の ASB ファイル（`*.asb`）は仲間の個体情報を含むため、`.gitignore` で除外しています。リポジトリに入れないでください。

## クレジット

- 恐竜の画像：[arkutils/species-images](https://github.com/arkutils/species-images)（MIT ライセンス）
- 色のデータと色の塗り方：[ARK Smart Breeding](https://github.com/cadon/ARKStatsExtractor)（MIT ライセンス）
- ゲームの仕様：[ARK Wiki（ark.wiki.gg）](https://ark.wiki.gg/)

ライセンスの全文は [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にあります。

このアプリは個人が作った非公式のツールです。Studio Wildcard および ARK Smart Breeding の開発者とは関係ありません。
