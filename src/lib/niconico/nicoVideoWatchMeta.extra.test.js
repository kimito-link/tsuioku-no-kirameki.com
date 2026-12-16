import { describe, it, expect } from 'vitest';
import {
  nicoWatchCountSnapshot,
  packNicoWatchCountAttr,
  unpackNicoWatchCountAttr,
  watchRootFromNicoCountAttr,
  nicoVideoFactsFromJsonLd,
} from './nicoVideoWatchMeta.js';

// 合成データだけで、視聴データの置き場所の違い・count の抜き出し・
// 属性への pack / unpack・JSON-LD からの写しを確かめる。

const watchData = () => ({
  video: { id: ' SM123 ', count: { view: 100, comment: 20, mylist: 3, like: 40 } },
});
const expectedSnapshot = {
  videoId: 'sm123',
  count: { view: 100, comment: 20, mylist: 3, like: 40 },
};

describe('nicoWatchCountSnapshot: 視聴データの置き場所', () => {
  it.each([
    { name: 'root.$watchV4.data', root: { $watchV4: { data: watchData() } } },
    { name: 'root.data.response.$watchV4.data', root: { data: { response: { $watchV4: { data: watchData() } } } } },
    { name: 'root.response.$watchV4.data', root: { response: { $watchV4: { data: watchData() } } } },
    { name: 'root.video.count', root: watchData() },
    { name: 'root.data.video.count', root: { data: watchData() } },
    { name: 'root.data.$watchV4.data', root: { data: { $watchV4: { data: watchData() } } } },
  ])('$name から同じ count を読める', ({ root }) => {
    expect(nicoWatchCountSnapshot(root)).toEqual(expectedSnapshot);
  });

  it('$watchV4 側と root 直下の両方に count があれば $watchV4 側を読む', () => {
    const root = {
      ...watchData(),
      $watchV4: { data: { video: { id: 'sm999', count: { view: 7 } } } },
    };
    expect(nicoWatchCountSnapshot(root)).toEqual({
      videoId: 'sm999',
      count: { view: 7, comment: undefined, mylist: undefined, like: undefined },
    });
  });

  it.each([null, undefined, '', 'テストA', 0, {}, { video: {} }, { video: { id: 'sm1' } },
    { video: { id: 'sm1', count: null } }, { video: { id: 'sm1', count: '100' } },
    { $watchV4: { data: { video: { id: 'sm1' } } } }, { data: { video: {} } }])(
    'video.count が無ければ落ちずに null（%s）', (root) => {
      expect(nicoWatchCountSnapshot(root)).toBeNull();
    });

  it('count が空の物でも、4項目の鍵だけを持つ snapshot になる', () => {
    const s = nicoWatchCountSnapshot({ video: { id: 'sm1', count: {} } });
    expect(s.videoId).toBe('sm1');
    expect(Object.keys(s.count)).toEqual(['view', 'comment', 'mylist', 'like']);
    expect(s.count.view).toBeUndefined();
  });

  it('count の余分な項目は持ち込まない', () => {
    const s = nicoWatchCountSnapshot({
      video: { id: 'sm1', count: { view: 1, comment: 2, mylist: 3, like: 4, extra: 999 } },
    });
    expect(s.count).toEqual({ view: 1, comment: 2, mylist: 3, like: 4 });
    expect(s.count).not.toHaveProperty('extra');
  });

  it('videoId は前後の空白を除いて小文字にそろえる。無いときは空文字', () => {
    expect(nicoWatchCountSnapshot({ video: { id: ' SM9 ', count: { view: 1 } } }).videoId).toBe('sm9');
    expect(nicoWatchCountSnapshot({ video: { count: { view: 1 } } }).videoId).toBe('');
    expect(nicoWatchCountSnapshot({ video: { id: null, count: { view: 1 } } }).videoId).toBe('');
  });
});

describe('nicoWatchCountSnapshot: nicoad と followerCount', () => {
  it('あるときだけ入る。0 は「ある」として入る', () => {
    const s = nicoWatchCountSnapshot({
      ...watchData(),
      nicoad: { totalPoint: 0 },
      owner: { followerCount: 0 },
    });
    expect(s.count.nicoadPoint).toBe(0);
    expect(s.count.followerCount).toBe(0);
  });

  it('無いときは鍵自体を作らない（0 を作らない）', () => {
    const s = nicoWatchCountSnapshot(watchData());
    expect(s.count).not.toHaveProperty('nicoadPoint');
    expect(s.count).not.toHaveProperty('followerCount');
  });

  it('null のときも鍵を作らない', () => {
    const s = nicoWatchCountSnapshot({
      ...watchData(),
      nicoad: { totalPoint: null },
      owner: { followerCount: null },
    });
    expect(s.count).not.toHaveProperty('nicoadPoint');
    expect(s.count).not.toHaveProperty('followerCount');
  });

  it('nicoad.totalPoint が無ければ count.nicoad を使う', () => {
    const base = { video: { id: 'sm1', count: { view: 1, nicoad: 55 } } };
    expect(nicoWatchCountSnapshot(base).count.nicoadPoint).toBe(55);
    expect(nicoWatchCountSnapshot({ ...base, nicoad: {} }).count.nicoadPoint).toBe(55);
    expect(nicoWatchCountSnapshot({ ...base, nicoad: { totalPoint: null } }).count.nicoadPoint).toBe(55);
  });

  it('nicoad.totalPoint があれば count.nicoad よりそちらを使う', () => {
    const s = nicoWatchCountSnapshot({
      video: { id: 'sm1', count: { view: 1, nicoad: 55 } },
      nicoad: { totalPoint: 77 },
      owner: { followerCount: 123 },
    });
    expect(s.count.nicoadPoint).toBe(77);
    expect(s.count.followerCount).toBe(123);
  });
});

