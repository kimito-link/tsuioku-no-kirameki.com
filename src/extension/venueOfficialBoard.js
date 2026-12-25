// venueOfficialBoard.js — 会場の「応援者トップ」の右に、そのサービス公式の応援ランキング(上位3人)を出す(DOM の配線)。
// 2026-12-06 りんく決定(会場にも公式を出す)。見た目の材料は lib の venueOfficialBoardView.js(純関数・テスト付き)。
//   ★新しいタイマー・Observer・通信は作らない: 会場の既存の見回り(paintStatStrip)から tick を呼び、15秒に1回だけ
//   横の欄と同じキー(nls_koken_api_contrib_<lv>)を読む。キーが変わった知らせ(onChanged)が来たら次の見回りで読み直す。
import { buildVenueOfficialBoardView } from '../lib/venueOfficialBoardView.js';
import { showFaceOnError } from '../lib/faceOnError.js';
import { KOKEN_CONTRIB_STORAGE_PREFIX, kokenContribStorageKey } from '../lib/kokenContributionRankingApi.js';
import { setHiddenIfChanged, setTextIfChanged } from '../lib/domWriteIfChanged.js';
import { syncInfluenceBadge } from '../lib/influenceBadge.js';
import { noteInfluenceFace } from '../lib/personTileDom.js';

export const VENUE_OFFICIAL_BOARD_READ_MS = 15000;

export const VENUE_OFFICIAL_BOARD_CSS = `  /* 2026-12-06: 会場の「応援者トップ」の右に、そのサービス公式の応援ランキング(上位3人)。 */
  .nlsb-topbar-official {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    margin-left: auto;
    max-width: 260px;
    padding: 3px 8px;
    border-radius: 8px;
    background: rgb(14 19 27 / 78%); /* 会場の背景が明るくても読めるように自前の下地 */
    border: 1px solid rgb(159 211 255 / 25%);
    font-size: 11px;
    line-height: 1.25;
    color: #e6edf6;
  }
  .nlsb-topbar-official[hidden] { display: none; }
  .nlsb-topbar-official-head {
    font-size: 10px;
    font-weight: 700;
    color: #9fd3ff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .nlsb-topbar-official-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }
  .nlsb-topbar-official-rank { flex: none; width: 1.4em; color: #ffd88a; font-weight: 700; }
  .nlsb-topbar-official-face { flex: none; width: 14px; height: 14px; border-radius: 50%; object-fit: cover; }
  .nlsb-topbar-official-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nlsb-topbar-official-value { flex: none; color: #cbd5e1; }
  /* 人数の札は公式の値(270 XP など)と続けて読めないよう、地の色を付けて分ける */
  .nlsb-topbar-official-row .nlsb-speech-count { flex: none; margin-left: 0; padding: 0 4px; border-radius: 3px; background: rgb(255 255 255 / 14%); font-size: 11px; }
`;

/**
 * @param {{
 *   liveKey: () => string,
 *   read: (key: string) => Promise<Record<string, unknown>>,
 *   markFor?: (entry: { userId: string, handle?: string }) => { label: string, gold: boolean } | null,
 *   onMarksChange?: (fn: () => void) => void,
 *   doc?: Document,
 * }} deps
 */
