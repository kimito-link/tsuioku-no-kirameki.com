import { describe, expect, it } from 'vitest';
import {
  COMMENT_TOPICS_EMPTY_TITLE,
  extractCommentTopics,
  isBlockedTopicWord,
  isAsciiHandleLikeToken,
  keywordCategoryCommentCounts,
  tokensForTopic,
  commentTopicsInnerHtml,
  topicsFromAtmosphereSource,
  serializeCommentTopics,
  peekPrecomputedTopics,
} from './commentTopics.js';
import { liveAtmosphereSnapshotFrom } from './atmosphereBalance.js';
import { pickMoodVerdict } from './commentEmotionHeatmap.js';

/** @param {string} text @param {string} userId @param {string} [name] */
function c(text, userId, name = '') {
  return { text, userId, name: name || userId };
}

describe('pickMoodVerdict', () => {
  it('0件はまだコメントなし', () => {
    expect(pickMoodVerdict({ total: 0, harshCount: 0, warmCount: 0, askCount: 0, sadCount: 0 })).toBe('まだコメントなし');
  });
  it('4件未満は落ち着いている（1件のきついで揺らさない）', () => {
    expect(pickMoodVerdict({ total: 3, harshCount: 1, warmCount: 0, askCount: 0, sadCount: 0 })).toBe('落ち着いている');
  });
  it('きつい25%以上は気になる声が多め', () => {
    expect(pickMoodVerdict({ total: 8, harshCount: 2, warmCount: 1, askCount: 0, sadCount: 0 })).toBe('気になる声が多め');
  });
  it('きついが少数なら前向きが多めを優先する（きつい声ありは出さない）', () => {
    expect(pickMoodVerdict({ total: 140, harshCount: 4, warmCount: 87, askCount: 6, sadCount: 5 })).toBe('前向きが多め');
  });
  it('質問が多め', () => {
    expect(pickMoodVerdict({ total: 10, harshCount: 0, warmCount: 2, askCount: 3, sadCount: 0 })).toBe('質問が多め');
  });
  it('それ以外は落ち着いている', () => {
    expect(pickMoodVerdict({ total: 10, harshCount: 0, warmCount: 3, askCount: 1, sadCount: 1 })).toBe('落ち着いている');
  });
});

describe('isBlockedTopicWord / tokensForTopic', () => {
  it('機能語・反応・数字・繰り返しを除く', () => {
    expect(isBlockedTopicWord('です')).toBe(true);
    expect(isBlockedTopicWord('これ')).toBe(true);
    expect(isBlockedTopicWord('草')).toBe(true);
    expect(isBlockedTopicWord('888')).toBe(true);
    expect(isBlockedTopicWord('wwww')).toBe(true);
    expect(isBlockedTopicWord('12')).toBe(true);
    expect(isBlockedTopicWord('あああ')).toBe(true);
    expect(isBlockedTopicWord('最悪')).toBe(true);
    expect(isBlockedTopicWord('消えろ')).toBe(true);
    expect(isBlockedTopicWord('歌うまい')).toBe(false);
    expect(isBlockedTopicWord('懐かしい')).toBe(false);
  });
  it('既存の分かち書きで語を出せる', () => {
    const toks = tokensForTopic('歌がうまい、本当に懐かしい');
    expect(toks.some((t) => t.includes('懐かし') || t === '懐かしい')).toBe(true);
  });
});

