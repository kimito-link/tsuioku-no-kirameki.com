# grokbot への実装指示: YouTube の「ちかちか」と「気持ちの色の遅れ」(0.1.2306)

作業フォルダ: このフォルダ(git worktree・ブランチ `grok/yt-flicker-latency-2305`・土台は origin/master 21ca4d6a1 = 0.1.2305(PR #772 のショート直し入り))。
先に AGENTS.md を読むこと。ほかのフォルダ(古い 0.1.2294 の作業コピー)は見ない・触らない。

## 実測(2026-11-30・Playwright)
- 会場(ページ内): YouTube 動画(コメント3件・中身不変)で約90秒に、件数の行 `p.nlsb-vgrid-feed` の中身の作り直し18回、下のボタン `.nlsb-vgrid-more` の文字と `data-vgrid-more` 18回、`div.nl-story-userlane` の hidden 18回、題 `nlsb-title` の文字25回(約5秒おき)。
- 横の欄: `popup-entry.js` の `renderWatchMetaCard` が題 `#watchTitle`・配信者・サムネ `img#watchThumb` の src・配信者の帯(名前/アイコン src/alt/リンク/フォロー)を 1〜3秒おきに無条件代入(90秒で各約400回)。タグも毎回全部作り直し。読み上げボタン2つの title が約510回(描画側が言い換え前の title を書き、ytNicoShim の fixTitleAttr が直す往復)。
- 気持ちの色: YouTube のコメントが DOM に入ってから横の欄・会場に出るまで 0.2〜3.8秒。`content-chat-entry.js` の `sendMeta` は 5秒周期。

## やること(会議の結論の A・B)
### A 同じ値なら書かない(値が違うときは必ず書く)
1. `src/extension/venueVideoGrid.js`
   - `paintFeedBar`: 表示する行の中身(文・ボタンの action/label/busy・hidden)から sig を作り、前回と同じなら `replaceChildren` も代入もしない。
   - `paintMoreButton`: 文字・`data-vgrid-more`・hidden を、前回と同じなら書かない。
   - `syncVenueTitle`: 題の文字を比べてから代入。userlane の hidden も同値なら書かない。
2. `src/extension/popup-entry.js`
   - `renderWatchMetaCard` と `bindCasterThumbElement`: 題・配信者・サムネ src・帯の名前/アイコン src/alt/リンク href/フォロー文字・タグ一覧を、すべて比べてから代入(タグは中身が同じなら作り直さない)。
   - 読み上げボタン(`#voiceCommentBtn`・`#voiceSrCheck`)の title は `src/lib/domWriteIfChanged.js` の `setAttrFromSourceIfChanged` で書く(言い換え前の値で比べる)。
   - 属性は既存の `setAttrIfChanged` / `setAttrFromSourceIfChanged` を使う。文字用の関数は無いので、その場で `if (el.textContent !== v) el.textContent = v` のように比べる。新しい汎用ライブラリ・汎用 DOM 差分は作らない。
### B 色を早く出す
3. `extension-youtube/src/content-chat-entry.js`: 既存の受け口(645〜666行付近・`commentFeed` が window message を受ける所)で、`commentFeed.version()` が「前回 sendMeta した版」より大きくなったときだけ `sendMeta()` を1回呼ぶ。版ガードを明示する(`ytCommentScanGate` は送信の連打を止めない)。5秒周期はそのまま残す。

## 触らない
`src/extension/venueBar.js`・`extension-youtube/src/background-entry.js`・`extension-youtube/src/ytNicoShim.js`・ytCommentScanGate / ytCommentFeedStore / ytReplayChatJson・権限(manifest の permissions/host)・MEMORY・ほかの機能。新しい Observer・タイマー・debounce・setTimeout は禁止。ニコ生版の挙動は変えない。キャラ(nlcl-chara)の動きは対象外。

## テスト
`src/lib/domWriteIfChangedWiring.wiring.test.js` の流儀で wiring テストを足す:
(a) venueVideoGrid の feed/more が同じ状態で2回描いても DOM が変わらない・違えば変わる
(b) renderWatchMetaCard が同じ値で2回呼んでも img src・文字を書き直さない
(c) 読み上げボタン title が setAttrFromSourceIfChanged 経由
(d) content-chat-entry の版ガード(同じ版では sendMeta を呼ばない・増えたら1回)
既存テストの書き方(ソース文字列を読む型か DOM 型か)に合わせる。

## 版(AGENTS.md §12.5)
0.1.2306。manifest.json / package.json / `src/lib/changelog.js` 先頭(summary 35字以内・利用者向けの短い日本語。例「動画の会場と横の欄のちらつきを減らす」)/ LP `tsuioku-no-kirameki/index.html` の版数と `#lp-whats-new`、changelog.html があれば同期。

## 確かめて終わる
`npm ci`(要れば)→ `npm run build` → `npm run verify:bump` → `npx vitest run` で関係テスト(venueVideoGrid*・popup*・content-chat*・domWriteIfChanged*・新しい wiring テスト)。生成物の地図(`npm run tree-map`・`npm run feature-map`)が要るなら再生成。
新しいファイルは `git add` で明示列挙。コミット(メッセージ例 `fix(youtube): 会場と横の欄が同じ中身で書き直すのをやめ、色を早く出す (0.1.2306)`)まで。push・PR・マージはしない。
最後に: 変えたファイルと行数、テスト結果(通った数/落ちた数)を短く日本語で書く。
