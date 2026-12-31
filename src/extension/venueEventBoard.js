// venueEventBoard.js — 会場の「応援者トップ」の右に、その配信が出ているイベントの順位(配信者どうし)を出す(DOM の配線)。
// 2026-12-27 りんく「会場モードに イベント関連のランキングをだすのはこれからですか?」「どのプラットフォームでもそうですよ」。
//   全サービスともこの1つを使う。ニコ生は横の欄と同じ保存値、ほかのサービスは options.readEventBoards(ytVenueEventBoards.js)から。
//   ★新しいタイマーは作らない: 会場の既存の見回り(paintStatStrip)から tick を呼ぶ。読むのは会場が見えている間だけ、60秒に1回まで。
import { AUDITION_EVENT_ANNOTATION_MESSAGE_TYPE } from '../lib/auditionEventRankingApi.js';
import { setHiddenIfChanged, setTextIfChanged } from '../lib/domWriteIfChanged.js';
import { sanitizeServerAnnotation } from '../lib/eventLiveBoardModel.js';
import { eventScoreRankingStorageKey } from '../lib/eventScoreRankingRelay.js';
import { showFaceOnError } from '../lib/faceOnError.js';
import { buildVenueEventBoardView, eventBoardsFromNicoStore } from '../lib/venueEventBoardView.js';
import { isYtPseudoLvShape } from '../lib/youtube/ytPseudoLv.js';
import { recordingConsentBecameSettled } from './recordingConsentGate.js';

export const VENUE_EVENT_BOARD_READ_MS = 60_000;
/** まだ何も出せていないうちに読めなかったときの、次に読むまでの間(失敗が続けば倍にする) */
export const VENUE_EVENT_BOARD_RETRY_MS = 15_000;
const MAX_WAIT_MS = 600_000;

export const VENUE_EVENT_BOARD_CSS = `
  .nlsb-topbar-event {
    flex: 0 0 auto;
    max-width: 340px;
    padding: 3px 8px;
    border-radius: 8px;
    background: rgb(14 19 27 / 78%);
    border: 1px solid rgb(255 216 138 / 30%);
    font-size: 11px;
    line-height: 1.25;
    color: #e6edf6;

    &[hidden] { display: none; }
  }
  .nlsb-topbar-event-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    font-weight: 700;
    color: #ffd88a;

    span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button {
      position: relative;
      flex: none;
      margin-left: auto;
      padding: 0 5px;
      border: 1px solid currentcolor;
      border-radius: 4px;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;

      &::after { content: ''; position: absolute; inset: -6px -9px; } /* 指で押せる広さ */
    }
    button[hidden] { display: none; }
  }
  .nlsb-topbar-event-body { display: flex; align-items: center; gap: 10px; }
  .nlsb-topbar-event-self {
    flex: none;
    display: flex;
    flex-direction: column;
    white-space: nowrap;

    &[hidden] { display: none; }
    strong { font-size: 15px; line-height: 1; }
  }
  .nlsb-topbar-event-rows { flex: 1 1 auto; min-width: 0; }
  .nlsb-topbar-event-row {
    display: flex;
    align-items: center;
    gap: 4px;

    &.is-self { color: #ffd88a; font-weight: 700; }
  }
  .nlsb-topbar-event-face { flex: none; width: 14px; height: 14px; border-radius: 50%; object-fit: cover; }
  .nlsb-topbar-event-rank { flex: none; width: 1.4em; }
  .nlsb-topbar-event-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nlsb-topbar-event-value { flex: none; }
`;

/**
 * ニコ生の材料。保存値は視聴ページ(content-entry.js)が書く。
 * @param {string} lv
 */
async function readNicoEventBoards(lv) {
  const key = eventScoreRankingStorageKey(lv);
  /** @type {any} */
  const data = (await chrome.storage.local.get(key))[key];
  const events = Array.isArray(data?.events) ? data.events : [];
  // 年間の合計で並べた表かどうかの注記(サーバー)。拡張の裏側が5分覚えている
  const notes = new Map(await Promise.all(events.map(async (/** @type {any} */ e) => {
    const res = await chrome.runtime.sendMessage({ type: AUDITION_EVENT_ANNOTATION_MESSAGE_TYPE, key: e?.key }).catch(/** @returns {any} */ () => null);
    return /** @type {const} */ ([e?.key, sanitizeServerAnnotation(res?.annotation)]);
  })));
  return eventBoardsFromNicoStore(data, lv, (k) => notes.get(k) || null);
}

/**
 * @param {{
 *   liveKey: () => string,
 *   isShown: () => boolean,
 *   read?: (lv: string) => Promise<import('../lib/venueEventBoardView.js').VenueEventBoardData[] | null>,
 * }} deps read: ニコ生以外のサービスの材料
 */
