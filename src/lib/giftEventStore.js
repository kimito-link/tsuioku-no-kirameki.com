/**
 * v0.1.206 Phase A: NDGR gift event の時系列ストア（純関数）。
 *
 * v0.1.204 で proto 準拠 decode が確立、v0.1.205 prep で intercept 経路が新フィールド
 * (itemId / itemName / point / message / contributionRank) を payload に同梱した。
 * 本 lib では個別 event を時系列で保存し、ranking と履歴を構築する。
 *
 * 既存 mergeGiftUsers（throwCount 集約）とは別経路。この lib は「個別 event の
 * 詳細を保持」する役割で、ranking 構築や履歴一覧で使う。
 *
 * 副作用なし。
 */

import { isPlausibleGiftDisplayText } from './giftDisplayNickname.js';

/**
 * @typedef {{
 *   userId: string,
 *   nickname: string,
 *   itemId: string,
 *   itemName: string,
 *   point: number,
 *   message: string,
 *   contributionRank: number|null,
 *   capturedAt: number,
 *   messageId?: string,
 *   pairedWithText?: boolean,
 *   fromText?: boolean,
 *   noticeKey?: string,
 *   awaitingItem?: boolean,
 *   mergedItemless?: boolean,
 *   itemlessMessageId?: string,
 *   ndgrAt?: number,
 *   thrownAt?: number,
 *   throwIdentity?: string
 * }} StoredGiftEvent
 *
 * capturedAt は拡張に届いた時刻(組にする・新着かを見る)。thrownAt は投げられた時刻で、過去ログ・タイムシフト・
 * 途中から開いた配信では届いた時刻と違う。画面と書き出しに出す時刻は readStoredGiftEvents が thrownAt にそろえる。
 *
 * @typedef {{
 *   userId?: string,
 *   nickname?: string,
 *   itemId?: string,
 *   itemName?: string,
 *   point?: number,
 *   message?: string,
 *   contributionRank?: number,
 *   messageId?: string,
 *   itemlessMessageId?: string,
 *   mergedItemless?: boolean,
 *   noticeKey?: string,
 *   thrownAt?: number
 * }} IncomingGiftEvent
 *
 * @typedef {{
 *   next: StoredGiftEvent[],
 *   added: StoredGiftEvent[],
 *   storageTouched: boolean,
 *   overflow?: StoredGiftEvent[]
 * }} GiftEventAppendResult
 */

import { scrubGiftRankingNickname } from './giftDisplayNickname.js';

/**
 * nls_gift_events_<lv> に置く件数の上限(画面・演出が見る新しい側)。超えた古い分は捨てずに overflow で返し、
 * 呼び出し側(giftStorageRmw)が置き場(nls_giftev_old_<lv>・giftEventsArchive.js)へ移す。
 * 上限を超えたら上限の 1/5(500 件なら 100 件)をまとめて移す=置き場の書き直しは 100 ギフトに 1 回。
 */
const DEFAULT_MAX_EVENTS = 500;

/**
 * 過去ログの束を1件として読んでいた版(〜0.1.2549)が残した偽のギフト。
 *   アイテムIDの欄に NDGR のメッセージ番号(EhoKE…)が入り、送り主・アイテム名・pt はどれも無い。
 * @param {any} e
 * @returns {boolean}
 */
export function isMessageIdGiftGhost(e) {
  return !!e && typeof e === 'object' && /^EhoKE/.test(String(e.itemId ?? '')) &&
    !e.userId && !e.nickname && !e.itemName && !(Number(e.point) > 0);
}

/**
 * 既存 events リストに新 event を追加。容量超過時は古い分を overflow として返す(捨てない)。
 *
 * @param {StoredGiftEvent[]|null|undefined} existing
 * @param {IncomingGiftEvent[]|null|undefined} incoming
 * @param {number} now
 * @param {number} [maxEvents]
 * @returns {GiftEventAppendResult}
 */
