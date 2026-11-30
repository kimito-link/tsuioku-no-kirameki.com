/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import {
  ATMOSPHERE_PRIVACY_NOTE,
  atmosphereSummaryLine,
  computeAtmosphereBalance,
  normalizeAtmosphereComments,
} from './atmosphereBalance.js';
import {
  ATMOSPHERE_SECTION_ID,
  atmosphereCompactInnerHtml,
  paintAtmosphereHost,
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