describe('extractCommentTopics', () => {
  it('4件未満は出さない', () => {
    const r = extractCommentTopics([
      c('歌うまい', 'a'),
      c('歌うまい', 'b'),
      c('懐かしい', 'c'),
    ]);
    expect(r.status).toBe('few');
    expect(r.topics).toEqual([]);
    expect(r.emptyTitle).toBe(COMMENT_TOPICS_EMPTY_TITLE);
  });

  it('2人以上が使った話題を2〜3語出す', () => {
    const rows = [
      c('歌うまいですね', 'a', '花子'),
      c('本当に歌うまい', 'b', '太郎'),
      c('懐かしい曲', 'c', '次郎'),
      c('懐かしい', 'd', '三郎'),
      c('神曲すぎる', 'e', '四郎'),
      c('これは神曲', 'f', '五郎'),
      c('草', 'g', '六郎'),
      c('888', 'h', '七郎'),
    ];
    const r = extractCommentTopics(rows);
    expect(r.status).toBe('ready');
    expect(r.topics.length).toBeGreaterThanOrEqual(2);
    expect(r.topics.length).toBeLessThanOrEqual(3);
    const words = r.topics.map((t) => t.word);
    expect(words.some((w) => w.includes('歌') || w.includes('うま'))).toBe(true);
    expect(words).not.toContain('草');
    expect(words).not.toContain('888');
    expect(r.honest).toContain('読み込んだ');
    expect(r.honest).toContain('8 件');
    // 上限まで使ったときは、読み込んだ全部の件数だと書かない(呼ぶ側が先に切っていても同じ文になる)
    expect(extractCommentTopics(rows, { maxTexts: 6 }).honest).toMatch(/^上限の 6 件から/);
    expect(extractCommentTopics(rows.slice(-6), { maxTexts: 6 }).honest).toMatch(/^上限の 6 件から/);
  });

  it('1人が連投しただけの語は採用しない', () => {
    const rows = [
      c('特異な造語zzz', 'only'),
      c('特異な造語zzz', 'only'),
      c('特異な造語zzz', 'only'),
      c('特異な造語zzz', 'only'),
      c('歌うまい', 'a'),
      c('歌うまい', 'b'),
      c('懐かしい', 'c'),
      c('懐かしい', 'd'),
    ];
    const r = extractCommentTopics(rows);
    expect(r.status).toBe('ready');
    expect(r.topics.every((t) => t.people >= 2)).toBe(true);
    expect(r.topics.some((t) => t.word.includes('zzz'))).toBe(false);
  });

  it('表示名や @ハンドルは話題にしない', () => {
    const rows = [
      c('りんくさんおめでとう', '1', 'りんく'),
      c('りんく最高', '2', '花子'),
      c('@hanako 見て', '3', '太郎'),
      c('hanako きた', '4', '次郎'),
      c('歌うまい', '5', 'A'),
      c('歌うまい', '6', 'B'),
      c('懐かしい', '7', 'C'),
      c('懐かしい', '8', 'D'),
    ];
    const r = extractCommentTopics(rows);
    const words = r.topics.map((t) => t.word);
    expect(words).not.toContain('りんく');
    expect(words).not.toContain('hanako');
  });

  it('きつい言葉は見出しにしない', () => {
    const rows = [
      c('消えろ', 'a'),
      c('消えろ', 'b'),
      c('最悪だ', 'c'),
      c('最悪だ', 'd'),
      c('歌うまい', 'e'),
      c('歌うまい', 'f'),
      c('懐かしい', 'g'),
      c('懐かしい', 'h'),
    ];
    const r = extractCommentTopics(rows);
    const words = r.topics.map((t) => t.word).join(' ');
    expect(words).not.toMatch(/消えろ|最悪/);
  });

  it('条件を満たす語が1つだけなら出さない', () => {
    const rows = [
      c('歌うまい', 'a'),
      c('歌うまい', 'b'),
      c('こんにちは', 'c'),
      c('ありがとう', 'd'),
    ];
    const r = extractCommentTopics(rows);
    expect(r.status).toBe('few');
  });

  it('同じ署名なら同じ結果（再計算しても安定）', () => {
    const rows = [
      c('歌うまい', 'a'), c('歌うまい', 'b'),
      c('懐かしい', 'c'), c('懐かしい', 'd'),
      c('神曲', 'e'), c('神曲', 'f'),
    ];
    const a = extractCommentTopics(rows);
    const b = extractCommentTopics(rows);
    expect(a.sig).toBe(b.sig);
    expect(a.topics.map((t) => t.word)).toEqual(b.topics.map((t) => t.word));
  });

  it('再生位置の近くに十分なコメントがあれば窓を使う', () => {
    const rows = [
      { text: '遠い話ああ', userId: 'a', name: 'a', vposMs: 1000 },
      { text: '遠い話ああ', userId: 'b', name: 'b', vposMs: 1000 },
      { text: 'いまの歌', userId: 'c', name: 'c', vposMs: 300000 },
      { text: 'いまの歌', userId: 'd', name: 'd', vposMs: 301000 },
      { text: 'サビうまい', userId: 'e', name: 'e', vposMs: 302000 },
      { text: 'サビうまい', userId: 'f', name: 'f', vposMs: 303000 },
    ];
    const r = extractCommentTopics(rows, { playbackVposMs: 300000 });
    expect(r.usedPlaybackWindow).toBe(true);
    expect(r.honest).toContain('再生位置');
    const words = r.topics.map((t) => t.word).join(' ');
    expect(words).not.toMatch(/遠い/);
  });
});

describe('keywordCategoryCommentCounts', () => {
  it('ヒット数ではなくコメント件数で数える', () => {
    const rows = [
      c('ありがとう好き推し', 'a'), // cheer, one comment
      c('草おもしろい', 'b'),
      c('なぜ？', 'c'),
      c('ふつうの感想です', 'd'),
    ];
    const bars = keywordCategoryCommentCounts(rows);
    const cheer = bars.find((b) => b.id === 'cheer');
    expect(cheer && cheer.comments).toBe(1);
    expect(bars.some((b) => b.id === 'plain')).toBe(false);
  });
});

