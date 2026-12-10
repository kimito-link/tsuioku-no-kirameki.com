# 追憶のきらめき — 作業索引

ここは常設する判断の核と参照先だけ。リンク先は担当作業の節だけ読み、全文をまとめて読み込まない。
Claude Code は CLAUDE.md からこの索引だけを自動 import する。

## 必ず守ること

- 指示は対応する全プラットフォームのライブ・録画に適用する。確認表も対象全部を出す。
- 有料はマーケ分析 HTML 全体だけ。サポーター月額980円／年額9,800円、14日お試し。
  記録・読み上げ・スマホ等は無料。価格や課金範囲を承認なく変えない。
- 個人データの送信・AI連携は明確なオプトイン。一次保存はローカル。
- りんく＝配信者、こん太＝ファン、たぬ姉＝匿名ガイド。独自キャラなので「ゆっくり」表現は使用可。
- 公開名は「君斗りんくの追憶のきらめき」。内部名をストア説明に出さない。
- 人の表示はサムネ・ID・名前・リンクを分かる限りセットにする。
- 既存の見た目・部品を保ち、根拠のない数字や装飾を足さない。
- 作る前に実コード・既存資産を検索し、目的・対象・復帰方法・検証方法を定める。
- 変更は依頼の範囲だけ。削除・本番反映・マージは明示された権限の範囲で行う。
- 秘密・認証情報・個人の連絡先をコミットしない。
- 他セッションの作業を混ぜない。commit/push 前に存在すれば `.agent/coord.md` を読む。
- 一般のPRでは版番号・dist・自動生成地図を変更しない。現在のPR版管理ルールが旧記録に優先する。

## 作業別の入口

| 作業 | 必要なときだけ読む正本 |
|---|---|
| ファイル・担当を探す | [docs/MAP.md](docs/MAP.md)、[ディレクトリ地図](docs/repo-tree-map.md) |
| 課金・無料の境界 | [課金方針](docs/policies/MONETIZATION.md) |
| UI・文章・CSS | [画面・文章の方針](docs/policies/NO-AI-SLOP.md) |
| 公開・プライバシー・ストア提出 | [従来ルール §2–3](docs/agent-reference/project-rules.md)、[提出文](docs/releases/cws-submission-texts.md) |
| 開発フロー・設計判断・配布 | [従来ルール §4、§7–12](docs/agent-reference/project-rules.md) |
| Claude の実操作・ツール役割 | [Claude 運用詳細](docs/agent-reference/claude-code-details.md) |
| PR・版上げ | [.pending-changelog/README.md](.pending-changelog/README.md) |
| src/lib を編集 | [src/lib/AGENTS.md](src/lib/AGENTS.md) |
| compact反復・MCP・hook修復 | [コンテキスト運用](docs/agent-reference/context-budget.md) |
| 過去セッション | [履歴](docs/agents-session-history-archive.md) |

従来の CLAUDE.md / AGENTS.md 全文は上記の運用詳細に移した。履歴の版数・手順は現在のコードと照合する。
移設した文書を常設ファイルへ `@` import し直さない。必要な節だけ読む。
端末共通ルールは別管理であり、このリポの整理だけで端末全体の入力が減ったとは判断しない。

## 検証と停止

- 常設入力の検査: `npm run check:agent-context`。import先と `.claude/rules` を含め合計300行／24,000文字まで。
- 端末・親フォルダも含む起動前検査: `npm run claude:preflight`。超過したら新しい作業を始めず、示された指示書を整理する。
- 検査そのものの回帰確認: `npm run check:agent-context:selftest`。
- 通常の検証: `npm run verify:cc`（ログは `.artifacts/verify-cc.log`）。対象に応じて `npm run test:cc` / `npm run typecheck`。
- 拡張を変えたときは `npm run verify:extension` で実機相当を確かめる。人へ確認作業を転嫁しない。
- 公開文書のリンク変更は `npm run site-health:check`、共有lib変更は `npm run impact-check`。
- compact が短い間隔で続いたら同じ会話を再開し続けない。入力源を減らしてから短い引継ぎで新規会話にする。
