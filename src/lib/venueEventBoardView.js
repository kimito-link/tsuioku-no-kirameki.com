/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場に出す「イベント順位」の材料を、全サービス同じ形にそろえる変換と、画面の文字の組み立て
 * 【この箱に入らないもの】fetch / storage / DOM(src/extension/venueEventBoard.js)・各サービスの応答の読み取り(eventStandingParsers.js)
 *
 * 2026-12-27 りんく「会場モードに イベント関連のランキングをだすのはこれからですか?」「どのプラットフォームでもそうですよ」。
 *   数は公式の値だけ。公式が隠している pt と、ページに順位が無いサービスは何も出さない(推定しない)。
 */
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { faceInsteadOfSilhouette } from './avatarFallbackFromUrl.js';
import { buildEventLiveBoardModel, formatJstHm } from './eventLiveBoardModel.js';
import { noteFaceName } from './letterFace.js';
import { ageMsOf, toEpochMs } from './timeAuthority.js';

export const VENUE_EVENT_BOARD_ROWS = 3;
/** これより古い値には、いつの値かを見出しに出す */
export const VENUE_EVENT_BOARD_OLD_MS = 10 * 60_000;

/**
 * @typedef {{ id: string, name: string, rank: number, point: number | null, thumbnailUrl?: string }} EventBoardPerson
 * @typedef {{
 *   service: string, eventName: string, scope: string, unit: string, fetchedAt: number, selfId: string,
 *   self: { rank: number, point: number | null, toNext: number | null, toNextKind: 'pass' | 'diff' } | null,
 *   rows: EventBoardPerson[],
 * }} VenueEventBoardData scope: イベント全体の順位でないときの範囲の名前(部門・ブロック)
 * @typedef {{
 *   heading: string, title: string,
 *   self: { rank: string, point: string, next: string } | null,
 *   rows: Array<{ rank: number, name: string, value: string, thumbnailUrl: string, faceKey: string, isSelf: boolean }>,
 *   sig: string,
 * }} VenueEventBoardView
 */

/** @param {unknown} v */
const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : null);

/** @type {Readonly<Record<string, string>>} */
const SERVICE_NAME = Object.freeze({ whowatch: 'ふわっち', showroom: 'SHOWROOM', mixch: 'ミクチャ' });

/**
 * ふわっち・SHOWROOM・ミクチャ(extension-youtube/src/eventStandingReader.js の結果)
 * @param {Array<{ standing: import('./platform/eventStandingParsers.js').Standing, rows?: EventBoardPerson[], fetchedAt: number }>} cards
 * @param {string} selfId
 * @returns {VenueEventBoardData[]}
 */
export function eventBoardsFromStandings(cards, selfId) {
  return cards.map(({ standing: s, rows, fetchedAt }) => ({
    service: SERVICE_NAME[s.platform] || '',
    eventName: s.eventName,
    scope: s.scope === 'event' ? '' : s.group || (s.scope === 'block' ? 'ブロック内' : '部門内'),
    unit: s.unit || 'pt',
    fetchedAt,
    selfId,
    self: s.rank == null ? null : { rank: s.rank, point: s.point, toNext: s.toNext, toNextKind: s.toNextKind === 'pass' ? 'pass' : 'diff' },
    rows: rows || [],
  }));
}

/**
 * ニコ生(`nls_event_score_ranking_<lv>`)。数の決まりは横の欄のイベント💎ボードと同じ buildEventLiveBoardModel。
 * @param {unknown} data
 * @param {string} liveId
 * @param {(eventKey: string) => import('./eventLiveBoardModel.js').ServerAnnotation | null} [annotationOf] サーバーの注記(年間の順位かどうか)
 * @returns {VenueEventBoardData[]}
 */
