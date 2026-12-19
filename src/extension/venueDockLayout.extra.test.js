/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { arrangeVenueBottomChrome, placeVenueDock, VENUE_DOCK_LAYOUT_CSS } from './venueDockLayout.js';

/**
 * venueDockLayout.extra.test.js
 * ソースの文字ではなく、実際に DOM を組んで placeVenueDock の並びを確かめる。
 * 席（seatsHost）が上、操作（header）と発言欄（composeBox）が下に来ること、
 * タイトルと応援者トップが .nlsb-toprow に入ることを、合成の要素だけで見る。
 */

function el(tagName, className, textContent = '') {
  const node = document.createElement(tagName);
  node.className = className;
  node.textContent = textContent;
  return node;
}

function makeParts({ scrollBits, composeBox } = {}) {
  const parts = {
    seating: el('div', 'nlsb-seating'),
    title: el('div', 'nlsb-title', 'テスト会場'),
    topBar: el('div', 'nlsb-topbar', '応援者テスト'),
    seatsHost: el('div', 'nlsb-seats', '席テスト'),
    scrollBits: scrollBits ?? [
      el('button', 'nlsb-seats-top-btn', '上へ'),
      el('div', 'nlsb-seats-hint', 'ヒントテスト'),
    ],
    header: el('div', 'nlsb-header', '操作テスト'),
    composeBox: composeBox === undefined ? el('div', 'nlsb-compose', '発言テスト') : composeBox,
  };
  return parts;
}

describe('placeVenueDock の並び', () => {
  it('seating の子は toprow → seatsHost → scrollBits（渡した順）→ header → composeBox', () => {
    const parts = makeParts();
    const [topBtn, hint] = parts.scrollBits;

    placeVenueDock(parts);

    const children = [...parts.seating.children].filter((c) => !c.classList.contains('nlsb-atm--neutral')); // ライブで空気がまだ無いときは細い neutral の帯を足す
    expect(children).toHaveLength(5);
    expect(children[0].tagName).toBe('DIV');
    expect(children[0].className).toBe('nlsb-toprow');
    expect(children.slice(1)).toEqual([
      parts.seatsHost,
      hint,
      parts.header,
      parts.composeBox,
    ]);
    // 参照そのものが移っている（作り直しではない）。
    expect(children[1]).toBe(parts.seatsHost);
    expect(children[2]).toBe(hint);
    expect(children[3]).toBe(parts.header);
    expect(children[4]).toBe(parts.composeBox);
    // 2026-12-17: 「▲ 上へ」は下の操作の列の先頭
    expect(parts.header.firstChild).toBe(topBtn);
  });

  it('.nlsb-toprow の中は title → topBar の順で、同じ要素が入る', () => {
    const parts = makeParts();

    placeVenueDock(parts);

    const toprow = parts.seating.children[0];
    expect(toprow.className).toBe('nlsb-toprow');
    expect([...toprow.children]).toEqual([parts.title, parts.topBar]);
    expect(toprow.children[0]).toBe(parts.title);
    expect(toprow.children[1]).toBe(parts.topBar);
    expect(parts.title.parentNode).toBe(toprow);
    expect(parts.topBar.parentNode).toBe(toprow);
    expect(parts.title.textContent).toBe('テスト会場');
    expect(parts.topBar.textContent).toBe('応援者テスト');
    // title / topBar は seating の直接の子にはならない。
    expect([...parts.seating.children]).not.toContain(parts.title);
    expect([...parts.seating.children]).not.toContain(parts.topBar);
  });

  it('scrollBits は渡した順のまま並ぶ（並べ替えしない）', () => {
    const hint = el('div', 'nlsb-seats-hint', 'ヒントテスト');
    const topBtn = el('button', 'nlsb-seats-top-btn', '上へ');
    const extra = el('div', 'nlsb-seats-extra', '追加テスト');
    const parts = makeParts({ scrollBits: [hint, extra, topBtn] });

    placeVenueDock(parts);

    const children = [...parts.seating.children].filter((c) => !c.classList.contains('nlsb-atm--neutral')); // ライブで空気がまだ無いときは細い neutral の帯を足す
    expect(children).toHaveLength(6);
    expect(children[0].className).toBe('nlsb-toprow');
    expect(children.slice(1)).toEqual([
      parts.seatsHost,
      hint,
      extra,
      parts.header,
      parts.composeBox,
    ]);
    expect(parts.header.firstChild).toBe(topBtn);
  });

  it('composeBox が null のときは足さず、落ちない', () => {
    const parts = makeParts({ composeBox: null });
    const [topBtn, hint] = parts.scrollBits;

    expect(() => placeVenueDock(parts)).not.toThrow();

    const children = [...parts.seating.children].filter((c) => !c.classList.contains('nlsb-atm--neutral')); // ライブで空気がまだ無いときは細い neutral の帯を足す
    expect(children).toHaveLength(4);
    expect(children[0].className).toBe('nlsb-toprow');
    expect(children.slice(1)).toEqual([parts.seatsHost, hint, parts.header]);
    expect(parts.header.firstChild).toBe(topBtn);
    expect(children[children.length - 1]).toBe(parts.header);
  });

  it('scrollBits が空配列でも、席・操作・発言欄の順は保たれる', () => {
    const parts = makeParts({ scrollBits: [] });

    expect(() => placeVenueDock(parts)).not.toThrow();

    const children = [...parts.seating.children].filter((c) => !c.classList.contains('nlsb-atm--neutral')); // ライブで空気がまだ無いときは細い neutral の帯を足す
    expect(children).toHaveLength(4);
    expect(children[0].className).toBe('nlsb-toprow');
    expect(children.slice(1)).toEqual([parts.seatsHost, parts.header, parts.composeBox]);
    expect([...children[0].children]).toEqual([parts.title, parts.topBar]);
  });

  it('scrollBits が空で composeBox も null なら、子は toprow・席・操作だけ', () => {
    const parts = makeParts({ scrollBits: [], composeBox: null });

    placeVenueDock(parts);

    const children = [...parts.seating.children].filter((c) => !c.classList.contains('nlsb-atm--neutral')); // ライブで空気がまだ無いときは細い neutral の帯を足す
    expect(children).toHaveLength(3);
    expect(children[0].className).toBe('nlsb-toprow');
    expect(children.slice(1)).toEqual([parts.seatsHost, parts.header]);
  });

  it('すでに別の親に付いている要素も、作り直さずそのまま移る', () => {
    const parts = makeParts();
    const holder = el('div', 'holder-test');
    holder.append(
      parts.title,
      parts.topBar,
      parts.seatsHost,
      ...parts.scrollBits,
      parts.header,
      parts.composeBox,
    );
    expect(holder.children).toHaveLength(7);

    placeVenueDock(parts);

    // 元の親からは全部外れ、同じ参照が seating / toprow の下にいる。
    expect(holder.children).toHaveLength(0);
    const toprow = parts.seating.children[0];
    expect(parts.title.parentNode).toBe(toprow);
    expect(parts.topBar.parentNode).toBe(toprow);
    for (const node of [parts.seatsHost, ...parts.scrollBits.slice(1), parts.header, parts.composeBox]) {
      expect(node.parentNode).toBe(parts.seating);
    }
    expect(parts.scrollBits[0].parentNode).toBe(parts.header);
    expect(parts.seatsHost.textContent).toBe('席テスト');
    expect(parts.header.textContent).toContain('操作テスト');
    expect(parts.composeBox.textContent).toBe('発言テスト');
  });
});

