import { describe, it, expect } from 'vitest';
import {
  videoCardKey,
  videoCardMarketingId,
  videoCardExportComments,
  videoCardCommentRowCount,
  videoCardExportSnapshot,
  videoCardForMarketingId,
  videoPageMarketingId,
} from './videoCardMarketingSource.js';

const PSEUDO_LV_RE = /^lv\d+$/;

function wrapWith(card, rest = {}) {
  return { ...rest, card };
}

function nicoWrap(key = 'sm123', cardRest = {}, rest = {}) {
  return wrapWith({ platform: 'niconico', ...cardRest }, { identityKey: key, ...rest });
}

describe('videoCardKey', () => {
  it('wrap が無い・card が無い・card がオブジェクトでなければ空', () => {
    for (const wrap of [null, undefined, 'sm123', 123, {}, { card: null }, { card: 'sm123' }, { card: 123 }]) {
      expect(videoCardKey(wrap)).toBe('');
    }
    expect(videoCardKey(wrapWith({}))).toBe('');
  });

  it('identityKey → wrap.videoId → card.pageKey → card.videoId の順で拾い、前後の空白を落とす', () => {
    const card = { pageKey: ' page-key ', videoId: 'card-video' };
    expect(videoCardKey(wrapWith(card, { identityKey: ' identity-key ', videoId: 'wrap-video' }))).toBe('identity-key');
    expect(videoCardKey(wrapWith(card, { videoId: ' wrap-video ' }))).toBe('wrap-video');
    expect(videoCardKey(wrapWith(card))).toBe('page-key');
    expect(videoCardKey(wrapWith({ videoId: ' card-video ' }))).toBe('card-video');
  });

  it('空文字や 0 の identityKey は次の候補へ落ちるが、空白だけは落ちずに空になる', () => {
    const card = { videoId: 'card-video' };
    expect(videoCardKey(wrapWith(card, { identityKey: '', videoId: 'wrap-video' }))).toBe('wrap-video');
    expect(videoCardKey(wrapWith(card, { identityKey: 0, videoId: 'wrap-video' }))).toBe('wrap-video');
    expect(videoCardKey(wrapWith(card, { identityKey: '   ', videoId: 'wrap-video' }))).toBe('');
  });

  it('数字の key は文字列にする', () => {
    expect(videoCardKey(wrapWith({}, { identityKey: 123 }))).toBe('123');
  });
});

