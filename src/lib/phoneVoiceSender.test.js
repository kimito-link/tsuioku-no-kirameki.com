import { describe, it, expect, vi } from 'vitest';
import { applyStoredMoodPrefs, KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from './moodPrefs.js';
import { createPhoneVoiceSender, bytesToBase64, PHONE_VOICE_BACKLOG_MAX, readVoicePostReply } from './phoneVoiceSender.js';

const deps = (over = {}) => ({
  listStyleIds: vi.fn(async () => [3, 8]),
  loadSettings: vi.fn(async () => ({ assignments: {}, readName: false })),
  synth: vi.fn(async () => new ArrayBuffer(8)),
  encode: vi.fn(async () => new Uint8Array([79, 103, 103, 83])),
  post: vi.fn(async () => true),
  now: () => 1_000_000,
  ...over
});
const rows = (...nos) => nos.map((no) => ({ no: String(no), text: `c${no}`, userId: `u${no}`, name: `N${no}` }));

describe('createPhoneVoiceSender', () => {
  it('最初は覚えるだけ・2回目から新しいコメントを声にして送る', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    expect(await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1, 2) })).toBe(0);
    expect(await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1, 2, 3) })).toBe(1);
    expect(d.post).toHaveBeenCalledWith({ no: '3', ogg: 'T2dnUw==', lv: 'lv1' });
    expect(d.synth.mock.calls[0][0]).toBe('c3');
    expect(s.state()).toBe('ok');
  });
  it('絵文字だけのコメントは飛ばし、VOICEVOX 停止扱いにしない(v0.1.1810)', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1) });
    const r = [...rows(1), { no: '2', text: '😂😂', userId: 'u2', name: 'N2' }, ...rows(3)];
    expect(await s.tick({ wanted: true, liveId: 'lv1', rows: r })).toBe(1);
    expect(d.synth).toHaveBeenCalledTimes(1);
    expect(d.synth.mock.calls[0][0]).toBe('c3');
    expect(s.state()).toBe('ok');
  });
  it('コメビュで NG にした人は声にしない(v0.1.1812)', async () => {
    const d = deps({ loadSettings: async () => ({ ngKeys: new Set(['u:u2']) }) });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1) });
    expect(await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1, 2, 3) })).toBe(1);
    expect(d.synth).toHaveBeenCalledTimes(1);
    expect(d.synth.mock.calls[0][0]).toBe('c3');
  });
  it('2026-12-24: ネガティブを出さない設定のときは、スマホへも声を送らない', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: false });
    try {
      await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1) });
      const r = [...rows(1), { no: '2', text: 'きもい消えろ', userId: 'u2', name: 'N2' }, ...rows(3)];
      expect(await s.tick({ wanted: true, liveId: 'lv1', rows: r })).toBe(1);
      expect(d.synth.mock.calls.map((c) => c[0])).toEqual(['c3']);
    } finally {
      applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: true });
    }
  });
  it('2026-12-05 聞き分け: 「読まない」にした人は声にしない・記号の設定も同じに', async () => {
    const d = deps({ loadSettings: async () => ({ personModes: new Map([['u:u2', 'mute']]), skipSymbols: true }) });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1) });
    const r = [...rows(1, 2), { no: '3', text: 'いくよ→', userId: 'u3', name: 'N3' }];
    expect(await s.tick({ wanted: true, liveId: 'lv1', rows: r })).toBe(1);
    expect(d.synth).toHaveBeenCalledTimes(1);
    expect(d.synth.mock.calls[0][0]).toBe('いくよ');
  });
  it('名前読みが ON なら名前も読む', async () => {
    const d = deps({ loadSettings: async () => ({ readName: true }) });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, rows: rows(1) });
    await s.tick({ wanted: true, rows: rows(1, 2) });
    expect(d.synth.mock.calls[0][0]).toBe('N2、c2');
  });
  it('欲しがられなくなったら忘れる(次の ON で過去を読まない)・配信が変わっても忘れる', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, liveId: 'a', rows: rows(1) });
    await s.tick({ wanted: false });
    expect(await s.tick({ wanted: true, liveId: 'a', rows: rows(1, 2) })).toBe(0);
    expect(await s.tick({ wanted: true, liveId: 'b', rows: rows(5) })).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
  });
  // status.html は送信のたびに tick({ liveId: 送った配信, rows: commentTimelineMirror.rows, rowsLiveId: commentTimelineMirror.liveId }) を呼ぶ。
  //   別の配信へ移った直後は、コメント鏡がまだ空か、前の配信のままのことがある。
  const mirror = (liveId, ...nos) => ({ liveId, rows: rows(...nos) });
  const sendTick = (s, sentLiveId, m) => s.tick({ wanted: true, liveId: sentLiveId, rows: m ? m.rows : undefined, rowsLiveId: m ? m.liveId : undefined });
  const range = (from, n) => Array.from({ length: n }, (_, i) => from + i);
  it('配信を移った直後の鏡が空でも、次に届いた新しい配信の過去コメントを読まない・その後の新着は読む', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await sendTick(s, 'lv1', mirror('lv1', 1, 2, 3));
    expect(await sendTick(s, 'lv2', null)).toBe(0);
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 30)))).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 31)))).toBe(1);
    expect(d.post.mock.calls.map((c) => c[0].no)).toEqual(['530']);
  });
  it('配信を移った直後の鏡が前の配信のままでも、新しい配信の過去コメントを読まない', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await sendTick(s, 'lv1', mirror('lv1', 1, 2, 3));
    expect(await sendTick(s, 'lv2', mirror('lv1', 1, 2, 3))).toBe(0);
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 30)))).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 32)))).toBe(2);
    expect(d.post.mock.calls.map((c) => c[0].no)).toEqual(['530', '531']);
  });
  it('送った配信の印が前の配信のまま、鏡だけ新しい配信に移っても過去コメントを読まない', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await sendTick(s, 'lv1', mirror('lv1', 1, 2, 3));
    expect(await sendTick(s, 'lv1', mirror('LV2', ...range(500, 30)))).toBe(0);
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 30)))).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
    expect(await sendTick(s, 'lv2', mirror('lv2', ...range(500, 31)))).toBe(1);
  });
  // 2026-12-28: サーバーが番組ごとに分けられるよう、声に番組(コメント鏡の配信)を付けて送る。
  it('声には番組(コメント鏡の配信・小文字)を付けて送る・番組が分からなければ今までどおり付けない', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await sendTick(s, 'lv1', mirror('LV9', 1));
    await sendTick(s, 'lv1', mirror('LV9', 1, 2));
    expect(d.post.mock.calls.at(-1)[0]).toEqual({ no: '2', ogg: 'T2dnUw==', lv: 'lv9' });
    const plain = deps();
    const t = createPhoneVoiceSender(plain);
    await t.tick({ wanted: true, rows: rows(1) });
    await t.tick({ wanted: true, rows: rows(1, 2) });
    expect(plain.post.mock.calls[0][0]).toEqual({ no: '2', ogg: 'T2dnUw==' });
    expect('lv' in plain.post.mock.calls[0][0]).toBe(false);
  });
  it('合成している間に次の番組へ移ったら、前の番組の声は送らない(前の番組の声をスマホで読ませない)', async () => {
    /** @type {() => void} */
    let release = () => {};
    let first = true;
    const d = deps({
      synth: vi.fn(async () => {
        if (first) { first = false; await new Promise((r) => { release = () => r(undefined); }); }
        return new ArrayBuffer(8);
      })
    });
    const s = createPhoneVoiceSender(d);
    await sendTick(s, 'lv1', mirror('lv1', 1));
    const running = sendTick(s, 'lv1', mirror('lv1', 1, 2));
    await new Promise((r) => setTimeout(r, 0)); // lv1 の 2 を合成している途中
    expect(await sendTick(s, 'lv2', mirror('lv2', 1))).toBe(0); // 次の番組へ(覚えるだけ)
    release();
    expect(await running).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
    expect(await sendTick(s, 'lv2', mirror('lv2', 1, 2))).toBe(1);
    expect(d.post.mock.calls.map((c) => c[0])).toEqual([{ no: '2', ogg: 'T2dnUw==', lv: 'lv2' }]);
  });
  it('VOICEVOX が動いていなければ voicevox_down・縮められなければ no_encoder', async () => {
    const down = createPhoneVoiceSender(deps({ listStyleIds: async () => [] }));
    await down.tick({ wanted: true, rows: rows(1) });
    await down.tick({ wanted: true, rows: rows(1, 2) });
    expect(down.state()).toBe('voicevox_down');
    const noEnc = createPhoneVoiceSender(deps({ encode: async () => null }));
    await noEnc.tick({ wanted: true, rows: rows(1) });
    await noEnc.tick({ wanted: true, rows: rows(1, 2) });
    expect(noEnc.state()).toBe('no_encoder');
  });
  it('v0.1.1743: 1回に6件以上来ても読み捨てない(上限8まで)・溢れたら古い方を捨てる', async () => {
    const d = deps();
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, rows: rows(1) });
    expect(await s.tick({ wanted: true, rows: rows(1, 2, 3, 4, 5, 6, 7, 8) })).toBe(7);
    expect(await s.tick({ wanted: true, rows: rows(...Array.from({ length: 20 }, (_, i) => i + 1)) })).toBe(PHONE_VOICE_BACKLOG_MAX);
    expect(d.post.mock.calls.at(-1)[0].no).toBe('20');
    expect(d.post.mock.calls.at(-PHONE_VOICE_BACKLOG_MAX)[0].no).toBe('13');
  });
  it('v0.1.1743: 合成中に来た新着は飛ばさず、その回のうちに続けて読む', async () => {
    /** @type {() => void} */
    let release = () => {};
    let first = true;
    const d = deps({
      synth: vi.fn(async () => {
        if (first) { first = false; await new Promise((r) => { release = () => r(undefined); }); }
        return new ArrayBuffer(8);
      })
    });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, rows: rows(1) });
    const running = s.tick({ wanted: true, rows: rows(1, 2) });
    await new Promise((r) => setTimeout(r, 0)); // 1件目の合成の途中まで進める
    expect(await s.tick({ wanted: true, rows: rows(1, 2, 3) })).toBe(0);
    release();
    expect(await running).toBe(2);
    expect(d.post.mock.calls.map((c) => c[0].no)).toEqual(['2', '3']);
  });
  it('★合成しているあいだに止められたら、その1件も送らない(すぐ入れ直しても古い声は届けない)', async () => {
    /** @type {() => void} */
    let release = () => {};
    const d = deps({
      synth: vi.fn(async () => { await new Promise((r) => { release = () => r(undefined); }); return new ArrayBuffer(8); })
    });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1) });
    const running = s.tick({ wanted: true, liveId: 'lv1', rows: rows(1, 2) });
    await new Promise((r) => setTimeout(r, 0));
    await s.tick({ wanted: false });
    await s.tick({ wanted: true, liveId: 'lv1', rows: rows(1, 2) });
    release();
    expect(await running).toBe(0);
    expect(d.post).not.toHaveBeenCalled();
  });
  it('v0.1.1746: 声にならなかった内訳を数える(溢れ・番号なし・失敗・送れた数)', async () => {
    const d = deps({ post: vi.fn(async (c) => c.no !== '3') });
    const s = createPhoneVoiceSender(d);
    await s.tick({ wanted: true, rows: rows(1) });
    await s.tick({ wanted: true, rows: [...rows(1, 2, 3), { text: '番号なし' }] });
    expect(s.stats()).toMatchObject({ ticks: 2, picked: 2, overflow: 0, noNumber: 1, failed: 1, sent: 1, pending: 0 });
    await s.tick({ wanted: true, rows: rows(...Array.from({ length: 13 }, (_, i) => i + 1)) });
    expect(s.stats()).toMatchObject({ picked: 12, overflow: 2, noNumber: 0 });
  });
  it('bytesToBase64', () => {
    expect(bytesToBase64(new Uint8Array([1, 2, 3]))).toBe('AQID');
  });
});

