/**
 * v0.1.505: コメント保存の「テールバッファ（追記式チャンク）」純関数群。
 *
 * 背景（[[reference_storage_local_live_db_perf_overhaul]] の続き）:
 *   従来は 1 放送＝1 つの巨大配列 `nls_comments_<lv>` を、毎フラッシュ（1.5〜数秒ごと）
 *   read→merge→**全件 set** していた。1 万件を超えると 1 回の構造化クローン set が重く、
 *   同一オリジンの watch タブが共有レンダラ上で同時に全件 set を撃ち合うと
 *   「ページが応答しません」フリーズ＋記録頭打ちを招いていた。
 *
 *   本モジュールは「毎フラッシュは新規分だけを小さなテールキー `nls_ctail_<lv>` に追記し、
 *   一定件数/時間・タブ非表示・離脱時にだけ既存パイプラインでメイン配列へ畳み込む」
 *   ための純関数を提供する。メイン配列（正本）の形式・既存の dedupe/merge ロジックには
 *   一切触れない（畳み込みは既存 mergeNewComments を再利用する）ため、既存データは無傷。
 *
 * 設計上の不変条件:
 *   - テールキーの接頭辞 `nls_ctail_` は `nls_comments_lv*` を列挙する clean migration /
 *     past-live 読みと衝突しない（接頭辞を分離している）。
 *   - テールには「正規化前の enriched 生行（incoming 形）」を保存する。createCommentEntry が
 *     capturedAt を生成時刻で上書きするため、正規化はメイン畳み込み時に 1 度だけ行い、
 *     二重正規化での id/capturedAt 取り違えを避ける。
 *   - テール内の重複は buildDedupeKey ベースで弾く（best-effort）。最終的な正本側 dedupe は
 *     畳み込み時の mergeNewComments(main, tail) が担保する。
 *
 * @module commentTailBuffer
 */

import { buildDedupeKey, isOfficialCommentNo, isServerCommentRow, isUnnumberedDomRow, NDGR_UPGRADE_KEY_SUFFIX } from './commentRecord.js';
import { countRecordRows, mergeNdgrUpgradesIntoRows, settleFoldedTail } from './ndgrSameNoUpgrade.js';
import { parseArrivalCommentText } from './parseArrivalComment.js';

/** テール畳み込みの件数しきい値（これ以上テールに溜まったら畳み込む） */
export const TAIL_COMPACT_COUNT = 200;

/** テール畳み込みの時間しきい値（テールが空でなければ最低この間隔で畳み込む） */
export const TAIL_COMPACT_INTERVAL_MS = 10_000;

/**
 * テールの「目安の上限」。畳み込みはこれより前に必ず走る(BIG でも TAIL_COMPACT_COUNT_BIG)。
 * 超えるのは畳み込みが失敗し続けているとき(storage の timeout 等)だけ。そのときも行は落とさない
 * (テールの行はまだメインに無い=落とすと記録が消える)。落とすのは TAIL_HARD_MAX_ROWS を超えたときだけ。
 */
export const TAIL_MAX_ROWS = 2_000;

/**
 * テールの「安全の天井」。畳み込みが長く失敗し続けても、ここまでは未畳み込みの行を全部持つ。
 * 超えた分だけ古い側を落とし、呼び元は tailOverflowDroppedCount で数えて保存失敗の帯に出す(黙って捨てない)。
 * 代償: テール set は毎回全件なので、天井付近では 1 回の set が目安の 5 倍重くなる(失敗が続く間だけ)。
 */
export const TAIL_HARD_MAX_ROWS = 10_000;

/**
 * v0.1.998: tail 内の commentNo 欠落行がこの件数に達したら早めに畳み込む（表示カウントの
 * 一時二重の窓を短くする）。欠落行は cheap dedupe できず畳み込み時の loneDedupe が最終判定
 * のため、「畳み込みを早める」ことが唯一の安全な是正（capturedAt スタンプは loneDedupe を壊す
 * ので不可＝commentTailBuffer.js の不変条件）。小さめに取り、巨大メイン時は別ロジックで無効。
 */
