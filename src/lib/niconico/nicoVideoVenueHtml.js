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
import { buildVideoVenueGridModel, VIDEO_GRID_LEGEND } from '../videoVenueGrid.js';
import { resolveViewerBehaviorAvatarUrl } from '../viewerBehavior.js';

/** 横の欄は狭いので、席は上から最大この数(残りは「ほか N 人」) */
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
 * 動画のボードから、横の欄に出す会場の形(描く席だけ)と、計器に渡す「出ている数」。
 * @param {any} board buildViewerBehaviorBoard の結果(contentKind:'video')
 * @param {{ maxShown?: number }} [opts]
 * @returns {{ seats: any[], seatCount: number, hiddenCount: number, mood: any, moodColors: string[], sentiments: { positive: number, neutral: number, negative: number, summaryLabel: string, colors: string[] } } | null}
 */
export function buildNicoVideoVenue(board, opts = {}) {
  const model = buildVideoVenueGridModel(board);
  if (!model || !model.seatCount) return null;
  const max = Math.max(1, Math.floor(Number(opts.maxShown) || NICO_VIDEO_VENUE_SEATS_SHOWN));
  const all = model.bands.flatMap((b) => b.seats);
  const seats = all.slice(0, max);
  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const s of seats) counts[s.sentiment] = (counts[s.sentiment] || 0) + 1;
  const colors = seats.map((s) => s.emotion.color);
  return {
    seats,
    seatCount: seats.length,
    hiddenCount: Math.max(0, all.length - seats.length),
    mood: model.mood,
    moodColors: colors,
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
  const seats = venue.seats.map((s) => {
    const avatar = resolveViewerBehaviorAvatarUrl(s.userId, s.avatarUrl, platform);
    const face = avatar
      ? `<img class="nlsb-nvv__face" src="${esc(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="28" height="28">`
      : `<span class="nlsb-nvv__face nlsb-nvv__face--none" aria-hidden="true">${esc(String(s.name || '?').slice(0, 1))}</span>`;
    const meta = [s.timeLabel, s.recentMetas?.[0] || s.likeLabel].filter(Boolean).join(' ・ ');
    const ink = s.emotion.light ? '#3a2a10' : '#fff';
    return (
      `<li class="nlsb-nvv__seat" data-emotion="${esc(s.emotion.kind)}" data-sentiment="${esc(s.sentiment)}">` +
      face +
      `<div class="nlsb-nvv__bubble" style="border-color:${esc(s.emotion.color)}">` +
      `<span class="nlsb-nvv__ico" style="background:${esc(s.emotion.color)};color:${ink}" title="${esc(s.emotion.label)}">${esc(s.emotion.icon)}</span>` +
      `<span class="nlsb-nvv__name">${esc(s.name || '名無しさん')}</span>` +
      `<span class="nlsb-nvv__text">${esc(s.text)}</span>` +
      (meta ? `<span class="nlsb-nvv__meta">${esc(meta)}</span>` : '') +
      `</div></li>`
    );
  }).join('');
  return (
    `<section class="nlsb-nvv" aria-label="動画の会場">` +
    `<div class="nlsb-nvv__mood"><div class="nlsb-nvv__strip" aria-hidden="true">${strip}</div>` +
    `<div class="nlsb-nvv__mood-label"><span>会場の空気（1席＝1目盛り）</span><span class="sub">${esc(venue.mood?.summaryLabel || '')}</span></div></div>` +
    `<ul class="nlsb-nvv__seats">${seats}</ul>` +
    (venue.hiddenCount > 0 ? `<p class="nlsb-nvv__more">ほか ${venue.hiddenCount.toLocaleString('ja-JP')} 人</p>` : '') +
    `<p class="nlsb-nvv__legend">${esc(VIDEO_GRID_LEGEND)}</p>` +
    `</section>`
  );
}

/** 横の欄の CSS(popup.html に置く・クラス名だけ。ユーザーの文字は入れない) */
export const NICO_VIDEO_VENUE_CSS = `
.nlsb-nvv{margin:8px 0;padding:8px;border-radius:10px;background:#141d2a;color:#f4f1ea}
.nlsb-nvv__mood{display:flex;flex-direction:column;gap:4px;margin-bottom:6px}
.nlsb-nvv__strip{display:flex;gap:2px;height:8px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.12)}
.nlsb-nvv__mood-label{display:flex;justify-content:space-between;gap:8px;color:#ffd88a;font-size:10px;font-weight:700}
.nlsb-nvv__mood-label .sub{color:#ffe7b0}
.nlsb-nvv__seats{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.nlsb-nvv__seat{display:flex;gap:6px;align-items:flex-start}
.nlsb-nvv__face{width:28px;height:28px;border-radius:50%;flex:none;object-fit:cover;background:#2a3445;display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.nlsb-nvv__bubble{position:relative;flex:1;min-width:0;padding:4px 8px 4px 24px;border:2px solid #f3efe6;border-radius:10px;background:#fffdf8;color:#1d2330;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.nlsb-nvv__ico{position:absolute;left:4px;top:4px;width:16px;height:16px;border-radius:50%;font-size:10px;line-height:16px;text-align:center}
.nlsb-nvv__name{display:block;font-size:10px;color:#5b6475;font-weight:700}
.nlsb-nvv__text{display:block}
.nlsb-nvv__meta{display:block;font-size:10px;color:#7a8191}
.nlsb-nvv__more,.nlsb-nvv__legend{margin:6px 0 0;font-size:10px;color:#c9cfda}
`;
