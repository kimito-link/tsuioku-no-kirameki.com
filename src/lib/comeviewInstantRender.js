// comeviewInstantRender.js — コメビュ別窓で行を即時描画する純ロジック(本文の切り詰め・行の隠し判定など)。
import { comeviewUserKeyForRow } from './comeviewActions.js';
import { VOICE_BACKLOG_NO_MARGIN, advanceOpenState, isBackfilledComment, isOldComment } from './commentBeforeOpen.js';
import { isNegativeHidden } from './negativeVisibility.js';
import { giftThrowIdentityKey } from './giftEventStore.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { isYtGiftOnlyCommentRow, isPaidRowWithoutMessage, isPaidRowMessageOnGiftCard } from './youtube/ytGiftOnlyRow.js';
import { textWithoutEmoteNames } from './platform/streamEmotes.js';
import { isUnvoicedVisitNotice } from './visitNoticeVoice.js';

/** @param {unknown} value @param {number} max */
function clippedText(value, max) {
  return String(value == null ? '' : value)
    .trim()
    .slice(0, max);
}

/**
 * 行単位で隠すためのセッション内シグネチャ。
 * @param {import('./supportActivityTimeline.js').TimelineItem|null|undefined} item
 * @returns {string}
 */
export function comeviewTimelineItemSignature(item) {
  if (!item || typeof item !== 'object') return '';
  const uid = clippedText(item.userId, 40);
  if (item.kind === 'gift') {
    return `g|${uid}|${clippedText(item.itemName, 120)}`;
  }
  return `c|${uid}|${clippedText(item.text, 500)}`;
}

/**
 * NG・「この行を隠す」・ネガティブを出さない設定をタイムラインへ適用する。
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]|unknown} timeline
 * @param {Set<string>} ngKeys
 * @param {Set<string>} hiddenSigs
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]}
 */
export function filterVisibleComeviewTimeline(timeline, ngKeys, hiddenSigs) {
  if (!Array.isArray(timeline)) return [];
  const ng = ngKeys instanceof Set ? ngKeys : new Set();
  const hidden = hiddenSigs instanceof Set ? hiddenSigs : new Set();
  return timeline.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (item.kind === 'comment' && isNegativeHidden(item.text)) return false;
    const sig = comeviewTimelineItemSignature(item);
    if (sig && hidden.has(sig)) return false;
    const userKey = comeviewUserKeyForRow({
      userId: item.userId,
      name: item.nickname
    });
    return !userKey || !ng.has(userKey);
  });
}

/**
 * 時系列昇順の末尾から最新 max 件を返す。
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]|unknown} timeline
 * @param {number} max
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]}
 */
export function keepLatestComeviewTimelineItems(timeline, max) {
  if (!Array.isArray(timeline)) return [];
  const cap = Number.isFinite(max) && max > 0 ? Math.floor(max) : 1;
  return timeline.length > cap ? timeline.slice(timeline.length - cap) : [...timeline];
}

/**
 * TimelineItem.key で未描画行だけを昇順のまま返す。
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]|unknown} timeline
 * @param {Set<string>} renderedKeys
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]}
 */
export function pickNewComeviewTimelineItems(timeline, renderedKeys) {
  if (!Array.isArray(timeline)) return [];
  const seen = new Set(renderedKeys instanceof Set ? renderedKeys : []);
  const fresh = [];
  for (const item of timeline) {
    const key = clippedText(item?.key, 500);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    fresh.push(item);
  }
  return fresh;
}

/**
 * 新しく届いた行を、いま来た分と、さかのぼって読み足した過去分(skipVoice)に分ける。順番は変えない。
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]|unknown} items
 * @returns {{ live: import('./supportActivityTimeline.js').TimelineItem[], past: import('./supportActivityTimeline.js').TimelineItem[] }}
 */
export function splitPastComeviewItems(items) {
  const list = Array.isArray(items) ? items : [];
  return { live: list.filter((item) => !isBackfilledComment(item)), past: list.filter(isBackfilledComment) };
}

/**
 * 過去分の行を、いま並んでいる行のどこに入れるか。描いてもすぐ削る行(一覧が limit 件で埋まっていて、どの行より古い)は返さない。
 * @param {readonly number[]} times いま並んでいる行の時刻(古い順)
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]} past 古い順
 * @param {number} limit
 * @returns {{ item: import('./supportActivityTimeline.js').TimelineItem, before: number }[]} before=この番号の行の前(times.length なら一番下)
 */
