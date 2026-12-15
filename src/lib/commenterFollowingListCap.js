/**
 * commenterFollowingListCap — フォロー先リストの横断キャッシュ(nls_commenter_following_list_v1)の上限。
 *
 * ★なぜ要るか
 *   この1キーには、見た配信ごとに最大 10 名(配信中 3 + レポート 7)× 最大 200 ID が足されていくのに、
 *   消す処理がどこにも無かった(年単位で使うと storage と HTML レポートの埋め込みが太り続ける)。
 *   中身は取り直せるキャッシュだが、「forbidden」(非公開・ブロックで 403/404)の印は
 *   「この人には二度と聞かない」の役も持つ(pickFollowingListUidsToFetch が既定で飛ばす)。
 *   印まで消すと、毎配信その人に API を叩き直すことになる。
 *
 * ★決まり(書くときに毎回かける。仕事量は件数の上限で抑えられる)
 *   - 中身のある行(status 'ok'): 取った時刻が新しい順に、最大 {@link FOLLOWING_LIST_FULL_MAX_ENTRIES} 名・
 *     ID の合計 {@link FOLLOWING_LIST_FULL_MAX_TOTAL_IDS} 個まで。{@link FOLLOWING_LIST_FULL_TTL_MS} より古い行は捨てる
 *     (再取得の鮮度は 12h なので、それより古い行は表示の後付けにしか使っていない)。
 *   - forbidden の印: 元から ID を持たない小さな行(約 100 バイト)。中身のある行とは別枠で、新しい順に最大
 *     {@link FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES} 名・{@link FOLLOWING_LIST_FORBIDDEN_TTL_MS} まで残す
 *     (中身の行がいくら増えても印は押し出されない)。行の形は変えない(読む側が userIds を数えるため)。
 *   - error / login_required: 鮮度(12h)を過ぎると再取得されるので、鮮度を過ぎたら捨てる。
 *   - 時刻が無い・壊れた行は古い扱いで捨てる。
 *
 * ★参考: 隣の nls_commenter_follow_v1 は upsertCommenterFollowEntry の中で 8000 件・古い順に捨てる。
 *   ここも同じく upsertFollowingListEntry の中でかける(書く所は content と HTML レポートの 2 か所)。
 *
 * 純関数のみ(chrome 依存なし)。
 */

/** 中身のある行(status 'ok')の名数の上限 */
export const FOLLOWING_LIST_FULL_MAX_ENTRIES = 300;
/** 中身のある行の ID の合計の上限(1 名 200 個まで × 150 名ぶん。1 ID ≒ 13 バイトで約 400KB) */
export const FOLLOWING_LIST_FULL_MAX_TOTAL_IDS = 30000;
/** 中身のある行を残す長さ(取り直しの鮮度 12h より長く、レポートの後付けに使える間) */
export const FOLLOWING_LIST_FULL_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** forbidden の印の名数の上限(1 印 ≒ 100 バイトで約 300KB) */
export const FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES = 3000;
/** forbidden の印を残す長さ(過ぎたら 1 度だけ聞き直し、まだ非公開ならまた印が付く) */
export const FOLLOWING_LIST_FORBIDDEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
/** error / login_required を残す長さの既定(= 取り直しの鮮度。upsert は COMMENTER_FOLLOWING_LIST_TTL_MS を渡す) */
export const FOLLOWING_LIST_RETRY_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * @param {unknown} v
 * @returns {number} 正の有限数でなければ 0(=いちばん古い扱い)
 */
function fetchedAtOf(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 横断キャッシュに上限をかける(map をその場で書き換える)。
 *
 * @param {Record<string, any>} map normalizeFollowingListMap 済みのマップ(uid → 行)
 * @param {{ nowMs?: number, retryTtlMs?: number }} [opts] retryTtlMs: error / login_required を残す長さ
 * @returns {{ keptFull: number, keptForbidden: number, keptRetry: number, dropped: number }}
 */
export function capFollowingListMap(map, opts = {}) {
  const out = { keptFull: 0, keptForbidden: 0, keptRetry: 0, dropped: 0 };
  if (!map || typeof map !== 'object') return out;
  const nowRaw = Number(opts.nowMs);
  const now = Number.isFinite(nowRaw) && nowRaw > 0 ? nowRaw : Date.now();
  const retryRaw = Number(opts.retryTtlMs);
  const retryTtl = Number.isFinite(retryRaw) && retryRaw > 0 ? retryRaw : FOLLOWING_LIST_RETRY_TTL_MS;

  /** @type {{ uid: string, at: number, n: number }[]} */
  const full = [];
  /** @type {{ uid: string, at: number }[]} */
  const forbidden = [];
  /** @type {string[]} */
  const drop = [];

  for (const [uid, entry] of Object.entries(map)) {
    const at = fetchedAtOf(entry?.fetchedAt);
    const status = String(entry?.status || '');
    if (status === 'ok') {
      if (!at || at < now - FOLLOWING_LIST_FULL_TTL_MS) drop.push(uid);
      else full.push({ uid, at, n: Array.isArray(entry.userIds) ? entry.userIds.length : 0 });
      continue;
    }
    if (status === 'forbidden') {
      if (!at || at < now - FOLLOWING_LIST_FORBIDDEN_TTL_MS) drop.push(uid);
      else forbidden.push({ uid, at });
      continue;
    }
    if ((status === 'error' || status === 'login_required') && at && at >= now - retryTtl) {
      out.keptRetry += 1;
      continue;
    }
    drop.push(uid);
  }

  // 中身のある行: 新しい順に、名数と ID の合計の両方に収まるものだけ残す
  full.sort((a, b) => b.at - a.at || a.uid.localeCompare(b.uid));
  let ids = 0;
  for (const row of full) {
    if (out.keptFull < FOLLOWING_LIST_FULL_MAX_ENTRIES && ids + row.n <= FOLLOWING_LIST_FULL_MAX_TOTAL_IDS) {
      out.keptFull += 1;
      ids += row.n;
    } else {
      drop.push(row.uid);
    }
  }

  // forbidden の印: 中身のある行とは別枠で、新しい順に残す
  forbidden.sort((a, b) => b.at - a.at || a.uid.localeCompare(b.uid));
  for (const row of forbidden) {
    if (out.keptForbidden < FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES) out.keptForbidden += 1;
    else drop.push(row.uid);
  }

  for (const uid of drop) delete map[uid];
  out.dropped = drop.length;
  return out;
}
