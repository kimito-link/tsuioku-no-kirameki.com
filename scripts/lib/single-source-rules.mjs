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
    allowed: {
      'src/extension/content-entry.js': 'コメントを記録するとき、行と一緒に書く1か所。記録の経路は指紋で固定していて(recordPathUntouched.test.js)、変えるのは人の判断',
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
