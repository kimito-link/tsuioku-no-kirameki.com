/**
 * userId 単位で表示名・個人サムネ（弱い CDN 既定アイコン以外の http URL）を蓄積し、
 * ストレージ上のコメント行へ後追いで適用する。
 */

import {
  isHttpOrHttpsUrl,
  isWeakNiconicoUserIconHttpUrl
} from './supportGrowthTileSrc.js';
import { isNiconicoAutoUserPlaceholderNickname } from './nicoAnonymousDisplay.js';
import {
  isLikelyInternalNdgGiftOrCampaignLabel,
  isTrustworthySupportGridDisplayNickname,
  pickBetterInterceptNickname
} from './giftDisplayNickname.js';
import { clampAvatarUrl } from '../shared/avatar/clampAvatarUrl.js';
import { shouldAssociateAvatarWithUser, isAvatarUrlForUserId } from './avatarBroadcasterGuard.js';

/** 保持するエントリ数の上限（chrome.storage.local 容量対策） */
export const USER_COMMENT_PROFILE_CACHE_MAX = 5000;
/** プロフィールキャッシュの最大保持期間（古すぎる情報は破棄） */
export const USER_COMMENT_PROFILE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * @typedef {{
 *   nickname?: string,
 *   avatarUrl?: string,
 *   updatedAt: number
 * }} UserCommentProfileCacheEntry
 */

/**
 * @param {number} updatedAt
 * @param {number} nowMs
 * @param {number} maxAgeMs
 * @returns {boolean}
 */
function isFreshProfileEntry(updatedAt, nowMs, maxAgeMs) {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  // 旧データ/テスト由来の小さい値は時刻基準が異なるためTTL対象外として扱う。
  if (updatedAt < 1_000_000_000_000) return true;
  if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return true;
  return updatedAt >= nowMs - maxAgeMs;
}

/**
 * @param {unknown} raw
 * @param {{ nowMs?: number, maxAgeMs?: number }} [opts]
 * @returns {Record<string, UserCommentProfileCacheEntry>}
 */
export function normalizeUserCommentProfileMap(raw, opts = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const nowMsRaw = Number(opts.nowMs);
  const nowMs = Number.isFinite(nowMsRaw) && nowMsRaw > 0 ? nowMsRaw : Date.now();
  const maxAgeRaw = Number(opts.maxAgeMs);
  const maxAgeMs =
    Number.isFinite(maxAgeRaw) && maxAgeRaw > 0
      ? maxAgeRaw
      : USER_COMMENT_PROFILE_CACHE_MAX_AGE_MS;
  const src = /** @type {Record<string, unknown>} */ (raw);
  /** @type {Record<string, UserCommentProfileCacheEntry>} */
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const uid = String(k || '').trim();
    if (!uid || uid.length > 128) continue;
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const o = /** @type {Record<string, unknown>} */ (v);
    const updatedAt = Number(o.updatedAt);
    if (!isFreshProfileEntry(updatedAt, nowMs, maxAgeMs)) continue;
    const nick = String(o.nickname || '').trim().slice(0, 200);
    // avatar URL の長さ上限を `clampAvatarUrl` で一元化（H2 / D-5）。
    // `commentRecord.js` の create / patch 経路と同じ既定 2000 字を適用。
    const av = clampAvatarUrl(o.avatarUrl);
    const avatarUrl =
      av && isHttpOrHttpsUrl(av) && !isWeakNiconicoUserIconHttpUrl(av)
        ? av
        : '';
    if (!nick && !avatarUrl) continue;
    out[uid] = {
      updatedAt,
      ...(nick ? { nickname: nick } : {}),
      ...(avatarUrl ? { avatarUrl } : {})
    };
  }
  return out;
}

/**
 * @param {Record<string, UserCommentProfileCacheEntry>} map
 * @param {string} uid
 * @param {{ nickname?: string, avatarUrl?: string }} p
 * @returns {boolean} map を更新したか
 */