export function appendGiftEvents(
  existing,
  incoming,
  now,
  maxEvents = DEFAULT_MAX_EVENTS
) {
  const base = Array.isArray(existing) ? existing : [];
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return { next: base, added: [], storageTouched: false };
  }
  /** @type {StoredGiftEvent[]} */
  const added = [];
  const result = base.filter((e) => !isMessageIdGiftGhost(e));
  let changed = result.length !== base.length;
  for (const inc of incoming) {
    const event = normalizeGiftEvent(inc, now);
    if (!event) continue;
    // NDGR の再接続・backward で同じ投げ(同じ meta.id)がもう一度届いたら足さない。
    //   番号の無い event(コメント本文由来・古い保存分)はここでは落とさない=同じ物の2回投げは両方残る。
    //   アイテム無しの1件目を組み込んだ記録は、その1件目の番号(itemlessMessageId)でも見分ける。
    if (event.messageId && result.some((e) => e.messageId === event.messageId || e.itemlessMessageId === event.messageId)) {
      continue;
    }
    // コメント欄の通知は、ページを読み直すと「もう数えた」の記憶が消えて最初から数え直される。
    //   何回目の通知か(noticeKey)を保存側にも残し、保存済みの回は足さない(公式9件が16件になっていた)。
    if (event.noticeKey && result.some((e) => e.noticeKey === event.noticeKey)) continue;
    // 1回の投げで NDGR が「アイテム無し」の1件と「アイテム付き」の1件を続けて送ってくる(#1334・#1344)。
    //   アイテム無しの1件は、同じ人・同じ pt のアイテム付きの1件と組にして1件にまとめる(isItemlessGiftTwin)。
    if (isItemlessGiftEvent(event)) {
      if (placeItemlessGiftEvent(result, event, now, added)) changed = true;
      continue;
    }
    // 同じ1回の投げが NDGR(構造化)とコメント本文(番号・アイテムID無し)の両方から届く配信がある。
    //   両方を足すと送り主が2人に分かれ、回数・pt が倍になる(一覧・会場・レポート・人数すべて)。
    //   NDGR 1件とコメント本文1件を「1対1」で組にする: 組になった NDGR には pairedWithText を付け、
    //   もう本文を吸わない。こうすると届く順に関係なく、組の数 = min(NDGR の数, 本文の数) になる(#1332)。
    if (isTextDerivedGiftEvent(event)) {
      const idx = findLastIndex(
        result,
        (e) => !isTextDerivedGiftEvent(e) && !e.pairedWithText && isSameGiftThrow(e, event)
      );
      if (idx >= 0) {
        const prev = result[idx];
        // アイテム無しの1件にはアイテム名を本文から補う(会場・コメビュの「もう出した」鍵は変えない)。
        result[idx] = prev.itemName
          ? { ...prev, pairedWithText: true, ...noticeKeyOf(event) }
          : keepThrowIdentity(prev, { ...prev, itemName: event.itemName, pairedWithText: true, ...noticeKeyOf(event) });
        changed = true;
        continue;
      }
      // 組む NDGR が無い=別の1回(NDGR の取りこぼし)。同じ投げ方の NDGR から送り主を引き継ぐ。
      const stored = withTextCopySender(event, resolveTextCopySender(result, event));
      result.push(stored);
      added.push(stored);
      continue;
    }
    const twin = findNearestTwin(result, event, now, (e) => e.awaitingItem === true && isItemlessGiftTwinEvent(e, event, now));
    if (twin >= 0) {
      // 先に入れたアイテム無しの1件に、アイテム付きの1件を組み込む(時刻・並び・名前は先の方を残す)。
      result[twin] = mergeItemlessTwin(result[twin], event);
      changed = true;
    } else {
      const idx = findLastIndex(result, (e) => isTextDerivedGiftEvent(e) && isSameGiftThrow(event, e));
      if (idx >= 0) {
        // 先に本文から入れた1件に、NDGR の番号・アイテムID等を補う(時刻は先に入れたものを残す)。
        const prev = result[idx];
        result[idx] = {
          ...event,
          nickname: event.nickname || prev.nickname,
          capturedAt: prev.capturedAt,
          ...(prev.capturedAt !== now ? { ndgrAt: now } : {}),
          pairedWithText: true,
          ...noticeKeyOf(prev)
        };
        changed = true;
      } else {
        result.push(event);
        added.push(event);
      }
    }
    // 組にならずに残っている本文の1件の送り主を、今ある NDGR から決め直す(届く順で送り主が変わらない)。
    if (event.userId) {
      for (let i = 0; i < result.length; i++) {
        const t = result[i];
        if (!isTextDerivedGiftEvent(t) || !isSameGiftThrow(event, t)) continue;
        const next = withTextCopySender(t, resolveTextCopySender(result, t));
        if (next !== t) {
          result[i] = next;
          changed = true;
        }
      }
    }
  }
  if (added.length === 0 && !changed) {
    return { next: base, added: [], storageTouched: false };
  }
  const cap = positiveIntOr(maxEvents, DEFAULT_MAX_EVENTS);
  if (result.length <= cap) return { next: result, added, storageTouched: true };
  const keep = cap - Math.floor(cap / 5);
  return { next: result.slice(-keep), added, storageTouched: true, overflow: result.slice(0, result.length - keep) };
}

