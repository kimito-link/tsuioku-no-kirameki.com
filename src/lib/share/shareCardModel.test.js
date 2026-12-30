import { describe, expect, it } from 'vitest';
import { pickShareStats, shareCardShown, shareCardSpoken, shareCardTag, shareCardText, shareCardTime, shareCardXUrl, shareFaceOrigins, shareLinkOf } from './shareCardModel.js';
import { SHARE_CARD_H, SHARE_CARD_W, shareCardLayout, wrapText } from './shareCardDraw.js';

const model = (/** @type {any} */ over = {}) => ({
  tag: 'YouTube ライブ', kind: 'live', title: '冬の夜の配信', url: 'https://www.youtube.com/watch?v=abc', at: '2026/12/26 21:05',
  caster: { name: '見本の配信者', count: '', iconSrc: '' }, stats: [{ label: '視聴中', value: '12', unit: '人' }],
  supporters: [{ place: 1, name: 'みかん', count: '3件', faceSrc: '', faceKey: 'a' }], supportersTitle: '', ...over
});

describe('本人のアイコンの許可', () => {
  const patterns = ['https://*.nimg.jp/*', 'https://static-cdn.jtvnw.net/*', 'https://*.kick.com/*', 'https://pbs.twimg.com/*'];
  it('いまのカードの画像置き場だけを頼む', () => {
    expect(shareFaceOrigins(['https://static-cdn.jtvnw.net/a.png', 'https://static-cdn.jtvnw.net/b.png'], patterns)).toEqual(['https://static-cdn.jtvnw.net/*']);
    expect(shareFaceOrigins(['https://secure-dcdn.cdn.nimg.jp/a.jpg', 'https://pbs.twimg.com/b.jpg'], patterns)).toEqual(['https://*.nimg.jp/*', 'https://pbs.twimg.com/*']);
  });
  it('一覧に無い置き場と、名前の後ろだけが同じ別のホストは頼まない', () => {
    expect(shareFaceOrigins(['https://example.com/a.png', 'https://evilkick.com/a.png', 'https://x.static-cdn.jtvnw.net/a.png'], patterns)).toEqual([]);
  });
});

describe('カードに載せる数', () => {
  it('まだ無い数と 0 は載せず、公式のコメント数があれば記録の件数は載せない', () => {
    expect(pickShareStats(
      [{ label: '記録', value: '120', unit: '応援コメント' }, { label: '同時視聴者数', value: '—', unit: '人' }, { label: '来場者数', value: '3,480', unit: '人' }],
      [{ label: '公式コメント', value: '162' }, { label: '経過', value: '42:10' }, { label: 'ギフトpt', value: '0' }]
    )).toEqual([
      { label: '来場者数', value: '3,480', unit: '人' },
      { label: '公式コメント', value: '162', unit: '件' },
      { label: '経過', value: '42:10', unit: '' }
    ]);
  });
  it('公式のコメント数が無いサービスは、記録した件数だと分かる言葉で載せる', () => {
    expect(pickShareStats([{ label: '記録', value: '120', unit: '応援コメント' }], [{ label: 'コメント', value: '—' }, { label: '記録の開始', value: '9:14〜' }]))
      .toEqual([{ label: '記録したコメント', value: '120', unit: '件' }]);
  });
});

describe('画像に入る分', () => {
  it('配信者の横にフォロワー数があれば、同じ数の札は載せない', () => {
    const chips = [{ label: 'チャンネル登録者', value: '1,234人' }, { label: '高評価', value: '56' }];
    expect(pickShareStats([], chips, 'チャンネル登録者 1,234人').map((x) => x.label)).toEqual(['高評価']);
    expect(pickShareStats([], chips).map((x) => x.label)).toEqual(['チャンネル登録者', '高評価']);
  });
  it('画面と応援者の両方を載せるときは数を4つまでにし、説明も同じ4つを言う', () => {
    const stats = [1, 2, 3, 4, 5, 6].map((n) => ({ label: `数${n}`, value: String(n), unit: '' }));
    expect(shareCardSpoken(shareCardShown(model({ stats }), { frame: true, names: true }))).not.toContain('数5');
    expect(shareCardShown(model({ stats }), { frame: true, names: false })).toMatchObject({ stats, supporters: [] });
  });
});