function mergeIntoMap(map, uid, p) {
  const nickIn = String(p.nickname || '').trim();
  const avIn = String(p.avatarUrl || '').trim();
  const strongAv =
    avIn && isHttpOrHttpsUrl(avIn) && !isWeakNiconicoUserIconHttpUrl(avIn)
      ? avIn
      : '';
  if (!nickIn && !strongAv) return false;

  const now = Date.now();
  const prev = map[uid] || { updatedAt: 0 };
  let nextNick = String(prev.nickname || '').trim();
  let nextAv = String(prev.avatarUrl || '').trim();
  let changed = false;

  if (nickIn) {
    const inInternal = isLikelyInternalNdgGiftOrCampaignLabel(nickIn);
    const inTrust = isTrustworthySupportGridDisplayNickname(nickIn, uid);

    let preferIn = false;
    if (!nextNick) {
      preferIn = !inInternal || inTrust;
    } else {
      preferIn = pickBetterInterceptNickname(uid, nextNick, nickIn) === nickIn;
    }

    if (preferIn && nickIn !== nextNick) {
      nextNick = nickIn;
      changed = true;
    }
  }
  if (strongAv) {
    const prevStrong =
      nextAv && isHttpOrHttpsUrl(nextAv) && !isWeakNiconicoUserIconHttpUrl(nextAv);
    if (!prevStrong) {
      nextAv = strongAv;
      changed = true;
    }
  }

  if (!changed) return false;

  /** @type {UserCommentProfileCacheEntry} */
  const entry = { updatedAt: now };
  if (nextNick) entry.nickname = nextNick;
  if (nextAv && isHttpOrHttpsUrl(nextAv)) entry.avatarUrl = nextAv;
  map[uid] = entry;
  return true;
}

/**
 * 0.1.82: broadcaster icon の取り違え防止ガード（永続汚染源を断つ）
 * 0.1.83: 上に加えて、URL の埋め込み uid とエントリ uid の不一致チェック
 *   （broadcaster 情報に依存しない普遍ルール）も適用。これにより
 *   過去の broadcaster だった人のアイコンや、無関係な他人のアイコンが
 *   viewer uid に紐付いていても reject される。
 *
 * @param {string} uid 紐付け対象の userId
 * @param {string} av 紐付けようとしている avatarUrl
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string }} [broadcasterContext]
 * @returns {string} ガード OK なら入力 av、NG なら空文字
 */
function guardAvatarForBroadcaster(uid, av, broadcasterContext) {
  if (!av) return av;
  // 0.1.83: 普遍ルール — URL の埋め込み uid とエントリ uid の一致を要求
  if (!isAvatarUrlForUserId(av, uid)) return '';
  if (!broadcasterContext) return av;
  // 既存の broadcaster ガード（補助）
  const safe = shouldAssociateAvatarWithUser({
    uid,
    av,
    broadcasterUid: broadcasterContext.broadcasterUid,
    broadcasterIconUrl: broadcasterContext.broadcasterIconUrl
  });
  return safe ? av : '';
}

/**
 * @param {Record<string, UserCommentProfileCacheEntry>} map
 * @param {{ userId?: string|null, nickname?: string, avatarUrl?: string|null }} entry
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string }} [broadcasterContext]
 *   0.1.82: 未指定時はガード掛けず（後方互換）。指定時は broadcaster icon で
 *   汚染された avatarUrl を空に倒してから merge する（永続汚染防止）。
 * @returns {boolean}
 */
export function upsertUserCommentProfileFromEntry(map, entry, broadcasterContext) {
  const uid = String(entry?.userId || '').trim();
  if (!uid) return false;
  const rawAv = String(entry?.avatarUrl || '').trim();
  const guardedAv = guardAvatarForBroadcaster(uid, rawAv, broadcasterContext);
  return mergeIntoMap(map, uid, {
    nickname: String(entry?.nickname || '').trim(),
    avatarUrl: guardedAv
  });
}

/**
 * @param {Record<string, UserCommentProfileCacheEntry>} map
 * @param {{ uid?: string, name?: string, av?: string }} it intercept 行
 * @param {{ broadcasterUid?: string, broadcasterIconUrl?: string }} [broadcasterContext]
 *   0.1.82: 同上。
 * @returns {boolean}
 */
export function upsertUserCommentProfileFromIntercept(map, it, broadcasterContext) {
  const uid = String(it?.uid || '').trim();
  if (!uid) return false;
  const rawAv = String(it?.av || '').trim();
  const guardedAv = guardAvatarForBroadcaster(uid, rawAv, broadcasterContext);
  return mergeIntoMap(map, uid, {
    nickname: String(it?.name || '').trim(),
    avatarUrl: guardedAv
  });
}

