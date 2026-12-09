/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】マーケ分析レポートの「視聴者数とコメントした人」の章の HTML
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】判定は viewerSurge.js。ここは見せ方だけ
 *
 * viewerSurgeHtml.js — 視聴者数と1分ごとのコメントした人を1つの図に並べ、急に増えた時間帯の説明を付ける。
 */
import { escapeHtml as esc } from './htmlEscape.js';
import {
  VIEWER_SURGE_CAVEAT,
  VIEWER_SURGE_RULE,
  analyzeViewerSurges,
  viewerSurgeSentence,
  viewerSurgeSupported,
} from './viewerSurge.js';

/** @param {number} ms */
function clock(ms) {
  return new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
}

/**
 * @param {{ platformId: string, concurrentLabel: string, sessionRows: readonly unknown[], comments: readonly unknown[] }} input
 * @returns {string} 出せないサービス・視聴者数が2点未満なら ''
 */
export function sectionViewerSurgeHtml({ platformId, concurrentLabel, sessionRows, comments }) {
  if (!viewerSurgeSupported(platformId)) return '';
  const { minutes, surges, per100 } = analyzeViewerSurges({ sessionRows, comments });
  if (minutes.length < 2) return '';

  const W = 900;
  const H = 220;
  const pad = 40;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const t0 = minutes[0].at;
  const span = Math.max(1, minutes[minutes.length - 1].at - t0);
  const maxV = Math.max(1, ...minutes.map((m) => m.viewers));
  const maxC = Math.max(1, ...minutes.map((m) => m.commenters));
  /** @param {number} at */
  const xOf = (at) => pad + (innerW * (at - t0)) / span;
  /** @param {number} v @param {number} max */
  const yOf = (v, max) => pad + innerH - (v / max) * innerH;
  const line = (/** @type {(m: typeof minutes[number]) => number} */ pick, /** @type {number} */ max) =>
    minutes.map((m) => `${xOf(m.at).toFixed(1)},${yOf(pick(m), max).toFixed(1)}`).join(' ');
  const bands = surges
    .filter((s) => s.reason === 'unexplained')
    .map((s) => {
      const x = xOf(s.startAt);
      return `<rect x="${x.toFixed(1)}" y="${pad}" width="${Math.max(2, xOf(s.endAt) - x).toFixed(1)}" height="${innerH}" fill="rgb(248 113 113 / 15%)"/>`;
    })
    .join('');
  // 目盛りは整数だけ(小さい数で 0・1・1 と重ならないように)
  /** @param {number} max */
  const ticks = (max) => [...new Set([0, Math.round(max / 2), max])];
  const leftAxis = ticks(maxV)
    .map((v) => `<text x="${pad - 4}" y="${(yOf(v, maxV) + 4).toFixed(1)}" text-anchor="end" class="mkt-axis">${v.toLocaleString('ja-JP')}</text>`)
    .join('');
  const rightAxis = ticks(maxC)
    .map((v) => `<text x="${W - pad + 4}" y="${(yOf(v, maxC) + 4).toFixed(1)}" class="mkt-axis">${v}</text>`)
    .join('');
  const timeAxis = [0, 0.5, 1]
    .map((f) => `<text x="${(pad + innerW * f).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="mkt-axis">${clock(t0 + span * f)}</text>`)
    .join('');

  const items = surges.map((s) => `<li>${esc(viewerSurgeSentence(s))}</li>`).join('');
  const rule = `${VIEWER_SURGE_RULE.windowMin}分以内に${VIEWER_SURGE_RULE.ratio}倍以上・${VIEWER_SURGE_RULE.minGain}人以上増えた時間帯`;
  const list = surges.length
    ? `<ul class="mkt-mini-stats">${items}</ul>${surges.some((s) => s.reason === 'unexplained') ? `<p class="mkt-note">${esc(VIEWER_SURGE_CAVEAT)}</p>` : ''}`
    : `<p class="mkt-note">${esc(rule)}はありませんでした。</p>`;
  const ratio = per100 != null ? `<p class="mkt-note">視聴者100人あたり、1分にコメントした人は平均 ${per100}人でした。</p>` : '';

  return `
<section class="mkt-section" id="mkt-viewer-surge">
<h2>${esc(concurrentLabel)}とコメントした人 <span class="mkt-pro-tag">PRO</span></h2>
<p class="mkt-note">水色＝${esc(concurrentLabel)}(左の目盛り) / オレンジ＝その1分にコメントした人(右の目盛り)。赤い帯は${esc(rule)}のうち、増えた理由が記録に見当たらないところです。</p>
<div class="mkt-chart-wrap">
<svg viewBox="0 0 ${W} ${H}" class="mkt-svg">
<rect x="${pad}" y="${pad}" width="${innerW}" height="${innerH}" fill="none" stroke="#334155" stroke-width="0.5"/>
${bands}${leftAxis}${rightAxis}${timeAxis}
<polyline points="${line((m) => m.viewers, maxV)}" fill="none" stroke="#22d3ee" stroke-width="2" stroke-linecap="round"/>
<polyline points="${line((m) => m.commenters, maxC)}" fill="none" stroke="#fb923c" stroke-width="1.6" stroke-linecap="round"/>
</svg>
</div>
${ratio}${list}
</section>`;
}
