import { describe, it, expect } from 'vitest';
import {
  buildPhoneVenueSeats,
  diffPhoneVenueEvents,
  phoneVenueAvatar,
  phoneVenueRowKey,
  PHONE_VENUE_MAX_EVENTS, phoneVenueFallbackFace, keepPhoneVenueSeats, tallyPhoneVenuePeople,
  createPhoneVenueGiftStandings, topPhoneVenueCommenters, phoneVenueBubbleWaitMs, phoneVenueSeatCapacity } from './phoneVenueModel.js';

const c = (no, userId, name, text, extra = {}) => ({ at: no * 1000, no: String(no), userId, name, text, avatarUrl: '', kind: 'comment', ...extra });

describe('buildPhoneVenueSeats', () => {
  it('新しい順・同じ人は1席・上限まで', () => {
    const rows = [c(1, '11', 'A', 'a'), c(2, '22', 'B', 'b'), c(3, '11', 'A', 'a2'), c(4, 'a:x', '匿名', 'c')];
    const seats = buildPhoneVenueSeats(rows, 2);
    expect(seats.map((x) => x.key)).toEqual(['u:a:x', 'u:11']);
  });
  it('★お知らせ(〇人が来場しました)は人ではないので、座らせず吹き出しも出さない', () => {
    const notice = { at: 1, name: 'お知らせ', text: '1人が来場しました', kind: 'notice' };
    expect(buildPhoneVenueSeats([notice])).toEqual([]);
    expect(diffPhoneVenueEvents({ rows: [notice], seen: new Set() }).events).toEqual([]);
  });
  it('ID も名前も無い行は座らせない', () => {
    expect(buildPhoneVenueSeats([{ text: 'x' }])).toEqual([]);
  });
});

describe('phoneVenueAvatar', () => {
  it('届いた顔 → 数値IDの公式の顔 → 匿名の identicon → 空', () => {
    expect(phoneVenueAvatar({ avatarUrl: 'https://x/a.jpg', userId: '12345' })).toBe('https://x/a.jpg');
    expect(phoneVenueAvatar({ userId: '12345' })).toBe('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1/12345.jpg');
    expect(phoneVenueAvatar({ userId: 'a:abc' })).toMatch(/^data:image\/svg\+xml/);
    expect(phoneVenueAvatar({})).toBe('');
  });
});

describe('diffPhoneVenueEvents', () => {
  it('最初は覚えるだけ・次から増えた分だけ(古→新)', () => {
    const r1 = diffPhoneVenueEvents({ rows: [c(1, '11', 'A', 'a')], seen: null });
    expect(r1.events).toEqual([]);
    const gift = { at: 5, userId: '22', name: 'B', kind: 'gift', itemName: '花', point: 500, text: '' };
    const r2 = diffPhoneVenueEvents({ rows: [c(1, '11', 'A', 'a'), c(2, '11', 'A', 'b'), gift], seen: r1.seen });
    expect(r2.events.map((e) => [e.type, e.text, e.itemName, e.point])).toEqual([
      ['comment', 'b', '', 0],
      ['gift', '', '花', 500]
    ]);
    expect(r2.events.map((e) => e.no)).toEqual(['2', '']); // v0.1.1742: 声と合わせる目印(ギフトは無し)
    expect(diffPhoneVenueEvents({ rows: [c(2, '11', 'A', 'b'), gift], seen: r2.seen }).events).toEqual([]);
  });
  it('一度にたくさん来ても新しい方から上限件数だけ', () => {
    const seen = diffPhoneVenueEvents({ rows: [], seen: null }).seen;
    const rows = Array.from({ length: 20 }, (_, i) => c(i + 1, '11', 'A', `t${i + 1}`));
    const r = diffPhoneVenueEvents({ rows, seen });
    expect(r.events).toHaveLength(PHONE_VENUE_MAX_EVENTS);
    expect(r.events.at(-1).text).toBe('t20');
  });
  it('番号が無いコメントは送り主・時刻・本文で見分ける', () => {
    expect(phoneVenueRowKey({ userId: '1', at: 3, text: 'x' })).toBe('c:1:3:x');
    expect(phoneVenueRowKey({ no: '9', text: 'x' })).toBe('c:#9');
  });
});

