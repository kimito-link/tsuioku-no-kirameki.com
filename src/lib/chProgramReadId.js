/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】チャンネル放送(ch…)の読み手が「どの保存キーを読むか」を決める純関数(引き直し+データの有無)
 * 【この箱に入らないもの】storage を読む・タブを探す(読むのは src/extension/chProgramReadIdStore.js と各画面)
 * 【書けるstorageキー】なし(読む候補のキー名を返すだけ)
 * 【正本宣言】「ch… の配信を読むとき lv… と ch… のどちらのキーを読むか」はこのファイルのみ
 *
 * なぜ要るか(2026-12-14・PR B1):
 *   `watch/ch…` は毎回そのチャンネルの【今の】番組を出すので、同じ ch… が毎週別の番組(lv…)を指す。
 *   次の段階(PR B2)で content の保存 ID を「番組が分かったら lv…」に切り替える。その前に、読み手を全部
 *   「今の番組の lv… のキーを先に見て、無ければ ch… のキー」にそろえておく(この PR)。
 *   今は content が ch… に書いているので lv… には何も無い=今までどおり ch… を読む(動きは変わらない)。
 *
 * 決め方(pickChProgramReadId):
 *   1. 対応が無い・古い(broadcastUrl.js の canonicalBroadcastId が ID をそのまま返す)・lv… → そのまま
 *   2. lv… のキーに何も無い → ch…(今の content が書いている所・旧データもここ)
 *   3. ch… のキーに何も無い → lv…
 *   4. 両方ある → 新しく書かれた方(updatedAt)。前回選んだ方は STICKY_MS 以上古くなるまで替えない
 *      (同じ番組を ch と lv の 2 つのタブで同時に開いていても、読むキーが行ったり来たりしない)
 *   「新しく書かれた方」を選ぶので、いま記録している content と同じキーを読む
 *   (=画面が受け取る content の応答の liveId と、読むキーの ID がずれない)。
 *   0. (2026-12-14 追記・PR B2 の後)ch… のキーの最後の書き込みが【今の番組より前】(対応表の beginAtMs と at の
 *      早い方より CH_PROGRAM_READ_EARLIER_MARGIN_MS 以上前)なら、lv… が空でも lv… を読む。
 *      ch のタブを開いた直後、content が lv… に最初に書くまでの数秒に、先週までの ch… の記録が見えないように。
 *      ch… にいま書いている content(番組を確かめられず ch… に退避中)なら ch… の最後の書き込みは新しいので 2 以降のまま。
 *      対応表が無い・古い・lv… が分からない・beginAtMs が無いときは今までどおり(1 か 2 以降)。
 *
 * データの有無は軽いキー 2 つ(nls_csummary_<id> と nls_panel_summary_<id>。content が書くたびに一緒に書く)だけで見る。
 *   本体(nls_comments_<id>)は大きいので読まない。
 */
import { canonicalBroadcastId, isBroadcastId } from './broadcastUrl.js';
import { summaryStorageKey } from './commentSummary.js';
import { panelSummaryStorageKey } from './panelLiveSummary.js';

/** 前回選んだキーを替えるのは、もう片方がこれ以上新しく書かれたときだけ。 */
export const CH_PROGRAM_READ_STICKY_MS = 30_000;

/**
 * ch… の最後の書き込みを「今の番組より前(先週まで)」とみなす余裕。PC の時計と番組の開始時刻(サーバの時計)のずれ・
 * 退避中の content の書き込み間隔より十分長く、毎週の番組の間隔より十分短い。
 */
export const CH_PROGRAM_READ_EARLIER_MARGIN_MS = 10 * 60_000;

/**
 * @param {unknown} id
 * @returns {string}
 */
function norm(id) {
  const s = String(id ?? '').trim().toLowerCase();
  return isBroadcastId(s) ? s : '';
}

/**
 * 読む候補の ID(先に見る順)。ch… で対応が新しいときだけ [lv…, ch…]、それ以外は [id]。放送 ID でなければ []。
 * @param {unknown} id
 * @param {unknown} aliasBag `nls_ch_program_alias_v1` の値
 * @param {number} nowMs
 * @returns {string[]}
 */
export function chProgramReadIdCandidates(id, aliasBag, nowMs) {
  const raw = norm(id);
  if (!raw) return [];
  const canon = canonicalBroadcastId(raw, aliasBag, nowMs);
  return canon && canon !== raw ? [canon, raw] : [raw];
}

/**
 * データの有無を見るキー(候補ごとに 2 つ)。
 * @param {readonly string[]} ids
 * @returns {string[]}
 */