export function createVenueOfficialBoard(deps) {
  const doc = deps.doc || document;
  const el = doc.createElement('div');
  el.className = 'nlsb-topbar-official';
  el.hidden = true;
  el.dataset.venueOfficialBoard = '';
  const head = doc.createElement('div');
  head.className = 'nlsb-topbar-official-head';
  const list = doc.createElement('div');
  el.append(head, list);

  let lastReadAt = 0;
  let lastLive = '';
  let lastSig = '';
  let reading = false;
  let stale = true;
  /** @type {Array<{ name: HTMLElement, userId: string, tag: HTMLElement | null }>} いま出ている行 */
  let shown = [];

  /** @param {string} userId 行の本人の手がかり */
  const personOf = (userId) => (userId.startsWith('@') ? { userId, handle: userId } : { userId });

  /** 人数の札だけを合わせる(行と顔は作り直さない) */
  const syncMarks = () => {
    for (const s of shown) {
      const mark = s.userId && deps.markFor ? deps.markFor(personOf(s.userId)) : null;
      s.tag = syncInfluenceBadge(s.tag, mark, 'name', (made) => {
        made.title = /^UC|^@/.test(s.userId) ? '登録者数' : s.userId.startsWith('tc:') ? 'サポーター数' : 'フォロワー数';
        s.name.after(made);
      }, doc);
    }
  };
  // 人数は順位表より後から届くことがある。次の読み直し(15秒)を待たずに付ける
  deps.onMarksChange?.(syncMarks);

  /** @param {ReturnType<typeof buildVenueOfficialBoardView>} view */
  const paint = (view) => {
    if (!view) {
      lastSig = '';
      shown = [];
      setHiddenIfChanged(el, true);
      return;
    }
    if (view.sig === lastSig) {
      syncMarks();
      return;
    }
    lastSig = view.sig;
    shown = [];
    setTextIfChanged(head, view.heading);
    el.title = `${view.heading}（そのサービス公式の値そのまま）`;
    const frag = doc.createDocumentFragment();
    view.rows.forEach((r) => {
      const row = doc.createElement('div');
      row.className = 'nlsb-topbar-official-row';
      noteInfluenceFace(row, r.userId ? personOf(r.userId) : null);
      const rank = doc.createElement('span');
      rank.className = 'nlsb-topbar-official-rank';
      rank.textContent = `${r.rank}.`;
      row.appendChild(rank);
      const img = doc.createElement('img');
      img.className = 'nlsb-topbar-official-face';
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      showFaceOnError(img, r.faceKey);
      img.src = r.thumbnailUrl;
      row.appendChild(img);
      const name = doc.createElement('span');
      name.className = 'nlsb-topbar-official-name';
      name.textContent = r.name;
      row.appendChild(name);
      shown.push({ name, userId: String(r.userId || ''), tag: null });
      if (r.value) {
        const v = doc.createElement('span');
        v.className = 'nlsb-topbar-official-value';
        v.textContent = r.value;
        row.appendChild(v);
      }
      frag.appendChild(row);
    });
    list.replaceChildren(frag);
    syncMarks();
    setHiddenIfChanged(el, false);
  };

  /** 会場の見回りから呼ぶ。15秒に1回まで(配信が変わった・キーが変わった知らせのあとはすぐ) */
  const tick = (nowMs = Date.now()) => {
    const lv = String(deps.liveKey() || '').trim().toLowerCase();
    if (!lv) return;
    if (lv !== lastLive) {
      lastLive = lv;
      stale = true;
      paint(null); // 前の配信の公式を持ち越さない
    }
    if (reading) return;
    if (!stale && nowMs - lastReadAt < VENUE_OFFICIAL_BOARD_READ_MS) return;
    reading = true;
    stale = false;
    lastReadAt = nowMs;
    const key = kokenContribStorageKey(lv);
    Promise.resolve()
      .then(() => deps.read(key))
      .then((bag) => {
        if (lastLive !== lv) return;
        paint(buildVenueOfficialBoardView(bag ? bag[key] : null, lv));
      })
      .catch(() => {
        /* 読めないときは前の表示のまま(次の見回りで読み直す) */
      })
      .finally(() => {
        reading = false;
      });
  };

  /** @param {Record<string, unknown>} changes chrome.storage.onChanged の changes */
  const onStorageChanged = (changes) => {
    if (!changes || !lastLive) return;
    // 知らせの中身は使わない(YouTube 版の知らせは記録から数えた合計)。読み直しで公式の順位表を受け取る
    if (Object.prototype.hasOwnProperty.call(changes, `${KOKEN_CONTRIB_STORAGE_PREFIX}${lastLive}`)) stale = true;
  };

  const reset = () => {
    lastLive = '';
    stale = true;
    paint(null);
  };

  return { el, tick, onStorageChanged, reset };
}
