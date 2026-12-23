/** @vitest-environment happy-dom */
import { describe, it, expect, afterEach } from 'vitest';
import { paintStoryUserLaneDomFilled, resetStoryUserLaneDom, skipStoryUserLanePaint } from './renderStoryUserLaneDom.js';

const IO = {
  storyAvatarLoadGuard: { pickDisplaySrc: (s) => s, noteRemoteAttempt: () => {} },
  isHttpOrHttpsUrl: (u) => /^https?:/.test(String(u || '')),
  storyTileUsesYukkuriTvStyle: () => false,
  upgradeAnonymousAvatarImage: () => {},
};
const FACES = { faceLink: 'l.png', faceGift: 'g.png', faceAd: 'a.png', faceKonta: 'k.png', faceTanu: 't.png' };

function makeEls() {
  const mk = () => document.createElement('div');
  const els = {
    stack: mk(), laneLink: mk(), laneGift: mk(), laneAd: mk(), laneKonta: mk(), laneTanu: mk(),
    hintLink: mk(), linkWrap: mk(), giftWrap: mk(), adWrap: mk(),
    guideTop: mk(), guideLinesTop: mk(), guideMidGift: mk(), guideLinesMidGift: mk(),
    guideMidAd: mk(), guideLinesMidAd: mk(), guideMidKonta: mk(), guideLinesMidKonta: mk(),
    guideMidTanu: mk(), guideLinesMidTanu: mk(), guideBottom: mk(), guideLinesBottom: mk(),
  };
  els.laneLink.id = 'sceneStoryUserLaneLink';
  els.laneLink.className = 'nl-story-userlane';
  return els;
}

function cell(i) {
  return {
    displaySrc: `https://yt3.ggpht.com/u${i}=s88-c-k-c0x00ffffff-no-rj`,
    title: `人${i}`,
    meta: { idLine: `id${i}`, nameLine: `人${i}` },
    entry: { userId: `u${i}` },
  };
}

function people(n) {
  return Array.from({ length: n }, (_, i) => cell(i));
}

/** @param {HTMLElement} el @param {{ width: number, height: number }} box */
function stubScrollGeometry(el, box) {
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => box.width });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => box.height });
  let top = 0;
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (v) => { top = Number(v) || 0; },
  });
  const view = el.ownerDocument.defaultView;
  const orig = view.getComputedStyle.bind(view);
  view.getComputedStyle = (node, pseudo) => {
    const cs = orig(node, pseudo);
    if (node === el) {
      return new Proxy(cs, {
        get(target, prop) {
          if (prop === 'overflowY') return 'auto';
          if (prop === 'maxHeight') return `${box.height}px`;
          return Reflect.get(target, prop);
        },
      });
    }
    return cs;
  };
}

