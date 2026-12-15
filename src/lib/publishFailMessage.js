/**
 * PC の「🌐 このURLをWEBでも公開する」が失敗したとき、画面に出す一文を返す。
 * 「通信エラー: Failed to fetch」「送信失敗 (HTTP 401)」のような英語や番号だけだと、
 * 配信者は次に何をすればいいか分からない。理由ごとに「次にすること」を添える。
 * 番号は問い合わせ用に括弧で残す。
 * @param {number|null|undefined} httpStatus 返事の番号。通信そのものが失敗したときは null
 * @returns {string}
 */
export function publishFailMessage(httpStatus) {
  const again = 'もう一度「🌐 このURLをWEBでも公開する」を押してください。';
  if (httpStatus == null) {
    return `公開できませんでした。ネットにつながっているか確かめてから、${again}`;
  }
  if (httpStatus === 401) {
    return `公開できませんでした（${httpStatus}）。状態速報ページ(診断)を一度開き直してから、${again}`;
  }
  if (httpStatus === 429) {
    return `公開が続いたため、いったん止められました（${httpStatus}）。数分待ってから、${again}`;
  }
  return `公開できませんでした（${httpStatus}）。少し待ってから、${again}`;
}