export const COMMENT_NO_LESS_COMPACT_MIN = 20;

/**
 * v0.1.696: この行数以上のバッチはテールを経由させずチャンク追記へ直行させるしきい値。
 * テールは「小さな高頻度RTバッチ」の O(N) 緩和装置で、backfill の数千行バーストを通すと
 * TAIL_MAX_ROWS クランプで古い行が黙って消える(=「一気に取れない」38〜43%損失の真因・
 * 実機 crawl42,078行/保存15,094行で確定)。チャンク追記は O(追加分) なので大口直行が安全。
 */
export const TAIL_BULK_BYPASS_MIN_ROWS = 500;

/**
 * v0.1.507: 「巨大メイン」と見なす件数。これ以上では畳み込み1回の構造化クローンが重く、
 * 同一オリジンの複数 watch タブが共有レンダラ（同一メインスレッド）を固めて
 * 「ページが応答しません」を招く。巨大メインでは畳み込みの頻度を最小化する。
 */
export const BIG_MAIN_THRESHOLD = 5_000;

/**
 * v0.1.507: 巨大メイン時の畳み込みしきい値。テールが満杯（TAIL_MAX_ROWS）になる前に必ず
 * 畳み込むが、それ以外（hidden 強制・短間隔・タブ切替時の強制）は行わず重いクローンの頻度を
 * 最小化する。満杯前に余裕を持たせる（await 中の追記レースで TAIL_MAX_ROWS を超えて古い行を
 * 落とさないように TAIL_MAX_ROWS より十分小さく取る）。
 */
export const TAIL_COMPACT_COUNT_BIG = 1_500;

/**
 * 放送ごとのテール用 storage キー。`nls_comments_lv*` とは別接頭辞にして
 * 既存の prefix 列挙・clean migration と衝突させない。
 * @param {string} liveId lv123
 * @returns {string}
 */
export function tailStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `nls_ctail_${id}`;
}

/**
 * commentNo を持つ行の「番号ベース」dedupe キー（buildDedupeKey は commentNo がある行で
 * capturedAt/userId を無視し `liveId|no|text` を返す＝番号が一意キー）。commentNo 欠落行は
 * null（cheap dedupe 対象外。最終 dedupe は畳み込み時の mergeNewComments+loneDedupe が担う）。
 *
 * @param {string} liveId
 * @param {{ commentNo?: string, text?: string, arrivalCapture?: 'ndgr'|'dom' }} row
 * @returns {string|null}
 */
export function commentNoDedupeKey(liveId, row) {
  const no = String(row?.commentNo ?? '').trim();
  const lid = String(liveId || '').trim().toLowerCase();
  // 画面から読んだ来場のお知らせは時刻に頼らず文で見分けるので、番号が無くてもここで弾ける(約1.5秒ごとの読み直し)。
  if (isUnnumberedDomRow(row)) return buildDedupeKey(lid, { text: row?.text || '', arrivalCapture: 'dom' });
  if (!no) return null;
  return buildDedupeKey(lid, { commentNo: no, text: row?.text || '' });
}

/**
 * コメント配列から commentNo を持つ行の dedupe キー集合を作る（メイン正本の seed 用）。
 * commentNo 欠落行は含めない（cheap dedupe では扱わないため）。
 *
 * @param {string} liveId
 * @param {Array<{ commentNo?: string, text?: string }>|unknown} entries
 * @returns {Set<string>}
 */
export function collectCommentNoKeys(liveId, entries) {
  const out = new Set();
  if (!Array.isArray(entries)) return out;
  for (const e of entries) {
    const k = commentNoDedupeKey(liveId, e);
    if (!k) continue;
    out.add(k);
    // 通信の版がある番号は2つ目の鍵も(同じ番号の通信の行をもう通さない・ndgrSameNoUpgrade.js)。
    if (isOfficialCommentNo(e?.commentNo) && isServerCommentRow(e)) out.add(k + NDGR_UPGRADE_KEY_SUFFIX);
  }
  return out;
}

