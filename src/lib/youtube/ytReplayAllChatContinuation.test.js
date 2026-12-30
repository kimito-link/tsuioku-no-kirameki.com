import { describe, it, expect } from 'vitest';
import { allYtReplayContinuation, firstYtReplayContinuation, readYtReplayChat, saveYtReplayItems } from './ytReplayAllChatContinuation.js';

/** @param {string} title @param {boolean} selected @param {string} cont */
const item = (title, selected, cont) => ({
  title,
  selected,
  continuation: { reloadContinuationData: { continuation: cont, clickTrackingParams: 'CAEQxqYCIhMI' } },
});
/** @param {any[]} subMenuItems */
const menu = (subMenuItems) => ({ liveChatHeaderRenderer: { viewSelector: { sortFilterSubMenuRenderer: { subMenuItems } } } });

// 視聴ページの形(2026-12-25 会社PC で本物を確認): 最初の続きは長く(160字)、一覧の続きは短くて(32字)動画の番号が無い
const watchHtml = (/** @type {any} */ header) =>
  `<script>var names=["liveChatRenderer"];</script><script>var ytInitialData = ${JSON.stringify({
    conversationBar: { liveChatRenderer: { continuations: [{ reloadContinuationData: { continuation: 'TOP-0' } }], header, isReplay: true } },
  })};</script>`;

/** @param {string[]} ids @param {string} next @param {any} [header] */
const reply = (ids, next, header) => ({
  continuationContents: {
    liveChatContinuation: {
      header,
      // 本物の形(2026-12-28 会社PC・7本): 途中の返事には両方、最後の返事には頭へ戻る playerSeek だけが残る
      continuations: [...(next ? [{ liveChatReplayContinuationData: { continuation: next } }] : []), { playerSeekContinuationData: { continuation: 'HEAD' } }],
      actions: ids.map((id) => ({
        replayChatItemAction: {
          actions: [{ addChatItemAction: { item: { liveChatTextMessageRenderer: { id, authorExternalChannelId: `UC${id}`, authorName: { simpleText: id }, message: { runs: [{ text: id }] }, timestampUsec: '1766600000000000' } } } }],
        },
      })),
    },
  },
});

/** @param {string} next @param {[string, number][]} gifts id と再生位置 */
const giftReply = (next, gifts) => {
  const r = reply([], next);
  r.continuationContents.liveChatContinuation.actions = /** @type {any} */ (gifts.map(([id, off]) => ({ replayChatItemAction: { videoOffsetTimeMsec: String(off), actions: [{ addChatItemAction: { item: { giftMessageViewModel: { id, authorName: { content: '@さくら ' }, text: { content: 'ハイ を送信しました' } } } } }] } })));
  return r;
};

const replayMenu = menu([item('上位のチャットのリプレイ', true, 'TOP-0'), item('チャットのリプレイ', false, 'ALL-0')]);

/** @param {Record<string, any>} pages 知らない続きは本物と同じく 400 で断る @param {string} [refused] */
async function read(pages, refused = 'http_400') {
  /** @type {string[]} */
  const sent = [];
  /** @type {string[]} */
  const ids = [];
  await readYtReplayChat('TOP-0', {
    send: async (c) => {
      sent.push(c);
      if (!pages[c]) throw new Error(refused);
      return pages[c];
    },
    onItems: async (items) => void ids.push(...items.map((x) => x.id)),
  });
  return { sent, ids };
}

describe('firstYtReplayContinuation: 視聴ページからは最初の続きだけを取る', () => {
  it('一覧にある短い続き(送ると 400)は取らない', () => {
    expect(firstYtReplayContinuation(watchHtml(menu([item('上位のチャットのリプレイ', true, 'short-top'), item('チャットのリプレイ', false, 'short-all')])))).toBe('TOP-0');
  });
  it('チャットが無いページは空', () => {
    expect(firstYtReplayContinuation('<html>"liveChatRenderer","x"</html>')).toBe('');
    expect(firstYtReplayContinuation(/** @type {any} */ (null))).toBe('');
  });
});

describe('allYtReplayContinuation: 最初の返事から「全部」の続きを選ぶ', () => {
  it.each([
    ['日本語', [item('上位のチャットのリプレイ', true, 'TOP'), item('チャットのリプレイ', false, 'ALL')], 'ALL'],
    ['英語', [item('Top chat replay', true, 'TOP'), item('Live chat replay', false, 'ALL')], 'ALL'],
    ['選ばれている方ではなく名前で決める', [item('上位のチャットのリプレイ', false, 'TOP'), item('チャットのリプレイ', true, 'ALL')], 'ALL'],
    ['知らない言葉は2つ目', [item('인기 채팅 다시보기', true, 'TOP'), item('실시간 채팅 다시보기', false, 'ALL')], 'ALL'],
    ['2つ目が上位の名前なら使わない', [item('X', true, 'X'), item('上位のチャットのリプレイ', false, 'TOP')], ''],
    ['続きが空', [item('上位のチャットのリプレイ', true, 'TOP'), { title: 'チャットのリプレイ' }], ''],
  ])('%s', (_name, items, want) => {
    expect(allYtReplayContinuation(reply([], '', menu(items)))).toBe(want);
  });
  it('一覧が無ければ空', () => {
    expect(allYtReplayContinuation(reply([], ''))).toBe('');
    expect(allYtReplayContinuation(null)).toBe('');
  });
});

