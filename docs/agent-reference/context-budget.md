# compact 反復の復旧と予防

## 何が起きたか

2026-12-10 の会社PCログで、同じ会話に自動compact 142回、別会話に35回を確認した。
常設指示は約7.3万文字、環境・MCPの説明は約11万文字、ツール定義は59個。
compact 後の実入力も約16.6万tokensに戻り、3ターン以内の再充填を繰り返していた。
これはローカルログに基づく観測で、請求額の計算や全環境での再現を意味しない。

## この変更の境界

- CLAUDE.md / AGENTS.md は短い索引にし、以前の全文を同じフォルダの `claude-code-details.md` / `project-rules.md` に保持した。
- 詳細への通常のMarkdownリンクは自動importしない。必要な節だけ読む。
- `.mcp.json` の既定サーバーは0個。以前の設定は `mcp-previous.json` に保持した（実行用ではない）。
- プロジェクトの設定はユーザー共通のMCP・Desktopのコネクタ・親フォルダのCLAUDE.mdを消さない。
  11万文字の説明すべてがこのリポ由来だったと解釈しない。
- 共通指示の肥大化は `claude:preflight` と UserPromptSubmit hook が検出して停止する。
  検査対象の共通指示も短い索引へ整理するまでは、会社PCで停止するのが正しい動作。
  共通ファイルを書き換える変更はこのPRには含めていない。
- compactの閾値引上げ、auto-compact無効化、権限検査の無効化では対処しない。

## 既定から外したMCP

| MCP | 理由 | 必要な作業 |
|---|---|---|
| chrome-devtools | 通常のコード・文書編集には不要。会社PC専用の絶対パスも既定に持ち込まない | 拡張のブラウザ検証 |
| github-actions | git / gh でPR・Actionsを扱えるため、同じ機能のツール定義を常設しない | ActionsのMCP固有操作 |
| cloudflare-api | 設計・テスト時に本番インフラ操作の定義は不要 | Cloudflareの運用 |

必要になったAIがそのセッションだけ `claude --strict-mcp-config --mcp-config config/claude/mcp-browser.json`
（または `mcp-github-actions.json` / `mcp-cloudflare.json`）で明示して使う。
browserプロファイルは npx と固定版を使う。初回はパッケージ取得が必要で、接続確認は別途行う。
全て不要なら `claude --strict-mcp-config --mcp-config .mcp.json`。
これはMCPだけを絞り、既存の権限やガードhookを無効化しない。
Desktopから起動する会話のMCPはDesktop側の接続設定も確認する。

## 壊れたhookの修復

観測された不具合は、このリポではなくユーザー共通設定にある
`kimito-link-reply-suggest/.artifacts/agent-health-updates/hook.cjs` のパスだった。
「デスクトップ」と「Resilio」の間の区切りが欠落しており、正しい場所のファイルは会社PC上で実在を確認した。

AIが `npm run repair:claude-hook` で読み取り検査する。
該当したときだけ `npm run repair:claude-hook -- --apply` を実行する。
修復処理は PostToolUse / PostToolUseFailure の該当する引用符付きファイルパスだけを変更し、
修正先が実在しなければ何も書かずに失敗する。元設定を完全なバックアップとして保持する。
既存の正常なhook・permissionsには触れず、通知hookそのものを実行したり削除したりしない。
このPRの作成中はユーザー共通設定を変更していない。

## 適用と確認（AIが実行する）

1. `npm run setup:claude` で既存プロジェクト設定へガードを併合する。
   権限や無関係なhookは保持し、変更前の設定はバックアップする。tracked設定が既に同じなら変更しない。
2. `npm run check:agent-context` と `npm run check:agent-context:selftest` を実行する。
3. `npm run repair:claude-hook` を実行し、必要なときだけ上の限定修復を行う。
4. `npm run claude:preflight` でユーザー・親ディレクトリの指示も含めて確認する。
   超過したファイルは詳細を残したまま短い索引へ移行する。上限を上げて通さない。
5. 同じ会話の再開を止め、短い引継ぎで新しい会話を開始する。
   `/context`・`/mcp` とログのusageを確認し、初回入力・compact直後の入力・cache_creationの実測を比較する。
   ここまでのローカル検証では新しい有料モデル呼出しを行わない。

## 検査の契約

CIとverify:ccは、CLAUDE.md、AGENTS.md、`.claude/CLAUDE.md`、`.claude/rules/**/*.md` とそのMarkdown import先の
合計を300行／24,000 Unicode文字以内に制限する。1行に詰めても文字数で停止する。
importの欠落・循環・リポ外参照・symlinkも停止する。マーカーより後ろの本文も数える。
共有キットのcore-marker検査はimport先やマーカー無しを対象にしないため、ここではリポ単体で動く検査を用意した（LOCAL）。
UserPromptSubmitは同じ検査の `--include-user --hook` を使い、超過時はexit 2でプロンプト実行をブロックする。
正常時はhookの標準出力を空に保ち、同じ説明を毎ターンcontextへ注入しない。

この検査はテキストの静的上限であり、正確なトークナイザーではない。
auto memory・サブディレクトリを開いたときの追加指示・managed policy・スキル・MCP応答・画像・実行ログの総量は測定しない。
これらは新規会話の実入力で確認する。以前の会話内に保存された大量入力は、このPRを取り込んでも消えない。

参考: [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) の strict-mcp-config、
[設定](https://code.claude.com/docs/en/settings) のプロジェクト共有設定。


## 会社PCでのプロジェクト限定の移行

長い共通指示をほかのプロジェクトまで一斉に変える代わりに、このプロジェクトのsettings.local.jsonに
該当CLAUDE.mdの絶対パスをclaudeMdExcludesとして指定できる。
その場合は同じプロジェクトの .claude/CLAUDE.md に、秘密の扱い・削除や課金・実地検証等の短い核と、
元の正本への通常リンクを用意する。詳細は必要な節だけ読む。元ファイルは変更しない。
検査は端末込みモードに限ってこれらの完全一致除外を考慮する。
globは過少計測を避けるため停止し、リポ自身のCLAUDE.md / AGENTS.mdは除外しても必ず検査する。
managed policyは変更しない。

このPCの古い会話メモリも大きいため、プロジェクト限定でautoMemoryEnabledをfalseにして、
元のメモリを残したまま索引から必要な節だけ読む方式にできる。
disableClaudeAiConnectorsと不要MCPのローカル拒否もプロジェクト限定で行い、
ほかのプロジェクトのコネクタ設定や認証情報は変更しない。