export function createVenueEventBoard(deps) {
  const make = (/** @type {string} */ tag, /** @type {string} */ part) => {
    const node = document.createElement(tag);
    node.className = `nlsb-topbar-event${part}`;
    return node;
  };
  const el = make('div', '');
  el.hidden = true;
  const head = make('div', '-head');
  const heading = document.createElement('span');
  const next = document.createElement('button');
  next.type = 'button';
  next.title = '次のイベント・部門を見る';
  head.append(heading, next);
  const body = make('div', '-body');
  const self = make('div', '-self');
  const rows = make('div', '-rows');
  body.append(self, rows);
  el.append(head, body);

  /** @type {import('../lib/venueEventBoardView.js').VenueEventBoardData[]} */
  let boards = [];
  let index = 0;
  let live = '';
  let nextReadAt = 0;
  let failures = 0;
  let reading = false;
  let consentReread = false;
  let sig = '';

  /** @param {number} nowMs */
  const paint = (nowMs) => {
    const shown = boards.filter((b) => buildVenueEventBoardView(b, nowMs));
    if (index >= shown.length) index = 0;
    const view = buildVenueEventBoardView(shown[index], nowMs);
    setHiddenIfChanged(el, !view);
    setHiddenIfChanged(next, shown.length < 2);
    setTextIfChanged(next, `${index + 1}/${shown.length}`);
    if (!view) {
      sig = '';
      return;
    }
    el.title = view.title;
    if (view.sig === sig) return;
    sig = view.sig;
    heading.textContent = view.heading;
    self.hidden = !view.self;
    if (view.self) {
      const rank = document.createElement('strong');
      rank.textContent = view.self.rank;
      const lines = ['この配信 ', view.self.point, view.self.next].filter(Boolean).map((text) => {
        const line = document.createElement('span');
        line.textContent = text;
        return line;
      });
      lines[0].append(rank);
      self.replaceChildren(...lines);
    }
    rows.replaceChildren(...view.rows.map((r) => {
      const row = make('div', '-row');
      row.classList.toggle('is-self', r.isSelf);
      const rank = make('span', '-rank');
      rank.textContent = `${r.rank}.`;
      const face = document.createElement('img');
      face.className = 'nlsb-topbar-event-face';
      face.alt = '';
      face.referrerPolicy = 'no-referrer';
      showFaceOnError(face, r.faceKey);
      face.src = r.thumbnailUrl;
      const name = make('span', '-name');
      name.textContent = r.name;
      const value = make('span', '-value');
      value.textContent = r.value;
      row.append(rank, face, name, value);
      return row;
    }));
  };

  next.addEventListener('click', () => {
    index += 1;
    paint(Date.now());
  });

  const reset = () => {
    consentReread = false;
    live = '';
    boards = [];
    index = 0;
    nextReadAt = 0;
    failures = 0;
    paint(0);
  };

  /** 会場の見回りから呼ぶ */
  const tick = async (nowMs = Date.now()) => {
    const lv = deps.liveKey().trim().toLowerCase();
    if (lv !== live) {
      reset(); // 前の配信の順位を持ち越さない
      live = lv;
    }
    const read = isYtPseudoLvShape(lv) ? deps.read : readNicoEventBoards;
    if (!lv || !read || reading || nowMs < nextReadAt || !deps.isShown()) return;
    reading = true;
    try {
      const got = await read(lv);
      if (live !== lv) return;
      if (got) boards = got;
      failures = 0;
    } catch {
      if (live !== lv) return;
      failures += 1; // 読めない間は前の表示のまま、間隔をあける(古くなると見出しに時刻が出る)
    } finally {
      reading = false;
    }
    if (consentReread) {
      consentReread = false;
      nextReadAt = 0;
      paint(nowMs);
      await tick();
      return;
    }
    const wait = failures && !boards.length ? VENUE_EVENT_BOARD_RETRY_MS * 2 ** (failures - 1) : VENUE_EVENT_BOARD_READ_MS * 2 ** failures;
    nextReadAt = nowMs + Math.min(MAX_WAIT_MS, wait);
    paint(nowMs);
  };

  /** ニコ生の保存値が新しくなったら次の見回りで読む @param {Record<string, unknown>} changes */
  const onStorageChanged = (changes) => {
    if (live && eventScoreRankingStorageKey(live) in changes) nextReadAt = 0;
    if (live && !isYtPseudoLvShape(live) && recordingConsentBecameSettled(changes)) {
      nextReadAt = 0;
      if (reading) consentReread = true;
      else void tick();
    }
  };

  return { el, tick, onStorageChanged, reset };
}