describe('videoCardMarketingId', () => {
  it('カードが無い・key が無ければ空', () => {
    expect(videoCardMarketingId(null)).toBe('');
    expect(videoCardMarketingId({})).toBe('');
    expect(videoCardMarketingId(wrapWith({ platform: 'niconico' }))).toBe('');
    expect(videoCardMarketingId(wrapWith({ platform: 'twitch' }, { identityKey: '   ' }))).toBe('');
  });

  it('ニコニコ動画は sm/so/nm + 数字だけを小文字で返す', () => {
    expect(videoCardMarketingId(nicoWrap('sm1'))).toBe('sm1');
    expect(videoCardMarketingId(nicoWrap('so123'))).toBe('so123');
    expect(videoCardMarketingId(nicoWrap('nm0'))).toBe('nm0');
    expect(videoCardMarketingId(nicoWrap('SM123'))).toBe('sm123');
    expect(videoCardMarketingId(nicoWrap(' sm123 '))).toBe('sm123');
    expect(videoCardMarketingId(nicoWrap(`sm${'1'.repeat(15)}`))).toBe(`sm${'1'.repeat(15)}`);
    expect(videoCardMarketingId(wrapWith({ platform: ' niconico ' }, { identityKey: 'sm123' }))).toBe('sm123');
  });

  it('ニコニコ動画で形が合わない key は空（lv…・数字なし・16桁・記号・全角）', () => {
    for (const key of ['lv123', 'sm', 'sm12a', `sm${'1'.repeat(16)}`, 'sm-1', 'sm 123', 'ｓｍ123', 'sm１２３', 'nm123x']) {
      expect(videoCardMarketingId(nicoWrap(key))).toBe('');
    }
  });

  it('YouTube は 11 文字の動画 ID だけ仮の lv になり、同じ入力では同じ値', () => {
    const wrap = wrapWith({ platform: 'youtube' }, { identityKey: 'fakeVideo01' });
    const id = videoCardMarketingId(wrap);
    expect(id).toMatch(PSEUDO_LV_RE);
    expect(videoCardMarketingId(wrapWith({ platform: 'youtube' }, { identityKey: 'fakeVideo01' }))).toBe(id);
    expect(videoCardMarketingId(wrapWith({ platform: ' youtube ' }, { identityKey: 'A_-12345678' }))).toMatch(PSEUDO_LV_RE);
  });

  it('YouTube で 11 文字でない・使えない文字を含む key は空', () => {
    for (const key of ['fakeVideo0', 'fakeVideo012', 'fakeVideo.1', 'fakeVideo+1', 'fakeVideo/1', 'あいうえおかきくけこさ']) {
      expect(videoCardMarketingId(wrapWith({ platform: 'youtube' }, { identityKey: key }))).toBe('');
    }
  });

  it('platform が無く kind が video でも YouTube と同じ判定', () => {
    for (const platform of [undefined, '', '   ']) {
      const card = { kind: 'video' };
      if (platform !== undefined) card.platform = platform;
      expect(videoCardMarketingId(wrapWith(card, { identityKey: 'fakeVideo01' }))).toMatch(PSEUDO_LV_RE);
      expect(videoCardMarketingId(wrapWith(card, { identityKey: 'short' }))).toBe('');
    }
  });

  it('platform も kind video も無ければ、短い key でも仮の lv', () => {
    expect(videoCardMarketingId(wrapWith({}, { identityKey: 'abc' }))).toMatch(PSEUDO_LV_RE);
    expect(videoCardMarketingId(wrapWith({ kind: 'live' }, { identityKey: 'abc' }))).toMatch(PSEUDO_LV_RE);
  });

  it('その他の録画サービスは key から仮の lv を作る', () => {
    for (const platform of ['twitch', 'kick', 'twitcasting', 'tiktok', 'showroom', 'abema', 'mixch', 'whowatch', 'sample-service']) {
      expect(videoCardMarketingId(wrapWith({ platform }, { identityKey: 'sample-vod-1' }))).toMatch(PSEUDO_LV_RE);
    }
    // lv の形の key でも、そのまま返さず仮の lv にする
    const id = videoCardMarketingId(wrapWith({ platform: 'twitch' }, { identityKey: 'lv123' }));
    expect(id).toMatch(PSEUDO_LV_RE);
    expect(id).not.toBe('lv123');
  });
});

