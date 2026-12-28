/**
 * 会場モードの「数字の帯」(2026-11-09 りんく「これを会場モードでもいれたほうが利便性たかい」)。
 *
 * 横の欄(パネル)の上にある数字カード=記録・推定同時接続・来場者数と、公式の5つのチップ
 * (公式コメント・経過・広告pt・ギフトpt)を、会場のヘッダーに1行で出す。
 *
 * ★値は数え直さない(似せて自作しない)。パネルが描いた値をそのまま保存している
 *   「数字カードの鏡」(KEY_STAT_CARDS_MIRROR・statCardsMirror.js)を読んで、同じ文字を出すだけ。
 *   =パネルと会場で数字が食い違わない(AGENTS.md §12.8 の「表示の正本は1本」)。
 * ★パネルが閉じていると鏡が古くなる(鏡は中身が同じでも15秒ごとに書き直されるので、60秒書かれなければ古い)。
 *   そのときは:
 *   - 記録だけは、パネルに頼らず書かれる正本(panel_summary の recordedCount)で動かし続ける
 *   - 経過は時刻がずれるので「—」に戻す
 *   - ほかの数字は最後の値を薄く出し、title で「パネルが閉じていて更新が止まっています」と伝える
 * ★別の配信の鏡は使わない(liveId が違えば無いのと同じ)。
 * ★2026-11-10 りんく「POPをひらかなくても数字がつくようにしてほしい」: パネルが閉じていて鏡が無い/古いときは、
 *   会場が自分で作った写し(opts.selfSnap・venueStatCardsSelf.js が視聴ページの値から、パネルと同じ部品で作る)を使う。
 *   新しい鏡があるあいだは鏡が正(パネルと同じ数字)。
 *
 * chrome 非依存(テスト可能)。DOM は document 互換のものを引数で受ける。
 *
 * @module venueStatStrip
 */

import { isLoadingText, setTextWithLoading } from './loadingMark.js';
import { ageMsOf } from './timeAuthority.js';
import { resolveRecordsCountForDisplay, parseDisplayCountText } from './displayRecordedCount.js';
import { venueItemsForPlatform } from './platform/platformMetrics.js';
import { estimateNiconicoGiftSpendJpy, formatEstimatedViewerSpendDisplay, formatStreamerTakeHomeDisplay } from './estimatedViewerSpend.js';
import { venueVideoPageFromUrl } from './videoWatch/vodWatchUrl.js';
import { ATMOSPHERE_COMPACT_CSS, ATMOSPHERE_HOST_ATTR, paintAtmosphereHost } from './atmosphereBalanceRender.js';
import { statTextHasNoObtainableNumber } from './liveStatValuePlaceholder.js';

/** 鏡がこれより古ければ「パネルが閉じている」とみなす[ms](鏡は中身が同じでも15秒ごとに書き直される)。 */
/** 数字の帯に出す3キャラの顔(拡張の中の画像)。視聴ページの中の会場はこれを先に blob: へ読んでおく(venue-inline-entry.js)。 */
export const VENUE_STAT_STRIP_FACE_PATHS = Object.freeze({
  link: 'images/yukkuri-charactore-english/link/link-yukkuri-smile-mouth-open.png',
  konta: 'images/yukkuri-charactore-english/konta/kitsune-yukkuri-smile-mouth-open.png',
  tanu: 'images/yukkuri-charactore-english/tanunee/tanuki-yukkuri-smile-mouth-open.png'
});

export const VENUE_STAT_STRIP_STALE_MS = 60_000;
/** 数字の「読み込み中」を出す上限。過ぎたら隠し、数が来たら出す */
export const VENUE_STAT_WAIT_MAX_MS = 30_000;

/** 古いときの説明(title)。 */
export const VENUE_STAT_STRIP_STALE_TITLE =
  '横の欄(パネル)が閉じているため、記録以外の数字の更新が止まっています。パネルを開くとまた動きます';

