/**
 * 【層】L0 判定層(描く先の ctx と読み込み済みの絵を受け取るだけ・I/O禁止)
 * 【この箱に入るもの】シェアするカード(1600×900)の並べ方と描き方
 * 【この箱に入らないもの】載せる中身の選び方(shareCardModel.js)・画像の読み込み(extension/popup/wireShareCard.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】カードの見た目はこのファイルのみ。色は横の欄(extension/popup.html の :root)と同じ値
 */

/** @typedef {import('./shareCardModel.js').ShareCardModel} ShareCardModel */
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */
/** @typedef {CanvasImageSource & { width: number, height: number }} Pic */
/** @typedef {{ frame: Pic | null, caster: Pic | null, supporters: Array<Pic | null>, mascots: Pic[] }} SharePics */

export const SHARE_CARD_W = 1600;
export const SHARE_CARD_H = 900;

const COLOR = { bg: '#fffaf2', surface: '#ffffff', soft: '#eef8ff', text: '#1f2937', muted: '#5b6475', border: '#d5e3f5', accent: '#0a74b4' };
const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
const TOP = 184;
const BOTTOM = 764;

/**
 * 載せる物に合わせて置き場所を決める。空いた場所を残さない。
 * @param {{ frame: boolean, supporters: number, stats: number }} has
 * @returns {{ title: Box, frame: Box | null, stats: Box | null, statCols: number, supporters: Box | null }}
 */
export function shareCardLayout(has) {
  const full = { x: 48, y: TOP, w: 1504, h: BOTTOM - TOP };
  const left = { ...full, w: 800 };
  const right = { ...full, x: 888, w: 664 };
  const side = has.supporters > 0 || (has.frame && has.stats > 0);
  const main = side ? left : full;
  const stats = has.stats > 0;
  if (has.frame) {
    const statsH = stats ? (has.supporters ? 212 : right.h) : 0;
    return {
      title: { ...main, h: 116 },
      frame: { ...main, y: TOP + 130, h: main.h - 130 },
      stats: stats ? { ...right, h: statsH } : null,
      statCols: 2,
      supporters: has.supporters ? { ...right, y: TOP + (stats ? statsH + 20 : 0), h: right.h - (stats ? statsH + 20 : 0) } : null
    };
  }
  return {
    title: { ...main, h: stats ? 200 : main.h },
    frame: null,
    stats: stats ? { ...main, y: TOP + 220, h: main.h - 220 } : null,
    statCols: side ? 2 : 3,
    supporters: has.supporters ? right : null
  };
}

/** @param {CanvasRenderingContext2D} ctx @param {number} size @param {boolean} [bold] */
function font(ctx, size, bold = false) {
  ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
}

/**
 * 幅に収まる行に分ける。入り切らない分は最後の行を「…」で終える。
 * @param {{ measureText: (s: string) => { width: number } }} ctx
 * @param {string} text
 * @param {number} width
 * @param {number} maxLines
 * @returns {string[]}
 */
export function wrapText(ctx, text, width, maxLines) {
  const parts = [...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)].map((x) => x.segment);
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  let line = [];
  for (const c of parts) {
    if (!line.length || ctx.measureText(line.join('') + c).width <= width) {
      line.push(c);
      continue;
    }
    if (lines.length === maxLines - 1) {
      while (line.length && ctx.measureText(`${line.join('')}…`).width > width) line.pop();
      return [...lines, `${line.join('')}…`];
    }
    lines.push(line.join(''));
    line = [c];
  }
  return line.length ? [...lines, line.join('').trimStart()] : lines;
}

/** @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} x @param {number} y @param {number} width */
function oneLine(ctx, text, x, y, width) {
  ctx.fillText(wrapText(ctx, text, width, 1)[0] || '', x, y);
}

/** @param {CanvasRenderingContext2D} ctx @param {Box} b @param {number} r @param {string} fill @param {string} [stroke] */
function panel(ctx, b, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!stroke) return;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 枠いっぱいに切り抜いて描く。 @param {CanvasRenderingContext2D} ctx @param {Pic} pic @param {Box} b @param {number} r */
function cover(ctx, pic, b, r) {
  const scale = Math.max(b.w / pic.width, b.h / pic.height);
  const w = pic.width * scale;
  const h = pic.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, r);
  ctx.clip();
  ctx.drawImage(pic, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  ctx.restore();
}

/** @param {CanvasRenderingContext2D} ctx @param {Pic | null} pic @param {number} x @param {number} y @param {number} size */
function face(ctx, pic, x, y, size) {
  const b = { x, y, w: size, h: size };
  panel(ctx, b, size / 2, COLOR.surface, COLOR.border);
  if (pic) cover(ctx, pic, b, size / 2);
}

/** @param {CanvasRenderingContext2D} ctx @param {ShareCardModel} m @param {SharePics} pics */
function drawHead(ctx, m, pics) {
  font(ctx, 28, true);
  const tagW = ctx.measureText(m.tag).width + 48;
  const tagBox = { x: 1552 - tagW, y: 66, w: tagW, h: 60 };
  panel(ctx, tagBox, 14, COLOR.accent);
  ctx.fillStyle = COLOR.surface;
  ctx.fillText(m.tag, tagBox.x + 24, tagBox.y + 30);

  if (!m.caster.name) return;
  face(ctx, pics.caster, 48, 44, 104);
  const w = tagBox.x - 176 - 32;
  ctx.fillStyle = COLOR.text;
  font(ctx, 44, true);
  oneLine(ctx, m.caster.name, 176, m.caster.count ? 76 : 96, w);
  ctx.fillStyle = COLOR.muted;
  font(ctx, 28);
  oneLine(ctx, m.caster.count, 176, 126, w);
}