/**
 * テールへ追記する新規行を選別する純関数。
 *
 * 安全方針（既存 mergeNewComments の dedupe 仕様を壊さない）:
 *   - commentNo を持つ行: `liveId|no|text` キーで cheap dedupe（メイン ∪ テールに既存なら捨てる）。
 *     さらに同一バッチ内の重複も弾く。表示順用に capturedAt 未設定なら nowMs をスタンプ
 *     （buildDedupeKey は commentNo 行で capturedAt を無視するので dedupe には影響しない）。
 *   - commentNo 欠落行: cheap dedupe しない（capturedAt 秒に依存するキーは buffer 時刻で
 *     стамプすると畳み込み時の loneDedupe 再利用を壊し二重記録を招くため）。そのまま追記し、
 *     最終 dedupe は畳み込み時の mergeNewComments(main, tail) に委譲する。capturedAt も
 *     スタンプしない（loneDedupe が既存 cap を再利用できるように undefined のまま残す）。
 *
 * @param {string} liveId
 * @param {Array<{ commentNo?: string, text?: string, userId?: string|null, capturedAt?: number }>} candidates
 * @param {Set<string>} knownKeys メイン＋テールに既にある commentNo ベースの dedupe キー
 * @param {number} [nowMs]
 * @returns {{ fresh: Array<object>, keys: string[] }}
 *   fresh = テールへ追記すべき行、keys = 追加された commentNo ベースのキー（knownKeys 更新用）
 */
export function selectNewTailRows(liveId, candidates, knownKeys, nowMs = Date.now()) {
  /** @type {Array<object>} */
  const fresh = [];
  /** @type {string[]} */
  const keys = [];
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { fresh, keys };
  }
  const seen = knownKeys instanceof Set ? knownKeys : new Set();
  // 同一バッチ内の commentNo 重複も弾くためのローカル集合（knownKeys を汚さない）
  const localSeen = new Set();
  for (const raw of candidates) {
    const text = String(raw?.text ?? '').trim();
    if (!text) continue;
    const key = commentNoDedupeKey(liveId, raw);
    if (key) {
      const known = (/** @type {string} */ k) => seen.has(k) || localSeen.has(k);
      // ★同じ公式番号で画面の行が先なら、通信の行を1回だけ印付きで通す(ndgrSameNoUpgrade.js)。
      const server = isOfficialCommentNo(raw?.commentNo) && isServerCommentRow(raw);
      const upKey = key + NDGR_UPGRADE_KEY_SUFFIX;
      const upgrade = server && known(key) && !known(upKey);
      if (known(key) && !upgrade) continue;
      const newKeys = upgrade ? [upKey] : server ? [key, upKey] : [key];
      for (const k of newKeys) localSeen.add(k);
      const cap = Number(raw?.capturedAt);
      const stamped =
        Number.isFinite(cap) && cap > 0 ? raw : { ...raw, capturedAt: nowMs };
      fresh.push(upgrade ? { ...stamped, ndgrUpgrade: true } : stamped);
      keys.push(...newKeys);
    } else {
      // commentNo 欠落: cheap dedupe しない（匿名の連投をここで畳まない）。
      // 来場文だけ、時刻が無ければ受信時刻を残す。表示のときに「今」を打たないため。
      const cap = Number(raw?.capturedAt);
      if (!(Number.isFinite(cap) && cap > 0) && parseArrivalCommentText(text)) {
        fresh.push({ ...raw, capturedAt: nowMs });
      } else {
        fresh.push(raw);
      }
    }
  }
  return { fresh, keys };
}

/**
 * 既存テール配列に新規行を追記して返す（純関数・上限クランプ付き）。
 * @param {Array<object>|unknown} currentTail
 * @param {Array<object>} freshRows
 * @returns {Array<object>}
 */
