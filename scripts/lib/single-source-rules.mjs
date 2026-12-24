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
      'extension-youtube/src/ytVenueVideoFallback.js': '動画のサムネ。読めなければ消す（人の顔ではない）',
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
    id: 'face-person-key',
    what: '読めない顔を利用者 ID で決める決まり(ID を渡さないと、画面ごとに別の顔になる)',
    canonical: 'src/lib/supportGrowthAvatarLoad.js',
    pattern: /\b(?:pickDisplaySrc|showFaceOnError|faceOnErrorAttr|avatarFallbackFaceForUrl|faceBackgroundStyleAttr)\(\s*[^,()]+\)|\bnoteRemoteAttempt\(\s*[^,()]+,\s*[^,()]+\)/,
    allowed: {
      'src/lib/mediaKitHtml.js': 'ニコ生の URL から番号が分かる人だけを出す所',
      'src/lib/venueHoverCard.js': '席の顔を写すだけ(読めたと分かった顔か、席で決まったゆっくり顔)',
    },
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
