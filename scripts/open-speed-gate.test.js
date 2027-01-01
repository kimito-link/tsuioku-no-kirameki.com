// 会場と横の欄が、サービスごとに良い版より遅くなったら止める(2026-12-31「退化させるなという約束」)。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { judgeOpenSpeed, medianOpenMs, slowestOpenMs } from './open-speed-gate.mjs';

const same = (venueOpenMs, popOpenMs) => ({ ニコ生: { venueOpenMs, popOpenMs }, Instagram: { venueOpenMs, popOpenMs } });

describe('会場と横の欄の開く速さ', () => {
  it('良い版と同じくらいなら通る', () => {
    expect(judgeOpenSpeed(same(420, 700), same(400, 650))).toEqual([]);
  });
  it('1つのサービスの1つの画面だけ遅くなっても、どこかを名指しして止める', () => {
    const now = same(400, 650);
    now.Instagram.popOpenMs = 1600;
    expect(judgeOpenSpeed(now, same(400, 650))).toEqual(['Instagram の横の欄: 650ms → 1600ms']);
  });
  it('良い版も遅いときは、待てる時間を超えたら止める', () => {
    expect(judgeOpenSpeed(same(400, 5200), same(400, 5000))).toEqual(['ニコ生 の横の欄: 5000ms → 5200ms', 'Instagram の横の欄: 5000ms → 5200ms']);
  });
  it('開かなかった・測れなかったときは合格にしない', () => {
    const now = same(400, 650);
    now.ニコ生.venueOpenMs = null;
    expect(judgeOpenSpeed(now, same(400, 650))).toEqual(['ニコ生 の会場: 開かない']);
    expect(judgeOpenSpeed({}, same(400, 650))).toHaveLength(4);
  });
  it('良い版で測れなくても、今の版が待てる時間に開けば通る', () => {
    expect(judgeOpenSpeed(same(400, 650), {})).toEqual([]);
  });
  it('回数の真ん中を使う。半分より多く開かなければ、開かないと数える', () => {
    expect(medianOpenMs([same(400, 600), same(900, 650), same(410, 700)])).toEqual(same(410, 650));
    expect(medianOpenMs([same(400, 600), same(null, 650), same(410, 700)]).ニコ生).toEqual({ venueOpenMs: 410, popOpenMs: 650 });
    expect(medianOpenMs([same(null, 600), same(null, 650), same(410, 700)]).ニコ生).toEqual({ venueOpenMs: null, popOpenMs: 650 });
  });
  it('記録に残す数は、一番遅いサービスの値。測れないものが有れば未測定', () => {
    const rows = same(400, 650);
    rows.Instagram.venueOpenMs = 480;
    expect(slowestOpenMs(rows)).toEqual({ venueOpenMs: 480, popOpenMs: 650 });
    rows.ニコ生.popOpenMs = null;
    expect(slowestOpenMs(rows).popOpenMs).toBeNull();
    expect(slowestOpenMs({})).toEqual({ venueOpenMs: null, popOpenMs: null });
  });
});

it('マージの必須の検査(e2e)が、この検査の赤で止まる', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8').replace(/\r/g, '');
  const job = (/** @type {string} */ name) => ci.split(`\n  ${name}:\n`)[1].split(/\n {2}[a-z][\w-]*:\n/)[0];
  expect(job('open-speed')).toContain('scripts/open-speed-gate.mjs --base');
  expect(job('open-speed')).not.toContain('continue-on-error');
  expect(job('e2e')).toMatch(/needs: \[[^\]]*open-speed[^\]]*\]/);
  expect(job('e2e')).toContain('needs.open-speed.result');
});