export function placePastComeviewItems(times, past, limit) {
  /** @type {{ item: import('./supportActivityTimeline.js').TimelineItem, before: number }[]} */
  const places = [];
  let before = times.length;
  for (let i = past.length - 1; i >= 0; i -= 1) {
    const at = Number(past[i].at) || 0;
    while (before > 0 && times[before - 1] > at) before -= 1;
    // この行より新しい行だけで一覧が埋まるなら、残り(もっと古い)も入らない
    if (times.length - before + places.length >= limit) break;
    places.push({ item: past[i], before });
  }
  return places.reverse();
}

/**
 * storage の配列全置換から、前回には無かった追加分だけを多重集合として抽出する。
 * FIFO で古い要素が落ちても、残存要素を新着として誤判定しない。
 *
 * @param {readonly Record<string, unknown>[]|unknown} previous
 * @param {readonly Record<string, unknown>[]|unknown} next
 * @param {'comment'|'gift'} kind
 * @returns {Record<string, unknown>[]}
 */
export function pickAppendedComeviewSnapshotRows(previous, next, kind) {
  const before = Array.isArray(previous) ? previous : [];
  const after = Array.isArray(next) ? next : [];
  const counts = new Map();
  for (const row of before) {
    const id = comeviewSnapshotRowIdentity(row, kind);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const added = [];
  for (const row of after) {
    const id = comeviewSnapshotRowIdentity(row, kind);
    const remaining = counts.get(id) || 0;
    if (remaining > 0) {
      counts.set(id, remaining - 1);
    } else {
      added.push(row);
    }
  }
  return added;
}

/**
 * 追加された storage 行に対応する TimelineItem だけを選ぶ。
 * TimelineItem 自体は現在の全テール/ギフト配列から生成するため、gift の key 連番も
 * 全置換リフレッシュ時と一致する。
 *
 * @param {readonly import('./supportActivityTimeline.js').TimelineItem[]|unknown} timeline
 * @param {readonly Record<string, unknown>[]|unknown} addedComments
 * @param {readonly Record<string, unknown>[]|unknown} addedGifts
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]}
 */
export function selectAppendedComeviewTimelineItems(
  timeline,
  addedComments,
  addedGifts
) {
  if (!Array.isArray(timeline)) return [];
  const counts = new Map();
  /** @param {Record<string, unknown>} row @param {'comment'|'gift'} kind */
  const addCount = (row, kind) => {
    const id = comeviewSnapshotRowIdentity(row, kind);
    counts.set(id, (counts.get(id) || 0) + 1);
  };
  if (Array.isArray(addedComments)) {
    for (const row of addedComments) addCount(row, 'comment');
  }
  if (Array.isArray(addedGifts)) {
    for (const row of addedGifts) addCount(row, 'gift');
  }
  const selected = [];
  for (const item of timeline) {
    const id = comeviewSnapshotRowIdentity(item, item?.kind);
    const remaining = counts.get(id) || 0;
    if (remaining <= 0) continue;
    counts.set(id, remaining - 1);
    selected.push(item);
  }
  return selected;
}

/**
 * @param {Record<string, unknown>|import('./supportActivityTimeline.js').TimelineItem|null|undefined} row
 * @param {'comment'|'gift'|unknown} kind
 * @returns {string}
 */
function comeviewSnapshotRowIdentity(row, kind) {
  const source =
    row && typeof row === 'object'
      ? /** @type {Record<string, unknown>} */ (row)
      : {};
  const at = Number(source.capturedAt ?? source.at);
  const capturedAt = Number.isFinite(at) ? at : 0;
  const userId = clippedText(source.userId, 40);
  if (kind === 'gift') {
    // 送り主の番号・メッセージは鍵に入れない: 本文から先に入れたギフトへ、あとで NDGR が組になると埋まる。
    //   入れていると同じ1回が「新しく足された行」に見え、コメビュに2行出て2回読まれた(giftEventStore.giftThrowIdentityKey)。
    return `g${giftThrowIdentityKey(source)}`;
  }
  return JSON.stringify([
    'c',
    clippedText(source.commentNo, 40),
    userId,
    clippedText(source.text, 500),
    capturedAt
  ]);
}

/**
 * v0.1.679 二重表示根治: 行の安定識別子。
 * テール行と正本(IDB)行は同じコメントでも capturedAt / id がズレることがある
 * (再キャプチャ・IDB autoIncrement)ため、経路を跨いで安定なのは commentNo だけ。
 * @param {Record<string, unknown>|null|undefined} row 生行 or TimelineItem
 * @returns {string} commentNo(無ければ '')
 */
export function commentNoOfComeviewRow(row) {
  if (!row || typeof row !== 'object') return '';
  const source = /** @type {Record<string, unknown>} */ (row);
  return clippedText(source.commentNo ?? source.no, 40);
}

/**
 * commentNo が既出のコメント行を除く(無番号行は素通し=従来挙動)。
 * @param {readonly Record<string, unknown>[]|unknown} rows
 * @param {Set<string>} seenNos
 * @returns {Record<string, unknown>[]}
 */
export function filterUnseenComeviewComments(rows, seenNos) {
  if (!Array.isArray(rows)) return [];
  const seen = seenNos instanceof Set ? seenNos : new Set();
  return rows.filter((row) => {
    const no = commentNoOfComeviewRow(row);
    return !no || !seen.has(no);
  });
}

/**
 * v0.1.1805: 読み上げに回す前に、開く前の古いコメント(後からまとめて届く分)を外す。
 *   PC 実測(NHK BS 実況): コメビュを開いて約26秒後に、開く前のコメント100件以上が番号付き・
 *   ユーザー無し・時刻=受け取った時刻でまとめて届き、読み上げ待ちに入ってから全部「古い」で捨てられ、
 *   届いた件数・飛ばした件数を膨らませていた。時刻では見分けられないので、番号で見分ける:
 *   見分け方は会場・スマホへ送る声と同じ(commentBeforeOpen.js)。番号の無い行・ギフトは通す。
 * @param {readonly Record<string, unknown>[]} items
 * @param {number} maxNo これまでに読みに回した最大の番号(0=まだ)
 * @param {number} [margin]
 * @returns {{ fresh: Record<string, unknown>[], backlog: number, maxNo: number }}
 */
export function splitVoiceBacklogByCommentNo(items, maxNo, margin = VOICE_BACKLOG_NO_MARGIN) {
  const list = Array.isArray(items) ? items : [];
  const { hiNo } = advanceOpenState({ hiNo: maxNo }, list.filter((item) => item?.kind === 'comment'));
  const fresh = list.filter((item) => item?.kind !== 'comment' || !isOldComment(item, maxNo, margin));
  return { fresh, backlog: list.length - fresh.length, maxNo: hiNo };
}

/**
 * v0.1.1804: 整合リフレッシュ(全量描画)で初めて画面に出たコメントのうち、読み上げに回す分。
 *   リフレッシュ中に届いたコメントは全量描画が先に出して「既出」に登録するため、後から来る
 *   差分(hot append)では読み上げられず、声だけ抜けていた。番号があり未出で、届いてから
 *   maxAgeMs 以内のものだけ返す(古い行をまとめて読まない)。
 * @param {readonly Record<string, unknown>[]|unknown} timeline
 * @param {Set<string>} seenNos
 * @param {number} nowMs
 * @param {number} maxAgeMs
 * @returns {Record<string, unknown>[]}
 */
export function pickRefreshVoiceItems(timeline, seenNos, nowMs, maxAgeMs) {
  if (!Array.isArray(timeline)) return [];
  const seen = seenNos instanceof Set ? seenNos : new Set();
  return timeline.filter((item) => {
    if (!item || item.kind !== 'comment') return false;
    const no = commentNoOfComeviewRow(item);
    if (!no || seen.has(no)) return false;
    const age = nowMs - Number(item.at);
    return Number.isFinite(age) && age >= 0 && age <= maxAgeMs;
  });
}

/**
 * ギフトの「再キャプチャ重複」を除く。同一内容(uid/アイテム/pt/メッセージ)のギフトが
 * windowMs 以内に再出現したら重複として捨てる(同じ人が本当に2回投げるのは通常分単位で離れる)。
 * seenAtBySig は呼び出し側が保持する Map(sig→最後に見た at)。本関数が更新する。
 * @param {readonly Record<string, unknown>[]|unknown} rows
 * @param {Map<string, number>} seenAtBySig
 * @param {number} [windowMs]
 * @returns {Record<string, unknown>[]}
 */
export function pickUnseenComeviewGifts(rows, seenAtBySig, windowMs = 90_000) {
  if (!Array.isArray(rows)) return [];
  const seen = seenAtBySig instanceof Map ? seenAtBySig : new Map();
  const win = Number.isFinite(windowMs) && windowMs >= 0 ? windowMs : 90_000;
  const fresh = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const source = /** @type {Record<string, unknown>} */ (row);
    const point = Number(source.point);
    const sig = JSON.stringify([
      clippedText(source.userId, 40),
      clippedText(source.itemName, 120),
      Number.isFinite(point) && point >= 0 ? Math.floor(point) : 0,
      clippedText(source.message, 300)
    ]);
    const atRaw = Number(source.capturedAt ?? source.at);
    const at = Number.isFinite(atRaw) ? atRaw : 0;
    const last = seen.get(sig);
    if (last != null && Math.abs(at - last) <= win) continue;
    seen.set(sig, at);
    fresh.push(row);
  }
  return fresh;
}