function flushFrames() {
  return new Promise((resolve) => {
    const w = window;
    if (typeof w.requestAnimationFrame === 'function') w.requestAnimationFrame(() => w.requestAnimationFrame(() => resolve()));
    else resolve();
  });
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('顔レーンの見える行だけ描画', () => {
  it('幅が測れないときも、人数が多ければ窓の分だけ DOM に置く（全員は置かない）', () => {
    const els = makeEls();
    const items = people(2000);
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 2000, IO, {});
    expect(els.laneLink.children.length).toBeGreaterThan(0);
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('2000');
  });

  it('測れるとき、1000 人でも DOM は窓の分だけ。スクロールで後列に届く。顔 URL は s40', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    const items = people(1000);
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, {});
    const cells = () => [...els.laneLink.querySelectorAll('.nl-story-userlane-cell')];
    expect(cells().length).toBeGreaterThan(20);
    expect(cells().length).toBeLessThan(200);
    expect(els.laneLink.style.paddingBottom).not.toBe('');
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('1000');
    expect(cells()[0].getAttribute('data-lane-index')).toBe('0');
    const img = cells()[0].querySelector('img');
    expect(img?.getAttribute('src') || img?.src || '').toContain('=s40-');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(cells().some((c) => (c.getAttribute('title') || c.textContent || '').includes('人0'))).toBe(true);

    els.laneLink.scrollTop = 58 * 20;
    els.laneLink.dispatchEvent(new Event('scroll'));
    await flushFrames();
    const later = cells();
    expect(later.length).toBeGreaterThan(20);
    expect(later.length).toBeLessThan(200);
    const indexes = later.map((c) => Number(c.getAttribute('data-lane-index')));
    expect(Math.min(...indexes)).toBeGreaterThan(0);
    expect(Math.max(...indexes)).toBeGreaterThan(80);
    expect(Math.max(...indexes)).toBeLessThan(1000);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('1000');
  });

  it('新しい人が増えても名簿から消さない（先頭に足すと先頭が見える）', () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    paintStoryUserLaneDomFilled(els, FACES, { link: people(80), gift: [], ad: [], konta: [], tanu: [] }, 80, IO, {});
    const newer = [cell('new'), ...people(80)];
    newer[0].title = '新人';
    newer[0].meta.nameLine = '新人';
    paintStoryUserLaneDomFilled(els, FACES, { link: newer, gift: [], ad: [], konta: [], tanu: [] }, 81, IO, {});
    const first = els.laneLink.querySelector('.nl-story-userlane-cell');
    expect(first && (first.getAttribute('title') || first.textContent || '')).toMatch(/新人/);
  });

  it('会場の席番号がある段は仮想化しない（全員 DOM のまま）', () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    const items = people(80).map((p, i) => ({ ...p, _venueSeatIndex: i }));
    paintStoryUserLaneDomFilled(
      els,
      FACES,
      { link: items, gift: [], ad: [], konta: [], tanu: [] },
      80,
      IO,
      {
        wrapTileEl: (tileEl, item, index) => {
          const wrap = document.createElement('div');
          wrap.className = 'nlsb-seat';
          wrap.dataset.seatIndex = String(index);
          wrap.appendChild(tileEl);
          return wrap;
        },
      }
    );
    expect(els.laneLink.children.length).toBe(80);
    expect(els.laneLink.style.paddingBottom).toBe('');
  });

  it('会場の包み(wrapTileEl)がある段は、席番号が無くても仮想化しない', () => {
    const els = makeEls();
    const stack = document.createElement('div');
    stack.className = 'nlsb-venue-lane-stack';
    stack.appendChild(els.laneLink);
    document.body.appendChild(stack);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    const items = people(80).map((p) => ({ ...p, _venueSeatIndex: -1 }));
    paintStoryUserLaneDomFilled(
      els,
      FACES,
      { link: items, gift: [], ad: [], konta: [], tanu: [] },
      80,
      IO,
      {
        wrapTileEl: (tileEl) => {
          const wrap = document.createElement('div');
          wrap.className = 'nlsb-seat';
          wrap.appendChild(tileEl);
          return wrap;
        },
      }
    );
    expect(els.laneLink.children.length).toBe(80);
    expect(els.laneLink.style.paddingBottom).toBe('');
  });

  it('同じ窓のまま再描画しても、DOM 枚数は窓の分のまま', () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    const items = people(80);
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 80, IO, {});
    const n1 = els.laneLink.querySelectorAll('.nl-story-userlane-cell').length;
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 80, IO, {});
    const n2 = els.laneLink.querySelectorAll('.nl-story-userlane-cell').length;
    expect(n1).toBeGreaterThan(10);
    expect(n1).toBeLessThan(80);
    expect(n2).toBe(n1);
  });

  it('★描き直しを省く回でも、見えている顔の「+N件」札が付いて消える(2026-12-23: 札が1分を過ぎても残った)', () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    const list = people(200);
    paintStoryUserLaneDomFilled(els, FACES, { link: list, gift: [], ad: [], konta: [], tanu: [] }, 200, IO);
    const tile = () => els.laneLink.querySelector('[data-user-key="u:u3"]');
    expect(tile()).toBeTruthy();
    const sync = (pulse) => skipStoryUserLanePaint(els, { link: list.map((p, i) => (i === 3 && pulse ? { ...p, pulse } : p)) }, 'sig-same');
    sync({ heat: 2, heatTier: 'small' });
    expect(tile().getAttribute('data-pulse')).toBe('+2件');
    expect(els.laneLink.querySelectorAll('[data-pulse]').length).toBe(1);
    sync(null);
    expect(tile().getAttribute('data-pulse')).toBeNull();
    // 顔ぶれが違う供給(縮小ガード)では、別の人の札を付けない
    skipStoryUserLanePaint(els, { link: list.slice(1).map((p) => ({ ...p, pulse: p.entry.userId === 'u4' ? { heat: 1, heatTier: 'small' } : undefined })) }, 'shrink-guard');
    expect(tile().getAttribute('data-pulse')).toBeNull();
  });

  it('reset で余白と聞き取りを片付ける', () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    paintStoryUserLaneDomFilled(els, FACES, { link: people(80), gift: [], ad: [], konta: [], tanu: [] }, 80, IO, {});
    expect(els.laneLink.children.length).toBeLessThan(80);
    resetStoryUserLaneDom(els);
    expect(els.laneLink.children.length).toBe(0);
    expect(els.laneLink.style.paddingTop).toBe('');
    expect(els.laneLink.style.paddingBottom).toBe('');
  });

  it('スクロール枠が .nl-main のときも、人数が多くなれば DOM は窓の分だけ', () => {
    const els = makeEls();
    const main = document.createElement('div');
    main.className = 'nl-main';
    Object.defineProperty(main, 'clientWidth', { configurable: true, get: () => 360 });
    Object.defineProperty(main, 'clientHeight', { configurable: true, get: () => 400 });
    let top = 0;
    Object.defineProperty(main, 'scrollTop', { configurable: true, get: () => top, set: (v) => { top = Number(v) || 0; } });
    const view = main.ownerDocument.defaultView;
    const orig = view.getComputedStyle.bind(view);
    view.getComputedStyle = (node, pseudo) => {
      const cs = orig(node, pseudo);
      if (node === main) {
        return new Proxy(cs, { get(target, prop) { if (prop === 'overflowY') return 'auto'; return Reflect.get(target, prop); } });
      }
      return cs;
    };
    main.appendChild(els.laneLink);
    document.body.appendChild(main);
    Object.defineProperty(els.laneLink, 'clientWidth', { configurable: true, get: () => 360 });
    paintStoryUserLaneDomFilled(els, FACES, { link: people(200), gift: [], ad: [], konta: [], tanu: [] }, 200, IO, {});
    const n = els.laneLink.querySelectorAll('.nl-story-userlane-cell').length;
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(200);
  });

  it('2 万人でも DOM は窓の分だけ。名簿の人数は段に残る', () => {
    const els = makeEls();
    const items = people(20000);
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 20000, IO, {});
    expect(els.laneLink.children.length).toBeGreaterThan(0);
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('20000');
  });


  it('見える範囲をずらしても段の高さは変わらない(実際の並びが見積もりと違っても、下の余白で合わせる)', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    // 実際は小さい顔で1行12人・行の高さ40px(見積もりは1行6人・58px)。先頭の窓と後ろの窓で並んだ高さが変わる
    const lane = els.laneLink;
    const px = (v) => Number.parseFloat(v || '0') || 0;
    Object.defineProperty(lane, 'scrollHeight', {
      configurable: true,
      get: () => px(lane.style.paddingTop) + Math.ceil(lane.children.length / 12) * 40 + px(lane.style.paddingBottom),
    });
    paintStoryUserLaneDomFilled(els, FACES, { link: people(1000), gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, {});
    const first = lane.scrollHeight;
    lane.scrollTop = 58 * 20;
    lane.dispatchEvent(new Event('scroll'));
    await flushFrames();
    expect(Number(lane.querySelector('.nl-story-userlane-cell')?.getAttribute('data-lane-index'))).toBeGreaterThan(0);
    expect(lane.scrollHeight).toBe(first);
  });

  it('並べたタイルの実際の並び(1行の人数・行の高さ・高さの違う顔が混ざる行)を測り、次の窓と余白はその値で決める', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    // 実際は1行12人・行の高さ40px(見積もりは1行6人・58px)。行の中は縦中央ぞろえで、顔の高さは 34px と 26px が混ざる
    const proto = window.HTMLElement.prototype;
    const idx = (el) => Number(el.getAttribute && el.getAttribute('data-lane-index'));
    const tileH = (i) => (i % 3 === 0 ? 26 : 34);
    const saved = ['offsetTop', 'offsetHeight'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]);
    Object.defineProperty(proto, 'offsetTop', { configurable: true, get() { const i = idx(this); return Number.isInteger(i) ? Math.floor(i / 12) * 40 + (34 - tileH(i)) / 2 : 0; } });
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get() { const i = idx(this); return Number.isInteger(i) ? tileH(i) : 0; } });
    try {
      const lane = els.laneLink;
      paintStoryUserLaneDomFilled(els, FACES, { link: people(1000), gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, {});
      lane.scrollTop = 40 * 30;
      lane.dispatchEvent(new Event('scroll'));
      await flushFrames();
      const firstIndex = Number(lane.querySelector('.nl-story-userlane-cell')?.getAttribute('data-lane-index'));
      expect(firstIndex % 12).toBe(0);
      expect(Number.parseFloat(lane.style.paddingTop)).toBe((firstIndex / 12) * 40);
    } finally {
      for (const [k, d] of saved) {
        if (d) Object.defineProperty(proto, k, d);
        else delete proto[k];
      }
    }
  });
  it('上ぞろえの段で背の高い顔(👍・💬 の札の折り返し)が混ざっても、1行を2行に数えず行の高さを正しく測る(動画の横の欄の振動)', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    stubScrollGeometry(els.laneLink, { width: 360, height: 400 });
    // 実際は1行6人・行の高さ86px。上ぞろえ(頭がそろう)で、顔の高さは 72px と 80px(札が折り返した人)が混ざる
    const proto = window.HTMLElement.prototype;
    const idx = (el) => Number(el.getAttribute && el.getAttribute('data-lane-index'));
    const tileH = (i) => (i % 4 === 0 ? 80 : 72);
    const saved = ['offsetTop', 'offsetHeight'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]);
    Object.defineProperty(proto, 'offsetTop', { configurable: true, get() { const i = idx(this); return Number.isInteger(i) ? Math.floor(i / 6) * 86 : 0; } });
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get() { const i = idx(this); return Number.isInteger(i) ? tileH(i) : 0; } });
    try {
      const lane = els.laneLink;
      paintStoryUserLaneDomFilled(els, FACES, { link: people(600), gift: [], ad: [], konta: [], tanu: [] }, 600, IO, {});
      lane.scrollTop = 86 * 30;
      lane.dispatchEvent(new Event('scroll'));
      await flushFrames();
      const firstIndex = Number(lane.querySelector('.nl-story-userlane-cell')?.getAttribute('data-lane-index'));
      expect(firstIndex % 6).toBe(0);
      expect(Number.parseFloat(lane.style.paddingTop)).toBe((firstIndex / 6) * 86);
      // 同じ位置で描き直しても余白は変わらない(往復しない)
      const pad = lane.style.paddingTop;
      lane.dispatchEvent(new Event('scroll'));
      await flushFrames();
      expect(lane.style.paddingTop).toBe(pad);
    } finally {
      for (const [k, d] of saved) {
        if (d) Object.defineProperty(proto, k, d);
        else delete proto[k];
      }
    }
  });
});