/**
 * 記録行の表示名が「匿名」等のプレースホルダだけのとき true（キャッシュの本物で置き換えてよい）。
 * @param {string} nick
 */
function isWeakMergedDisplayNickname(nick) {
  const n = String(nick || '').trim();
  if (!n) return true;
  if (n === '（未取得）' || n === '(未取得)' || n === '匿名') return true;
  if (isNiconicoAutoUserPlaceholderNickname(n)) return true;
  return false;
}

/**
 * 1行ぶんの補い方を決める(補わないなら null)。applyUserCommentProfileMapToEntries の行ごとの判定そのもの。
 * @param {string} uid
 * @param {UserCommentProfileCacheEntry} hit 控えのその人の行
 * @param {string} curNick 行のいまの名前(trim 済み)
 * @param {string} curAv 行のいまの顔 URL(trim 済み)
 * @returns {null | { nickname?: string, avatarUrl?: string }}
 */
function decideProfilePatch(uid, hit, curNick, curAv) {
  const candNick = String(hit.nickname || '').trim();
  const candAv = String(hit.avatarUrl || '').trim();
  /** @type {{ nickname?: string, avatarUrl?: string }} */
  const patch = {};
  let changed = false;

  if (candNick) {
    const candInternal = isLikelyInternalNdgGiftOrCampaignLabel(candNick);
    const curInternal = isLikelyInternalNdgGiftOrCampaignLabel(curNick);
    const candTrust = isTrustworthySupportGridDisplayNickname(candNick, uid);
    const preferNick =
      candNick !== curNick &&
      ((!curNick && (!candInternal || candTrust)) ||
        (curInternal && !candInternal) ||
        (!curInternal &&
          !candInternal &&
          (!curNick || candNick.length > curNick.length)) ||
        (isWeakMergedDisplayNickname(curNick) && candTrust && !candInternal));
    if (preferNick) {
      patch.nickname = candNick;
      changed = true;
    }
  }
  if (
    candAv &&
    isHttpOrHttpsUrl(candAv) &&
    !isWeakNiconicoUserIconHttpUrl(candAv) &&
    // 0.1.83: 普遍ガード — URL 埋め込み uid とエントリ uid の一致を要求
    isAvatarUrlForUserId(candAv, uid)
  ) {
    const curStrong =
      curAv &&
      isHttpOrHttpsUrl(curAv) &&
      !isWeakNiconicoUserIconHttpUrl(curAv);
    if (!curStrong) {
      patch.avatarUrl = candAv;
      changed = true;
    }
  }
  // 0.1.83: 既存 entry の avatarUrl が uid と一致しない場合は掃除（過去汚染データの除去）
  if (
    curAv &&
    isHttpOrHttpsUrl(curAv) &&
    !isAvatarUrlForUserId(curAv, uid)
  ) {
    patch.avatarUrl = '';
    changed = true;
  }
  return changed ? patch : null;
}

/**
 * @template T
 * @param {T[]} entries
 * @param {Record<string, UserCommentProfileCacheEntry>} map
 * @returns {{ next: T[], patched: number }}
 */