/**
 * @typedef {{ key: string, label: string, text: string, unit: string, isPlaceholder: boolean, face: ''|'link'|'konta'|'tanu', title?: string }} VenueStatItem
 * @typedef {{ source: 'mirror'|'self'|'fallback'|'none', stale: boolean, ageMs: number|null, items: VenueStatItem[], contentKind?: string }} VenueStatStripModel
 */

const PH = '—';

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {unknown} c @returns {{ text: string, isPlaceholder: boolean }} */
function chipOf(c) {
  const o = c && typeof c === 'object' ? /** @type {{ text?: unknown, isPlaceholder?: unknown }} */ (c) : {};
  const text = str(o.text).trim();
  return text ? { text, isPlaceholder: o.isPlaceholder === true } : { text: PH, isPlaceholder: true };
}

/** @param {unknown} n */
function formatCount(n) {
  if (n == null || n === '') return ''; // Number(null) は 0 = 「取れなかった」を「0件」と出さない
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '';
  try {
    return Math.floor(v).toLocaleString('ja-JP');
  } catch {
    return String(Math.floor(v));
  }
}

/**
 * v0.1.2265: 読み上げを止めておくページの種類。動画(video)とアーカイブ(live_replay = 終わった配信)は、いま届くコメントが無い。
 *   どのサービスも同じ。分からない('')・ライブは止めない(今まで通り)。会場の声と横の欄のボタンが同じ決まりを使う。
 * @param {unknown} contentKind
 */
export function venueVoiceSuspendedKind(contentKind) {
  return contentKind === 'video' || contentKind === 'live_replay';
}

/**
 * v0.1.2267: 種類(contentKind)とページの URL から、この会場で声を出してよいかを決める。
 *   true=出してよい / false=止める / null=まだ分からない(いまの許可のまま)。
 *   ・種類が来ていれば、それで決める(video・live_replay は止める)。
 *   ・種類がまだ空でも、URL で録画・動画のページと分かる(Twitch・Kick・ツイキャス・TikTok)なら、写しが届く前から止める。
 *   ・それ以外で種類が空: YouTube だけ待つ(ライブは 'live' が来る)。ニコ生・Twitch・Kick などのライブは種類が空のままなので、ライブとして出す。
 *   配信を切り替えたときの旧い声・待ちの破棄は、全サービスで setPageTarget が先にやる(ここは再許可だけ)。
 * @param {unknown} contentKind
 * @param {unknown} platform 会場の statPlatform(ニコ生は未指定)
 * @param {unknown} [pageUrl] いまのページの URL(録画・動画の判定に使う。無ければ空)
 * @returns {boolean | null}
 */
export function venueVoicePageGate(contentKind, platform, pageUrl = '') {
  const kind = String(contentKind || '').trim();
  if (kind) return !venueVoiceSuspendedKind(kind);
  if (venueVideoPageFromUrl(pageUrl)) return false;
  return String(platform || '') === 'youtube' ? null : true;
}

/**
 * 動画・録画の帯の「記録」は facts の読み込んだ件数を出す。横の欄の鏡は間をあけて書かれるので、
 * 読み込みの途中は会場の写しの方が進んでいる(2026-12-29 実測: 横の欄 904 件のとき会場 305 件)。多い方を出す。
 * @param {any} facts
 * @param {Array<{ o: any, fresh: boolean }>} sources
 */
function withLatestReadComments(facts, sources) {
  if (!facts || typeof facts !== 'object') return facts;
  const counts = [facts.readComments, ...sources.filter((x) => x.fresh).map((x) => x.o.platformFacts?.readComments)]
    .filter((n) => typeof n === 'number' && Number.isFinite(n));
  return counts.length ? { ...facts, readComments: Math.max(...counts) } : facts;
}

/**
 * 鏡(と記録件数の正本)から、帯に出す8つの数字を決める純関数。
 *
 * @param {any} snap KEY_STAT_CARDS_MIRROR の中身(StatCardsMirrorSnapshot)。null 可
 * @param {{ liveId?: string, nowMs?: number, recordedCount?: number|null, staleMs?: number, selfSnap?: any, mirrorLive?: boolean, platform?: string }} [opts]
 *   recordedCount: panel_summary の recordedCount(selectDisplayRecordedCount 済み)。パネルが閉じていても動く記録件数
 *   selfSnap: 会場が自分で作った写し(同じ形)。鏡が無い/古く、これが同じ配信で新しいときだけ使う
 * @returns {VenueStatStripModel}
 */
