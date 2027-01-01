/** 終了確認済みニコ生の表示。既存の再描画/読込から呼ぶだけ。新しい監視・タイマー・通信・storage書込なし。 */
import { buildNicoTimeshiftModel, isConfirmedNicoTimeshift } from '../lib/niconico/nicoTimeshift.js';
import { videoCommentsDetailHtml } from '../lib/videoWatch/videoCommentDetail.js';
import { pageCaptureGaugeInnerHtml } from '../lib/pageCaptureGauge.js';
import { emotionHeatmapLegendInnerHtml } from '../lib/commentEmotionHeatmap.js';
import { nicoadContribStorageKey } from '../lib/nicoadContributionRankingApi.js';
import { readStoredGiftEvents } from '../lib/giftItemlessCollapse.js';
import { appendPageUi } from '../lib/noPageTranslate.js';
import { escapeHtml } from '../shared/html/escape.js';
import { isNiconicoAnonymousUserId } from '../lib/nicoAnonymousDisplay.js';

/** @param {any} p */
function personHtml(p) {
  // 保存・導出できたアイコン(https の本人アイコン、または埋め込み画像)を出す。読めなければ従来どおり個別の identicon に戻す(error で差し替え)。
  const savedIcon = typeof p.avatarUrl === 'string' && (/^https:\/\//i.test(p.avatarUrl) || /^data:image\/(?:png|jpeg|webp|svg\+xml);/i.test(p.avatarUrl)) ? p.avatarUrl : '';
  const img = `<img src="${escapeHtml(savedIcon || p.fallback)}" data-timeshift-fallback="${escapeHtml(p.fallback)}" alt="" width="32" height="32" loading="lazy" referrerpolicy="no-referrer">`;
  // 匿名の hashed ID・a: は本人の ID ではないので並べない(匿名NNN だけを正直に出す)。ID の無い送り主は従来どおり「IDは未取得」。
  const hideId = !!p.id && isNiconicoAnonymousUserId(p.id);
  const label = `${escapeHtml(p.name)}${hideId ? '' : ` <small>${escapeHtml(p.id || 'IDは未取得')}</small>`}`;
  return `${img} ${p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">${label}</a>` : `<span>${label}</span>`}`;
}

/** @param {ReturnType<typeof buildNicoTimeshiftModel>} m */
export function nicoTimeshiftHtml(m) {
  if (!m) return '';
  const number = (/** @type {number|null} */ n, /** @type {string} */ unit = '') => n == null ? '未計測' : `${n.toLocaleString('ja-JP')}${unit}`;
  const facts = `来場 ${number(m.official.visitors)} ・ 公式コメント ${number(m.official.comments)} ・ ギフト ${number(m.official.gifts, 'pt')} ・ 広告 ${number(m.official.ads, 'pt')}`;
  const commentHtml = (/** @type {any} */ c) => `<div class="nls-ts-emotion" style="border-left:5px solid ${escapeHtml(c.emotion.color)};padding-left:8px" data-timeshift-comment-id="${escapeHtml(c.id)}" data-emotion="${escapeHtml(c.emotion.kind)}"><span>${escapeHtml(c.emotion.icon)} ${escapeHtml(c.emotion.label)}</span>${videoCommentsDetailHtml([c]).replace('この動画で書いたこと', 'このタイムシフトで書いたこと')}</div>`;
  const people = m.people.map((p) => `<section class="nls-ts-person"><header>${personHtml(p)}</header>` +
    p.comments.slice(0, 3).map(commentHtml).join('') +
    (p.comments.length > 3 ? `<details data-ts-fold="person:${escapeHtml(p.key)}"><summary>ほか ${p.comments.length - 3} 行</summary>${p.comments.slice(3).map(commentHtml).join('')}</details>` : '') + '</section>').join('');
  const refs = m.comments.filter((c) => c.referenceNo).map((c) => `<li>${escapeHtml(c.text)} → ${escapeHtml(`>>${c.referenceNo}`)}${c.referenceResolved ? '（取得済み本文への参照）' : '（参照先の本文は未取得）'}</li>`).join('');
  const support = m.support.map((g) => `<li>${personHtml(g.person)} ${escapeHtml(g.name)} ${number(g.points, 'pt')}</li>`).join('');
  return `<h3>このタイムシフトのデータ</h3><p>${facts}</p>` +
    `<p>表示対象は直近200行・最大24人です。全件取得の完了を意味しません。返信欄は本文中の番号参照です。</p>` +
    (!m.known ? '<p role="status">本文は未計測です。既存の記録が取得できると表示します。</p>' : !people ? '<p>取得済み範囲に表示できる本文はありません。</p>' : people) +
    (refs ? `<details data-ts-fold="refs"><summary>本文の番号参照</summary><ul>${refs}</ul></details>` : '') +
    (support ? `<section><h4>取得済みのギフト</h4><ul>${support}</ul></section>` : '') +
    (m.ads.length ? `<section><h4>取得済みの広告ランキング</h4><ul>${m.ads.map((a) => `<li>${personHtml(a.person)} ${number(a.points, 'pt')}</li>`).join('')}</ul></section>` : '') +
    emotionHeatmapLegendInnerHtml() + pageCaptureGaugeInnerHtml(m.gauge);
}

/** @param {{document: Document, parent: Element, venue?: boolean, getLiveId?: ()=>string, before?: Element, storage?: any}} opts */
export function createNicoTimeshiftSurface(opts) {
  /** @type {any} */ let snapshot = null;
  /** @type {any[]|null} */ let rows = null;
  let readState = 'missing';
  /** @type {any[]|null} */ let gifts = null;
  /** @type {any[]|null} */ let ads = null;
  let generation = 0;
  let supportRevision = 0;
  let adRevision = 0;
  let readSupport = false;
  let liveId = '';
  /** @type {HTMLElement|null} */ let element = null;
  let signature = '';
  // 何の折りたたみを開いているか。描き直しでも、終了の証拠が一度読めずに消えたあとでも、番組が同じ間は覚える。
  /** @type {Map<string|undefined, boolean>} */ const folds = new Map();
  const rememberFolds = () => { element?.querySelectorAll('details').forEach((d) => folds.set(d.dataset.tsFold, d.open)); };
  // 見出しを押してから離すまでの間に描き直すと、押した見出しが入れ替わって開かない。離して開閉が済んだ次のコマで描く。
  let pressing = false;
  const release = () => { pressing = false; paint(); };
  const released = () => { opts.document.defaultView?.requestAnimationFrame(release); };
  /** @param {Event} event */
  const press = (event) => {
    if (!(/** @type {Element|null} */ (event.target)?.closest?.('summary'))) return;
    pressing = true;
    for (const type of ['pointerup', 'pointercancel']) opts.document.addEventListener(type, released, { once: true, capture: true });
    opts.document.defaultView?.addEventListener('blur', released, { once: true });
  };
  // 会場の右の詳細は最初は折りたたむ(開いたままだと席に重なって隠す)。人が開いた・閉じた状態は、描き直しでも番組が同じ間は覚える。
  let venueDetailOpen = false;
  // 狭い画面(<=720px)で開いている間は席のスクロール枠の先頭へ移して重ねない。
  // 広い画面で開いている間は右に置き、親(.nlsb-stage)へ nls-ts-detail-open を付けて右余白を空け、席や案内と重ねない。
  const NARROW_VENUE_DETAIL_MAX_WIDTH = 720;
  const VENUE_DETAIL_FLOAT_CSS = 'position:absolute;right:8px;top:80px;max-height:calc(100% - 110px);width:min(380px,45vw);box-sizing:border-box;overflow:auto;z-index:30;background:#fffaf0;color:#30251c;padding:10px;pointer-events:auto;';
  const VENUE_DETAIL_FLOW_CSS = 'position:static;right:auto;top:auto;max-height:none;width:auto;box-sizing:border-box;margin:0 0 8px;overflow:visible;z-index:auto;background:#fffaf0;color:#30251c;padding:10px;pointer-events:auto;border-radius:8px;';
  /** @type {HTMLElement|null} */ let venueHomeParent = null;
  /** @type {Node|null} */ let venueHomeNext = null;
  const layoutVenueDetail = () => {
    if (!opts.venue || !element) return;
    const win = opts.document.defaultView;
    const vw = win ? win.innerWidth : 0;
    const narrowOpen = venueDetailOpen && vw > 0 && vw <= NARROW_VENUE_DETAIL_MAX_WIDTH;
    const seats = narrowOpen ? opts.document.querySelector('#nlsb-venue-root .nlsb-seats') : null;
    if (seats) {
      // 席のスクロールする入れ物の先頭に置く。会場の高さは変えず、詳細は自分の中でスクロールし、席はその下に続いて見える。
      if (element.parentElement !== seats) { venueHomeParent = element.parentElement; venueHomeNext = element.nextSibling; seats.insertBefore(element, seats.firstChild); }
    } else if (venueHomeParent && element.parentElement !== venueHomeParent) {
      venueHomeParent.insertBefore(element, venueHomeNext && venueHomeNext.parentNode === venueHomeParent ? venueHomeNext : null);
    }
    const wideOpen = venueDetailOpen && !seats;
    opts.parent.classList?.toggle?.('nls-ts-detail-open', wideOpen);
    const want = seats ? VENUE_DETAIL_FLOW_CSS : VENUE_DETAIL_FLOAT_CSS;
    if (element.style.cssText !== want) element.style.cssText = want;
  };
  if (opts.venue && opts.document.defaultView) opts.document.defaultView.addEventListener('resize', () => layoutVenueDetail());
  const clear = () => { rememberFolds(); pressing = false; if (opts.venue) opts.parent.classList?.remove?.('nls-ts-detail-open'); element?.remove(); element = null; signature = ''; };
  const paint = () => {
    if (opts.getLiveId && opts.getLiveId() !== liveId) { snapshot = null; rows = null; gifts = null; clear(); return; }
    if (pressing) return;
    const model = buildNicoTimeshiftModel({ snapshot, liveId, rows, readState, gifts: gifts && readStoredGiftEvents(gifts), ads });
    if (!model) { clear(); return; }
    const html = nicoTimeshiftHtml(model);
    if (signature === html) return;
    signature = html;
    if (!element) {
      element = opts.document.createElement('section');
      element.className = 'nls-ts-surface';
      element.setAttribute('data-timeshift-live-id', liveId);
      element.style.cssText = opts.venue
        ? VENUE_DETAIL_FLOAT_CSS
        : 'margin:8px 0;padding:10px;background:#fffaf0;color:#30251c;border:1px solid #cbbda5;border-radius:8px;max-height:65vh;overflow:auto;';
      element.addEventListener('error', (event) => {
        const target = /** @type {HTMLImageElement|null} */ (event.target);
        const fallback = target?.getAttribute?.('data-timeshift-fallback');
        if (fallback && target?.tagName === 'IMG') { target.removeAttribute('data-timeshift-fallback'); target.src = fallback; }
      }, true);
      element.addEventListener('pointerdown', press);
      appendPageUi(opts.parent, element, opts.before || null);
    }
    // 描き直しても開閉を保つ。新しい順に人が並び替わるので、順番ではなく何の折りたたみかで戻す。
    rememberFolds();
    element.innerHTML = opts.venue ? `<details data-ts-fold="venue"${venueDetailOpen ? ' open' : ''}><summary>タイムシフトの詳細（折りたたみ）</summary>${html}</details>` : html;
    Array.from(element.querySelectorAll('details')).forEach((d) => { d.open = folds.get(d.dataset.tsFold) ?? d.open; });
    if (opts.venue) {
      const outer = element.querySelector(':scope > details');
      if (outer) {
        venueDetailOpen = /** @type {HTMLDetailsElement} */ (outer).open;
        if (!outer.hasAttribute('data-ts-toggle-wired')) {
          outer.setAttribute('data-ts-toggle-wired', '1');
          outer.addEventListener('toggle', () => { venueDetailOpen = /** @type {HTMLDetailsElement} */ (outer).open; layoutVenueDetail(); });
        }
      }
      layoutVenueDetail();
    }
  };
  // 終了証拠の取得後だけ既存保存を一度読む。通知の無い古い番組でも初期表示できる。
  const readSupportOnce = () => {
    const store = opts.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
    if (readSupport || !store?.get || !isConfirmedNicoTimeshift(snapshot, liveId)) return;
    readSupport = true;
    const id = liveId; const gen = generation; const rev = supportRevision; const adRev = adRevision;
    const giftKey = `nls_gift_events_${id}`; const adKey = nicoadContribStorageKey(id);
    try {
      void Promise.resolve(store.get([giftKey, adKey])).then((bag) => {
        if (gen !== generation || id !== liveId || (opts.getLiveId && id !== opts.getLiveId()) || !isConfirmedNicoTimeshift(snapshot, id)) return;
        if (supportRevision === rev && Array.isArray(bag?.[giftKey])) gifts = bag[giftKey];
        const ad = bag?.[adKey];
        if (adRevision === adRev && ad?.liveId === id && ad.lastOk === true && Array.isArray(ad.rows)) ads = ad.rows;
        paint();
      }).catch(() => { /* 読めない値を0で埋めない。既存の記録と表示を保持 */ });
    } catch { /* storage使用不能=未計測 */ }
  };
  return {
    /** @param {any} input */
    update(input) {
      if (opts.getLiveId && input.liveId !== opts.getLiveId()) return;
      if (input.liveId !== liveId) { generation++; readSupport = false; liveId = input.liveId; snapshot = null; rows = null; gifts = null; ads = null; clear(); folds.clear(); }
      if (Object.hasOwn(input, 'snapshot')) snapshot = input.snapshot;
      if (Object.hasOwn(input, 'rows')) {
        rows = input.append ? [...(rows || []), ...input.rows].slice(-200) : input.rows;
        readState = input.readState || 'storage_ok';
      }
      if (Array.isArray(input.gifts)) { gifts = input.gifts; supportRevision++; }
      paint(); readSupportOnce();
    },
    isTimeshift: () => isConfirmedNicoTimeshift(snapshot, liveId),
    /** 既存のstorage変更通知からだけ反映。新しい購読は作らない。 @param {any} changes @param {string} area */
    storageChanges(changes, area) {
      if (area !== 'local' || !isConfirmedNicoTimeshift(snapshot, liveId)) return;
      if (opts.getLiveId && liveId !== opts.getLiveId()) return;
      let changed = false;
      const gift = changes?.[`nls_gift_events_${liveId}`];
      if (gift) { supportRevision++; gifts = Array.isArray(gift.newValue) ? gift.newValue : null; changed = true; }
      const ad = changes?.[nicoadContribStorageKey(liveId)];
      if (ad) { adRevision++; const v = ad.newValue; ads = v?.liveId === liveId && v.lastOk === true && Array.isArray(v.rows) ? v.rows : null; changed = true; }
      if (changed) paint();
    },
    /** @param {any} source */
    source(source) {
      const id = opts.getLiveId ? opts.getLiveId() : source?.snapshot?.liveId || '';
      if (id !== liveId) this.update({ liveId: id, snapshot: null, rows: null, readState: 'missing' });
      if (source?.snapshot?.liveId && source.snapshot.liveId !== id) return source;
      this.update({ liveId: id, snapshot: source?.snapshot || null });
      return source;
    },
    clear
  };
}

const panels = new WeakMap();
/** @param {{ document: Document, snapshot: any, liveId: string, rows: readonly any[], readState: string, gifts?: readonly any[] }} input */
export function renderNicoTimeshiftPanel(input) {
  const doc = input.document;
  const anchor = doc.getElementById('devMonitorDetails') || doc.getElementById('pageCaptureGauge');
  const parent = anchor?.parentElement;
  if (!parent) return;
  let surface = panels.get(doc);
  if (!surface) {
    if (!isConfirmedNicoTimeshift(input.snapshot, input.liveId)) return;
    surface = createNicoTimeshiftSurface({ document: doc, parent, before: anchor });
    panels.set(doc, surface);
  }
  surface.update(input);
}

/** @param {Document} doc @param {any} changes @param {string} area */
export function updateNicoTimeshiftPanelFromStorage(doc, changes, area) {
  panels.get(doc)?.storageChanges(changes, area);
}
