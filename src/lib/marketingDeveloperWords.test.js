import { Window } from 'happy-dom';
import { describe, it, expect } from 'vitest';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

/**
 * 「レポート」→ マーケ分析（「詳しい分析」の中も）に、開発用の名前・社内の番号を出さない。
 * 例: 「再生位置（vpos）の三分割」「（ラテラル分析 L8）」「（schemaVersion・report 形式）」「(p83)」
 * 「初コメント → 2 コメント目 latency」「liveId」「userId」「base 30 名」「Tier 判定」「score≥90」。
 * 本物の aggregateMarketingReport → buildMarketingDashboardHtml の出力を happy-dom に読み、見える字と
 * aria-label を調べる。数え方・数字は変えないので、章が出ていること・数字が残っていることも見る。
 */

const MIN = 60_000;
const T0 = Date.parse('2026-03-01T11:00:00.000Z');
const WORDS = ['www', '草', '8888', 'すごい', 'かわいい', 'こんばんは', '最高', 'えっ', '?', 'おつ', 'ありがとう', '神回'];

/**
 * @param {string} liveId
 * @param {number} t0
 * @param {number} n
 * @param {string[]} users
 * @param {string|undefined} platform
 * @param {boolean} [silence]
 */
function makeComments(liveId, t0, n, users, platform, silence = false) {
  const extra = platform ? { ytKind: 'text', ytPlatform: platform } : {};
  /** @type {any[]} */
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + Math.floor((i / n) * 60 * MIN);
    if (silence && t > t0 + 20 * MIN && t < t0 + 22 * MIN) continue;
    const u = users[(i * 7) % users.length];
    rows.push({
      id: `${liveId}-${i}`,
      liveId,
      commentNo: String(i + 1),
      text: i % 17 < 4 ? '神回' : WORDS[i % WORDS.length] + (i % 5 === 0 ? ' 😀' : ''),
      userId: u,
      nickname: `viewer-${u.slice(-3)}`,
      avatarUrl: '',
      capturedAt: t,
      vpos: Math.floor((t - t0) / 10),
      selfPosted: i % 37 === 0,
      ...extra,
    });
  }
  if (silence) {
    // 2分の沈黙のあとに山（話芸ピーク・沈黙ゾーン・伝染/被りを出す）
    for (let k = 0; k < 12; k++) {
      rows.push({
        id: `${liveId}-b${k}`,
        liveId,
        commentNo: String(9000 + k),
        text: 'えっ',
        userId: users[k % users.length],
        nickname: 'x',
        avatarUrl: '',
        capturedAt: t0 + 22 * MIN + k * 1000,
        vpos: 0,
        ...extra,
      });
    }
  }
  return rows;
}

/** @param {string} svc */
function render(svc) {
  const platform = svc === 'niconico' ? undefined : svc;
  const pre = svc === 'youtube' ? 'UC' : `${svc.slice(0, 2)}:`;
  const users = Array.from({ length: 40 }, (_, i) => (svc === 'niconico' ? String(100000 + i) : `${pre}u${1000 + i}`));
  const liveId = svc === 'niconico' ? 'lv351735139' : 'lv900000000001';
  const comments = makeComments(liveId, T0, 600, users.slice(0, 30), platform, true);
  const pastBroadcasts = [1, 2, 3, 4].map((k) => ({
    liveId: svc === 'niconico' ? `lv35173${5139 - k}` : `lv90000000000${1 + k}`,
    comments: makeComments(`p${k}`, T0 - k * 7 * 24 * 60 * MIN, 500, users.slice(5, 40), platform),
  }));
  const report = aggregateMarketingReport(comments, liveId, svc === 'niconico' ? { broadcasterUserId: '100039' } : {});
  const html = buildMarketingDashboardHtml(report, {
    ...(platform ? { platform } : {}),
    commentsForAnalytics: comments,
    pastBroadcasts,
    sessionSummaryRows: Array.from({ length: 12 }, (_, i) => ({
      liveId,
      capturedAt: T0 + i * 5 * MIN,
      officialViewerCount: 100 + i * 10,
      source: 'official',
    })),
    broadcastTitle: 'テスト放送',
    broadcasterName: '配信者サンプル',
    programStartAtMs: T0,
    contentKind: 'live',
  });
  const w = new Window();
  w.document.write(html);
  const doc = w.document;
  /** @param {string} id */
  const sec = (id) => {
    const el = doc.getElementById(id);
    return el ? String(el.textContent).replace(/\s+/g, ' ').trim() : '';
  };
  doc.querySelectorAll('script,style').forEach((el) => el.remove());
  const labels = [...doc.querySelectorAll('[aria-label],[title]')]
    .map((el) => `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`)
    .join('\n');
  const text = `${String(doc.body.textContent).replace(/\s+/g, ' ')}\n${labels}`;
  return { text, sec };
}