describe('readYtReplayChat: 終わった配信のチャットを最初から最後まで読む', () => {
  it('最初の返事の「全部」に切り替えて頭から読む', async () => {
    const r = await read({ 'TOP-0': reply(['a', 'c'], 'TOP-1', replayMenu), 'ALL-0': reply(['a', 'b', 'c'], 'ALL-1', replayMenu), 'ALL-1': reply(['d'], '') });
    expect(r).toEqual({ sent: ['TOP-0', 'ALL-0', 'ALL-1'], ids: ['a', 'b', 'c', 'd'] });
  });
  it('「全部」が断られたら上位のまま最後まで読む', async () => {
    const r = await read({ 'TOP-0': reply(['a', 'c'], 'TOP-1', replayMenu), 'TOP-1': reply(['d'], '') });
    expect(r).toEqual({ sent: ['TOP-0', 'ALL-0', 'TOP-1'], ids: ['a', 'c', 'd'] });
  });
  it('一覧が無ければそのまま読み、playerSeek だけが残ったら頭へ戻らず終わる', async () => {
    expect(await read({ 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': reply(['b'], 'TOP-2'), 'TOP-2': reply([], ''), HEAD: reply(['a'], 'TOP-1') })).toEqual({ sent: ['TOP-0', 'TOP-1', 'TOP-2'], ids: ['a', 'b'] });
  });
  it('コメントの無い配信(最初から playerSeek だけ)は、1度だけ送って終わる', async () => {
    expect((await read({ 'TOP-0': reply([], ''), HEAD: reply([], '') })).sent).toEqual(['TOP-0', 'HEAD']);
  });
  it('コメントが0件の返事が続いても、続きがある間は読む', async () => {
    /** @type {Record<string, any>} */
    const pages = { 'TOP-0': reply(['a'], 'E0'), E30: reply(['z'], '') };
    for (let i = 0; i < 30; i += 1) pages[`E${i}`] = reply([], `E${i + 1}`);
    expect((await read(pages)).ids).toEqual(['a', 'z']);
  });
  it.each([
    ['返事の形が違う', { 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': { responseContext: {} } }, 'bad_response'],
    ['途中の中身が空のオブジェクト', { 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': { continuationContents: { liveChatContinuation: {} } } }, 'bad_response'],
    ['チャットの配列が壊れた', { 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': { continuationContents: { liveChatContinuation: { actions: {}, continuations: [] } } } }, 'bad_response'],
    ['続きの配列が壊れた', { 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': { continuationContents: { liveChatContinuation: { actions: [], continuations: {} } } } }, 'bad_response'],
    ['続きが前と同じ', { 'TOP-0': reply(['a'], 'TOP-1'), 'TOP-1': reply(['b'], 'TOP-0') }, 'same_continuation'],
  ])('%sなら失敗として返す(済みにしない)', async (_name, pages, want) => {
    await expect(read(/** @type {any} */ (pages))).rejects.toThrow(want);
  });
  it('上限まで読んでも続くなら、読んだ所とまだ渡していないギフトを控えて失敗にし、次はそこから最後まで読む', async () => {
    const pages = /** @type {Record<string, any>} */ ({ 'TOP-0': giftReply('TOP-1', [['g', 1000]]), 'TOP-1': reply(['b'], 'TOP-2'), 'TOP-2': reply(['c'], '') });
    pages['TOP-1'].continuationContents.liveChatContinuation.actions[0].replayChatItemAction.videoOffsetTimeMsec = '5000';
    /** @type {any} */
    let kept = null;
    /** @type {any[]} */
    const got = [];
    const io = { send: async (/** @type {string} */ c) => pages[c], onItems: async (/** @type {any[]} */ items) => void got.push(...items.map((x) => [x.id, x.postedAtMs])) };
    await expect(readYtReplayChat('TOP-0', { ...io, maxCalls: 2, onProgress: async (at) => void (kept = JSON.parse(JSON.stringify(at))) })).rejects.toThrow('too_many_calls');
    expect(got.map((x) => x[0])).toEqual(['b']);
    expect(kept.next).toBe('TOP-2');
    await readYtReplayChat('TOP-0', { ...io, resume: kept });
    expect(got).toEqual([['b', 1766600000000], ['c', 1766600000000], ['g', 1766599996000]]);
  });
  it('控えた続きが断られたら頭から読む', async () => {
    /** @type {string[]} */
    const sent = [];
    const pages = /** @type {Record<string, any>} */ ({ 'TOP-0': reply(['a'], '') });
    await readYtReplayChat('TOP-0', { resume: { next: 'OLD', startMs: 0, gifts: [] }, onItems: async () => {}, send: async (c) => { sent.push(c); if (!pages[c]) throw new Error('http_400'); return pages[c]; } }).catch(() => {});
    expect(sent.slice(0, 2)).toEqual(['OLD', 'TOP-0']);
  });
  it('コメントが無くギフトだけの配信は、配信ページの始まりの時刻で残す。それも無ければ済みにしない', async () => {
    const pages = /** @type {Record<string, any>} */ ({ 'TOP-0': giftReply('TOP-1', [['g', 1000]]), 'TOP-1': reply([], '') });
    /** @type {any[]} */
    const got = [];
    const io = { send: async (/** @type {string} */ c) => pages[c], onItems: async (/** @type {any[]} */ items) => void got.push(...items) };
    await readYtReplayChat('TOP-0', { ...io, pageStartMs: 1766600000000 });
    expect(got.map((x) => [x.id, x.postedAtMs])).toEqual([['g', 1766600001000]]);
    await expect(readYtReplayChat('TOP-0', io)).rejects.toThrow('gift_start_unknown');
  });
  it('「全部」が 400 以外で読めなければ、上位で済ませず失敗として返す', async () => {
    await expect(read({ 'TOP-0': reply(['a'], '', replayMenu) }, 'http_503')).rejects.toThrow('http_503');
  });
  it('ジュエルのギフトは、始まりの時刻が後の返事で分かっても落とさず、最後に1回で渡す', async () => {
    const gift = { replayChatItemAction: { videoOffsetTimeMsec: '1000', actions: [{ addChatItemAction: { item: { giftMessageViewModel: { id: 'g', authorName: { content: '@さくら ' }, text: { content: 'ハイ を送信しました' } } } } }] } };
    const first = reply([], 'TOP-1');
    first.continuationContents.liveChatContinuation.actions = /** @type {any} */ ([gift, gift]);
    const second = reply(['b'], '');
    Object.assign(second.continuationContents.liveChatContinuation.actions[0].replayChatItemAction, { videoOffsetTimeMsec: '5000' });
    /** @type {any[][]} */
    const got = [];
    /** @type {Record<string, any>} */
    const pages = { 'TOP-0': first, 'TOP-1': second };
    await readYtReplayChat('TOP-0', { send: async (c) => pages[c], onItems: async (items) => void got.push(items) });
    expect(got.map((g) => g.map((x) => [x.id, x.postedAtMs]))).toEqual([[['b', 1766600000000]], [['g', 1766599996000]]]);
  });
  it('途中で断られたら失敗として返す(済みにしない)', async () => {
    await expect(read({ 'TOP-0': reply(['a'], 'TOP-1') })).rejects.toThrow('http_400');
  });
});

describe('saveYtReplayItems: 保存できたと返ってくるまで先へ進まない', () => {
  /** @param {any[]} replies 裏方の返事(尽きたら最後の返事を続ける) */
  const run = async (replies) => {
    /** @type {number[]} */
    const waits = [];
    let calls = 0;
    const result = await saveYtReplayItems(
      async () => replies[Math.min(calls++, replies.length - 1)],
      async (ms) => void waits.push(ms),
    ).catch((err) => String(err.message));
    return { result, calls, waits };
  };
  it('保存できたら足せた件数を返す(全部記録済みの0件も成功)', async () => {
    expect(await run([{ added: 7, total: 9 }])).toEqual({ result: 7, calls: 1, waits: [] });
    expect(await run([{ added: 0 }])).toEqual({ result: 0, calls: 1, waits: [] });
  });
  it('保存の失敗・返事なしは、間をあけて同じ束を送り直す', async () => {
    expect(await run([{ added: 0, error: 'QuotaExceededError' }, null, { added: 3 }])).toEqual({ result: 3, calls: 3, waits: [1000, 5000] });
  });
  it('最後まで保存できなければ失敗として返す(済みにしない)', async () => {
    expect(await run([{ added: 0, error: 'QuotaExceededError' }])).toEqual({ result: 'save_failed: QuotaExceededError', calls: 4, waits: [1000, 5000, 15_000] });
    expect((await run([null])).result).toBe('save_failed: no_reply');
  });
  it('途中で記録をOFFにしたら送り直さず止める', async () => {
    expect(await run([{ added: 0, recording: false }])).toEqual({ result: 'recording_off', calls: 1, waits: [] });
  });
});
