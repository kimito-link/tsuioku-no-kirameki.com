/** open-speed-verdict.mjs — open-speed-check.mjs の生の数字から ○ × — を決める(ブラウザを使わない部分)。
 *  —は「確かめられなかった」。理由を必ず書き、○に数えない。 */

/** 開いてから、ここまでに出ていれば○(秒)。会社PC の本物のページで測った値に余裕を足した上限 */
export const LIMITS = Object.freeze({ entry: 10, record: 20, panel: 5 });

export const CHECKS = Object.freeze(['会場の入口', '記録', '横の欄', '前のタブへ戻る', '開く・閉じる']);

const sec = (/** @type {number} */ n) => `${n.toFixed(1)} 秒`;

/**
 * 横の欄がそのページのものか。サービスと、画面に出ている題名・配信者名の両方で見る
 * (iframe の住所だけでは、中身が前の配信のままの不具合を見逃す)。
 * @param {{ site?: string, title?: string, name?: string }} panel
 * @param {{ site: string, title: string }} page
 * @returns {boolean}
 */
export function panelShowsPage(panel, page) {
  if (!panel || panel.site !== page.site) return false;
  const flat = (/** @type {unknown} */ s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const where = flat(page.title);
  return [panel.title, panel.name].map(flat).some((s) => s.length >= 2 && (where.includes(s) || where.includes(s.slice(0, 12))));
}

/**
 * @param {{
 *   blocked?: string, live: boolean,
 *   entrySec?: number | null, firstRecordSec?: number | null, records?: number | null, endSec?: number,
 *   panelSec?: number | null, panelSeen?: string, returnSec?: number | null, returnFrom?: string,
 *   opened?: boolean, closed?: boolean, reopened?: boolean,
 * }} raw
 * @returns {Record<string, { mark: '○' | '×' | '—', detail: string }>}
 */
export function openSpeedVerdict(raw) {
  /** @type {Record<string, { mark: '○' | '×' | '—', detail: string }>} */
  const out = {};
  if (raw.blocked) {
    for (const n of CHECKS) out[n] = { mark: '—', detail: raw.blocked };
    return out;
  }
  const within = (/** @type {number | null | undefined} */ s, /** @type {number} */ max, /** @type {string} */ never) =>
    s == null ? { mark: /** @type {const} */ ('×'), detail: never } : { mark: s <= max ? /** @type {const} */ ('○') : /** @type {const} */ ('×'), detail: sec(s) };

  out['会場の入口'] = within(raw.entrySec, LIMITS.entry, `${raw.endSec} 秒待っても出ない`);
  out['記録'] = within(raw.firstRecordSec, LIMITS.record, `${raw.endSec} 秒で 0 件`);
  if (raw.firstRecordSec != null) out['記録'].detail += `で最初の記録・${raw.endSec} 秒で ${raw.records} 件`;
  else if (!raw.live) out['記録'] = { mark: '—', detail: `${raw.endSec} 秒で 0 件(動画にコメントがあるかは画面で確かめる)` };
  out['横の欄'] = within(raw.panelSec, LIMITS.panel, `このページの中身にならない(${raw.panelSeen || '何も出ない'})`);
  out['前のタブへ戻る'] = raw.returnFrom ? within(raw.returnSec, LIMITS.panel, `${raw.returnFrom} の中身に戻らない`) : { mark: '—', detail: '最初の1件で、戻る先が無い' };
  const steps = [['開く', raw.opened], ['閉じる', raw.closed], ['もう一度開く', raw.reopened]].filter(([, ok]) => !ok).map(([n]) => n);
  out['開く・閉じる'] = raw.entrySec == null ? { mark: '—', detail: '入口が出ない' } : { mark: steps.length ? '×' : '○', detail: steps.length ? `できない: ${steps.join('・')}` : '' };
  return out;
}