export function chProgramReadProbeKeys(ids) {
  /** @type {string[]} */
  const out = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    const n = norm(id);
    if (!n) continue;
    out.push(summaryStorageKey(n), panelSummaryStorageKey(n));
  }
  return out;
}

/**
 * bag(probe キーを読んだ結果)から、その ID の最後に書かれた時刻。何も無ければ null、
 * あるが時刻が読めなければ 0(=「ある」が一番古い)。
 * @param {unknown} bag
 * @param {unknown} id
 * @returns {number | null}
 */
export function chProgramReadDataUpdatedAt(bag, id) {
  const n = norm(id);
  if (!n || !bag || typeof bag !== 'object') return null;
  /** @type {number | null} */
  let best = null;
  for (const k of [summaryStorageKey(n), panelSummaryStorageKey(n)]) {
    const v = /** @type {Record<string, unknown>} */ (bag)[k];
    if (!v || typeof v !== 'object') continue;
    const at = Number(/** @type {{ updatedAt?: unknown }} */ (v).updatedAt);
    const t = Number.isFinite(at) && at > 0 ? at : 0;
    best = best == null ? t : Math.max(best, t);
  }
  return best;
}

/**
 * ch… の対応表(新しいことは呼び出し側が確かめ済み)から「今の番組が始まった頃」= beginAtMs と at の早い方。
 * beginAtMs が無ければ null(=決めない・今までどおり)。
 * @param {unknown} aliasBag
 * @param {string} rawId 小文字の ch…
 * @returns {number | null}
 */
function chProgramStartedAt(aliasBag, rawId) {
  if (!aliasBag || typeof aliasBag !== 'object' || !Object.prototype.hasOwnProperty.call(aliasBag, rawId)) return null;
  const e = /** @type {Record<string, { beginAtMs?: unknown, at?: unknown }>} */ (aliasBag)[rawId];
  const b = Number(e?.beginAtMs);
  const at = Number(e?.at);
  if (!(Number.isFinite(b) && b > 0 && Number.isFinite(at) && at > 0)) return null;
  return Math.min(b, at);
}

/**
 * @typedef {{
 *   readId: string,
 *   rawId: string,
 *   canonicalId: string,
 *   reason: 'not_broadcast' | 'no_alias' | 'raw_before_program' | 'canonical_empty' | 'raw_empty' | 'canonical_newer' | 'raw_newer' | 'sticky'
 * }} ChProgramReadPick
 */

/**
 * 読む ID を 1 つ決める(上の「決め方」)。
 * @param {{ rawId: unknown, aliasBag?: unknown, nowMs: number, probeBag?: unknown, prevReadId?: unknown }} p
 * @returns {ChProgramReadPick}
 */
export function pickChProgramReadId(p) {
  const rawId = norm(p?.rawId);
  if (!rawId) return { readId: String(p?.rawId ?? '').trim(), rawId: '', canonicalId: '', reason: 'not_broadcast' };
  const canonicalId = canonicalBroadcastId(rawId, p.aliasBag, p.nowMs);
  if (!canonicalId || canonicalId === rawId) return { readId: rawId, rawId, canonicalId: rawId, reason: 'no_alias' };
  const canonAt = chProgramReadDataUpdatedAt(p.probeBag, canonicalId);
  const rawAt = chProgramReadDataUpdatedAt(p.probeBag, rawId);
  const startedAt = chProgramStartedAt(p.aliasBag, rawId);
  if (startedAt != null && (rawAt == null || rawAt < startedAt - CH_PROGRAM_READ_EARLIER_MARGIN_MS)) {
    return { readId: canonicalId, rawId, canonicalId, reason: 'raw_before_program' };
  }
  if (canonAt == null) return { readId: rawId, rawId, canonicalId, reason: 'canonical_empty' };
  if (rawAt == null) return { readId: canonicalId, rawId, canonicalId, reason: 'raw_empty' };
  const prev = norm(p.prevReadId);
  if (prev === rawId && !(canonAt - rawAt > CH_PROGRAM_READ_STICKY_MS)) return { readId: rawId, rawId, canonicalId, reason: 'sticky' };
  if (prev === canonicalId && !(rawAt - canonAt > CH_PROGRAM_READ_STICKY_MS)) {
    return { readId: canonicalId, rawId, canonicalId, reason: 'sticky' };
  }
  return canonAt >= rawAt
    ? { readId: canonicalId, rawId, canonicalId, reason: 'canonical_newer' }
    : { readId: rawId, rawId, canonicalId, reason: 'raw_newer' };
}