describe('phoneVenueFallbackFace(v0.1.1747)', () => {
  it('読めなかった公式の顔 URL の数値IDから、その人のゆっくり顔(ゆっくりりんくにしない)', () => {
    const f = phoneVenueFallbackFace('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/122085475.jpg', {});
    expect(f.startsWith('data:image/svg+xml')).toBe(true);
    expect(f).not.toContain('link-yukkuri');
    expect(phoneVenueFallbackFace('', { userId: '122085475' })).toBe(f);
  });
  it('URL に数値IDが無ければ席の userId → キーで作る・何も無ければ空', () => {
    expect(phoneVenueFallbackFace('', { userId: 'a:xyz' }).startsWith('data:image/svg+xml')).toBe(true);
    expect(phoneVenueFallbackFace('', { key: 'n:はなこ' }).startsWith('data:image/svg+xml')).toBe(true);
    expect(phoneVenueFallbackFace('', {})).toBe('');
  });
});

describe('keepPhoneVenueSeats(席を動かさない)', () => {
  const seats = (...keys) => keys.map((key) => ({ key }));
  const keys = (list) => list.map((x) => x.key);
  it('居る人は同じ席のまま、新しい人は外れた人の席に入る', () => {
    expect(keys(keepPhoneVenueSeats(seats('a', 'b', 'c'), seats('d', 'c', 'a')))).toEqual(['a', 'd', 'c']);
  });
  it('席が増えたら後ろに足し、減ったら入りきらない人が空いた席に移る', () => {
    expect(keys(keepPhoneVenueSeats(seats('a'), seats('c', 'b', 'a')))).toEqual(['a', 'c', 'b']);
    expect(keys(keepPhoneVenueSeats(seats('a', 'b', 'c'), seats('c', 'b')))).toEqual(['c', 'b']);
    expect(keepPhoneVenueSeats(seats('a'), [])).toEqual([]);
  });
});

describe('人ごとの数と、コメント数の順位', () => {
  it('人ごとに数え足し、同じ数は同じ順位・ギフトだけの人はコメントの順位に入らない', () => {
    const people = new Map();
    tallyPhoneVenuePeople(people, [c(1, '11', 'A', 'a'), c(2, '22', 'B', 'b'), c(3, '33', 'C', 'c')]);
    tallyPhoneVenuePeople(people, [c(4, '22', 'B', 'b'), { kind: 'gift', userId: '55', name: 'E', point: 300, at: 9 }, { text: 'x' }]);
    expect(topPhoneVenueCommenters(people).map((p) => [p.rank, p.name, p.point])).toEqual([[1, 'B', 2], [2, 'A', 1], [2, 'C', 1]]);
    expect(people.get('u:55')).toMatchObject({ count: 0, pt: 300, lastAt: 9 });
  });
});