describe('videoCardExportComments / videoCardCommentRowCount', () => {
  it('カードが無ければ行は空で件数は 0', () => {
    expect(videoCardExportComments(null, 'lv123')).toEqual([]);
    expect(videoCardExportComments({}, 'lv123')).toEqual([]);
    expect(videoCardCommentRowCount(null)).toBe(0);
    expect(videoCardCommentRowCount(wrapWith({}))).toBe(0);
  });

  it('videoRows があればそれを使い、本文が空の行は数えない', () => {
    const wrap = wrapWith({
      platform: 'twitch',
      videoRows: [
        null,
        'テスト本文',
        {},
        { text: '' },
        { text: '   ' },
        { text: 0 },
        { text: 'テスト本文1' },
        { text: 123 },
      ],
      behavior: { rows: [{ id: 'user-a', comments: [{ text: '使われない本文' }] }] },
    }, { identityKey: 'sample-vod-1' });
    const rows = videoCardExportComments(wrap, ' LV123 ');
    expect(rows.map((r) => r.text)).toEqual(['テスト本文1', '123']);
    expect(rows.map((r) => r.liveId)).toEqual(['lv123', 'lv123']);
    expect(videoCardCommentRowCount(wrap)).toBe(2);
  });

  it('videoRows が全部空でも behavior.rows へは落ちない', () => {
    const wrap = nicoWrap('sm123', {
      videoRows: [{ text: '' }, { text: '  ' }],
      behavior: { rows: [{ id: 'user-a', comments: [{ text: 'テスト本文1' }] }] },
    });
    expect(videoCardExportComments(wrap, 'sm123')).toEqual([]);
    expect(videoCardCommentRowCount(wrap)).toBe(0);
  });

  it('videoRows が空配列・配列でなければ behavior.rows の人ごとの本文を使う', () => {
    const behavior = { rows: [{ id: 'user-a', comments: [{ text: 'テスト本文1' }] }] };
    for (const videoRows of [[], null, 'テスト本文1', { text: 'テスト本文1' }]) {
      const wrap = nicoWrap('sm123', { videoRows, behavior });
      expect(videoCardExportComments(wrap, 'sm123').map((r) => r.text)).toEqual(['テスト本文1']);
      expect(videoCardCommentRowCount(wrap)).toBe(1);
    }
  });

  it('匿名のまとめ・id の無い人・本文の無いコメントは行にしない', () => {
    const wrap = nicoWrap('sm123', {
      behavior: {
        rows: [
          null,
          'user-a',
          { id: 'anon-1', isAnonymous: true, comments: [{ text: '匿名の本文' }] },
          { comments: [{ text: 'id の無い本文' }] },
          { id: '  ', comments: [{ text: '空白 id の本文' }] },
          { id: 'user-a', comments: 'テスト本文1' },
          { id: 'user-b', comments: [null, {}, { text: '' }, { text: '   ' }] },
        ],
      },
    });
    expect(videoCardExportComments(wrap, 'sm123')).toEqual([]);
    expect(videoCardCommentRowCount(wrap)).toBe(0);
    expect(videoCardCommentRowCount(nicoWrap('sm123', { behavior: { rows: 'user-a' } }))).toBe(0);
    expect(videoCardCommentRowCount(nicoWrap('sm123', { behavior: null }))).toBe(0);
  });

  it('behavior.rows は古い順に並び、同じコメント id は重複させない', () => {
    const wrap = nicoWrap('sm123', {
      behavior: {
        rows: [
          {
            id: 'user-a',
            name: ' テストA ',
            avatarUrl: 'https://example.test/a.png',
            comments: [
              { id: 'c2', text: ' テスト本文2 ', at: 2000 },
              { id: 'c1', text: 'テスト本文1', at: 1000 },
              { id: 'c1', text: '重複した本文', at: 3000 },
              { text: '   ' },
            ],
          },
          {
            id: 'user-b',
            name: 'テストB',
            avatarUrl: 'http://example.test/b.png',
            pageAt: 1500,
            comments: [{ text: 'テスト本文3' }],
          },
        ],
      },
    });
    const rows = videoCardExportComments(wrap, ' SM123 ');
    expect(rows.map((r) => [r.id, r.text, r.capturedAt])).toEqual([
      ['vid:sm123:c1', 'テスト本文1', 998],
      ['vid:sm123:user-b:3', 'テスト本文3', 1496],
      ['vid:sm123:c2', 'テスト本文2', 1999],
    ]);
    expect(rows[0]).toMatchObject({
      liveId: 'sm123',
      userId: 'user-a',
      nickname: 'テストA',
      avatarUrl: 'https://example.test/a.png',
    });
    // http の顔は付けない
    expect(rows[1]).not.toHaveProperty('avatarUrl');
    expect(videoCardCommentRowCount(wrap)).toBe(3);
  });

  it('コメント時刻が無ければ opts.nowMs → wrap.at → 0 の順で補う', () => {
    const card = { platform: 'niconico', behavior: { rows: [{ id: 'user-a', comments: [{ text: 'テスト本文1' }] }] } };
    const wrap = wrapWith(card, { identityKey: 'sm123', at: 4000.9 });
    expect(videoCardExportComments(wrap, 'sm123', { nowMs: 5000.9 })[0].capturedAt).toBe(4999);
    expect(videoCardExportComments(wrap, 'sm123', { nowMs: 0 })[0].capturedAt).toBe(3999);
    expect(videoCardExportComments(wrapWith(card, { identityKey: 'sm123' }), 'sm123')[0].capturedAt).toBe(0);
  });

  it('本文は 600 文字、名前は 80 文字で切る', () => {
    const wrap = nicoWrap('sm123', {
      behavior: {
        rows: [{
          id: 'user-a',
          name: 'あ'.repeat(81),
          comments: [{ text: 'い'.repeat(601), at: 1000 }],
        }],
      },
    });
    const [row] = videoCardExportComments(wrap, 'sm123');
    expect(row.text).toBe('い'.repeat(600));
    expect(row.nickname).toBe('あ'.repeat(80));
  });
});

