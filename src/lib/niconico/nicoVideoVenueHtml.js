/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の通常動画カード(横の欄)に出す「動画会場」= 席+吹き出し+会場の空気の帯の HTML
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM 操作 / Observer / タイマー
 * 【書けるstorageキー】なし
 * 【正本宣言】席と空気の中身は videoVenueGrid.js(YouTube 動画の会場と同じ関数)。ここは HTML にするだけ
 *
 * v0.1.2280: ニコ動の視聴ページには会場(venueBar)が載っていない。YouTube の会場の入口(yt-venue-inline.js)を
 *   ニコ動に載せると、YouTube 版の保存の仕切り(ytMergedIsolation)が同じ世界のニコ動の入口の保存先まで変えてしまう。
 *   そこで、同じ席の作り(buildVideoVenueGridModel)・気持ちの色(commentEmotionHeatmap.js)・小さな1行(commentMetaLine.js)を
 *   横の欄のカードの中に出す。描いた席の数と色は計器(pageCaptureGauge.js)へ「出ている数」として渡す(作った数ではない)。
 */
import { buildVideoVenueGridModel, videoSeatEligibleAuthorCount, VIDEO_GRID_LEGEND } from '../videoVenueGrid.js';
import { EMOTION_COMPACT_CLASS, isGrayEmotionDisplay } from '../commentEmotionHeatmap.js';
import { resolveViewerBehaviorAvatarUrl } from '../viewerBehavior.js';
import { isSafeForeignProfileUrl } from '../personDisplayResolver.js';
import { COMMENT_TOPICS_CSS } from '../commentTopics.js';

/** 横の欄は狭いので、席は一度にこの数だけ描く。続きはボタンで同じ数ずつ足す(全員を一度に DOM にしない) */
export const NICO_VIDEO_VENUE_SEATS_SHOWN = 24;

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 席の人のアカウントの住所(v0.1.2308)。ニコニコは数字の id からユーザーページ、ほかは席が持つ https の住所を
 * personDisplayResolver の isSafeForeignProfileUrl で確かめてから使う(ライブの席と同じ決まり)。
 * @param {any} s @param {string} platform
 * @returns {string}
 */
function seatProfileHref(s, platform) {
  if (platform === 'niconico') {
    const uid = String(s?.userId || '').trim();
    return /^\d+$/.test(uid) ? `https://www.nicovideo.jp/user/${uid}` : '';
  }
  const url = String(s?.channelUrl || '').trim();
  return isSafeForeignProfileUrl(url, platform) ? url : '';
}

/**
 * v0.1.2376: 「続きを見る」の文字。HTML と、名簿が変わったときに文字だけ直す側(hydrateNicoVideoVenueMore.js)で同じ 1 つを使う
 * @param {number} hidden
 */
export function nicoVideoVenueMoreLabel(hidden) {
  return `▼ 続きを見る（あと ${Math.max(0, Math.floor(Number(hidden) || 0)).toLocaleString('ja-JP')} 人）`;
}

/**
 * 動画のボードから、横の欄に出す会場の形(描く席だけ)と、計器に渡す「出ている数」。
 * @param {any} board buildViewerBehaviorBoard の結果(contentKind:'video')
 * @param {{ maxShown?: number }} [opts]
 * @returns {{ seats: any[], seatCount: number, hiddenCount: number, mood: any, moodColors: string[], topicsHtml: string, sentiments: { positive: number, neutral: number, negative: number, summaryLabel: string, colors: string[] } } | null}
 */
export function buildNicoVideoVenue(board, opts = {}) {
  // v0.1.2308: 「ほか N 人」で切らない。描く席だけ作る(開いたときに全員を DOM にしない)。残りは hiddenCount
  const max = Math.max(1, Math.floor(Number(opts.maxShown) || NICO_VIDEO_VENUE_SEATS_SHOWN));
  const model = buildVideoVenueGridModel(board, { maxSeats: max });
  if (!model || !model.seatCount) return null;
  const seats = model.bands.flatMap((b) => b.seats);
  const eligible = videoSeatEligibleAuthorCount(board?.rows);
  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const s of seats) counts[s.sentiment] = (counts[s.sentiment] || 0) + 1;
  const colors = model.moodColors;
  return {
    seats,
    seatCount: seats.length,
    hiddenCount: Math.max(0, eligible - seats.length),
    mood: model.mood,
    moodColors: colors,
    topicsHtml: model.topicsHtml || '',
    sentiments: { ...counts, summaryLabel: String(model.mood?.summaryLabel || ''), colors },
  };
}

/**
 * v0.1.2294: YouTube の通常動画の横の欄も同じ席を出す(本文・気持ちの色)。顔の補い方だけサービスで変える。
 * @param {ReturnType<typeof buildNicoVideoVenue>} venue
 * @param {string} [platform] 顔の補い方(既定 niconico。YouTube は 'youtube')
 * @returns {string}
 */