/** @param {CanvasRenderingContext2D} ctx @param {ShareCardModel} m @param {Box} b @param {boolean} small */
function drawTitle(ctx, m, b, small) {
  const size = small ? 40 : 46;
  const lineH = size * 1.4;
  font(ctx, size, true);
  ctx.fillStyle = COLOR.text;
  const lines = wrapText(ctx, m.title, b.w, Math.max(1, Math.floor(b.h / lineH)));
  const y0 = b.y + (b.h - lines.length * lineH) / 2 + lineH / 2;
  lines.forEach((line, i) => ctx.fillText(line, b.x, y0 + i * lineH));
}

/** @param {CanvasRenderingContext2D} ctx @param {import('./shareCardModel.js').ShareStat[]} stats @param {Box} b @param {number} cols */
function drawStats(ctx, stats, b, cols) {
  const gap = 16;
  const rows = Math.ceil(stats.length / cols);
  const h = Math.min(282, (b.h - gap * (rows - 1)) / rows);
  stats.forEach((s, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, stats.length - row * cols);
    const w = (b.w - gap * (inRow - 1)) / inRow;
    const x = b.x + (i % cols) * (w + gap);
    const y = b.y + row * (h + gap);
    panel(ctx, { x, y, w, h }, 18, COLOR.surface, COLOR.border);
    const big = Math.min(64, h * 0.43);
    ctx.fillStyle = COLOR.muted;
    font(ctx, 24, true);
    oneLine(ctx, s.label, x + 22, y + h * 0.28, w - 44);
    font(ctx, 24, true);
    const unitW = s.unit ? ctx.measureText(s.unit).width + 8 : 0;
    ctx.fillStyle = COLOR.text;
    font(ctx, big, true);
    const valueW = Math.min(ctx.measureText(s.value).width, w - 44 - unitW);
    ctx.fillText(s.value, x + 22, y + h * 0.68, w - 44 - unitW);
    ctx.fillStyle = COLOR.muted;
    font(ctx, 24, true);
    ctx.fillText(s.unit, x + 30 + valueW, y + h * 0.68 + big * 0.12);
  });
}

/** @param {CanvasRenderingContext2D} ctx @param {ShareCardModel} m @param {SharePics} pics @param {Box} b */
function drawSupporters(ctx, m, pics, b) {
  panel(ctx, b, 18, COLOR.soft, COLOR.border);
  ctx.fillStyle = COLOR.accent;
  font(ctx, 26, true);
  ctx.fillText(m.supportersTitle, b.x + 24, b.y + 34);
  const rowH = Math.min(100, (b.h - 72) / m.supporters.length);
  const size = Math.min(72, rowH - 8);
  m.supporters.forEach((p, i) => {
    const y = b.y + 60 + rowH * (i + 0.5);
    ctx.fillStyle = COLOR.accent;
    font(ctx, 30, true);
    ctx.textAlign = 'center';
    ctx.fillText(String(p.place), b.x + 42, y);
    ctx.textAlign = 'right';
    ctx.fillText(p.count, b.x + b.w - 24, y);
    const countW = ctx.measureText(p.count).width;
    ctx.textAlign = 'left';
    face(ctx, pics.supporters[i] || null, b.x + 72, y - size / 2, size);
    ctx.fillStyle = COLOR.text;
    oneLine(ctx, p.name, b.x + 88 + size, y, b.w - size - countW - 136);
  });
}

/** @param {CanvasRenderingContext2D} ctx @param {ShareCardModel} m @param {SharePics} pics */
function drawFoot(ctx, m, pics) {
  pics.mascots.forEach((pic, i) => ctx.drawImage(pic, 48 + i * 68, 798, 64, 64));
  const x = 48 + pics.mascots.length * 68 + 16;
  ctx.fillStyle = COLOR.text;
  font(ctx, 26, true);
  ctx.fillText('君斗りんくの追憶のきらめき', x, 816);
  ctx.fillStyle = COLOR.muted;
  font(ctx, 24);
  ctx.fillText('tsuioku-no-kirameki.com', x, 850);
  ctx.textAlign = 'right';
  ctx.fillText(`${m.at} 時点`, 1552, 832);
  ctx.textAlign = 'left';
}

/** @param {CanvasRenderingContext2D} ctx @param {ShareCardModel} m @param {SharePics} pics */
export function drawShareCard(ctx, m, pics) {
  const at = shareCardLayout({ frame: Boolean(pics.frame), supporters: m.supporters.length, stats: m.stats.length });
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, SHARE_CARD_W, SHARE_CARD_H);
  drawHead(ctx, m, pics);
  drawTitle(ctx, m, at.title, Boolean(pics.frame));
  if (pics.frame && at.frame) cover(ctx, pics.frame, at.frame, 18);
  if (at.stats) drawStats(ctx, at.supporters && pics.frame ? m.stats.slice(0, 4) : m.stats, at.stats, at.statCols);
  if (at.supporters) drawSupporters(ctx, m, pics, at.supporters);
  drawFoot(ctx, m, pics);
}
