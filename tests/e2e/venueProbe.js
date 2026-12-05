/**
 * 会場(視聴ページの中・.nlsb-toggle で開く)の状態を、全サービス共通の形で読み取る計器。
 * 2026-12-05 りんく「全部の機能がちゃんと動くようになってから動画・申請」→ 会場の全機能を全サービスで確かめる。
 * 見た目をりんくに聞かず、DOM と storage の計器で判定する([[feedback-instrument-not-ask]])。
 */

/** 会場の今の状態(席・吹き出し・気持ちの色・PICK UP・数字の帯・壊れ画像)。 */
export function readVenueState(page) {
  return page.evaluate(() => {
    const q = (/** @type {string} */ s) => Array.from(document.querySelectorAll(s));
    const txt = (/** @type {Element | null | undefined} */ e) => String(e?.textContent || '').replace(/\s+/g, ' ').trim();
    const root = document.querySelector('.nlsb-root');
    const seats = q('.nlsb-seat').filter((s) => !s.classList.contains('nlsb-is-empty'));
    const imgs = q('.nlsb-root img').filter((i) => /** @type {HTMLElement} */ (i).offsetParent !== null);
    const broken = imgs.filter((i) => /** @type {HTMLImageElement} */ (i).complete && /** @type {HTMLImageElement} */ (i).naturalWidth === 0).map((i) => /** @type {HTMLImageElement} */ (i).src.slice(0, 120));
    const strip = document.querySelector('.nlsb-stat-strip');
    /** @type {Record<string, string>} */
    const stats = {};
    for (const c of strip?.querySelectorAll('[data-stat]') || []) stats[c.getAttribute('data-stat') || ''] = txt(c.querySelector('.nlsb-stat__val'));
    const pickup = document.querySelector('.nlsb-pickup');
    return {
      open: !!root && document.documentElement.classList.contains('nlsb-venue-open'),
      seatCount: seats.length,
      seatNames: seats.map((s) => txt(s.querySelector('.nlsb-seat-name, [class*="name"]')) || txt(s)).slice(0, 40),
      seatRects: seats.slice(0, 3).map((s) => { const r = s.getBoundingClientRect(); const cs = getComputedStyle(s); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), cs.visibility, cs.opacity, cs.display]; }),
      stageRect: (() => { const st = document.querySelector('.nlsb-stage'); if (!st) return null; const r = st.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })(),
      emptyMsgVisible: (() => { const e = /** @type {HTMLElement|null} */ (document.querySelector('.nlsb-empty-message')); return !!e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; })(),
      seatToned: seats.filter((s) => /** @type {HTMLElement} */ (s).dataset.emotion).length,
      laneCells: q('.nl-story-userlane-cell').length,
      laneNames: q('.nl-story-userlane-cell').map((c) => txt(c)).slice(0, 40),
      bubbles: q('.nlsb-bubble').map((b) => ({ text: txt(b.querySelector('.nlsb-bubble-text')), who: txt(b.querySelector('.nlsb-bubble-who')), emotion: /** @type {HTMLElement} */ (b).dataset.emotion || '' })),
      pickup: pickup ? { empty: pickup.hasAttribute('data-empty'), body: txt(pickup.querySelector('.nlsb-pickup__body')), meta: txt(pickup.querySelector('.nlsb-pickup__meta')) } : null,
      strip: strip ? { source: strip.getAttribute('data-source'), stale: strip.getAttribute('data-stale'), stats } : null,
      brokenImgs: broken,
      emptyMessage: txt(document.querySelector('.nlsb-empty-message')),
      title: txt(document.querySelector('.nlsb-title')),
      centerTitle: txt(document.querySelector('.nlsb-center-title')),
    };
  });
}

/** 視聴ページの会場ボタンを押して開く。 */
export async function openInlineVenue(page) {
  await page.bringToFront();
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('nlsb-venue-open'), null, { timeout: 15_000 });
}

/** 吹き出しの効果音の計器(会場が書く)。 */
export async function readGiftEffectDiag(sw) {
  return sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(all)) if (/gift.?effect.?diag/i.test(k)) out[k] = v;
    return out;
  });
}