describe('videoCardExportSnapshot', () => {
  it('カードが無ければ null', () => {
    expect(videoCardExportSnapshot(null)).toBeNull();
    expect(videoCardExportSnapshot(undefined)).toBeNull();
    expect(videoCardExportSnapshot({})).toBeNull();
    expect(videoCardExportSnapshot({ card: 'sm123' })).toBeNull();
  });

  it('空のカードでは公式の数は全部 null（0 にしない）', () => {
    expect(videoCardExportSnapshot(wrapWith({}))).toEqual({
      platform: '',
      title: '',
      broadcastTitle: '',
      broadcasterName: '',
      broadcasterUserId: '',
      platformFacts: {
        platform: '',
        contentKind: 'video',
        videoId: '',
        viewCount: null,
        commentCount: null,
        likeCount: null,
        hypeCount: null,
        bookmarkCount: null,
        giftCount: null,
        shares: null,
        supporters: null,
        adCount: null,
        itemCount: null,
        teaBombs: null,
      },
    });
  });

  it('公式の数はそれぞれの欄から拾う', () => {
    const snapshot = videoCardExportSnapshot(nicoWrap('sm123', {
      viewCount: 1,
      facts: {
        commentTotal: 2,
        likes: 3,
        hype: 4,
        bookmarks: 5,
        gifts: 6,
        shares: 7,
        supporters: 8,
        ads: 9,
        items: 10,
        teaBombs: 11,
      },
    }));
    expect(snapshot.platformFacts).toEqual({
      platform: 'niconico',
      contentKind: 'video',
      videoId: 'sm123',
      viewCount: 1,
      commentCount: 2,
      likeCount: 3,
      hypeCount: 4,
      bookmarkCount: 5,
      giftCount: 6,
      shares: 7,
      supporters: 8,
      adCount: 9,
      itemCount: 10,
      teaBombs: 11,
    });
  });

  it('0 は 0 のまま、読めない数は null、小数は切り捨て、数字の文字列は読む', () => {
    const snapshot = videoCardExportSnapshot(nicoWrap('sm123', {
      viewCount: 0,
      facts: {
        commentTotal: '0',
        likes: 12.9,
        hype: '34',
        bookmarks: null,
        gifts: '',
        shares: -1,
        supporters: 'abc',
        ads: true,
        items: undefined,
        teaBombs: Number.NaN,
      },
    }));
    expect(snapshot.platformFacts).toMatchObject({
      viewCount: 0,
      commentCount: 0,
      likeCount: 12,
      hypeCount: 34,
      bookmarkCount: null,
      giftCount: null,
      shares: null,
      supporters: null,
      adCount: null,
      itemCount: null,
      teaBombs: null,
    });
  });

  it('facts がオブジェクトでなければ facts 由来の数は null だが viewCount は読む', () => {
    const snapshot = videoCardExportSnapshot(nicoWrap('sm123', { viewCount: 0, facts: 'facts' }));
    expect(snapshot.platformFacts.viewCount).toBe(0);
    expect(snapshot.platformFacts.commentCount).toBeNull();
    expect(snapshot.platformFacts.likeCount).toBeNull();
  });

  it('platform が無く kind が video なら youtube、platform があればそちらを優先', () => {
    const yt = videoCardExportSnapshot(wrapWith({ kind: 'video' }, { identityKey: 'fakeVideo01' }));
    expect(yt.platform).toBe('youtube');
    expect(yt.platformFacts.platform).toBe('youtube');
    expect(yt.platformFacts.videoId).toBe('fakeVideo01');

    const twitch = videoCardExportSnapshot(wrapWith(
      { platform: ' twitch ', kind: 'video' },
      { identityKey: 'sample-vod-1' },
    ));
    expect(twitch.platform).toBe('twitch');
    expect(twitch.platformFacts.platform).toBe('twitch');
  });

  it('head の題とチャンネル名を優先し、videoHead と関連動画を付ける', () => {
    const related = [{ videoId: 'sampleRelated1', title: '関連テスト' }];
    const snapshot = videoCardExportSnapshot(wrapWith({
      kind: 'video',
      title: 'カードの題',
      ownerName: 'テスト所有者',
      ownerId: ' owner-1 ',
      head: {
        title: ' 動画の題 ',
        channelName: ' テストCH ',
        channelUrl: 'https://example.test/ch',
        subscribersText: '登録者 1人',
        description: '説明テスト',
      },
      related,
    }, { identityKey: 'fakeVideo01' }));
    expect(snapshot.title).toBe('動画の題');
    expect(snapshot.broadcastTitle).toBe('動画の題');
    expect(snapshot.broadcasterName).toBe('テストCH');
    expect(snapshot.broadcasterUserId).toBe('owner-1');
    // videoHead の中身は空白を落とさずそのまま
    expect(snapshot.videoHead).toEqual({
      channelName: ' テストCH ',
      channelUrl: 'https://example.test/ch',
      subscribersText: '登録者 1人',
      description: '説明テスト',
    });
    expect(snapshot.relatedVideos).toBe(related);
  });

  it('head が無い・オブジェクトでなければカードの題と所有者名を使い、videoHead は付けない', () => {
    for (const head of [undefined, null, 'head']) {
      const card = { platform: 'niconico', title: ' 動画の題 ', ownerName: ' テスト所有者 ' };
      if (head !== undefined) card.head = head;
      const snapshot = videoCardExportSnapshot(nicoWrap('sm123', card));
      expect(snapshot.title).toBe('動画の題');
      expect(snapshot.broadcasterName).toBe('テスト所有者');
      expect(snapshot).not.toHaveProperty('videoHead');
      expect(snapshot).not.toHaveProperty('relatedVideos');
    }
  });

  it('関連動画が空・配列でなければ relatedVideos は付けない', () => {
    for (const related of [[], null, 'related']) {
      const snapshot = videoCardExportSnapshot(nicoWrap('sm123', { related }));
      expect(snapshot).not.toHaveProperty('relatedVideos');
    }
  });
});

