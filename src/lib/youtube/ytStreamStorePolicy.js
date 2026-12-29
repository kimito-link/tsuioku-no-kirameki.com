// ytStreamStorePolicy.js — YouTube Live 配信コメントの保存要約・IndexedDB レコード正規化・差分更新状態計算（純関数）
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）

import { assignYtCommentLane } from './ytLaneAssign.js';
import { ytHandleLivePath } from './ytPageMeta.js';
import { normalizePlatformStats } from '../platform/platformStats.js';
import { appendFollowerSample } from '../platform/followerCountSample.js';
import { ytEmoteUrl } from '../platform/streamEmotes.js';
import {
  createYtSupportRankingAccumulator,
  applyYtSupportRankingDelta,
} from './ytSupportRanking.js';

/** サイドパネルの各レーンに表示する最新コメントの上限件数（保存自体は全件） */
export const YT_SIDE_PANEL_DISPLAY_LIMIT = 150;

/**
 * videoId と commentId から IndexedDB 保存用の複合主キーを生成する。
 * @param {string} videoId
 * @param {string} commentId
 * @returns {string}
 */
export function buildYtCommentPrimaryKey(videoId, commentId) {
  const v = String(videoId || '').trim();
  const c = String(commentId || '').trim();
  if (!v || !c) return '';
  return `${v}::${c}`;
}

/**
 * `chrome.storage.local` に置く配信一覧の軽量な要約オブジェクトを生成・更新する。
 * コメント配列（`items`）は IndexedDB に全件保存するため、ここには一切含めない。
 *
 * @param {any} existing
 * @param {{
 *   videoId: string,
 *   title?: string,
 *   broadcasterName?: string,
 *   broadcasterChannelId?: string,
 *   broadcasterHandle?: string,
 *   broadcasterIconUrl?: string,
 *   concurrentViewers?: number | null,
 *   slotViewCount?: number | null,
 *   slotCommentCount?: number | null,
 *   slotHypeCount?: number | null,
 *   slotHypeRank?: number | null,
 *   relatedLiveCount?: number | null,
 *   slotLikeCount?: number | null,
 *   viewersRead?: boolean,
 *   sourceUrl?: string,
 *   chatFilterLabel?: string,
 *   itemCount?: number,
 *   startedAt?: number | null,
 *   startedAtApprox?: boolean,
 *   endedAt?: number | null,
 *   platformStats?: Record<string, any> | null,
 *   followerSample?: { at?: number, count?: number, rounded?: boolean, source?: string, noun?: string, raw?: string, force?: boolean } | null,
 *   isLive?: boolean | null,
 *   isLiveContent?: boolean | null,
 *   contentKind?: string,
 *   chatReplay?: boolean,
 * }} patch chatReplay: この動画のアーカイブのチャットを YouTube から読めた(取り込みだけが付ける)
 * @param {number} [nowMs]
 * @returns {{
 *   videoId: string,
 *   title: string,
 *   broadcasterName: string,
 *   broadcasterChannelId: string,
 *   broadcasterHandle: string,
 *   broadcasterIconUrl: string,
 *   concurrentViewers: number | null,
 *   peakConcurrentViewers: number | null,
 *   chatFilterLabel: string,
 *   itemCount: number,
 *   startedAt: number | null,
 *   platformStats?: Record<string, any>,
 *   createdAt: number,
 *   updatedAt: number
 * }}
 */
