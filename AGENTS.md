# AGENTS.md — AI（コーディングエージェント・チャット AI）向けの説明

このリポジトリは、ブラウザだけで動く動画編集ツール KIRIBARI です。AI が関わる場面は2つあります。

## 1. 動画のテロップ・演出を作る（プロジェクト JSON を書く）

- 利用者が保存した `*.kiribari.json` を読み、`telops` / `effects` / `styles` を書き換えてください。仕様は [docs/PROJECT_FORMAT.md](docs/PROJECT_FORMAT.md)。
- `media` / `clips` / `audio` は利用者の素材と結び付いているので、頼まれない限り変えないでください（`media` の `name` と `size` は変えない）。
- 時間は秒。動画の長さは `clips` の `out - in` の合計です。テロップは 1秒あたり 6〜8文字 で読める長さにし、重なるときは `position` を変えます。
- デッドゾーン（画面の端・上下・右のボタン列）に置いてはいけないもの: 字幕・タイトル・注釈・出典・数字・大事な挿絵や図・情報が写った画像。挿絵はテロップに `media` を付けて置き、飾りだけ `important: false` にします。人物・キャラの絵は `keep: "face"` などで顔だけ内側に置けば、体は端にかかってよい（顔をボタンや画面の端に重ねない）。背景・飾り・粒子の演出は端にかかってかまいません。
- 縦 9:16（ショート動画）が基本です。1枚は 1行10〜12文字・2行までにし、長い文は意味で分けます（小さくして詰め込まない）。デッドゾーン（画面の端・アプリのボタンの下）は目安で、必ず守るものではありません。`position` で置けば画面の真ん中を中心に端だけ空けて置かれます。`x` / `y` を書いたものはその位置のまま（押し戻さない）。使う人がデッドゾーンを気にしなくてよいこと、見た目が自然なことを優先します。
- BGM の拍は `media[].beats`（`bpm` と `offset`）から計算できます: 表拍 = `audio.start + (offset + n*60/bpm - audio.in)`、裏拍 = 表拍 + 半拍。
- 書いたあとは `node tools/kiribari.js check 動画.kiribari.json` で確かめ、エラー・注意がなくなるまで直してください（読む速さ・行数・重なり・画面の外・動画の長さ）。`summary` で時間割と拍、`styles` でスタイル名、`apply` で AI の返事の取り込み、`fix` で正しい形への直しができます。通信はしません。

## 2. ツール本体を直す・部品を足す

- ビルド: `python build.py`（`src/*.js` を名前順につないで `index.html` を作る）。npm は使いません。
- テスト: `node tools/test_core.js`。変更のあとは必ずビルドとテストを通し、`index.html` もコミットしてください（GitHub Pages がそのまま配信するため）。
- **方針（必ず守る）**: 実行時に外部と通信するコード（fetch・CDN・解析・API 呼び出し）を入れない。AI との連携は「文章をコピー → 返事を貼る」だけ。
- セーフゾーン（目安）: 9:16 でテロップを描く処理を変えたら、`safeZoneIssues()` のテスト（`position` で置いたものが動き・手ブレ込みで範囲を出ない）が通ることを確かめてください。確認用の枠はプレビューだけに描き、書き出しには入れません。
- 決まった結果を出すこと: 描画は時刻 `t` だけで決まる純粋な関数にし、乱数は `hash01()` / `noise1()` を使います（`Math.random()` は禁止。プレビューと書き出しで絵が変わるため）。

### テロップのスタイルを足す

`src/03_styles.js` の `STYLE_PRESETS` に1行足します。

```js
myStyle: P('演出', '表示名', { size: 80, color: '#fff', stroke: '#000', strokeWidth: 10, deco: 'sparkle', animIn: 'pop' }),
```

使える項目は `BASE_STYLE` と `STYLE_FIELDS`。テストが「全スタイルに label があり、値が正しいこと」を確かめます。

### 形・飾り・動きを足す

- 形（吹き出しなど）: `SHAPES` に名前を足し、`src/04_telop.js` の `drawShape()` に描き方を足す。
- 飾り: `DECOS` と `drawDeco()`（`layer` が `'back'` なら文字の後ろ、`'front'` なら前）。
- 登場・退場: `ANIMATIONS` に `apply(s, p)` を足す（`p` は 0→1）。表示中の動きは `LOOPS` に `apply(s, lt, seed, len)`。

### エフェクトを足す

`src/05_effects.js` の `EFFECTS` に項目を足し、次のどれかに処理を書きます。

- `cameraAt()` … 画面全体の揺れ・ズーム（映像とテロップにかかる）
- `contentFilterAt()` … 映像にかける CSS フィルター
- `drawRegionEffects()` … 範囲を写して加工（ブラー・モザイク）
- `drawOverlayEffects()` … 一番上に重ねる（粒子・フラッシュなど）

拍に合わせるものは `beat: true` を付け、`beatHit(p, e, t, decay)` を使います。

### ファイルの役割

| ファイル | 役割 |
|---|---|
| `src/01_util.js` | 共通の小さな関数（時間の読み書き、決まった乱数、イージング） |
| `src/02_project.js` | データの形と読み込み時のチェック、時間の計算 |
| `src/03_styles.js` | スタイル・位置・アニメーション・動きの一覧 |
| `src/04_telop.js` | テロップ1枚の描画（形・飾り） |
| `src/05_effects.js` | エフェクト |
| `src/06_beats.js` | 拍の検出、テロップの拍合わせ |
| `src/07_srt.js` | 字幕ファイル |
| `src/08_ai.js` | AI に渡す文章、返事の読み込み |
| `src/09_cuts.js` | ジェットカット（無音を探して詰める） |
| `src/10_media.js` | 素材ファイル、IndexedDB |
| `src/11_render.js` | 1コマの描画（プレビューと書き出しで共通） |
| `src/12_mp4.js` | MP4 の組み立て |
| `src/13_export.js` | 書き出し |
| `src/14_checks.js` | ショートの確認（セーフゾーンのはみ出し・長さ） |
| `src/20_app.js` 〜 `src/99_main.js` | エディタの画面 |
