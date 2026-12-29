import { describe, it, expect } from 'vitest';
import {
  parseTtUniqueIdFromUrl,
  ttRoomInfoUrl,
  parseTtRoomInfo,
  parseTtRoomInfoFromSigiState,
  ttUserProfileUrl,
  parseTtUserProfileHtml,
  parseTtPushFrame,
  parseTtResponse,
  parseTtChat,
  parseTtSocialFollow,
  parseTtGift,
  parseTtGiftList,
  ttGiftRow,
  createTtComboTracker,
  parseTtRoomUserSeq,
  parseTtMemberViewers,
  buildTtStreamKey,
  isTtStreamKey,
  ttUniqueIdOfStreamKey,
  ttRoomIdOfSocketUrl,
  safeTtImageUrl,
  ttChatDropReason,
  ttMessageRoomId, parseTtViewer, ttOwnChatRow } from './ttParse.js';

// 小さな書き手(試験用・番号は 2026-11-09 PC 実測の形)
const enc = new TextEncoder();
/** @param {bigint|number} v */
function varint(v) {
  let x = BigInt(v);
  const out = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
}
/** @param {number} no @param {bigint|number} v */
const fv = (no, v) => [...varint((no << 3) | 0), ...varint(v)];
/** @param {number} no @param {Uint8Array|number[]|string} b */
const fb = (no, b) => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : [...b];
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
};
const AV = 'https://p16-sign-sg.tiktokcdn.com/aweme/100x100/a.webp?x-expires=1';
const GIMG = 'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/abc.png~tplv-obj.webp';
/** @param {string|number|bigint} id @param {string} nick @param {string} unique */
const user = (id, nick, unique) => [...fv(1, BigInt(id)), ...fb(3, nick), ...fb(9, fb(1, AV)), ...fb(38, unique)];
const common = (/** @type {number} */ ms) => fb(1, fv(4, ms));