export function applyUserCommentProfileMapToEntries(entries, map) {
  if (!Array.isArray(entries) || !entries.length || !Object.keys(map).length) {
    return { next: entries, patched: 0 };
  }
  let patched = 0;
  // ★v0.1.1986: 同じ人・同じ名前・同じ顔の行は、補い方も同じ。行ごとに判定をやり直さず、組み合わせごとに1回だけ決める
  //   (8万行・6,500人の配信で、行ごとの正規表現の判定が描き直し1回の約1割を占めていた)。結果は行ごとに判定したときと同じ。
  /** @type {Map<string, null | { nickname?: string, avatarUrl?: string }>} */
  const patchMemo = new Map();
  // ★2026-12-06: 同じ人の行はたいてい名前も顔も前の行と同じ。人ごとに「直前の名前・顔・補い方」を覚えておき、
  //   同じなら組み合わせの鍵(文字列)を作らずに使う(4万行で描き直しのたびに4万個の鍵を作っていた・遅い PC の計測)。
  //   答えは鍵で引いたときと同じ(同じ人・同じ名前・同じ顔なら補い方は同じ)。
  /** @type {Map<string, { nick: string, av: string, patch: null | { nickname?: string, avatarUrl?: string } }>} */
  const lastByUid = new Map();
  const next = entries.map((e) => {
    const uid = String(
      /** @type {{ userId?: string|null }} */ (e)?.userId || ''
    ).trim();
    if (!uid) return e;
    const hit = map[uid];
    if (!hit) return e;

    const curNick = String(
      /** @type {{ nickname?: string }} */ (e)?.nickname || ''
    ).trim();
    const curAv = String(
      /** @type {{ avatarUrl?: string }} */ (e)?.avatarUrl || ''
    ).trim();
    const last = lastByUid.get(uid);
    /** @type {null | { nickname?: string, avatarUrl?: string } | undefined} */
    let patch;
    if (last && last.nick === curNick && last.av === curAv) {
      patch = last.patch;
    } else {
      const memoKey = `${uid}\u0000${curNick}\u0000${curAv}`;
      patch = patchMemo.get(memoKey);
      if (patch === undefined) {
        patch = decideProfilePatch(uid, hit, curNick, curAv);
        patchMemo.set(memoKey, patch);
      }
      if (last) {
        last.nick = curNick;
        last.av = curAv;
        last.patch = patch;
      } else {
        lastByUid.set(uid, { nick: curNick, av: curAv, patch });
      }
    }
    if (!patch) return e;
    patched += 1;
    return /** @type {T} */ ({ ...e, ...patch });
  });
  return { next, patched };
}

/**
 * @param {Record<string, UserCommentProfileCacheEntry>} map
 * @param {number} [max]
 * @param {{ nowMs?: number, maxAgeMs?: number }} [opts]
 * @returns {Record<string, UserCommentProfileCacheEntry>}
 */
export function pruneUserCommentProfileMap(
  map,
  max = USER_COMMENT_PROFILE_CACHE_MAX,
  opts = {}
) {
  const raw = Number(max);
  const lim = Math.max(
    1,
    Math.min(
      Number.isFinite(raw) && raw > 0 ? raw : USER_COMMENT_PROFILE_CACHE_MAX,
      20_000
    )
  );
  const nowMsRaw = Number(opts.nowMs);
  const nowMs = Number.isFinite(nowMsRaw) && nowMsRaw > 0 ? nowMsRaw : Date.now();
  const maxAgeRaw = Number(opts.maxAgeMs);
  const maxAgeMs =
    Number.isFinite(maxAgeRaw) && maxAgeRaw > 0
      ? maxAgeRaw
      : USER_COMMENT_PROFILE_CACHE_MAX_AGE_MS;
  const ids = Object.keys(map).filter((id) =>
    isFreshProfileEntry(Number(map[id]?.updatedAt), nowMs, maxAgeMs)
  );
  if (ids.length <= lim) {
    if (ids.length === Object.keys(map).length) return map;
    /** @type {Record<string, UserCommentProfileCacheEntry>} */
    const freshOnly = {};
    for (const id of ids) {
      freshOnly[id] = map[id];
    }
    return freshOnly;
  }
  ids.sort((a, b) => (map[b].updatedAt || 0) - (map[a].updatedAt || 0));
  const keep = new Set(ids.slice(0, lim));
  /** @type {Record<string, UserCommentProfileCacheEntry>} */
  const out = {};
  for (const id of keep) {
    out[id] = map[id];
  }
  return out;
}