/**
 * 1回の投げを見分ける鍵(会場の投げ演出・効果音・読み上げ、コメビュの新着判定が「もう出したか」を見る鍵)。
 *   本文から先に入れた1件へ、あとから NDGR が組になると送り主の番号・アイテムID・メッセージが埋まる。
 *   それを鍵に入れると、同じ1回が別の投げに見えて演出も声も2回出る。
 *   組にしても変わらないもの(先に入れた時刻・名前・アイテム名・pt)だけで作る。
 *   appendGiftEvents は組にするとき時刻を先の方のまま残し、名前・アイテム名・pt は isSameGiftThrow で一致を確かめている。
 *   アイテム無しの1件(#1334)にあとでアイテム名が付くときは、最初の鍵を throwIdentity に残すので鍵は変わらない。
 *   コメビュの行(at)にもそのまま使えるよう、時刻は capturedAt が無ければ at を見る。
 * @param {Record<string, any>|null|undefined} ev 保存されたギフト(StoredGiftEvent)またはコメビュのギフト行
 * @returns {string}
 */
export function giftThrowIdentityKey(ev) {
  const e = ev && typeof ev === 'object' ? ev : {};
  const at = Number(e.capturedAt ?? e.at);
  const point = Number(e.point);
  // アイテム無しの1件にあとからアイテム・名前が付いたときは、最初に保存したときの鍵(throwIdentity)を使う。
  if (typeof e.throwIdentity === 'string' && e.throwIdentity) return e.throwIdentity;
  const item = e.itemName;
  return JSON.stringify([
    Number.isFinite(at) && at >= 0 ? at : 0,
    normGiftText(String(e.nickname ?? '').trim().slice(0, 200)),
    normGiftText(String(item ?? '').trim().slice(0, 120)),
    Number.isFinite(point) && point >= 0 ? Math.floor(point) : 0
  ]);
}

/**
 * 1回の投げで NDGR が送ってくる「アイテム無しの1件」と「アイテム付きの1件」を組にする時間の幅(#1334・#1344)。
 *   実配信では2件目が 50〜220ms 後に届いた。同じ人が同じギフトを投げ直した間隔(3秒)より十分短く、余裕を持たせて 2 秒。
 */
export const ITEMLESS_GIFT_TWIN_WINDOW_MS = 2_000;

/**
 * アイテムID もアイテム名も無いギフトか(NDGR が1回の投げで先に送ってくる1件目)。
 * コメント本文から作る1件は必ずアイテム名を持つので、これには当たらない。
 * @param {Record<string, any>|null|undefined} e
 */
export function isItemlessGiftEvent(e) {
  return !!e && typeof e === 'object' && !String(e.itemId ?? '').trim() && !String(e.itemName ?? '').trim();
}

/**
 * 2件のギフトの時刻の差。投げられた時刻が両方分かればそれで比べる
 * (過去ログやタイムシフトでは、1回の投げの2件が数秒ずれて届く)。分からなければ渡された時刻(届いた時刻)で比べる。
 * @param {Record<string, any>} a
 * @param {Record<string, any>} b
 * @param {number} aAt
 * @param {number} bAt
 */
export function giftTwinGapMs(a, b, aAt, bAt) {
  const known = Number(a?.thrownAt) > 0 && Number(b?.thrownAt) > 0;
  return Math.abs(known ? Number(a.thrownAt) - Number(b.thrownAt) : (Number(aAt) || 0) - (Number(bAt) || 0));
}

