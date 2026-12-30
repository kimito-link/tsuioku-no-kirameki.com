/**
 * 保存済みコメントを「ユーザー＝ルーム」に集計（純関数）
 */

import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';
import { anonymousNumberedDisplayName, isNameOnlyPersonKey } from './nicoAnonymousDisplay.js';
import { isRecommendedUserChipPollutionRow } from './backfillRemoveRecommendedLivePollution.js';
import { commentRowsAppendIndex, commentRowsSameIds } from './laneAggregatesMemo.js';
import { safeSlice, visibleCharLength } from './htmlText.js';
import { isMarketingSupportRow } from './viewerCommentPace.js';

/** 横の欄(popup-entry)の import 行を増やさないための再公開(巨大ファイルの行数上限)。 */
export { anonymousNumberedDisplayName, isNameOnlyPersonKey };

export const UNKNOWN_USER_KEY = '__unknown__';

/**
 * 人の鍵のうち、画面に出してよい ID。ほかのサービスの鍵は頭に内部の印(mx: など)が付くので外し、ID の無い匿名は空。
 * 集計とリンクには元の鍵を使う(印を外すとニコ生の番号と区別できない)。
 * @param {unknown} userKey
 * @returns {string}
 */
export function visiblePersonId(userKey) {
  const s = String(userKey ?? '');
  if (s.startsWith('login:')) return `@${s.slice(6)}`;
  return s.replace(/^(?:tw|kk|ww|sr|mx|tt|tc|ab|ig):(?:n:.*)?/, '');
}

/**
 * 一覧・ランキング用の短い userKey 表示（未取得は空）
 * @param {string} userKey
 * @returns {string}
 */
export function shortUserKeyDisplay(userKey) {
  if (!userKey || userKey === UNKNOWN_USER_KEY || isNameOnlyPersonKey(userKey)) return '';
  const s = visiblePersonId(userKey);
  return s.length <= 18 ? s : `${s.slice(0, 8)}…${s.slice(-6)}`;
}

/**
 * @param {string} userKey
 * @param {string} [nickname]
 */
export function displayUserLabel(userKey, nickname) {
  if (!userKey || userKey === UNKNOWN_USER_KEY) {
    return 'ID未取得（DOMに投稿者情報なし）';
  }
  // 2026-12-05: 名前の無い匿名は「匿名」ではなく会場・コメビュと同じ「匿名NNN」。
  const name = anonymousNumberedDisplayName(userKey, nickname);
  if (isNameOnlyPersonKey(userKey)) return name || userKey.replace(/^\w+:/, '');
  const shortId = shortUserKeyDisplay(userKey);
  if (name) return shortId ? `${name}（${shortId}）` : name;
  return shortId || '匿名';
}

/**
 * @param {{ userId?: string|null, nickname?: string, text?: string, capturedAt?: number, avatarUrl?: string|null }[]} entries
 * @param {{ requireText?: boolean, sampleMaxEntries?: number }} [options]
 *   - `requireText: true` のとき、`text` が空の entry と、ギフト・加入などの行は集計から除外する。
 *   - `sampleMaxEntries`: 件数超過時に均等サンプルしてから集計（heavy HTML 用）。
 *     ギフト送信のみ（コメント無し）のユーザーが「ユーザー別の応援件数」に
 *     混入する事象（ポンコツびぃちゃん lv350459157 で確認）を防ぐための filter。
 * @returns {{ userKey: string, nickname: string, count: number, lastAt: number, lastText: string, avatarUrl: string, totalChars?: number }[]}
 */
/**
 * @param {readonly { capturedAt?: number }[]} list
 * @param {number} sampleMax
 */
function sampleEntriesEvenly(list, sampleMax) {
  if (list.length <= sampleMax) return [...list];
  const out = [];
  const step = list.length / sampleMax;
  for (let i = 0; i < sampleMax; i++) {
    out.push(list[Math.floor(i * step)]);
  }
  return out;
}

/**
 * @param {{ userId?: string|null, nickname?: string, text?: string, capturedAt?: number, avatarUrl?: string|null }[]} entries
 * @param {{ requireText?: boolean, sampleMaxEntries?: number, trackCharTotals?: boolean, maxRooms?: number, sortByCount?: boolean }} [options]
 * @returns {{ userKey: string, nickname: string, count: number, lastAt: number, lastText: string, avatarUrl: string, totalChars?: number }[]}
 */
/**
 * コメントを人ごとに足していく。add には前回の続きだけを渡す。
 * `keepSupportOnly: true` のとき、ギフトや加入だけの人も件数 0 で返す(影響力の順位は会場と同じく、応援した人みんなから並べる)。
 * 1回で全件を渡したときの結果は aggregateCommentsByUser（間引き・人数上限なし）と同じ。
 * @param {{ requireText?: boolean, keepSupportOnly?: boolean, trackCharTotals?: boolean, sortByCount?: boolean }} [options]
 */
