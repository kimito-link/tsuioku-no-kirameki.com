/**
 * 応援ユーザーレーン用: nls_comments 相当の StoredComment 配列から userId 単位に集約した候補。
 *
 * 第2引数 liveId を省略（または null / 空文字）のときは liveId で絞り込まず集約する（契約 I6）。
 * popup からは当放送の lvId を渡し、別放送の行を混ぜない。
 */

import { normalizeLv as normalizeLvCanonical } from '../shared/niconico/liveId.js';
import { pickStrongestAvatarUrlForUser } from './supportGrowthTileSrc.js';
import { isSameAvatarUrl } from './avatarUrlCompare.js';
import { isAvatarUrlForUserId } from './avatarBroadcasterGuard.js';
import { RECENT_TEXT_KEEP } from './recentTextRing.js';
import {
  pickBetterInterceptNickname,
  pickGiftRankDisplayNicknameWithUidFallback
} from './giftDisplayNickname.js';
import { isAvatarObservedInCommentProfileMap } from './popupAvatarResolver.js';
import { createLaneAggregatesMemo, createLaneAggregatesMemoDiag } from './laneAggregatesMemo.js';
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';
import { copyPersonIdentityFields } from './influentialViewer.js';
import { isMarketingSupportRow } from './viewerCommentPace.js';

/** コメント行を userId ごとに束ねる(元の配列順のまま)。enrichUserLaneAggregatesWithProfileAndDisplay が使う。 */
const hitsByUidFold = createAppendOnlyRowsFold({
  init: () => /** @type {Map<string, unknown[]>} */ (new Map()),
  step: (byUid, e) => {
    const key = String(/** @type {{ userId?: unknown }} */ (e)?.userId ?? '').trim();
    if (!key) return;
    const bucket = byUid.get(key);
    if (bucket) bucket.push(e);
    else byUid.set(key, [e]);
  },
  // 束に入れた行から読むのは userId・nickname・capturedAt だけ(bestNicknameFromEntries)。
  sameRow: (a, b) => a.userId === b.userId && a.nickname === b.nickname && a.capturedAt === b.capturedAt,
  minRows: 5000
});
/** 計器 */
export const hitsByUidFoldDiag = hitsByUidFold.diag;
/**
 * 束(配列)ごとの名前の選び直しの控え。束は hitsByUidFold の中でうしろに足されるだけ(作り直すときは別の配列)。
 * @type {WeakMap<unknown[], { id: string, len: number, nick: string, sorted: boolean, prevAt: number }>}
 */
const _bestNickByBucket = new WeakMap();

/**
 * @typedef {{
 *   userId: string,
 *   nickname: string,
 *   avatarUrl: string,
 *   avatarObserved: boolean,
 *   liveId: string,
 *   commentCount?: number,
 *   giftCount?: number,
 *   recentTexts?: readonly string[],
 *   _laneSortAt?: number
 * }} UserLaneCandidateFromStorage
 */

/**
 * lvId の表記ゆれ（lv 接頭辞・大文字小文字）を揃える。
 *
 * @deprecated 正本は `src/shared/niconico/liveId.js#normalizeLv`。
 *             このファイルからの re-export は既存 import 互換のための shim。
 * @param {unknown} v
 * @returns {string}
 */
export function normalizeLv(v) {
  return normalizeLvCanonical(v);
}

/**
 * @param {unknown} row
 * @returns {string}
 */
function rowLiveId(row) {
  const o = /** @type {{ liveId?: unknown, lvId?: unknown }} */ (row);
  return String(o?.liveId ?? o?.lvId ?? '').trim();
}

/**
 * @param {unknown} row
 * @returns {number}
 */
