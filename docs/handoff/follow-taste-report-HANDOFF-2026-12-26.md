# 引き継ぎ: コメントした人がよくフォローしている人を、ニコ生のレポートに出す

2026-12-26 りんくが決定カードで「ニコ生のレポートから作る」を選択。同日「全部の作業 Grok にふって」。
調査と設計まで済み。**製品コードはまだ1行も変えていない**(行番号は master 0c7a4ed のもの)。

## 作るもの

ニコ生のマーケ分析レポートに「この配信でコメントした人が、ほかによくフォローしている人」を、サムネ・名前・ID・リンクつきで出す。

- 全体の集計だけにする。一人ずつの好みは出さない。政治・宗教・病気などは推測しない。
- 有料のレポートの中だけに出す(`passSupporterGate()` の後ろ)。無料の画面には出さない。
- 何を読むかを画面で説明し、同意した人だけ読む。
- Kick・TikTok の「フォロー中」の印は選ばれなかったので作らない。

## 実測で分かっていること(会社PC・ログインなし)

- `https://nvapi.nicovideo.jp/v1/users/<id>/following/users?pageSize=100&page=N` は `X-Frontend-Id: 6` と `X-Frontend-Version: 0` があれば 200、無いと 400。3人で確認した。
- 人数と続きは `data.summary` の `followees` / `hasNext` / `cursor`。続きは page でも cursor でも読めた。
- items には id・nickname・icons などがある。フォロワー数は無い。
- 3人の人数は 28・110・0。**0 が「非公開」を指すのかは未確認。公開している人の割合も未計測**(始めたところで止めた。結果は無い)。
- クラウドの環境からは nvapi につながらない。会社PC で測る。

## 今の不具合(コードで確認)

1. `extension/background.js` の `fetchNicoUserFollowingListJson` が上のヘッダーを付けていない。実測どおりなら毎回 400 で失敗する。同じファイルの `fetchNicoUserProfileJson` は付けているので手本になる。
2. 続きの判定が `data.totalCount` / `data.nextPage` を見ていて、実際の形(`data.summary`)と違う。`src/lib/nicoUserFollowingApi.js` の正規化も同じ。
3. `marketing-export-entry.js` は `attachCommenterFollowToReport(..., { cacheOnly: true })` で呼ぶ。レポートを作るときは一度も読みに行かない。
4. `marketingChartsHtml.js` の「フォロー先リスト自体は取得していません」は実装と食い違う。
5. `marketingReportEmbed.js` は、伏せ字のときしか人ごとの表(`commenterFollowingListCache`)を JSON から消さない。伏せないときは残る。

## 設計

1. ヘッダーと続きの判定を直す。`nicoUserProfileHeaderContract.test.js` を手本に契約の試験を足す。
2. 配信中の自動取得 `maybeFetchCommenterFollowingListBatchOnce`(`content-entry.js`)は撤去する。1 を直すと、同意の無いまま動き出すため。`followingListReadsChunks.wiring.test.js`・`chBroadcastFollowTimeline.wiring.test.js`・`commenterFollowingListCap.wiring.test.js` などの配線試験も合わせる。
   1 と 2 は同じ PR に入れる(1 だけ先に出すと、同意なしの取得が始まる)。
3. レポートの完了画面(`marketing-export.html` の `#mktDoneStage`)に、読むものの説明と「調べる」ボタンを置く。ニコ生のライブだけ。押したら同意を新しい storage キーに保存し、レポートを作り直す。やめる手段も置く。
4. 読むのは同意がある書き出しのときだけ。目安はコメント数の上位30人・間隔 400〜500ms・合計20秒まで。失敗や時間切れでもレポートは必ず出す。プロフィールの `cacheOnly` は今のまま。
5. 集計は既存の `analyzeCommonFolloweesAmongCommenters`(2人以上で重なる人)を使い、配信者本人を除く。上位10人ほどの名前とアイコンは `NICO_USER_PROFILE_FETCH` で引く。「調べられた N人のうち M人」と母数を出す。
6. 埋め込み JSON からは、伏せ字の設定に関係なく人ごとの表を外す。共有用に伏せるときは、今と同じく章の中身を出さない。
7. 4 番の注記を直す。`tsuioku-no-kirameki/privacy.html`(2-2・4-1k・最終更新日)、`docs/releases/cws-submission-texts.md`、`docs/releases/cws-store-listing.md` をそろえる。

## 残り

- [ ] 公開している人の割合を測る(約20人・1.5秒以上あけて1人1回・人数だけ記録)
- [ ] 設計 1〜7 の実装
- [ ] 単体・型検査・e2e(`tests/e2e/marketing-report-truth.spec.js` に、同意の前は読まない・後は名前が出る、を足す)
- [ ] 会社PC の本物の配信で確かめる

## 守ること

- 403・429・人間確認が出たら止める。回避しない。ニコ生の番組ページをまとめて開かない(12/24 に人間確認が出た)。
- 一般の人の名前や ID を、報告・PR・記録に書かない。
- 会社PC では窓を出さず、普段の Chrome を操作しない(AGENTS.md §10)。
- PR では版を上げない。`.pending-changelog/` にメモを1つ足す。dist と地図の生成物は入れない。
- `privacy.html` は master に入ると本番に出る。ストア 0.1.2631 は 12/25 に審査へ出したので、マージの前に審査の状態を確かめる。
- 作業ブランチ: `claude/project-thread-6q4kh0`
