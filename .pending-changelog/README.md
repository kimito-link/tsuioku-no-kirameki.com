# .pending-changelog — 版はマージの後で付く

機能 PR では **版番号を上げない**。代わりに、このフォルダに利用者向けの短いメモを 1 つ置く。
master に入った直後に `.github/workflows/release-on-master.yml` がメモを集めて、次の `0.1.N` を付け、
package / manifest / changelog / LP / dist をそろえて 1 コミットで master に入れる。使ったメモはそのとき片づく。

## 書き方（`<好きな名前>.md`。名前は PR ごとにかぶらないもの。例 `yt-hype-wire.md`）

```markdown
---
summary: YouTube の盛り上がりの数字が出るようになりました
platforms: youtube
---
- 動画の上に、盛り上がりの数字と関連する数字が並ぶようになりました
```

- `summary`: 35 字以内。開発者の言葉（race・fail-open など）を使わない
- `platforms`: 任意。特定のサービスだけの変更なら ID を並べる（`niconico, youtube, twitch, kick, abema, showroom, mixch, whowatch, twitcasting, tiktok, instagram`）。
  全サービス共通なら書かない。一言にサービス名が出るが中身は全サービス向けなら `all` だけ
- 項目（`- ` で始まる行）: 1 つ以上。それぞれ 20 字以上、HTML なし
- `accept-<指標>: 理由`: 任意。その版で指標が悪くなるのを認めるときだけ書く(例 `accept-bundle-kb: 録画の新しい画面を足した分`)。
  書かないと、1版でバンドルが 20KB を超えて増えたときなどに版上げが止まる。指標の名前は `src/lib/improvementLedger.js`
- 同じ版に複数のメモが入ったときは、名前順で先頭のメモの一言を使い、項目はすべて並べる

## PR の検査（`pr-version-policy.yml`）

- master 向けの PR で版（package / manifest / changelog 先頭）を変えていたら赤
- 自動リリース自身の PR（作者が github-actions[bot] で、題名に [release-bot] がある）だけ対象外。題名だけの人間の PR は赤のまま
- `src/` や `extension*` を変えたのにメモが無いと赤。見た目が変わらない PR（文書・テスト・CI だけ）は `no-changelog` ラベル
- 向き先が master 以外だと赤。PR を重ねるときだけ `stacked-pr` ラベル

手元で中身を確かめる: `node scripts/release-from-pending.mjs --dry-run`