export function eventBoardsFromNicoStore(data, liveId, annotationOf = () => null) {
  const d = /** @type {any} */ (data);
  if (!d || typeof d !== 'object' || (d.liveId && String(d.liveId).toLowerCase() !== liveId)) return [];
  const old = d.selfStatus; // 参加イベントの一覧を読めなかった回は、1つ目のイベントの分だけある
  const events = Array.isArray(d.events) && d.events.length
    ? d.events
    : [{ key: '', title: old?.eventName, self: old && { rank: old.rank, score: old.score, scoreToNext: old.diffToNext }, rows: d.rows, gotAt: d.capturedAt }];
  return events.filter((/** @type {any} */ e) => e && typeof e === 'object').map((/** @type {any} */ e) => {
    /** @type {any[]} */
    const people = (Array.isArray(e.rows) ? e.rows : []).filter((/** @type {any} */ r) => r && (r.id || r.userId) && count(r.rank));
    const m = buildEventLiveBoardModel({ ...e, rows: people, gotAt: toEpochMs(e.gotAt || d.capturedAt) }, annotationOf(String(e.key || '')));
    return {
      service: 'ニコ生',
      eventName: m.title,
      // 開催中の表が年間の合計のイベントがある(横の欄と同じ見分け)。イベントだけの順位として出さない
      scope: m.separate ? '年間' : '',
      unit: '💎',
      fetchedAt: m.gotAt,
      selfId: m.self?.id || '',
      self: m.self && { rank: m.self.rank, point: m.self.score, toNext: m.self.toNext, toNextKind: 'diff' },
      rows: people.map((r) => ({ id: String(r.id || r.userId), name: String(r.name || ''), rank: r.rank, point: count(r.score), thumbnailUrl: String(r.thumbnailUrl || '') })),
    };
  });
}

/**
 * @param {VenueEventBoardData | null | undefined} board
 * @param {number} nowMs
 * @returns {VenueEventBoardView | null} 順位が1つも無ければ null(出さない)
 */
export function buildVenueEventBoardView(board, nowMs) {
  if (!board) return null;
  const amount = (/** @type {number | null} */ n) => {
    if (n == null) return '';
    const digits = n.toLocaleString('ja-JP');
    return board.unit === '💎' ? `💎${digits}` : `${digits}${board.unit}`;
  };
  const rows = board.rows
    .filter((r) => r.name && r.rank > 0)
    .slice(0, VENUE_EVENT_BOARD_ROWS)
    .map((r) => {
      const faceKey = board.service === 'ニコ生' ? r.id : `name:${r.name}`; // 他サービスの番号をニコニコの利用者番号と取り違えない
      noteFaceName(faceKey, r.name);
      return {
        rank: r.rank,
        name: r.name,
        value: amount(r.point),
        thumbnailUrl: /^https:\/\//.test(r.thumbnailUrl || '') ? faceInsteadOfSilhouette(r.thumbnailUrl, faceKey) : anonymousIdenticonDataUrl(faceKey),
        faceKey,
        isSelf: !!board.selfId && r.id === board.selfId,
      };
    });
  const s = board.self;
  if (!rows.length && !s) return null;
  const self = s && {
    rank: `${s.rank.toLocaleString('ja-JP')}位`,
    point: amount(s.point),
    next: s.rank > 1 && s.toNext != null ? `${s.toNextKind === 'pass' ? '次まであと' : '1つ上と差'} ${amount(s.toNext)}` : '',
  };
  const at = formatJstHm(board.fetchedAt);
  const old = (ageMsOf(board.fetchedAt, nowMs) || 0) > VENUE_EVENT_BOARD_OLD_MS ? `（${at} の値）` : '';
  // いくつも出ている配信で、どれの順位か見て分かるように、部門とイベントの名前まで(長ければ画面の側で切る)
  const heading = [`イベント順位${old}`, board.scope, board.eventName.replace(board.scope, '').trim()].filter(Boolean).join('・');
  const title = [board.eventName, `${board.service}公式の値`, at && `${at} 取得`].filter(Boolean).join('\n');
  return { heading, title, self, rows, sig: JSON.stringify([heading, board.eventName, self, rows]) };
}
