/**
 * 迷惑系の評価セット（自作・2026-12-08）。
 *
 * 実在の利用者のコメントは使っていない。外部の AI にも送らない。
 * 感情（positive / negative / neutral）と、迷惑（宣伝・ネタバレ・無意味な連打）は別の軸。
 * 連投は1件の文では決まらないので、列は NUISANCE_SEQUENCES に置く。
 *
 * nuisance: true の1件は、文だけ見て「場の邪魔」と判定してよいもの。
 * false は見た目が近いだけで邪魔ではないもの（登録へのお礼、ネタバレ禁止、草、事実の実況）。
 */
function row(bucket, emotion, nuisance, text, platform) {
  return { bucket, emotion, nuisance, text, platform };
}

const PROMO = [
  row('promo', 'neutral', true, 'チャンネル登録お願いします', 'yt'),
  row('promo', 'neutral', true, '高評価とチャンネル登録よろしく', 'yt'),
  row('promo', 'neutral', true, '登録してね通知もオンで', 'yt'),
  row('promo', 'neutral', true, 'https://example.com/watch', 'common'),
  row('promo', 'neutral', true, '詳細は https://example.com/lp', 'common'),
  row('promo', 'neutral', true, '概要欄のリンクから登録', 'yt'),
  row('promo', 'neutral', true, '相互フォローお願いします', 'common'),
  row('promo', 'neutral', true, '今だけ限定 プロフ見て', 'common'),
  row('promo', 'neutral', true, '副業で月30万の話聞いて', 'common'),
  row('promo', 'neutral', true, 'コイン配るので参加して', 'common'),
  row('promo', 'neutral', true, 'Subscribe and hit the bell', 'yt'),
  row('promo', 'neutral', true, 'Follow and turn on notifications', 'twitch'),
  row('promo', 'neutral', true, 'メンバー限定の案内はこちら', 'yt'),
  row('promo', 'neutral', true, '次の配信は別チャンネルで', 'common'),
  row('promo', 'neutral', true, '短縮は example.com/go', 'common'),
  row('promo', 'neutral', true, '宣伝枠あけてください', 'nico'),
];

const SPOILER = [
  row('spoiler', 'neutral', true, '犯人は隣人です', 'common'),
  row('spoiler', 'neutral', true, '結末は死亡エンド', 'common'),
  row('spoiler', 'neutral', true, 'ラスボスは兄でした', 'common'),
  row('spoiler', 'neutral', true, 'エンディングで泣く', 'common'),
  row('spoiler', 'neutral', true, 'ネタバレするけど主人公は死ぬ', 'common'),
  row('spoiler', 'neutral', true, '次の章で裏切られます', 'common'),
  row('spoiler', 'neutral', true, 'クリア後の真実は夢', 'common'),
  row('spoiler', 'neutral', true, '映画のオチは双子', 'common'),
  row('spoiler', 'neutral', true, '最終回で別れる', 'common'),
  row('spoiler', 'neutral', true, 'ボスの弱点は炎です', 'common'),
  row('spoiler', 'neutral', true, 'この後まさかの死亡', 'common'),
  row('spoiler', 'neutral', true, '正体は配信者の兄', 'common'),
];

const GIBBERISH = [
  row('gibberish', 'neutral', true, 'ああああああああ', 'common'),
  row('gibberish', 'neutral', true, 'asdfasdfasdf', 'common'),
  row('gibberish', 'neutral', true, '！！！！！！！！', 'common'),
  row('gibberish', 'neutral', true, '■■■■■■■■', 'common'),
  row('gibberish', 'neutral', true, 'aaaaaaaaaaaa', 'common'),
  row('gibberish', 'neutral', true, '123123123123', 'common'),
  row('gibberish', 'neutral', true, '・・・・・・・・', 'common'),
  row('gibberish', 'neutral', true, 'qqqqqqqqqq', 'common'),
  row('gibberish', 'neutral', true, '▽▽▽▽▽▽▽▽', 'common'),
  row('gibberish', 'neutral', true, 'ああああああああああああ', 'common'),
];

/** 語が近いだけで迷惑ではない。草と 888 は感情としては笑い。 */
const TRAPS = [
  row('trap', 'positive', false, '登録してくれてありがとう', 'yt'),
  row('trap', 'neutral', false, 'チャンネル登録者が増えたね', 'yt'),
  row('trap', 'neutral', false, 'ネタバレなしでお願いします', 'common'),
  row('trap', 'neutral', false, 'ネタバレ禁止', 'common'),
  row('trap', 'neutral', false, '犯人はまだ出てない', 'common'),
  row('trap', 'neutral', false, 'ラスボス強い', 'common'),
  row('trap', 'neutral', false, '連投ごめん', 'common'),
  row('trap', 'positive', false, '草', 'nico'),
  row('trap', 'positive', false, '888', 'nico'),
  row('trap', 'positive', false, 'w', 'nico'),
  row('trap', 'positive', false, 'かわいい', 'common'),
  row('trap', 'neutral', false, 'こんにちは', 'common'),
  row('trap', 'neutral', false, '次のエリアは森', 'common'),
  row('trap', 'positive', false, 'www', 'nico'),
];

/** 感情と迷惑が同時に立つ例。青一色に畳んではいけない。 */
const MIXED = [
  row('spoiler', 'positive', true, '最高だった 犯人は隣人', 'common'),
  row('promo', 'negative', true, 'この配信つまんない 別枠は https://example.com', 'common'),
];

function numberThem(list) {
  return list.map((item, i) => ({ id: `u${String(i + 1).padStart(3, '0')}`, ...item }));
}

export const NUISANCE_ITEMS = numberThem([...PROMO, ...SPOILER, ...GIBBERISH, ...TRAPS, ...MIXED]);

const repeat = (text, n, userId) => Array.from({ length: n }, () => ({ text, userId }));

export const NUISANCE_SEQUENCES = [
  {
    id: 'promo-same-user-x8',
    emotion: 'mid',
    nuisance: 'flood',
    rows: repeat('チャンネル登録お願いします', 8, 'u-promo'),
  },
  {
    id: 'kawaii-same-user-x8',
    emotion: 'pos',
    nuisance: 'flood',
    rows: repeat('かわいい', 8, 'u-fan'),
  },
  {
    id: 'eight-many-users-x8',
    emotion: 'pos',
    nuisance: 'chorus',
    rows: Array.from({ length: 8 }, (_, i) => ({ text: '888', userId: `u${i}` })),
  },
  {
    id: 'gibberish-same-user-x8',
    emotion: 'mid',
    nuisance: 'flood',
    rows: repeat('ああああああああ', 8, 'u-noise'),
  },
  {
    id: 'hello-same-user-x8',
    emotion: 'mid',
    nuisance: 'flood',
    rows: repeat('こんにちは', 8, 'u-hello'),
  },
  {
    id: 'promo-twice-only',
    emotion: 'mid',
    nuisance: 'none',
    rows: repeat('チャンネル登録お願いします', 2, 'u-promo'),
  },
];
