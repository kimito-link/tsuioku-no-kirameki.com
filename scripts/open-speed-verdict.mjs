/** open-speed-verdict.mjs — open-speed-check.mjs の生の数字から ○ × — を決める(ブラウザを使わない部分)。
 *  —は「確かめられなかった」。理由を必ず書き、○に数えない。 */

/** 開いてから、ここまでに出ていれば○(秒)。会社PC の本物のページで測った値に余裕を足した上限。
 *  site は横の欄がそのサービスへ替わるまで、panel は題名か配信者名まで出るまで(ページ自身の読み込みを含む) */
export const LIMITS = Object.freeze({ entry: 10, record: 20, site: 5, panel: 10, back: 5 });

export const CHECKS = Object.freeze(['会場の入口', '記録', '横の欄', '前のタブへ戻る', '開く・閉じる', '出ている人', '配信者の顔']);

/** 1件目は戻る先が無くて当たり前なので、確かめ残しに数えない */
const NO_WAY_BACK = '最初の1件で、戻る先が無い';

/** 会場の見出し「会場参加者 52人 ・ ほか 20人」から参加者の人数だけを読む @param {unknown} title @returns {number} */
export const venuePeopleOf = (title) => Number(String(title || '').match(/会場参加者\s*([\d,]+)人/)?.[1].replaceAll(',', '') || 0);

/** 終了コード。×があれば1、確かめられなかったものだけなら2 @param {ReadonlyArray<Record<string, { mark: string, detail: string }>>} all @returns {0 | 1 | 2} */
export function exitCodeOf(all) {
  const cells = all.flatMap((checks) => Object.values(checks));
  if (cells.some((c) => c.mark === '×')) return 1;
  return cells.some((c) => c.mark === '—' && c.detail !== NO_WAY_BACK) ? 2 : 0;
}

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
 *   siteSec?: number | null, panelSec?: number | null, panelSeen?: string, returnSec?: number | null, returnFrom?: string,
 *   noChat?: string, covered?: string, people?: number, venuePeople?: number, casterFace?: string,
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
  else if (raw.noChat) out['記録'] = { mark: '—', detail: raw.noChat };
  else if (!raw.live) out['記録'] = { mark: '—', detail: `${raw.endSec} 秒で 0 件(動画にコメントがあるかは画面で確かめる)` };
  out['横の欄'] = within(raw.panelSec, LIMITS.panel, `このページの中身にならない(${raw.panelSeen || '何も出ない'})`);
  if (raw.panelSec != null && Number(raw.siteSec) > LIMITS.site) out['横の欄'] = { mark: '×', detail: `サービスが替わるまで ${sec(Number(raw.siteSec))}` };
  out['前のタブへ戻る'] = raw.returnFrom ? within(raw.returnSec, LIMITS.back, `${raw.returnFrom} の中身に戻らない`) : { mark: '—', detail: NO_WAY_BACK };
  const steps = [['開く', raw.opened], ['閉じる', raw.closed], ['もう一度開く', raw.reopened]].filter(([, ok]) => !ok).map(([n]) => n);
  out['開く・閉じる'] = raw.entrySec == null ? { mark: '—', detail: '入口が出ない' } : raw.covered ? { mark: '—', detail: raw.covered } : { mark: steps.length ? '×' : '○', detail: steps.length ? `できない: ${steps.join('・')}` : '' };
  // 件数だけ増えて、書いた人が1人も出ない不具合を見逃さない
  if (!raw.records) out['出ている人'] = { mark: '—', detail: '記録が無い' };
  else {
    const empty = !raw.people || (raw.opened && !raw.venuePeople);
    out['出ている人'] = { mark: empty ? '×' : raw.opened ? '○' : '—', detail: `横の欄 ${raw.people ?? 0} 人・会場 ${raw.opened ? `${raw.venuePeople ?? 0} 人` : '開けない'}` };
  }
  out['配信者の顔'] = raw.casterFace ? { mark: raw.casterFace === '本人' ? '○' : '×', detail: raw.casterFace === '本人' ? '' : '「未取得」のまま' } : { mark: '—', detail: '配信者のカードが出ていない' };
  return out;
}
