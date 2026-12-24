/**
 * ndgrViewBasePick — 過去ログ一括取得(backfill)が使う NDGR view base の選び方(純関数・v0.1.1560)。
 *
 * 背景(2026-10-05 実測・lv342383970 タイムシフト):
 *   タイムシフトではプレイヤーが NDGR view を【2 本】同時に開く。片方(BBwT4…)は entry に
 *   backward URI があるのに backward 本文が常に 0 byte・snapshot 404(＝本文ゼロの stream)。
 *   もう片方(BBwq81…)は backward 46〜83KB で本文が取れる。page-intercept の observeNdgrViewUri は
 *   「最後に観測した view」を採用する(v0.1.762: 生放送の token ローテーション対策)ため、
 *   ~24 秒ごとに交互に観測される 2 本のうち空の方を掴むと、backfill は rows:0 のまま 10 回
 *   再シード→60 秒ウォッチドッグで stalled(ユーザー画面「stalled・残り 10,615 件」)。
 *   一過性リトライは同じ view base でやり直すので永久に 0 件だった。
 *
 * 方針(仕様 docs/handoff/timeshift-sidepanel-symptoms-SPEC.md §2 Q1・(B)):
 *   - page-intercept は観測した view base を「最新順・重複なし・上限 N」で属性に出す(既存の
 *     「最新 1 本」属性は意味を変えない)。
 *   - content 側は候補配列から「この liveId でまだ死亡判定されていない最初の候補」を選ぶ。
 *   - 死亡判定は「本文を一度も取れずに終わった巡回」(rows=0 かつ seg=0 かつ stopReason が
 *     stalled / backward_exhausted / no_entry)だけ。rate_limited / aborted / visibility_paused 等は
 *     view のせいではないので殺さない。
 *   - 全候補が死亡なら先頭(最新)に戻す＝v0.1.762 の「最新が生きている」仮定を床にする。
 *     新しい token は死亡集合に無いので自動的に最優先になる(生放送のローテーションを壊さない)。
 */

import { isBroadcastId } from './broadcastUrl.js';

/** 属性に出す観測 view base の上限(最新順)。タイムシフトは 2 本、生放送のローテーションで +α。 */
export const NDGR_VIEW_BASE_RECENT_MAX = 4;

/**
 * ほかに試していない view があるとき、コメントの無い区切りが何回続いたら次の view へ移るか。
 * 空の view でも本文(コメント以外)は届き、全部探すと1回に2分半かかる(#1706・国会中継とNHK実況で実測)。
 */
export const NDGR_VIEW_BASE_TRY_EMPTY_MAX = 6;

/** 「本文を一度も取れなかった」巡回の停止理由。これ以外は view のせいにしない。 */
export const NDGR_VIEW_BASE_DEAD_STOP_REASONS = Object.freeze(['stalled', 'backward_exhausted', 'no_entry']);

/**
 * @param {unknown} v
 * @returns {string}
 */
function cleanBase(v) {
  const s = String(v == null ? '' : v).trim();
  return /^https?:\/\//.test(s) ? s : '';
}

/**
 * 観測した view base を先頭に積む(重複は先頭へ移動・上限超は末尾を落とす)。入力は変更せず新配列を返す。
 * @param {readonly unknown[] | null | undefined} recent
 * @param {unknown} base
 * @param {number} [max]
 * @returns {string[]}
 */
export function pushRecentNdgrViewBase(recent, base, max = NDGR_VIEW_BASE_RECENT_MAX) {
  const prev = Array.isArray(recent) ? recent.map(cleanBase).filter(Boolean) : [];
  const b = cleanBase(base);
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : NDGR_VIEW_BASE_RECENT_MAX;
  if (!b) return prev.slice(0, limit);
  const out = [b];
  for (const p of prev) {
    if (p !== b && !out.includes(p)) out.push(p);
  }
  return out.slice(0, limit);
}

/**
 * 属性文字列(JSON 配列)を候補配列に戻す。`latest`(既存の最新 1 本属性)を必ず先頭に置く。
 * 壊れた JSON・非文字列・http(s) 以外は捨てる。
 * @param {unknown} recentAttr
 * @param {unknown} latestAttr
 * @returns {string[]}
 */
