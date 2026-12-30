// ytCommentSendReason.js — YouTube のチャットへ送れなかった理由コード(content-chat-entry が返す)を日本語にする。
//   サイドパネルの「コメント送信」と会場の「ここから発言」で同じ文言を使う。

export const YT_COMMENT_SEND_REASON_JA = Object.freeze({
  'no-tab': 'この配信の YouTube タブが見つかりません。視聴ページを開いてください。',
  'no-chat-frame': 'チャット欄が見つかりません。視聴ページでチャットを表示してください。',
  'no-input': 'チャットの入力欄がありません（チャットが閉じている・窓が狭くてコメント欄が隠れている・アーカイブ・コメント制限中かもしれません。窓を広くすると出ることがあります）。',
  'not-signed-in': 'YouTube にログインしていないので送れません。YouTube 側でログインしてください。',
  // 0.1.1912: メンバー限定・登録者限定などの帯。ログインしていても出るので「ログインしていない」とは言わない。
  'chat-restricted': 'この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。',
  'no-send-button': '送信ボタンが見つかりません。YouTube の画面が変わったかもしれません。',
  'send-disabled': 'YouTube 側で送信できない状態です（低速モード・メンバー限定など）。',
  'still-in-box': '送信ボタンを押しましたが、文字が入力欄に残っています。YouTube 側の画面を確認してください。',
  // 初めて話すチャンネルで、ルールへの同意の窓が出たまま。窓はチャット欄の下に出るので、会場の下に隠れる(狭い会場でも2行で読める長さにする)
  'chat-rules': '会場を閉じて YouTube のチャットルールに同意すると送れます。',
  'value-not-set': '公式の入力欄に文字を入れられませんでした。YouTube 側の画面を確認してください。',
  // 2026-12-17: 欄はあるが隠れている(チャット欄が閉じている・窓が狭い)。入れられない理由を分けて出す
  'input-hidden': '公式の入力欄が隠れていて文字を入れられませんでした。YouTube 側でチャット欄を開いてください。',
  empty: 'コメントが空です。',
  // 2026-12-19: 動画・録画はチャット欄でなく動画のコメント欄へ書く(videoCommentPost.js)
  'video-no-comment-box': 'この動画にはコメント欄がありません。',
  'video-comments-off': 'この動画はコメントがオフになっています。',
  'too-long': 'コメントが長すぎます(ニコニコ動画は 75 文字まで)。',
  'video-send-busy': '前のコメントを送信中です。終わってから送ってください。',
  'video-existing-draft': 'YouTube 側のコメント欄に書きかけの文があります。その文を消すか送ってから、もう一度送ってください。',
  'video-page-changed': '別のページへ移ったため、送りませんでした。送る投稿を確認してください。',
  'video-send-unconfirmed': '送信できたか確認できませんでした。もう一度送る前に、YouTube の投稿済みのコメントを確認してください。',
});

/**
 * @param {string} reason
 * @param {string} [note] YouTube 側の案内文(chat-restricted のときに添える)
 * @param {string} [platform] 'twitch' / 'kick' / 'whowatch' なら文言のサービス名をそのサービスにする
 * @returns {string} 知らない理由なら ''
 */
export function ytCommentSendReasonText(reason, note, platform) {
  const base0 = /** @type {Record<string,string>} */ (YT_COMMENT_SEND_REASON_JA)[String(reason || '')] || '';
  // Twitch/Kick の配信(council/twitch-support-PLAN.md・kick-support-PLAN.md)は同じ理由コードで、サービス名だけ変える
  const svc = platform === 'twitch' ? 'Twitch' : platform === 'kick' ? 'Kick' : platform === 'whowatch' ? 'ふわっち' : platform === 'showroom' ? 'SHOWROOM' : platform === 'mixch' ? 'ミクチャ' : platform === 'tiktok' ? 'TikTok' : platform === 'abema' ? 'ABEMA' : platform === 'instagram' ? 'Instagram' : platform === 'twitcasting' ? 'ツイキャス' : platform === 'niconico' ? 'ニコニコ動画' : 'YouTube';
  const base = svc !== 'YouTube' ? base0.replace(/YouTube/g, svc) : base0;
  const n = String(note || '').trim();
  if (base && n && reason === 'chat-restricted') return `${base}${svc} の案内:「${n}」`;
  return base;
}
