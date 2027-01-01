/**
 * v0.1.1899 PICK UP の吹き出しをドラッグで動かし、位置を覚える(りんく「ドラッグでうごかせるようにしておきたい」)。
 *   位置は会場(layoutEl)に対する割合で KEY_VENUE_PICKUP_POS に保存。ダブルクリックで自動位置(映像の上端中央)へ戻す。
 *   名前のリンク(a[href])から始めた押下はドラッグにしない(リンクを開けるように)。計算は lib/venuePickupBanner.js の純関数。
 *   大きさはふちと角を引っぱる(ウィンドウと同じ)・矢印キー・ボタンのどれでも変わる。覚える値は KEY_VENUE_PICKUP_SCALE、ふちで決めた幅は KEY_VENUE_PICKUP_WIDE。
 * 【この箱に入らないもの】自動位置の計算(venueBar の placePickup)・吹き出しの中身
 * @module venuePickupDrag
 */
import {
  VENUE_PICKUP_DRAG_THRESHOLD_PX,
  VENUE_PICKUP_LINE_CHARS,
  VENUE_PICKUP_SCALE_MAX,
  VENUE_PICKUP_SCALE_STEP,
  normalizeVenuePickupScale,
  normalizeVenuePickupChoice,
  venuePickupWindowScale,
  VENUE_PICKUP_MIN_PAD_PX,
  normalizeVenuePickupWide,
  venuePickupScaledWidth,
  venuePickupWideFromShown,
  venuePickupWithinVideo,
  planVenuePickupTight,
  VENUE_PICKUP_MAIN_VIDEO_MIN_PX,
  clampVenuePickupPx,
  venuePickupEdgeAt,
  venuePickupKeyStep,
  normalizeVenuePickupSavedPos,
  venuePickupHintSide,
  venuePickupPosToSave,
  venuePickupSavedPlacement,
  venuePickupTopClearOf,
  venuePickupViewportBounds
} from '../lib/venuePickupBanner.js';
import { KEY_VENUE_PICKUP_POS, KEY_VENUE_PICKUP_SCALE, KEY_VENUE_PICKUP_WIDE } from '../lib/storageKeys.js';
import { createDragCarry } from '../lib/dragCarry.js';
import { isOutsideVenueWindow } from '../lib/venueWindowGeometry.js';
import { carryVenueWindow } from './venueMoveDrag.js';
import { createVenuePickupLayer } from './venuePickupLayer.js';
import { openOrTell } from './openFailNote.js';
import { safeStorageLocalGet, safeStorageLocalSet } from '../lib/safeStorageLocal.js';

/** 会場で人が並ぶ所。[スクロールの枠, その中の人]。枠の外に隠れた人は数えない。 */
const FACE_AREAS = [
  ['.nlsb-topbar-list', '.nlsb-topbar-cell'],
  ['.nlsb-topbar', '.nlsb-topbar-official, .nlsb-topbar-event'],
  ['.nlsb-seats', '.nl-story-userlane-cell, .nlsb-vgrid-unit, .nlsb-seat:not(.nlsb-is-empty)']
];

/** ふちを引っぱっている間、文字の大きさを探すときの1歩(倍率)。 */
const FOLLOW_STEP = 1.03;

/** 見えている人の四角。 @param {HTMLElement} layoutEl */
const visibleFaces = (layoutEl) => FACE_AREAS.flatMap(([area, face]) => {
  const areaEl = layoutEl.querySelector(area);
  if (!areaEl) return [];
  const a = areaEl.getBoundingClientRect();
  return Array.from(areaEl.querySelectorAll(face), (el) => {
    const r = el.getBoundingClientRect();
    return { left: Math.max(a.left, r.left), top: Math.max(a.top, r.top), right: Math.min(a.right, r.right), bottom: Math.min(a.bottom, r.bottom) };
  });
});

/**
 * @param {HTMLElement} root 吹き出し
 * @param {HTMLElement} layoutEl 吹き出しの親(会場)
 * @param {() => void} replace 自動位置/保存位置で置き直す(venueBar の placePickup)。窓の resize でも呼ぶ
 * @param {(who: { uid: string, displayName: string, avatarSrc: string, fallbackTexts: string[] }) => void} [openWho]
 *   v0.1.1900 りんく「PICKUP がどんな人か知りたい場合すぐ ACCESS できるようにしたい・ドラッグと両立」:
 *   顔か名前をクリックしたら、その人の発言パネル(席のアイコンクリックと同じ)を開く。ドラッグした直後のクリックは開かない。
 * @param {{ request: (extra?: object) => Promise<any>, onWho: (fn: any) => void, isOut: () => boolean }} [windowed] PICK UP だけの別ウィンドウ(venuePickupWindow.js)。窓の外まで引っぱると、これになってポインタについてくる
 * @param {HTMLButtonElement} [frontBtn] 会場の一番上の段の「PICK UP を前へ」(venuePickupLayer.js)
 * @returns {{ behind: () => boolean, unclip: () => void, scaleWidth: (px: number) => number, placeSoon: () => void, place: (at: { left:number, top:number } | null) => void, watch: (el: Element | null | undefined) => void, avoid: (el: HTMLElement) => void, dragging: () => boolean, moved: () => boolean, later: (fn: () => void, ms?: number) => void }}
 */