describe('videoCardForMarketingId', () => {
  it('空の ID・配列でない wraps では null', () => {
    const wrap = nicoWrap('sm123');
    for (const liveId of ['', '   ', null, undefined]) {
      expect(videoCardForMarketingId([wrap], liveId)).toBeNull();
    }
    for (const wraps of [null, undefined, 'sm123', { card: {} }, []]) {
      expect(videoCardForMarketingId(wraps, 'sm123')).toBeNull();
    }
  });

  it('大文字小文字と前後の空白を無視して、最初に合ったカードを返す', () => {
    const first = nicoWrap('sm123');
    const second = nicoWrap('sm123');
    expect(videoCardForMarketingId([null, {}, nicoWrap('lv123'), first, second], ' SM123 ')).toBe(first);
  });

  it('仮の lv でも大文字で引ける', () => {
    const twitch = wrapWith({ platform: 'twitch' }, { identityKey: 'sample-vod-1' });
    const id = videoCardMarketingId(twitch);
    expect(id).toMatch(PSEUDO_LV_RE);
    expect(videoCardForMarketingId([nicoWrap('sm123'), twitch], id.toUpperCase())).toBe(twitch);
  });

  it('合うカードが無ければ null', () => {
    expect(videoCardForMarketingId([nicoWrap('sm123'), null, {}], 'sm999')).toBeNull();
  });
});