export function mergeYtStreamSummary(existing, patch, nowMs = Date.now()) {
  const prev = existing && typeof existing === 'object' ? existing : {};
  const videoId = String(patch?.videoId || prev.videoId || '').trim();
  const title = String(patch?.title || prev.title || '').trim();
  const broadcasterName = String(patch?.broadcasterName || prev.broadcasterName || '').trim();
  const broadcasterChannelId = String(
    patch?.broadcasterChannelId || prev.broadcasterChannelId || '',
  ).trim();
  // チャンネルの @名前(UC… の ID がページに無い配信もある・2026-11-03 実機: ホロライブ)
  const broadcasterHandle = String(patch?.broadcasterHandle || prev.broadcasterHandle || '').trim();
  const broadcasterIconUrl = String(
    patch?.broadcasterIconUrl || prev.broadcasterIconUrl || '',
  ).trim();
  // 50,000,000 を超える数は読み違い(2026-11-03 実機で桁が連なった数が入った)。古い記録に残っていても捨てる。
  const plausible = (/** @type {unknown} */ v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 50_000_000;
  const officialVideo = patch?.isLive === false && patch?.isLiveContent === false;
  const notLiveNow = patch?.isLive === false || officialVideo || patch?.contentKind === 'video';
  const gotCount = plausible(patch?.concurrentViewers);
  let concurrentViewers = notLiveNow
    ? null
    : gotCount
      ? Math.floor(/** @type {number} */ (patch.concurrentViewers))
      : plausible(prev.concurrentViewers)
        ? Math.floor(prev.concurrentViewers)
        : null;
  // 読めた時刻は、数が取れたときだけ進める。コメント件数だけの更新では古くしない。
  // viewersRead:false は「今の読みは失敗」。前の数は残し、画面は「N分前」と出す。
  // 一度も数が取れていない状態で連続して失敗したときは viewersUnavailable を立て、「読み込み中」で固めない。
  const readFailed = patch?.viewersRead === false && !gotCount;
  let viewersReadAt =
    typeof prev.viewersReadAt === 'number' && Number.isFinite(prev.viewersReadAt) && prev.viewersReadAt > 0
      ? Math.floor(prev.viewersReadAt)
      : 0;
  let viewersStale = prev.viewersStale === true && concurrentViewers !== null;
  let viewersReadMisses =
    typeof prev.viewersReadMisses === 'number' && Number.isFinite(prev.viewersReadMisses) && prev.viewersReadMisses > 0
      ? Math.floor(prev.viewersReadMisses)
      : 0;
  let viewersUnavailable = prev.viewersUnavailable === true && concurrentViewers === null && !notLiveNow;
  if (gotCount) {
    viewersReadAt = nowMs;
    viewersStale = false;
    viewersReadMisses = 0;
    viewersUnavailable = false;
  } else if (notLiveNow) {
    viewersReadMisses = 0;
    viewersUnavailable = false;
  } else if (readFailed && concurrentViewers !== null) {
    viewersStale = true;
    viewersReadMisses = 0;
    viewersUnavailable = false;
  } else if (readFailed && concurrentViewers === null) {
    viewersReadMisses += 1;
    if (viewersReadMisses >= 2) viewersUnavailable = true;
  }
  const sourceUrl = ytHandleLivePath(patch?.sourceUrl)
    ? `https://www.youtube.com${ytHandleLivePath(patch.sourceUrl)}`
    : ytHandleLivePath(prev.sourceUrl)
      ? `https://www.youtube.com${ytHandleLivePath(prev.sourceUrl)}`
      : '';
  const prevPeak = plausible(prev.peakConcurrentViewers) ? Math.floor(prev.peakConcurrentViewers) : null;
  const peakConcurrentViewers =
    concurrentViewers === null ? prevPeak : Math.max(prevPeak ?? 0, concurrentViewers);
  // ABEMA の番組詳細の視聴数（同時接続ではない）。無い配信の要約には欄を足さない。
  // 0 は「まだ読めていない」。視聴数 0 として残さない(2026-11-11 PC: 0 のまま残って「材料待ち」)。
  // v0.1.2265: 再生数(視聴数)は同時接続の上限(5,000万)では切らない。5,000万回を超える動画・アーカイブ(6億回のアーカイブ)で
  //   会場の帯の「再生」が出なかった。再生数は整数で 1,000億回まで(それより大きい数は読み違い)
  const viewOk = (/** @type {unknown} */ v) =>
    typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 100_000_000_000;
  const slotViewCount = viewOk(patch?.slotViewCount)
    ? Math.floor(/** @type {number} */ (patch.slotViewCount))
    : viewOk(prev.slotViewCount)
      ? Math.floor(prev.slotViewCount)
      : null;
  // ページに出ているコメント数（ABEMA の下のバー）。記録の件数とは別。無い配信の要約には欄を足さない。
  const slotCommentCount = plausible(patch?.slotCommentCount)
    ? Math.floor(/** @type {number} */ (patch.slotCommentCount))
    : plausible(prev.slotCommentCount)
      ? Math.floor(prev.slotCommentCount)
      : null;
  const chatFilterLabel = String(patch?.chatFilterLabel || prev.chatFilterLabel || '').trim();
  const itemCount =
    typeof patch?.itemCount === 'number' && Number.isFinite(patch.itemCount) && patch.itemCount >= 0
      ? Math.floor(patch.itemCount)
      : typeof prev.itemCount === 'number' && Number.isFinite(prev.itemCount)
        ? Math.floor(prev.itemCount)
        : 0;

  // 配信が本当に始まった時刻(ページの「ライブ配信開始日」・ms)。分からなければ前の値のまま。
  const okTime = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  // 目安(「3 時間前にライブ配信開始」から出した値・startedAtApprox)は本当の開始より必ず後か同じなので、
  //   前の値より早いときだけ使う(見るたびに後ろへずれないように)。正確な値はいつでも上書きする。
  const approx = patch?.startedAtApprox === true;
  let startedAt = okTime(prev.startedAt) ? Math.floor(prev.startedAt) : null;
  let startedAtApprox = prev.startedAtApprox === true;
  if (okTime(patch?.startedAt)) {
    const v = Math.floor(/** @type {number} */ (patch.startedAt));
    if (!approx) {
      startedAt = v;
      startedAtApprox = false;
    } else if (startedAt === null || v < startedAt) {
      startedAt = v;
      startedAtApprox = true;
    }
  }

  // 配信が終わった時刻(視聴ページの endTimestamp)。一度分かったら残す。
  const endedAt = okTime(patch?.endedAt)
    ? Math.floor(/** @type {number} */ (patch.endedAt))
    : okTime(prev.endedAt)
      ? Math.floor(prev.endedAt)
      : null;

  // そのサービス特有の公式の数字(SHOWROOM のイベント順位など・src/lib/platform/platformStats.js)。
  //   入口が platformStats を付けて来たらそれに置き換える(null = イベントが終わった等で、もう無い)。付けて来なければ前のまま。
  const hasStatsPatch = !!patch && Object.prototype.hasOwnProperty.call(patch, 'platformStats') && patch.platformStats !== undefined;
  const platformStats = hasStatsPatch ? normalizePlatformStats(patch.platformStats) : normalizePlatformStats(prev.platformStats);

  const createdAt =
    typeof prev.createdAt === 'number' && Number.isFinite(prev.createdAt) && prev.createdAt > 0
      ? prev.createdAt
      : nowMs;

  // ページがすでに出しているフォロワー数。空のときは欄を足さない（要約全体の一致テストを崩さない）。
  //   終わった時刻が分かった配信では、アーカイブをあとで見た日の人数を足さない(増えた人数がその配信のものでなくなる)。
  const followerSamples = appendFollowerSample(prev.followerSamples, patch?.followerSample, nowMs, { endedAtMs: endedAt });

  const kindOf = (/** @type {unknown} */ v) => {
    const k = String(v || '').trim();
    return k === 'video' || k === 'live' || k === 'live_replay' ? k : '';
  };
  const patchKind = kindOf(patch?.contentKind);
  const prevKind = kindOf(prev.contentKind);
  // 配信・アーカイブと分かったあとに、通常動画へ落とさない（開始直後の取り違え防止）。
  // ただし公式が isLive/isLiveContent とも false なら、取り違えた live を通常動画へ直す。
  let contentKind =
    officialVideo
      ? 'video'
      : patch?.isLive === false && patch?.isLiveContent === true
        ? 'live_replay'
        : patchKind === 'live' || patchKind === 'live_replay'
          ? patchKind
          : prevKind === 'live' || prevKind === 'live_replay'
            ? prevKind
            : patchKind || prevKind;
  if (officialVideo) contentKind = 'video';
  // 2026-12-29(会社PC・録画 11,126 件の記録がレポートで 40 件): 配信かどうかの印が読めない回があり、アーカイブが 'video' のまま残った。
  //   'video' の読み口は記録したチャットを使わない。この動画のリプレイのチャットを読めたことが、アーカイブである証拠になる。
  const chatReplay = patch?.chatReplay === true || prev.chatReplay === true;
  if (chatReplay && contentKind === 'video') contentKind = 'live_replay';
  // 2026-12-07(りんく「Tell Your World」ミックス・0.1.2396): 前に一度「live」と保存された通常動画が、ずっと live のままだった
  //   (横の欄が同時視聴者数=再生数・経過 120時間・記録 0)。ページが今「動画(再生数あり)」と言い、配信中の印も無く、
  //   その live でチャットを1件も記録していなければ、前の live は取り違え。動画へ戻し、取り違えた開始時刻と最大同時視聴者数も捨てる。
  //   本物の配信は isLive=true が付き、チャットを記録している(itemCount>0)ので、この行に当たらない。
  //   2026-12-07 追記(確認表の「古い記録」の列で見つけた): 公式が「配信ではない」と言う知らせ(officialVideo)と、
  //   種類の付かない知らせ(再生数だけ)では上の行に当たらず、経過 120時間と最大同時視聴者数が残っていた。
  //   再生数はページが動画・アーカイブのときだけ送る(content-chat-entry)ので、配信中の印が無ければ同じく取り違えとして扱う。
  const phantomLive = prevKind === 'live' && patch?.isLive !== true && itemCount === 0
    && (officialVideo || ((patchKind === 'video' || patchKind === '') && viewOk(patch?.slotViewCount)));
  if (phantomLive) {
    contentKind = 'video';
    startedAt = null;
    startedAtApprox = false;
  }
  if (contentKind === 'video' || contentKind === 'live_replay' || patch?.isLive === false) {
    concurrentViewers = null;
  }
  if (slotViewCount != null && concurrentViewers === slotViewCount) {
    concurrentViewers = null;
    if (patch?.isLive !== true && patchKind !== 'live') contentKind = officialVideo || patch?.isLiveContent === true ? (patch?.isLiveContent === true ? 'live_replay' : 'video') : 'video';
    if (chatReplay && contentKind === 'video') contentKind = 'live_replay';
  }

  const slotHypeCount =
    typeof patch?.slotHypeCount === 'number' && Number.isFinite(patch.slotHypeCount) && patch.slotHypeCount >= 0
      ? Math.floor(patch.slotHypeCount)
      : typeof prev.slotHypeCount === 'number' && Number.isFinite(prev.slotHypeCount) && prev.slotHypeCount >= 0
        ? Math.floor(prev.slotHypeCount)
        : undefined;
  // v0.1.2375: 公式のハイプ ランク(1 以上)。読めなかった回は前の値のまま(ハイプ ポイントと同じ扱い)
  const slotHypeRank =
    typeof patch?.slotHypeRank === 'number' && Number.isFinite(patch.slotHypeRank) && patch.slotHypeRank >= 1
      ? Math.floor(patch.slotHypeRank)
      : typeof prev.slotHypeRank === 'number' && Number.isFinite(prev.slotHypeRank) && prev.slotHypeRank >= 1
        ? Math.floor(prev.slotHypeRank)
        : undefined;
  const relatedLiveCount =
    typeof patch?.relatedLiveCount === 'number' && Number.isFinite(patch.relatedLiveCount) && patch.relatedLiveCount >= 0
      ? (Math.floor(patch.relatedLiveCount) > 0 ? Math.floor(patch.relatedLiveCount) : undefined)
      : typeof prev.relatedLiveCount === 'number' && Number.isFinite(prev.relatedLiveCount) && prev.relatedLiveCount > 0
        ? Math.floor(prev.relatedLiveCount)
        : undefined;
  const slotLikeCount =
    typeof patch?.slotLikeCount === 'number' && Number.isFinite(patch.slotLikeCount) && patch.slotLikeCount >= 0
      ? Math.floor(patch.slotLikeCount)
      : typeof prev.slotLikeCount === 'number' && Number.isFinite(prev.slotLikeCount) && prev.slotLikeCount >= 0
        ? Math.floor(prev.slotLikeCount)
        : null;

  return {
    videoId,
    title,
    broadcasterName,
    broadcasterChannelId,
    broadcasterHandle,
    broadcasterIconUrl,
    concurrentViewers,
    ...(viewersReadAt ? { viewersReadAt } : {}),
    ...(viewersStale ? { viewersStale: true } : {}),
    ...(viewersReadMisses > 0 ? { viewersReadMisses } : {}),
    ...(viewersUnavailable ? { viewersUnavailable: true } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    peakConcurrentViewers: phantomLive ? null : peakConcurrentViewers,
    ...(slotViewCount != null ? { slotViewCount } : {}),
    ...(slotCommentCount != null ? { slotCommentCount } : {}),
    ...(slotHypeCount != null ? { slotHypeCount } : {}),
    ...(slotHypeRank != null ? { slotHypeRank } : {}),
    ...(relatedLiveCount != null ? { relatedLiveCount } : {}),
    ...(slotLikeCount != null ? { slotLikeCount } : {}),
    ...(platformStats ? { platformStats } : {}),
    chatFilterLabel,
    itemCount,
    startedAt,
    ...(startedAtApprox ? { startedAtApprox: true } : {}),
    ...(endedAt ? { endedAt } : {}),
    ...(followerSamples.length ? { followerSamples } : {}),
    ...(contentKind ? { contentKind } : {}),
    ...(chatReplay ? { chatReplay: true } : {}),
    createdAt,
    updatedAt: nowMs,
  };
}


/**
 * 受信したコメント配列を、間引き（上限カット）なしで IndexedDB 保存用レコード配列へ正規化する。
 * 同一バッチ内の重複 `id` は排除する。
 *
 * @param {string} videoId
 * @param {any[]} incomingItems
 * @param {number} [nowMs]
 * @param {{ keepEmotes?: boolean }} [opts] keepEmotes: 会場へ先に届ける行だけ絵文字の画像を残す。保存には残さない(Twitch・Kick は名前と絵の一覧を別に覚える)。
 *   YouTube だけは保存にも残す。メンバー限定の名前(_kusa)は別のチャンネルにもあり、一覧にすると違う絵になる。
 * @returns {any[]}
 */
export function prepareYtCommentsForIdb(videoId, incomingItems, nowMs = Date.now(), opts = {}) {
  const vid = String(videoId || '').trim();
  if (!vid || !Array.isArray(incomingItems) || incomingItems.length === 0) {
    return [];
  }

  const keepEmotes = opts?.keepEmotes === true;
  /** @type {Set<string>} */
  const seenPks = new Set();
  /** @type {any[]} */
  const records = [];

  for (let i = 0; i < incomingItems.length; i += 1) {
    const item = incomingItems[i];
    if (!item || typeof item !== 'object') continue;
    const commentId = String(item.id || '').trim();
    const pk = buildYtCommentPrimaryKey(vid, commentId);
    if (!pk || seenPks.has(pk)) continue;
    seenPks.add(pk);

    const { emotes, ...withoutEmotes } = item;
    const body = Array.isArray(emotes) && emotes.length && (keepEmotes || ytEmoteUrl(emotes[0]?.url)) ? { ...withoutEmotes, emotes } : withoutEmotes;
    records.push({
      ...body,
      id: commentId,
      videoId: vid,
      pk,
      recordedAt:
        typeof item.recordedAt === 'number' && Number.isFinite(item.recordedAt)
          ? item.recordedAt
          : nowMs + i * 0.001,
    });
  }

  return records;
}

/**
 * 1つの配信について全件保存されたコメント配列から、サイドパネル表示用に
 * 新しい順（降順）で最大 `limit` 件を取り出す（元の配列は変更しない）。
 *
 * @param {any[]} items
 * @param {number} [limit]
 * @returns {any[]}
 */
export function selectYtNewestCommentsForDisplay(items, limit = YT_SIDE_PANEL_DISPLAY_LIMIT) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const maxCount =
    typeof limit === 'number' && Number.isFinite(limit) && limit > 0
      ? Math.floor(limit)
      : YT_SIDE_PANEL_DISPLAY_LIMIT;
  const startIdx = Math.max(0, items.length - maxCount);
  return items.slice(startIdx).reverse();
}

/**
 * サイドパネルの差分描画状態を初期化する（1配信ごと）。
 *
 * @param {string} videoId
 * @param {{ broadcasterChannelId?: string, displayLimit?: number }} [opts]
 */
export function createYtStreamIncrementalState(videoId, opts = {}) {
  const displayLimit =
    typeof opts.displayLimit === 'number' && opts.displayLimit > 0
      ? Math.floor(opts.displayLimit)
      : YT_SIDE_PANEL_DISPLAY_LIMIT;
  return {
    videoId: String(videoId || '').trim(),
    broadcasterChannelId: String(opts.broadcasterChannelId || '').trim(),
    displayLimit,
    totalCount: 0,
    firstRecordedAt: 0,
    lastRecordedAt: 0,
    /** @type {Set<string>} */
    seenPks: new Set(),
    laneCounts: {
      rinku: 0,
      konta: 0,
      tanunee: 0,
    },
    /** @type {{ rinku: any[], konta: any[], tanunee: any[] }} */
    laneDisplay: {
      rinku: [],
      konta: [],
      tanunee: [],
    },
    rankingAcc: createYtSupportRankingAccumulator(),
  };
}

/**
 * 差分描画状態に新着コメント配列（`incomingItems`）を適用する。
 * - `seenPks` で既読レコードをスキップするため、IndexedDB の境界クエリ（`recordedAt >= cursor`）の結果をそのまま渡せる。
 * - 応援者ランキングは `applyYtSupportRankingDelta` で新着分だけを O(ΔN) 更新する。
 * - 各レーンには新着分（`addedByLane`）だけを返し、表示スライス（`laneDisplay`）は最新 `displayLimit` 件に保つ。
 *
 * @param {ReturnType<typeof createYtStreamIncrementalState>} state
 * @param {any[]} incomingItems
 * @param {{ broadcasterChannelId?: string }} [opts]
 */
export function applyYtStreamIncrementalItems(state, incomingItems, opts = {}) {
  if (opts.broadcasterChannelId) {
    state.broadcasterChannelId = String(opts.broadcasterChannelId).trim();
  }

  /** @type {{ rinku: any[], konta: any[], tanunee: any[] }} */
  const addedByLane = {
    rinku: [],
    konta: [],
    tanunee: [],
  };

  if (!Array.isArray(incomingItems) || incomingItems.length === 0) {
    return {
      addedCount: 0,
      addedByLane,
      rankingChanged: false,
      supporterSetChanged: false,
      ranking: state.rankingAcc.snapshot,
      laneCounts: state.laneCounts,
      laneDisplay: state.laneDisplay,
      totalCount: state.totalCount,
    };
  }

  /** @type {any[]} */
  const unseen = [];
  for (let i = 0; i < incomingItems.length; i += 1) {
    const item = incomingItems[i];
    if (!item || typeof item !== 'object') continue;
    const pk =
      String(item.pk || '').trim() ||
      buildYtCommentPrimaryKey(state.videoId || item.videoId, item.id);
    if (!pk || state.seenPks.has(pk)) continue;
    state.seenPks.add(pk);
    const recAt = Number(item.recordedAt || 0);
    if (Number.isFinite(recAt) && recAt > 0) {
      if (state.firstRecordedAt === 0 || recAt < state.firstRecordedAt) {
        state.firstRecordedAt = recAt;
      }
      if (recAt > state.lastRecordedAt) {
        state.lastRecordedAt = recAt;
      }
    }
    // フォロー通知は記録に残すが、コメントの件数・レーンには入れない。
    if (String(item.kind || '') === 'follow' || item.commentType === 'followNotice') continue;
    unseen.push(item);
  }

  if (unseen.length === 0) {
    return {
      addedCount: 0,
      addedByLane,
      rankingChanged: false,
      supporterSetChanged: false,
      ranking: state.rankingAcc.snapshot,
      laneCounts: state.laneCounts,
      laneDisplay: state.laneDisplay,
      totalCount: state.totalCount,
    };
  }

  state.totalCount += unseen.length;

  // 応援者ランキングを差分で更新（supporterChannelIds も最新化される）
  const rankRes = applyYtSupportRankingDelta(state.rankingAcc, unseen);

  // 新着コメントだけを3レーンに振り分け
  for (let i = 0; i < unseen.length; i += 1) {
    const item = unseen[i];
    const lane = assignYtCommentLane(item, {
      broadcasterChannelId: state.broadcasterChannelId,
      supporterChannelIds: state.rankingAcc.supporterChannelIds,
    });
    state.laneCounts[lane] += 1;
    addedByLane[lane].push(item);
  }

  // 各レーンの表示配列（降順＝新しい順）を更新し、displayLimit 件に抑える
  const limit = state.displayLimit || YT_SIDE_PANEL_DISPLAY_LIMIT;
  for (const lane of /** @type {const} */ (['rinku', 'konta', 'tanunee'])) {
    const added = addedByLane[lane];
    if (added.length === 0) continue;
    const addedNewestFirst = added.slice().reverse();
    if (addedNewestFirst.length >= limit) {
      state.laneDisplay[lane] = addedNewestFirst.slice(0, limit);
    } else {
      const merged = addedNewestFirst.concat(state.laneDisplay[lane]);
      if (merged.length > limit) {
        merged.length = limit;
      }
      state.laneDisplay[lane] = merged;
    }
  }

  return {
    addedCount: unseen.length,
    addedByLane,
    rankingChanged: rankRes.rankingChanged,
    supporterSetChanged: rankRes.supporterSetChanged,
    ranking: rankRes.snapshot,
    laneCounts: state.laneCounts,
    laneDisplay: state.laneDisplay,
    totalCount: state.totalCount,
  };
}