export function attachVenuePickupDrag(root, layoutEl, replace, openWho, windowed, frontBtn = root.ownerDocument.createElement('button')) {
  /** @type {{ cx:number, top:number } | null} */
  let savedPos = null;
  /** 一度でも動かしたことがあるか(保存キーが在る=null でも学習済み)。無ければ初めて出たときに案内を数秒出す。 */
  let learned = true;
  let introShown = false;
  /** @type {{ id:number, sx:number, sy:number, cx0:number, top0:number, moved:boolean, edge: string, box: DOMRect, layout: DOMRect, scale0: number, carry?: ReturnType<typeof carryVenueWindow> } | null} */
  let drag = null;
  const carry = createDragCarry(root);
  /** 直前の押下がドラッグだったか(その後に来る click で発言パネルを開かない)。 */
  let justDragged = false;
  let laterTimer = 0;
  /** 会場とどちらを前に出すか。 @type {ReturnType<typeof createVenuePickupLayer> | undefined} */
  let layer;
  const relayout = () => { try { if (drag?.edge && drag.moved) placeHeld(drag); else replace(); layer?.sync(); } catch { /* 位置合わせの失敗は無視 */ } };
  // サイドパネルの開閉は窓の幅を変える。resize が1回で終わることがあり、細く書いた幅が残る。
  // 窓・visualViewport・html・今の映像を見て、細くなったときも広がったときも placePickup をやり直す。
  let relayoutRaf = 0;
  /** この描画の前に、吹き出し自身の変化でもう置き直したか。 */
  let placedBeforePaint = false;
  /** 次に描く直前に1回だけ置き直す。席を書いた直後にその場で測ると、会場全体の並べ直しを待つことになる(遅いPC)。 */
  const placeSoon = () => {
    if (relayoutRaf) return;
    relayoutRaf = requestAnimationFrame(() => {
      relayoutRaf = 0;
      if (placedBeforePaint) { placedBeforePaint = false; return; }
      relayout();
    });
  };
  // 窓・会場・映像の大きさの変化は、次に描く直前の1回にまとめる。その場で置くと、予約した置き直しと二重になる。
  const relayoutSoon = () => { placeSoon(); };
  /** 右端はスクロールバーを除いた幅で見る(innerWidth だと、縦に長いページで枠の右がスクロールバーに隠れる)。 */
  const viewportBounds = (/** @type {DOMRect} */ L) => venuePickupViewportBounds(L, { width: document.documentElement.clientWidth, height: window.innerHeight });
  void safeStorageLocalGet(KEY_VENUE_PICKUP_POS).then((bag) => {
    learned = !!bag && Object.prototype.hasOwnProperty.call(bag, KEY_VENUE_PICKUP_POS);
    savedPos = normalizeVenuePickupSavedPos(bag?.[KEY_VENUE_PICKUP_POS]);
    relayout();
  }).catch(() => {});
  // 窓のリサイズは何回続いても、次に描く直前の1回にまとめる(遅い PC)
  window.addEventListener('resize', placeSoon);
  window.visualViewport?.addEventListener('resize', placeSoon);
  /** @type {Element | null} */
  let watched = null;
  const boxObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => relayoutSoon()) : null;
  if (boxObserver) {
    if (root.ownerDocument?.documentElement) boxObserver.observe(root.ownerDocument.documentElement);
    boxObserver.observe(layoutEl);
    // 発言が替わって吹き出しが高くなったら、描く前にその場で置き直す(次のコマまで待つと、伸びた分が1コマだけ会場に重なって見える)
    new ResizeObserver(() => {
      // 窓の変更ですでに次の描画前の置き直しが予約されていれば、そこで1回にする
      if (relayoutRaf) return;
      relayout();
      placedBeforePaint = true;
      requestAnimationFrame(() => { placedBeforePaint = false; });
    }).observe(root);
  }

  // ★りんく「ドラッグでうごかせますとユーザーがわかるようにしてほしい」: つまみ(⠿)を常に出し、
  //   上に「ドラッグで動かせます」の札を、触れたとき・まだ動かしたことのない人には初めて出たときに数秒出す。
  //   スタイルはインライン(会場の CSS は venueBar の行数ラチェットがあるため・ここで完結させる)。
  // ★吹き出し全体の title は付けない(自前の札とブラウザの吹き出しが二重に出て、名前の行を隠した・りんく実機 11/06)。
  root.tabIndex = 0; // 枠を押すかタブで選ぶと、矢印キーで大きさが変わる
  root.style.cursor = 'grab';
  root.style.touchAction = 'none';
  root.style.userSelect = 'none';
  const grip = root.ownerDocument.createElement('span');
  grip.className = 'nlsb-pickup__grip';
  grip.textContent = '⠿';
  grip.setAttribute('aria-hidden', 'true');
  Object.assign(grip.style, { flex: '0 0 auto', marginLeft: 'auto', fontSize: '22px', lineHeight: '1', color: 'rgba(31, 35, 40, 0.4)', letterSpacing: '-2px' });
  const hint = root.ownerDocument.createElement('span');
  hint.className = 'nlsb-pickup__hint';
  hint.textContent = openWho ? '✋ ドラッグで移動(ブラウザの外へも) ・ ふちで大きさ ・ 顔か名前で発言' : '✋ ドラッグで動かせます(ダブルクリックで元の位置)';
  hint.setAttribute('aria-hidden', 'true');
  Object.assign(hint.style, {
    position: 'absolute', top: '-30px', right: '18px', padding: '3px 10px', borderRadius: '999px',
    background: 'rgba(31, 35, 40, 0.88)', color: '#fff', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap',
    pointerEvents: 'none', opacity: '0', transition: 'opacity 0.2s'
  });
  // 2026-12-27 りんく「ふちのところで拡大縮小するタイプがよいかも」: ふちと角を引っぱる。ボタンはひと押しで変えたいとき用に残す。
  // 2026-12-19 りんく「好きなだけ大きく・最大は画面いっぱい・目が悪い人でも」: 文字の大きさのボタン。
  //   吹き出しと一緒に大きくなる(押しやすい)。大きさは KEY_VENUE_PICKUP_SCALE に覚え、全サービスの会場で同じ。
  const sizeBar = root.ownerDocument.createElement('span');
  sizeBar.className = 'nlsb-pickup__size';
  Object.assign(sizeBar.style, { flex: '0 0 auto', display: 'flex', gap: '0.3em', marginLeft: 'auto', opacity: '0.55', transition: 'opacity 0.2s' });
  const sizeBtn = (/** @type {string} */ label, /** @type {string} */ title) => {
    const b = root.ownerDocument.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    Object.assign(b.style, {
      font: 'inherit', fontSize: 'max(12px, min(0.75em, 22px))', fontWeight: '700', lineHeight: '1', padding: '0.3em 0.55em', minHeight: '24px', borderRadius: '999px',
      border: '1px solid rgb(31 35 40 / 30%)', background: '#fff', color: '#1f2328', cursor: 'pointer', whiteSpace: 'nowrap'
    });
    return b;
  };
  const smallerBtn = sizeBtn('A−', '文字を小さく(枠のふちを引っぱるか、矢印キーでも)');
  const biggerBtn = sizeBtn('A＋', '文字を大きく(枠のふちを引っぱるか、矢印キーでも)');
  const maxBtn = sizeBtn('最大', '画面いっぱいにする');
  const layerBtn = sizeBtn('', '');
  sizeBar.append(smallerBtn, biggerBtn, maxBtn, layerBtn);
  if (windowed) {
    windowed.onWho(openWho);
    const outBtn = sizeBtn('↗', 'PICK UP だけを別ウィンドウにする(ほかのモニターへも動かせます)');
    outBtn.addEventListener('click', () => { void openOrTell(outBtn, () => windowed.request()); }); // 開けなかったら枠はページに出たまま
    sizeBar.append(outBtn);
  }
  grip.style.marginLeft = '0';
  root.append(sizeBar, grip, hint);
  root.addEventListener('pointerenter', () => { sizeBar.style.opacity = '1'; });
  root.addEventListener('pointerleave', () => { sizeBar.style.opacity = '0.55'; });

  /** 選んだ大きさ(覚える値)。scale は実際に出している大きさ=窓に収まるところまで締めたもの。 */
  let desired = 1;
  let scale = 1;
  /** ふちで決めた幅(baseWidth の何倍か)。null は文字の大きさなり。 @type {number | null} */
  let wide = null;
  /** 同じ中身・同じ窓なら測り直さない。 */
  let fittedFor = '';
  /** @type {{ target:number, scale:number, tight:boolean, pad:string, tightWidth:string, extra:number, overflow:boolean } | null} */
  let lastFit = null;
  /** fit の中の relayout が place をまた呼ぶので、入れ子にしない。 */
  let fitting = false;
  /** place() の中から fit を呼んだときは、そのあとに place() が位置を書く。 */
  let fitFromPlace = false;
  /** 余白を下限まで詰めても足りないとき、帯を広げる分。 */
  let tightExtra = 0;
  /** 窓に合わせた「いつもの大きさ」の倍率(venuePickupWindowScale)。選んだ大きさ desired はこれに掛けて出す。 */
  const winScale = () => venuePickupWindowScale(document.documentElement.clientWidth, window.innerHeight);
  /** 出している大きさ(18px の何倍か)を、覚える値(いつもの大きさの何倍か)に戻す。 */
  const toDesired = (/** @type {number} */ shown) => normalizeVenuePickupChoice(Math.max(1, shown) / winScale());
  const applyScale = (/** @type {number} */ s) => {
    scale = s;
    root.style.setProperty('--nlsb-pickup-s', String(s));
    root.toggleAttribute('data-big', s > 1);
  };
  /** 吹き出し(尻尾 20px 込み)が窓に収まり、横にもあふれていないか。 */
  const fitsWindow = () => root.getBoundingClientRect().height + 20 <= window.innerHeight - 8 && root.scrollWidth <= root.clientWidth + 1;
  /** 本文が1行に収まっているか、折り返した1行に VENUE_PICKUP_LINE_CHARS 文字ぶんの幅があるか。 */
  const readable = () => {
    const body = /** @type {HTMLElement} */ (root.querySelector('.nlsb-pickup__body'));
    const font = parseFloat(getComputedStyle(body).fontSize);
    return body.offsetHeight < font * 2 || body.offsetWidth >= font * VENUE_PICKUP_LINE_CHARS;
  };
  const fits = () => fitsWindow() && readable();
  /** 会場(layoutEl)を基準にした位置を書く。吹き出しの親は会場の外側(stage)なので、その差を足す。 */
  const writePos = (/** @type {number} */ left, /** @type {number} */ top) => {
    const L = layoutEl.getBoundingClientRect();
    const P = (root.offsetParent || layoutEl).getBoundingClientRect();
    root.style.left = `${left + L.left - P.left}px`;
    root.style.top = `${top + L.top - P.top}px`;
  };
  /**
   * 会場の「動かす」は隠さない。重なるとつかめるのが吹き出しだけになり、会場を動かせなかった(2026-12-27 会社PC のニコ生)。
   * @param {{ left:number, top:number }} pos left は吹き出しの中央 @param {DOMRect} L @param {DOMRect} box
   */
  const offGrip = (pos, L, box) => {
    if (layer?.isBehind()) return pos;
    const grip = layoutEl.querySelector('.nlsb-move-grip')?.getBoundingClientRect();
    const left = pos.left + L.left - box.width / 2;
    if (!grip || left >= grip.right || left + box.width <= grip.left) return pos;
    return { left: pos.left, top: venuePickupTopClearOf(pos.top, box.height, { top: grip.top - L.top, bottom: grip.bottom - L.top }, window.innerHeight - L.top) };
  };
  const paintButtons = () => {
    const atMax = desired >= VENUE_PICKUP_SCALE_MAX;
    maxBtn.textContent = atMax ? '戻す' : '最大';
    maxBtn.title = atMax ? 'いつもの大きさへ戻す' : '画面いっぱいにする';
    // 窓に合わせて 18px に縮んでいても、覚えた大きさが大きいなら A− で戻せる
    smallerBtn.disabled = scale <= 1 && desired * winScale() <= 1.01 && !atMax && wide === null;
    // 映像に合わせて文字を小さくしたときも、自分で大きくする操作は残す
    const videoLimited = desired <= 1 && scale < desired * winScale() - 0.01 && !!videoArea() && root.getBoundingClientRect().height + 48 < window.innerHeight;
    biggerBtn.disabled = atMax || (scale < desired * winScale() - 0.01 && !videoLimited);
  };
  /** 大きさを試す。置き直しはしない(試すたびに映像や会場の箱まで測ることになる)。 */
  const trySize = (/** @type {number} */ s) => {
    applyScale(s);
    if (baseWidth) root.style.setProperty('width', `${widthNow()}px`, 'important');
  };
  /** 本編の映像。watch() に venueBar が今の映像を渡す。なくなった映像は使わない。 */
  const videoArea = () => {
    if (!watched || !watched.isConnected) return null;
    const v = watched.getBoundingClientRect();
    return v.width >= VENUE_PICKUP_MAIN_VIDEO_MIN_PX && v.height >= 120 && v.bottom > 0 ? v : null;
  };
  /** 自分で大きくしたとき(A＋・最大・ふち)は、今までどおり窓いっぱいまで広げられる。 */
  const automaticArea = () => (desired <= 1 && wide === null && !drag?.edge ? videoArea() : null);
  /**
   * 狭い窓で、折り返した本文の1行が VENUE_PICKUP_LINE_CHARS 文字ぶんに足りないとき、左右の余白を詰めて本文に回す。
   *   足りない幅だけを左右の余白から取り、下限 VENUE_PICKUP_MIN_PAD_PX まで。
   */
  const roomForLines = () => {
    const body = /** @type {HTMLElement} */ (root.querySelector('.nlsb-pickup__body'));
    const font = parseFloat(getComputedStyle(body).fontSize);
    const lack = font * VENUE_PICKUP_LINE_CHARS - body.getBoundingClientRect().width;
    if (!(lack > 0)) return;
    const cs = getComputedStyle(root);
    const plan = planVenuePickupTight({
      lack, padLeft: parseFloat(cs.paddingLeft), padRight: parseFloat(cs.paddingRight),
      width: root.getBoundingClientRect().width, viewportWidth: document.documentElement.clientWidth
    });
    tightExtra = plan.extra;
    root.style.setProperty('--nlsb-pickup-px', `${plan.pad}px`);
    root.style.setProperty('--nlsb-pickup-tight-width', `${plan.width}px`);
    root.setAttribute('data-tight', '');
    trySize(scale);
    // 端数や中の並びでまだ足りなければ、余白だけをもう一度詰める
    if (!readable()) {
      const againLack = font * VENUE_PICKUP_LINE_CHARS - body.getBoundingClientRect().width;
      const again = Math.max(VENUE_PICKUP_MIN_PAD_PX, Math.floor(plan.pad - againLack / 2));
      if (againLack > 0 && again < plan.pad) root.style.setProperty('--nlsb-pickup-px', `${again}px`);
    }
  };
  /** 同じ中身・同じ窓・同じ映像幅なら測り直さない。スクロールバーで使える幅が変わったときも測り直す。 */
  const venuePickupFitKey = () => {
    const video = videoArea();
    return [desired, wide, root.dataset.nlPickupKey || '', window.innerWidth, window.innerHeight,
      document.documentElement.clientWidth, baseWidth, video ? Math.round(video.width) : 0, video ? Math.round(video.height) : 0].join('|');
  };
  /** 選んだ大きさを、窓に収まるいちばん大きいところまでで出す(実際に置いて測る)。 */
  const fit = () => {
    if (root.hasAttribute('data-empty')) return;
    const key = venuePickupFitKey();
    if (key === fittedFor) return;
    fittedFor = key;
    const targetNow = Math.max(1, Math.min(VENUE_PICKUP_SCALE_MAX, Math.round(desired * winScale() * 100) / 100));
    // 目標の倍率が同じなら、前回の大きさがまだ収まり、それより大きくできないときだけ測り直しを省く
    if (lastFit && lastFit.target === targetNow) {
      const state0 = () => [scale, root.style.width, root.hasAttribute('data-tight'), root.style.getPropertyValue('--nlsb-pickup-px')].join('|');
      const before0 = state0();
      root.style.removeProperty('--nlsb-pickup-px');
      root.style.removeProperty('--nlsb-pickup-tight-width');
      root.removeAttribute('data-tight');
      root.removeAttribute('data-overflow');
      tightExtra = 0;
      trySize(lastFit.scale);
      if (lastFit.tight) {
        tightExtra = lastFit.extra;
        if (lastFit.pad) root.style.setProperty('--nlsb-pickup-px', lastFit.pad);
        if (lastFit.tightWidth) root.style.setProperty('--nlsb-pickup-tight-width', lastFit.tightWidth);
        root.setAttribute('data-tight', '');
        trySize(lastFit.scale);
      }
      const kept = fits() || lastFit.overflow;
      let biggerFits = false;
      if (kept && lastFit.scale < targetNow - 0.01) {
        const probe = Math.min(targetNow, Math.round((lastFit.scale + 0.02) * 100) / 100);
        trySize(probe);
        biggerFits = fits();
        trySize(lastFit.scale);
      }
      // 前回 tight だったなら、今の窓では通常の余白で足りるかを見てから残す
      let tightStillNeeded = true;
      if (kept && !biggerFits && lastFit.tight && !lastFit.overflow) {
        const pad = root.style.getPropertyValue('--nlsb-pickup-px');
        const tightWidth = root.style.getPropertyValue('--nlsb-pickup-tight-width');
        const extra = tightExtra;
        root.removeAttribute('data-tight');
        root.style.removeProperty('--nlsb-pickup-px');
        root.style.removeProperty('--nlsb-pickup-tight-width');
        tightExtra = 0;
        trySize(lastFit.scale);
        tightStillNeeded = !(fits() && readable());
        if (tightStillNeeded) {
          tightExtra = extra;
          if (pad) root.style.setProperty('--nlsb-pickup-px', pad);
          if (tightWidth) root.style.setProperty('--nlsb-pickup-tight-width', tightWidth);
          root.setAttribute('data-tight', '');
          trySize(lastFit.scale);
        }
      }
      if (kept && !biggerFits && tightStillNeeded) {
        if (lastFit.overflow) root.setAttribute('data-overflow', '');
        if (!readable()) roomForLines();
        if (!fitFromPlace || before0 !== state0()) relayout();
        paintButtons();
        return;
      }
    }
    const state = () => [scale, root.style.width, root.hasAttribute('data-tight'), root.style.getPropertyValue('--nlsb-pickup-px')].join('|');
    const before = state();
    // 自分で小さくした大きさを覚えていても、ふつうは 18px より小さくしない
    const target = Math.max(1, Math.min(VENUE_PICKUP_SCALE_MAX, Math.round(desired * winScale() * 100) / 100));
    root.style.removeProperty('--nlsb-pickup-px');
    root.style.removeProperty('--nlsb-pickup-tight-width');
    root.removeAttribute('data-tight');
    root.removeAttribute('data-overflow');
    tightExtra = 0;
    trySize(target);
    if (target > 1 && !fits()) {
      let lo = 1;
      let hi = target;
      for (let i = 0; i < 9 && hi - lo > 0.005; i += 1) {
        trySize((lo + hi) / 2);
        if (fits()) lo = scale; else hi = scale;
      }
      trySize(Math.floor(lo * 100) / 100);
    }
    // いつもの余白のまま窓に収まる大きさを先に決め、それでも1行が細い狭い窓だけ余白を詰める
    if (!readable()) roomForLines();
    // とても低い窓・狭い窓で、18px でも全文が入らないときだけ一時的に小さくする(覚えた大きさは変えない)
    let shrunkForHeight = false;
    if (!fits()) {
      shrunkForHeight = true;
      let lo = 0.4;
      let hi = scale;
      trySize(lo);
      if (fits()) {
        for (let i = 0; i < 9 && hi - lo > 0.005; i += 1) {
          trySize((lo + hi) / 2);
          if (fits()) lo = scale; else hi = scale;
        }
      }
      trySize(Math.floor(lo * 100) / 100);
      root.toggleAttribute('data-overflow', !fitsWindow());
    }
    // 高さに合わせて縮めたあと、通常の余白でも収まるなら tight を外す
    if (shrunkForHeight && root.hasAttribute('data-tight') && !root.hasAttribute('data-overflow')) {
      const pad = root.style.getPropertyValue('--nlsb-pickup-px');
      const tightWidth = root.style.getPropertyValue('--nlsb-pickup-tight-width');
      const extra = tightExtra;
      root.removeAttribute('data-tight');
      root.style.removeProperty('--nlsb-pickup-px');
      root.style.removeProperty('--nlsb-pickup-tight-width');
      tightExtra = 0;
      trySize(scale);
      if (!(fits() && readable())) {
        tightExtra = extra;
        if (pad) root.style.setProperty('--nlsb-pickup-px', pad);
        if (tightWidth) root.style.setProperty('--nlsb-pickup-tight-width', tightWidth);
        root.setAttribute('data-tight', '');
        trySize(scale);
      }
    }
    lastFit = { target, scale, tight: root.hasAttribute('data-tight'), pad: root.style.getPropertyValue('--nlsb-pickup-px'), tightWidth: root.style.getPropertyValue('--nlsb-pickup-tight-width'), extra: tightExtra, overflow: root.hasAttribute('data-overflow') };
    // 会場全体の置き直しは、大きさが変わったとき最後に1回だけ(place の中からなら、そのあとも place が置く)
    if (!fitFromPlace || before !== state()) relayout();
    paintButtons();
  };
  const choose = (/** @type {number} */ next, /** @type {number | null} */ nextWide = null) => {
    desired = normalizeVenuePickupChoice(next);
    wide = normalizeVenuePickupWide(nextWide);
    fittedFor = '';
    fit();
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_SCALE]: desired, [KEY_VENUE_PICKUP_WIDE]: wide }).catch(() => {});
  };
  /** 1段変える。ふちで決めた幅も同じだけ変え、いちばん小さい文字(18px)まで戻ったら幅も戻す。 */
  const stepBy = (/** @type {number} */ by) => {
    // すでに 18px なら、覚えていた大きい値だけをいつもの大きさへ戻す
    if (by < 1 && scale <= 1 && desired > 1) {
      choose(1, null);
      return;
    }
    // 映像の幅で表示が抑えられているときは、表示中の倍率から覚えると desired が下がる。
    // 覚えた大きさは下げず、幅だけを1段広げて、表示が1段大きくなるようにする。
    if (scale < desired * winScale() - 0.01 && (videoArea() || wide !== null) && (by > 1 || wide !== null)) {
      const shown = root.getBoundingClientRect().width;
      const nextWide = venuePickupWideFromShown(shown, baseWidth, winScale(), by) ?? (wide === null ? null : wide * by);
      choose(desired, nextWide);
      return;
    }
    const next = Math.max(1, scale * by);
    // 文字はいつもの大きさでも、幅だけが映像に合わせて詰められていることがある。
    // その映像の上限を外す1回目も、幅は今見えている幅から1段だけ広げる。
    if (by > 1 && wide === null && baseWidth > 0 && automaticArea()) {
      const shown = root.getBoundingClientRect().width;
      const natural = venuePickupScaledWidth(baseWidth, Math.min(VENUE_PICKUP_SCALE_MAX, next), window.innerWidth);
      if (shown > 0 && natural > shown * by + 1) {
        const nextWide = venuePickupWideFromShown(shown, baseWidth, winScale(), by);
        if (nextWide !== null) {
          choose(toDesired(next), nextWide);
          return;
        }
      }
    }
    choose(toDesired(next), wide === null || (by < 1 && scale * by < 1) ? null : wide * by);
  };
  /** 映像に合わせた幅(大きさ 1 のときの幅)。venueBar の placePickup が scaleWidth に渡す値。 */
  let baseWidth = 0;
  const widthNow = () => {
    // ふちで決めた幅も、文字と同じく窓に合わせた「いつもの大きさ」の何倍かで覚える
    const area = automaticArea();
    const w = venuePickupWithinVideo(venuePickupScaledWidth(baseWidth, scale, window.innerWidth, wide === null ? null : wide * winScale()), area);
    // 余白を下限まで詰めても足りないとても狭い窓だけ、足りない分だけ広げる
    if (!root.hasAttribute('data-tight') || !(w > 0) || !(tightExtra > 0)) return w;
    const vw = document.documentElement.clientWidth;
    return venuePickupWithinVideo(Math.max(w, Math.min(Math.round(vw - 8), Math.round(w + tightExtra))), area);
  };
  /** 今の幅のまま、枠の高さが height を超えない、いちばん大きい大きさ。 */
  const scaleForHeight = (/** @type {number} */ height) => {
    root.style.setProperty('width', `${widthNow()}px`, 'important');
    let lo = 0;
    let hi = Math.log(VENUE_PICKUP_SCALE_MAX);
    for (let i = 0; i < 9; i += 1) {
      const mid = (lo + hi) / 2;
      applyScale(Math.exp(mid));
      if (root.offsetHeight <= height) lo = mid; else hi = mid;
    }
    return Math.exp(lo);
  };
  /** ふちをつかんでいる間の置き方。つかんでいない側のふちを動かさない。 @param {NonNullable<typeof drag>} held */
  const placeHeld = ({ edge, box: from }) => {
    const L = layoutEl.getBoundingClientRect();
    const box = root.getBoundingClientRect();
    const cx = edge.includes('w') ? from.right - box.width / 2 : edge.includes('e') ? from.left + box.width / 2 : from.left + from.width / 2;
    const p = clampVenuePickupPx(cx - L.left, (edge.includes('n') ? from.bottom - box.height : from.top) - L.top, L, box, viewportBounds(L));
    writePos(p.left, p.top);
  };
  /**
   * 引っぱっている間の大きさ。1回試すたびに文字を並べ直すので、from から近い所だけを探し、1〜3回で済ませる。
   * @param {number} from @param {number} height 枠の高さの上限
   */
  const followScale = (from, height) => {
    const ok = () => root.offsetHeight <= height && fits();
    trySize(from);
    if (!ok()) {
      while (scale > 1 && !ok()) trySize(Math.max(1, scale / FOLLOW_STEP));
    } else if (height < Infinity && root.offsetHeight * FOLLOW_STEP <= height) { // 文字が大きくなれば、枠も少なくとも同じだけ高くなる
      trySize(normalizeVenuePickupScale(from * FOLLOW_STEP));
      if (!ok()) trySize(from);
    }
  };
  let resizeRaf = 0;
  let settleTimer = 0;
  /** ポインタが止まったか離したときに、ぴったりの大きさへ合わせる。 */
  let settle = () => {};
  /**
   * つかんだふちをポインタへ寄せる。反対側のふちは動かさない(placeHeld)。
   *   左右のふち: 幅が変わり、文字も同じ割合で変わる。上下と角: 枠の四角の中で、文字をいちばん大きくする。
   */
  const resizeTo = (/** @type {number} */ dx, /** @type {number} */ dy) => {
    if (!drag || !baseWidth) return;
    const { edge, box, scale0 } = drag;
    const width = edge.includes('w') ? box.width - dx : edge.includes('e') ? box.width + dx : box.width;
    const height = /[ns]/.test(edge) ? (edge.includes('n') ? box.height - dy : box.height + dy) : Infinity;
    const byWidth = normalizeVenuePickupScale(scale0 * width / box.width);
    cancelAnimationFrame(resizeRaf);
    clearTimeout(settleTimer);
    const widen = () => { wide = venuePickupWideFromShown(width, baseWidth, winScale()) ?? wide; };
    settle = () => {
      cancelAnimationFrame(resizeRaf);
      clearTimeout(settleTimer);
      settle = () => {};
      widen();
      desired = toDesired(height === Infinity ? byWidth : normalizeVenuePickupScale(scaleForHeight(height)));
      fittedFor = '';
      fit();
      desired = toDesired(scale);
    };
    resizeRaf = requestAnimationFrame(() => {
      widen();
      followScale(height === Infinity ? byWidth : scale, height);
      desired = toDesired(scale);
      relayout();
    });
    settleTimer = Number(setTimeout(() => settle(), 80));
  };
  root.addEventListener('keydown', (ev) => {
    const step = venuePickupKeyStep(ev);
    if (!step) return;
    ev.preventDefault();
    ev.stopPropagation(); // 配信ページの音量や早送りを動かさない
    stepBy(step);
  });
  // 小さく/大きくは今出ている大きさから1段(最大のあとに「小さく」を押しても1段ずつ戻る)
  smallerBtn.addEventListener('click', () => stepBy(1 / VENUE_PICKUP_SCALE_STEP));
  biggerBtn.addEventListener('click', () => stepBy(VENUE_PICKUP_SCALE_STEP));
  maxBtn.addEventListener('click', () => {
    choose(desired >= VENUE_PICKUP_SCALE_MAX ? 1 : VENUE_PICKUP_SCALE_MAX);
  });
  paintButtons();
  layer = createVenuePickupLayer(root, { toggle: layerBtn, bar: frontBtn, isOut: () => !!windowed?.isOut(), onChange: placeSoon });
  void safeStorageLocalGet([KEY_VENUE_PICKUP_SCALE, KEY_VENUE_PICKUP_WIDE]).then((bag) => {
    desired = normalizeVenuePickupChoice(bag?.[KEY_VENUE_PICKUP_SCALE]);
    wide = normalizeVenuePickupWide(bag?.[KEY_VENUE_PICKUP_WIDE]);
    fittedFor = '';
    fit();
  }).catch(() => {});
  /** 顔・名前(=押すとこの人の発言が開く所)。指の形にして、触れたら言葉で案内する。 */
  const whoTargets = () => /** @type {HTMLElement[]} */ ([root.querySelector('.nlsb-pickup__face'), root.querySelector('.nlsb-pickup__meta')].filter(Boolean));
  if (openWho) {
    for (const el of whoTargets()) {
      el.style.cursor = 'pointer';
      el.title = 'クリックでこの人の発言を見る';
      el.setAttribute('draggable', 'false'); // リンクを掴むとブラウザのリンクドラッグが始まり、吹き出しのドラッグが途切れる
    }
    root.addEventListener('click', (ev) => {
      const wasDrag = justDragged;
      justDragged = false;
      const t = ev.target instanceof Element ? ev.target : null;
      const onWho = t && whoTargets().some((el) => el.contains(t));
      if (!onWho) return;
      // Ctrl/Cmd/Shift/中クリックは名前リンクの標準動作(新しいタブでプロフィール)に任せる=席のタイルと同じ決まり。
      if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      if (wasDrag) return;
      const uid = String(root.dataset.nlPickupUid || '').trim();
      if (!uid) return; // 誰か分からない行(ギフトの旧入力等)は開かない
      const body = String(root.querySelector('.nlsb-pickup__body')?.textContent || '').trim();
      openWho({ uid, displayName: String(root.dataset.nlPickupName || ''), avatarSrc: String(root.dataset.nlPickupAvatar || ''), fallbackTexts: body ? [body] : [] });
    });
  }
  let hintTimer = 0;
  let hintOn = false;
  /** 上の帯は、顔が届くと高くなる。そのとき案内を置き直すために一度だけ見張る。 @type {Element | null} */
  let topRow = null;
  const placeHint = () => {
    const side = hintOn ? venuePickupHintSide(root.getBoundingClientRect(), { width: hint.offsetWidth, height: hint.offsetHeight }, window.innerHeight, visibleFaces(layoutEl)) : '';
    if (side) {
      hint.style.top = side === 'above' ? '-30px' : 'auto';
      hint.style.bottom = side === 'below' ? '-30px' : 'auto';
    }
    hint.style.opacity = side ? '1' : '0';
    root.toggleAttribute('data-hint', !!side);
  };
  const showHint = (/** @type {boolean} */ on, ms = 0) => {
    clearTimeout(hintTimer);
    hintOn = on;
    placeHint();
    if (on && ms) hintTimer = Number(setTimeout(() => showHint(false), ms));
  };
  root.addEventListener('pointerenter', () => { if (!drag) showHint(true); });
  root.addEventListener('pointerleave', () => { if (!drag) showHint(false); });

  const edgeOf = (/** @type {PointerEvent} */ ev) => (ev.target instanceof Element && ev.target.closest('.nlsb-pickup__size, .nlsb-pickup__grip') ? ''
    : venuePickupEdgeAt(root.getBoundingClientRect(), ev.clientX, ev.clientY, ev.pointerType === 'touch' ? 18 : undefined));
  root.addEventListener('pointermove', (ev) => {
    if (drag) return;
    const edge = edgeOf(ev);
    root.style.cursor = edge ? `${edge}-resize` : 'grab';
  });

  root.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    if (ev.target instanceof Element && ev.target.closest('.nlsb-pickup__size')) return; // 大きさのボタンはドラッグにしない
    justDragged = false;
    // 名前リンクから始めてもドラッグできる(動かなければ click=発言パネル)。発言パネルが無い使い方だけ従来どおりリンク優先。
    if (!openWho && ev.target instanceof Element && ev.target.closest('a[href]')) return;
    const r = root.getBoundingClientRect();
    const L = layoutEl.getBoundingClientRect();
    drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, cx0: r.left + r.width / 2 - L.left, top0: r.top - L.top, moved: false, edge: edgeOf(ev), box: r, layout: L, scale0: scale };
  });
  // ★動きと離しは window で受ける(速く動かすと最初の move で吹き出しの外へ出て、吹き出しに届かず止まった・e2e で実測)。
  window.addEventListener('pointermove', (ev) => {
    const d = drag;
    if (!d || ev.pointerId !== d.id) return;
    const dx = ev.clientX - d.sx;
    const dy = ev.clientY - d.sy;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < VENUE_PICKUP_DRAG_THRESHOLD_PX) return;
      d.moved = true;
      try { root.setPointerCapture(ev.pointerId); } catch { /* 取れなくても動かす */ }
      root.setAttribute('data-dragging', '1');
      layer?.unclip();
      if (!d.edge) root.style.cursor = 'grabbing';
      showHint(false);
    }
    ev.preventDefault();
    if (d.edge) return resizeTo(dx, dy);
    const at = { x: ev.screenX, y: ev.screenY };
    if (d.carry) return d.carry.move(at);
    if (windowed && isOutsideVenueWindow({ ...at, pageX: ev.clientX }, window)) {
      // 会場と同じ: 窓の外(ほかのモニター)まで来たら、別ウィンドウになってポインタについてくる。
      //   ページ側は、消すとつかんだ手が外れるので、離すまで見えなくするだけ
      root.style.opacity = '0';
      const back = () => { root.style.opacity = ''; carry.end(); relayout(); };
      d.carry = carryVenueWindow(windowed.request, at, { onDone: back, onFail: () => { drag = null; root.removeAttribute('data-dragging'); back(); } });
      return;
    }
    // left / top を書いて測り直すと、会場全体の並べ直しを毎回待つ。離すまでは位置だけ運ぶ
    const p = clampVenuePickupPx(d.cx0 + dx, d.top0 + dy, d.layout, d.box, viewportBounds(d.layout));
    carry.to(p.left - d.cx0, p.top - d.top0);
  });
  const endDrag = (/** @type {PointerEvent} */ ev) => {
    const d = drag;
    if (!d || ev.pointerId !== d.id) return;
    settle();
    drag = null;
    root.removeAttribute('data-dragging');
    root.style.cursor = 'grab';
    if (!d.moved) return;
    justDragged = true;
    learned = true;
    if (d.carry) return d.carry.drop();
    const L = layoutEl.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    // 運んでいる間に中の発言が替わって大きさが変わることがあるので、置く時にもう一度収める
    const p = offGrip(clampVenuePickupPx(r.left + r.width / 2 - L.left, r.top - L.top, L, r, viewportBounds(L)), L, r);
    carry.end();
    writePos(p.left, p.top);
    layer?.sync();
    const toSave = venuePickupPosToSave(p, L);
    if (!toSave) return;
    savedPos = toSave;
    root.setAttribute('data-moved', '1');
    if (d.edge) choose(toDesired(scale), wide);
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_POS]: toSave }).catch(() => {});
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  root.addEventListener('lostpointercapture', endDrag); // 窓が増えたときに OS がつかみを外しても、運んだ所で終わる
  root.addEventListener('dblclick', (ev) => {
    if (ev.target instanceof Element && ev.target.closest('a[href], .nlsb-pickup__size')) return;
    if (openWho && ev.target instanceof Element && whoTargets().some((el) => el.contains(/** @type {Node} */ (ev.target)))) return; // 顔・名前はクリック=発言パネル
    savedPos = null;
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_POS]: null }).catch(() => {});
    // 映像が見つからないと、大きくしている時の置き直しは今の位置を保つ。先に上の真ん中へ戻しておく。
    writePos(layoutEl.getBoundingClientRect().width / 2, 20);
    relayout();
  });
  return {
    /** 映像に合わせた幅を今の大きさに広げる(venueBar の placePickup が書く幅)。 */
    scaleWidth(px) {
      baseWidth = px;
      return widthNow();
    },
    placeSoon,
    /** 会場の後ろに回しているか。 */
    behind: () => !!layer?.isBehind(),
    /** 会場の箱を動かし始めた。 */
    unclip: () => layer?.unclip(),
    /** 映像（別窓は中央の枠）の大きさが変わったら幅を計算し直す。同じ要素は一度だけ見る。 */
    watch(el) {
      if (boxObserver && !el && watched) {
        boxObserver.unobserve(watched);
        watched = null;
        return;
      }
      if (!boxObserver || !el || el === watched) return;
      if (watched) boxObserver.unobserve(watched);
      watched = el;
      boxObserver.observe(el);
    },
    /** 重ねない相手(会場の箱)。席が埋まって箱が伸びたとき・箱を動かし終えたときに置き直す。 */
    avoid(el) {
      layer?.coverBy(el);
      boxObserver?.observe(el);
      el.addEventListener('pointerup', relayoutSoon);
    },
    /** 置く: 動かしている間は触らない・保存位置があればそこ(窓の内側に締める)・無ければ自動位置 at(null=会場の上端中央)。 */
    place(at) {
      if (drag) return;
      if (!fitting) { fitting = true; fitFromPlace = true; try { fit(); } finally { fitting = false; fitFromPlace = false; } }
      const L = layoutEl.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      const saved = venuePickupSavedPlacement(savedPos, L, box, viewportBounds(L));
      // 自動位置も窓の内側に締める(大きくすると下が、狭い窓では映像の中央が右寄りになって右のボタンがはみ出す)
      const auto = at || { left: box.left + box.width / 2 - L.left, top: box.top - L.top };
      const pos = saved || (at || scale > 1 ? clampVenuePickupPx(auto.left, auto.top, L, box, viewportBounds(L)) : { left: L.width / 2, top: 20 });
      const clear = offGrip(pos, L, box);
      // 自動位置のときは、左右の位置も映像の内側に収める
      const area = !saved && at ? automaticArea() : null;
      if (area && box.width <= area.width + 1) {
        const min = Math.max(area.left, 0) - L.left + box.width / 2;
        const max = Math.min(area.right, document.documentElement.clientWidth) - L.left - box.width / 2;
        if (min <= max) clear.left = Math.min(max, Math.max(min, clear.left));
      }
      // 会場の上端が下にある低い窓でも、尻尾まで窓の内側へ上げる
      const bottom = L.top + clear.top + box.height + 20;
      if (bottom > window.innerHeight && box.height + 20 <= window.innerHeight) {
        clear.top = Math.max(0, Math.floor(window.innerHeight - box.height - 20)) - L.top;
      }
      writePos(clear.left, clear.top);
      root.toggleAttribute('data-moved', !!saved);
      if (!learned && !introShown && !root.hasAttribute('data-empty')) {
        introShown = true;
        showHint(true, 6000);
      } else if (hintOn) placeHint();
      if (!topRow) {
        topRow = layoutEl.querySelector('.nlsb-toprow');
        if (topRow) boxObserver?.observe(topRow);
      }
    },
    dragging: () => !!drag,
    /** 人が動かした位置に出しているか。 */
    moved: () => !!savedPos,
    /**
     * v0.1.1901: 少し後に1回だけ fn を呼ぶ(重ねて頼まれても1本)。PICK UP の選び直し用。
     *   既定は 7秒の区切り+8秒の遡り+α=選定の窓を確実に抜ける長さ(pickTickerHighlight.js の TICKER_BUCKET_MS + TICKER_LOOKBACK_MS)。
     * @param {() => void} fn
     * @param {number} [ms]
     */
    later(fn, ms = 15_500) {
      if (laterTimer) return;
      laterTimer = Number(setTimeout(() => { laterTimer = 0; try { fn(); } catch { /* 選び直しの失敗は無視 */ } }, ms));
    }
  };
}
