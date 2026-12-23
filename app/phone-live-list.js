/**
 * 開始画面(/phone)の「いま放送中の番組」。放送の URL を探して貼らなくても、選ぶだけで開ける。
 *   データは /live の応援ランキングと同じ /api/live-ranking。開く先は URL を貼ったときと同じ /live?lv=
 *   (アプリの中では会場がすぐ開く)。
 *
 * @module phone-live-list
 */
import { cacheBust, LIVE_ID_RE, sortByEstimatedConcurrent } from '../src/lib/liveRankingView.js';

/** 開始画面に並べる番組の数(全部は「ぜんぶ見る」= /live)。 */
const SHOWN = 6;
/** 別のアプリから戻ったとき、これより古い一覧は取り直す。 */
const STALE_MS = 60_000;
const NO_IMAGE = '/app/images/yukkuri-charactore-english/link/link-yukkuri-smile-mouth-open.thumb128.png';

/** @param {any} live @param {number} capturedAt */
function liveItem(live, capturedAt) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = `/live?lv=${live.liveId}`;
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => { img.src = NO_IMAGE; }, { once: true });
  img.src = cacheBust(live.thumbnail?.small || live.thumbnail?.middle || live.streamer?.icon150, capturedAt) || NO_IMAGE;
  const words = document.createElement('span');
  words.className = 'words';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = live.title || live.liveId;
  const by = document.createElement('span');
  by.className = 'by';
  by.textContent = live.streamer?.name || '配信者';
  const count = document.createElement('span');
  count.className = 'by';
  count.textContent = `コメント ${(Number(live.commentCount) || 0).toLocaleString('ja-JP')}`;
  words.append(title, by, count);
  a.append(img, words);
  li.append(a);
  return li;
}

/** @param {{ list: HTMLElement, msg: HTMLElement }} a */
export function mountLiveList({ list, msg }) {
  let loadedAt = 0;
  msg.textContent = '読み込んでいます…';
  const load = async () => {
    try {
      const res = await fetch('/api/live-ranking', { cache: 'no-store' });
      const data = await res.json();
      const lives = data.lives.filter((/** @type {any} */ l) => l.onAir !== false && LIVE_ID_RE.test(l.liveId));
      list.replaceChildren(...sortByEstimatedConcurrent(lives, Date.now()).slice(0, SHOWN).map((l) => liveItem(l, data.capturedAt)));
      msg.textContent = lives.length ? '' : 'いま表示できる番組がありません。';
      loadedAt = Date.now();
    } catch {
      // 前に出した一覧があれば残す(選べる物を消さない)。
      if (!list.children.length) msg.textContent = '一覧を読み込めませんでした。放送の URL を貼って開くことはできます。';
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - loadedAt > STALE_MS) void load();
  });
  void load();
}