export function buildVenueStatStripModel(snap, opts = {}) {
  const liveId = str(opts.liveId).trim().toLowerCase();
  const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
  const staleMs = Number.isFinite(Number(opts.staleMs)) && Number(opts.staleMs) > 0 ? Number(opts.staleMs) : VENUE_STAT_STRIP_STALE_MS;

  /** 同じ配信で、新しい(staleMs 以内)か。別の配信・liveId 不明は使わない(取り違えの方が害が大きい)。 */
  const judge = (/** @type {any} */ x) => {
    const o = x && typeof x === 'object' ? x : null;
    const ok = !!o && !!liveId && str(o.liveId).trim().toLowerCase() === liveId;
    // 古さ(時点の読み方は timeAuthority に任せる=null を「たった今」と読まない)。
    const age = ok ? ageMsOf(o.capturedAt, nowMs) : null;
    return { o, ok, age, fresh: ok && age != null && age <= staleMs };
  };
  const mirror = judge(snap);
  const self = judge(opts.selfSnap);
  // 新しい鏡が正。無い/古いときだけ、会場が自分で作った新しい写しを使う。
  // mirrorLive===false: 鏡は新しく見えても、パネルが動いていない(隠れた欄が開いた瞬間に1回書いたきり)=写しがあれば写しを出す。
  //   2026-11-10 PC 実測: ニコ生で開いて最初の約1分、開いた瞬間の値(記録 1 など)のまま止まった。
  const useSelf = self.fresh && (!mirror.fresh || opts.mirrorLive === false);
  const picked = useSelf ? self : mirror;
  const s = picked.o;
  const usable = picked.ok;
  const ageMs = picked.age;
  const stale = usable && !picked.fresh;

  // 記録の数だけは、鏡と写しのうち後から取った方を使う(横の欄が描き直すまで会場の数が進まなかった)。
  //   鏡にまだ数が無いとき(横の欄が読み終わる前に書いた鏡)は、先に取った写しの数でも使う。
  const useSelfRecords = self.fresh && mirror.ok && parseDisplayCountText(self.o.recordsText) != null
    && (self.o.capturedAt > mirror.o.capturedAt || parseDisplayCountText(s.recordsText) == null);
  const mirrorRecords = useSelfRecords ? str(self.o.recordsText).trim() : usable ? str(s.recordsText).trim() : '';

  // 記録: 正本(panel_summary の recordedCount)と、同じ配信の鏡/写しの数字の大きい方。
  //   開いた瞬間の「記録 1」が鏡に凍っても、状態ページと同じ正本を潰さない。
  let records = { text: PH, isPlaceholder: true };
  const includeMirror = Boolean(mirrorRecords) && (!stale || opts.recordedCount == null);
  const pickedRecords = resolveRecordsCountForDisplay({
    recordedCount: opts.recordedCount,
    mirrorTexts: [includeMirror ? mirrorRecords : '']
  });
  if (pickedRecords != null) {
    records = { text: formatCount(pickedRecords), isPlaceholder: false };
  }

  const conc = usable && s.concurrent && typeof s.concurrent === 'object' ? s.concurrent : {};
  const concurrent = chipOf({ text: conc.estText, isPlaceholder: conc.estIsPlaceholder });
  const vis = usable && s.visitor && typeof s.visitor === 'object' ? s.visitor : {};
  const off = usable && s.official && typeof s.official === 'object' ? s.official : null;
  // 来場者数は1つだけ出す。カードの値がまだのときは、公式統計の値で埋める。
  const cardVisitor = chipOf(vis);
  const visitor = cardVisitor.isPlaceholder ? chipOf(off?.viewers) : cardVisitor;
  const comments = chipOf(off?.comments);
  // 経過は時刻なので、古い鏡の値はずれている=出さない。
  const streamAge = stale ? { text: PH, isPlaceholder: true } : chipOf(off?.streamAge);
  const adPts = chipOf(off?.adPts);
  const giftPts = chipOf(off?.giftPts);

  const unitOf = (/** @type {{ text: string, isPlaceholder: boolean }} */ c, /** @type {string} */ u) => (c.isPlaceholder || c.text === PH ? '' : u);
  const concUnit = str(conc.subText).trim() || '人';
  // 会場を開いたページのサービスを先に使う。鏡がニコ生の形のままでも、YouTube の会場に来場や広告ptは出さない。
  const pagePlatform = str(opts.platform || '').trim().toLowerCase();
  const mirrorPlatform = str(usable && s ? s.platform : '').trim().toLowerCase();
  const platformId = (pagePlatform && pagePlatform !== 'niconico') ? pagePlatform : (mirrorPlatform || pagePlatform);

  /** @type {Array<VenueStatItem & { title?: string }>} */
  let items;
  const foreign = platformId && platformId !== 'niconico'
    ? venueItemsForPlatform(platformId, {
        records,
        concurrent,
        streamAge,
        facts: withLatestReadComments(usable && s ? s.platformFacts : null, [mirror, self]),
      })
    : null;
  if (foreign) {
    items = foreign;
  } else {
    items = [
      { key: 'records', label: '記録', ...records, unit: unitOf(records, '件'), face: 'link' },
      { key: 'concurrent', label: '推定同時接続', ...concurrent, unit: unitOf(concurrent, concUnit), face: 'konta' },
      { key: 'visitor', label: '来場者数', ...visitor, unit: unitOf(visitor, '人'), face: 'tanu' },
      { key: 'comments', label: '公式コメント', ...comments, unit: '', face: '' },
      { key: 'streamAge', label: '経過', ...streamAge, unit: '', face: '' },
      { key: 'adPts', label: '広告pt', ...adPts, unit: '', face: '' },
      { key: 'giftPts', label: 'ギフトpt', ...giftPts, unit: '', face: '' }
    ];
    const tsRes = chipOf(off?.timeshiftReserves);
    if (!tsRes.isPlaceholder) {
      items.push({ key: 'timeshiftReserves', label: 'TS予約', ...tsRes, unit: '', face: '', title: '配信ページが出している公式のタイムシフト予約数です。' });
    }
    const nicoFol = chipOf(off?.followers);
    if (!nicoFol.isPlaceholder) {
      items.push({ key: 'followers', label: 'フォロワー', text: `${nicoFol.text}人`, unit: '', isPlaceholder: false, face: '', title: '配信ページが出している公式のフォロワー数です。' });
    }
    if (!giftPts.isPlaceholder) {
      const estDisp = formatEstimatedViewerSpendDisplay(estimateNiconicoGiftSpendJpy(giftPts.text));
      if (estDisp) {
        items.push({
          key: 'estimatedViewerSpend',
          label: estDisp.label,
          text: estDisp.text,
          unit: '',
          isPlaceholder: false,
          face: '',
          title: estDisp.title
        });
      }
    }
    // 配信者の受取（推定）: どのサービスも推定の後ろの同じ場所。ニコ生は奨励金の計算が非公開なので「—（公式の率が非公開）」(v0.1.2227)
    const th = formatStreamerTakeHomeDisplay('niconico', null);
    items.push({ key: th.key, label: th.label, text: th.text, unit: '', isPlaceholder: true, face: '', title: th.title });
  }

  /** @type {'mirror'|'self'|'fallback'|'none'} */
  const source = usable && !stale ? (useSelf ? 'self' : 'mirror') : (pickedRecords != null || usable) ? 'fallback' : 'none';
  // v0.1.2265: いまの写しが言うページの種類(動画のページでは会場が声を出さない・venueBar の setPageAllowed)。分からなければ ''
  const contentKind = usable && s && s.platformFacts && typeof s.platformFacts === 'object' ? str(s.platformFacts.contentKind).trim() : '';
  return { source, stale, ageMs, items, contentKind };
}