export function appendToTail(currentTail, freshRows) {
  const base = Array.isArray(currentTail) ? currentTail : [];
  if (!Array.isArray(freshRows) || freshRows.length === 0) return base;
  const next = base.concat(freshRows);
  if (next.length > TAIL_HARD_MAX_ROWS) {
    // 安全の天井: 畳み込みが長く失敗し続けたときだけ到達。落とした件数は tailOverflowDroppedCount で数えて画面に出す。
    return next.slice(next.length - TAIL_HARD_MAX_ROWS);
  }
  return next;
}

/**
 * appendToTail が天井で落とした件数(0=落としていない)。印付きの通信の行が重なって短くなった分は数えない。
 * @param {number} beforeLen 追記前のテール長
 * @param {number} freshLen 追記した行数
 * @param {number} afterLen 追記後のテール長
 * @returns {number}
 */
export function tailOverflowDroppedCount(beforeLen, freshLen, afterLen) {
  const want = Math.max(0, Number(beforeLen) || 0) + Math.max(0, Number(freshLen) || 0);
  if (want <= TAIL_HARD_MAX_ROWS || Number(afterLen) !== TAIL_HARD_MAX_ROWS) return 0;
  return want - TAIL_HARD_MAX_ROWS;
}

/**
 * 天井で落としたときに保存失敗の帯へ出す文言。
 * @param {number} dropped
 * @returns {string}
 */
export function tailOverflowErrorMessage(dropped) {
  return `保存が続けて失敗し、まだ保存できていないコメント ${Math.max(0, Math.floor(Number(dropped) || 0))} 件を保持しきれませんでした`;
}

/**
 * appendToTail の前に、印付きの通信の行をテール内の同じ番号の画面の行へ重ねる(テールに同じ番号を2行置かない)。
 * @param {Array<object>|unknown} currentTail
 * @param {Array<object>} freshRows
 * @returns {Array<object>}
 */
export function appendToTailWithNdgrUpgrades(currentTail, freshRows) {
  if (!Array.isArray(freshRows) || freshRows.length === 0) return Array.isArray(currentTail) ? currentTail : [];
  return appendToTail([], mergeNdgrUpgradesIntoRows(currentTail, freshRows));
}

/**
 * v0.1.2230「記録」が保存件数より多く居座る根治(テール ⊥ メインの不変条件)。
 *
 * 表示カウントは `メイン件数 + テール長` で、テールの行がメインに【まだ無い】ことが前提
 *   (selectNewTailRows の knownKeys は「メイン＋テールに既にあるキー」)。
 *   ところが大口バッチ(TAIL_BULK_BYPASS_MIN_ROWS 以上・deep harvest 等)はテールを経由せず
 *   メインへ直行するため、①直行した行のキーがテール側の既知集合に入らず、②その時テールに
 *   居た行も直行バッチで同時にメインへ入る、の2点でテール⊥メインが崩れていた。
 *   結果「メイン(テール分を含む) + テール」で二重に数え、同じ行の再到来がテールに再追記され、
 *   畳み込みで +0 件でも下限(メイン + テール長)が過大値を引き継ぎ、単調ゲートが焼き付けた
 *   (決定的再現: 保存 325 件で「記録 426」・実測 2026-11-26)。
 *
 * 直し方は既存の畳み込みと同じ形に揃えるだけ: メインへ書くときは今のテールも同じ書き込みに
 *   載せ(重複は既存の mergeNewComments 系 dedupe が弾く)、成功したら載せた分をテールから外し、
 *   直行した行のキーを既知集合へ足す。
 *
 * @param {Array<object>} batch メインへ直行させる行
 * @param {Array<object>|unknown} tail 現在のテール
 * @returns {{ rows: Array<object>, foldLen: number }} rows=書き込む行(バッチ→テールの順)、
 *   foldLen=成功時にテール先頭から外す件数
 */