/**
 * @param {{scrollTop?:number,clientHeight?:number,scrollHeight?:number}|null|undefined} metrics
 * @param {number} [threshold]
 * @returns {boolean}
 */
export function isComeviewNearBottom(metrics, threshold = 80) {
  const scrollTop = Math.max(0, Number(metrics?.scrollTop) || 0);
  const clientHeight = Math.max(0, Number(metrics?.clientHeight) || 0);
  const scrollHeight = Math.max(0, Number(metrics?.scrollHeight) || 0);
  const limit =
    Number.isFinite(threshold) && threshold >= 0 ? Number(threshold) : 80;
  return Math.max(0, scrollHeight - clientHeight - scrollTop) <= limit;
}

/**
 * コメビュの一覧: コメントとギフトのカードを古い順に1本にする(全部を通してから呼び出し側が末尾へ絞る)。
 *   共有の builder の asc+limit は古い側から limit 件を返すので、limit は全件より小さくしない。
 * @param {readonly any[]|unknown} comments
 * @param {readonly any[]|unknown} gifts
 * @param {number} minLimit
 * @param {Record<string, { avatarUrl?: string }>} [profiles] 名前と顔の控え
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]}
 */
export function buildComeviewTimeline(comments, gifts, minLimit, profiles = {}) {
  // 他サービスのギフトはコメントの行にも残るので、カードと重なるだけの行は外す(ニコ生の行には当たらない)
  //   2026-12-05: 一言の無いスーパーチャット等(本文が空・金額あり)も、カードがあるので「（本文なし・No.N）」の行を出さない
  //   2026-12-23: 本文が金額の言い直しだけ(チアだけの「100ビッツ」・Kicks の「〜を贈りました」)も同じ(ytGiftOnlyRow.js)
  //   2026-12-23: 一言のある有料の行も外す。一言はカードに載る(paidRowMessage)ので、行と合わせて 2 回出し・2 回読んでいた
  const commentList = (Array.isArray(comments) ? comments : []).filter(
    (c) => !isYtGiftOnlyCommentRow(c) && !isPaidRowWithoutMessage(c) && !isPaidRowMessageOnGiftCard(c)
  );
  // ギフトの記録は顔の画像を持たない。同じ人のコメントの行か、名前と顔の控えから付ける
  const faces = new Map((Array.isArray(comments) ? comments : []).filter((c) => c?.userId && c.avatarUrl).map((c) => [String(c.userId), c.avatarUrl]));
  const giftList = (Array.isArray(gifts) ? gifts : []).map((g) => {
    const uid = String(g?.userId || '');
    const avatarUrl = g?.avatarUrl || faces.get(uid) || profiles[uid]?.avatarUrl;
    return avatarUrl ? { ...g, avatarUrl } : g;
  });
  return buildSupportActivityTimeline(commentList, giftList, {
    order: 'asc',
    limit: Math.max(minLimit, commentList.length + giftList.length)
  });
}

