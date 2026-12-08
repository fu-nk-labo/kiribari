# プロジェクト JSON の仕様（format: `kiribari-project` / version 1）

KIRIBARI の編集内容はすべて1つの JSON で表せます。「保存」で書き出したファイル（`*.kiribari.json`）も、AI に書かせる返事も、この形です。
読み込むときは必ずチェックされ、足りない値は既定値で補い、範囲外の値は直し、使えない値は警告を出して無視します。

```json
{
  "format": "kiribari-project",
  "version": 1,
  "title": "カレー動画",
  "canvas": { "width": 1080, "height": 1920, "fps": 30, "background": "#000000", "safeArea": "natural" },
  "media":   [ { "id": "m1", "name": "a.mp4", "size": 1234567, "kind": "video", "duration": 12.5, "width": 1920, "height": 1080 },
               { "id": "m2", "name": "bgm.mp3", "size": 345678, "kind": "audio", "duration": 95.2, "beats": { "bpm": 128, "offset": 0.19 } } ],
  "clips":   [ { "id": "c1", "media": "m1", "in": 2.0, "out": 8.5, "volume": 1, "fit": "blur", "zoom": 1, "panX": 0, "panY": 0 } ],
  "audio":   [ { "id": "a1", "media": "m2", "start": 0, "in": 0, "out": 60, "volume": 0.7, "fadeIn": 0, "fadeOut": 1 } ],
  "telops":  [ { "id": "t1", "start": 0.5, "end": 3.0, "text": "今日は\nカレーを作ります", "style": "title" } ],
  "effects": [ { "id": "e1", "type": "impact", "start": 5.0, "end": 5.8, "strength": 1 } ],
  "styles":  { "mine": { "base": "yellow", "color": "#ff3355", "shape": "bubble", "tail": "bottom-right" } }
}
```

時間はすべて**秒**（小数可）。`"1:23.5"` や `"00:01:23,500"` の文字列でも読めます。

## canvas

| 項目 | 意味 |
|---|---|
| `width`, `height` | 出力の大きさ（偶数に丸める。16〜4096） |
| `fps` | 1秒あたりのコマ数（1〜120） |
| `background` | 映像がないところの色 |
| `safeArea` | 縦 9:16 のとき、`position` で置くテロップを収める範囲（1080×1920 での目安。必ず守るものではなく、`x`・`y` を書いたものはその位置のまま）。`natural`（既定）= 真ん中そろえで端だけ空ける 左54・上192・右1026・下1728、`both` = TikTok・YouTube ショートのボタンも避ける 左84・上405・右808・下1382、`tiktok` = 左84・上304・右808・下1536、`youtube` = YouTube ショート 左80・上405・右848・下1382、`none` = 使わない。9:16 以外の画面では使われない |

## media（素材）

ファイルそのものは入りません。`name` と `size` で、ブラウザに保管したファイルや読み込み直したファイルと結び付けます。
`kind` は `video` / `audio` / `image`。`beats` は BGM の拍（`bpm` と、素材の頭から最初の拍までの秒 `offset`）。

## clips（メインの映像トラック）

並べた順に**隙間なく**再生されます。`in`〜`out` は素材のどこを使うか（画像は `in` = 0、`out` = 表示秒数）。
`fit` は `contain`（全体を表示）/ `blur`（全体を表示＋ぼかし背景。縦の画面に横の動画を置くとき）/ `cover`（画面を埋める）/ `safe`（大事な画面：全体をセーフゾーンの中に収め、周りはぼかし）/ `split`（上下に分ける：上に映像全体、下に `cam` の部分を大きく。`cam` は `br` `bl` `tr` `tl` `center` か `[x, y, 幅, 高さ]`（元の映像に対する割合）、`splitRatio` は上の割合 0.3〜0.8）。`zoom`（1〜4）で拡大、`panX` / `panY`（-1〜1）ではみ出した分のどこを見せるか（-1 = 左・上の端、1 = 右・下の端）。映像があるとき、**動画の長さ = クリップの合計**です。

## audio（音声トラック）

`start` からタイムラインに置きます。`in`〜`out` は素材のどこを使うか。`fadeIn` / `fadeOut` は秒。

## telops（テロップ）