export function planMainWriteWithTailFold(batch, tail) {
  const b = Array.isArray(batch) ? batch : [];
  const t = Array.isArray(tail) ? tail : [];
  return { rows: t.length ? b.concat(t) : b.slice(), foldLen: t.length };
}

/**
 * メインへの書き込み成功後に、テールと既知キーを不変条件どおりに戻す純関数。
 * @param {string} liveId
 * @param {{
 *   tail: Array<object>|unknown,
 *   foldLen: number,
 *   writtenRows: Array<object>|unknown,
 *   knownKeys: Set<string>|unknown,
 *   mainCount: number,
 *   foldedRows?: Array<object>
 * }} args foldedRows = 書き込みに載せたテール先頭の写し(あれば settleFoldedTail で外す)
 * @returns {{ tail: Array<object>, knownKeys: Set<string>, recordedCount: number }}
 *   recordedCount = mainCount + 残ったテールの記録行(テール⊥メインなので二重にならない・印付きの通信の行は数えない)
 */
export function settleTailAfterMainWrite(liveId, args) {
  const t = Array.isArray(args?.tail) ? args.tail : [];
  const foldLen = Math.max(0, Math.min(t.length, Math.floor(Number(args?.foldLen) || 0)));
  const folded = Array.isArray(args?.foldedRows) ? args.foldedRows : null;
  const nextTail = folded ? settleFoldedTail(t, folded) : foldLen ? t.slice(foldLen) : t;
  const knownKeys = args?.knownKeys instanceof Set ? args.knownKeys : new Set();
  for (const k of collectCommentNoKeys(liveId, args?.writtenRows)) knownKeys.add(k);
  const mainCount = Math.max(0, Math.floor(Number(args?.mainCount) || 0));
  return { tail: nextTail, knownKeys, recordedCount: mainCount + countTailRecordRows(nextTail) };
}

/**
 * 保存件数の「下限」(取りこぼしで件数を後退させないための床)を求める純関数。
 * 畳み込み中の行はテールにもまだ残っているので、床のテール分からはその件数を引く
 *   (引かないと、畳み込みが重複で +0 件だったときに「メイン + テール長」が過大値のまま
 *   新しいメイン件数になる＝ v0.1.2230 で根治した二重計上)。
 * @param {{ savedTotals?: unknown[], tailMainCount?: unknown, tailLength?: unknown, tailFoldCount?: unknown }} args
 * @returns {number}
 */
export function knownStoredFloor(args = {}) {
  const totals = Array.isArray(args.savedTotals) ? args.savedTotals : [];
  let floor = 0;
  for (const v of totals) floor = Math.max(floor, Number(v) || 0);
  const tailLen = Math.max(0, Number(args.tailLength) || 0);
  const fold = Math.max(0, Math.min(tailLen, Number(args.tailFoldCount) || 0));
  const main = Math.max(0, Number(args.tailMainCount) || 0);
  return Math.max(floor, main + tailLen - fold);
}

/**
 * v0.1.998: commentNo 欠落行が tail に何件あるかを数える純関数。
 *
 * 背景（「記録>本家コメ」101% 二次バグの根治）: commentNo を持つ行は seed/append 時に
 *   `tailKnownCommentNoKeys`（liveId|no|text）で cheap dedupe され、main に既存なら tail へ
 *   再追記されない。しかし commentNo 欠落行はキーが capturedAt 秒に依存し、incoming は
 *   capturedAt 未スタンプのため cheap dedupe できない（selectNewTailRows は欠落行を素通し）。
 *   このため「main に既にある欠落コメントが再到来 → tail に再追記 → 表示カウント
 *   `tailMainCount + tailRowsBuffer.length` が畳み込みまで二重」になり、単調ゲートが
 *   膨れたピークを焼き付けると「記録>本家」が居座る。最終 dedupe は畳み込み時の
 *   loneDedupe(text|uid|sec) が必ず行う＝「畳み込みを早める」だけで表示は正される。
 *   この関数は「畳み込みを早めるべきか」の入力（tail 内の欠落行の有無）を純粋に数える。
 *
 * @param {Array<{ commentNo?: string }>|unknown} rows
 * @returns {number} commentNo を持たない行の件数
 */