describe('commentTopicsInnerHtml', () => {
  it('少ないときは案内だけ（本文は出さない）', () => {
    const html = commentTopicsInnerHtml(extractCommentTopics([c('hi', 'a')]));
    expect(html).toContain('まだ話題が見えません');
    expect(html).toContain('data-topics="few"');
    expect(html).not.toContain('hi');
  });
});


describe('弱い語・名前・きつい語・動画IDを話題にしない', () => {
  it('から・になってなどの機能語を除く', () => {
    expect(isBlockedTopicWord('から')).toBe(true);
    expect(isBlockedTopicWord('になって')).toBe(true);
    expect(isBlockedTopicWord('なって')).toBe(true);
    expect(isBlockedTopicWord('これから')).toBe(true);
    const rows = [
      c('これから始まるよ', 'a'),
      c('これから見る', 'b'),
      c('夜になってきた', 'c'),
      c('本気になってきた', 'd'),
      c('神曲だね', 'e'),
      c('これは神曲', 'f'),
      c('懐かしい', 'g'),
      c('懐かしい曲', 'h'),
    ];
    const words = extractCommentTopics(rows).topics.map((x) => x.word);
    expect(words).not.toContain('から');
    expect(words).not.toContain('になって');
    expect(words).not.toContain('これから');
  });

  it('表示名・ハンドル・チャンネル名を話題にしない', () => {
    const rows = [
      c('あゆたろう好き', 'u1', 'あゆたろう'),
      c('あゆたろう来た', 'u2', '花子'),
      c('unkochanyaa すごい', 'unkochanyaa', 'unkochanyaa'),
      c('unkochanyaa きた', 'u4', '次郎'),
      c('神曲だね', 'u5', '三郎'),
      c('これは神曲', 'u6', '四郎'),
      c('懐かしい', 'u7', '五郎'),
      c('懐かしい曲', 'u8', '六郎'),
    ];
    const words = extractCommentTopics(rows, { extraNames: ['あゆたろう'] }).topics.map((x) => x.word);
    expect(words.join(' ')).not.toMatch(/あゆたろう|unkochanyaa/i);
    const hinted = extractCommentTopics({ comments: rows, channelName: 'あゆたろう' });
    expect(hinted.topics.map((x) => x.word).join(' ')).not.toMatch(/あゆたろう/);
  });

  it('採用する件数の外にいる人のハンドルも話題にしない', () => {
    const early = [c('ただのあいさつ', 'unkochanyaa', 'unkochanyaa')];
    const filler = Array.from({ length: 80 }, (_, i) => c(`今日の天気 ${i}`, `wx${i}`, `天気${i}`));
    const mention = [
      c('unkochanyaa きた', 'a', '花子'),
      c('unkochanyaa すごい', 'b', '太郎'),
      c('神曲だね', 'c', '次郎'),
      c('これは神曲', 'd', '三郎'),
      c('懐かしい', 'e', '四郎'),
      c('懐かしい曲', 'f', '五郎'),
    ];
    const words = extractCommentTopics([...early, ...filler, ...mention], { maxTexts: 20 }).topics.map((x) => x.word);
    expect(words.join(' ')).not.toMatch(/unkochanyaa/i);
  });

  it('既存のやさしく一言辞書できつい語（しね）を除く', () => {
    expect(isBlockedTopicWord('しね')).toBe(true);
    expect(isBlockedTopicWord('死ね')).toBe(true);
    const rows = [
      c('しね', 'a'),
      c('しねって', 'b'),
      c('神曲だね', 'c'),
      c('これは神曲', 'd'),
      c('懐かしい', 'e'),
      c('懐かしい曲', 'f'),
    ];
    expect(extractCommentTopics(rows).topics.map((x) => x.word).join(' ')).not.toMatch(/しね|死ね/);
  });

  it('URL や動画ID（ewrx250zhko）を出さない', () => {
    expect(isBlockedTopicWord('ewrx250zhko')).toBe(true);
    expect(isBlockedTopicWord('listening')).toBe(false);
    expect(isAsciiHandleLikeToken('unkochanyaa')).toBe(true);
    expect(isAsciiHandleLikeToken('listening')).toBe(false);
    expect(isAsciiHandleLikeToken('appreciate')).toBe(false);
    expect(isAsciiHandleLikeToken('google')).toBe(false);
    expect(isBlockedTopicWord('unkochanyaa')).toBe(true);
    const rows = [
      c('https://youtu.be/ewrx250zhko みて', 'a'),
      c('https://youtu.be/ewrx250zhko きた', 'b'),
      c('神曲だね', 'c'),
      c('これは神曲', 'd'),
      c('懐かしい', 'e'),
      c('懐かしい曲', 'f'),
    ];
    const words = extractCommentTopics(rows).topics.map((x) => x.word);
    expect(words).not.toContain('ewrx250zhko');
    expect(words.join(' ')).not.toMatch(/ewrx250zhko|youtu/i);
  });
});

