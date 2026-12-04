/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { emotionColorOf, TEMPERATURE_TABLE } from './commentEmotionHeatmap.js';
import {
  ATMOSPHERE_BANDS,
  ATMOSPHERE_BAND_IDS,
  atmosphereSnapshotOf,
  precomputedAtmosphereIn,
  ATMOSPHERE_PRIVACY_NOTE,
  atmosphereSummaryLine,
  computeAtmosphereBalance,
  computeAtmosphereTimeline,
  formatAtmosphereVoiceLine,
  normalizeAtmosphereComments,
} from './atmosphereBalance.js';
import {
  ATMOSPHERE_COMPACT_CSS,
  ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS,
  ATMOSPHERE_SECTION_ID,
  ATMOSPHERE_TIMELINE_HEADING,
  atmosphereCompactInnerHtml,
  paintAtmosphereHost,
  paintLiveStatCardsAtmosphere,
  sectionAtmosphereBalanceHtml,
} from './atmosphereBalanceRender.js';

const cheer = { text: '応援してます、大好き！ありがとう', userId: 'u1', name: '花子' };
const ask = { text: '次の曲は何ですか？', userId: 'u2', name: '次郎' };
const fun = { text: 'www 笑った おもしろい', userId: 'u3', name: '三郎' };
const daily = { text: 'こんにちは、よろしくお願いします', userId: 'u4', name: '四郎' };

describe('normalizeAtmosphereComments', () => {
  it('マーケHTMLのコメント列(text / userId)をそろえる', () => {
    const rows = normalizeAtmosphereComments([cheer, ask]);
    expect(rows).toHaveLength(2);
    expect(rows[0].text).toContain('応援');
    expect(rows[0].userId).toBe('u1');
  });

  it('横の欄のボード(人ごとの comments)を平坦にする', () => {
    const rows = normalizeAtmosphereComments({
      rows: [
        { id: 'u1', name: '花子', isAnonymous: false, comments: [cheer, { text: 'ありがとう' }] },
        { id: '184', name: '匿名', isAnonymous: true, comments: [{ text: '草' }] },
      ],
    });
    expect(rows).toHaveLength(3);
    expect(rows[2].isAnonymous).toBe(true);
  });

  it('レーンの鏡の recentTexts を読む', () => {
    const rows = normalizeAtmosphereComments({
      liveId: 'lv1',
      link: [{ userId: 'u1', nameLine: '花子', recentTexts: ['応援してます', '大好き'] }],
      gift: [],
      ad: [],
      konta: [],
      tanu: [],
    });
    expect(rows.map((r) => r.text)).toEqual(['応援してます', '大好き']);
    expect(rows[0].userId).toBe('u1');
  });

  it('壊れた入力でも落ちない', () => {
    expect(normalizeAtmosphereComments(null)).toEqual([]);
    expect(normalizeAtmosphereComments(1)).toEqual([]);
    expect(normalizeAtmosphereComments({ rows: [null, '   '] })).toEqual([]);
  });
});