describe('1日の上限で断られたあと', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const tick = (s, ...nos) => s.tick({ wanted: true, liveId: 'lv1', rows: rows(...nos) });

  it('声を作らず送らない。日付(UTC)が変わったら、止まっていた間のコメントは読まずに再開する', async () => {
    let t = DAY - 60_000;
    const d = deps({ now: () => t, post: vi.fn(async () => 'quota') });
    const s = createPhoneVoiceSender(d);
    await tick(s, 1);
    expect(await tick(s, 1, 2, 3)).toBe(0);
    await tick(s, 1, 2, 3, 4);
    expect(d.synth).toHaveBeenCalledTimes(1);
    expect(d.post).toHaveBeenCalledTimes(1);
    t = DAY + 1_000;
    d.post.mockImplementation(async () => true);
    expect(await tick(s, 1, 2, 3, 4, 5)).toBe(1);
    expect(d.synth.mock.calls.map((c) => c[0])).toEqual(['c2', 'c5']);
  });

  it('送り先が変わったら、前の送り先の上限を引き継がない', async () => {
    let to = 'A';
    const d = deps({ quotaId: () => to, post: vi.fn(async () => (to === 'A' ? 'quota' : true)) });
    const s = createPhoneVoiceSender(d);
    await tick(s, 1);
    await tick(s, 1, 2);
    to = 'B';
    expect(await tick(s, 1, 2, 3)).toBe(1);
  });

  it('ほかの失敗では止めない', async () => {
    const d = deps({ post: vi.fn(async () => false) });
    const s = createPhoneVoiceSender(d);
    await tick(s, 1);
    await tick(s, 1, 2, 3);
    expect(d.post).toHaveBeenCalledTimes(2);
    expect(readVoicePostReply({ status: 429, json: { error: 'voice_quota' } })).toBe('quota');
    expect(readVoicePostReply({ status: 429, json: { error: 'busy' } })).toBe(false);
    expect(readVoicePostReply({ status: 429, json: null })).toBe(false);
    expect(readVoicePostReply({ status: 500, json: { error: 'voice_quota' } })).toBe(false);
    expect(readVoicePostReply({ status: 200, json: null })).toBe(true);
  });
});