/**
 * アイテム無しの1件と、アイテム付きの1件が同じ1回の投げか(同じ人・同じ pt・時刻の差 giftTwinGapMs が幅以内)。
 * 取り込み口(giftItemlessHold)と保存(appendGiftEvents)の両方がこの1つの決まりを使う。
 * @param {Record<string, any>} itemless
 * @param {Record<string, any>} full
 * @param {number} itemlessAt
 * @param {number} fullAt
 * @param {number} [windowMs]
 */
export function isItemlessGiftTwin(itemless, full, itemlessAt, fullAt, windowMs = ITEMLESS_GIFT_TWIN_WINDOW_MS) {
  if (!itemless || !full || isItemlessGiftEvent(full)) return false;
  const a = Number(itemless.point);
  const b = Number(full.point);
  if (!Number.isFinite(a) || a !== b) return false;
  if (!(giftTwinGapMs(itemless, full, itemlessAt, fullAt) <= windowMs)) return false;
  return isSameGiftSender(itemless, full);
}

/**
 * 2件の NDGR ギフトの送り主が同じか。番号が両方あれば番号、無ければ名前(空と「名無し」は同じ匿名)。
 * @param {Record<string, any>} a
 * @param {Record<string, any>} b
 */
function isSameGiftSender(a, b) {
  const ua = String(a.userId ?? '').trim();
  const ub = String(b.userId ?? '').trim();
  if (ua && ub) return ua === ub;
  const na = normGiftText(a.nickname);
  const nb = normGiftText(b.nickname);
  if (na === nb) return true;
  return (na === '' || na === '名無し') && (nb === '' || nb === '名無し');
}

/**
 * 保存されたギフトの NDGR が届いた時刻(本文の1件に組んだときは本文の時刻と別に持つ)。
 * 片割れかどうかはこの時刻で比べる(保存のときも、過去の保存を読むとき=readStoredGiftEvents も)。
 * @param {Record<string, any>} e
 */
export function giftEventTwinAt(e) {
  return Number(e?.ndgrAt ?? e?.capturedAt) || 0;
}

/**
 * 画面と書き出しに渡す形: capturedAt を投げられた時刻(thrownAt)にする。「もう出したか」の鍵と組にする時刻は保存のときのまま。
 * @param {any} e
 * @returns {any}
 */
export function giftEventAtThrownTime(e) {
  if (!(Number(e?.thrownAt) > 0) || e.capturedAt === e.thrownAt) return e;
  return { ...e, throwIdentity: giftThrowIdentityKey(e), ndgrAt: giftEventTwinAt(e), capturedAt: e.thrownAt };
}
const twinAt = giftEventTwinAt;

/** 投げられた時刻の差がこれ以内なら、本文から補ったアイテム名が違っても同じ1回(タイムシフトの実測は約20ms)。 */
const SURE_TWIN_THROWN_GAP_MS = 500;

/**
 * 本文から補ったアイテム名が、届いたアイテム付きの1件と違うか(同じ人の同じ pt の別の投げの本文と組んでいた)。
 * @param {StoredGiftEvent} waiting
 * @param {StoredGiftEvent} full
 */
function hasOtherItemFromText(waiting, full) {
  const item = normGiftText(waiting.itemName);
  return item !== '' && item !== normGiftText(full.itemName);
}

/**
 * 保存済みのアイテム無しの1件(awaitingItem)と、届いたアイテム付きの1件が同じ投げか。
 * 先に本文と組んで別のアイテム名が付いていれば、投げられた時刻がほぼ同じときだけ。
 * @param {StoredGiftEvent} waiting
 * @param {StoredGiftEvent} full
 * @param {number} now
 */
function isItemlessGiftTwinEvent(waiting, full, now) {
  if (hasOtherItemFromText(waiting, full)) {
    if (!(Number(waiting.thrownAt) > 0 && Number(full.thrownAt) > 0)) return false;
    return isItemlessGiftTwin(waiting, full, twinAt(waiting), now, SURE_TWIN_THROWN_GAP_MS);
  }
  return isItemlessGiftTwin(waiting, full, twinAt(waiting), now);
}