export function nicoVideoVenueInnerHtml(venue, platform = 'niconico') {
  if (!venue || !venue.seats.length) return '';
  const strip = venue.moodColors.map((c) => `<span style="flex:1;min-width:0;background:${esc(c)}"></span>`).join('');
  const seatHtml = (/** @type {any} */ s) => {
    const avatar = resolveViewerBehaviorAvatarUrl(s.userId, s.avatarUrl, platform);
    const faceImg = avatar
      ? `<img class="nlsb-nvv__face" src="${esc(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="28" height="28">`
      : `<span class="nlsb-nvv__face nlsb-nvv__face--none" aria-hidden="true">${esc(String(s.name || '?').slice(0, 1))}</span>`;
    // v0.1.2308: ライブの席と同じく、顔と名前を押すとその人のアカウントを開く(サービスごとに安全な住所だけ)
    const href = seatProfileHref(s, platform);
    const face = href ? `<a class="nlsb-nvv__face-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(s.name || '')}">${faceImg}</a>` : faceImg;
    const nameHtml = href
      ? `<a class="nlsb-nvv__name" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(s.name || '名無しさん')}</a>`
      : `<span class="nlsb-nvv__name">${esc(s.name || '名無しさん')}</span>`;
    const meta = [s.timeLabel, s.recentMetas?.[0] || s.likeLabel].filter(Boolean).join(' ・ ');
    const ink = s.emotion.light ? '#3a2a10' : '#fff';
    const repliesList = Array.isArray(s.replies) ? s.replies : [];
    const replyTotal = Number(s.replyCount) > 0 ? Math.floor(Number(s.replyCount)) : repliesList.length;
    const repliesHtml = replyTotal > 0
      ? `<div class="nlsb-nvv__replies" aria-label="このコメントへの返信">` +
        `<span class="nlsb-nvv__replies-head">↳ 返信 ${esc(replyTotal.toLocaleString('ja-JP'))} 件</span>` +
        (repliesList.length
          ? `<ul class="nlsb-nvv__replies-list">` +
            repliesList.slice(0, 3).map((/** @type {any} */ r) =>
              `<li class="nlsb-nvv__reply">` +
              (r.kind === 'creator' ? `<span class="nlsb-nvv__reply-tag">投稿者</span>` : '') +
              `<span class="nlsb-nvv__reply-author">${esc(r.name || '視聴者')}</span>` +
              (r.text ? `<span class="nlsb-nvv__reply-text">${esc(r.text)}</span>` : '') +
              `</li>`
            ).join('') +
            (replyTotal > 3 ? `<li class="nlsb-nvv__reply nlsb-nvv__reply--more">ほか ${(replyTotal - 3).toLocaleString('ja-JP')} 件</li>` : '') +
            `</ul>`
          : '') +
        `</div>`
      : '';
    return (
      `<li class="nlsb-nvv__seat${isGrayEmotionDisplay(s.emotion) ? ` ${EMOTION_COMPACT_CLASS}` : ''}" data-emotion="${esc(s.emotion.kind)}" data-sentiment="${esc(s.sentiment)}">` +
      face +
      `<div class="nlsb-nvv__bubble" style="--tone:${esc(s.emotion.color)}">` +
      `<span class="nlsb-nvv__ico" style="background:${esc(s.emotion.color)};color:${ink}" title="${esc(s.emotion.label)}">${esc(s.emotion.icon)}</span>` +
      nameHtml +
      `<span class="nlsb-nvv__text">${esc(s.text)}</span>` +
      (meta ? `<span class="nlsb-nvv__meta">${esc(meta)}</span>` : '') +
      repliesHtml +
      `</div></li>`
    );
  };
  const seats = venue.seats.map(seatHtml).join('');
  // v0.1.2354: 会場と同じ「▼ 続きを見る（あと N 人）」。全部出したら同じ行で「すべて表示しました」(行は増やさない)
  const more = venue.hiddenCount > 0
    ? `<p class="nlsb-nvv__more"><button type="button" data-nl-nvv-more="1">${nicoVideoVenueMoreLabel(venue.hiddenCount)}</button></p>`
    : (venue.seats.length > 0 ? `<p class="nlsb-nvv__more nlsb-nvv__more--done">すべて表示しました</p>` : '');
  return (
    `<section class="nlsb-nvv" aria-label="動画の会場">` +
    `<div class="nlsb-nvv__mood"><div class="nlsb-nvv__strip" aria-hidden="true">${strip}</div>` +
    `<div class="nlsb-nvv__mood-label"><span>会場の空気（1席＝1目盛り）</span><span class="sub">${esc(venue.mood?.summaryLabel || '')}</span></div></div>` +
    `<ul class="nlsb-nvv__seats">${seats}</ul>` +
    more +
    `<p class="nlsb-nvv__legend">${esc(VIDEO_GRID_LEGEND)}</p>` +
    `</section>`
  );
}

