/**
 * instantCommentPush.js
 *
 * 「コメント即時プッシュレーン(storage迂回)」の純関数部。
 *
 * 背景(2026-07-06): PC が重負荷(多重 Claude セッション等)のとき chrome.storage の往復が
 *   一律〜4秒化し、コメントが応援レーンに反映されるまで数秒〜十数秒かかる(取り込み自体は
 *   速い。遅いのは storage 経由の表示配達)。ユーザーが負荷源を閉じられない事情があるため、
 *   表示のホットパスから storage を外す。
 *
 * 経路: content-entry.js が自分の作ったインラインパネル iframe(popup.html?inline=1&lv=…)
 *   への参照を持っている。新着コメント行を取り込んだ直後に
 *   `iframe.contentWindow.postMessage({ type: NLS_LIVE_COMMENT_PUSH_TYPE, nonce, rows }, '*')`
 *   で同一タブ内直接配達する(storage 非経由・往復ゼロ)。nonce は content script が iframe src
 *   の `pn=` クエリに焼き込んだ値(lv と同様に自タブ内で完結)を毎メッセージに同梱し、iframe 側で
 *   照合する。
 *
 * ★セキュリティ裁定(設計判断): ページ世界のスクリプトも iframe へ postMessage 可能で、
 *   src 属性の nonce も DOM から読めるため、この経路は完全には偽装防止できない
 *   (isNlsInterceptTokenValid と同種の「generic/opportunistic な偽装を弾く層」に留まる)。
 *   よってプッシュ行は【表示の先出し】専用とし、
 *     (a) 記録・鏡・集計・演出/音のトリガには一切使わない(popup-entry.js 側は表示バッファへの
 *         合流のみ行い、storage へは書き戻さない)
 *     (b) storage 経由の正規行が到着したら正規行で置換する(commentNo dedupe)
 *     (c) 行データは既存の isValidChatRow(nlsInterceptAuth.js と同じ shape 検証)を通す
 *   最悪ケースは「自分のパネルに偽コメントが一瞬表示される」に限定される。
 *
 * 副作用なし、純関数のみ(★v0.1.1815: 確定済み一覧ごとのキー集合を WeakMap に覚える。結果は変えない)。
 */

import { isValidChatRow, sanitizeIncomingArray } from './nlsInterceptAuth.js';

/** postMessage の type 文字列(content→iframe 直送・storage 非経由)。 */
export const NLS_LIVE_COMMENT_PUSH_TYPE = 'NLS_LIVE_COMMENT_PUSH';

/** iframe src に焼き込む nonce クエリキー(lv と同じ経路で自タブ内完結)。 */
export const NLS_LIVE_COMMENT_PUSH_NONCE_PARAM = 'pn';

/**
 * 32 桁 hex の nonce を生成する(nlsInterceptAuth.generateNlsAuthToken と同じ方式・
 *   crypto.getRandomValues 優先・fallback は Date.now+Math.random)。
 * @returns {string}
 */
export function generateInstantPushNonce() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(16);
      crypto.getRandomValues(buf);
      let s = '';
      for (let i = 0; i < buf.length; i++) {
        s += buf[i].toString(16).padStart(2, '0');
      }
      return s;
    }
  } catch {
    /* fallback below */
  }
  const a = Date.now().toString(16);
  const b = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  const c = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return (a + b + c).slice(0, 32);
}

/**
 * 受信メッセージが「自分宛の即時プッシュ」として妥当かを検証する。
 * @param {{ data?: unknown }|null|undefined} eventLike window 'message' イベント相当
 * @param {string} expectedNonce iframe src の `pn=` から読んだ自分の nonce
 * @returns {boolean}
 */
export function isInstantCommentPushValid(eventLike, expectedNonce) {
  if (!expectedNonce) return false;
  if (!eventLike || !eventLike.data || typeof eventLike.data !== 'object') return false;
  const d = /** @type {{ type?: unknown, nonce?: unknown }} */ (eventLike.data);
  if (d.type !== NLS_LIVE_COMMENT_PUSH_TYPE) return false;
  return typeof d.nonce === 'string' && d.nonce === expectedNonce;
}