describe('computeAtmosphereBalance', () => {
  it('既存の温度表と同じ6色を冷たい順に並べる(空・コンパクト・レポート・時系列も共通)', () => {
    expect(ATMOSPHERE_BAND_IDS).toEqual(['harsh', 'ask', 'daily', 'fun', 'wow', 'cheer']);
    const colors = ['#4c8dff', '#38cff0', '#4ade80', '#facc15', '#fb923c', '#f2545b'];
    expect(TEMPERATURE_TABLE.map((row) => row.hex)).toEqual(colors);
    expect(ATMOSPHERE_BAND_IDS.map((id) => ATMOSPHERE_BANDS[id].color)).toEqual(colors);
    for (const { kind, hex } of TEMPERATURE_TABLE) expect(emotionColorOf(kind).color).toBe(hex);
    expect(computeAtmosphereBalance([]).bands.map((b) => b.color)).toEqual(colors);
    const rows = ['うざい', 'どうして？', 'こんにちは', '楽しい', 'びっくり', 'ありがとう']
      .map((text, i) => ({ text, userId: `u${i}`, vposMs: i * 60000 }));
    const bal = computeAtmosphereBalance(rows);
    expect(bal.bands.map((b) => b.color)).toEqual(colors);
    expect(bal.bands.map((b) => b.count)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(bal.bands.reduce((sum, b) => sum + b.ratio, 0)).toBeCloseTo(1);
    for (const html of [atmosphereCompactInnerHtml(rows), sectionAtmosphereBalanceHtml(rows)]) {
      let pos = -1;
      for (const color of colors) {
        const next = html.indexOf(color, pos + 1);
        expect(next).toBeGreaterThan(pos);
        pos = next;
      }
    }
    const timeline = computeAtmosphereTimeline(rows);
    expect(timeline).not.toBeNull();
    // 区間の帯も同じ定義から描く。
    expect(JSON.stringify(timeline)).toContain('#fb923c');
    const combined = Object.fromEntries(ATMOSPHERE_BAND_IDS.map((id) => [id, 0]));
    for (const bucket of timeline.buckets) {
      expect(bucket.bands.map((b) => b.color)).toEqual(colors);
      for (const band of bucket.bands) {
        expect(Number.isFinite(band.count)).toBe(true);
        combined[band.id] += band.count;
      }
    }
    expect(Object.values(combined)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('驚きを橙へ独立させ、悲しみを緑へ合算しない', () => {
    const bal = computeAtmosphereBalance(['びっくり', '悲しい', 'こんにちは', '感動した']);
    const byId = Object.fromEntries(bal.bands.map((b) => [b.id, b]));
    expect(byId.wow).toMatchObject({ count: 1, color: '#fb923c' });
    expect(byId.fun.count).toBe(0);
    expect(byId.ask.count).toBe(1);
    expect(byId.daily.count).toBe(1);
    expect(byId.cheer.count).toBe(1);
    expect(bal.classified).toBe(4);
  });

  it('新形式の鏡は6色と件数を維持し、旧5区分の鏡は本文から再計算する', () => {
    const rows = ['びっくり', '悲しい', 'こんにちは'];
    const bal = computeAtmosphereBalance(rows, { includeHint: false });
    const snapshot = atmosphereSnapshotOf(bal);
    expect(snapshot.v).toBe(2);
    const mirror = { atmosphere: JSON.parse(JSON.stringify(snapshot)) };
    expect(precomputedAtmosphereIn(mirror).bands).toEqual(bal.bands);
    expect(computeAtmosphereBalance(mirror).bands).toEqual(bal.bands);
    const old = { atmosphere: { ...snapshot, v: 1, bands: [{ id: 'fun', count: 3 }] },
      rows: rows.map((text) => ({ text, userId: 'u1' })) };
    expect(precomputedAtmosphereIn(old)).toBeNull();
    expect(computeAtmosphereBalance(old).bands.map((b) => b.count)).toEqual(bal.bands.map((b) => b.count));
  });

  it('悲しみの色を水色にまとめても、質問がないときに質問向けの案内は出さない', () => {
    const bal = computeAtmosphereBalance(['悲しい', 'ありがとう', 'ありがとう', 'ありがとう']
      .map((text) => ({ text, userId: 'u1' })));
    expect(bal.bands.find((b) => b.id === 'ask').count).toBe(1);
    expect(bal.spreadLabel).toBe('応援の空気');
    expect(bal.hint).not.toContain('質問');
  });

  it('橙へ分けた驚きも、従来どおり盛り上がりと同数区間の山場に数える', () => {
    const bal = computeAtmosphereBalance(['びっくり', 'びっくり', 'こんにちは', 'こんにちは']
      .map((text) => ({ text, userId: '184', isAnonymous: true })));
    expect(bal.spreadLabel).toBe('盛り上がり中');
    expect(bal.hint).toContain('山場');
    const rows = ['びっくり', 'びっくり', 'びっくり', 'ありがとう', 'こんにちは', 'こんにちは']
      .map((text, i) => ({ text, userId: 'u1', vposMs: (i < 3 ? i : 10 + i) * 60000 }));
    const timeline = computeAtmosphereTimeline(rows);
    expect(timeline.peakIndex).toBe(0);
    expect(timeline.buckets[0].dominantId).toBe('wow');
  });

  it('応援・質問・笑い・日常を既存の気持ち辞書で束ねる', () => {
    const bal = computeAtmosphereBalance([cheer, ask, fun, daily, cheer]);
    expect(bal.classified).toBe(5);
    const byId = Object.fromEntries(bal.bands.map((b) => [b.id, b]));
    expect(byId.cheer.count).toBeGreaterThanOrEqual(2);
    expect(byId.ask.count).toBeGreaterThanOrEqual(1);
    expect(byId.fun.count).toBeGreaterThanOrEqual(1);
    expect(byId.daily.count).toBeGreaterThanOrEqual(1);
    expect(byId.cheer.ratio + byId.fun.ratio + byId.daily.ratio + byId.ask.ratio + (byId.harsh?.ratio || 0)).toBeCloseTo(1, 5);
  });

  it('質問が多いとき、広がりラベルと次の一手が質問向けになる', () => {
    const rows = [
      ask, ask, ask, ask,
      cheer, daily,
    ];
    const bal = computeAtmosphereBalance(rows);
    expect(bal.spreadLabel).toBe('質問が多め');
    expect(bal.hint).toContain('質問');
    expect(bal.hint).toContain('拾');
  });

  it('初参加が多いと、挨拶のヒントが出る', () => {
    const rows = [
      { text: '初めまして、よろしくお願いします', userId: 'n1', name: 'A', relation: 'new' },
      { text: '初見です、こんにちは', userId: 'n2', name: 'B', relation: 'new' },
      { text: '初めて来ました', userId: 'n3', name: 'C', relation: 'new' },
      { text: 'こんにちは', userId: 'n4', name: 'D', relation: 'new' },
      { text: 'いつもありがとう', userId: 'r1', name: '常連', relation: 'regular' },
    ];
    const bal = computeAtmosphereBalance(rows);
    expect(bal.spreadLabel).toBe('初参加が広がっています');
    expect(bal.hint).toContain('挨拶');
  });

  it('常連が大半のときは牽引中と出す', () => {
    const rows = [
      { text: 'きた', userId: 'a', name: 'A' },
      { text: 'きた', userId: 'a', name: 'A' },
      { text: 'きた', userId: 'a', name: 'A' },
      { text: 'きた', userId: 'a', name: 'A' },
      { text: 'きた', userId: 'b', name: 'B' },
      { text: 'きた', userId: 'b', name: 'B' },
      { text: 'きた', userId: 'c', name: 'C' },
      { text: 'きた', userId: 'd', name: 'D' },
    ];
    const bal = computeAtmosphereBalance(rows);
    expect(bal.top3Share).toBeGreaterThanOrEqual(0.6);
    expect(bal.spreadLabel).toBe('常連が牽引中');
    expect(bal.perPersonAvg).toBe(2);
  });

  it('匿名(184)があるサービスだけ、匿名率を併記する', () => {
    const withAnon = computeAtmosphereBalance([
      cheer,
      { text: '草', userId: '184', name: '匿名' },
      { text: '888', userId: '184', name: '匿名' },
    ]);
    expect(withAnon.anonymousRateText).toMatch(/匿名/);
    expect(withAnon.anonymousComments).toBe(2);
    const noAnon = computeAtmosphereBalance([cheer, daily]);
    expect(noAnon.anonymousRateText).toBe('');
  });

  it('コメントが無いときは「まだコメントなし」(0件と未取得を混ぜない)', () => {
    const bal = computeAtmosphereBalance([]);
    expect(bal.spreadLabel).toBe('まだコメントなし');
    expect(bal.classified).toBe(0);
    expect(bal.hint).toBe('');
    expect(atmosphereSummaryLine(bal)).toBe('まだコメントなし');
  });

  it('安心注記は外部AIなしの一文で固定', () => {
    const bal = computeAtmosphereBalance([cheer]);
    expect(bal.privacyNote).toBe(ATMOSPHERE_PRIVACY_NOTE);
    expect(bal.privacyNote).toContain('外部AI');
  });
});

describe('atmosphereBalanceRender', () => {
  it('コンパクト HTML は細い帯と1行だけで、大きなカードや本文を埋め込まない', () => {
    const html = atmosphereCompactInnerHtml([cheer, ask, fun, daily]);
    expect(html).toContain('場の空気');
    expect(html).toContain('nlsb-atm__bar');
    expect(html).toContain('nlsb-atm__sum');
    expect(html).not.toContain('mkt-atm-hint');
    expect(html).not.toContain(cheer.text);
  });

  it('レポートの章は帯・広がり・次の一手・安心注記を含む', () => {
    const html = sectionAtmosphereBalanceHtml([cheer, ask, ask, ask, fun, daily]);
    expect(html).toContain(`id="${ATMOSPHERE_SECTION_ID}"`);
    expect(html).toContain('場の空気バランス');
    expect(html).toContain('mkt-atm-hint');
    expect(html).toContain(ATMOSPHERE_PRIVACY_NOTE);
    expect(html).toContain('質問');
    expect(html).not.toContain(ask.text);
  });

  it('コメント追加で署名が変わり、同じ内容なら DOM を触らない', () => {
    const host = document.createElement('div');
    expect(paintAtmosphereHost(host, [cheer])).toBe(true);
    expect(host.hidden).toBe(false);
    const sig = host.getAttribute('data-sig');
    expect(paintAtmosphereHost(host, [cheer])).toBe(false);
    expect(host.getAttribute('data-sig')).toBe(sig);
    expect(paintAtmosphereHost(host, [cheer, ask])).toBe(true);
    expect(host.getAttribute('data-sig')).not.toBe(sig);
  });
});

function liveStatCardsTree() {
  const root = document.createElement('div');
  root.innerHTML =
    '<div class="nl-live-stat-cards" id="liveStatCards">' +
    '<div class="nl-live-stat-card"><div id="liveStatComments">12</div>' +
    '<div id="liveStatCommentsBreakdown">内訳: 通常 12</div></div>' +
    '<div class="nl-official-nico-stats__row"></div>' +
    '<div id="topSupportRankStrip"></div>' +
    '<section id="northStarLanes">公式の数字</section>' +
    '</div>';
  document.body.appendChild(root);
  return {
    root,
    cards: root.querySelector('#liveStatCards'),
    comments: root.querySelector('#liveStatComments'),
    breakdown: root.querySelector('#liveStatCommentsBreakdown'),
    row: root.querySelector('.nl-official-nico-stats__row'),
    rank: root.querySelector('#topSupportRankStrip'),
  };
}

describe('paintLiveStatCardsAtmosphere（ライブの横の欄）', () => {
  it('#liveStatCards が無いときは何もしない', () => {
    expect(paintLiveStatCardsAtmosphere(document, [cheer])).toBe(false);
    expect(document.querySelector('[data-atmosphere-host]')).toBeNull();
  });

  it('公式チップ行の直後に、明るい修飾の帯を1つ置く（順位表の後ろには置かない）', () => {
    const tree = liveStatCardsTree();
    expect(paintLiveStatCardsAtmosphere(document, [cheer, ask])).toBe(true);
    const host = tree.cards.querySelector('[data-atmosphere-host]');
    expect(host).toBeTruthy();
    expect(host.classList.contains(ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS)).toBe(true);
    expect(host.classList.contains('nlsb-atm')).toBe(true);
    expect(host.previousElementSibling).toBe(tree.row);
    expect(host.nextElementSibling).toBe(tree.rank);
    expect(tree.cards.contains(host)).toBe(true);
    expect(host.textContent).toContain('場の空気');
    expect(host.hidden).toBe(false);
    tree.root.remove();
  });

  it('本文が無いときは隠し、同じ内容ならカードも帯も書き直さない', () => {
    const tree = liveStatCardsTree();
    expect(paintLiveStatCardsAtmosphere(document, [])).toBe(true);
    const host = tree.cards.querySelector('[data-atmosphere-host]');
    expect(host.hidden).toBe(true);
    const commentNode = tree.comments;
    const breakdownNode = tree.breakdown;
    const commentText = commentNode.textContent;
    const breakdownText = breakdownNode.textContent;
    expect(paintLiveStatCardsAtmosphere(document, [])).toBe(false);
    expect(tree.comments).toBe(commentNode);
    expect(tree.breakdown).toBe(breakdownNode);
    expect(tree.comments.textContent).toBe(commentText);
    expect(tree.breakdown.textContent).toBe(breakdownText);
    expect(paintLiveStatCardsAtmosphere(document, [cheer, ask])).toBe(true);
    expect(host.hidden).toBe(false);
    expect(tree.comments).toBe(commentNode);
    expect(tree.breakdown).toBe(breakdownNode);
    tree.root.remove();
  });

  it('明るい修飾の CSS は足すが、会場用の暗色ルールは残す', () => {
    expect(ATMOSPHERE_COMPACT_CSS).toContain('.nlsb-atm--light');
    expect(ATMOSPHERE_COMPACT_CSS).toContain('.nl-live-stat-cards > .nlsb-atm { grid-column: 1 / -1; }');
    const venueColor = ATMOSPHERE_COMPACT_CSS.split('.nlsb-atm--light')[0];
    expect(venueColor).toContain('background: rgba(20, 29, 42, 0.72)');
    expect(venueColor).toContain('color: #ffe3a3');
  });
});


describe('computeAtmosphereTimeline', () => {
  const minute = 60 * 1000;
  /** @param {number} atMin @param {string} text @param {string} uid */
  const atVpos = (atMin, text, uid) => ({ text, userId: uid, name: uid, vposMs: atMin * minute });

  it('動画の経過位置で10分ごとに分け、笑いが跳ねた区間を山場にする', () => {
    const rows = [
      atVpos(2, '応援してます、大好き！ありがとう', 'u1'),
      atVpos(3, 'いつもありがとう、素敵です', 'u2'),
      atVpos(12, 'こんにちは、よろしくお願いします', 'u3'),
      atVpos(14, '次の曲は何ですか？', 'u4'),
      atVpos(21, 'www 笑った おもしろい', 'a'),
      atVpos(22, '草 ワロタ', 'b'),
      atVpos(23, 'www おもしろい', 'c'),
      atVpos(24, '笑った おもしろい', 'd'),
      atVpos(25, '草 ワロタ おもしろい', 'e'),
      atVpos(26, 'www 笑った', 'f'),
      atVpos(31, 'こんにちは', 'u5'),
      atVpos(42, '応援してます', 'u6'),
    ];
    const tl = computeAtmosphereTimeline(rows);
    expect(tl).not.toBeNull();
    expect(tl.axis).toBe('elapsed');
    expect(tl.buckets.length).toBeGreaterThanOrEqual(2);
    expect(tl.buckets.length).toBeLessThanOrEqual(6);
    const peak = tl.buckets[tl.peakIndex];
    expect(peak.isPeak).toBe(true);
    expect(peak.label).toBe('20:00〜30:00');
    expect(peak.count).toBe(6);
    expect(peak.dominantLabel).toBe('笑い・盛り上がり');
    expect(tl.summary).toBe('一番盛り上がった時間帯（20:00〜30:00・6件）は『笑い・盛り上がり』が中心でした。');
  });

  it('ライブの記録時刻でも、最初からの経過で同じ形の区間ラベルになる', () => {
    const t0 = Date.parse('2026-11-30T12:00:00+09:00');
    const rows = [];
    for (let i = 0; i < 8; i += 1) {
      rows.push({
        text: i >= 5 ? 'www 笑った おもしろい' : 'こんにちは、よろしくお願いします',
        userId: `u${i}`,
        name: `n${i}`,
        capturedAt: t0 + (i < 4 ? i * 60_000 : (25 + i) * 60_000),
      });
    }
    const tl = computeAtmosphereTimeline(rows);
    expect(tl).not.toBeNull();
    expect(tl.axis).toBe('absolute');
    expect(tl.labelMode).toBe('elapsedFromStart');
    expect(tl.buckets.some((b) => b.isPeak)).toBe(true);
    expect(tl.summary).toMatch(/一番盛り上がった時間帯（/);
  });

  it('ニコ生の vpos(1/100秒)を経過時間として読む', () => {
    const rows = [2, 3, 14, 21, 22, 23, 24, 35].map((min, i) => ({
      text: min >= 21 && min <= 24 ? 'www 笑った おもしろい' : 'こんにちは、よろしくお願いします',
      userId: `u${i}`,
      name: `n${i}`,
      vpos: min * 60 * 100, // 1/100 秒
    }));
    const tl = computeAtmosphereTimeline(rows);
    expect(tl).not.toBeNull();
    expect(tl.axis).toBe('elapsed');
    expect(tl.buckets[tl.peakIndex].label).toBe('20:00〜30:00');
  });

  it('投稿時刻が何日にもまたがるときは日付の区間になり、落ちない', () => {
    const rows = [
      { text: '応援してます、大好き！ありがとう', userId: 'a', postedAt: '2013-02-17T21:00:00+09:00' },
      { text: 'こんにちは、よろしくお願いします', userId: 'b', postedAt: '2013-03-01T10:00:00+09:00' },
      { text: 'www 笑った おもしろい', userId: 'c', postedAt: '2013-04-10T12:00:00+09:00' },
      { text: 'www おもしろい', userId: 'd', postedAt: '2013-04-11T12:00:00+09:00' },
      { text: '草 ワロタ', userId: 'e', postedAt: '2013-04-12T12:00:00+09:00' },
      { text: '次の曲は何ですか？', userId: 'f', postedAt: '2013-06-01T09:00:00+09:00' },
    ];
    const tl = computeAtmosphereTimeline(rows);
    expect(tl).not.toBeNull();
    expect(tl.labelMode).toBe('calendar');
    expect(tl.buckets.length).toBeGreaterThanOrEqual(2);
    expect(tl.summary).toMatch(/一番盛り上がった時間帯/);
  });

  it('時刻が無い・少ない・幅が狭いときは静かに省略する', () => {
    expect(computeAtmosphereTimeline([cheer, ask, fun, daily, cheer, ask])).toBeNull();
    expect(computeAtmosphereTimeline([])).toBeNull();
    const t0 = Date.parse('2026-11-30T12:00:00+09:00');
    const tight = Array.from({ length: 8 }, (_, i) => ({
      text: 'こんにちは、よろしくお願いします',
      userId: `u${i}`,
      capturedAt: t0 + i * 1000,
    }));
    expect(computeAtmosphereTimeline(tight)).toBeNull();
    const few = [
      { text: 'こんにちは', userId: 'a', capturedAt: t0 },
      { text: 'こんにちは', userId: 'b', capturedAt: t0 + 20 * 60 * 1000 },
    ];
    expect(computeAtmosphereTimeline(few)).toBeNull();
  });
});

describe('atmosphere timeline in report html', () => {
  it('レポートの章に山場つきの時間帯図を足し、本文は埋め込まない。足りないときは図を出さない', () => {
    const rows = [2, 12, 21, 22, 23, 24, 25, 26, 42].map((min, i) => ({
      text: min >= 21 && min <= 26 ? 'www 笑った おもしろい' : 'こんにちは、よろしくお願いします',
      userId: `u${i}`,
      name: `n${i}`,
      vposMs: min * 60 * 1000,
    }));
    const html = sectionAtmosphereBalanceHtml(rows);
    expect(html).toContain(ATMOSPHERE_TIMELINE_HEADING);
    expect(html).toContain('data-atmosphere-timeline="1"');
    expect(html).toContain('is-peak');
    expect(html).toContain('20:00〜30:00');
    expect(html).toContain('一番盛り上がった時間帯');
    expect(html).toContain('笑い・盛り上がり');
    expect(html).not.toContain('www 笑った おもしろい');
    const plain = sectionAtmosphereBalanceHtml([cheer, ask, fun, daily, cheer, ask]);
    expect(plain).toContain('場の空気バランス');
    expect(plain).not.toContain('data-atmosphere-timeline');
    expect(plain).not.toContain(ATMOSPHERE_TIMELINE_HEADING);
  });
});

describe('レーンの鏡のメモリ上のセル(entry.userId)も人として数える', () => {
  it('横の欄の帯(publishLaneMirror の buckets)と会場の帯(保存した鏡)が同じ読みになる', () => {
    const mem = { link: [
      { title: '@エネ（UCa）', meta: { nameLine: '@エネ' }, entry: { userId: 'UCaaaaaaaaaaaaaaaaaaaaaa' }, recentTexts: ['こんにちは', 'すごい', 'いいね'] },
      { title: '@ラス（UCb）', meta: { nameLine: '@ラス' }, entry: { userId: 'UCbbbbbbbbbbbbbbbbbbbbbb' }, recentTexts: ['なるほど', 'へえ'] },
    ] };
    const ser = { link: [
      { title: '@エネ（UCa）', nameLine: '@エネ', userId: 'UCaaaaaaaaaaaaaaaaaaaaaa', recentTexts: ['こんにちは', 'すごい', 'いいね'] },
      { title: '@ラス（UCb）', nameLine: '@ラス', userId: 'UCbbbbbbbbbbbbbbbbbbbbbb', recentTexts: ['なるほど', 'へえ'] },
    ] };
    const a = computeAtmosphereBalance(mem, {});
    const b = computeAtmosphereBalance(ser, {});
    expect(atmosphereSummaryLine(a)).toBe(atmosphereSummaryLine(b));
    expect(atmosphereSummaryLine(a)).not.toContain('匿名 100%');
  });
});


describe('話題が先・判決の言葉・共有時の隠匿', () => {
  it('コンパクトは話題を先に出し、場の空気は判決（広く参加中は下の行）', () => {
    const rows = [
      { text: '歌うまい', userId: 'a', name: '花子' },
      { text: '歌うまい', userId: 'b', name: '太郎' },
      { text: '懐かしい', userId: 'c', name: '次郎' },
      { text: '懐かしい', userId: 'd', name: '三郎' },
      { text: 'ありがとう好き', userId: 'e', name: '四郎' },
      { text: '最高だね', userId: 'f', name: '五郎' },
    ];
    const html = atmosphereCompactInnerHtml(rows);
    const topicAt = html.indexOf('いまの話題');
    const airAt = html.indexOf('場の空気');
    expect(topicAt).toBeGreaterThanOrEqual(0);
    expect(airAt).toBeGreaterThan(topicAt);
    expect(html).toContain('落ち着いている');
    expect(html).toContain('広く参加中');
    expect(html.indexOf('落ち着いている')).toBeLessThan(html.indexOf('広く参加中'));
    expect(html).toContain('nlsb-atm__sum');
    expect(html).not.toContain('きつい声あり');
    expect(html).not.toContain('暖色が多い');
  });

  it('レポートは話題・5本の気持ち・キーワード棒を含み、共有では話題の語を隠す', () => {
    const rows = [
      { text: '歌うまい', userId: 'a', name: '花子' },
      { text: '歌うまい', userId: 'b', name: '太郎' },
      { text: '懐かしい', userId: 'c', name: '次郎' },
      { text: '懐かしい', userId: 'd', name: '三郎' },
    ];
    const html = sectionAtmosphereBalanceHtml(rows);
    expect(html).toContain('いまの話題');
    expect(html).toContain('data-emotion-bars="1"');
    expect(html).toContain('data-keyword-bars="1"');
    expect(html).toContain('気持ち（コメント件数）');
    expect(html).toContain('キーワード（その言葉を含むコメント件数）');
    expect(html).toContain(emotionColorOf('harsh').color);
    const masked = sectionAtmosphereBalanceHtml(rows, { maskShare: true });
    expect(masked).toContain('data-topics-masked="1"');
    expect(masked).not.toContain('歌うまい');
    expect(masked).not.toContain('懐かしい');
  });

  it('帯のきつい色は吹き出しの代表色と同じ', () => {
    expect(ATMOSPHERE_BANDS.harsh.color).toBe(emotionColorOf('harsh').color);
  });

  it('formatAtmosphereVoiceLine が話題と空気を口コミ風の1行にまとめ、コメント本文は出さない', () => {
    expect(formatAtmosphereVoiceLine(null, null)).toBe('まだコメントなし');
    const bal = computeAtmosphereBalance([cheer, fun, cheer, fun]);
    const lineReady = formatAtmosphereVoiceLine(
      { ...bal, spreadLabel: '盛り上がり中', moodLabel: '前向きが多め' },
      { status: 'ready', topics: [{ word: '新曲' }, { word: 'ギター' }] },
    );
    expect(lineReady).toBe('「新曲」「ギター」で盛り上がり中 — 前向きが多め');
    const lineAsk = formatAtmosphereVoiceLine(
      { ...bal, spreadLabel: '質問が多め', moodLabel: '質問が多め' },
      { status: 'ready', topics: [{ word: 'マイク' }, { word: '設定' }] },
    );
    expect(lineAsk).toContain('「マイク」「設定」まわりの質問が多め');
    const lineNoTopic = formatAtmosphereVoiceLine(
      { ...bal, total: 5, spreadLabel: '広く参加中', moodLabel: '落ち着いている' },
      { status: 'few', topics: [] },
    );
    expect(lineNoTopic).toBe('広く参加中 — 落ち着いている');
  });

  it('atmosphereCompactInnerHtml(slim:true) と paintAtmosphereHost(slim:true) は1行スリム帯を描き、通常モードを壊さない', () => {
    const rows = [
      { text: '新曲のギターすごい！', userId: 'u1', name: 'A' },
      { text: '新曲ありがとう、ギター最高', userId: 'u2', name: 'B' },
      { text: '新曲すごくいい！', userId: 'u3', name: 'C' },
      { text: 'ギターの音好き', userId: 'u4', name: 'D' },
    ];
    const slimHtml = atmosphereCompactInnerHtml(rows, { slim: true, theme: 'dark' });
    expect(slimHtml).toContain('nlsb-atm-slim__tag');
    expect(slimHtml).toContain('nlsb-atm-slim__voice');
    expect(slimHtml).toContain('nlsb-atm__bar');
    expect(slimHtml).not.toContain('nlsb-atm__sum');

    const host = document.createElement('div');
    host.className = 'nlsb-atm';
    expect(paintAtmosphereHost(host, rows, { slim: true, theme: 'dark' })).toBe(true);
    expect(host.classList.contains('nlsb-atm--slim')).toBe(true);
    expect(paintAtmosphereHost(host, rows, { slim: true, theme: 'dark' })).toBe(false);
  });
});