export function createAggregateCommentsFolder(options) {
  const requireText = !!options?.requireText;
  const keepSupportOnly = options?.keepSupportOnly === true;
  const trackCharTotals = options?.trackCharTotals === true;
  const sortByCount = options?.sortByCount === true;
  /** @type {Map<string, { userKey: string, nickname: string, count: number, lastAt: number, lastText: string, avatarUrl: string, totalChars: number }>} */
  const map = new Map();
  return {
    /**
     * @param {readonly { userId?: string|null, nickname?: string, text?: string, capturedAt?: number, avatarUrl?: string|null }[]} entries
     */
    add(entries) {
      const list = Array.isArray(entries) ? entries : [];
      for (const e of list) {
        const uid = e?.userId ? String(e.userId).trim() : '';
        const userKey = uid || UNKNOWN_USER_KEY;
        const capturedAt = Number(e?.capturedAt || 0);
        const text = String(e?.text || '').trim();
        if (requireText && !text) continue;
        if (requireText && isRecommendedUserChipPollutionRow(e)) continue;
        // ギフト・加入などの行は文があっても発言ではない。レポートの人ごとの件数と同じ決まり
        const supportOnly = requireText && isMarketingSupportRow(e);
        if (supportOnly && !keepSupportOnly) continue;
        const nickname = String(e?.nickname || '').trim();
        const rawAv = String(e?.avatarUrl || '').trim();
        const avatarCandidate = isHttpOrHttpsUrl(rawAv) ? rawAv : '';
        let row = map.get(userKey);
        if (!row) {
          row = { userKey, nickname: '', count: 0, lastAt: 0, lastText: '', avatarUrl: '', totalChars: 0 };
          map.set(userKey, row);
        }
        if (!supportOnly) {
          row.count += 1;
          if (trackCharTotals) row.totalChars += visibleCharLength(text); // 累計字数は見た目の1文字で数える
        }
        if (nickname) {
          if (!row.nickname) row.nickname = nickname;
          else if (nickname.length > row.nickname.length) row.nickname = nickname;
        }
        // コメントした人の「最後の発言」は、ギフトの行では替えない
        if (supportOnly ? row.count === 0 && capturedAt >= row.lastAt : row.count === 1 || capturedAt >= row.lastAt) {
          row.lastAt = capturedAt;
          row.lastText = text.length > 60 ? `${safeSlice(text, 60)}…` : text;
          if (userKey !== UNKNOWN_USER_KEY && avatarCandidate) row.avatarUrl = avatarCandidate;
        }
      }
      const rows = [...map.values()];
      if (sortByCount) rows.sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);
      else rows.sort((a, b) => b.lastAt - a.lastAt);
      if (!trackCharTotals) return rows.map(({ totalChars: _tc, ...rest }) => rest);
      return rows;
    }
  };
}

/**
 * @param {{ userId?: string|null, nickname?: string, text?: string, capturedAt?: number, avatarUrl?: string|null }[]} entries
 * @param {{ requireText?: boolean, sampleMaxEntries?: number, trackCharTotals?: boolean, maxRooms?: number, sortByCount?: boolean }} [options]
 * @returns {{ userKey: string, nickname: string, count: number, lastAt: number, lastText: string, avatarUrl: string, totalChars?: number }[]}
 */
export function aggregateCommentsByUser(entries, options) {
  let list = Array.isArray(entries) ? entries : [];
  const sampleMax =
    typeof options?.sampleMaxEntries === 'number' && options.sampleMaxEntries > 0
      ? Math.floor(options.sampleMaxEntries)
      : 0;
  if (sampleMax > 0 && list.length > sampleMax) {
    list = sampleEntriesEvenly(list, sampleMax);
  }
  const maxRooms =
    typeof options?.maxRooms === 'number' && options.maxRooms > 0
      ? Math.floor(options.maxRooms)
      : 0;
  let rows = createAggregateCommentsFolder(options).add(list);
  if (maxRooms > 0 && rows.length > maxRooms) rows = rows.slice(0, maxRooms);
  return rows;
}

/**
 * 応援件数の集計を、うしろに足されたコメントだけ足す。
 * 全件の数え直しは 4倍・6倍に遅くした条件で 100ms を超えていた。
 * 間引き(sampleMax)はしない。記録は減らない。
 * @param {{ requireText?: boolean, keepSupportOnly?: boolean, trackCharTotals?: boolean, sortByCount?: boolean }} [options]
 */
export function createLiveAggregateComments(options) {
  let folder = /** @type {ReturnType<typeof createAggregateCommentsFolder> | null} */ (null);
  /** @type {{ rows: readonly unknown[] } | null} */
  let meta = null;
  /** @type {ReturnType<ReturnType<typeof createAggregateCommentsFolder>['add']>} */
  let out = [];
  const diag = { folded: 0, rebuilt: 0, reused: 0 };
  /**
   * @param {readonly { userId?: string|null, nickname?: string, text?: string, capturedAt?: number, avatarUrl?: string|null, id?: unknown, commentNo?: unknown, pk?: unknown }[]} entries
   */
  const live = (entries) => {
    const rows = Array.isArray(entries) ? entries : [];
    // 行が前回と同じ(同じ数・同じ id)なら、前回の集計をそのまま返す(2026-12-05)。
    //   横の欄は記録が増えない間も描き直すたびに全件(4万行)を数え直していた(実測: 1分で約100回)。
    //   同じ id なら同じ行とみなすのは、うしろに足す分だけ数える経路・レーンの集計(laneAggregatesMemo)と同じ決まり。
    if (folder && meta && commentRowsSameIds(meta.rows, rows)) {
      diag.reused += 1;
      return out;
    }
    const appendAt = folder && meta ? commentRowsAppendIndex(meta.rows, rows) : -1;
    if (folder && appendAt >= 0) {
      out = folder.add(rows.slice(appendAt));
      meta = { rows: rows.slice() };
      diag.folded += 1;
      return out;
    }
    folder = createAggregateCommentsFolder(options);
    out = folder.add(rows);
    meta = rows.length ? { rows: rows.slice() } : null;
    diag.rebuilt += 1;
    return out;
  };
  live.diag = diag;
  return live;
}