describe('横の欄と会場は同じ話題の源を使う', () => {
  const rows = [
    c('歌うまいですね', 'a', '花子'),
    c('本当に歌うまい', 'b', '太郎'),
    c('懐かしい曲', 'c', '次郎'),
    c('懐かしい', 'd', '三郎'),
    c('神曲すぎる', 'e', '四郎'),
    c('これは神曲', 'f', '五郎'),
  ];

  it('スナップショットに載った話題を再計算せず使う', () => {
    const computed = extractCommentTopics(rows);
    expect(computed.status).toBe('ready');
    const packed = serializeCommentTopics(computed);
    const snap = { v: 1, total: 6, topics: packed };
    expect(peekPrecomputedTopics({ atmosphere: snap })?.sig).toBe(computed.sig);
    const fromSnap = topicsFromAtmosphereSource({ atmosphere: snap });
    expect(fromSnap.sig).toBe(computed.sig);
    expect(fromSnap.topics.map((x) => x.word)).toEqual(computed.topics.map((x) => x.word));
  });

  it('liveAtmosphereSnapshotFrom が同じ話題を載せ、欄と会場が一致する', () => {
    const storage = rows.map((r) => ({ text: r.text, userId: r.userId, nickname: r.name }));
    const snap = liveAtmosphereSnapshotFrom({ liveId: 'lv1', storageRowsForCurrentLive: storage }, 'lv1');
    expect(snap && snap.topics && snap.topics.sig).toBeTruthy();
    expect(JSON.stringify(snap.topics)).toMatch(/歌うまい|懐かしい|神曲/);
    expect(JSON.stringify(snap)).not.toMatch(/歌うまいですね|本当に歌うまい/); // 本文は載せない
    const panel = topicsFromAtmosphereSource({ atmosphere: snap });
    const venue = topicsFromAtmosphereSource([ { atmosphere: snap, link: [{ userId: 'a', recentTexts: ['別の文'] }] }, null ]);
    expect(panel.sig).toBe(venue.sig);
    expect(panel.sig).toBe(snap.topics.sig);
  });

  it('コメントを追記しながら毎回集計しても、全件を最初から集計した結果と完全に一致する', () => {
    const stream = [
      c('歌うまいですね', 'u1', 'アリス'),
      c('本当に歌うまい', 'u2', 'ボブ'),
      c('アリスかわいい', 'u3', 'キャロル'),
      c('アリスありがとう', 'u4', 'デイブ'),
    ];
    extractCommentTopics(stream);
    stream.push(
      c('懐かしい曲だ', 'u5', 'エレン'),
      c('懐かしいね', 'u6', 'フランク'),
      c('神曲すぎる', 'u7', 'グレース'),
      c('これは神曲', 'u8', 'ヘンリー'),
    );
    const incremental = extractCommentTopics(stream);
    const freshCopy = stream.map((x) => ({ ...x }));
    const fromScratch = extractCommentTopics(freshCopy);
    expect(incremental).toEqual(fromScratch);
  });
});

describe('ギフト等の行は話題にしない(2026-12-05 TikTok 実ページ)', () => {
  it('本文がギフトの名前の行(ytKind superchat)は話題の言葉に使わない', () => {
    const gift = (/** @type {string} */ text, /** @type {string} */ id) => ({ text, userId: id, nickname: `n${id}`, ytKind: 'superchat' });
    const rows = [
      gift('ハンマー', 'g1'), gift('ハンマー ×3', 'g2'), gift('ハンマー', 'g3'),
      gift('誓いの仕草', 'g4'), gift('誓いの仕草', 'g5'),
      { text: '歌うまいですね', userId: 'a', nickname: '花子' },
      { text: '本当に歌うまい', userId: 'b', nickname: '太郎' },
    ];
    const words = extractCommentTopics(rows).topics.map((t) => t.word);
    expect(words.some((w) => w.includes('ハンマー') || w.includes('誓い'))).toBe(false);
  });
});

describe('英語の機能語', () => {
  it('the・this・video は話題にせず、中身のある語は残す', () => {
    for (const w of ['the', 'This', 'video', 'you']) expect(isBlockedTopicWord(w)).toBe(true);
    for (const w of ['elephant', 'google', 'listening']) expect(isBlockedTopicWord(w)).toBe(false);
  });
});

describe('YouTube のギフトの行の文', () => {
  it('「を送信しました」を話題の語にしない', () => {
    expect(tokensForTopic('バイスシティのハート を送信しました')).toEqual([]);
    expect(tokensForTopic('ハートがたくさん')).not.toEqual([]);
  });
});
