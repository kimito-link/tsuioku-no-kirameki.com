/** @vitest-environment happy-dom */
/**
 * 横の欄の「記録の開始」チップに、今日(日本時間)でない日には月日を付ける。
 *   24時間を超える配信(年越しの耐久・YouTube の24時間配信)で、きのう 20:00 に記録を始めた配信を
 *   きょう 21:00 に見ると「20:00〜」だけで、1時間前からの数に読めていた。
 *   ほかの日は「12/30 20:00〜」。チップは5列の細い枠なので年は付けない(説明の「12月30日 20:00 に…」と同じく月日まで)。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { panelExtraChips, tallySupportItems } from './platformMetrics.js';
import { applyPlatformMetricChrome } from './platformMetricChrome.js';

const at = (/** @type {string} */ iso) => Date.parse(iso);
/** @param {number} recordedAt @param {string} [platform] @param {number} [nowMs] */
const sinceChip = (recordedAt, platform = 'twitch', nowMs) =>
  panelExtraChips(platform, { support: tallySupportItems([{ kind: 'text', recordedAt }]) }, nowMs).find((c) => c.key === 'countSince');

describe('記録の開始: 今日でない日には月日を付ける', () => {
  it('同じ日(日本時間)なら今までどおり時刻だけ', () => {
    expect(sinceChip(at('2026-12-31T20:00:00+09:00'), 'twitch', at('2026-12-31T23:59:59+09:00')).text).toBe('20:00〜');
    expect(sinceChip(at('2027-01-01T00:00:00+09:00'), 'youtube', at('2027-01-01T00:00:01+09:00')).text).toBe('0:00〜');
  });

  it('きのう始めた記録は月日も付ける(24時間を超える配信)', () => {
    expect(sinceChip(at('2026-12-30T20:00:00+09:00'), 'youtube', at('2026-12-31T21:00:00+09:00')).text).toBe('12/30 20:00〜');
    expect(sinceChip(at('2026-12-30T20:05:00+09:00'), 'kick', at('2026-12-31T21:00:00+09:00')).text).toBe('12/30 20:05〜');
  });

  it('大みそかに始めた記録を元日に見ると「12/31 23:59〜」(年をまたいでも月日)', () => {
    expect(sinceChip(at('2026-12-31T23:59:59+09:00'), 'tiktok', at('2027-01-01T00:00:01+09:00')).text).toBe('12/31 23:59〜');
  });

  it('日の変わり目は日本時間で数える(PC の時間帯が UTC・ロサンゼルスでも同じ)', () => {
    const tz = process.env.TZ;
    try {
      for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
        process.env.TZ = zone;
        // 日本時間 1/1 08:59 と 09:01 は同じ日(UTC では 12/31 と 1/1 に分かれる)
        expect(sinceChip(at('2027-01-01T08:59:00+09:00'), 'twitch', at('2027-01-01T09:01:00+09:00')).text).toBe('8:59〜');
        // 日本時間 12/31 23:30 と 1/1 0:30 は別の日(ロサンゼルスでは同じ 12/31)
        expect(sinceChip(at('2026-12-31T23:30:00+09:00'), 'twitch', at('2027-01-01T00:30:00+09:00')).text).toBe('12/31 23:30〜');
      }
    } finally {
      process.env.TZ = tz;
    }
  });

  it('説明(title)は今までどおり', () => {
    const chip = sinceChip(at('2026-12-30T20:00:00+09:00'), 'twitch', at('2026-12-31T21:00:00+09:00'));
    expect(chip.title).toBe('12月30日 20:00 にこのPCで記録を始めました。横の数字はこの時刻から後に来た分です。それより前の分は、Twitch が過去の分を出していないため数えられません。');
  });

  it('今を渡さない呼び出し(会場・マーケ分析)は今までどおり時刻だけ', () => {
    expect(sinceChip(at('2026-12-30T20:00:00+09:00'), 'twitch').text).toBe('20:00〜');
  });
});

describe('横の欄(本物の applyPlatformMetricChrome)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function mountRow() {
    document.body.innerHTML = `
      <div id="liveStatCards">
        <div class="nl-official-nico-stats__row" aria-label="公式視聴統計の一覧">
          <div class="nl-official-nico-stats__chip"><span class="nl-official-nico-stats__label">経過</span><span id="officialStatNicoStreamAge">15分</span></div>
        </div>
      </div>`;
    return document;
  }

  /** @param {number} recordedAt @param {number} now */
  function shownSince(recordedAt, now) {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const root = mountRow();
    const support = tallySupportItems([{ kind: 'text', recordedAt }]);
    applyPlatformMetricChrome(root, { platform: 'twitch', facts: { support } });
    const chip = root.querySelector('[data-nl-metric="countSince"]');
    return chip ? String(chip.querySelector('.nl-official-nico-stats__val')?.textContent || '') : null;
  }

  it('きのう始めた記録は「12/30 20:00〜」、きょうなら「20:00〜」', () => {
    expect(shownSince(at('2026-12-30T20:00:00+09:00'), at('2026-12-31T21:00:00+09:00'))).toBe('12/30 20:00〜');
    expect(shownSince(at('2026-12-31T20:00:00+09:00'), at('2026-12-31T21:00:00+09:00'))).toBe('20:00〜');
  });

  it('元日 0:00:01 に、大みそか 23:59:59 から始めた記録を見ると月日が付く', () => {
    expect(shownSince(at('2026-12-31T23:59:59+09:00'), at('2027-01-01T00:00:01+09:00'))).toBe('12/31 23:59〜');
  });
});