/** 横の欄の CSS(popup.html に置く・クラス名だけ。ユーザーの文字は入れない) */
export const NICO_VIDEO_VENUE_CSS = `
.nlsb-nvv{margin:8px 0;padding:8px;border-radius:10px;background:#141d2a;color:#f4f1ea}
.nlsb-nvv__mood{display:flex;flex-direction:column;gap:4px;margin-bottom:6px}
.nlsb-nvv__mood .nlsb-topics{margin:0 0 4px;padding:0;border:0;background:transparent;border-radius:0}
.nlsb-nvv__strip{display:flex;gap:2px;height:8px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.12)}
.nlsb-nvv__mood-label{display:flex;justify-content:space-between;gap:8px;color:#ffd88a;font-size:10px;font-weight:700}
.nlsb-nvv__mood-label .sub{color:#ffe7b0}
.nlsb-nvv__seats{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.nlsb-nvv__seat{display:flex;gap:6px;align-items:flex-start}
.nlsb-nvv__face{width:28px;height:28px;border-radius:50%;flex:none;object-fit:cover;background:#2a3445;display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.nlsb-nvv__bubble{position:relative;flex:1;min-width:0;padding:4px 8px 4px 24px;border:2px solid color-mix(in srgb,var(--tone,#f3efe6) 70%,#fffdf8);border-radius:10px;background:color-mix(in srgb,var(--tone,#fffdf8) 8%,#fffdf8);color:#1d2330;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.nlsb-nvv__ico{position:absolute;left:4px;top:4px;width:16px;height:16px;border-radius:50%;font-size:10px;line-height:16px;text-align:center}
.nlsb-nvv__name{display:block;font-size:10px;color:#5b6475;font-weight:700}
.nlsb-nvv__text{display:block}
.nlsb-nvv__meta{display:block;font-size:10px;color:#5f6878}
.nlsb-nvv__replies{margin-top:4px;padding:4px 6px;border-left:2px solid #93c5fd;background:rgba(59,130,246,.06);border-radius:4px;font-size:11px;line-height:1.35}
.nlsb-nvv__replies-head{display:block;font-size:10px;font-weight:700;color:#1d4ed8;margin-bottom:2px}
.nlsb-nvv__replies-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.nlsb-nvv__reply{display:flex;flex-wrap:wrap;gap:4px;align-items:baseline}
.nlsb-nvv__reply-tag{display:inline-block;padding:0 4px;border-radius:4px;background:#dbeafe;color:#1e40af;font-size:9px;font-weight:700}
.nlsb-nvv__reply-author{font-weight:700;color:#334155;font-size:10px}
.nlsb-nvv__reply-text{color:#1f2937}
.nlsb-nvv__reply--more{font-size:10px;color:#64748b}
.nlsb-nvv__legend{margin:6px 0 0;font-size:10px;color:#c9cfda}
.nlsb-nvv__more{margin:8px 0 0}
.nlsb-nvv__more button{display:block;width:100%;box-sizing:border-box;margin:0;padding:10px 12px;min-height:40px;border:1px solid rgba(255,216,138,.85);border-radius:999px;background:linear-gradient(180deg,rgba(255,196,77,.95),rgba(240,160,40,.95));color:#2a1a00;box-shadow:0 2px 6px rgba(0,0,0,.25);font:inherit;font-size:13px;font-weight:700;text-decoration:none;cursor:pointer}
.nlsb-nvv__more button:hover{filter:brightness(1.06)}
.nlsb-nvv__more--done{text-align:center;color:#ffd88a;font-size:12px;font-weight:600;opacity:.8}
.nlsb-nvv__face-link{display:inline-flex;flex:none}
.nlsb-nvv__rest>summary{cursor:pointer;margin:6px 0;font-size:12px;opacity:.85}
.nlsb-related{margin:8px 0}.nlsb-related>summary{cursor:pointer;font-weight:600}
.nlsb-related__list{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:6px}
.nlsb-related__item{display:grid;gap:2px;font-size:12px}
.nlsb-related__link{display:flex;gap:6px;align-items:flex-start;color:inherit;text-decoration:none}
.nlsb-related__thumb{flex:none;border-radius:4px;object-fit:cover}
.nlsb-related__title{font-weight:600;line-height:1.3}
.nlsb-related__ch,.nlsb-related__meta{opacity:.75}
.nlsb-nvv__seat.nl-emotion-compact{position:relative;gap:0;min-width:0}
.nlsb-nvv__seat.nl-emotion-compact>.nlsb-nvv__face-link{position:absolute;inset:0;z-index:1;font-size:0}
.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__face,.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__name,.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__meta,.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__ico{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__bubble{flex:1;min-width:0;padding:0 2px;border-width:0;background:transparent;border-radius:0}
.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__text{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:500;line-height:1.45;color:#b8c0cc}
.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__replies{position:relative;z-index:2}
.nlsb-nvv__seat:not(.nl-emotion-compact) .nlsb-nvv__bubble{border-width:2px}
.nlsb-nvv__seat:not(.nl-emotion-compact) .nlsb-nvv__text{font-weight:700}
` + COMMENT_TOPICS_CSS;
