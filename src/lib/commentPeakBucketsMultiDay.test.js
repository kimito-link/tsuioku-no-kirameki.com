import { afterAll, describe, expect, it } from 'vitest';
import { buildOperatorReportModel, commentPeakBuckets } from './marketingOperatorReport.js';
import { renderOperatorReportHtml } from './marketingOperatorReportHtml.js';

/**
 * 24時間を超える配信(耐久配信・年越し配信)の「コメントが集まった時間」。
 * 山の名前が時刻だけだと、1日目の 21:00 と2日目の 21:00 が同じ名前になり、
 * 「いちばん多いのは 21:00ごろ… 次は 20:59ごろ」のように、どの日の話か読めなかった。
 * 24時間を超えるときだけ日付を付ける(「12/31 21:00」)。24時間に収まる配信は今までどおり時刻だけ。
 */
const H = 3_600_000;
const START = Date.parse('2026-12-31T21:00:00+09:00');
const PREV_TZ = process.env.TZ;

afterAll(() => {
  if (PREV_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = PREV_TZ;
});

/** 12/31 21時から48時間。両日とも 21〜24時に山がある。 */
function endurance48h() {
  const rows = [];
  let n = 0;
  for (let t = START; t < START + 48 * H; t += 60_000) {
    const h = Math.floor((t - START) / H);
    const per = h % 24 < 3 ? (h < 24 ? 8 : 6) : 1;
    for (let k = 0; k < per; k += 1) {
      rows.push({ liveId: 'lv351735139', text: 'わこつ', userId: String(100000 + (n % 50)), nickname: `v${n % 50}`, capturedAt: t + k * 1000 });
      n += 1;
    }
  }
  return rows;
}

describe.each(['UTC', 'Asia/Tokyo'])('24時間を超える配信の山の名前 (TZ=%s)', (tz) => {
  it('山の名前が重ならず、日付が付く', () => {
    process.env.TZ = tz;
    const buckets = commentPeakBuckets(endurance48h());
    const labels = buckets.map((b) => b.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels[0]).toBe('12/31 21:00');
    expect(labels[labels.length - 1].startsWith('1/2 ')).toBe(true);
  });

  it('レポートの文とグラフで、いちばん多い山と次の山の日が分かる', () => {
    process.env.TZ = tz;
    const model = buildOperatorReportModel({ liveId: 'lv351735139', platformId: 'niconico', contentKind: 'live', comments: endurance48h() });
    const sec = model.sections.find((s) => s.key === 'peaks');
    expect(sec?.data.note).toContain('いちばん多いのは 12/31 21:00ごろ');
    expect(sec?.data.note).toContain('次は 1/1 ');
    const html = renderOperatorReportHtml(model);
    // グラフの柱の名前は日付と時刻の2段(隣の柱と重ねない)
    expect(html).toContain('<span>12/31<br>21:00</span>');
    expect(html).toContain('<span>1/1<br>20:59</span>');
  });

  it('24時間に収まる配信(日をまたいでも)は今までどおり時刻だけ', () => {
    process.env.TZ = tz;
    const s = Date.parse('2026-12-31T23:30:00+09:00');
    const rows = Array.from({ length: 120 }, (_, i) => ({ capturedAt: s + i * 60_000 }));
    const labels = commentPeakBuckets(rows).map((b) => b.label);
    expect(labels[0]).toBe('23:30');
    expect(labels.every((l) => !l.includes('/'))).toBe(true);
  });
});
