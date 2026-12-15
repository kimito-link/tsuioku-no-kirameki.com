import { describe, it, expect } from 'vitest';
import { ytReplayResponseToRecords, ytReplayItemToRecord } from './ytReplayChatJson.js';

describe('ytReplayResponseToRecords', () => {
  it('コメントとスパチャを記録の形にし、次の続き番号を返す', () => {
    const json = {
      continuationContents: {
        liveChatContinuation: {
          continuations: [{ liveChatReplayContinuationData: { continuation: 'NEXT' } }],
          actions: [
            {
              replayChatItemAction: {
                videoOffsetTimeMsec: '1000',
                actions: [
                  {
                    addChatItemAction: {
                      item: {
                        liveChatTextMessageRenderer: {
                          id: 'A1',
                          authorName: { simpleText: '@foo' },
                          authorExternalChannelId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
                          authorPhoto: { thumbnails: [{ url: 'https://x/s.jpg' }, { url: 'https://x/l.jpg' }] },
                          message: { runs: [{ text: 'こんにちは' }, { emoji: { shortcuts: [':heart:'] } }] },
                          timestampUsec: '1762212485000000',
                        },
                      },
                    },
                  },
                ],
              },
            },
            {
              replayChatItemAction: {
                videoOffsetTimeMsec: '2000',
                actions: [
                  {
                    addChatItemAction: {
                      item: {
                        liveChatPaidMessageRenderer: {
                          id: 'P1',
                          authorName: { simpleText: '@bar' },
                          authorExternalChannelId: 'UCbbbbbbbbbbbbbbbbbbbbbb',
                          purchaseAmountText: { simpleText: '￥800' },
                          timestampUsec: '1762212486000000',
                        },
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    };
    const out = ytReplayResponseToRecords(json);
    expect(out.next).toBe('NEXT');
    expect(out.lastOffsetMs).toBe(2000);
    expect(out.items).toHaveLength(2);
    expect(out.items[0]).toMatchObject({ id: 'A1', kind: 'text', name: '@foo', text: 'こんにちはheart', iconUrl: 'https://x/l.jpg', postedAtMs: 1762212485000 });
    expect(out.items[1]).toMatchObject({ id: 'P1', kind: 'superchat', amount: 800, currency: 'JPY' });
  });
  it('ふつうの絵文字はチャット欄の画面と同じく字で残し、チャンネルの絵文字は名前で残す', () => {
    const rec = ytReplayItemToRecord({
      liveChatTextMessageRenderer: {
        id: 'E1',
        authorName: { simpleText: '@foo' },
        message: {
          runs: [
            { text: 'おはよう' },
            { emoji: { emojiId: '🙏', shortcuts: [':folded_hands:'], image: { accessibility: { accessibilityData: { label: '🙏' } } } } },
            { emoji: { emojiId: 'UCaaaaaaaaaaaaaaaaaaaaaa/AbCdEf', shortcuts: [':_kusa:'], isCustomEmoji: true } },
          ],
        },
        timestampUsec: '1762212485000000',
      },
    });
    expect(rec?.text).toBe('おはよう🙏_kusa');
  });
  it('知らない種類・壊れた形は捨てる', () => {
    expect(ytReplayItemToRecord({ liveChatViewerEngagementMessageRenderer: { id: 'x' } })).toBeNull();
    expect(ytReplayItemToRecord(null)).toBeNull();
    expect(ytReplayResponseToRecords({}).items).toEqual([]);
  });
});

describe('ytReplayItemToRecord メンバー加入とメンバー歴', () => {
  const base = { id: 'M1', authorName: { simpleText: '@mem' }, authorExternalChannelId: 'UCmmmmmmmmmmmmmmmmmmmmmm', timestampUsec: '1762212485000000' };

  it('headerPrimaryText のある行はメンバー歴(resub)・月数つき', () => {
    const rec = ytReplayItemToRecord({
      liveChatMembershipItemRenderer: {
        ...base,
        headerPrimaryText: { runs: [{ text: 'Member for ' }, { text: '6' }, { text: ' months' }] },
        headerSubtext: { simpleText: 'サポーター' },
        message: { runs: [{ text: 'いつも楽しい！' }] },
      },
    });
    expect(rec).toMatchObject({ kind: 'membership', subEvent: 'resub', subMonths: 6, text: 'いつも楽しい！' });
  });

  it('一言の無いメンバー歴は段階の名前ではなく「メンバー歴 N か月」を本文にする', () => {
    const rec = ytReplayItemToRecord({
      liveChatMembershipItemRenderer: {
        ...base,
        headerPrimaryText: { runs: [{ text: 'メンバー歴 ' }, { text: '17' }, { text: ' か月' }] },
        headerSubtext: { simpleText: 'サポーター' },
      },
    });
    expect(rec).toMatchObject({ kind: 'membership', subEvent: 'resub', subMonths: 17, text: 'メンバー歴 17 か月' });
  });

  it('headerPrimaryText の無い行は加入(sub)', () => {
    const rec = ytReplayItemToRecord({
      liveChatMembershipItemRenderer: { ...base, headerSubtext: { runs: [{ text: 'Welcome to ' }, { text: 'ほしぞら組' }, { text: '!' }] } },
    });
    expect(rec).toMatchObject({ kind: 'membership', subEvent: 'sub', text: 'Welcome to ほしぞら組!' });
    expect(rec?.subMonths).toBeUndefined();
  });
});

describe('ytReplayItemToRecord メンバーシップギフトの件数', () => {
  /** @param {any[]} runs */
  const giftItem = (runs) => ({
    liveChatSponsorshipsGiftPurchaseAnnouncementRenderer: {
      id: 'G1',
      timestampUsec: '1762212485000000',
      authorExternalChannelId: 'UCgggggggggggggggggggggg',
      header: {
        liveChatSponsorshipsHeaderRenderer: {
          authorName: { simpleText: '@gifter' },
          primaryText: { runs },
        },
      },
    },
  });

  it('header の primaryText の runs から件数を読む(英語・日本語)', () => {
    // runs の分け方は holodata/masterchat の parseLiveChatSponsorshipsGiftPurchaseAnnouncementRenderer(runs[1] が件数)と同じ
    expect(ytReplayItemToRecord(giftItem([{ text: 'Gifted ' }, { text: '10' }, { text: ' ' }, { text: 'りんくちゃんねる' }, { text: ' memberships' }])))
      .toMatchObject({ kind: 'membership_gift', name: '@gifter', giftCount: 10 });
    expect(ytReplayItemToRecord(giftItem([{ text: 'Sent ' }, { text: '1' }, { text: ' ' }, { text: 'りんくちゃんねる' }, { text: ' gift membership' }])))
      .toMatchObject({ giftCount: 1 });
    expect(ytReplayItemToRecord(giftItem([{ text: '10 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました' }])))
      .toMatchObject({ giftCount: 10 });
  });

  it('件数が読めなければ giftCount を付けない(1件として数える)', () => {
    const rec = ytReplayItemToRecord(giftItem([{ text: 'メンバーシップ ギフトを贈りました' }]));
    expect(rec?.kind).toBe('membership_gift');
    expect(rec?.giftCount).toBeUndefined();
  });
});