describe('TikTok の URL・配信キー', () => {
  it('配信ページの名前を読む(配信ページ以外は空)', () => {
    expect(parseTtUniqueIdFromUrl('https://www.tiktok.com/@Some.User_1/live')).toBe('some.user_1');
    expect(parseTtUniqueIdFromUrl('https://www.tiktok.com/@someone')).toBe('');
    expect(parseTtUniqueIdFromUrl('https://www.tiktok.com/live')).toBe('');
    expect(parseTtUniqueIdFromUrl('https://evil.example/@a1/live')).toBe('');
    expect(ttRoomInfoUrl('a.b')).toBe('https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=a.b');
    expect(ttRoomInfoUrl('bad name')).toBe('');
  });
  it('配信キーは tt.<名前>.<roomId>(名前に . があっても戻せる)', () => {
    const k = buildTtStreamKey('Some.User', { roomId: '7571234567890123456' });
    expect(k).toBe('tt.some.user.7571234567890123456');
    expect(isTtStreamKey(k)).toBe(true);
    expect(ttUniqueIdOfStreamKey(k)).toBe('some.user');
    expect(buildTtStreamKey('a1', { roomId: '' })).toBe('');
    expect(isTtStreamKey('mx.1.2')).toBe(false);
  });
  it('ソケットの URL の room_id(webcast の口だけ)', () => {
    expect(ttRoomIdOfSocketUrl('wss://webcast-ws.tiktok.com/webcast/im/ws_proxy/ws_reuse_supplement/?aid=1988&room_id=7571234567890123456&X-Bogus=x')).toBe('7571234567890123456');
    expect(ttRoomIdOfSocketUrl('wss://im-ws-sg.tiktok.com/ws/v2?room_id=7571234567890123456')).toBe('');
    expect(ttRoomIdOfSocketUrl('wss://webcast-ws.evil.com/?room_id=7571234567890123456')).toBe('');
  });
  it('絵の URL は TikTok の置き場の https だけ', () => {
    expect(safeTtImageUrl(GIMG)).toBe(GIMG);
    expect(safeTtImageUrl('http://p16-webcast.tiktokcdn.com/a.png')).toBe('');
    expect(safeTtImageUrl('https://example.com/a.png')).toBe('');
  });
  it('プロフィール HTML は本人の uniqueId と userId を照合する', () => {
    const profile = {
      __DEFAULT_SCOPE__: {
        'webapp.user-detail': {
          userInfo: {
            user: { id: '7000000000000000001', uniqueId: 'Some.User' },
            stats: { followerCount: '12345' },
          },
        },
      },
    };
    const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify(profile)}</script>`;
    expect(ttUserProfileUrl('@Some.User')).toBe('https://www.tiktok.com/@some.user');
    expect(parseTtUserProfileHtml(html, 'some.user', '7000000000000000001')).toEqual({
      userId: '7000000000000000001',
      uniqueId: 'some.user',
      followerCount: 12345,
    });
    expect(parseTtUserProfileHtml(html, 'other.user')).toBeNull();
    expect(parseTtUserProfileHtml(html, 'some.user', '7000000000000000002')).toBeNull();
  });
});

describe('配信の情報(/api-live/user/room/)', () => {
  it('配信中(status 2)・題・開始・顔・視聴数', () => {
    const info = parseTtRoomInfo({
      data: {
        liveRoom: { status: 2, title: 'たいとる', startTime: 1762640000, liveRoomStats: { userCount: 333, enterCount: 900 } },
        user: { id: '6900000000000000001', roomId: '7571234567890123456', nickname: 'はいしんしゃ', uniqueId: 'Some.User', avatarThumb: AV, status: 2 },
      },
      statusCode: 0,
    });
    expect(info).toMatchObject({ userId: '6900000000000000001', roomId: '7571234567890123456', isLive: true, title: 'たいとる', name: 'はいしんしゃ', uniqueId: 'some.user', iconUrl: AV, viewers: 333, startedAtMs: 1762640000000 });
  });
  it('配信なし(status 4)・形が違う', () => {
    expect(parseTtRoomInfo({ data: { liveRoom: { status: 4 }, user: { roomId: '7571234567890123456' } } })?.isLive).toBe(false);
    expect(parseTtRoomInfo({ data: {} })).toBe(null);
    expect(parseTtRoomInfo('x')).toBe(null);
  });
});

describe('ソケットの受信', () => {
  it('PushFrame(msg のときだけ本体を返す・gzip の印)', () => {
    const f = new Uint8Array([...fv(1, 1), ...fv(2, 99), ...fb(6, 'pb'), ...fb(7, 'msg'), ...fb(8, [0x1f, 0x8b, 8, 0])]);
    expect(parseTtPushFrame(f)).toMatchObject({ kind: 'msg', gzip: true });
    const hb = new Uint8Array([...fb(6, 'pb'), ...fb(7, 'hb'), ...fb(8, [1])]);
    expect(parseTtPushFrame(hb)).toBe(null);
  });
  it('Response の Message を並べる(型の名前が変なものは捨てる)', () => {
    const body = new Uint8Array([
      ...fb(1, [...fb(1, 'WebcastChatMessage'), ...fb(2, [1, 2]), ...fv(3, 7571000000000000001n)]),
      ...fb(1, [...fb(1, '<script>'), ...fb(2, [1])]),
      ...fb(2, 'cursor'),
    ]);
    const list = parseTtResponse(body);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ type: 'WebcastChatMessage', msgId: '7571000000000000001' });
  });
});

describe('メッセージの部屋(common 1.3)', () => {
  it('中身の部屋の番号を読む(ソケットの URL は使い回しで前の配信のままのことがある)', () => {
    const p = new Uint8Array([...fb(1, [...fb(1, 'WebcastChatMessage'), ...fv(2, 7571000000000000001n), ...fv(3, 7579999999999999999n), ...fv(4, 1762640001234)]), ...fb(3, 'x')]);
    expect(ttMessageRoomId(p)).toBe('7579999999999999999');
  });
  it('部屋の番号が無い・おかしいときは空', () => {
    expect(ttMessageRoomId(new Uint8Array([...common(1762640001234), ...fb(3, 'x')]))).toBe('');
    expect(ttMessageRoomId(new Uint8Array([...fb(1, fv(3, 12))]))).toBe('');
    expect(ttMessageRoomId(null)).toBe('');
  });
});

describe('コメント', () => {
  it('人・本文・時刻(common 1.4)', () => {
    const p = new Uint8Array([...common(1762640001234), ...fb(2, user('7000000000000000001', 'なまえ', 'fan.one')), ...fb(3, ' こんにちは\n')]);
    const r = parseTtChat(p, { msgId: '7571000000000000001', uniqueId: 'some.user', nowMs: 1762640005000 });
    expect(r).toMatchObject({
      id: 'tt-7571000000000000001',
      channelId: 'tt:7000000000000000001',
      name: 'なまえ',
      login: 'fan.one',
      iconUrl: AV,
      text: 'こんにちは',
      kind: 'text',
      postedAtMs: 1762640001234,
      channel: 'some.user',
    });
  });
  it('人・本文・msgId が欠けていれば捨てる', () => {
    expect(parseTtChat(new Uint8Array([...fb(3, 'x')]), { msgId: '1' })).toBe(null);
    expect(parseTtChat(new Uint8Array([...fb(2, user(5, 'a', 'aa')), ...fb(3, '')]), { msgId: '1' })).toBe(null);
    expect(parseTtChat(new Uint8Array([...fb(2, user(5, 'a', 'aa')), ...fb(3, 'x')]), { msgId: '' })).toBe(null);
    expect(ttChatDropReason(new Uint8Array([...fb(3, 'x')]), '1')).toBe('no-user');
    expect(ttChatDropReason(new Uint8Array([...fb(2, user(5, 'a', 'aa')), ...fb(3, '')]), '1')).toBe('no-text');
    expect(ttChatDropReason(new Uint8Array([...fb(2, user(5, 'a', 'aa')), ...fb(3, 'x')]), '')).toBe('no-id');
  });
  // 2026-11-09 PC 実測の形: field 13 の繰り返し {1 位置, 2 {1 数字の ID, 2 {1[] 絵の URL, 5 色}, 8 種類}}
  const SIMG = 'https://p19-webcast.tiktokcdn.com/webcast-sg/stamp/a.png~tplv-obj.image';
  const stamp = (/** @type {string} */ id) => fb(13, [...fv(1, 0), ...fb(2, [...fb(1, id), ...fb(2, [...fb(1, SIMG), ...fb(1, SIMG), ...fb(5, '#FFFFFF')]), ...fb(8, 'sticker1')])]);
  it('スタンプだけのコメントも記録する(本文の代わりに [スタンプ] を個数ぶん)', () => {
    const only = new Uint8Array([...common(1762640001234), ...fb(2, user(5, 'a', 'aa')), ...stamp('7300000000000000001'), ...stamp('7300000000000000002')]);
    expect(parseTtChat(only, { msgId: '9', nowMs: 1762640005000 })?.text).toBe('[スタンプ][スタンプ]');
    expect(ttChatDropReason(only, '9')).toBe('other');
    const mixed = new Uint8Array([...common(1762640001234), ...fb(2, user(5, 'a', 'aa')), ...fb(3, 'わこつ'), ...stamp('7300000000000000001')]);
    expect(parseTtChat(mixed, { msgId: '10', nowMs: 1762640005000 })?.text).toBe('わこつ [スタンプ]');
  });
  // 2026-12-05 PC 実ページ: サブスクのスタンプは本文に [sagemoney] の記号で来て、吹き出しにそのまま出ていた
  it('本文の中のスタンプの記号は [スタンプ] にし、field 13 の数と二重にしない', () => {
    const three = new Uint8Array([...common(1762640001234), ...fb(2, user(5, 'a', 'aa')), ...fb(3, '[sagemoney][sagemoney][sagemoney]'),
      ...stamp('7300000000000000001'), ...stamp('7300000000000000001'), ...stamp('7300000000000000001')]);
    expect(parseTtChat(three, { msgId: '12', nowMs: 1762640005000 })?.text).toBe('[スタンプ][スタンプ][スタンプ]');
    // field 13 が来なくても、TikTok の絵文字の記号([smile])は記号のまま出さない
    const emoji = new Uint8Array([...common(1762640001234), ...fb(2, user(5, 'a', 'aa')), ...fb(3, 'かわいい[smile]')]);
    expect(parseTtChat(emoji, { msgId: '13', nowMs: 1762640005000 })?.text).toBe('かわいい[スタンプ]');
    // 日本語の [ ] や数字だけは記号ではない
    const plain = new Uint8Array([...common(1762640001234), ...fb(2, user(5, 'a', 'aa')), ...fb(3, '[速報] 1位 [2]')]);
    expect(parseTtChat(plain, { msgId: '14', nowMs: 1762640005000 })?.text).toBe('[速報] 1位 [2]');
  });
  it('ID も TikTok の絵もない field 13 はスタンプと数えない', () => {
    const bad = new Uint8Array([...fb(2, user(5, 'a', 'aa')), ...fb(13, fb(2, [...fb(1, 'abc'), ...fb(2, fb(1, 'https://example.com/x.png'))]))]);
    expect(parseTtChat(bad, { msgId: '11', nowMs: 1762640005000 })).toBe(null);
    expect(ttChatDropReason(bad, '11')).toBe('no-text');
  });
});

/** @param {{ giftId: number, count: number, end?: boolean, group?: number, type?: number, diamond?: number, en?: string, uid?: string }} o */
function gift(o) {
  const det = [...fb(1, fb(1, GIMG)), ...fv(5, o.giftId), ...fv(11, o.type ?? 1), ...fv(12, o.diamond ?? 1), ...fb(16, o.en ?? 'Rose')];
  return new Uint8Array([
    ...common(1762640002000),
    ...fv(2, o.giftId),
    ...(o.end ? [] : fv(3, 1)),
    ...fv(5, o.count),
    ...fb(7, user(o.uid || '7000000000000000002', 'おくりて', 'giver')),
    ...(o.end ? fv(9, 1) : []),
    ...(o.group === 0 ? [] : fv(11, o.group ?? 1762640001999)),
    ...fb(15, det),
  ]);
}

describe('ギフト', () => {
  const list = parseTtGiftList({
    data: {
      gifts: [
        { id: 5655, name: 'バラ', diamond_count: 1, combo: true, type: 1, image: { url_list: [GIMG] } },
        { id: 6064, name: 'ライオン', diamond_count: 500, combo: false, type: 2, icon: { url_list: ['https://x.example/a.png', GIMG] } },
        { id: 'bad' },
      ],
    },
  });
  const gifts = new Map(list.map((g) => [g.id, g]));
  it('gift/list → 日本語の名前・コイン・連打・絵', () => {
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ id: '6064', name: 'ライオン', diamond: 500, combo: false, imageUrl: GIMG });
  });
  it('一覧の名前を使い、コインは diamondCount × 個数', () => {
    const g = parseTtGift(gift({ giftId: 5655, count: 3, end: true }), { gifts });
    expect(g).toMatchObject({ giftId: '5655', count: 3, repeatEnd: true, combo: true, diamond: 1, name: 'バラ', imageUrl: GIMG });
    const row = ttGiftRow(/** @type {any} */ (g), 'some.user');
    expect(row).toMatchObject({ kind: 'superchat', amount: 3, currency: 'TTCOIN', giftName: 'バラ', text: 'バラ ×3', giftCount: 3, giftImageUrl: GIMG, channelId: 'tt:7000000000000000002' });
  });
  it('一覧が無いときは英語の名前らしいもの、それも無ければ「ギフト」', () => {
    expect(parseTtGift(gift({ giftId: 5655, count: 1, en: 'Rose' }))?.name).toBe('Rose');
    expect(parseTtGift(gift({ giftId: 5655, count: 1, en: '<b>x</b>' }))?.name).toBe('ギフト');
  });
  it('一覧に combo が無くても type 1 の連打は最後の個数で1件にする', () => {
    const list = parseTtGiftList({ data: { gifts: [{ id: 5655, name: 'バラ', type: 1 }] } });
    const ctx = { gifts: new Map(list.map((g) => [g.id, g])) };
    const t = createTtComboTracker();
    const rows = [1, 5].flatMap((count) => {
      const g = parseTtGift(gift({ giftId: 5655, count, end: count === 5 }), ctx);
      return g ? t.push(g, count * 100).map((x) => ttGiftRow(x, 'host')) : [];
    });
    expect(rows.map((r) => [r.giftCount, r.amount])).toEqual([[5, 5]]);
  });
  it.each([true, false])('連打の途中で判明した単価を最後まで残す（終了通知 %s）', (end) => {
    const t = createTtComboTracker({ waitMs: 1000 });
    for (const count of [1, 3, 5]) {
      const g = parseTtGift(gift({ giftId: 5655, count, diamond: count === 1 ? 2 : 0, end: end && count === 5 }));
      if (!g) throw new Error('gift');
      const out = t.push(g, count * 100);
      if (count < 5) expect(out).toEqual([]);
      else {
        const rows = [...out, ...t.flushDue(1500)].map((x) => ttGiftRow(x, 'host'));
        expect(rows).toMatchObject([{ giftCount: 5, amount: 10, currency: 'TTCOIN' }]);
      }
    }
  });
  it('連打は終わりの印で1回だけ・途中の分は重ねない', () => {
    const t = createTtComboTracker({ waitMs: 8000 });
    const p = (/** @type {Uint8Array} */ b) => /** @type {any} */ (parseTtGift(b, { gifts }));
    expect(t.push(p(gift({ giftId: 5655, count: 1 })), 0)).toEqual([]);
    expect(t.push(p(gift({ giftId: 5655, count: 2 })), 100)).toEqual([]);
    const out = t.push(p(gift({ giftId: 5655, count: 3, end: true })), 200);
    expect(out.map((g) => g.count)).toEqual([3]);
    // 終わったあとに同じ連打の枠が遅れて来ても数えない
    expect(t.push(p(gift({ giftId: 5655, count: 3, end: true })), 300)).toEqual([]);
    expect(t.size).toBe(0);
  });
  it('連打できないギフトを同じ人が2回贈ると、groupId が無くても2件(受信の番号で見分ける)', () => {
    const t = createTtComboTracker();
    const p = (/** @type {string} */ id) => /** @type {any} */ (parseTtGift(gift({ giftId: 6064, count: 1, type: 2, diamond: 500, group: 0 }), { gifts, msgId: id }));
    const a = t.push(p('7400000000000000001'), 0);
    const b = t.push(p('7400000000000000002'), 10);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(ttGiftRow(a[0], 'u1').id).not.toBe(ttGiftRow(b[0], 'u1').id);
    // 同じ受信が2回来たときは1件
    expect(t.push(p('7400000000000000002'), 20)).toEqual([]);
  });
  it('連打は受信の番号が枠ごとに違っても1回にまとめる', () => {
    const t = createTtComboTracker({ waitMs: 8000 });
    const p = (/** @type {number} */ n, /** @type {string} */ id) => /** @type {any} */ (parseTtGift(gift({ giftId: 5655, count: n, end: n === 3, group: 0 }), { gifts, msgId: id }));
    t.push(p(1, '11'), 0);
    t.push(p(2, '12'), 100);
    expect(t.push(p(3, '13'), 200).map((g) => g.count)).toEqual([3]);
  });
  it('連打の番号が 0 で届いたギフトは、番号なしとして扱う', () => {
    const zero = new Uint8Array([...gift({ giftId: 5655, count: 1, group: 0 }), ...fv(11, 0)]);
    expect(parseTtGift(zero, { gifts })?.groupId).toBe('');
  });
  it('連打の番号が無い連打を、同じ人が間を空けてもう一度贈ると2回目も数える', () => {
    const t = createTtComboTracker({ waitMs: 8000 });
    const p = (/** @type {number} */ n, /** @type {number} */ at) =>
      /** @type {any} */ ({ ...parseTtGift(gift({ giftId: 5655, count: n, end: n === 3, group: 0 }), { gifts }), postedAtMs: at });
    t.push(p(1, 1000), 0);
    const first = t.push(p(3, 1200), 200);
    expect(first.map((g) => g.count)).toEqual([3]);
    // 1分後に2回目の連打
    t.push(p(1, 61000), 60000);
    const second = t.push(p(3, 61200), 60200);
    expect(second.map((g) => g.count)).toEqual([3]);
    // 記録の番号も別(同じ番号だと2回目が1回目に上書きされる)
    expect(ttGiftRow(first[0], 'u1').id).not.toBe(ttGiftRow(second[0], 'u1').id);
  });
  it('連打の番号が無い連打でも、終わった直後に遅れて来た枠は数えない', () => {
    const t = createTtComboTracker({ waitMs: 8000 });
    const p = (/** @type {number} */ n) => /** @type {any} */ (parseTtGift(gift({ giftId: 5655, count: n, end: n === 3, group: 0 }), { gifts }));
    t.push(p(1), 0);
    expect(t.push(p(3), 200)).toHaveLength(1);
    expect(t.push(p(2), 400)).toEqual([]);
    expect(t.push(p(3), 600)).toEqual([]);
    expect(t.size).toBe(0);
  });
  it('連打できないギフトは終わりの印を待たずに数える', () => {
    const t = createTtComboTracker();
    const out = t.push(/** @type {any} */ (parseTtGift(gift({ giftId: 6064, count: 1, type: 2, diamond: 500 }), { gifts })), 0);
    expect(out).toHaveLength(1);
    expect(ttGiftRow(out[0], 'u1').amount).toBe(500);
  });
  it('終わりの印が来ない連打は待ってから最後の数で数える', () => {
    const t = createTtComboTracker({ waitMs: 8000 });
    const p = (/** @type {number} */ n) => /** @type {any} */ (parseTtGift(gift({ giftId: 5655, count: n }), { gifts }));
    t.push(p(1), 0);
    t.push(p(5), 1000);
    expect(t.flushDue(8999)).toEqual([]);
    expect(t.flushDue(9000).map((g) => g.count)).toEqual([5]);
    t.push(/** @type {any} */ (parseTtGift(gift({ giftId: 5655, count: 2, group: 42 }), { gifts })), 0);
    expect(t.flushDue(1, true)).toHaveLength(1);
  });
  it('人・giftId が欠けていれば捨てる', () => {
    expect(parseTtGift(new Uint8Array([...fv(2, 5655), ...fv(5, 1)]))).toBe(null);
    expect(parseTtGift(new Uint8Array([...fb(7, user(9, 'a', 'aa')), ...fv(5, 1)]))).toBe(null);
  });
});

describe('WebcastSocialMessage のフォロー', () => {
  const now = 1762640001234;
  const social = (phrase, nick = 'ふぉろわ') => new Uint8Array([
    ...common(now),
    ...fb(2, user(6900000000000000001n, nick, 'fan.1')),
    ...fb(8, phrase),
  ]);
  it('ページが「フォローしました」と出したときだけ記録する', () => {
    const row = parseTtSocialFollow(social('フォローしました'), { msgId: '7571000000000000001', uniqueId: 'host', nowMs: now });
    expect(row).toMatchObject({
      id: 'tt-f-7571000000000000001',
      channelId: 'tt:6900000000000000001',
      name: 'ふぉろわ',
      text: 'フォローしました',
      kind: 'follow',
      amount: 0,
      isSystem: true,
      commentType: 'followNotice',
      skipVoice: true,
      postedAtMs: now,
    });
  });
  it('名前の中だけ・別の文言・人や番号が無いときは記録しない', () => {
    expect(parseTtSocialFollow(social('', 'フォローしました'), { msgId: '7571000000000000002', nowMs: now })).toBe(null);
    expect(parseTtSocialFollow(social('シェアしました'), { msgId: '7571000000000000003', nowMs: now })).toBe(null);
    expect(parseTtSocialFollow(new Uint8Array([...common(now), ...fb(2, user(6900000000000000001n, 'ふぉろわ', 'fan.1'))]), { msgId: '7571000000000000004', nowMs: now })).toBe(null);
    expect(parseTtSocialFollow(social('フォローしました'), { msgId: '', nowMs: now })).toBe(null);
    expect(parseTtSocialFollow(social('フォローしました'), { msgId: '0', nowMs: now })).toBe(null);
  });
  it('チャット本文の同じ言葉はフォローにしない', () => {
    const chat = new Uint8Array([...common(now), ...fb(2, user(6900000000000000001n, 'ふぉろわ', 'fan.1')), ...fb(3, 'フォローしました')]);
    expect(parseTtChat(chat, { msgId: '7571000000000000005', nowMs: now })?.kind).toBe('text');
  });
  it('実際の形(2026-12-05 PC 実測): action=1 と表示文のキーで見分ける。受信に日本語の文は無い', () => {
    const real = (/** @type {number} */ action, /** @type {string} */ key, /** @type {string} */ pattern) => new Uint8Array([
      ...fb(1, [...fb(1, 'WebcastSocialMessage'), ...fv(4, now), ...fb(8, [...fb(1, key), ...fb(2, pattern)])]),
      ...fb(2, user(7048648055964419073n, 'あきら', 'akira.i8600')),
      ...fv(4, action),
    ]);
    const follow = parseTtSocialFollow(real(1, 'pm_main_follow_message_viewer_2', '{0:user} followed the LIVE creator'), { msgId: '7571000000000000007', nowMs: now });
    expect(follow).toMatchObject({ kind: 'follow', channelId: 'tt:7048648055964419073', text: 'フォローしました' });
    // キーが無くても action=1 ならフォロー
    expect(parseTtSocialFollow(real(1, '', ''), { msgId: '7571000000000000008', nowMs: now })?.kind).toBe('follow');
    // シェア(action=3・pm_mt_guidance_share)はフォローにしない
    expect(parseTtSocialFollow(real(3, 'pm_mt_guidance_share', '{0:user} shared the LIVE'), { msgId: '7571000000000000009', nowMs: now })).toBe(null);
  });
  it('共通フィールドだけの文言ではフォローにしない', () => {
    const onlyCommon = new Uint8Array([
      ...fb(1, [...fv(4, now), ...fb(8, 'フォローしました')]),
      ...fb(2, user(6900000000000000001n, 'ふぉろわ', 'fan.1')),
    ]);
    expect(parseTtSocialFollow(onlyCommon, { msgId: '7571000000000000006', nowMs: now })).toBe(null);
  });
});

describe('視聴数と配信中の順位', () => {
  it('RoomUserSeq の 3 = 視聴数・2[] = 順位(rank 順)', () => {
    const p = new Uint8Array([
      ...fb(2, [...fv(1, 50), ...fb(2, user(12, 'にい', 'b2')), ...fv(3, 2)]),
      ...fb(2, [...fv(1, 900), ...fb(2, user(11, 'いち', 'a1')), ...fv(3, 1)]),
      ...fb(2, [...fv(1, 1), ...fv(3, 3)]),
      ...fv(3, 334),
    ]);
    const r = parseTtRoomUserSeq(p);
    expect(r.viewers).toBe(334);
    expect(r.rows).toEqual([
      { rank: 1, name: 'いち', xp: 900, iconUrl: AV },
      { rank: 2, name: 'にい', xp: 50, iconUrl: AV },
    ]);
    expect(parseTtMemberViewers(new Uint8Array([...fb(2, user(1, 'a', 'aa')), ...fv(3, 340)]))).toBe(340);
    expect(parseTtMemberViewers(new Uint8Array([]))).toBe(null);
  });
});

describe('parseTtRoomInfoFromSigiState', () => {
  const sigi = JSON.stringify({
    LiveRoom: {
      liveRoomUserInfo: {
        user: { id: '6621496731283095554', uniqueId: 'weathernewslive', nickname: 'ウェザーニュースLiVE', roomId: '7712861622754872084' },
        liveRoom: { status: 2, title: 'ウェザーニュースLiVE', startTime: 1795790587, liveRoomStats: { userCount: 2382 } },
      },
    },
  });
  it('SIGI_STATE から配信情報を取り出せる', () => {
    const info = parseTtRoomInfoFromSigiState(sigi, 'weathernewslive');
    expect(info).toMatchObject({
      isLive: true,
      roomId: '7712861622754872084',
      uniqueId: 'weathernewslive',
      name: 'ウェザーニュースLiVE',
      viewers: 2382,
    });
  });
  it('SPA 遷移後に別配信者の SIGI_STATE を誤採用しない', () => {
    expect(parseTtRoomInfoFromSigiState(sigi, 'other_streamer')).toBeNull();
  });
  it('空や壊れた JSON は null', () => {
    expect(parseTtRoomInfoFromSigiState('')).toBeNull();
    expect(parseTtRoomInfoFromSigiState('{broken')).toBeNull();
    expect(parseTtRoomInfoFromSigiState('{}')).toBeNull();
  });
});

describe('自分が送ったコメント', () => {
  const page = (/** @type {any} */ user) => JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.app-context': { user } } });
  const AVATAR = 'https://p16-sign-sg.tiktokcdn.com/a.webp';

  it('ページの本人の情報から、受信と同じ形の1行を作る', () => {
    const viewer = parseTtViewer(page({ uid: '99', nickName: ' わたし ', uniqueId: 'watashi', avatarUri: [AVATAR] }));
    expect(viewer).toEqual({ userId: '99', nickname: 'わたし', uniqueId: 'watashi', iconUrl: AVATAR });
    if (!viewer) return;
    expect(ttOwnChatRow(viewer, { text: ' や  あ ', msgId: '123', uniqueId: 'host', nowMs: 5 })).toMatchObject({ id: 'tt-123', channelId: 'tt:99', name: 'わたし', text: 'や あ', kind: 'text', postedAtMs: 5 });
    expect(ttOwnChatRow(viewer, { text: 'やあ', nowMs: 5 })?.id).toBe('tt-own-99-5');
    expect(ttOwnChatRow(viewer, { text: '  ', nowMs: 5 })).toBeNull();
  });

  it('ログインしていない・形が変わったときは null', () => {
    for (const t of ['', '{', '{}', 'null', page(undefined), page({ uid: '' }), page({ uid: '0' })]) expect(parseTtViewer(t)).toBeNull();
  });
});
