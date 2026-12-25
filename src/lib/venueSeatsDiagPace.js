/**
 * 会場の席の点検結果を保存する間隔を決める。
 * 1回保存するごとに前と後の全文が開いている全ページへ届くので、人数が動いている間も3秒に1回、同じ人数なら10秒に1回にする
 * (状態速報が「古い」と見るのは60秒から)。人数が動いたのに次の描画が来なくても、最後の人数は残す。
 * @param {{ now: () => number, write: (obs: any) => void, later: (run: () => void, ms: number) => unknown, isOpen: () => boolean }} deps
 */
export function createVenueSeatsDiagPace({ now, write, later, isOpen }) {
  let writtenAt = Number.NEGATIVE_INFINITY;
  /** @type {any} */
  let written = null;
  /** @type {any} */
  let latest = null;
  let waiting = false;
  /** @param {any} obs */
  const publish = (obs) => {
    latest = obs;
    const sameCount = !!written && obs.participantCount === written.participantCount && obs.seatsShown === written.seatsShown;
    const waitMs = writtenAt + (sameCount ? 10_000 : 3000) - now();
    if (waitMs <= 0) {
      writtenAt = now();
      written = obs;
      write(obs);
    } else if (!sameCount && !waiting) {
      waiting = true;
      later(() => {
        waiting = false;
        if (isOpen()) publish(latest);
      }, waitMs);
    }
  };
  return publish;
}
