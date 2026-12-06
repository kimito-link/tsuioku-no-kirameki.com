@AGENTS.md

# GEMINI.md — Gemini CLI / Antigravity 向けの入口

本物のルールは [AGENTS.md](AGENTS.md)(上の `@AGENTS.md` で読み込まれる)。ここは入口だけ。

## AI っぽい作りにしない(必ず守る・正本: [docs/policies/NO-AI-SLOP.md](docs/policies/NO-AI-SLOP.md))

- 紫グラデ・すりガラスのカード・片側だけの線+角丸・絵文字の乱発・根拠の薄い数字・同じ案内の繰り返し・余計な一言をしない。迷ったら既存の追憶の画面に合わせる(今の見た目はりんくが気に入っている。大きく変えるならりんくの OK)。
- 文章はポエム調の見出し・「〜を、〜。」の読点構文・水増しをしない。
- CSS は `rgb(0 0 0 / 50%)`・`(width <= 600px)`・丸めた値(0.3s・scale(1.1))。HTML は `<dialog>`・`<fieldset>` など標準要素で、ARIA を重ねない。JS は対応済み機能の有無で分岐しない。
- `npm run check:ai-slop` が機械で見られる項目の増加を止める(既存はラチェット)。

## 課金の方針(必ず守る・正本: [docs/policies/MONETIZATION.md](docs/policies/MONETIZATION.md))

- 有料は「マーケ分析レポート(マーケ HTML)」だけ。レポート全体に関所1つ(全サービス共通)。
  プラン名「サポーター」月額 980 円 / 年額 9,800 円(税込)・Stripe 外部決済・14 日お試し。
- それ以外(記録・読み上げ・スマホ・YouTube と他サービス対応など)は全部無料。
- 投げ銭・スマホだけの有料化・アプリ内の購入導線はやらない。範囲や価格はりんくの OK なしに変えない。
