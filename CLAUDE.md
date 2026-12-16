@AGENTS.md

# Claude Code の入口

常設ルールは上の短い索引だけ。詳細は AGENTS.md の表から担当する節を読む。
従来の本文は [Claude 運用詳細](docs/agent-reference/claude-code-details.md) に移した。
リンク先全体を起動時に読み込まず、過去会話・画像・ログも必要な範囲だけ取得する。

作業前に `npm run claude:preflight` を実行する。
合計300行／24,000文字を超えた場合は、指示を整理するまで作業を止める。
端末共通の指示やMCPはこのリポだけでは置き換わらない。
復旧・必要時だけのMCP・hook修復は [コンテキスト運用](docs/agent-reference/context-budget.md) を参照。