/**
 * アイテム無しの1件を置く。アイテム付きの片割れがもうあればそれに印を付けるだけ(件数は増えない)。
 * 無ければ本文の1件と組むか、片割れを待つ1件(awaitingItem)として足す=片割れが来なくても1回と数える。
 * @param {StoredGiftEvent[]} result
 * @param {StoredGiftEvent} event
 * @param {number} now
 * @param {StoredGiftEvent[]} added
 * @returns {boolean}
 */
function placeItemlessGiftEvent(result, event, now, added) {
  const full = findNearestTwin(
    result,
    event,
    now,
    (e) =>
      !isTextDerivedGiftEvent(e) &&
      e.awaitingItem !== true &&
      e.mergedItemless !== true &&
      isItemlessGiftTwin(event, e, now, twinAt(e))
  );
  if (full >= 0) {
    result[full] = {
      ...result[full],
      mergedItemless: true,
      ...(event.messageId ? { itemlessMessageId: event.messageId } : {})
    };
    return true;
  }
  const waiting = { ...event, awaitingItem: true };
  const text = findLastIndex(result, (e) => isTextDerivedGiftEvent(e) && isSameGiftThrow(waiting, e));
  if (text >= 0) {
    const prev = result[text];
    result[text] = {
      ...waiting,
      nickname: event.nickname || prev.nickname,
      itemName: prev.itemName,
      capturedAt: prev.capturedAt,
      ...(prev.capturedAt !== now ? { ndgrAt: now } : {}),
      pairedWithText: true,
      ...noticeKeyOf(prev)
    };
    return true;
  }
  result.push(waiting);
  added.push(waiting);
  return true;
}

/**
 * 待っていたアイテム無しの1件に、アイテム付きの1件を組み込む。アイテム・番号は付いた方、
 * 時刻・名前は先の方を残す(並びと会場・コメビュの「もう出した」鍵が動かない)。
 * @param {StoredGiftEvent} waiting
 * @param {StoredGiftEvent} full
 * @returns {StoredGiftEvent}
 */
function mergeItemlessTwin(waiting, full) {
  const prev = { ...waiting };
  delete prev.awaitingItem;
  delete prev.ndgrAt;
  if (hasOtherItemFromText(waiting, full)) {
    // 別の投げの本文と組んでいた。組を外し、本文はその投げの NDGR と組み直せるようにする
    delete prev.pairedWithText;
    delete prev.noticeKey;
    prev.capturedAt = twinAt(waiting);
  }
  return keepThrowIdentity(waiting, {
    ...prev,
    ...full,
    userId: full.userId || prev.userId,
    nickname: prev.nickname || full.nickname,
    itemName: full.itemName || prev.itemName,
    message: full.message || prev.message,
    contributionRank: full.contributionRank ?? prev.contributionRank,
    capturedAt: prev.capturedAt,
    ...(prev.pairedWithText ? { pairedWithText: true } : {}),
    mergedItemless: true,
    ...(prev.messageId ? { itemlessMessageId: prev.messageId } : {})
  });
}

/**
 * 組にして中身が変わっても「1回の投げ」の鍵が最初に保存したときのままになるよう、鍵が変わるなら元の鍵を残す。
 * @param {StoredGiftEvent} prev
 * @param {StoredGiftEvent} next
 * @returns {StoredGiftEvent}
 */
function keepThrowIdentity(prev, next) {
  const rest = { ...next };
  delete rest.throwIdentity;
  const key = giftThrowIdentityKey(prev);
  return giftThrowIdentityKey(rest) === key ? rest : { ...rest, throwIdentity: key };
}

/** 投げられた時刻が今よりこれ以上先なら、PC の時計とのずれではなく読み違いとみなして使わない。 */
const THROWN_AT_FUTURE_TOLERANCE_MS = 60_000;

/** 同じ投げとみなす時間の幅(NDGR とコメント欄の描画・走査のずれを吸収する)。 */
const SAME_THROW_WINDOW_MS = 3 * 60_000;

/**
 * コメント本文「○○さんがギフト「…（Npt）」を贈りました」から作った event か
 * (番号もアイテムIDも持たない)。NDGR の event は匿名でもアイテムIDを持つ。
 * @param {StoredGiftEvent} e
 */
function isTextDerivedGiftEvent(e) {
  if (e.awaitingItem === true) return false; // NDGR のアイテム無しの1件(匿名でも本文由来ではない)
  return e.fromText === true || (!e.userId && !e.itemId);
}