/**
 * 受信 rows を shape 検証する(nlsInterceptAuth.isValidChatRow と同じ規約=
 *   commentNo 1-10桁数字・text 4096字以内・userId 形式チェック)。
 * @param {unknown} raw
 * @returns {Array<{ commentNo?: string, text?: string, userId?: string|null }>|null}
 */
export function sanitizeInstantPushRows(raw) {
  return sanitizeIncomingArray(raw, isValidChatRow);
}

/** 0 以上の数だけ通す(無い・空・数でないものは undefined)。 @param {unknown} x @returns {number|undefined} */
function nonNegativeNumber(x) {
  if (x == null || x === '') return undefined;
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * 記録の行から、横の欄へ直送する行を作る(送る項目の正本)。
 *   過去ログの行も同じ道で届くので、書いた時刻の手がかり(vpos・capturedAt)も送る。
 *   2026-12-23 実測: 番号・本文・人だけを送っていたため、何時間も前の行が「いま書いた」になり、
 *   直近60秒に書いた人が2〜3人の配信で「+N件」札が約200人に付いた。
 * @param {{ commentNo?: unknown, text?: unknown, userId?: unknown, vpos?: unknown, capturedAt?: unknown }|null|undefined} row
 * @returns {{ commentNo: string, text: string, userId: string|null, vpos?: number, capturedAt?: number }}
 */
export function toInstantPushWireRow(row) {
  const vpos = nonNegativeNumber(row?.vpos);
  const capturedAt = nonNegativeNumber(row?.capturedAt);
  return {
    commentNo: String(row?.commentNo || ''),
    text: String(row?.text || ''),
    userId: row?.userId != null ? String(row.userId) : null,
    ...(vpos != null ? { vpos } : {}),
    ...(capturedAt ? { capturedAt } : {})
  };
}

/**
 * プッシュ行1件を PopupCommentEntry 相当の「先出しエントリ」に整形する純関数。
 *   liveId を明示的に持たせ、popup 側の laneFeedEntries フィルタ(liveId 一致)を通過できるようにする。
 *   時刻は行が持つ書いた時刻を使い、無ければ(または送った時刻より後なら)送った時刻。
 * @param {{ commentNo?: unknown, text?: unknown, userId?: unknown, vpos?: unknown, capturedAt?: unknown }} row
 * @param {string} liveId
 * @param {number} sentAt 送った時刻
 * @returns {{ id: string, liveId: string, commentNo: string, text: string, userId: string|null, capturedAt: number, vpos?: number, instantPush: true }}
 */
export function toInstantPushDisplayEntry(row, liveId, sentAt) {
  const commentNo = String(row?.commentNo || '').trim();
  const lid = String(liveId || '').trim().toLowerCase();
  const uid = row?.userId != null ? String(row.userId).trim() || null : null;
  const sent = Number.isFinite(sentAt) ? sentAt : Date.now();
  const vpos = nonNegativeNumber(row?.vpos);
  return {
    id: commentNo ? `instant-push:${lid}:${commentNo}` : `instant-push:${lid}:${sentAt}:${Math.random().toString(36).slice(2, 8)}`,
    liveId: lid,
    commentNo,
    text: String(row?.text || ''),
    userId: uid,
    capturedAt: Math.min(nonNegativeNumber(row?.capturedAt) || sent, sent),
    ...(vpos != null ? { vpos } : {}),
    instantPush: true
  };
}

/**
 * @param {{ commentNo?: unknown }|null|undefined} entry
 * @returns {string} commentNo が数字列なら "no:<n>"、無ければ空文字(dedupe 対象外)
 */
function dedupeKeyForEntry(entry) {
  const no = String(entry?.commentNo || '').trim();
  return /^\d+$/.test(no) ? `no:${no}` : '';
}

/**
 * ★v0.1.1815: 確定済み一覧の「commentNo キー集合」を配列ごとに覚えておく。
 *   視聴ページに隠れて入っている popup では、新着1件ごとに同じ確定済み一覧(3万行級)から
 *   この集合を3〜4回作り直していた(1件ごとに全行で正規表現と文字列づくり)。
 *   覚えるのは「同じ配列・同じ長さ」のときだけ。確定済み一覧は作り直しで差し替える運用
 *   (popup-entry.js は配列の中身をその場で書き換えない)なので、同じ配列なら集合も同じ。
 *   長さも見るのは、万一 push で伸ばされたときに古い集合を使わないための保険。
 * @type {WeakMap<object, { length: number, keys: Set<string> }>}
 */
const _confirmedKeySetCache = new WeakMap();

/**
 * @param {ReadonlyArray<Record<string, unknown>>} arr
 * @returns {Set<string>}
 */
function confirmedKeySetOf(arr) {
  const hit = _confirmedKeySetCache.get(arr);
  if (hit && hit.length === arr.length) return hit.keys;
  /** @type {Set<string>} */
  const keys = new Set();
  for (const e of arr) {
    const k = dedupeKeyForEntry(e);
    if (k) keys.add(k);
  }
  _confirmedKeySetCache.set(arr, { length: arr.length, keys });
  return keys;
}

/**
 * 「表示の先出し」バッファへ新規プッシュ行を合流する純関数。
 *   - 既に同じ commentNo が確定済み(storage 由来)一覧に存在するなら追加しない(正規到着で既に置換済み)。
 *   - 既存プッシュバッファに同じ commentNo があれば上書きしない(先着優先・多重送信の再エンキュー防止)。
 *   - commentNo の無い行は持たない(正規の行で置き換えられず、重なって残るため)。
 *   - 上限(maxBuffered)を超えたら古い順に間引く(メモリ有界)。
 * @param {ReadonlyArray<Record<string, unknown>>} existingPushBuffer 現在のプッシュバッファ(先出し中の行)
 * @param {ReadonlyArray<Record<string, unknown>>} confirmedEntries storage 由来の確定済み表示行(commentNo dedupe 対象)
 * @param {ReadonlyArray<Record<string, unknown>>} incomingDisplayEntries toInstantPushDisplayEntry で整形済みの新規行
 * @param {{ maxBuffered?: number }} [opts]
 * @returns {Record<string, unknown>[]} 更新後のプッシュバッファ
 */
export function mergeInstantPushBuffer(
  existingPushBuffer,
  confirmedEntries,
  incomingDisplayEntries,
  opts = {}
) {
  const maxBuffered = Math.max(1, Number(opts.maxBuffered) || 300);
  const existing = Array.isArray(existingPushBuffer) ? existingPushBuffer : [];
  const incomingList = Array.isArray(incomingDisplayEntries) ? incomingDisplayEntries : [];
  // 先出し中の行も新着も無ければ、確定済み一覧を見るまでもなく空(結果は従来と同じ新しい空配列)。
  if (!existing.length && !incomingList.length) return [];
  const confirmedKeys = Array.isArray(confirmedEntries) ? confirmedKeySetOf(confirmedEntries) : new Set();
  const out = existing.filter((e) => {
    const key = dedupeKeyForEntry(e);
    // 正規到着済みなら先出し行は用済み(置換済み)なので落とす。番号の無い行は置き換えられないので持たない。
    return key && !confirmedKeys.has(key);
  });
  const seenKeys = new Set(out.map(dedupeKeyForEntry));
  for (const incoming of incomingList) {
    const key = dedupeKeyForEntry(incoming);
    // 番号の無い行(来場のお知らせなど)は正規の行と突き合わせられず、表示に残り続けて重なる。
    //   2026-12-08 ニコ生実測: 視聴ページの横の欄で同じ来場のお知らせが170行に増え、場の空気が赤に振れた。
    if (!key || seenKeys.has(key) || confirmedKeys.has(key)) continue;
    seenKeys.add(key);
    out.push(incoming);
  }
  if (out.length > maxBuffered) {
    return out.slice(out.length - maxBuffered);
  }
  return out;
}

/**
 * 先出しバッファから落ちたコメント番号の送信時刻を捨てる。
 * 描画が遅い間はバッファが300件で頭を落とす。落とした番号の時刻を残すと、長い配信で Map が膨らむ。
 * @param {Map<string, number>|null|undefined} sentAt
 * @param {ReadonlyArray<{ commentNo?: unknown }>|null|undefined} bufferedRows
 * @returns {Map<string, number>|null|undefined}
 */
export function retainSentAtForBufferedRows(sentAt, bufferedRows) {
  if (!sentAt || typeof sentAt.keys !== 'function' || typeof sentAt.delete !== 'function') return sentAt;
  const keep = new Set();
  for (const row of Array.isArray(bufferedRows) ? bufferedRows : []) {
    const no = String(row && row.commentNo || '').trim();
    if (no) keep.add(no);
  }
  for (const no of [...sentAt.keys()]) {
    if (!keep.has(String(no))) sentAt.delete(no);
  }
  return sentAt;
}

/**
 * 確定済み表示行(storage 由来) + 先出しプッシュバッファを合成し、レーン供給用の1本の配列にする。
 *   確定済み側に同じ commentNo があるプッシュ行は既に mergeInstantPushBuffer 側で除去されている
 *   前提だが、呼び出し順序ミスに備えて二重チェックする(冪等)。
 * @param {ReadonlyArray<Record<string, unknown>>} confirmedEntries
 * @param {ReadonlyArray<Record<string, unknown>>} pushBuffer
 * @returns {Record<string, unknown>[]}
 */
export function composeDisplayEntriesWithInstantPush(confirmedEntries, pushBuffer) {
  const confirmed = Array.isArray(confirmedEntries) ? confirmedEntries : [];
  const buffer = Array.isArray(pushBuffer) ? pushBuffer : [];
  if (!buffer.length) return confirmed;
  const confirmedKeys = confirmedKeySetOf(confirmed);
  const extra = buffer.filter((e) => {
    const key = dedupeKeyForEntry(e);
    return key && !confirmedKeys.has(key);
  });
  if (!extra.length) return confirmed;
  const merged = [...confirmed, ...extra];
  // 合成結果は次の新着で「確定済み一覧」として渡ってくるので、集合も足し算で先に作っておく(全行の作り直しを省く)。
  const mergedKeys = new Set(confirmedKeys);
  for (const e of extra) {
    const k = dedupeKeyForEntry(e);
    if (k) mergedKeys.add(k);
  }
  _confirmedKeySetCache.set(merged, { length: merged.length, keys: mergedKeys });
  return merged;
}

/**
 * EMA(指数移動平均)で push→表示 gapMs の平均を更新する純関数。
 *   giftEffectDiag.computeGiftGapAverage / commentPostDiag.computeCommentEchoAverage と同じ方式
 *   (窓バッファ無し=メモリ有界)。
 * @param {unknown} prevAvgMs 直前の平均値(-1=未計測)
 * @param {unknown} sampleMs 今回の実測値(ms)
 * @param {number} [alpha] EMA 係数(既定 0.3)
 * @returns {number} 更新後の平均値(整数丸め・-1=未計測のまま)
 */
export function computeInstantPushGapAverage(prevAvgMs, sampleMs, alpha = 0.3) {
  const sample = Number(sampleMs);
  if (!Number.isFinite(sample) || sample < 0) {
    const prev = Number(prevAvgMs);
    return Number.isFinite(prev) ? prev : -1;
  }
  const prev = Number(prevAvgMs);
  if (!Number.isFinite(prev) || prev < 0) return Math.round(sample);
  return Math.round(prev + alpha * (sample - prev));
}