describe('packNicoWatchCountAttr / unpackNicoWatchCountAttr', () => {
  it('pack → unpack で同じ内容に戻る（nicoad・followerCount 込み）', () => {
    const root = { ...watchData(), nicoad: { totalPoint: 77 }, owner: { followerCount: 123 } };
    const packed = packNicoWatchCountAttr(root);
    expect(unpackNicoWatchCountAttr(packed)).toEqual({
      videoId: 'sm123',
      count: { view: 100, comment: 20, mylist: 3, like: 40, nicoadPoint: 77, followerCount: 123 },
    });
  });

  it('置き場所が違っても pack した中身は同じ', () => {
    expect(packNicoWatchCountAttr({ $watchV4: { data: watchData() } }))
      .toBe(packNicoWatchCountAttr(watchData()));
    expect(packNicoWatchCountAttr(watchData()))
      .toBe('{"videoId":"sm123","count":{"view":100,"comment":20,"mylist":3,"like":40}}');
  });

  it('count が読めなければ空文字', () => {
    expect(packNicoWatchCountAttr(null)).toBe('');
    expect(packNicoWatchCountAttr({})).toBe('');
    expect(packNicoWatchCountAttr({ video: { id: 'sm1' } })).toBe('');
  });

  it('JSON にできない count の値があれば空文字（落ちない）', () => {
    const circular = { view: 1 };
    circular.self = circular;
    expect(packNicoWatchCountAttr({ video: { id: 'sm1', count: { view: circular } } })).toBe('');
    expect(packNicoWatchCountAttr({ video: { id: 'sm1', count: { view: 10n } } })).toBe('');
  });

  it('unpack は videoId を小文字にそろえ、count の中身はそのまま返す', () => {
    expect(unpackNicoWatchCountAttr('{"videoId":" SM9 ","count":{"view":10,"extra":1}}'))
      .toEqual({ videoId: 'sm9', count: { view: 10, extra: 1 } });
    expect(unpackNicoWatchCountAttr('{"count":{"view":10}}'))
      .toEqual({ videoId: '', count: { view: 10 } });
  });

  it.each(['', '   ', null, undefined, '{壊れたJSON', '{}', '{"videoId":"sm1"}',
    '{"videoId":"sm1","count":null}', '{"videoId":"sm1","count":100}',
    '{"videoId":"sm1","count":"100"}', 'null', '[]', '123', '"テストA"'])(
    '壊れた JSON・count が無い JSON・空文字は null（%s）', (raw) => {
      expect(unpackNicoWatchCountAttr(raw)).toBeNull();
    });
});

describe('watchRootFromNicoCountAttr', () => {
  it('pack した属性を視聴データの形に戻す', () => {
    const packed = packNicoWatchCountAttr({ $watchV4: { data: watchData() } });
    expect(watchRootFromNicoCountAttr(packed)).toEqual({
      video: { id: 'sm123', count: { view: 100, comment: 20, mylist: 3, like: 40 } },
    });
  });

  it('videoId は小文字にそろえる', () => {
    expect(watchRootFromNicoCountAttr('{"videoId":"SM9","count":{"view":10}}'))
      .toEqual({ video: { id: 'sm9', count: { view: 10 } } });
  });

  it.each(['', null, undefined, '{壊れたJSON', '{"videoId":"sm1"}'])(
    '読めない属性は null（%s）', (raw) => {
      expect(watchRootFromNicoCountAttr(raw)).toBeNull();
    });
});

describe('nicoVideoFactsFromJsonLd', () => {
  const videoObject = {
    '@type': 'VideoObject',
    commentCount: 42,
    uploadDate: '2026-01-02T03:04:05+09:00',
    duration: 'PT3M20S',
    name: 'テストA',
  };
  const expectedFacts = {
    commentTotal: 42,
    publishDate: '2026-01-02T03:04:05+09:00',
    length: 'PT3M20S',
  };

  it('1つの物でも VideoObject を探し、項目を写す', () => {
    expect(nicoVideoFactsFromJsonLd(videoObject)).toEqual(expectedFacts);
  });

  it('配列でも VideoObject を探す（他の型や null が混ざってもよい）', () => {
    expect(nicoVideoFactsFromJsonLd([{ '@type': 'WebPage' }, null, videoObject]))
      .toEqual(expectedFacts);
  });

  it('VideoObject が複数あれば最初の物を使う', () => {
    const second = { ...videoObject, commentCount: 999 };
    expect(nicoVideoFactsFromJsonLd([videoObject, second]).commentTotal).toBe(42);
  });

  it('commentCount が 0 でもそのまま写す', () => {
    expect(nicoVideoFactsFromJsonLd({ '@type': 'VideoObject', commentCount: 0 }).commentTotal).toBe(0);
  });

  it('項目が欠けていれば、その鍵は undefined で残る', () => {
    const facts = nicoVideoFactsFromJsonLd({ '@type': 'VideoObject' });
    expect(Object.keys(facts)).toEqual(['commentTotal', 'publishDate', 'length']);
    expect(facts.commentTotal).toBeUndefined();
    expect(facts.publishDate).toBeUndefined();
    expect(facts.length).toBeUndefined();
  });

  it.each([
    { ld: null }, { ld: undefined }, { ld: '' }, { ld: 'テストA' }, { ld: 0 },
    { ld: [] }, { ld: {} }, { ld: { '@type': 'WebPage' } },
    { ld: [{ '@type': 'WebPage' }] },
    { ld: [{ '@type': 'videoobject', commentCount: 1 }] },
  ])('VideoObject が無ければ {}', ({ ld }) => {
    expect(nicoVideoFactsFromJsonLd(ld)).toEqual({});
  });
});