/**
 * 組にならなかった本文由来の1件の送り主 userId。同じ投げ方(isSameGiftThrow)の NDGR が
 * 1人分の userId だけを持つときにその userId、0人・2人以上(同名の別人)なら ''。
 * @param {StoredGiftEvent[]} events
 * @param {StoredGiftEvent} text
 * @returns {string}
 */
function resolveTextCopySender(events, text) {
  let uid = '';
  for (const e of events) {
    if (isTextDerivedGiftEvent(e) || !e.userId || !isSameGiftThrow(e, text)) continue;
    if (uid && uid !== e.userId) return '';
    uid = e.userId;
  }
  return uid;
}

/**
 * 本文由来の1件に送り主 userId を付け直す(変わらなければ同じ物を返す)。
 * userId が付いても本文由来だと分かるよう fromText を立てる(あとの NDGR と組になれる)。
 * @param {StoredGiftEvent} text
 * @param {string} userId
 * @returns {StoredGiftEvent}
 */
function withTextCopySender(text, userId) {
  if ((text.userId || '') === userId) return text;
  return { ...text, userId, fromText: true };
}

/**
 * 組にするとき引き継ぐ、コメント欄の通知の鍵(無ければ何も足さない)。
 * @param {StoredGiftEvent} e
 */
function noticeKeyOf(e) {
  return e.noticeKey ? { noticeKey: e.noticeKey } : {};
}