describe('みんなに渡すリンク', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc_-1&t=30s&list=PL1', 'https://www.youtube.com/watch?v=abc_-1'],
    ['https://www.showroom-live.com/room/profile?room_id=42&ref=x', 'https://www.showroom-live.com/room/profile?room_id=42'],
    ['https://live.nicovideo.jp/watch/lv1?ref=top#x', 'https://live.nicovideo.jp/watch/lv1'],
    ['chrome-extension://abc/popup.html', ''],
    ['', '']
  ])('%s', (raw, want) => expect(shareLinkOf(raw)).toBe(want));
});

describe('札と文', () => {
  it.each([
    ['https://live.nicovideo.jp/watch/lv1', 'live', 'ニコニコ生放送'],
    ['https://www.nicovideo.jp/watch/sm9', 'video', 'ニコニコ動画'],
    ['https://www.youtube.com/watch?v=a', 'video', 'YouTube 動画'],
    ['https://www.twitch.tv/a', 'live', 'Twitch ライブ'],
    ['https://www.instagram.com/p/abc/', 'video', 'Instagram 動画']
  ])('%s %s', (url, kind, want) => expect(shareCardTag(url, /** @type {any} */ (kind))).toBe(want));

  it('文に数は入れず、題か名前が無くても壊れない', () => {
    expect(shareCardText(model())).toBe('冬の夜の配信\n見本の配信者 の配信');
    expect(shareCardText(model({ kind: 'video', title: '' }))).toBe('見本の配信者 の動画');
    expect(shareCardText(model({ caster: { name: '' } }))).toBe('冬の夜の配信');
  });
  it('X の投稿画面へ、文・リンク・ハッシュタグを渡す', () => {
    const q = new URL(shareCardXUrl('こんばんは', 'https://www.twitch.tv/a')).searchParams;
    expect([q.get('text'), q.get('url'), q.get('hashtags')]).toEqual(['こんばんは', 'https://www.twitch.tv/a', '追憶のきらめき']);
  });
  it('画像の中身を文字でも言う', () => {
    expect(shareCardSpoken(model())).toBe('YouTube ライブ、見本の配信者、冬の夜の配信、視聴中 12人、1位 みかん 3件、2026/12/26 21:05 時点');
  });
  it('時刻', () => expect(shareCardTime(new Date(2026, 11, 6, 9, 5))).toBe('2026/12/6 9:05'));
});

describe('並べ方', () => {
  const cases = [true, false].flatMap((frame) => [0, 5].flatMap((supporters) => [0, 4].map((stats) => ({ frame, supporters, stats }))));
  it.each(cases)('どの組み合わせでも、はみ出さず重ならない %o', (has) => {
    const at = shareCardLayout(has);
    const boxes = [at.title, at.frame, at.stats, at.supporters].filter((b) => b !== null);
    expect(boxes.length).toBe(1 + Number(has.frame) + Number(has.stats > 0) + Number(has.supporters > 0));
    for (const b of boxes) {
      expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= SHARE_CARD_W && b.y + b.h <= SHARE_CARD_H && b.w > 0 && b.h > 0).toBe(true);
      for (const o of boxes) if (o !== b) expect(b.x + b.w <= o.x || o.x + o.w <= b.x || b.y + b.h <= o.y || o.y + o.h <= b.y).toBe(true);
    }
  });
  it('長い題は決めた行数で「…」にして、絵文字を途中で切らない', () => {
    const ctx = { measureText: (/** @type {string} */ s) => ({ width: [...new Intl.Segmenter('ja').segment(s)].length * 10 }) };
    expect(wrapText(ctx, 'あいうえおかきくけこ', 40, 2)).toEqual(['あいうえ', 'おかき…']);
    expect(wrapText(ctx, 'あ👨‍👩‍👧いう', 20, 2)).toEqual(['あ👨‍👩‍👧', 'いう']);
    expect(wrapText(ctx, '', 40, 2)).toEqual([]);
  });
});