const SERVICES = ['niconico', 'youtube', 'twitch', 'tiktok', 'kick'];

describe('マーケ分析に開発用の名前・社内の番号を出さない', () => {
  it.each(SERVICES)('%s: 詳しい分析の章の注記・見出し・表に開発用の名前が無い', (svc) => {
    const { text, sec } = render(svc);
    // 調べる章が出ていること（空の出力で合格しないように）
    for (const id of ['mkt-silence', 'mkt-departed', 'mkt-attendance', 'mkt-keyboard', 'mkt-opening-five', 'mkt-waveform', 'mkt-echo', 'mkt-first-second', 'mkt-talent-peak', 'mkt-sentiment', 'mkt-unique-words']) {
      expect(sec(id), id).not.toBe('');
    }
    expect(text).toContain('表計算・ツール向け JSON');
    expect(text).toContain('コメンター生存曲線');

    // 社内の番号（ラテラル分析 L1〜L15）
    expect(text).not.toContain('ラテラル');
    expect(text).not.toMatch(/(?<![A-Za-z])L\d{1,2}(?!\d)/);
    // 開発用の名前
    for (const word of ['schemaVersion', 'latency', 'liveId', 'userId', 'vpos', '「base', 'watch/comment/gift', 'Tier', 'score≥']) {
      expect(text, word).not.toContain(word);
    }
    // かっこの中に英字の開発用の名前を出さない（（schemaVersion・report 形式）のような形）
    expect(text).not.toMatch(/[（(][a-z][A-Za-z0-9_]*[・、 ）)]/);
    // camelCase の名前（iOS は製品名なので除く）
    const camel = (text.match(/\b[a-z]+[A-Z][A-Za-z0-9]*\b/g) || []).filter((w) => w !== 'iOS');
    expect(camel).toEqual([]);

    // 言い換えた字（数字・並びはそのまま）
    expect(sec('mkt-first-second')).toContain('初コメント → 2 コメント目までの間隔');
    expect(sec('mkt-opening-five')).toContain('冒頭 5 分の予兆 → ピーク 横軸＝冒頭 5 分の CPM');
    expect(sec('mkt-echo')).toContain('伝染（30秒窓・3名以上）');
    expect(sec('mkt-echo')).toContain('被り瞬間（5秒窓・3名以上）');
    expect(sec('mkt-waveform')).toMatch(/#配信類似度総コメント 1 lv\d+ \d+(\.\d)?% \d+/);
    expect(sec('mkt-departed')).toContain('今回は記録に居ないユーザー。引き留め / 復帰アプローチの候補。');
    expect(sec('mkt-keyboard')).toContain('5 つの型に自動分類。配信スタイル');
    expect(text).toContain('最初の区間に居た 30 名のうち各区間にも居た % を表示');
    expect(text).toContain('ID が取れる行のみ対象');
  });

  it('ニコ生: 「再生位置の三分割」・応援者パワー診断・数値IDコメンターも開発用の名前なしで出る', () => {
    const { text, sec } = render('niconico');
    expect(sec('mkt-vpos')).toContain('再生位置の三分割 再生位置が付いたコメントが5件以上あるときだけ表示。');
    expect(sec('mkt-vpos')).toContain('合計');
    expect(text).not.toMatch(/\(p\d+\)/);
    const power = sec('mkt-supporter-power');
    expect(power).toContain('応援者パワー診断');
    expect(power).toContain('階級の判定: S=スコア≥90&偏差99');
    expect(text).toContain('階級別の構成比');
    expect(text).toContain('記録に現れた数値 ID のユーザー 30 名');
    expect(text).toContain('番組メニューの来場・コメント・ギフトの数');
    expect(text).toContain('中身は id="nl-marketing-export-v1" の script 要素にあります。');
  });
});