describe('ギフトの順位(公式の1分ごとの値に、その間に届いたギフトを足す)', () => {
  const official = (uid, name, point) => ({ uid, name, point, avatar: '', url: '' });
  const gift = (userId, name, point, atMs) => ({ kind: 'gift', userId, name, point, atMs });
  const view = (st) => st.rows().map((p) => [p.rank, p.name, p.point]);
  it('届いた瞬間に順位が入れ替わり、順位表に居なかった人も入る', () => {
    const st = createPhoneVenueGiftStandings();
    expect(st.rows()).toBeNull();
    st.onOfficial([official('1', 'A', 500), official('2', 'B', 300)], 1000);
    st.onGifts([gift('2', 'B', 400, 1500), gift('3', 'C', 50, 1600)]);
    expect(view(st)).toEqual([[1, 'B', 700], [2, 'A', 500], [3, 'C', 50]]);
  });
  it('★公式の値に入っているギフトは足さない(取った時刻より前・追いついた後)', () => {
    const st = createPhoneVenueGiftStandings();
    st.onOfficial([official('1', 'A', 500)], 1000);
    st.onGifts([gift('1', 'A', 100, 900), gift('1', 'A', 200, 1500)]);
    expect(view(st)).toEqual([[1, 'A', 700]]);
    st.onOfficial([official('1', 'A', 700)], 2000);
    expect(view(st)).toEqual([[1, 'A', 700]]);
    st.onGifts([gift('1', 'A', 10, 2500)]);
    expect(view(st)).toEqual([[1, 'A', 710]]);
  });
  it('★公式が遅れている間は、出した数を減らさない', () => {
    const st = createPhoneVenueGiftStandings();
    st.onOfficial([official('1', 'A', 500)], 1000);
    st.onGifts([gift('1', 'A', 200, 1500)]);
    st.onOfficial([official('1', 'A', 500)], 2000);
    expect(view(st)).toEqual([[1, 'A', 700]]);
  });
  it('★ID の無い「名無し」は同じ名前でもまとめない(1位が9位の値で上書きされていた)', () => {
    const st = createPhoneVenueGiftStandings();
    st.onOfficial([official('', '名無し', 900), official('2', 'B', 300), official('', '名無し', 100)], 1000);
    expect(view(st)).toEqual([[1, '名無し', 900], [2, 'B', 300], [3, '名無し', 100]]);
    st.onOfficial([official('', '名無し', 950), official('2', 'B', 300)], 2000);
    expect(view(st)).toEqual([[1, '名無し', 950], [2, 'B', 300]]);
  });
  it('★名前だけの人のギフトも、公式の順位を取った時刻より前なら、後から届いても足さない', () => {
    const st = createPhoneVenueGiftStandings();
    st.onOfficial([official('', '春', 500)], 1000);
    st.onGifts([gift('', '春', 500, 900)]);
    expect(view(st)).toEqual([[1, '春', 500]]);
  });
  it('公式の順位より先に届いたギフトも、二重に数えない', () => {
    const st = createPhoneVenueGiftStandings();
    st.onGifts([gift('1', 'A', 200, 900)]);
    expect(view(st)).toEqual([[1, 'A', 200]]);
    st.onOfficial([official('1', 'A', 800)], 1000);
    expect(view(st)).toEqual([[1, 'A', 800]]);
  });
});

describe('phoneVenueBubbleWaitMs(まとめて届いても読める間で出す)', () => {
  it('空いていればすぐ・直前から0.5秒・上限なら一番古いのが2秒たつまで待つ', () => {
    expect(phoneVenueBubbleWaitMs({ bornAt: [], max: 3, nowMs: 0 })).toBe(0);
    expect(phoneVenueBubbleWaitMs({ bornAt: [1000], max: 3, nowMs: 1100 })).toBe(400);
    expect(phoneVenueBubbleWaitMs({ bornAt: [0, 500, 1000], max: 3, nowMs: 1600 })).toBe(400);
    expect(phoneVenueBubbleWaitMs({ bornAt: [0, 500, 1000], max: 3, nowMs: 2500 })).toBe(0);
  });
});

describe('phoneVenueSeatCapacity(枠に入る人数)', () => {
  const box = { padTop: 52, padBottom: 14, cols: 5, seatH: 70, gapY: 46 };
  it('入る段の数だけ・低い画面でも1段は出す・上限24人', () => {
    expect(phoneVenueSeatCapacity({ ...box, height: 400 })).toBe(15);
    expect(phoneVenueSeatCapacity({ ...box, height: 100 })).toBe(5);
    expect(phoneVenueSeatCapacity({ ...box, height: 2000 })).toBe(24);
  });
});
