import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { wireVideoLanePersonDetail } from './wireVideoLanePersonDetail.js';

// 長い録画を読んでいる間は、顔の段が描き直されて、押している途中で顔の要素が外れたり別の人に入れ替わったりする。

const tick = () => new Promise((done) => setTimeout(done, 5));

function setup() {
  const win = new Window();
  const doc = win.document;
  const box = doc.createElement('section');
  box.innerHTML = '<div class="lane"></div><div class="nlsb-viewer-behavior__detail" hidden></div>';
  doc.body.append(box);
  const lane = box.querySelector('.lane');
  const paint = (/** @type {string[]} */ ids) => {
    lane.innerHTML = ids.map((id) => `<button class="nl-story-userlane-cell" data-user-key="u:${id}" title="${id}"><i></i></button>`).join('');
  };
  const board = { platform: 'kick', rows: ['aaa', 'bbb'].map((id) => ({ id, name: id, comments: [] })) };
  wireVideoLanePersonDetail(box, { board, document: doc });
  const at = (/** @type {string} */ id) => box.querySelector(`[data-user-key="u:${id}"] i`);
  const fire = (/** @type {any} */ el, /** @type {string} */ type, /** @type {any} */ init = {}) =>
    el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, button: 0, detail: type === 'click' ? 1 : 0, clientX: 10, clientY: 10, ...init }));
  return { box, lane, paint, at, fire, opened: () => (box.querySelector('.nlsb-viewer-behavior__detail').hidden ? '' : box.__nlsbOpenDetailId) };
}

describe('録画の顔を押したときの詳細', () => {
  it('ふつうに押すと開く', () => {
    const t = setup();
    t.paint(['aaa', 'bbb']);
    for (const type of ['pointerdown', 'pointerup', 'click']) t.fire(t.at('aaa'), type);
    expect(t.opened()).toBe('aaa');
  });

  it('押している途中で描き直されて click が来なくても開く', async () => {
    const t = setup();
    t.paint(['aaa', 'bbb']);
    t.fire(t.at('aaa'), 'pointerdown');
    t.paint(['bbb', 'aaa']);
    t.fire(t.lane, 'pointerup');
    await tick();
    expect(t.opened()).toBe('aaa');
  });

  it('離したところに別の人が来ていても、押した人を開く', async () => {
    const t = setup();
    t.paint(['aaa', 'bbb']);
    t.fire(t.at('aaa'), 'pointerdown');
    t.paint(['bbb', 'aaa']);
    t.fire(t.at('bbb'), 'pointerup');
    t.fire(t.at('bbb'), 'click');
    await tick();
    expect(t.opened()).toBe('aaa');
  });

  it('なぞって離したとき・Ctrl を押しながらのときは開かない', async () => {
    const t = setup();
    t.paint(['aaa', 'bbb']);
    t.fire(t.at('aaa'), 'pointerdown');
    t.fire(t.lane, 'pointerup', { clientY: 60 });
    t.fire(t.at('aaa'), 'pointerdown', { ctrlKey: true });
    t.fire(t.at('aaa'), 'pointerup', { ctrlKey: true });
    await tick();
    expect(t.opened()).toBe('');
  });
});
