/**
 * 保存済みコメント配列の重複潰し（純粋関数）。
 *
 * popup-entry.js から Track A（refactor Phase 4）で切り出した
 * `normalizeStoredCommentEntries`（挙動不変・呼び出し元 1 箇所: UI 表示前の正規化）。
 * 旧バグで混ざった「複数コメント連結行」や、読み直しで取得時刻が振り直されて
 * 別行に数えられた重複を、dedupe キーで 1 行にマージする。DOM/fetch/chrome/
 * module-level 状態に依存しないため lib へ移せる。時点の解釈は storedCommentDedupeKey
 * に委ね、この箱では一切行わない。
 *
 * 依存はすべて既存 lib（`storedCommentDedupeKey` / `storedCommentDedupeMerge`）から import。
 */

import { storedCommentDedupeKey, findNeighborBucketDedupeMatch } from './storedCommentDedupeKey.js';
import { mergeStoredCommentDedupeVariants } from './storedCommentDedupeMerge.js';

/**
 * @typedef {Record<string, unknown>} PopupCommentEntry
 */

/**
 * 保存済みコメント配列を、dedupe キーで重複統合して返す。既存挙動そのまま。
 *
 * @param {PopupCommentEntry[]} entries
 * @returns {{ next: PopupCommentEntry[], changed: boolean }}
 */
export function normalizeStoredCommentEntries(entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length <= 1) return { next: list, changed: false };

  /** @type {PopupCommentEntry[]} */
  const out = [];
  /** @type {Map<string, number>} */
  const indexByKey = new Map();
  let changed = false;

  /**
   * @param {PopupCommentEntry} prev
   * @param {PopupCommentEntry} next
   * @returns {PopupCommentEntry}
   */
  const mergeVariant = (prev, next) =>
    /** @type {PopupCommentEntry} */ (
      mergeStoredCommentDedupeVariants(
        /** @type {Record<string, unknown>} */ (prev),
        /** @type {Record<string, unknown>} */ (next)
      )
    );

  for (const raw of list) {
    const entry = /** @type {PopupCommentEntry} */ (raw);
    // ★v0.1.1313: キー生成は純関数 storedCommentDedupeKey が正本(経緯・時点の扱いは
    //   そちらの冒頭)。旧キーは取得時刻を生のまま含み、読み直しで時刻が振り直されると
    //   同じコメントが別行として数えられていた(＝「記録101%」の残り火)。時点の解釈は
    //   ここでは一切行わず storedCommentDedupeKey に委ねる。
    const key = storedCommentDedupeKey(entry);
    // ★2026-12-13: 10分の区切りの両側に落ちた同じ発言も畳む(findNeighborBucketDedupeMatch の冒頭)。
    const existingIndex = indexByKey.get(key) ?? findNeighborBucketDedupeMatch(entry, indexByKey, (i) => out[i]);
    if (existingIndex == null) {
      indexByKey.set(key, out.length);
      out.push(entry);
      continue;
    }
    const merged = mergeVariant(out[existingIndex], entry);
    if (merged !== out[existingIndex]) {
      changed = true;
      out[existingIndex] = merged;
    } else {
      changed = true;
    }
  }

  return { next: out, changed: changed || out.length !== list.length };
}

/**
 * normalizeStoredCommentEntries を「うしろに足された行だけ」続けて畳む形にしたもの(2026-12-05)。
 *   1回で全件を渡したときと、同じ行を何回かに分けて順に渡したときの結果(next の中身・changed)は
 *   normalizeStoredCommentEntries(全件) と同じ。next は毎回の写し(あとで足しても前に返した配列は変わらない)。
 *   背景: 横の欄は記録が増えるたびに4万行の重複潰しをやり直していた(遅い PC 計測・scripts/measure-panel-load.mjs)。
 */
export function createStoredCommentEntriesFolder() {
  /** @type {PopupCommentEntry[]} */
  const out = [];
  /** @type {Map<string, number>} */
  const indexByKey = new Map();
  let changed = false;
  let seen = 0;
  return {
    /**
     * @param {readonly PopupCommentEntry[]} rows 前回までに渡した行の続きだけ
     * @returns {{ next: PopupCommentEntry[], changed: boolean }}
     */
    add(rows) {
      const list = Array.isArray(rows) ? rows : [];
      for (const entry of list) {
        const key = storedCommentDedupeKey(entry);
        // normalizeStoredCommentEntries と同じ決め方(区切りの両側の同じ発言も畳む)。
        const existingIndex = indexByKey.get(key) ?? findNeighborBucketDedupeMatch(entry, indexByKey, (i) => out[i]);
        if (existingIndex == null) {
          indexByKey.set(key, out.length);
          out.push(entry);
          continue;
        }
        const merged = /** @type {PopupCommentEntry} */ (
          mergeStoredCommentDedupeVariants(
            /** @type {Record<string, unknown>} */ (out[existingIndex]),
            /** @type {Record<string, unknown>} */ (entry)
          )
        );
        changed = true;
        if (merged !== out[existingIndex]) out[existingIndex] = merged;
      }
      seen += list.length;
      return { next: out.slice(), changed: changed || out.length !== seen };
    }
  };
}
