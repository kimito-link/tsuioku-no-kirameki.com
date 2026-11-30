# YouTube 動画のコメントを全部見せる — 実装計画(2026-11-30)

りんく 11-30「コメントが1万件近くあるはずなのに全部でてない」「ユーザーはすべてのこめんとがみたいはず」。
会議 2 回(council/yt-all-comments-SYNTHESIS.md・yt-all-comments-accordion-SYNTHESIS.md)とりんくの選択
「横読み+全部読むボタン」、追加の言葉「アコーディオンは？」「遅滞ロードは？」で決めた。

## 実測(PC・Playwright・ログインなし・REOL ヒビカセ 7,496件)
- コメントは /youtubei/v1/next の応答 `frameworkUpdates.entityBatchUpdate.mutations[].payload.commentEntityPayload`。
  並びは `onResponseReceivedEndpoints[].reloadContinuationItemsCommand|appendContinuationItemsAction`
  (targetId `comments-section`) の `continuationItems[].commentThreadRenderer.commentViewModel.commentViewModel.commentKey`
  = `commentEntityPayload.key`。
- 1 回 20 件・約 180KB。続きのトークン = 最後の `continuationItemRenderer.continuationEndpoint.continuationCommand.token`。
- 関連動画も同じ /next(targetId `watch-next-feed`)→ targetId で見分ける。
- 件数 = `commentsHeaderRenderer.commentsCount.runs[0].text`(初回のみ)。
- ページの中から `credentials:'omit'`(ログインなし扱い)で同じ要求を 2 秒あけて 2 回 → 200・20 件ずつ。
- 返信は `commentThreadRenderer.replies...` の別トークン。件数は `toolbar.replyCount`。

## 作り(第1段 0.1.2302: 取り込み・全部読む・正直な件数)
1. `src/lib/youtube/ytCommentNextPage.js`(純関数): 応答 → `{ isComments, comments[], nextToken, total }`。
   形を見てから使い、壊れた1件だけ捨てる。
2. ページの世界(`ytPageViewerReader.js` の既存 fetch/XHR フック)に `/youtubei/v1/next` を足す。
   YouTube 自身の応答を読むだけ(通信は増えない)。読めたら `window.postMessage` で隔離された世界へ渡す。
3. 「続きを読む」: 隔離された世界から合図(DOM イベント)→ページの世界が最後のトークンで1ページ要求。
   - `more` = 1ページだけ(会場の席を下まで送ったとき)。`all` = 全部(ボタン)。`stop` = 止める。
   - 決まり: ログインなし(`credentials:'omit'`)・前の要求が終わるまで次を送らない・`all` は 2 秒あける・
     2 回続けて失敗/429 で止めて「続きを読めませんでした」・別の動画へ移ったら止める・トークンが無くなれば終わり・
     1 動画 20,000 件まで。
4. 隔離された世界の入れ物(`ytCommentFeedStore.js`): 動画ごと commentId で重複を除いて持つ。
   コメントの読み取り(既存の見回り)は、この入れ物があれば DOM より先に使う。
5. 件数を正直に出す: 「全 7,496 件のうち ○ 件を読み込みました」。

## 第2段 0.1.2303: 描くほうの遅延ロード・アコーディオン
- 会場の席: 最初は画面に入る分だけ描き、下へ送ると次の分を描く(足りなければ第1段の `more`)。上限 120 席を外す。
- 横の欄: 来てくれた人とコメント一覧をアコーディオンでたたみ、開いたら 50 件ずつ描く。上限 80 人を外す。
- 保存: 横の欄の札(yt_video_watch_card_v1)は描く分の要約に留め、全件は別キーに置く(書く回数を抑える)。

## やらないこと
- 開いただけで裏で全件を取りに行く(りんくが選ばなかった・ボット扱いの危険)。
- ログイン中のアカウントで要求を送る。新しい権限。