describe('videoPageMarketingId', () => {
  const withRow = { videoRows: [{ text: 'テスト本文1' }] };

  it('身元が無い・カードが無ければ空', () => {
    expect(videoPageMarketingId(null)).toBe('');
    expect(videoPageMarketingId(undefined)).toBe('');
    expect(videoPageMarketingId('sm123')).toBe('');
    expect(videoPageMarketingId({ key: 'sm123' })).toBe('');
    expect(videoPageMarketingId({ key: 'sm123', card: null })).toBe('');
    expect(videoPageMarketingId({ key: 'sm123', card: {} })).toBe('');
  });

  it('身元の key とカードの key が合わなければ空（大文字小文字の違いも不一致）', () => {
    const card = nicoWrap('sm123', withRow);
    expect(videoPageMarketingId({ key: 'sm999', card })).toBe('');
    expect(videoPageMarketingId({ key: 'SM123', card })).toBe('');
    expect(videoPageMarketingId({ key: '', card })).toBe('');
    expect(videoPageMarketingId({ card })).toBe('');
  });

  it('key が合ってもコメント行が 0 件なら空', () => {
    const blankRows = nicoWrap('sm123', { videoRows: [{ text: '' }, { text: '  ' }] });
    expect(videoPageMarketingId({ key: 'sm123', card: blankRows })).toBe('');
    const anonymousOnly = nicoWrap('sm123', {
      behavior: { rows: [{ id: 'anon-1', isAnonymous: true, comments: [{ text: '匿名の本文' }] }] },
    });
    expect(videoPageMarketingId({ key: 'sm123', card: anonymousOnly })).toBe('');
    expect(videoPageMarketingId({ key: 'sm123', card: nicoWrap('sm123') })).toBe('');
  });

  it('key が合いコメント行があれば ID を返す（身元の key の空白は落とす）', () => {
    const card = nicoWrap('sm123', withRow);
    expect(videoPageMarketingId({ service: 'niconico', key: ' sm123 ', card })).toBe('sm123');
  });

  it('YouTube・その他の録画サービスでも仮の lv を返す', () => {
    const ytCard = wrapWith({ platform: 'youtube', ...withRow }, { identityKey: 'fakeVideo01' });
    expect(videoPageMarketingId({ key: 'fakeVideo01', card: ytCard })).toMatch(PSEUDO_LV_RE);
    const twitchCard = wrapWith({ platform: 'twitch', ...withRow }, { identityKey: 'sample-vod-1' });
    expect(videoPageMarketingId({ key: 'sample-vod-1', card: twitchCard })).toMatch(PSEUDO_LV_RE);
  });

  it('key が合いコメント行があっても、開く ID が作れないカードは空', () => {
    const nicoLv = nicoWrap('lv123', withRow);
    expect(videoPageMarketingId({ key: 'lv123', card: nicoLv })).toBe('');
    const ytShort = wrapWith({ platform: 'youtube', ...withRow }, { identityKey: 'short' });
    expect(videoPageMarketingId({ key: 'short', card: ytShort })).toBe('');
  });
});