| 項目 | 意味 |
|---|---|
| `start`, `end` | 表示する時間（`end` の代わりに `duration` でも可） |
| `text` | 文字（必須）。改行は `\n`。`{言葉}` と囲むと、その言葉だけ `hiColor` の色になる（強調。1枚に1か所まで） |
| `style` | スタイル名（組み込み約60種か、`styles` に書いた独自スタイル）。省略時 `default` |
| `position` | `bottom` `lower` `center` `upper` `top` `top-left` `top-right` `left` `right` `bottom-left` `bottom-right` |
| `x`, `y` | 自由な位置（画面に対する割合。0〜1。テロップの中心）。`position` より優先 |
| `animIn`, `animOut` | 登場・退場: `none` `fade` `pop` `zoom` `impact` `bounce` `slide-up` `slide-down` `slide-left` `slide-right` `typewriter` `wipe` `spin` `blur` `stretch` `flip` |
| `loop` | 表示中の動き: `none` `float` `pulse` `shake` `tremble` `wobble` `swing` `blink` `flicker` `rainbow` `flow`（右から左へ流れるコメント） `karaoke`（読む所に `accent` の色が付く） |
| `animDuration` | 登場・退場の長さ（秒。既定 0.35） |
| `se`, `seVolume` | 出るときに鳴らす効果音と大きさ（effects の一覧と同じ） |
| スタイルの項目 | 下の「スタイルの項目」をテロップに直接書くと、その1枚だけ上書き |

### 組み込みスタイル

- 基本: `default` `yellow` `red-edge` `blue-edge` `pink-edge` `green-edge` `subtitle` `cinema` `title` `mincho` `outline` `hand`
- 帯・枠: `band` `news` `name` `pill` `box-yellow` `box-red` `frame` `marker` `ribbon` `sticky` `board` `warning`
- 吹き出し: `bubble` `bubble-r` `bubble-dark` `oval` `thought` `shout` `cloud` `chat-green` `chat-gray` `comment` `whisper` `question`
- 演出: `neon-pink` `neon-blue` `gold` `fire` `ice` `rainbow` `kaan` `dokan` `kirakira` `love` `music` `horror` `glitch` `cyber` `pop3d` `popshadow` `retro` `cute` `manga` `celebrate` `halo` `sad`

一覧と見た目は `src/03_styles.js` の `STYLE_PRESETS` が正です。

### スタイルの項目

| 項目 | 型 | 意味 |
|---|---|---|
| `base` | 文字 | 元にする組み込みスタイル（`styles` の中だけ） |
| `label`, `cat` | 文字 | 表示名・分類（ギャラリー用） |
| `font` | 文字 | CSS のフォント指定 |
| `size` | 8〜400 | 文字の大きさ（画面の短い辺が 1080px のときの px） |
| `weight` | 100〜900 | 太さ |
| `bold` | 0〜30 | 文字をさらに太らせる（文字の色で縁取る。ショート向けの極太） |
| `hiColor` | 色 | `{言葉}` で囲んだ言葉の色（既定 `#ffe500`） |
| `italic` | true/false | 斜体 |
| `color` | 色 | 文字の色 |
| `gradient` | 色の配列 | 上から下へのグラデーション（2〜5色） |
| `stroke`, `strokeWidth` | 色, 0〜80 | フチ |
| `outerStroke`, `outerStrokeWidth` | 色, 0〜60 | フチの外側のフチ（二重フチ） |
| `glow`, `glowSize` | 色, 0〜120 | 発光（ネオン） |
| `shadow`, `shadowX`, `shadowY`, `shadowBlur` | 色, 数 | 影（`shadowBlur: 0` でくっきりした影） |
| `depth`, `depthSize` | 色, 0〜60 | 立体（押し出し） |
| `glitch` | true/false | 色ズレ |
| `lineHeight`, `letterSpacing`, `rotate`, `align` | 数, 数, 度, `left`/`center`/`right` | 行の高さ・字間・傾き・揃え |
| `shape` | `none` `box` `pill` `band` `tag` `frame` `marker` `ribbon` `sticky` `stripes` `bubble` `oval` `thought` `shout` `cloud` `chat` | 文字の後ろの形 |
| `fill`, `border`, `borderWidth`, `dashed`, `radius`, `padding`, `accent` | | 形の色・枠・角の丸み・余白・差し色 |
| `tail` | `none` `bottom-left` `bottom` `bottom-right` `top-left` `top` `top-right` `left` `right` | 吹き出しのしっぽ |
| `deco`, `decoColor` | `none` `sparkle` `fire` `hearts` `notes` `burst` `speed` `confetti` `rays` | 飾り |
| `animIn`, `animOut`, `loop`, `position` | | このスタイルの既定の動きと位置 |
| `vertical` | false | 縦書き（右の列から書く） |