describe('VENUE_DOCK_LAYOUT_CSS', () => {
  it('grid-area: top / compose / seats がある', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('grid-area: top;');
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('grid-area: compose;');
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('grid-area: seats;');
  });

  it('top は .nlsb-toprow、compose は発言欄、seats は席のボタンとヒントに付く', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(/\.nlsb-toprow\s*\{[^}]*grid-area:\s*top;/);
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(
      /\.nlsb-seating > \.nlsb-compose\s*\{[^}]*grid-area:\s*compose;/,
    );
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(
      /\.nlsb-seating > \.nlsb-seats-top-btn\s*\{\s*grid-area:\s*seats;\s*\}/,
    );
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(
      /\.nlsb-seating > \.nlsb-seats-hint\s*\{[^}]*grid-area:\s*seats;/,
    );
    // seats はボタンとヒントの2か所だけ。
    expect(VENUE_DOCK_LAYOUT_CSS.match(/grid-area:\s*seats;/g)).toHaveLength(2);
    expect(VENUE_DOCK_LAYOUT_CSS.match(/grid-area:\s*top;/g)).toHaveLength(1);
    expect(VENUE_DOCK_LAYOUT_CSS.match(/grid-area:\s*compose;/g)).toHaveLength(1);
  });
});

describe('arrangeVenueBottomChrome の話題チップ', () => {
  it('場の空気が描き直されても、「ほか」の話題チップは増えず最新の1組だけ', async () => {
    const seating = el('div', 'nlsb-seating');
    const header = el('div', 'nlsb-header');
    header.append(el('div', 'nlsb-stat-strip'));
    const atm = el('div', 'nlsb-atm nlsb-atm--slim');
    const chipsHtml = (w) => `<span class="nlsb-atm-slim__tag">場の空気</span><span class="nlsb-atm-slim__chips"><span class="nlsb-atm-slim__chip">${w}</span></span>`;
    atm.innerHTML = chipsHtml('オーイエス');
    seating.append(header, atm, el('div', 'nlsb-seats'));
    document.body.append(seating);
    arrangeVenueBottomChrome(seating);
    for (const w of ['ハイエース', 'イキ魔界', 'オーイエス']) {
      atm.innerHTML = chipsHtml(w);
      header.querySelector('.nlsb-stat-strip').textContent = w; // 数字の帯の描き直し(header の中の変化)で並べ直しが走る
      await new Promise((r) => setTimeout(r, 0));
    }
    const moved = header.querySelectorAll(':scope > .nlsb-atm-slim__chips');
    expect(moved.length).toBe(1);
    expect(moved[0].textContent).toBe('オーイエス');
    expect(atm.querySelector('.nlsb-atm-slim__chips')).toBeNull();
    seating.remove();
  });
});