/** @param {unknown} v */
function normGiftText(v) {
  return String(v ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * 片割れの候補のうち、時刻がいちばん近いものの位置(同じ人が続けて投げても、それぞれ自分の片割れと組む)。
 * @param {StoredGiftEvent[]} events
 * @param {StoredGiftEvent} event
 * @param {number} now
 * @param {(e: StoredGiftEvent) => boolean} pred
 * @returns {number}
 */
function findNearestTwin(events, event, now, pred) {
  let best = -1;
  let bestGap = Infinity;
  events.forEach((e, i) => {
    if (!pred(e)) return;
    const gap = giftTwinGapMs(e, event, twinAt(e), now);
    if (gap < bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}

/**
 * 過去の投げか(届いたときには投げられてから長く経っていた=タイムシフト・途中から開いた配信)。
 * @param {StoredGiftEvent} e
 */
function isReplayedGift(e) {
  return Number(e.thrownAt) > 0 && twinAt(e) - Number(e.thrownAt) > SAME_THROW_WINDOW_MS;
}

/**
 * 構造化 event と本文由来 event が同じ1回の投げか(名前・アイテム名・pt・時刻の近さ)。
 * 匿名の NDGR は名前が空のことがあり、本文側は「名無し」になる。
 * @param {StoredGiftEvent} structured
 * @param {StoredGiftEvent} text
 */
function isSameGiftThrow(structured, text) {
  if (structured.point !== text.point) return false;
  const item = normGiftText(text.itemName);
  if (!item) return false;
  const structuredItem = normGiftText(structured.itemName);
  // NDGR のアイテム無しの1件(awaitingItem)は、まだアイテム名が無ければどのアイテムの本文とも組になれる。
  if (structuredItem !== item && !(structured.awaitingItem === true && !structuredItem)) return false;
  // 本文は投げられた時刻を持たない。過去の投げは NDGR がまとめて先に届き、本文は再生に合わせて後から出るので時刻では比べない
  if (!isReplayedGift(structured) && giftTwinGapMs(structured, text, structured.capturedAt, text.capturedAt) > SAME_THROW_WINDOW_MS) return false;
  const a = normGiftText(structured.nickname);
  const b = normGiftText(text.nickname);
  if (a === b) return true;
  return !structured.userId && !a && b === '名無し';
}

/**
 * @template T
 * @param {T[]} arr
 * @param {(v: T) => boolean} pred
 * @returns {number}
 */
function findLastIndex(arr, pred) {
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return i;
  return -1;
}

/**
 * contribution_rank が来ている event だけを抽出して、ranking 順にソート。
 * 同じ userId の複数 event がある場合は最新の capturedAt を採用。
 *
 * @param {StoredGiftEvent[]|null|undefined} events
 * @returns {Array<{rank: number, userId: string, nickname: string, point: number, capturedAt: number}>}
 */
export function buildContributionRankingFromEvents(events) {
  if (!Array.isArray(events)) return [];
  /** @type {Map<string, {rank: number, userId: string, nickname: string, point: number, capturedAt: number}>} */
  const latest = new Map();
  for (const e of events) {
    if (
      typeof e?.contributionRank !== 'number' ||
      !Number.isFinite(e.contributionRank) ||
      e.contributionRank <= 0
    ) {
      continue;
    }
    const uid = e.userId || `__anon_${e.itemId || 'x'}_${e.capturedAt}`;
    const existing = latest.get(uid);
    if (!existing || e.capturedAt > existing.capturedAt) {
      latest.set(uid, {
        rank: e.contributionRank,
        userId: e.userId,
        nickname: e.nickname,
        point: e.point,
        capturedAt: e.capturedAt
      });
    }
  }
  return [...latest.values()].sort((a, b) => a.rank - b.rank);
}

/**
 * 直近 N 件のギフト履歴を時系列降順で返す。
 *
 * @param {StoredGiftEvent[]|null|undefined} events
 * @param {number} [limit]
 * @returns {Array<{senderName: string, points: number, itemName: string, capturedAt: number}>}
 */
export function buildGiftHistoryFromEvents(events, limit = 5) {
  if (!Array.isArray(events)) return [];
  const cap = positiveIntOr(limit, 5);
  return [...events]
    .sort((a, b) => b.capturedAt - a.capturedAt)
    .slice(0, cap)
    .map((e) => ({
      senderName: e.nickname || (e.userId ? `u/${e.userId}` : '名無し'),
      points: e.point,
      itemName: e.itemName,
      capturedAt: e.capturedAt
    }));
}

/**
 * 配信単位の合計ポイントとイベント数を計算する。
 *
 * @param {StoredGiftEvent[]|null|undefined} events
 * @returns {{ totalEvents: number, totalPoints: number, uniqueSenders: number }}
 */
export function summarizeGiftEvents(events) {
  if (!Array.isArray(events)) {
    return { totalEvents: 0, totalPoints: 0, uniqueSenders: 0 };
  }
  let totalPoints = 0;
  /** @type {Set<string>} */
  const senders = new Set();
  for (const e of events) {
    totalPoints += typeof e?.point === 'number' && Number.isFinite(e.point) ? e.point : 0;
    if (e?.userId) senders.add(e.userId);
  }
  return {
    totalEvents: events.length,
    totalPoints,
    uniqueSenders: senders.size
  };
}

/**
 * v0.1.318: ギフト送信者ごとに合計ポイントと投げ回数を集計し、合計pt降順で返す。
 *
 * ユーザー要望「投げた人ごとに、どれぐらい投げたか正確な数(pt)を多い順に」用。
 * ギフト履歴レーンが、公式 DOM 履歴も保存 throws も無い配信で「回数」しか出せて
 * いなかった不足を、個別 event の point 合算（正確な投げ量）で埋める。
 *
 * 送信者キー（会議室確定）: userId（非空）優先 → 無ければ nickname → 無ければ
 * '名無し'。userId 優先で nickname 表記揺れを吸収。nickname バケットは同名別人
 * 合算リスクがあるが、公式 DOM 履歴も name 別集計なので整合・許容。
 *
 * point は NDGR decode の値（n-air-app atoms.proto 準拠 field4）。0 は無料ギフト
 * として計上、欠落/非数値は 0 扱い（fail-soft）。
 *
 * @param {StoredGiftEvent[]|null|undefined} events
 * @returns {Array<{ userKey: string, nickname: string, totalPoints: number, throwCount: number }>}
 */
export function aggregateGiftSenderTotals(events) {
  if (!Array.isArray(events)) return [];
  /** @type {Map<string, { userKey: string, nickname: string, totalPoints: number, throwCount: number, lastAt: number }>} */
  const map = new Map();
  for (const e of events) {
    if (!e || typeof e !== 'object') continue;
    const uid = String(e.userId ?? '').trim();
    const nick = scrubGiftRankingNickname(String(e.nickname ?? ''), uid);
    // 送信者バケットキー: uid > nickname > '名無し'
    const key = uid || nick || '名無し';
    const point =
      typeof e.point === 'number' && Number.isFinite(e.point) && e.point > 0
        ? e.point
        : 0;
    const at =
      typeof e.capturedAt === 'number' && Number.isFinite(e.capturedAt)
        ? e.capturedAt
        : 0;
    const existing = map.get(key);
    if (!existing) {
      // userKey: uid があれば実 uid（後段でリンク化）。uid 無しは合成キー
      // `__gift_sender_<bucket>`（リンク化されない・行ごとに一意でバケット衝突なし）。
      // nickname が空のバケットは「名無し」表示。
      const userKey = uid || `__gift_sender_${key}`;
      map.set(key, {
        userKey,
        nickname: uid ? nick : nick || '名無し',
        totalPoints: point,
        throwCount: 1,
        lastAt: at
      });
    } else {
      existing.totalPoints += point;
      existing.throwCount += 1;
      // 表示 nickname は最新 event のものを採用（表記揺れ時の最新優先）
      if (at >= existing.lastAt && nick) {
        existing.nickname = nick;
        existing.lastAt = at;
      }
    }
  }
  return [...map.values()]
    .map((v) => ({
      userKey: v.userKey,
      nickname: v.nickname,
      totalPoints: v.totalPoints,
      throwCount: v.throwCount
    }))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.throwCount !== a.throwCount) return b.throwCount - a.throwCount;
      return String(a.nickname).localeCompare(String(b.nickname));
    });
}

/**
 * @param {IncomingGiftEvent|null|undefined} raw
 * @param {number} now
 * @returns {StoredGiftEvent|null}
 */
function normalizeGiftEvent(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  const userId = String(raw.userId ?? '').trim();
  // v0.1.361: 文字化け（非テキストのバイト列を誤デコードした）送り主名は名前として
  //   採らない＝空に倒し、後段で「名無し」表示にフォールバックさせる（誤った名前より
  //   名無しを選ぶ。userId が在ればリンク・集計は従来どおり機能する）。
  const nicknameRaw = String(raw.nickname ?? '').trim();
  const nickname = isPlausibleGiftDisplayText(nicknameRaw) ? nicknameRaw : '';
  const itemId = String(raw.itemId ?? '').trim();
  const itemName = String(raw.itemName ?? '').trim();
  const point =
    typeof raw.point === 'number' && Number.isFinite(raw.point) ? raw.point : 0;
  // v0.1.361: ギフトメッセージも同様に文字化けを弾く（表示・エクスポートに出るため）。
  const messageRaw = String(raw.message ?? '').trim();
  const message = isPlausibleGiftDisplayText(messageRaw) ? messageRaw : '';
  const contributionRank =
    typeof raw.contributionRank === 'number' && Number.isFinite(raw.contributionRank)
      ? raw.contributionRank
      : null;
  // userId / itemId / itemName のいずれかが取れていれば valid
  if (!userId && !itemId && !itemName && !nickname) return null;
  if (isMessageIdGiftGhost({ userId, itemId, itemName, nickname, point })) return null;
  const messageId = String(raw.messageId ?? '').trim();
  // 取り込み口(giftItemlessHold)でアイテム無しの1件を組み込んだ印。
  const itemlessMessageId = String(/** @type {any} */ (raw).itemlessMessageId ?? '').trim();
  const mergedItemless = itemlessMessageId !== '' || /** @type {any} */ (raw).mergedItemless === true;
  const noticeKey = String(raw.noticeKey ?? '').trim();
  const thrownAt = Number(raw.thrownAt) || 0;
  return {
    userId,
    nickname,
    itemId,
    itemName,
    point,
    message,
    contributionRank,
    capturedAt: now,
    ...(thrownAt > 0 && thrownAt <= now + THROWN_AT_FUTURE_TOLERANCE_MS ? { thrownAt } : {}),
    ...(noticeKey ? { noticeKey } : {}),
    ...(messageId ? { messageId } : {}),
    ...(mergedItemless ? { mergedItemless: true } : {}),
    ...(itemlessMessageId ? { itemlessMessageId } : {})
  };
}

/**
 * @param {unknown} v
 * @param {number} fallback
 * @returns {number}
 */
function positiveIntOr(v, fallback) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    return Math.floor(v);
  }
  return fallback;
}