/**
 * コメビュの読み上げで声にする本文(名前は付けない)。ギフトは「ギフト、○○を贈りました。一言」、コメントは本文、来場のお知らせは空。
 * @param {any} item 一覧の1件(TimelineItem)
 * @returns {string}
 */
export function comeviewVoiceBodyOf(item) {
  if (!item || typeof item !== 'object') return '';
  // 来場のお知らせは一覧に出すが読まない(会場と同じ決まり・visitNoticeVoice.js)。空なら読む列に入れず「鳴らない」と知らせる。
  if (item.kind !== 'gift') return isUnvoicedVisitNotice(item) ? '' : textWithoutEmoteNames(item.text, (item.emotes || []).map((/** @type {{ name: string }} */ e) => e.name));
  const count = item.gift?.count > 1 ? `を${item.gift.count}個` : 'を';
  // 2026-12-05: 一覧(応援タイムライン)のギフトは itemName / message に名前と一言を持つ(gift.name は無い)。
  //   gift.name だけを見ていたので、どのギフトも「アイテム」と読んでいた(TikTok の PC 実測で Rose を「アイテム」)。
  return `ギフト、${item.gift?.name || String(item.itemName || '').trim() || 'アイテム'}${count}贈りました。${item.gift?.message || String(item.message || '').trim()}`.trim();
}

/**
 * 手元に控える一覧を時刻の順にして、新しい側から max 件残す。
 *   さかのぼって読んだ過去分は後から届くので、届いた順のまま絞ると、いまのコメントのほうが先に落ちる。
 * @template {{ at?: unknown }} T
 * @param {readonly T[]} items
 * @param {number} max
 * @returns {T[]}
 */
export function keepLatestByTime(items, max) {
  return [...items].sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0)).slice(-max);
}