### 挿絵（画像を重ねる）

テロップに `"media"`（画像素材の id）を書くと、文字の代わりにその画像を置きます。`"imgW"` は幅（画面の幅に対する割合 0.05〜1、既定 0.5）、`"text"` は名前。
`"important": false` を書いたものは「飾り」で、セーフゾーンの外（画面の端・ボタンの下）にかかってもかまいません。書かなければ大事なものとして、セーフゾーンの中に収めます。
人物・キャラの絵は `"keep"` で「必ず見せる部分」を決められます。その部分だけをセーフゾーンの中に置き、残り（体・背景）は画面の端やボタンの下にかかってかまいません。
名前（`"all"` 全体・既定 / `"face"` 顔のあたり / `"top"` 上半分 / `"center"` 真ん中 / `"bottom"` 下半分）か、画像の中の割合 `[左, 上, 右, 下]` で書きます。

```json
{ "start": 2, "end": 5, "media": "m3", "imgW": 0.6, "style": "img-card", "position": "center", "text": "料金表" }
{ "start": 5, "end": 8, "media": "m4", "imgW": 0.9, "style": "img", "position": "bottom-right", "keep": "face", "text": "キャラ" }
```
| `keepColor` | false | エフェクト `grayout`（灰色に沈める）のときも色を残す |

## effects（画面全体の演出）

| 項目 | 意味 |
|---|---|
| `type` | 下の一覧 |
| `start`, `end` | 時間 |
| `strength` | 強さ（0〜3。既定 1） |
| `x`, `y`, `w`, `h` | `blur` / `mosaic` の範囲（画面に対する割合。左上が `x`,`y`）。省くと画面全体 |
| `sync` | 拍に合わせるもの（`pulse` `beat-shake` `beat-flash`）で、`beat`（表拍）/ `offbeat`（裏拍）/ `both` |
| `color` | フラッシュ・粒子などの色 |
| `x`, `y`（寄る先） | `snap-zoom` `punch` `zoom-in` `zoom-out` `impact` `lines` で、寄る先（顔など。画面に対する割合）。集中線はそこへ集まる |
| `se`, `seVolume` | 始まりで鳴らす効果音と大きさ（0〜2。既定 1）。下の一覧 |

`type`: `shake`（手ブレ）`impact`（衝撃・カーン）`zoom-in` `zoom-out` `punch` `pulse`（拍でズーム）`beat-shake` `beat-flash` `blur` `mosaic` `flash` `fade-black` `mono` `sepia` `vignette` `rgb-shift` `sparkle` `fire` `confetti` `snow` `petals` `hearts` `lines`（集中線）`snap-zoom`（顔アップ・一瞬で寄る）`zoom-trans`（ズームで場面転換。カットの切れ目をまたいで置く）`invert`（ネガ反転）`bars`（映画の黒帯）`speed`（スピード線）

効果音 `se`: `don`（ドン）`kaan`（カーン）`boom`（ドカーン）`dedon`（デデン）`chan`（ジャン）`whoosh`（シュッ）`hyun`（ヒュン）`pop`（ポン）`pico`（ピコン）`kira`（キラーン）`pinpon`（正解）`bubu`（不正解）`zun`（ズーン）`boyon`（ボヨヨン）`glitch`（ザザッ）`shutter`（カシャ）。音のファイルは使わず、ツールの中で合成します。テロップにも書けます（出るときに鳴る）。

## AI の返事として読み込める形

「✦ AIでテロップ」の②には、次のどれでも貼れます。

- `{"telops": [...], "effects": [...], "styles": {...}}`（どれか1つ以上）
- テロップの配列 `[...]` だけ
- SRT / WebVTT の字幕
- プロジェクト全体の JSON（テロップ・エフェクト・スタイルだけを取り込む）

前後の説明文やコードブロックの印（```）、最後の余分なカンマは無視されます。動画の長さを超えるものは切るか飛ばし、警告に出します。