/**
 * chrome.storage.local.get が起動直後などで失敗することがあるため再試行する。
 *
 * ⭐ ハング対策（v0.1.336）: MV3 では多タブで storage を叩き続けると
 *   `chrome.storage.local.get` の Promise が **reject も resolve もせず固まる**ことがある。
 *   その場合、素の `await readFn()` は永久に返らず、これを描画前ゲートに使っている
 *   popup の refresh が丸ごと停止して全カードが「—」固定になる（実機 lv350592761:
 *   storage_read_failed + 多タブ 27+119）。よって各試行に per-attempt タイムアウトを設け、
 *   固まった試行は「失敗した試行」として次へ送り、全滅時は従来どおり {} を返す。
 *   通常時（高速に解決する read）はタイムアウトに到達しないので挙動は完全に不変。
 *
 * @param {() => Promise<Record<string, unknown>>} readFn
 * @param {{ attempts?: number, delaysMs?: number[], perAttemptTimeoutMs?: number }} [opts]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readStorageBagWithRetry(readFn, opts = {}) {
  const attempts = Math.max(1, Math.min(Number(opts.attempts) || 4, 8));
  const delays =
    Array.isArray(opts.delaysMs) && opts.delaysMs.length
      ? opts.delaysMs
      : [0, 50, 120, 280];
  // 0 以下や未指定なら既定 2000ms。タイムアウト無効化したい呼出は明示的に Infinity を渡す。
  const rawTimeout = Number(opts.perAttemptTimeoutMs);
  const perAttemptTimeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0
      ? rawTimeout
      : rawTimeout === Infinity
      ? Infinity
      : 2000;
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) {
      const ms = Math.max(
        0,
        Number(delays[Math.min(i - 1, delays.length - 1)]) || 0
      );
      if (ms > 0) {
        await new Promise((r) => setTimeout(r, ms));
      }
    }
    try {
      // per-attempt タイムアウトで「固まった read」を失敗扱いにして次の試行へ送る。
      // Infinity のときは race を組まず素の await（タイムアウト無効）。
      const bag =
        perAttemptTimeoutMs === Infinity
          ? await readFn()
          : await (async () => {
              /** @type {ReturnType<typeof setTimeout>|null} */
              let timer = null;
              const TIMED_OUT = Symbol('storage_read_attempt_timeout');
              try {
                const result = await Promise.race([
                  readFn(),
                  new Promise((resolve) => {
                    timer = setTimeout(() => resolve(TIMED_OUT), perAttemptTimeoutMs);
                  })
                ]);
                if (result === TIMED_OUT) {
                  return undefined; // 固まった→この試行は失敗扱い
                }
                return result;
              } finally {
                if (timer != null) clearTimeout(timer);
              }
            })();
      if (bag && typeof bag === 'object' && !Array.isArray(bag)) {
        return /** @type {Record<string, unknown>} */ (bag);
      }
    } catch {
      // 次の試行へ
    }
  }
  return {};
}

/**
 * 遅延で読み直したストレージのスナップショットを in-memory マップへ取り込む。
 * 新規キー・より新しい updatedAt・欠損フィールドの補完のみ行う。
 *
 * @param {Record<string, UserCommentProfileCacheEntry>} into
 * @param {Record<string, UserCommentProfileCacheEntry>} fromDisk
 * @returns {boolean} into を変更したか
 */
export function hydrateUserCommentProfileMapFromStorage(into, fromDisk) {
  if (!into || !fromDisk || typeof into !== 'object' || typeof fromDisk !== 'object') {
    return false;
  }
  let touched = false;
  for (const [uid, disk] of Object.entries(fromDisk)) {
    if (!disk || typeof disk !== 'object') continue;
    const du = Number(disk.updatedAt);
    if (!Number.isFinite(du) || du <= 0) continue;
    const cur = into[uid];
    if (!cur) {
      into[uid] = { ...disk };
      touched = true;
      continue;
    }
    const cu = Number(cur.updatedAt) || 0;
    if (du > cu) {
      into[uid] = { ...disk };
      touched = true;
      continue;
    }
    let nextNick = String(cur.nickname || '').trim();
    const dn = String(disk.nickname || '').trim();
    let gapTouched = false;
    if (dn.length > nextNick.length) {
      nextNick = dn;
      gapTouched = true;
    }
    let nextAv = String(cur.avatarUrl || '').trim();
    const da = String(disk.avatarUrl || '').trim();
    const curStrong =
      nextAv &&
      isHttpOrHttpsUrl(nextAv) &&
      !isWeakNiconicoUserIconHttpUrl(nextAv);
    const diskStrong =
      da && isHttpOrHttpsUrl(da) && !isWeakNiconicoUserIconHttpUrl(da);
    if (!curStrong && diskStrong) {
      nextAv = da;
      gapTouched = true;
    }
    if (!gapTouched) continue;
    /** @type {UserCommentProfileCacheEntry} */
    const entry = { updatedAt: Math.max(cu, du) };
    if (nextNick) entry.nickname = nextNick;
    if (nextAv && isHttpOrHttpsUrl(nextAv)) entry.avatarUrl = nextAv;
    into[uid] = entry;
    touched = true;
  }
  return touched;
}