export function countCommentNoLessRows(rows) {
  if (!Array.isArray(rows)) return 0;
  let n = 0;
  for (const r of rows) {
    if (!String(r?.commentNo ?? '').trim()) n += 1;
  }
  return n;
}

/**
 * テールの行のうち「記録」に足してよい件数。番号の無い行(来場のお知らせ等)は、もう保存済みの行がもう一度
 * 届いただけかを畳み込みまで見分けられない。先に足すと、読み直しのたびに記録が保存した数より多くなり、
 * 減らさない決まりで多いまま残った(2026-12-23 実ページ: 保存 39 件で記録 46 件)。畳み込みのあとで数える。
 * @param {unknown} rows
 * @returns {number}
 */
export function countTailRecordRows(rows) {
  if (!Array.isArray(rows)) return 0;
  return countRecordRows(rows.filter((r) => String(r?.commentNo ?? '').trim()));
}

/**
 * テールをメインへ畳み込むべきか判定する純関数。
 *
 * @param {{
 *   tailLength?: number,
 *   sinceLastCompactMs?: number,
 *   mainCount?: number,
 *   appendOnlyMain?: boolean,
 *   hidden?: boolean,
 *   force?: boolean,
 *   commentNoLessInTail?: number
 * }} opts
 * @returns {boolean}
 */
export function shouldCompactTail(opts = {}) {
  const tailLength = Math.max(0, Number(opts.tailLength) || 0);
  if (tailLength <= 0) return false;
  if (opts.force === true) return true;
  const mainCount = Math.max(0, Number(opts.mainCount) || 0);
  // v0.1.507: 巨大メインでは畳み込み1回の構造化クローンが重く、複数タブが共有レンダラを
  //   固める。テールが満杯近くのときだけ畳み込み、hidden 強制・短間隔・タブ切替時の強制は
  //   使わない（＝重いクローンの頻度を最小化）。新着はテール（常時永続）が表示を担うので
  //   データも鮮度も守られる。
  if (mainCount >= BIG_MAIN_THRESHOLD) {
    // 分割保存(appendOnlyMain)の畳み込みは末尾の1チャンクを書くだけで、記録の総数に比例しない。
    //   逆にテールは新着のたびに全行を書き直すので、溜めるほど重い(1,500行まで溜めると1回で約50万字の知らせ)。
    if (opts.appendOnlyMain === true) return tailLength >= TAIL_COMPACT_COUNT;
    // 全件を1つの鍵に書く古い形では畳み込みコストが支配的なので、欠落行があっても BIG しきい値を維持する
    //   （表示カウントは元々近似で、頻繁な畳み込みのフリーズリスクを優先回避）。
    return tailLength >= TAIL_COMPACT_COUNT_BIG;
  }
  // v0.1.998: commentNo 欠落行が tail にあるときは、表示カウントの一時二重を最小化するため
  //   早めに畳み込む（loneDedupe で正される）。巨大メインでない＝クローンは安いので、
  //   欠落行が溜まり始めた段階（COMMENT_NO_LESS_COMPACT_MIN 件以上）で畳み込む。
  const noLess = Math.max(0, Number(opts.commentNoLessInTail) || 0);
  if (noLess >= COMMENT_NO_LESS_COMPACT_MIN) return true;
  // 小〜中規模: 従来どおり（クローンが安いので頻繁でも問題ない）。
  // タブ非表示／離脱時はテールが空でなければ畳み込んでおく（次回読み込みで取りこぼさない）。
  if (opts.hidden === true) return true;
  if (tailLength >= TAIL_COMPACT_COUNT) return true;
  const since = Math.max(0, Number(opts.sinceLastCompactMs) || 0);
  if (since >= TAIL_COMPACT_INTERVAL_MS) return true;
  return false;
}
