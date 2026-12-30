import { anonymousIdenticonDataUrl, identiconKeysByUrl } from './anonymousIdenticon.js';
import { describe, expect, it, vi } from 'vitest';
import { SMALL_FACE_BATCH, SMALL_FACE_MSG, createSmallFaceClient, createSmallFacePainter, isDrawnFaceSrc, swapFacesInHtml } from './smallFace.js';

const now = (cb) => cb();
const fakeImg = () => ({ src: '', hasAttribute() { return Boolean(this.src); } });

describe('会場に出す小さい代わりの顔', () => {
  it('同じ人は1回だけ頼み、次からは覚えた絵をその場で出す', async () => {
    const send = vi.fn(async ({ keys }) => ({ faces: Object.fromEntries(keys.map((k) => [k, `data:image/webp;base64,${k}`])) }));
    const client = createSmallFaceClient({ send, later: now });
    expect(client.get('a')).toBe('');
    expect(await Promise.all([client.request('a'), client.request('a')])).toEqual(['data:image/webp;base64,a', 'data:image/webp;base64,a']);
    const img = fakeImg();
    client.paint(img, 'a', () => { throw new Error('控えは使わない'); });
    expect(img.src).toBe('data:image/webp;base64,a');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: SMALL_FACE_MSG, keys: ['a'] });
  });

  it('人が多いときは分けて頼む', async () => {
    const send = vi.fn(async ({ keys }) => ({ faces: Object.fromEntries(keys.map((k) => [k, k])) }));
    const client = createSmallFaceClient({ send, later: (cb) => queueMicrotask(cb) });
    const keys = Array.from({ length: SMALL_FACE_BATCH + 5 }, (_, i) => `p${i}`);
    expect(await Promise.all(keys.map((k) => client.request(k)))).toEqual(keys);
    expect(send.mock.calls.map(([m]) => m.keys.length)).toEqual([SMALL_FACE_BATCH, 5]);
  });

  it('応援者トップの顔は、待っている席より先に頼む', async () => {
    const send = vi.fn(async ({ keys }) => ({ faces: Object.fromEntries(keys.map((k) => [k, k])) }));
    const client = createSmallFaceClient({ send, later: (cb) => queueMicrotask(cb) });
    const seats = Array.from({ length: SMALL_FACE_BATCH * 2 }, (_, i) => client.request(`p${i}`));
    const top = fakeImg();
    client.paint(top, 'top', () => {}, true);
    const seated = client.request(`p${SMALL_FACE_BATCH * 2 - 1}`, true); // 席でもう待っている人
    await Promise.all([...seats, seated]);
    expect(send.mock.calls[0][0].keys.slice(0, 2)).toEqual(['top', `p${SMALL_FACE_BATCH * 2 - 1}`]);
    expect(send.mock.calls.flatMap(([m]) => m.keys)).toHaveLength(SMALL_FACE_BATCH * 2 + 1);
    expect(top.src).toBe('top');
  });

  it.each([
    ['裏方が答えない', async () => { throw new Error('no sw'); }],
    ['返事が空', async () => undefined],
  ])('%s ときは控えの絵を出し、次の人はまた頼む', async (_name, send) => {
    const client = createSmallFaceClient({ send, later: now });
    const fallback = vi.fn();
    client.paint(fakeImg(), 'a', fallback);
    await client.request('a');
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(await client.request('b')).toBe('');
  });

  it('待つ間に本人のアイコンが入ったら上書きしない', async () => {
    const client = createSmallFaceClient({ send: async () => ({ faces: { a: 'data:image/webp;base64,a' } }), later: now });
    const img = fakeImg();
    const fallback = vi.fn();
    client.paint(img, 'a', fallback);
    img.src = 'https://example.com/me.jpg';
    await client.request('a');
    expect(img.src).toBe('https://example.com/me.jpg');
    expect(fallback).not.toHaveBeenCalled();
  });

  it('裏方は同じ組の顔を描き直さず、1人の失敗で残りを落とさない', async () => {
    const render = vi.fn(async (p) => { if (p.hair === 'x') throw new Error('壊れた素材'); return `face-${p.hair}`; });
    const paint = createSmallFacePainter({ select: (k) => ({ hair: k[0] }), render });
    expect(await paint(['a1', 'a2', 'x1', '', 5])).toEqual({ a1: 'face-a', a2: 'face-a', x1: '' });
    expect(render).toHaveBeenCalledTimes(2);
    expect(await paint(undefined)).toEqual({});
  });

  it('こちらで描いた顔と本人のアイコンを見分ける', () => {
    expect(isDrawnFaceSrc('data:image/svg+xml;charset=utf-8,x')).toBe(true);
    expect(isDrawnFaceSrc('data:image/webp;base64,x')).toBe(true);
    expect(isDrawnFaceSrc('https://example.com/a.webp')).toBe(false);
    expect(isDrawnFaceSrc(null)).toBe(false);
  });

  it('レポートの顔を同じ人の絵に替え、描けない人と、本人のアイコンの控えはそのまま', async () => {
    const [a, b] = ['a:one', 'a:two'].map((k) => anonymousIdenticonDataUrl(k, 64));
    const html = `<img src="${a}"><img src="${b}"><span style="background:url(&quot;${a}&quot;)"></span>`;
    const out = await swapFacesInHtml(html, identiconKeysByUrl(), async (k) => (k === 'a:one' ? 'data:image/webp;base64,one' : ''));
    expect(out).toBe(`<img src="data:image/webp;base64,one"><img src="${b}"><span style="background:url(&quot;${a}&quot;)"></span>`);
  });
});
