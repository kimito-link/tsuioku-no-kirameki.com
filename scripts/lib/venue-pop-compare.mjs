/**
 * venue-pop-compare.mjs — 会場と POP(横の欄)の見え方をくらべる計器の部品(venue-check.mjs が使う)。
 * 2026-12-28 りんく「影響力が会場モードではいいねになってない？ POPにも影響力rankingないし」「他のプラットフォームと同様にして」。
 * 顔の札だけを数えていたので、順位そのものが無い・数が画面ごとに違う・顔がページの名前やボタンに重なる、を見落としていた。
 * read* はページの中で動かす。judge* は読んだ物から ○ × — を決める(純関数・単体試験あり)。
 */

/** 会場の数字の帯と、「影響力」を押したときの上の帯。押した後は「応援」に戻す。 @param {import('playwright').Page} page */
export async function readVenueSurface(page) {
  const list = () => page.evaluate(() => {
    const txt = (/** @type {Element | null | undefined} */ e) => String(e?.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      stats: Object.fromEntries([...document.querySelectorAll('.nlsb-stat-strip [data-stat]')].filter((c) => !(/** @type {HTMLElement} */ (c).hidden)).map((c) => [txt(c.querySelector('.nlsb-stat__label')), txt(c.querySelector('.nlsb-stat__val'))])),
      modes: [...document.querySelectorAll('.nlsb-topbar-mode')].filter((b) => !(/** @type {HTMLElement} */ (b).hidden)).map(txt),
      cells: [...document.querySelectorAll('.nlsb-topbar-list .nlsb-topbar-cell')].map((c) => ({ name: txt(c.querySelector('.nl-story-userlane-name, [class*="name"]')) || txt(c), mark: txt(c.querySelector('[class*="influence"]')) })),
      empty: txt(document.querySelector('.nlsb-topbar-empty')),
    };
  });
  const press = (/** @type {string} */ mode) => page.evaluate((m) => {
    const b = document.querySelector(`.nlsb-topbar-mode[data-mode="${m}"]`);
    if (!(b instanceof HTMLElement) || b.hidden) return false;
    b.click();
    return true;
  }, mode);
  const support = await list();
  const pressed = await press('influence');
  if (pressed) await page.waitForTimeout(1500);
  const influence = pressed ? await list() : null;
  if (pressed) await press('support');
  return { stats: support.stats, modes: support.modes, support: support.cells, influence: influence ? influence.cells : null, influenceEmpty: influence?.empty || '' };
}

/** POP の数字と影響力の段。 @param {import('playwright').Frame} frame */
export function readPopSurface(frame) {
  return frame.evaluate(() => {
    const txt = (/** @type {Element | null | undefined} */ e) => String(e?.textContent || '').replace(/\s+/g, ' ').trim();
    const shown = (/** @type {Element | null} */ e) => !!e && e.getClientRects().length > 0;
    /** @type {Record<string, string>} */
    const stats = {};
    for (const c of document.querySelectorAll('.nl-live-stat-card')) if (shown(c)) stats[txt(c.querySelector('.nl-live-stat-label'))] = txt(c.querySelector('.nl-live-stat-value'));
    for (const v of document.querySelectorAll('.nl-official-nico-stats__val')) if (shown(v)) stats[txt(v.parentElement?.querySelector('.nl-official-nico-stats__label'))] = txt(v);
    for (const c of document.querySelectorAll('.nlsb-stat-strip [data-stat]')) if (shown(c)) stats[txt(c.querySelector('.nlsb-stat__label'))] = txt(c.querySelector('.nlsb-stat__val'));
    delete stats[''];
    const section = document.getElementById('influenceRankingSection');
    return {
      stats,
      influenceShown: shown(section),
      influenceHiddenBy: section && !section.hidden && !shown(section) ? '親が隠れている' : '',
      influence: [...document.querySelectorAll('#northStarLaneBody-influenceRanking .nl-top-support-rank__thumb-wrap')].map((w) => ({
        name: txt(w.parentElement?.querySelector('.nl-top-support-rank__name')),
        mark: txt(w),
      })),
    };
  });
}

