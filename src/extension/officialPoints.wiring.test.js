import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ rel) => readFileSync(path.join(here, rel), 'utf8');

// 公式の広告pt・ギフトpt を出す画面は、どれも resolveOfficialPoints.js の1つの決まり(watch の値>0 → NDGR → 未取得)を通す。
describe('公式の広告pt・ギフトpt の配線', () => {
  it('content は視聴スナップショットに watch(番組統計メニュー)の値を相乗りさせる(状態ページ・会場・マーケ・タイムシフトが読む)', () => {
    const src = read('content-entry.js');
    expect(src).toContain('...watchProgramPointsSnapshotFields(lastOfficialEventDomBundle?.programStats)');
  });

  it('横の欄: 帯は独自の「> 0」判定を持たず、watch の値を相乗りさせて digest(正本)に決めさせる', () => {
    const src = read('popup-entry.js');
    expect(src).not.toMatch(/ps\.(adPoints|giftPoints) > 0/);
    expect(src).toContain('...watchProgramPointsSnapshotFields(ps)');
    // 公式ギフト・イベントのカードも watch→NDGR を自前の pickNum で決めない
    expect(src).not.toMatch(/pickNum\(programStats\?\.(adPoints|giftPoints)/);
    // 広告ランキング・ギフトのレーンは正本の関数
    expect((src.match(/resolveSnapshotOfficialPoints\(snap, (ps|bundle\?\.programStats)\)/g) || []).length).toBeGreaterThanOrEqual(4);
  });

  it('状態ページの配信ごとの行は保存した視聴スナップショットから正本の関数で決める', () => {
    const src = read('status-entry.js');
    expect(src).toContain('resolveSnapshotOfficialPoints(snap, s)');
  });

  it('マーケの書き出しは視聴スナップショットを渡し、総合サマリ・ギフトの勢い・推定の支出が同じ値を使う', () => {
    expect(read('marketing-export-entry.js')).toMatch(/officialPointsSnapshot: snapshot/);
    const lib = read('../lib/marketingChartsHtml.js');
    expect(lib).toContain('resolveSnapshotOfficialPoints(opts.officialPointsSnapshot, opts.officialEventDomBundle?.programStats)');
    expect(lib).not.toMatch(/positiveMarketingNumber\((opts\.officialEventDomBundle\?\.)?programStats\??\.giftPoints\)/);
    expect(read('../lib/giftMomentumAnalytics.js')).toContain('resolveSnapshotOfficialPoints(input?.officialPointsSnapshot, input?.programStats)');
  });

  it('タイムシフトの欄は NDGR だけでなく正本の関数で決める', () => {
    expect(read('../lib/niconico/nicoTimeshift.js')).toContain('resolveSnapshotOfficialPoints(snap)');
  });
});
