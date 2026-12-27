/**
 * v0.1.1899 PICK UP の吹き出しをドラッグで動かし、位置を覚える(りんく「ドラッグでうごかせるようにしておきたい」)。
 *   位置は会場(layoutEl)に対する割合で KEY_VENUE_PICKUP_POS に保存。ダブルクリックで自動位置(映像の上端中央)へ戻す。
 *   名前のリンク(a[href])から始めた押下はドラッグにしない(リンクを開けるように)。計算は lib/venuePickupBanner.js の純関数。
 * 【この箱に入らないもの】自動位置の計算(venueBar の placePickup)・吹き出しの中身
 * @module venuePickupDrag
 */
import {
  VENUE_PICKUP_DRAG_THRESHOLD_PX,
  VENUE_PICKUP_SCALE_MAX,
  VENUE_PICKUP_SCALE_STEP,
  normalizeVenuePickupScale,
  PICKUP_BODY_LINE_EM,
  splitPickupPhrases,
  pickupJoinsPreviousChunk,
  venuePickupScaledWidth,
  clampVenuePickupPx,
  normalizeVenuePickupSavedPos,
  venuePickupHintSide,
  venuePickupPosToSave,
  venuePickupSavedPlacement,
  venuePickupViewportBounds
} from '../lib/venuePickupBanner.js';
import { KEY_VENUE_PICKUP_POS, KEY_VENUE_PICKUP_SCALE } from '../lib/storageKeys.js';
import { findNameInfluenceBadge } from '../lib/influenceBadge.js';
import { safeStorageLocalGet, safeStorageLocalSet } from '../lib/safeStorageLocal.js';

/** 会場で人が並ぶ所。[スクロールの枠, その中の人]。枠の外に隠れた人は数えない。 */
const FACE_AREAS = [
  ['.nlsb-topbar-list', '.nlsb-topbar-cell'],
  ['.nlsb-topbar', '.nlsb-topbar-official'],
  ['.nlsb-seats', '.nl-story-userlane-cell, .nlsb-vgrid-unit, .nlsb-seat:not(.nlsb-is-empty)']
];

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
 * @returns {{ scaleWidth: (px: number) => number, placeSoon: () => void, place: (at: { left:number, top:number } | null) => void, watch: (el: Element | null | undefined) => void, avoid: (el: HTMLElement) => void, dragging: () => boolean, moved: () => boolean, later: (fn: () => void, ms?: number) => void }}
 */
