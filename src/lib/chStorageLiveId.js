/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】チャンネル放送(watch/ch…)のタブで、content が記録を【どの放送 ID のキーに書くか】を決める純関数
 * 【この箱に入らないもの】DOM / storage / chrome.*(埋め込みデータを読む・liveId を替えるのは content-entry.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】「ch のタブの保存 ID(lv… / ch…)・決まるまで待つ時間・番組が替わったかの判定」はこのファイルのみ
 *
 * なぜ要るか(2026-12-14・PR B2):
 *   `watch/ch…` は毎回そのチャンネルの【今の】番組を出すので、同じ ch… が毎週別の番組(lv…)を指す。
 *   content が ch… を保存キーにしていたので、来週の #1〜#N が先週の #1〜#N と「同じコメント」とみなされて落ち、
 *   回どうしが混ざっていた。番組(lv…)が分かったら、その lv… のキーに書く。
 *
 * 決め方(decideChStorageLiveId):
 *   - URL が ch… でない → URL の ID のまま(今までどおり)
 *   - 1 つの番組を ch… と lv… に割らない: 最初に決めた保存 ID は、その番組の間ずっと替えない
 *     1. 番組(socialGroup を確かめた lv…)が分かった → lv…
 *     2. まだ分からない → 最大 CH_STORAGE_HOLD_MS だけ「決めない」(storageId=null。content は記録の書き出しを待たせる)
 *     3. 待っても分からない → ch…(今までどおりの退避)
 *   - 信用しない(trusted=false)= ページを開いてから別の URL へ移動した後(SPA)。埋め込みデータが前のページのまま
 *     残っていることがあるので、すぐ ch…(今までどおり)
 *   - 番組が替わった(同じ URL のまま次の枠): 見回りが今の番組を渡し、前に見た番組と違えば新しい lv… へ
 *     (content は「別の配信」としてリセットする)。ch… に退避中でも、番組が替われば新しい lv… から書く。
 */
import { buildWatchUrlFromBroadcastId, isBroadcastId } from './broadcastUrl.js';

/** 番組が分かるまで記録の書き出しを待たせる上限(ミリ秒)。超えたら ch… に書く(今までどおり)。 */
export const CH_STORAGE_HOLD_MS = 5000;

/**
 * @typedef {{
 *   ch: string,
 *   firstSeenAt: number,
 *   trusted: boolean,
 *   committed: string,
 *   programLv: string
 * }} ChStorageState
 *   ch          タブの URL の ch…
 *   firstSeenAt この ch… を初めて見た時刻
 *   trusted     埋め込みデータを信用してよいか(ページを開いた URL のまま=SPA で移動していない)
 *   committed   決めた保存 ID(lv… / ch…)。まだなら ''
 *   programLv   最後に見た番組(lv…)。分からなければ ''
 */

/**
 * @typedef {'not_ch' | 'untrusted' | 'hold' | 'lv' | 'ch_fallback' | 'keep' | 'program_noted' | 'program_change'} ChStorageKind
 */

/** @param {unknown} v @returns {string} */
function norm(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return isBroadcastId(s) ? s : '';
}

/** @param {unknown} v @returns {string} 小文字の ch… または '' */
function normCh(v) {
  const s = norm(v);
  return s.startsWith('ch') ? s : '';
}

/** @param {unknown} v @returns {string} 小文字の lv… または '' */
function normProgramLv(v) {
  const s = norm(v);
  return s && !normCh(s) ? s : '';
}

/**
 * 保存 ID を決める(上の「決め方」)。
 * @param {{
 *   urlId: unknown,
 *   programLv?: unknown,
 *   state?: ChStorageState | null,
 *   nowMs: number,
 *   trusted?: boolean,
 *   allowHold?: boolean,
 *   holdMs?: number
 * }} p
 *   urlId     タブの URL の放送 ID
 *   programLv 埋め込みデータから決めた今の番組(socialGroup 確認済み)。調べていなければ ''
 *   state     前回の状態(別の ch… のものなら作り直す)
 *   trusted   新しく状態を作るときに、埋め込みデータを信用してよいか
 *   allowHold 「決めない」を許すか(content の liveId がまだ無いときだけ true。別の配信から来たときは待たない)
 * @returns {{ storageId: string | null, state: ChStorageState | null, kind: ChStorageKind }}
 */
export function decideChStorageLiveId(p) {
  const urlId = norm(p?.urlId);
  const ch = normCh(urlId);
  if (!ch) return { storageId: urlId || null, state: null, kind: 'not_ch' };
  const nowMs = Number(p.nowMs) || 0;
  const holdMs = Number.isFinite(Number(p.holdMs)) ? Math.max(0, Number(p.holdMs)) : CH_STORAGE_HOLD_MS;
  const lv = normProgramLv(p.programLv);
  /** @type {ChStorageState} */
  const prev =
    p.state && p.state.ch === ch
      ? p.state
      : { ch, firstSeenAt: nowMs, trusted: p.trusted === true, committed: '', programLv: '' };

  if (!prev.trusted) {
    if (prev.committed) return { storageId: prev.committed, state: prev, kind: 'keep' };
    return { storageId: ch, state: { ...prev, committed: ch }, kind: 'untrusted' };
  }

  if (prev.committed) {
    if (lv && prev.programLv && lv !== prev.programLv) {
      return { storageId: lv, state: { ...prev, committed: lv, programLv: lv }, kind: 'program_change' };
    }
    if (lv && !prev.programLv) {
      return { storageId: prev.committed, state: { ...prev, programLv: lv }, kind: 'program_noted' };
    }
    return { storageId: prev.committed, state: prev, kind: 'keep' };
  }

  if (lv) return { storageId: lv, state: { ...prev, committed: lv, programLv: lv }, kind: 'lv' };
  if (p.allowHold === true && nowMs - prev.firstSeenAt < holdMs) {
    return { storageId: null, state: prev, kind: 'hold' };
  }
  return { storageId: ch, state: { ...prev, committed: ch }, kind: 'ch_fallback' };
}

/**
 * 埋め込みデータを読みに行く必要があるか(番組が分かってからは見回りだけが読む=毎回 JSON を解かない)。
 * @param {unknown} urlId
 * @param {ChStorageState | null | undefined} state
 * @returns {boolean}
 */
export function chStorageNeedsProgramLookup(urlId, state) {
  const ch = normCh(urlId);
  if (!ch) return false;
  if (!state || state.ch !== ch) return true;
  return state.trusted && !state.committed;
}

/**
 * 番組が分かるのを待っている(=保存 ID をまだ決めていない)か。
 * @param {ChStorageState | null | undefined} state
 * @returns {boolean}
 */
export function chStorageIsHolding(state) {
  return !!state && state.trusted && !state.committed;
}

/**
 * URL の放送 ID を、content が今書いている保存 ID に置き換える(同じタブの ch… で番組が決まっていれば lv…)。
 * それ以外(別の URL・まだ決まっていない・lv…)は URL の ID のまま。
 * @param {unknown} urlId
 * @param {ChStorageState | null | undefined} state
 * @returns {string}
 */
export function storageIdForUrlId(urlId, state) {
  const id = String(urlId ?? '').trim().toLowerCase();
  if (!id || !state || !state.committed) return id;
  return id === state.ch ? state.committed : id;
}

/**
 * 記録に添える watch URL。タブの URL の ID と保存 ID が同じならタブの URL のまま。違えば(ch のタブで lv… に書いている)
 * 保存 ID の watch URL(`watch/lv…`)。来週の ch… の URL は別の番組を開くので、記録には番組の URL を残す。
 * @param {unknown} href タブの URL
 * @param {unknown} urlId タブの URL の放送 ID(分からなければ '')
 * @param {unknown} storageId 保存 ID
 * @returns {string}
 */
export function pickStorageWatchUrl(href, urlId, storageId) {
  const h = String(href ?? '');
  const u = String(urlId ?? '').trim().toLowerCase();
  const s = String(storageId ?? '').trim().toLowerCase();
  if (!u || !s || u === s) return h;
  return buildWatchUrlFromBroadcastId(s) || h;
}
