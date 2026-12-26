// 1か所だけに置く決まりの一覧。同じ決まりが別の場所にも書かれると single-source-rules.test.js が赤になる。
//   pattern   正本の外に書いてはいけない形
//   canonical 正本のファイル(直すのはここだけ)
//   allowed   今は残してよいファイルと、その理由。無くなったら行を消す

/** @typedef {{ id: string, what: string, canonical: string, pattern: RegExp, allowed: Record<string, string> }} SingleSourceRule */

/** @type {SingleSourceRule[]} */
export const SINGLE_SOURCE_RULES = [
  {
    id: 'chat-send-confirm',
    what: '送信を押したあと、公式の欄から文が消えたかを見る決まり',
    canonical: 'src/lib/chat/chatSendConfirm.js',
    pattern: /reason[^\n]*'still-in-box'|noteSendFail\('still-in-box'\)|waitUntilEditorReflectsSubmit\(/,
    allowed: {
      'src/lib/commentSubmitConfirm.js': '欄が変わるのを待つ部品そのもの(正本が使う)',
      'src/extension/content-entry.js': 'ニコ生は送り直しと放送ページの作りが別(同じ待つ部品を使う)',
      'src/lib/videoWatch/videoCommentPost.js': '動画のコメント欄。チャットと違い、投稿後に欄が閉じる',
    },
  },
  {
    id: 'shared-diag-save',
    what: '計器を、記録中の別のタブの値を消さずに保存する決まり',
    canonical: 'extension-youtube/src/sharedDiagSaver.js',
    pattern: /shouldSkipDiagWrite\((?!prev, me)|storage\.local\.set\(\{ yt_diag_\w+_chat:/,
    allowed: {
      'extension-youtube/src/mx-content-entry.js': 'ログイン画面へ移ったとき、記録中だった値に止まった理由を書き足す1か所',
    },
  },
  {
    id: 'comment-before-open',
    what: '画面を開く前・読み上げを始める前のコメントを見分ける決まり',
    canonical: 'src/lib/commentBeforeOpen.js',
    pattern: /\.skipVoice\s*(?:===|!==)|\b(?:maxNo|hiNo|floorNo)\)?\s*-\s*(?:margin|\w*[gG]ap|\d)/,
    allowed: {
      'src/lib/supportActivityTimeline.js': '見分けずに、印を次の行へ写すだけ',
      'extension-youtube/src/ytNicoShim.js': '過去分の記録時刻を、書かれた時刻に直すため(読むかどうかは決めない)',
      'extension-youtube/src/background-entry.js': '過去分の人を「いま来た人」として覚えないため',
      'src/lib/youtube/exportStoredComments.js': '書き出しの時刻をそろえるため',
      'src/lib/venueSpeech.js': '読んだ番号の控えを刈るときに、過去と分かる番号から外すため',
    },
  },
  {
    id: 'profile-cache-writer',
    what: '名前・顔の控えとフォロワー数の控えを書く決まり(書くのは裏方1人。画面は差分を送る)',
    canonical: 'src/lib/profileCacheOwner.js',
    pattern: /\[KEY_(?:USER_COMMENT_PROFILE|COMMENTER_FOLLOW)_CACHE\]\s*:|\bsave\w*\[KEY_(?:USER_COMMENT_PROFILE|COMMENTER_FOLLOW)_CACHE\]\s*=/,
    allowed: {},
  },
  {
    id: 'face-on-error',
    what: '顔の画像が読めないとき、同じ人なら同じゆっくり顔にする決まり',
    canonical: 'src/lib/faceOnError.js',
    pattern: /onerror="(?!this\.onerror=null;this\.remove\(\)")|\b(?:avatarImg|thumb|face|img|av)\.onerror\s*=|\b(?:avatarImg|thumb|face|img|av)\.addEventListener\(\s*['"]error['"]/,
    allowed: {
      'extension-youtube/src/sidepanelNicoView.js': 'どの束にも入っていない古い入口(直しても画面に届かない)',
      'extension-youtube/src/sidepanel-entry.js': 'どの束にも入っていない古い入口(直しても画面に届かない)',
      'extension-youtube/src/ytNicoShim.js': 'トップファンは頭文字に戻すため画像を消す。ギフト表の絵と絵文字の先読みは人の顔の差し替えではない',
      'src/extension/live-ranking-entry.js': '順位の顔は灰色アイコンかキャラの絵へ戻し、読めないサムネの行は外す',
      'src/extension/live-total-entry.js': '順位の顔は未設定の灰色アイコンへ戻す（今回の対象外）',
      'src/extension/liveDirectComments.js': '直コメントの数値IDは、その場で作ったゆっくり顔へ戻す',
      'src/extension/popup/broadcasterCasterThumb.js': '配信者サムネの失敗は別の決め方（今回の対象外）',
      'src/extension/venueBar.js': 'ギフトの絵と、会場に置くりんく・こん太・たぬ姉の絵（今回の対象外）',
      'src/extension/venueVideoGrid.js': '返信者の顔は頭文字の丸に替える',
      'src/extension/viewerBehaviorBoardPaint.js': '配信者カードの顔は data-fallback-src の絵へ戻す',
      'src/lib/avatarPartsComposer.js': 'ゆっくり顔の部品画像の読み込み失敗（人のサムネではない）',
      'src/lib/chikuranHeaderDom.js': '配信のサムネ。人の顔ではないので消す',
      'src/lib/personTileDom.js': '席の遠いマスは、近づく前の代わりの顔のままにする',
      'src/lib/venuePickupBanner.js': 'ピックアップの顔は、出す顔を決める側の控えへ戻す',
      'src/lib/venueStatStrip.js': '人の顔ではなく、拡張に入っているりんく・こん太・たぬ姉の絵',
    },
  },
  {
    id: 'influence-read',
    what: '影響力の人数(コメントした人の控え・配信者の人数)を画面で読む口',
    canonical: 'src/extension/influenceMarks.js',
    pattern: /\breadInfluenceCount\(|\bnormalizeInfluenceCache\(/,
    allowed: {
      'src/lib/influentialViewer.js': '読む関数そのもの(正本が使う)',
      'src/lib/influenceCacheOwner.js': '控えに書く裏方(書く前に今の値を読む)',
      'src/extension/influenceCacheClient.js': '人数を取りに行く側。もう控えにある人は取りに行かない',
      'src/lib/influenceFaceAudit.js': '計器。札と控えを突き合わせる',
      'src/extension/content-entry.js': 'ニコ生の記録の経路で、フォロー数の控えから人数の控えへ写す(記録の経路は指紋で固定)',
      'src/extension/marketing-export-entry.js': 'レポートの書き出し。書き出す時点の控えを丸ごと写す',
      'src/lib/reportInfluence.js': 'レポートの中で読む口の正本。書き出しが渡した控えの写しを読む',
    },
  },
  {
    id: 'comment-person',
    what: '「コメントした人」の数え方(ID の無い行を1件=1人にすると、章や画面で人数が変わる)と、配信者本人の行かの決まり',
    canonical: 'src/lib/commentPerson.js',
    pattern: /`anon:\$\{\(\w+\.commentNo|function (?:sameBroadcaster|isBroadcasterRow|uidOf)\(/,
    allowed: {},
  },
  {
    id: 'influence-rank',
    what: '影響力の順位の付け方(人数の多い順・同じ人数は同じ順位)',
    canonical: 'src/lib/influenceRanking.js',
    pattern: /\.followerCount\s*-\s*\w+\.followerCount/,
    allowed: {},
  },
  {
    id: 'influence-badge',
    what: '影響力の人数の札の class と組み立て',
    canonical: 'src/lib/influenceBadge.js',
    pattern: /(?:class="|['"`])(?:nl-influence-tag|nlsb-influence-tag|nlsb-speech-count|nl-tl-influence)/,
    allowed: {},
  },
  {
    id: 'negative-visibility',
    what: 'コメントの本文を画面と声に出す前に、ネガティブを出さない設定を通す決まり(元の一覧を直に読む場所を増やさない)',
    canonical: 'src/lib/negativeVisibility.js',
    pattern: /(?<!function )\b(?:pickNewVenueSpeech|buildSupportActivityTimeline|videoRepliesReceivedBy|restoreCommentTimelineRows|pickLatestCommentEntry)\(/,
    allowed: {
      'src/extension/venueBar.js': '会場。届いた発言を withoutHiddenNegative で絞ってから吹き出し・PICK UP・声へ渡す',
      'src/extension/popup-entry.js': '横の欄。一覧は withoutHiddenNegative、最新コメントは pickTickerHighlightEntry が絞る',
      'src/lib/videoVenueGrid.js': '動画の席。コメントと返信を withoutHiddenNegative で絞る',
      'src/lib/pickTickerHighlight.js': '最新コメント・PICK UP の選び方。ここで絞る',
      'src/lib/comeviewInstantRender.js': 'コメント一覧。filterVisibleComeviewTimeline が絞る',
      'src/lib/liveviewPublishSelfDiag.js': '計器。件数だけを数える',
      'src/lib/pickLatestComment.js': '選ぶ関数そのもの',
      'src/lib/commentTimelineMirror.js': '戻す関数そのもの(スマホへ送る分は shownTimelineMirror が絞る)',
    },
  },
  {
    id: 'face-person-key',
    what: '読めない顔を利用者 ID で決める決まり(ID を渡さないと、画面ごとに別の顔になる)',
    canonical: 'src/lib/supportGrowthAvatarLoad.js',
    pattern: /\b(?:pickDisplaySrc|showFaceOnError|faceOnErrorAttr|avatarFallbackFaceForUrl|faceBackgroundStyleAttr)\(\s*[^,()]+\)|\bnoteRemoteAttempt\(\s*[^,()]+,\s*[^,()]+\)/,
    allowed: {
      'src/lib/venueHoverCard.js': '席の顔を写すだけ(読めたと分かった顔か、席で決まったゆっくり顔)',
    },
  },
  {
    id: 'nico-anonymous-id',
    what: 'ニコ生の匿名の人かを ID の形で決める決まり(ほかのサービスの長い名前も同じ形なので、画面ごとに決めると本人のアイコンが消える)',
    canonical: 'src/lib/nicoAnonymousDisplay.js',
    pattern: /\/\^a:(?!\/i?, )|startsWith\(['"]a:['"]\)|_-\]\{16,40\}\$/,
    allowed: {
      'src/shared/avatar/avatarUrlGuard.js': 'ニコの顔の URL が付いた行だけを見る(匿名の人の行に他人の顔を付けない)',
      'src/lib/comeviewUserNotes.js': '本体が1文字の a: も匿名と数える前からの約束(a: の無い形は正本に聞く)',
      'src/lib/marketingOperatorReport.js': 'ID でなく名前の欄を見るので、a: の無い形は当てない(長い名前の人が消える)',
    },
  },
  {
    id: 'nico-anonymous-number',
    what: '「匿名1234」と「名前未取得」の呼び名(ニコ生以外の画面では番号を付けない。画面ごとに書くと、名前のある人が匿名になる)',
    canonical: 'src/lib/nicoUserPage.js',
    pattern: /[`'"]匿名(?:\$\{|['"`]\s*\+)|return ['"`]名前未取得|\|\| ['"`]名前未取得/,
    allowed: {},
  },
  {
    id: 'yt-channel-url',
    what: 'YouTube のチャンネルの住所の作り方(画面ごとに書くと、日本語のハンドルの人だけ飛べない画面が残る)',
    canonical: 'src/lib/youtube/ytChannelUrl.js',
    pattern: /youtube\.com\/(?:channel\/|@)?\$\{/,
    allowed: {
      'src/lib/youtube/ytPageMeta.js': '見ているページの鍵から元の住所に戻すだけ(/c/ や /user/ の形もある)',
      'src/lib/youtube/ytOwnChannelCount.js': 'YouTube に番号を聞くための住所。人が押すリンクではない',
      'extension-youtube/src/background-entry.js': '顔を読みに行くための住所。人が押すリンクではない',
    },
  },
  {
    id: 'video-person-page',
    what: '動画・録画にコメントした人の行き先(人の一覧を作る場所ごとに付けると、付け忘れた一覧で全員のリンクが消える)',
    canonical: 'src/lib/videoWatch/videoPersonPage.js',
    pattern: /channelUrl:\s*(?:\w*ProfileUrl|\w*UserUrl|\w*ChannelUrl\w*)\(/,
    allowed: {},
  },
  {
    id: 'video-person-name',
    what: '動画・録画の人の名前から先頭の @ を外すこと(読む場所ごとに外すと、同じ人が「@名前」と「名前」の両方で出る)',
    canonical: 'src/lib/videoWatch/videoPersonName.js',
    pattern: /\bname\w*(?::|\s*=)(?!=)[^\n]*\.replace\(\/\^@\+?\/,\s*''\)/,
    allowed: {
      'src/lib/youtube/ytRelatedChipSnapshot.js': '関連動画のチャンネルが配信者本人かを比べるだけ(画面に出さない)',
      'src/lib/youtube/ytVoiceQueue.js': 'ライブの読み上げの文(声に出すときの整え方)',
    },
  },
  {
    id: 'loading-mark',
    what: '「読み込み中」の見た目(回る輪と流れる線。文字だけで書くと、止まって見えて気づかれない)',
    canonical: 'src/lib/loadingMark.js',
    pattern: /rotate\(360deg\)|\.textContent = ['"`][^'"`\n]*(?:読み込み中|読み込んでいます|取得中|接続中)|setTextIfChanged\([^\n]*(?:読み込み中|読み込んでいます|取得中|接続中)|<(?:p|div|span|b|strong)\b(?![^>\n]*(?:data-nl-loading|loadingAttrHtml))[^>\n]*>[^<'"`\n]*(?:読み込み中|読み込んでいます|取得中|接続中)/,
    allowed: {
      'src/extension/venueLoadingSign.js': '部品で作った表示の文字に、進み具合の%を書き足すだけ',
      'extension-youtube/src/sidepanel-entry.js': 'どの束にも入っていない古い入口(直しても画面に届かない)',
      'src/extension/live-total-entry.js': 'サイトの総合ランキングのページ（拡張の画面ではない）',
      'src/extension/comeview-entry.js': '別ウィンドウのコメント一覧（今回の対象外）',
    },
  },
  {
    id: 'x-intent-url',
    what: 'X の投稿画面を開く URL の作り方(場所ごとに書くと、文字の逃がし方やハッシュタグの付け方がずれる)',
    canonical: 'src/lib/xIntentUrl.js',
    pattern: /['"`]https:\/\/(?:x|twitter)\.com\/(?:intent|share)/,
    allowed: {},
  },
];

/**
 * 正本の外に書かれている場所を返す。
 * @param {SingleSourceRule} rule
 * @param {{ file: string, text: string }[]} files
 * @returns {string[]} 「ファイル:行」
 */
export function findScattered(rule, files) {
  const re = new RegExp(rule.pattern.source, 'g');
  return files
    .filter(({ file }) => file !== rule.canonical && !(file in rule.allowed))
    .flatMap(({ file, text }) => [...text.matchAll(re)].map((m) => `${file}:${text.slice(0, m.index).split('\n').length}`));
}
