import { afterEach, describe, expect, it } from 'vitest';
import { INFLUENCE_ANNOUNCE_KEY, INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { noteVenueBubbleSpeech, wireVenueInfluence } from './venueInfluenceMark.js';

function fakeEl() {
  const classes = new Set();
  const children = [];
  return {
    children,
    style: {},
    textContent: '',
    classList: {
      add(name) { classes.add(name); },
      contains(name) { return classes.has(name); },
    },
    append(node) { children.push(node); },
  };
}

describe('wireVenueInfluence', () => {
  afterEach(() => {
    delete globalThis.document;
    delete globalThis.chrome;
    delete globalThis.window;
  });

  it('吹き出しを層へ足したときだけ人数の印を付ける', async () => {
    const styles = [];
    globalThis.window = globalThis;
    globalThis.document = {
      getElementById: () => null,
      createElement: () => fakeEl(),
      head: { appendChild(node) { styles.push(node); return node; } },
      documentElement: { appendChild(node) { return node; } },
    };
    globalThis.chrome = {
      storage: {
        local: {
          get: () => Promise.resolve({
            [INFLUENCE_CACHE_KEY]: { 'nico:1572': { count: 8000, at: Date.now() } },
            [INFLUENCE_ANNOUNCE_KEY]: false,
            nls_follower_samples_lv1: [{ at: Date.now(), count: 10000, rounded: false }],
          }),
        },
        onChanged: { addListener() {}, removeListener() {} },
      },
    };
    const layer = {
      appendChild(node) { return node; },
    };
    wireVenueInfluence({
      bubbleLayer: layer,
      getVoicePlayer: () => ({ enabled: false }),
      getLiveId: () => 'lv1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const bubble = fakeEl();
    layer.appendChild(noteVenueBubbleSpeech(bubble, { userId: '1572', speakerKey: '1572' }));
    const plain = fakeEl();
    layer.appendChild(plain);
    expect(styles).toHaveLength(1);
    expect(bubble.children).toHaveLength(1);
    expect(bubble.children[0].textContent).toBe('8000');
    expect(plain.children).toHaveLength(0);
  });
});