export function attachVenuePickupDrag(root, layoutEl, replace, openWho) {
  /** @type {{ cx:number, top:number } | null} */
  let savedPos = null;
  /** 一度でも動かしたことがあるか(保存キーが在る=null でも学習済み)。無ければ初めて出たときに案内を数秒出す。 */
  let learned = true;
  let introShown = false;
  /** @type {{ id:number, sx:number, sy:number, cx0:number, top0:number, moved:boolean } | null} */
  let drag = null;
  /** 直前の押下がドラッグだったか(その後に来る click で発言パネルを開かない)。 */
  let justDragged = false;
  let laterTimer = 0;
  const relayout = () => { try { replace(); } catch { /* 位置合わせの失敗は無視 */ } };
  // サイドパネルの開閉は窓の幅を変える。resize が1回で終わることがあり、細く書いた幅が残る。
  // 窓・visualViewport・html・今の映像を見て、細くなったときも広がったときも placePickup をやり直す。
  let relayoutRaf = 0;
  /** 次に描く直前に1回だけ置き直す。席を書いた直後にその場で測ると、会場全体の並べ直しを待つことになる(遅いPC)。 */
  const placeSoon = () => {
    if (relayoutRaf) return;
    relayoutRaf = requestAnimationFrame(() => { relayoutRaf = 0; relayout(); });
  };
  const relayoutSoon = () => {
    relayout();
    placeSoon();
  };
  const viewportBounds = (/** @type {DOMRect} */ L) => venuePickupViewportBounds(L, { width: window.innerWidth, height: window.innerHeight });
  void safeStorageLocalGet(KEY_VENUE_PICKUP_POS).then((bag) => {
    learned = !!bag && Object.prototype.hasOwnProperty.call(bag, KEY_VENUE_PICKUP_POS);
    savedPos = normalizeVenuePickupSavedPos(bag?.[KEY_VENUE_PICKUP_POS]);
    relayout();
  }).catch(() => {});
  window.addEventListener('resize', relayoutSoon);
  window.visualViewport?.addEventListener('resize', relayoutSoon);
  /** @type {Element | null} */
  let watched = null;
  const boxObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => relayoutSoon()) : null;
  if (boxObserver) {
    if (root.ownerDocument?.documentElement) boxObserver.observe(root.ownerDocument.documentElement);
    boxObserver.observe(layoutEl);
    // 発言が替わって吹き出しが高くなったら、描く前にその場で置き直す(次のコマまで待つと、伸びた分が1コマだけ会場に重なって見える)
    new ResizeObserver(relayout).observe(root);
  }

  // ★りんく「ドラッグでうごかせますとユーザーがわかるようにしてほしい」: つまみ(⠿)を常に出し、
  //   上に「ドラッグで動かせます」の札を、触れたとき・まだ動かしたことのない人には初めて出たときに数秒出す。
  //   スタイルはインライン(会場の CSS は venueBar の行数ラチェットがあるため・ここで完結させる)。
  // ★吹き出し全体の title は付けない(自前の札とブラウザの吹き出しが二重に出て、名前の行を隠した・りんく実機 11/06)。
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
  hint.textContent = openWho ? '✋ ドラッグで移動 ・ 顔か名前をクリックでこの人の発言' : '✋ ドラッグで動かせます(ダブルクリックで元の位置)';
  hint.setAttribute('aria-hidden', 'true');
  Object.assign(hint.style, {
    position: 'absolute', top: '-30px', right: '18px', padding: '3px 10px', borderRadius: '999px',
    background: 'rgba(31, 35, 40, 0.88)', color: '#fff', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap',
    pointerEvents: 'none', opacity: '0', transition: 'opacity 0.2s'
  });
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
      font: 'inherit', fontSize: 'min(0.75em, 22px)', fontWeight: '700', lineHeight: '1', padding: '0.3em 0.55em', borderRadius: '999px',
      border: '1px solid rgb(31 35 40 / 30%)', background: '#fff', color: '#1f2328', cursor: 'pointer', whiteSpace: 'nowrap'
    });
    return b;
  };
  const smallerBtn = sizeBtn('A−', '文字を小さく');
  const biggerBtn = sizeBtn('A＋', '文字を大きく(最大は画面いっぱい)');
  const maxBtn = sizeBtn('最大', '画面いっぱいにする');
  sizeBar.append(smallerBtn, biggerBtn, maxBtn);
  grip.style.marginLeft = '0';
  root.append(sizeBar, grip, hint);
  root.addEventListener('pointerenter', () => { sizeBar.style.opacity = '1'; });
  root.addEventListener('pointerleave', () => { sizeBar.style.opacity = '0.55'; });

  /** 選んだ大きさ(覚える値)。scale は実際に出している大きさ=窓に収まるところまで締めたもの。 */
  let desired = 1;
  let scale = 1;
  /** 同じ中身・同じ窓なら測り直さない。 */
  let fittedFor = '';
  /** fit の中の relayout が place をまた呼ぶので、入れ子にしない。 */
  let fitting = false;
  const applyScale = (/** @type {number} */ s) => {
    scale = s;
    root.style.setProperty('--nlsb-pickup-s', String(s));
    root.toggleAttribute('data-big', s > 1);
  };
  /** 吹き出し(尻尾 20px 込み)が窓に収まり、横にもあふれていないか。 */
  const fitsWindow = () => { fitName(); fitBodyWrap(); const body = root.querySelector('.nlsb-pickup__body'); const bodyOk = !(body instanceof HTMLElement) || body.scrollWidth <= body.clientWidth + 1; return root.getBoundingClientRect().height + 20 <= window.innerHeight - 8 && root.scrollWidth <= root.clientWidth + 1 && bodyOk; };
  /**
   * 本文が読める形か。1行に収まるか、折り返しても1行に本文 PICKUP_BODY_LINE_EM 文字ぶんは入る。
   *   さらに、文節の途中で折れていない、どの行も1〜2文字だけになっていない。
   *   狭い窓で「最大」にすると、窓の高さに収まるまで文字だけが大きくなり、1行に1〜4文字ずつに割れていた。
   */
  const bodyLines = (/** @type {HTMLElement} */ body) => {
    /** @type {{ top: number, s: string }[]} */
    const lines = [];
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = walker.nextNode())) {
      const data = /** @type {Text} */ (t).data;
      for (let i = 0; i < data.length; i += 1) {
        if (/\s/.test(data[i]) || data[i] === '\u2060') continue;
        const rg = document.createRange();
        rg.setStart(t, i);
        rg.setEnd(t, i + 1);
        const q = rg.getBoundingClientRect();
        if (!q.width && !q.height) continue;
        const top = Math.round(q.top);
        let line = lines.find((l) => Math.abs(l.top - top) <= 4);
        if (!line) { line = { top, s: '' }; lines.push(line); }
        line.s += data[i];
      }
    }
    return lines.sort((a, b) => a.top - b.top);
  };
  const readableLines = () => {
    const body = root.querySelector('.nlsb-pickup__body');
    if (!(body instanceof HTMLElement)) return true;
    const fs = parseFloat(getComputedStyle(body).fontSize) || 0;
    const w = body.getBoundingClientRect().width;
    if (!(fs > 0) || !(w > 0)) return true;
    const lines = bodyLines(body);
    for (const ph of body.querySelectorAll('.nlsb-pickup__ph:not([data-split])')) {
      if (ph.getBoundingClientRect().width > w + 0.5) return false;
    }
    if (lines.length < 2) return true;
    if (w / fs + 0.05 < PICKUP_BODY_LINE_EM) return false;
    if (lines.some((l) => Array.from(l.s).length <= 2)) return false;
    if (scale > 1.001 && lines.length >= 2) {
      const lastLen = Array.from(lines[lines.length - 1].s).length;
      const prevLen = Array.from(lines[lines.length - 2].s).length;
      if (lastLen <= 3 && prevLen >= 8) return false;
    }
    // 文節（または、文節が1行に入らないときの語）が2行にまたがっていたら、語の途中で折れている。
    for (const unit of body.querySelectorAll('.nlsb-pickup__ph:not([data-split]), .nlsb-pickup__wd:not([data-split])')) {
      const tops = [...unit.getClientRects()].filter((q) => q.width || q.height).map((q) => q.top);
      if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) return false;
    }
    return true;
  };
  const fitsAndReads = () => fitsWindow() && readableLines();
  /**
   * 名前と、その横の人数の札を1行に収める。名前は折り返さない(CSS)ので、入り切らないと吹き出しの横へはみ出す。
   *   はみ出すときは名前と札の文字だけを、収まる倍率まで縮める。本文の大きさは変えない。
   */
  /**
   * 本文を文節ごとの span にする。折り返しは文節の境目だけで起きる（CSS で文節は nowrap）。
   *   以前は overflow-wrap: anywhere で、どの文字の間でも折れたので「お金を稼 / ぐ才能ある」「寒い上に水も冷 / たい」になった。
   *   文節そのものが1行より長いときだけ、その文節の中を語の境目で折る。語も1行より長いときだけ、その語の中で折る。
   */
  /**
   * 1行より長いまとまりを、語の境目で複数行に折る。<br> を入れて折れたら true。
   *   折れ目の候補は語の境目。行頭に来られない語（助詞・助動詞・送り仮名）の前と、漢字が続く途中は候補にしない。
   *   候補だけでどの行も収められないとき（長い英数字など）だけ、文字の間も候補にする。
   *   行数をいちばん少なくしたうえで、いちばん長い行がいちばん短くなる折り方を選ぶ（最後の行に1〜2文字だけ残さない）。
   */
  const breakLongChunk = (/** @type {HTMLElement} */ c, /** @type {number} */ avail) => {
    const wds = [...c.querySelectorAll('.nlsb-pickup__wd')].filter((w) => w instanceof HTMLElement);
    if (wds.length < 2 && !(c.textContent || '').length) return false;
    /** @type {{ node: Text, offset: number, endNode: Text, endOffset: number, before: string, after: string, wordStart: boolean }[]} */
    /** @type {{ node: Text, text: string, wordStart: boolean }[]} */
    const chars = [];
    for (const wd of wds.length ? wds : [c]) {
      // 語の中の文字が複数のテキスト節に分かれていることがある（「まで」が「ま」「で」）。全部の文字を順に見る。
      const walker = wd.ownerDocument.createTreeWalker(wd, NodeFilter.SHOW_TEXT);
      let tn;
      let first = true;
      while ((tn = walker.nextNode())) {
        if (!(tn instanceof Text)) continue;
        let off = 0;
        for (const ch of Array.from(tn.data)) {
          chars.push({ node: tn, text: ch, wordStart: first && off === 0 && chars.length > 0 });
          off += ch.length;
        }
      }
      first = false;
    }
    if (chars.length < 2) return false;
    const left = c.getBoundingClientRect().left;
    const xOf = (/** @type {number} */ i) => {
      if (i >= chars.length) {
        const last = chars[chars.length - 1];
        const rg = document.createRange();
        rg.setStart(last.node, last.node.data.length);
        rg.collapse(true);
        const q = rg.getBoundingClientRect();
        return q.left || c.getBoundingClientRect().right;
      }
      const rg = document.createRange();
      rg.setStart(chars[i].node, 0);
      // offset within node
      let o = 0;
      for (let k = 0; k < i; k += 1) if (chars[k].node === chars[i].node) o += chars[k].text.length;
      rg.setStart(chars[i].node, o);
      rg.collapse(true);
      return rg.getBoundingClientRect().left;
    };
    void left;
    /** @type {number[]} */
    const xs = [];
    for (let i = 0; i <= chars.length; i += 1) xs.push(xOf(i));
    const width = (/** @type {number} */ a, /** @type {number} */ b) => xs[b] - xs[a];
    const textOf = (/** @type {number} */ a, /** @type {number} */ b) => chars.slice(a, b).map((x) => x.text).join('');
    const wordAfter = (/** @type {number} */ i) => {
      let e = i + 1;
      while (e < chars.length && !chars[e].wordStart) e += 1;
      return textOf(i, e);
    };
    // 行頭に来てもまだ読める語の前か。助詞・語尾（ましょう の しょう 等）・1文字のかなの前では折らない。
    const softStart = (/** @type {number} */ i) => {
      const prev = textOf(0, i);
      const next = wordAfter(i);
      if (/^[ごお]$/.test(next)) return true;
      if (!pickupJoinsPreviousChunk(prev, next)) return true;
      if (/^(しま|いたし|くださ|なさ)$/.test(next)) return true;
      return false;
    };
    const allowed = (/** @type {number} */ i, /** @type {boolean} */ loose) => {
      if (!chars[i].wordStart) return loose && !/^[んンぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶー〜～、。，．,.！？!?]$/.test(chars[i].text);
      return softStart(i);
    };
    const solve = (/** @type {boolean} */ loose) => {
      const n = chars.length;
      /** @type {number[]} */
      const cand = [0];
      for (let i = 1; i < n; i += 1) if (allowed(i, loose)) cand.push(i);
      cand.push(n);
      const m = cand.length;
      const INF = Infinity;
      /** @type {number[]} */
      const lines = new Array(m).fill(INF);
      /** @type {number[]} */
      const worst = new Array(m).fill(INF);
      /** @type {number[]} */
      const prev = new Array(m).fill(-1);
      lines[0] = 0; worst[0] = 0;
      for (let j = 1; j < m; j += 1) {
        for (let k = j - 1; k >= 0; k -= 1) {
          const w = width(cand[k], cand[j]);
          if (w > avail + 0.5) break;
          if (lines[k] === INF) continue;
          // 語の途中で折るより、語の境目で折るほうを選ぶ。
          const ln = lines[k] + 1 + (cand[j] < n && !chars[cand[j]].wordStart ? 0.25 : 0);
          const wo = Math.max(worst[k], w);
          if (ln < lines[j] || (ln === lines[j] && wo < worst[j] - 0.5)) { lines[j] = ln; worst[j] = wo; prev[j] = k; }
        }
      }
      if (lines[m - 1] === INF) return null;
      /** @type {number[]} */
      const cuts = [];
      for (let j = prev[m - 1]; j > 0; j = prev[j]) cuts.push(cand[j]);
      return cuts.reverse();
    };
    let cuts = solve(false);
    if (!cuts || cuts.some((i) => !chars[i].wordStart)) {
      const strict = solve(false);
      const looseCuts = solve(true);
      cuts = strict && !(looseCuts && looseCuts.length < strict.length) ? strict : (looseCuts || strict);
    }
    if (!cuts || !cuts.length) return false;
    const doc = c.ownerDocument;
    for (const i of cuts) {
      const br = doc.createElement('br');
      const ch = chars[i];
      let o = 0;
      for (let k = 0; k < i; k += 1) if (chars[k].node === ch.node) o += chars[k].text.length;
      if (o === 0) ch.node.parentNode?.parentNode?.insertBefore(br, ch.node.parentNode);
      else {
        const tail = ch.node.splitText(o);
        // 語の途中で折るときは、その文字の直前（同じ語の span の中）に入れる。
        tail.parentNode?.insertBefore(br, tail);
      }
    }
    return true;
  };
  const fitBodyWrap = () => {
    const body = root.querySelector('.nlsb-pickup__body');
    if (!(body instanceof HTMLElement)) return;
    body.style.removeProperty('text-wrap');
    if (root.hasAttribute('data-empty') || !body.textContent) return;
    if (body.querySelector('img, .nl-emote')) return;
    const raw = (body.textContent || '').replace(/\u2060/g, '');
    if (body.dataset.nlPh !== raw || !body.querySelector('.nlsb-pickup__ph')) {
      const doc = body.ownerDocument;
      const frag = doc.createDocumentFragment();
      for (const phrase of splitPickupPhrases(raw)) {
        const ph = doc.createElement('span');
        ph.className = 'nlsb-pickup__ph';
        let words = [phrase];
        try {
          const S = /** @type {any} */ (Intl).Segmenter;
          if (typeof S === 'function') words = [...new S('ja', { granularity: 'word' }).segment(phrase)].map((x) => x.segment);
        } catch { /* 語に分けられなければ文節のまま */ }
        if (words.join('') !== phrase) words = [phrase];
        // URL は「/」の後ろでだけ折る。語に分けると「-」の後ろでも折れて、ID の途中で切れていた。
        if (/^https?:\/\//i.test(phrase)) words = phrase.match(/[^/]*\/+|[^/]+$/g) || [phrase];
        for (const wd of words) {
          const w = doc.createElement('span');
          w.className = 'nlsb-pickup__wd';
          w.textContent = wd;
          ph.append(w);
        }
        if (frag.childNodes.length) frag.append(doc.createElement('wbr'));
        frag.append(ph);
      }
      body.replaceChildren(frag);
      body.dataset.nlPh = raw;
    }
    const avail = body.getBoundingClientRect().width;
    if (!(avail > 0)) return;
    const canShrink = scale > 1.001;
    for (const ph of body.querySelectorAll('.nlsb-pickup__ph')) {
      if (!(ph instanceof HTMLElement)) continue;
      // 前回のまとめを戻す
      for (const wbr of [...ph.querySelectorAll('wbr')]) wbr.remove();
      for (const br of [...ph.querySelectorAll('br')]) br.remove();
      for (const ck of [...ph.querySelectorAll('.nlsb-pickup__ck')]) ck.replaceWith(...ck.childNodes);
      ph.removeAttribute('data-split');
      for (const wd of ph.querySelectorAll('.nlsb-pickup__wd')) wd.removeAttribute('data-split');
      for (const wd of ph.querySelectorAll('.nlsb-pickup__wd')) if (wd instanceof HTMLElement) wd.style.removeProperty('font-size');
      if (ph.getBoundingClientRect().width <= avail + 0.5) continue;
      // 文節が1行より長い。まだ縮められるなら縮めて文節を割らない。最小の大きさでも入らないときだけ、
      //   文節の中の「かな以外で始まる語」の前で折る（かなで始まる語＝送り仮名・助詞の続きでは折らない）。
      const isUrlPh = /^https?:\/\//i.test(ph.textContent || '');
      if (canShrink && !isUrlPh) continue;
      ph.setAttribute('data-split', '');
      const doc = ph.ownerDocument;
      let ck = /** @type {HTMLElement | null} */ (null);
      for (const wd of [...ph.children]) {
        const head = (wd.textContent || '').replace(/\u2060/g, '');
        const prevText = ck ? ck.textContent || '' : '';
        const urlBreak = isUrlPh ? /\/$/.test(prevText) : /[/:\-_?=&.]$/.test(prevText);
        const join = !!ck && !isUrlPh && !urlBreak && pickupJoinsPreviousChunk(prevText, head);
        if (!join) {
          if (ck) ph.insertBefore(doc.createElement('wbr'), wd);
          ck = doc.createElement('span');
          ck.className = 'nlsb-pickup__ck';
          ph.insertBefore(ck, wd);
        }
        /** @type {HTMLElement} */ (ck).append(wd);
      }
      for (const c of ph.querySelectorAll('.nlsb-pickup__ck')) {
        if (c.getBoundingClientRect().width > avail + 0.5) {
          // まとまり自体が1行より長い。どこでも折れる扱い(overflow-wrap: anywhere)にすると
          //   「ありがとうございま / した」「ここまでにし / ましょう」のように語尾だけが次の行へ落ちる。
          //   まとまりの中の語の境目から、どの行も短くなりすぎず行の長さがそろう折り方を選んで <br> で折る。
          // URL の「/」で区切ったまとまりが1行より少しだけ長いとき（幅320でチャンネルIDが約248px・本文の幅240px）、
          //   どこでも折れる扱いにすると「UCjg5- / lUiUzdmzzBRY9Xqrhw」のように「-」の後ろでIDの途中が切れていた。
          //   そのまとまりの文字だけを、1行に収まる大きさまで小さくして折らない（12px より小さくなるときは従来どおり折る）。
          let urlFitted = false;
          if (isUrlPh) {
            const cw = c.getBoundingClientRect().width;
            const fs = parseFloat(getComputedStyle(c).fontSize) || 0;
            const fit = cw > 0 && fs > 0 ? Math.floor(fs * (avail / cw) * 0.98 * 100) / 100 : 0;
            if (fit >= 12 && fit < fs) {
              for (const wd of c.querySelectorAll('.nlsb-pickup__wd')) if (wd instanceof HTMLElement) wd.style.fontSize = fit + 'px';
              urlFitted = c.getBoundingClientRect().width <= avail + 0.5;
              if (!urlFitted) for (const wd of c.querySelectorAll('.nlsb-pickup__wd')) if (wd instanceof HTMLElement) wd.style.removeProperty('font-size');
            }
          }
          if (!urlFitted && (isUrlPh || !breakLongChunk(/** @type {HTMLElement} */ (c), avail))) {
            c.setAttribute('data-split', '');
            for (const wd of c.querySelectorAll('.nlsb-pickup__wd')) wd.setAttribute('data-split', '');
          }
        }
      }
    }
  };
  const fitName = () => {
    const meta = root.querySelector('.nlsb-pickup__meta');
    const main = root.querySelector('.nlsb-pickup__main');
    if (!(meta instanceof HTMLElement) || !(main instanceof HTMLElement)) return;
    meta.style.removeProperty('font-size');
    const count = findNameInfluenceBadge(meta);
    if (count) count.style.removeProperty('font-size');
    if (root.hasAttribute('data-empty') || !meta.textContent) return;
    const avail = main.getBoundingClientRect().width;
    if (!(avail > 0)) return;
    let need = meta.getBoundingClientRect().width;
    if (count) need += count.getBoundingClientRect().width + (parseFloat(getComputedStyle(count).marginLeft) || 0);
    if (!(need > avail + 0.5)) return;
    const fs = parseFloat(getComputedStyle(meta).fontSize) || 0;
    if (!(fs > 0)) return;
    const ratio = (avail / need) * 0.98;
    meta.style.fontSize = Math.floor(fs * ratio * 100) / 100 + 'px';
    if (count) {
      const cf = parseFloat(getComputedStyle(count).fontSize) || 0;
      if (cf > 0) count.style.fontSize = Math.floor(cf * ratio * 100) / 100 + 'px';
    }
  };
  /**
   * 位置の基準は会場(layoutEl)。吹き出しの親が会場でなくても、親との差を足して同じ場所に出す。
   *   親を吹き出しの層より手前へ移したので、親は会場の外(stage)になりうる。
   */
  const writePos = (/** @type {number} */ left, /** @type {number} */ top) => {
    const op = root.offsetParent;
    let dx = 0;
    let dy = 0;
    if (op && op !== layoutEl && op.contains(layoutEl)) {
      const L = layoutEl.getBoundingClientRect();
      const P = op.getBoundingClientRect();
      dx = L.left - P.left - op.clientLeft;
      dy = L.top - P.top - op.clientTop;
    }
    root.style.left = `${Math.round((left + dx) * 100) / 100}px`;
    root.style.top = `${Math.round((top + dy) * 100) / 100}px`;
  };
  const paintButtons = () => {
    const atMax = desired >= VENUE_PICKUP_SCALE_MAX;
    maxBtn.textContent = atMax ? '戻す' : '最大';
    maxBtn.title = atMax ? 'いつもの大きさへ戻す' : '画面いっぱいにする';
    smallerBtn.disabled = scale <= 1 && !atMax;
    biggerBtn.disabled = atMax || scale < desired;
  };
  /** 選んだ大きさを、窓に収まるいちばん大きいところまでで出す(実際に置いて測る)。 */
  const fit = () => {
    if (root.hasAttribute('data-empty')) return;
    const key = `${desired}|${root.dataset.nlPickupKey || ''}|${window.innerWidth}x${window.innerHeight}`;
    // 同じ中身でも、あとから影響力の札が付くなどで高さが変わることがある。収まって読める間だけ測り直さない。
    if (key === fittedFor && (desired <= 1 || scale <= 1 || fitsAndReads())) return;
    fittedFor = key;
    const maxReadable = Math.max(4, Math.min(8, Math.floor((window.innerHeight * 0.14) / 18 * 100) / 100));
    const target = Math.min(desired, maxReadable);
    applyScale(target);
    relayout();
    if (target > 1 && !fitsAndReads()) {
      let lo = 1;
      let hi = target;
      for (let i = 0; i < 9; i += 1) {
        applyScale((lo + hi) / 2);
        relayout();
        if (fitsAndReads()) lo = scale; else hi = scale;
      }
      applyScale(Math.floor(lo * 100) / 100);
      relayout();
    }
    paintButtons();
  };
  const choose = (/** @type {number} */ next) => {
    desired = normalizeVenuePickupScale(next);
    fittedFor = '';
    fit();
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_SCALE]: desired }).catch(() => {});
  };
  // 小さく/大きくは今出ている大きさから1段(最大のあとに「小さく」を押しても1段ずつ戻る)
  smallerBtn.addEventListener('click', () => choose(scale / VENUE_PICKUP_SCALE_STEP));
  biggerBtn.addEventListener('click', () => choose(scale * VENUE_PICKUP_SCALE_STEP));
  maxBtn.addEventListener('click', () => {
    choose(desired >= VENUE_PICKUP_SCALE_MAX ? 1 : VENUE_PICKUP_SCALE_MAX);
  });
  paintButtons();
  void safeStorageLocalGet(KEY_VENUE_PICKUP_SCALE).then((bag) => {
    desired = normalizeVenuePickupScale(bag?.[KEY_VENUE_PICKUP_SCALE]);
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
      const body = String(root.querySelector('.nlsb-pickup__body')?.textContent || '').replace(/⁠/g, '').trim();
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

  root.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    if (ev.target instanceof Element && ev.target.closest('.nlsb-pickup__size')) return; // 大きさのボタンはドラッグにしない
    justDragged = false;
    // 名前リンクから始めてもドラッグできる(動かなければ click=発言パネル)。発言パネルが無い使い方だけ従来どおりリンク優先。
    if (!openWho && ev.target instanceof Element && ev.target.closest('a[href]')) return;
    const r = root.getBoundingClientRect();
    const L = layoutEl.getBoundingClientRect();
    drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, cx0: r.left + r.width / 2 - L.left, top0: r.top - L.top, moved: false };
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
      root.style.cursor = 'grabbing';
      showHint(false);
    }
    ev.preventDefault();
    const L = layoutEl.getBoundingClientRect();
    const p = clampVenuePickupPx(d.cx0 + dx, d.top0 + dy, L, root.getBoundingClientRect(), viewportBounds(L));
    writePos(p.left, p.top);
  });
  const endDrag = (/** @type {PointerEvent} */ ev) => {
    const d = drag;
    if (!d || ev.pointerId !== d.id) return;
    drag = null;
    root.removeAttribute('data-dragging');
    root.style.cursor = 'grab';
    if (!d.moved) return;
    justDragged = true;
    learned = true;
    const L = layoutEl.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    const toSave = venuePickupPosToSave({ left: r.left + r.width / 2 - L.left, top: r.top - L.top }, L);
    if (!toSave) return;
    savedPos = toSave;
    root.setAttribute('data-moved', '1');
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_POS]: toSave }).catch(() => {});
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  root.addEventListener('dblclick', (ev) => {
    if (ev.target instanceof Element && ev.target.closest('a[href], .nlsb-pickup__size')) return;
    if (openWho && ev.target instanceof Element && whoTargets().some((el) => el.contains(/** @type {Node} */ (ev.target)))) return; // 顔・名前はクリック=発言パネル
    savedPos = null;
    void safeStorageLocalSet({ [KEY_VENUE_PICKUP_POS]: null }).catch(() => {});
    relayout();
  });
  return {
    /** 映像に合わせた幅を今の大きさに広げる(venueBar の placePickup が書く幅)。 */
    scaleWidth: (px) => venuePickupScaledWidth(px, scale, window.innerWidth),
    placeSoon,
    /** 映像（別窓は中央の枠）の大きさが変わったら幅を計算し直す。同じ要素は一度だけ見る。 */
    watch(el) {
      if (!boxObserver || !el || el === watched) return;
      if (watched) boxObserver.unobserve(watched);
      watched = el;
      boxObserver.observe(el);
    },
    /** 重ねない相手(会場の箱)。席が埋まって箱が伸びたとき・箱を動かし終えたときに置き直す。 */
    avoid(el) {
      boxObserver?.observe(el);
      el.addEventListener('pointerup', relayoutSoon);
    },
    /** 置く: ドラッグ中は触らない・保存位置があればそこ(窓の内側に締める)・無ければ自動位置 at(null=CSS の既定)。 */
    place(at) {
      if (drag) return;
      if (!fitting && desired > 1) { fitting = true; try { fit(); } finally { fitting = false; } }
      if (!fitting) fitName();
      fitBodyWrap();
      const L = layoutEl.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      const saved = venuePickupSavedPlacement(savedPos, L, box, viewportBounds(L));
      // 自動位置も、大きさに関係なく窓の内側に締める。
      //   狭い窓では映像の中央が窓の右寄りになり、いつもの大きさでも吹き出しの右(大きさのボタン)が窓の外へ出ていた。
      const auto = at || { left: box.left + box.width / 2 - L.left, top: box.top - L.top };
      const pos = saved || (at || scale > 1 ? clampVenuePickupPx(auto.left, auto.top, L, box, viewportBounds(L)) : at);
      if (pos) writePos(pos.left, pos.top);
      else if (root.offsetParent && root.offsetParent !== layoutEl) writePos(L.width / 2, 20);
      else { root.style.left = ''; root.style.top = ''; }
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
