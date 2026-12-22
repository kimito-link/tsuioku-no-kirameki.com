// 横の欄の数字カードを、別ウィンドウの会場へその場で渡す。
// 保存する写し(KEY_STAT_CARDS_MIRROR)は書く回数を抑えるため件数だけの変化を8秒まとめる。両方を並べると、その分ずれて見えた(153 と 160)。
const CHANNEL = 'nls-stat-cards';

/** @type {BroadcastChannel | null} */
let out = null;

/** @param {unknown} snap */
export function sendStatCards(snap) {
  out ??= new BroadcastChannel(CHANNEL);
  out.postMessage(snap);
}

/** @param {(snap: any) => void} onSnap */
export function receiveStatCards(onSnap) {
  new BroadcastChannel(CHANNEL).onmessage = (e) => onSnap(e.data);
}
