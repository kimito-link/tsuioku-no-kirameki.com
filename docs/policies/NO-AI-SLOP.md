# AI っぽい作りにしない — 正本

> どの AI(Claude Code / Codex / Cursor / Antigravity・Gemini / Grok / Copilot など)も、画面・文章・CSS・HTML・JS を書く前にここを読む。
> AGENTS.md・CLAUDE.md・GEMINI.md・`.cursor/rules/no-ai-slop.mdc`・`.github/copilot-instructions.md` はここを指しているだけ。
>
> 決めた人: りんく(2026-12-06)。元にした資料: 池田泰延「AIで失敗しがちなHTMLコーディング」(ICS・2026-12-05)
> https://speakerdeck.com/clockmaker/261205-ai-slop

## 1. 前提

- **今の追憶の見た目はりんくが気に入っている。** この決まりは「新しく書くものを AI っぽくしない」ためのもの。既存画面の配色・配置を大きく変える直しは、りんくに見せて OK をもらってから。
- 下の NG を避けるだけだと、AI は別の定番(ベージュ背景+赤茶の明朝体など)に置き換えるだけになる。**迷ったら既存の追憶の画面に合わせる。** 色はその画面ですでに使っている変数・色から選び、新しい配色を足さない。
- コードは量を増やさない。要らない分岐・属性・装飾を消すのも直しのうち。

## 2. 見た目

| 避ける | 代わりに |
|---|---|
| 紫〜青紫のグラデーション、すりガラス(`backdrop-filter`)の半透明カード | その画面の既存の単色・既存の変数 |
| 片側だけの太い線(`border-left: 4px`)と角丸を組み合わせたカード | 線か角丸のどちらか。区切りが要るなら余白か見出し |
| 見出し・ボタン・項目ごとに絵文字を付ける | 文字だけ。キャラの顔・既存アイコンがある所はそれ |
| 根拠の薄い数字(「98% が満足」「3倍速い」) | 記録・実測から出した数字だけ(MEMORY「数字を作らない」) |
| 同じ案内を1ページに何度も出す(例「記録はこのパソコンの中」が何か所も) | 1か所に書き、ほかはそこへのリンク |
| 余計な一言(「ぜひ試してみてください!」「安心してお使いいただけます」) | 書かない |
| 日本語の字間を広げる(`letter-spacing` を本文に)・語の途中での改行 | 本文の字間は既定のまま。見出しは `word-break: auto-phrase` か `<wbr>` |

## 3. 文章(画面・LP・記事・ストア文・リリースメモ)

- **ポエム調の見出しにしない。** 「届いていたかな、って思ったこと」ではなく「来てくれた人を振り返る」のように、何ができるかを書く。
- **「〜を、〜。」「〜から、〜。」の読点で間を作る書き方をしない。** 「次の配信から、こう変わります」→「次の配信で変わること」。
- 水増ししない。同じ話を別の言い方でもう一度書かない。1段落1つのこと。
- 開発の言葉(race・fail-open・後補完 など)を利用者向けの文に出さない。

## 4. CSS

| 避ける | 書き方 |
|---|---|
| `rgba(0, 0, 0, 0.5)` のカンマ区切り | `rgb(0 0 0 / 50%)` |
| `@media (max-width: 600px)` と `(min-width: 601px)` の組 | `@media (width <= 600px)` / `(width > 600px)` |
| `0.31s`・`310ms`・`scale(1.078)` のような細かい値 | `0.3s`・`300ms`・`scale(1.1)`。100ms 以上は 50ms 刻み、それ未満は 10ms 刻み |
| `.card` と `.card:hover` のようにクラス名を繰り返す | 新しく書く規則はネスト(`&:hover`)でよい。既存を書き換えるためだけの直しはしない |
| スクロール量を JS で読んで幅や色を書き換える | `animation-timeline: scroll()` / `view()` |

## 5. HTML とアクセシビリティ

- モーダルは `<div role="dialog" aria-modal="true">` を自作せず `<dialog>` と `showModal()`。拡張の画面(Chrome だけで動く)では `command` / `commandfor` で JS なしに開閉してよい。
- **間違った ARIA より、無いほうがよい。** 標準要素で表せるものに role を付けない(`<button role="button">`・`<header role="banner">`)。`<nav aria-label="メインナビゲーション">` のように役割名を名前に重ねない。
- ラジオやチェックの組は `<div role="group" aria-labelledby>` ではなく `<fieldset>` と `<legend>`。
- **作ったら、キーボードだけ(Tab・Enter・Esc)で操作でき、スクリーンリーダーで読み上げが二重にならないことを自分で確かめる。**

## 6. JavaScript

- 主要ブラウザが対応済みの機能に、無いとき用の分岐を書かない。`ResizeObserver`・`IntersectionObserver`・`MutationObserver`・`AbortController`・`fetch`・`structuredClone`・`queueMicrotask` などはそのまま使う。
- 機能の判定がどうしても要るときは `CSS.supports()` の1行で済ませる。
- 他サイトのページ(ニコ生・YouTube など)の DOM や API の形が変わる前提の守り(AGENTS.md §3.6)は、ここで言う「余計な分岐」ではない。消さない。

## 7. 機械で見る項目(`npm run check:ai-slop`)

`scripts/check-ai-slop.mjs` が `extension/`・`extension-youtube/src/`・`src/`・`app/`・`tsuioku-no-kirameki/` を見て(dist などの生成物は除く)、ファイルごと項目ごとの数を `scripts/ai-slop-baseline.json` と比べる。
**増えたら赤**(CI と `verify:cc`)。減ったら `node scripts/check-ai-slop.mjs --write-baseline` で下げる。場所は `--list <項目ID>`。

| 項目ID | 見るもの |
|---|---|
| `color-comma` | `rgba(…, …)`・`hsl(…, …)` のカンマ区切り |
| `media-minmax` | `(max-width:` / `(min-width:` などのメディアクエリ(`matchMedia` の文字列も) |
| `fine-duration` | `transition` / `animation` の細かすぎる時間 |
| `fine-scale` | 小数3桁以上の `scale()` |
| `div-dialog` | `role="dialog"` / `aria-modal` の自作モーダル |
| `redundant-role` | 要素と同じ role の重ね |
| `nav-label-repeat` | nav の名前に「ナビ」「メニュー」を重ねる |
| `supported-fallback` | 対応済み機能の有無で分岐する `typeof` / `in window` |

理由があって残すとき(試験環境に無い API の分岐など)は、その行に `slop-ok: 理由` を書く。理由の無い `slop-ok` は書かない。

機械で見られない項目(見た目・文章・繰り返し)は、PR を出す前にこの文書の 2〜3 節を自分で読み直して確かめる。