/** 数字の部分だけ(「1,234人」「3.4万」)。時間・日付・「—」は null。 @param {unknown} text */
export function countOfText(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/[,\s約]/g, '');
  const m = /^(\d+(?:\.\d+)?)(億|万)?(?:人|件|回|pt|点|再生)?$/.exec(s);
  return m ? Math.round(Number(m[1]) * (m[2] === '億' ? 1e8 : m[2] === '万' ? 1e4 : 1)) : null;
}

/**
 * 同じ見出しの数を、同じ時に何度か読んだ組でくらべる。ライブは動き続けるので、どの回でも差が大きい物だけを食い違いとする。
 * @param {{ venue: Record<string, string>, pop: Record<string, string> }[]} pairs
 */
export function judgeCounts(pairs) {
  /** @type {Map<string, { bad: number, seen: number, last: string }>} */
  const by = new Map();
  for (const { venue, pop } of pairs) {
    for (const [label, v] of Object.entries(venue)) {
      if (!(label in pop)) continue;
      const a = countOfText(v);
      const b = countOfText(pop[label]);
      if (a === null && b === null) continue;
      const e = by.get(label) || { bad: 0, seen: 0, last: '' };
      e.seen++;
      const differs = a === null || b === null || Math.abs(a - b) > Math.max(2, Math.max(a, b) * 0.02);
      if (differs) { e.bad++; e.last = `会場 ${v} / POP ${pop[label]}`; }
      by.set(label, e);
    }
  }
  const bad = [...by].filter(([, e]) => e.bad === e.seen).map(([label, e]) => `${label}: ${e.last}`);
  return { mark: !by.size ? '—' : bad.length ? '×' : '○', detail: bad.length ? bad.join('、') : `くらべた見出し ${[...by.keys()].join('・') || 'なし'}` };
}

/**
 * 影響力の順位が会場と POP の両方に出ているか。人数の分かる人がいるのに片方に無ければ ×。
 * @param {any} venue readVenueSurface の結果 @param {any} pop readPopSurface の結果 @param {number} withCount 人数の分かっている顔の数
 */
export function judgeInfluenceRanking(venue, pop, withCount) {
  const v = venue?.influence?.length || 0;
  const p = pop?.influenceShown ? pop.influence.length : 0;
  const marks = [...(venue?.influence || []), ...(pop?.influenceShown ? pop.influence : [])].filter((x) => !x.mark).length;
  const top = (/** @type {any[]} */ l) => (l || []).slice(0, 3).map((x) => `${x.name} ${x.mark}`).join('、');
  const detail = `会場 ${venue?.influence ? `${v}人` : `ボタン無し(${(venue?.modes || []).join('・')})`}・POP ${pop ? `${p}人${pop.influenceHiddenBy ? `(${pop.influenceHiddenBy})` : ''}` : '開けず'}・人数の分かる顔 ${withCount}・札の無い行 ${marks}【会場】${top(venue?.influence)}【POP】${top(pop?.influence)}`;
  // 分かるのが1人だけなら、順位に入れない配信者本人かもしれないので × にしない
  if (withCount <= 1 && !v && !p) return { mark: '—', detail };
  return { mark: v && p && !marks ? '○' : '×', detail };
}

/**
 * 拡張が会場の箱の外に置いた物が、ページの名前・ボタン・見出し・アイコンに重なっていないか。
 * ページ側の物の中心と左右の端に指を置いたとき、拡張の物に当たるかで見る。
 * @param {import('playwright').Page} page
 */
