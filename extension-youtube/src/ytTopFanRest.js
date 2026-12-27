// YouTube のトップファン 11位から下の一覧(横の欄の順位の欄の下に畳んで足す)。描くところだけで、データは ytNicoShim.js が渡す。
//   顔と影響力の札は順位より後から届くので、行を作り直さずに顔と札だけを合わせる(会場の順位表 venueOfficialBoard.js と同じ)。
//   行を作り直すのは、順位・名前・XP が変わったときだけ。

import { noteInfluenceFace } from '../../src/lib/personTileDom.js';
import { syncInfluenceBadge } from '../../src/lib/influenceBadge.js';
import { showFaceOnError } from '../../src/lib/faceOnError.js';
import { noteFaceName } from '../../src/lib/letterFace.js';
import { anonymousIdenticonDataUrl } from '../../src/lib/anonymousIdenticon.js';
import { faceInsteadOfSilhouette } from '../../src/lib/avatarFallbackFromUrl.js';
import { buildYtChannelUrl } from '../../src/lib/youtube/ytChannelUrl.js';

export const YT_TOP_FAN_REST_ID = 'yt-topfan-rest';

/**
 * @param {{
 *   markFor: (person: { handle: string }) => import('../../src/lib/influenceBadge.js').InfluenceMarkLike | null,
 *   onMarksChange: (fn: () => void) => unknown,
 *   doc?: Document,
 * }} deps
 */
export function createYtTopFanRest(deps) {
  const doc = deps.doc || document;
  /** @type {HTMLDetailsElement | null} */
  let el = null;
  let sig = '';
  /** @type {{ name: string, link: HTMLElement, img: HTMLImageElement, url: string, tag: HTMLElement | null }[]} */
  let shown = [];

  const syncMarks = () => {
    for (const s of shown) {
      s.tag = syncInfluenceBadge(s.tag, deps.markFor({ handle: s.name }), 'line', (made) => s.link.after(made), doc);
    }
  };
  deps.onMarksChange(syncMarks);

  /** @param {typeof shown[number]} s @param {unknown} url */
  const syncFace = (s, url) => {
    const next = String(url || '');
    if (!/^https:\/\//.test(next) || next === s.url) return;
    s.url = next;
    s.img.src = faceInsteadOfSilhouette(next, `name:${s.name}`);
  };

  /** @param {any} r */
  const makeRow = (r) => {
    const name = String(r.name || '');
    const faceKey = `name:${name}`; // 上の10人・会場の順位表と同じ顔にする(personFaceKey.js)
    noteFaceName(faceKey, name);
    const li = doc.createElement('li');
    li.style.cssText = 'display:flex;align-items:center;gap:6px;min-width:0;';
    noteInfluenceFace(li, { handle: name });
    const rank = doc.createElement('span');
    rank.textContent = String(r.rank || '');
    rank.style.cssText = 'width:22px;text-align:right;color:#64748b;flex:none;';
    const img = doc.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.style.cssText = 'width:22px;height:22px;border-radius:50%;object-fit:cover;flex:none;';
    showFaceOnError(img, faceKey);
    img.src = anonymousIdenticonDataUrl(faceKey);
    const link = doc.createElement('a');
    link.textContent = name;
    const url = buildYtChannelUrl(name);
    if (url) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;color:inherit;';
    const xp = doc.createElement('span');
    xp.textContent = `${Number(r.contribution || 0).toLocaleString('ja-JP')} XP`;
    xp.style.cssText = 'color:#64748b;flex:none;';
    li.append(rank, img, link, xp);
    shown.push({ name, link, img, url: '', tag: null });
    return li;
  };

  return {
    /**
     * @param {Element | null} body 順位の欄。無い・行が無いときは消す
     * @param {any[]} rows 11位から下
     */
    paint(body, rows) {
      if (!body || !rows.length) {
        el?.remove();
        return;
      }
      const next = rows.map((r) => `${r.rank}:${r.name}:${r.contribution}`).join('|');
      if (!el || next !== sig) {
        const wasOpen = !!el?.open;
        el?.remove();
        sig = next;
        shown = [];
        el = doc.createElement('details');
        el.id = YT_TOP_FAN_REST_ID;
        el.open = wasOpen;
        el.style.cssText = 'margin:8px 4px 2px;font-size:12px;';
        const sum = doc.createElement('summary');
        sum.textContent = `11位から下（${rows.length}人）`;
        sum.style.cssText = 'cursor:pointer;color:#2563eb;';
        const ol = doc.createElement('ol');
        ol.style.cssText = 'list-style:none;margin:6px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px 10px;';
        ol.append(...rows.map(makeRow));
        el.append(sum, ol);
      }
      shown.forEach((s, i) => syncFace(s, rows[i].thumbnailUrl));
      syncMarks();
      if (el.parentElement !== body) body.appendChild(el);
    },
  };
}