/**
 * 描き直しを減らす署名(同じなら DOM を触らない=ちらつかない)。
 * @param {VenueStatStripModel} model
 */
export function venueStatStripSignature(model) {
  if (!model) return '';
  return `${model.source}|${model.stale ? 1 : 0}|${model.items.map((i) => `${i.key}:${i.label}:${i.text}${i.unit}${i.isPlaceholder ? '~' : ''}`).join(',')}`;
}

/**
 * 帯の DOM を作る。値は paint で入れる(枠は最初から全部作る=数字が入っても行の高さが変わらない)。
 *
 * @param {Document} doc
 * @param {{ platform?: string, faces?: { link?: string, konta?: string, tanu?: string } }} [opts]
 * @returns {{ el: HTMLElement, restart: () => void, paint: (model: VenueStatStripModel, atmosphereSource?: unknown) => boolean }}
 *   paint は実際に描き直したら true(署名が同じなら false)。第2引数があれば場の空気を既存の帯の下へ出す。
 */
export function createVenueStatStrip(doc, opts = {}) {
  const faces = opts.faces || {};
  const el = doc.createElement('div');
  el.className = 'nlsb-stat-strip';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', '配信の数字(横の欄と同じ)');
  el.dataset.source = 'none';
  el.dataset.stale = '0';

  /** @type {Map<string, { cell: HTMLElement, val: HTMLElement, unit: HTMLElement, label: HTMLElement }>} */
  const cells = new Map();
  /** @param {Array<{ key: string, label: string, face?: string, title?: string }>} list */
  const mountCells = (list) => {
    cells.clear();
    el.replaceChildren();
    for (const it of list) {
      const cell = doc.createElement('span');
      cell.className = `nlsb-stat nlsb-stat--${it.key}${it.face ? ' nlsb-stat--card' : ''}`;
      cell.dataset.stat = it.key;
      const faceKey = it.face === 'link' || it.face === 'konta' || it.face === 'tanu' ? it.face : '';
      const src = faceKey ? faces[faceKey] : '';
      if (src) {
        const img = doc.createElement('img');
        img.className = 'nlsb-stat__face';
        img.alt = '';
        img.decoding = 'async';
        img.width = 18;
        img.height = 18;
        img.src = src;
        // 画像が読めなくても数字は出す(顔だけ消す・AGENTS.md §3.6)。
        img.addEventListener('error', () => { img.hidden = true; }, { once: true });
        cell.appendChild(img);
      }
      const label = doc.createElement('span');
      label.className = 'nlsb-stat__label';
      label.textContent = it.label;
      const val = doc.createElement('span');
      val.className = 'nlsb-stat__val is-placeholder';
      val.textContent = PH;
      const unit = doc.createElement('span');
      unit.className = 'nlsb-stat__unit';
      cell.append(label, val, unit);
      cell.hidden = statTextHasNoObtainableNumber(/** @type {{ text?: string }} */ (it).text ?? PH);
      el.appendChild(cell);
      cells.set(it.key, { cell, val, unit, label });
    }
  };
  mountCells(buildVenueStatStripModel(null, { platform: opts.platform }).items);

  let sig = '';
  /** 「読み込み中」を出し始めた時刻(欄ごと) @type {Map<string, number>} */
  const waitingSince = new Map();
  /** @param {VenueStatItem} it 待っても数が来ない欄(配信していないページなど)は「—」に戻して隠す。数が来たらまた出る */
  const settle = (it) => {
    if (!isLoadingText(it.text)) { waitingSince.delete(it.key); return it; }
    const since = waitingSince.get(it.key) ?? Date.now();
    waitingSince.set(it.key, since);
    return Date.now() - since < VENUE_STAT_WAIT_MAX_MS ? it : { ...it, text: PH, unit: '' };
  };
  /** @type {HTMLElement | null} */
  let atmEl = null;
  /**
   * @param {unknown} atmosphereSource
   */
  const paintAtmosphere = (atmosphereSource) => {
    if (atmosphereSource === undefined) return false;
    if (!atmEl) {
      atmEl = doc.createElement('div');
      atmEl.className = 'nlsb-atm';
      atmEl.setAttribute(ATMOSPHERE_HOST_ATTR, '1');
      atmEl.setAttribute('role', 'group');
      atmEl.setAttribute('aria-label', '場の空気バランス');
    }
    if (el.parentNode && !atmEl.parentNode) {
      el.insertAdjacentElement('afterend', atmEl);
    }
    return paintAtmosphereHost(atmEl, atmosphereSource, { slim: true, theme: 'dark' });
  };
  return {
    el,
    /** 別の配信へ移った: 待つ時間を数え直す */
    restart: () => waitingSince.clear(),
    paint(raw, atmosphereSource) {
      const atmChanged = paintAtmosphere(atmosphereSource);
      if (!raw) return atmChanged;
      const model = { ...raw, items: raw.items.map(settle) };
      const next = venueStatStripSignature(model);
      if (next === sig) return atmChanged;
      sig = next;
      el.dataset.ageMs = model.ageMs == null ? '' : String(Math.round(model.ageMs)); // 描き直した時点の鏡の古さ(計器)
      el.dataset.source = model.source;
      el.dataset.stale = model.stale ? '1' : '0';
      el.classList.toggle('is-stale', model.stale);
      if (model.stale) el.title = VENUE_STAT_STRIP_STALE_TITLE;
      else el.removeAttribute('title');
      const shape = model.items.map((i) => i.key).join(',');
      const have = [...cells.keys()].join(',');
      if (shape !== have) mountCells(model.items);
      for (const it of model.items) {
        const c = cells.get(it.key);
        if (!c) continue;
        if (c.label.textContent !== it.label) c.label.textContent = it.label;
        setTextWithLoading(c.val, it.text);
        c.val.classList.toggle('is-placeholder', it.isPlaceholder || it.text === PH);
        c.cell.hidden = statTextHasNoObtainableNumber(it.text);
        if (c.unit.textContent !== it.unit) c.unit.textContent = it.unit;
        const title = String(/** @type {{ title?: string }} */ (it).title || '');
        if (title) c.cell.title = title;
        else c.cell.removeAttribute('title');
      }
      return true;
    }
  };
}