export function readPageCovers(page) {
  return page.evaluate(() => {
    const txt = (/** @type {Element} */ e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const own = (/** @type {Element | null} */ e) => e?.closest('[class*="nlsb-"]:not(html, body), [id^="nls-"], [id^="nl-"], [class^="nls-"]') || null;
    const nameOf = (/** @type {Element} */ e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/)[0]}` : ''}`;
    const stage = document.querySelector('.nlsb-stage')?.getBoundingClientRect();
    /** @type {{ page: string, by: string, at: number[] }[]} */
    const out = [];
    for (const el of document.querySelectorAll('button, [role="button"], h1, h2, a[href], input, textarea')) {
      if (own(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || r.width > innerWidth * 0.9) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const label = txt(el);
      if (!label) continue;
      for (const fx of [0.1, 0.5, 0.9]) {
        const x = r.left + r.width * fx;
        const y = r.top + r.height / 2;
        if (stage && x >= stage.left && x <= stage.right && y >= stage.top && y <= stage.bottom) continue;
        // 押しても通り抜ける物(pointer-events:none)も目では重なるので、重なり順の一覧で見る
        const stack = document.elementsFromPoint(x, y);
        const hit = stack.findIndex((s) => own(s));
        const mine = stack.findIndex((s) => s === el || el.contains(s));
        if (hit > -1 && mine > -1 && hit < mine) { out.push({ page: `${nameOf(el)}「${label}」`, by: nameOf(stack[hit]), at: [Math.round(x), Math.round(y)] }); break; }
      }
    }
    return out.slice(0, 20);
  });
}

/** 押せない飾り(pointer-events:none)は elementsFromPoint に出ないので、見えている拡張の絵・文字の箱も別に集める。 @param {import('playwright').Page} page */
export function readFloatingPieces(page) {
  return page.evaluate(() => {
    const stage = document.querySelector('.nlsb-stage')?.getBoundingClientRect();
    const inStage = (/** @type {DOMRect} */ r) => !!stage && r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1;
    const nameOf = (/** @type {Element} */ e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute('class') || '').trim().split(/\s+/)[0]}<${String(e.parentElement?.getAttribute('class') || e.parentElement?.id || '').trim().split(/\s+/)[0]}`;
    return [...document.querySelectorAll('[class*="nlsb-"] img, [id^="nls-"] img, [id^="nl-"] img, .nlsb-toggle, .nlsb-pickup')].filter((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 8 && r.height > 8 && r.top < innerHeight && r.bottom > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && !inStage(r);
    }).slice(0, 15).map((e) => { const r = e.getBoundingClientRect(); return `${nameOf(e)}@${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
  });
}

/** 会場の人の並びで、右に1列ぶん以上の空きが残っていないか(2段以上並んでいるときだけ)。 @param {import('playwright').Page} page */
export function readColumnGap(page) {
  return page.evaluate(() => {
    const out = [];
    const cells = [...document.querySelectorAll('.nlsb-seat:not(.nlsb-is-empty), .nlsb-vgrid-unit')];
    // 段ごと(同じ親)に見る。人が少なくて1行に収まっている段は、空きではない
    for (const host of new Set(cells.map((c) => c.parentElement))) {
      if (!host || !host.getClientRects().length) continue;
      const rects = cells.filter((c) => c.parentElement === host).map((c) => c.getBoundingClientRect()).filter((r) => r.width > 20);
      if (rects.length < 2) continue;
      const box = host.getBoundingClientRect();
      // 名前の長さで1人の幅が違うので、次の段の先頭の人が前の段の空きに入るかで見る
      const cs = getComputedStyle(host);
      const blank = box.right - (parseFloat(cs.paddingRight) || 0) - Math.max(...rects.map((r) => r.right));
      const fits = rects.some((r, i) => i > 0 && r.top >= rects[i - 1].bottom && r.width + (parseFloat(cs.columnGap) || 0) + 1 < blank);
      out.push({
        sel: `.${String(host.getAttribute('class') || '').trim().split(/\s+/).pop()}`,
        rows: new Set(rects.map((r) => Math.round(r.top / 8))).size,
        cells: rects.length,
        blank: Math.round(blank),
        cellWidth: Math.round(Math.min(...rects.map((r) => r.width))),
        fits,
      });
    }
    return out;
  });
}

/** @param {{ sel: string, rows: number, cells: number, blank: number, cellWidth: number, fits: boolean }[]} gaps */
export function judgeColumnGap(gaps) {
  if (!gaps?.length) return { mark: '—', detail: '人の並びが無い' };
  const bad = gaps.filter((g) => g.rows >= 2 && g.fits);
  return { mark: bad.length ? '×' : '○', detail: gaps.map((g) => `${g.sel} ${g.rows}段 右の空き ${g.blank}px(1人 ${g.cellWidth}px)`).join('、') };
}