function rowCapturedAt(row) {
  const n = Number(/** @type {{ capturedAt?: unknown }} */ (row)?.capturedAt);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** String.prototype.trim と同じ空白の定義(WhiteSpace+LineTerminator)で「空白以外が1文字でもあるか」。 */
const NON_SPACE_RE = /\S/;

/**
 * 時刻の昇順(同時刻は元の順)に既に並んでいるか。並んでいれば安定ソートしても同じ並び。
 * @param {readonly unknown[]} group
 * @returns {boolean}
 */
function isSortedByCapturedAt(group) {
  for (let i = 1; i < group.length; i++) {
    if (rowCapturedAt(group[i - 1]) > rowCapturedAt(group[i])) return false;
  }
  return true;
}

/**
 * 昇順の配列から「時刻の降順・同時刻は元の順」(= 降順の安定ソートと同じ並び)を作る。
 *   後ろから同時刻のかたまりごとに、かたまりの中は前から順に積む。
 * @param {readonly unknown[]} chronological
 * @returns {unknown[]}
 */
function newestFirstFromChronological(chronological) {
  /** @type {unknown[]} */
  const out = [];
  let end = chronological.length;
  while (end > 0) {
    const t = rowCapturedAt(chronological[end - 1]);
    let start = end - 1;
    while (start > 0 && rowCapturedAt(chronological[start - 1]) === t) start -= 1;
    for (let i = start; i < end; i++) out.push(chronological[i]);
    end = start;
  }
  return out;
}

/**
 * @param {readonly unknown[]|null|undefined} storedComments
 * @param {string|null|undefined} [liveId] 省略時は全 live を対象。非空のときは当該放送のみ。
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string, requireText?: boolean }} [opts]
 *   0.1.79: ギフト演出 DOM での avatar 取り違え対策。
 *     コメ記録に焼き込まれた avatarUrl のうち、broadcaster icon と一致する URL は
 *     viewer (uid !== broadcasterUid) には紐付けず破棄する。
 *     未指定時はガード掛けず（false positive 回避）。
 *   ⚠️ broadcaster ガードを効かせるには `broadcasterUid` と `broadcasterIconUrl` を【両方】渡す。
 *     片方だけでは `Boolean(uid && iconUrl) = false` で guard が無効になる（意図的な設計）。
 *     これらの値の正本経路は src/lib/broadcastContext.js: content-entry.js が
 *     `nls_live_broadcaster_ctx_v1` に書き、venueBar.js 等が storage から読んで渡す。
 *     opts を省略・片方だけ渡すと、配信者アイコン付きの匿名行が会場/レーンに混入する既知バグ
 *     (v0.1.793) が再発する。DOM から直接取る案は standalone(venue.html) で content が動かず使えない。
 * @returns {readonly Readonly<UserLaneCandidateFromStorage>[]}
 */
/**
 * 同じ人のコメントを、うしろに足された分だけ数え直す。
 * 1回で全件を渡したときの結果は userLaneCandidatesFromStorage と同じ。
 * @param {string|null|undefined} liveId
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string, requireText?: boolean }} [opts]
 * @param {boolean} [filterByLive] 省略時は liveId が空でなければその放送だけ
 */
export function createUserLaneCandidateFolder(liveId, opts, filterByLive) {
  const filter =
    filterByLive == null
      ? liveId != null && String(liveId).trim() !== ''
      : filterByLive === true;
  const lidNorm = filter ? String(liveId).trim() : '';
  const targetNorm = filter ? normalizeLv(lidNorm) : '';
  const broadcasterUid = String(opts?.broadcasterUid ?? '').trim();
  const broadcasterIconUrl = String(opts?.broadcasterIconUrl ?? '').trim();
  const broadcasterGuardEnabled = Boolean(broadcasterUid && broadcasterIconUrl);
  const requireText = opts?.requireText === true;

  /** @type {Map<string, unknown[]>} */
  const byUid = new Map();
  /** @type {Map<string, UserLaneCandidateFromStorage>} */
  const builtByUid = new Map();

  /**
   * @param {string} userId
   * @param {unknown[]} group
   * @returns {UserLaneCandidateFromStorage}
   */
  const buildOne = (userId, group) => {
    if (broadcasterUid && userId === broadcasterUid) {
      return /** @type {UserLaneCandidateFromStorage} */ (/** @type {unknown} */ (null));
    }
    const chronological = isSortedByCapturedAt(group)
      ? group
      : [...group].sort((a, b) => rowCapturedAt(a) - rowCapturedAt(b));
    let observed = false;
    /** @type {string[]} */
    const urls = [];
    const isBroadcasterHere = broadcasterGuardEnabled && userId === broadcasterUid;
    /** @type {Set<string>} */
    const seenUrls = new Set();
    for (const g of chronological) {
      if (/** @type {{ avatarObserved?: boolean }} */ (g).avatarObserved === true) observed = true;
      const u = String(/** @type {{ avatarUrl?: unknown }} */ (g).avatarUrl ?? '').trim();
      if (!u || seenUrls.has(u)) continue;
      seenUrls.add(u);
      if (!isAvatarUrlForUserId(u, userId)) continue;
      if (broadcasterGuardEnabled && !isBroadcasterHere && isSameAvatarUrl(u, broadcasterIconUrl)) continue;
      urls.push(u);
    }
    const avatarUrl = pickStrongestAvatarUrlForUser(userId, urls);
    const newestFirst = newestFirstFromChronological(chronological);
    let nickname = '';
    for (const g of chronological) {
      const n = String(/** @type {{ nickname?: unknown }} */ (g).nickname ?? '').trim();
      if (!n) continue;
      nickname = pickBetterInterceptNickname(userId, nickname, n);
    }
    const lastCapturedAt = chronological.length ? rowCapturedAt(chronological[chronological.length - 1]) : 0;
    // ギフト・加入などの行は発言ではない。レポートの人ごとの件数と同じ決まりで数える(顔は残す)
    let commentCount = 0;
    let giftCount = 0;
    for (const g of chronological) {
      if (!isMarketingSupportRow(g)) commentCount += 1;
      const gg = /** @type {{ isGift?: unknown, gift?: unknown, kind?: unknown }} */ (g);
      if (gg.isGift === true || gg.gift != null || gg.kind === 'gift') giftCount += 1;
    }
    const outLiveId = filter
      ? lidNorm
      : rowLiveId(newestFirst[0] || chronological[chronological.length - 1] || {});
    /** @type {string[]} */
    const recentTexts = [];
    for (const g of newestFirst) {
      if (recentTexts.length >= RECENT_TEXT_KEEP) break;
      const t = String(/** @type {{ text?: unknown }} */ (g).text ?? '').replace(/\s+/g, ' ').trim();
      if (!t) continue;
      if (recentTexts[recentTexts.length - 1] === t) continue;
      recentTexts.push(t);
    }
    const out = {
      userId,
      nickname,
      avatarUrl,
      avatarObserved: observed,
      liveId: outLiveId,
      commentCount,
      giftCount,
      recentTexts,
      _laneSortAt: lastCapturedAt
    };
    for (const g of chronological) copyPersonIdentityFields(out, g);
    return out;
  };

  const freezeOut = () => {
    /** @type {UserLaneCandidateFromStorage[]} */
    const built = [];
    for (const row of builtByUid.values()) {
      if (row) built.push(row);
    }
    built.sort((a, b) => (b._laneSortAt || 0) - (a._laneSortAt || 0));
    return /** @type {readonly Readonly<UserLaneCandidateFromStorage>[]} */ (Object.freeze(
      built.map((row) => Object.freeze(copyPersonIdentityFields({
        userId: row.userId,
        nickname: row.nickname,
        avatarUrl: row.avatarUrl,
        avatarObserved: row.avatarObserved,
        liveId: row.liveId,
        commentCount: row.commentCount,
        giftCount: row.giftCount,
        recentTexts: Object.freeze(row.recentTexts || []),
        _laneSortAt: row._laneSortAt
      }, row)))
    ));
  };

  return {
    /**
     * @param {readonly unknown[]|null|undefined} storedComments 前回までに渡した行の続きだけ
     * @returns {readonly Readonly<UserLaneCandidateFromStorage>[]}
     */
    add(storedComments) {
      const allRows = Array.isArray(storedComments) ? storedComments : [];
      /** @type {Map<unknown, string>} */
      const lvNormMemo = new Map();
      const normLvMemo = (/** @type {unknown} */ v) => {
        let n = lvNormMemo.get(v);
        if (n === undefined) {
          n = normalizeLv(v);
          lvNormMemo.set(v, n);
        }
        return n;
      };
      /** @type {Set<string>} */
      const touched = new Set();
      for (const e of allRows) {
        if (filter) {
          const o = /** @type {{ liveId?: unknown, lvId?: unknown }} */ (e);
          const a = normLvMemo(o?.liveId);
          const b = a && a === targetNorm ? a : normLvMemo(o?.lvId);
          if (!((Boolean(a) && a === targetNorm) || (Boolean(b) && b === targetNorm))) continue;
        }
        if (requireText && !NON_SPACE_RE.test(String(/** @type {{ text?: unknown }} */ (e)?.text ?? ''))) continue;
        const uid = String(/** @type {{ userId?: unknown }} */ (e)?.userId ?? '').trim();
        if (!uid || (broadcasterUid && uid === broadcasterUid)) continue;
        const g = byUid.get(uid);
        if (g) g.push(e);
        else byUid.set(uid, [e]);
        touched.add(uid);
      }
      for (const uid of touched) {
        const row = buildOne(uid, byUid.get(uid) || []);
        if (row) builtByUid.set(uid, row);
      }
      return freezeOut();
    }
  };
}

/**
 * @param {readonly unknown[]|null|undefined} storedComments
 * @param {string|null|undefined} [liveId] 省略時は全 live を対象。非空のときは当該放送のみ。
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string, requireText?: boolean }} [opts]
 * @returns {readonly Readonly<UserLaneCandidateFromStorage>[]}
 */
export function userLaneCandidatesFromStorage(storedComments, liveId, opts) {
  const filterByLive = arguments.length >= 2 && liveId != null && String(liveId).trim() !== '';
  return createUserLaneCandidateFolder(liveId, opts, filterByLive).add(storedComments);
}

/**
 * ストレージ集約の nickname を、表示リスト（プロファイル適用済みのコメント行）と
 * `KEY_USER_COMMENT_PROFILE_CACHE`（intercept / join 由来）で補強する。
 * ギフト帯の {@link pickGiftRankDisplayNickname} と同系の優先ルールで揃える。
 *
 * F3(v0.1.282): nickname 補強に加え、プロファイルキャッシュに「intercept 由来の
 * 実 avatar URL」が観測できているユーザーは `avatarObserved` も true へ昇格する
 * （加法のみ — 既存 true は不変、合成 canonical URL は
 * `isAvatarObservedInCommentProfileMap` が弾くので退会/未設定を誤観測しない）。
 * これにより弱ニック＋数値IDでも実 avatar 観測があれば link 段へ正しく上がる。
 *
 * @param {readonly Readonly<UserLaneCandidateFromStorage>[]} aggregates
 * @param {readonly unknown[]|null|undefined} displayEntries
 * @param {Record<string, { nickname?: unknown, avatarUrl?: unknown }>|null|undefined} profileMap
 * @returns {readonly Readonly<UserLaneCandidateFromStorage>[]}
 */
export function enrichUserLaneAggregatesWithProfileAndDisplay(
  aggregates,
  displayEntries,
  profileMap
) {
  if (!Array.isArray(aggregates) || aggregates.length === 0) {
    return Array.isArray(aggregates)
      ? /** @type {readonly Readonly<UserLaneCandidateFromStorage>[]} */ (aggregates)
      : Object.freeze([]);
  }
  const entries = Array.isArray(displayEntries) ? displayEntries : [];
  const map =
    profileMap && typeof profileMap === 'object' && !Array.isArray(profileMap)
      ? profileMap
      : /** @type {Record<string, { nickname?: unknown, avatarUrl?: unknown }>} */ ({});

  // ★2026-10-11: コメント行を userId で【1回だけ】束ねる。旧実装はユーザーごとに全コメントを走査していた
  //   (O(ユーザー×コメント))。実機の CPU プロファイルで、この関数の自分の時間が拡張プロセスの約2割
  //   (10秒/52秒)を占めていた。束ねる順序は元の配列順のまま=各ユーザーの hits は旧実装と同じ並び。
  //   出力が旧実装と同一であることは enrichUserLaneAggregatesEquivalence.test.js が固定する。
  // ★2026-12-06: 束ねた結果は控えておき、うしろに足された行だけ束に足す(appendOnlyRowsFold.js・遅い PC の計測で
  //   描き直しのたびに4万行を束ね直していた)。束は読むだけ(並べ替えるときは写す)なので控えを共有してよい。
  /** @type {Map<string, unknown[]>} */
  const hitsByUid = hitsByUidFold.fold(entries);

  /**
   * @param {string} uid
   * @returns {string}
   */
  function bestNicknameFromEntries(uid) {
    const id = String(uid || '').trim();
    if (!id || !entries.length) return '';
    const bucket = hitsByUid.get(id);
    if (!bucket || !bucket.length) return '';
    // 束ねた配列を直接並べ替えない(同じ uid の集約が複数あっても結果が変わらないよう毎回コピーする)。
    // ★2026-12-06: 記録はふつう時刻順に並んでいる。並んでいれば安定ソートしても同じ並びなので、写しも並べ替えもしない
    //   (3,000人ぶん、描き直しのたびに写して並べ替えていた・遅い PC の計測)。
    // ★2026-12-06(続き): 束は控え(hitsByUidFold)の中でうしろに足されるだけなので、束ごとに「どこまで見て、どの名前か」を覚え、
    //   時刻順のまま足された行だけ名前の選び直しに通す(描き直しのたびに3,000人ぶんの束を頭から見ていた)。答えは同じ。
    const memo = _bestNickByBucket.get(bucket);
    if (memo && memo.id === id && memo.len <= bucket.length) {
      if (memo.len === bucket.length) return memo.nick;
      if (memo.sorted) {
        let nick = memo.nick;
        let prevAt = memo.prevAt;
        let stillSorted = true;
        for (let i = memo.len; i < bucket.length; i += 1) {
          const at = rowCapturedAt(bucket[i]);
          if (at < prevAt) { stillSorted = false; break; }
          prevAt = at;
          const n = String(/** @type {{ nickname?: unknown }} */ (bucket[i])?.nickname ?? '').trim();
          if (n) nick = pickBetterInterceptNickname(id, nick, n);
        }
        if (stillSorted) {
          _bestNickByBucket.set(bucket, { id, len: bucket.length, nick, sorted: true, prevAt });
          return nick;
        }
      }
    }
    const sorted = isSortedByCapturedAt(bucket);
    const hits = sorted
      ? bucket
      : bucket.slice().sort((a, b) => rowCapturedAt(a) - rowCapturedAt(b));
    let nick = '';
    for (const e of hits) {
      const n = String(/** @type {{ nickname?: unknown }} */ (e)?.nickname ?? '').trim();
      if (!n) continue;
      nick = pickBetterInterceptNickname(id, nick, n);
    }
    _bestNickByBucket.set(bucket, { id, len: bucket.length, nick, sorted, prevAt: sorted ? rowCapturedAt(bucket[bucket.length - 1]) : 0 });
    return nick;
  }

  let anyChange = false;
  const built = aggregates.map((agg) => {
    const uid = String(agg.userId || '').trim();
    const stored = String(agg.nickname || '').trim();
    const intercept = String(
      /** @type {{ nickname?: unknown }} */ (map[uid])?.nickname ?? ''
    ).trim();
    const fromDisplay = bestNicknameFromEntries(uid);
    // 0.1.182: nickname が解決できないケース（avatarNicknameMatchDiag.avNoNick）で
    // 匿名表示にせず、`u/<uid>` フォールバック表示を使う（v0.1.181 で追加した
    // formatNicknameWithUidFallback 経由）。
    const merged = pickGiftRankDisplayNicknameWithUidFallback(
      uid,
      stored,
      fromDisplay,
      intercept
    );
    // F3(v0.1.282): プロファイルキャッシュに実 avatar 観測があれば observed
    // 昇格。加法のみ（既存 true は不変、合成 canonical は弾かれる）。
    const observedNext =
      Boolean(agg.avatarObserved) ||
      isAvatarObservedInCommentProfileMap(uid, map);
    const nickChanged = merged !== stored;
    const observedChanged = observedNext !== Boolean(agg.avatarObserved);
    if (!nickChanged && !observedChanged) return agg;
    anyChange = true;
    // v0.1.1221: ★ここはフィールドを個別に列挙してはいけない。
    //   旧実装は5キーだけ書き写しており、nickname か avatarObserved が変わった人だけ
    //   commentCount / giftCount / recentTexts / _laneSortAt が【黙って消えて】いた。
    //   この関数の戻り値は STORY_SOURCE_STATE.laneAggregates(表示の正本)を上書きするので、
    //   欠けたまま会場・レーンの全下流へ流れる:
    //     recentTexts  → ホバーカードの直近発言が空(v0.1.1216〜1220で4回直したのに実機で出なかった真因)
    //     commentCount → venueSeats.js の preCount が 1 に落ち VIP が誰も光らない(v0.1.734 の退行)
    //     _laneSortAt  → 会場の席順・レーンの並び順の根拠が 0 になる
    //   実機でだけ壊れたのは、この関数が「名前が変わった人」にしか適用されないから
    //   (手書き集約の単体テストは元から余分なキーを持たず、差に気づけなかった)。
    //   ★このため spread で全フィールドを保持し、変更するキーだけ上書きする。
    //   新しいフィールドが producer に増えても、ここは何もしなくて済む形にしてある。
    return Object.freeze({
      ...agg,
      nickname: nickChanged ? merged : agg.nickname,
      avatarObserved: observedNext
    });
  });

  if (!anyChange) return aggregates;
  return /** @type {readonly Readonly<UserLaneCandidateFromStorage>[]} */ (
    Object.freeze(built)
  );
}

/**
 * 応援マスの集計。行オブジェクトが作り直されても、id の並びがうしろに伸びただけなら足された分だけ数える。
 *
 * ★2026-12-06: 控えを2つ持つ。横の欄は「全部の記録」と「直近だけの軽い記録」を交互に渡すことがあり
 *   (他サービスの横の欄で実測: 60秒で数え直し124回のうち、行の先頭が違う・長さが違うが大半)、
 *   控えが1つだと渡されるたびに相手の控えを捨てて、4万行を人ごとに数え直していた。
 *   それぞれの控えは今までどおり「同じ行なら前の結果・うしろに足されただけなら足した分だけ」で、
 *   どちらも使えないときは直前に使っていない方で数え直す。答えは毎回全部数えたときと同じ。
 * @param {number} [minRows]
 */
export function createLiveLaneAggregatesMemo(minRows = 400) {
  const diag = createLaneAggregatesMemoDiag();
  const makeSlot = () => {
    /** @type {ReturnType<typeof createUserLaneCandidateFolder> | null} */
    let folder = null;
    return createLaneAggregatesMemo({
      minRows,
      diag,
      compute(rows, lid, o) {
        folder = createUserLaneCandidateFolder(lid, o, true);
        return folder.add(rows);
      },
      fold(_prev, suffix) {
        return folder ? folder.add(suffix) : _prev;
      }
    });
  };
  const slots = [makeSlot(), makeSlot()];
  let lastUsed = 0;
  return {
    diag,
    /**
     * @param {readonly unknown[]} rows
     * @param {string} liveId
     * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string, requireText?: boolean }} opts
     */
    get(rows, liveId, opts) {
      // 直近だけの短い記録は、その場で数えて控えに触らない(触ると、10万行の控えが2つとも捨てられて全部数え直しになっていた・2026-12-27)
      if (!Array.isArray(rows) || rows.length < minRows) {
        diag.bypassed += 1;
        return createUserLaneCandidateFolder(liveId, opts, true).add(Array.isArray(rows) ? rows : []);
      }
      for (const i of [lastUsed, 1 - lastUsed]) {
        const r = slots[i].tryReuse(rows, liveId, opts);
        if (r.ok) {
          lastUsed = i;
          return r.out;
        }
      }
      lastUsed = 1 - lastUsed;
      return slots[lastUsed].get(rows, liveId, opts);
    },
    reset() {
      for (const s of slots) s.reset();
    }
  };
}