export function parseNdgrViewBaseCandidates(recentAttr, latestAttr) {
  /** @type {string[]} */
  let recent = [];
  try {
    const parsed = typeof recentAttr === 'string' && recentAttr ? JSON.parse(recentAttr) : null;
    if (Array.isArray(parsed)) recent = parsed.map(cleanBase).filter(Boolean);
  } catch {
    recent = [];
  }
  const latest = cleanBase(latestAttr);
  /** @type {string[]} */
  const out = [];
  if (latest) out.push(latest);
  for (const r of recent) {
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

/**
 * 使う view base を選ぶ。`reason` は診断用(nls_backfill_progress_v1.viewPick に出る)。
 *   - 候補なし → base '' / none
 *   - 先頭が dead でない → 先頭 / latest(v0.1.762 の最新優先を維持)
 *   - 先頭が dead → 最初の非 dead 候補 / skip_dead(タイムシフト 2 本 view の根治点)
 *   - 全部 dead → 先頭 / all_dead(最新を床にする・今日と同じ失敗形で有界)
 * @param {readonly unknown[] | null | undefined} candidates
 * @param {ReadonlySet<string> | null | undefined} deadBases
 * @returns {{ base: string, reason: 'none' | 'latest' | 'skip_dead' | 'all_dead' }}
 */
export function pickNdgrViewBase(candidates, deadBases) {
  const list = Array.isArray(candidates) ? candidates.map(cleanBase).filter(Boolean) : [];
  if (!list.length) return { base: '', reason: 'none' };
  const dead = deadBases instanceof Set ? deadBases : new Set();
  if (!dead.has(list[0])) return { base: list[0], reason: 'latest' };
  for (const b of list) {
    if (!dead.has(b)) return { base: b, reason: 'skip_dead' };
  }
  return { base: list[0], reason: 'all_dead' };
}

/**
 * コメントが1件も無いまま何回まで探してよいか。まだ試していない view がほかにあれば短く、無ければ
 * undefined(巡回側の既定)。静かな番組では本物の view も短い回数で見切るので、全部の view を
 * 見切ったあと(`triedAll`)は既定の回数で探し直す。
 * @param {readonly unknown[] | null | undefined} candidates
 * @param {ReadonlySet<string> | null | undefined} deadBases
 * @param {string} base 今回使う view
 * @param {boolean} triedAll この配信で全部の view を一度見切ったか
 * @returns {number | undefined}
 */
export function emptyRetryMaxForViewBase(candidates, deadBases, base, triedAll) {
  if (triedAll) return undefined;
  const list = Array.isArray(candidates) ? candidates.map(cleanBase).filter(Boolean) : [];
  const hasOther = list.some((b) => b !== base && !deadBases?.has(b));
  return hasOther ? NDGR_VIEW_BASE_TRY_EMPTY_MAX : undefined;
}

/**
 * この巡回結果で、使った view base を死亡扱いにしてよいか。
 * true: rows=0 かつ seg=0(コメントの入った区画を一度も受け取っていない)かつ stopReason が
 *   stalled / backward_exhausted / no_entry のいずれか。
 * false: 本文が 1 件でも取れた(rows>0 / seg>0)、または view のせいでない停止
 *   (rate_limited / aborted / visibility_paused / no_view_base / cap_* / reached_start / no_progress 等)。
 * @param {{ stopReason?: unknown, rows?: unknown, seg?: unknown } | null | undefined} p
 * @returns {boolean}
 */
export function shouldMarkNdgrViewBaseDead(p) {
  const rows = Number(p?.rows) || 0;
  const seg = Number(p?.seg) || 0;
  if (rows > 0 || seg > 0) return false;
  const reason = String(p?.stopReason || '').trim();
  return NDGR_VIEW_BASE_DEAD_STOP_REASONS.includes(/** @type {any} */ (reason));
}

/**
 * 観測した view base は、観測したときのページの番組(放送 ID)のもの。同じタブのまま別の番組のページへ移ったら
 * (ページの中のリンク・「次の放送」・戻る/進む = SPA の移動)、前の番組の view base は捨てる。
 * view base の URL(…/api/view/v4/<token>)には番組 ID が入っていないので、残すと過去ログの取り込みが
 * 前の番組の入口を今の番組のものとして掘り、前の番組のコメントを今の番組の記録に書く。
 * 放送 ID が分からない(about:blank の枠など)ときは捨てない。
 * @param {unknown} heldLiveId 持っている view base を観測したページの放送 ID('' = まだ無い)
 * @param {unknown} pageLiveId 今のページの放送 ID(lv… / ch…)
 * @returns {{ liveId: string, drop: boolean }} liveId: これから持つ放送 ID / drop: 持っている view base を捨てるか
 */
export function ndgrViewBaseOwnerOnPage(heldLiveId, pageLiveId) {
  const held = String(heldLiveId ?? '').trim().toLowerCase();
  const page = String(pageLiveId ?? '').trim().toLowerCase();
  if (!page) return { liveId: held, drop: false };
  return { liveId: page, drop: !!held && held !== page };
}

/**
 * NDGR の通信(コメントの流れ・過去ログの束)は、通信を始めたときのページの番組のもの。同じタブのまま別の番組へ
 * 移ったあとに届いた残りは、今の番組のコメントではない(ndgrViewBaseOwnerOnPage と同じ決め方)。
 * page-intercept が content へ送る行には番組が付かず、content-entry.js は受け取ったときの番組を焼き込むので、
 * 残りを送ると前の番組のコメントが今の番組の記録に入る。どちらかの番組が分からないときは今までどおり送る。
 * @param {unknown} fetchLiveId 通信を始めたときのページの放送 ID('' = 分からない)
 * @param {unknown} pageLiveId 今のページの放送 ID
 * @returns {boolean} true: 前の番組の通信の残りなので送らない
 */
export function ndgrFetchIsOfOtherProgram(fetchLiveId, pageLiveId) {
  return ndgrViewBaseOwnerOnPage(fetchLiveId, pageLiveId).drop;
}

/** content → page-intercept: ch のタブで同じ URL のまま次の番組(枠)へ替わった知らせ。 */
export const NLS_CH_PROGRAM_SWITCH = 'NLS_CH_PROGRAM_SWITCH';

/**
 * チャンネル放送(watch/ch…)のタブは、次の枠が始まっても URL が替わらないので、page-intercept は URL では番組の
 * 替わり目が分からない(前の番組の view の入口・通信の残りが次の番組の記録に入る)。番組が替わったと分かるのは
 * content の見回り(src/lib/chStorageLiveId.js の program_change)だけなので、content がこの知らせで今の番組を渡す。
 * @param {unknown} ch タブの URL の ch…
 * @param {unknown} liveId 替わった先の番組(lv…)
 * @param {unknown} token page-intercept の token(src/lib/nlsInterceptAuth.js)
 * @returns {{ type: string, ch: string, liveId: string, _token: string }}
 */
export function chProgramSwitchMessage(ch, liveId, token) {
  return {
    type: NLS_CH_PROGRAM_SWITCH,
    ch: String(ch ?? '').trim().toLowerCase(),
    liveId: String(liveId ?? '').trim().toLowerCase(),
    _token: String(token ?? '')
  };
}

/**
 * page-intercept が受けた知らせを読む。token が合わない・形が違うものは null(ほかのスクリプトの偽の知らせを弾く)。
 * @param {unknown} data
 * @param {string} token
 * @returns {{ ch: string, lv: string } | null}
 */
export function readChProgramSwitch(data, token) {
  const d = /** @type {{ type?: unknown, ch?: unknown, liveId?: unknown, _token?: unknown } | null} */ (
    data && typeof data === 'object' ? data : null
  );
  if (!d || d.type !== NLS_CH_PROGRAM_SWITCH || !token || d._token !== token) return null;
  const ch = String(d.ch ?? '').trim().toLowerCase();
  const lv = String(d.liveId ?? '').trim().toLowerCase();
  // ch: タブの URL の ch… / lv: 番組(放送 ID で ch… でないもの)。決め方は src/lib/chStorageLiveId.js と同じ
  return isBroadcastId(ch) && ch.startsWith('ch') && isBroadcastId(lv) && !lv.startsWith('ch') ? { ch, lv } : null;
}

/**
 * 今のページの番組。ch のタブで content から番組が替わったと知らされていれば、その URL のままの間は知らされた番組
 * (content が書いている保存 ID と同じ: src/lib/chStorageLiveId.js の storageIdForUrlId)。それ以外は URL の番組。
 * @param {string | null} urlLiveId URL の放送 ID
 * @param {{ ch: string, lv: string } | null} chProgram content から知らされた番組
 * @returns {string | null}
 */
export function pageLiveIdWithChProgram(urlLiveId, chProgram) {
  return chProgram && urlLiveId === chProgram.ch ? chProgram.lv : urlLiveId;
}