/** 会場の CSS(venueBar.js の VENUE_CSS に足す)。帯はヘッダーの2行目を丸ごと使う(数字の幅が変わってもボタンが動かない)。 */
export const VENUE_STAT_STRIP_CSS = `
  .nlsb-stat-strip {
    order: 10;
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    min-width: 0;
    font-size: 11px;
    line-height: 1.2;
    color: #e8eef6;
  }
  .nlsb-stat-strip.is-stale .nlsb-stat:not(.nlsb-stat--records) { opacity: 0.55; }
  .nlsb-stat[hidden] { display: none; }
  .nlsb-stat {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    flex: 0 0 auto;
    padding: 2px 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    background: rgba(30, 41, 56, 0.6);
    white-space: nowrap;
  }
  .nlsb-stat--card {
    align-items: center;
    padding-left: 3px;
    border-color: rgba(255, 216, 138, 0.35);
    background: rgba(48, 40, 22, 0.55);
  }
  .nlsb-stat__face {
    width: 18px;
    height: 18px;
    object-fit: contain;
    align-self: center;
  }
  .nlsb-stat__label { color: rgba(255, 255, 255, 0.62); font-weight: 600; }
  .nlsb-stat__val {
    font-weight: 800;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    color: #fff;
  }
  .nlsb-stat--card .nlsb-stat__val { color: #ffe3a3; }
  .nlsb-stat__val.is-placeholder { color: rgba(255, 255, 255, 0.4); font-weight: 600; }
  .nlsb-stat__unit { color: rgba(255, 255, 255, 0.55); font-size: 10px; }
  .nlsb-stat__unit:empty { display: none; }
` + ATMOSPHERE_COMPACT_CSS;
