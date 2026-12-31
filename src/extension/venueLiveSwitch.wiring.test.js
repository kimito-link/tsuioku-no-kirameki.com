// 2026-12-31: Instagram の会場に、直前に見た投稿の話題(boxes・away・throw)が残っていた。
//   席の集計が移動に先に気づくと席だけ替わり、鏡(話題・場の空気)と数字を捨てる switchVenueLive が二度と呼ばれなかった。
//   どちらが先かは間合いで決まり、画面の試験(tests/e2e/instagram-venue-move.spec.js)では毎回は出ないため、順番をここで守る。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./venueBar.js', import.meta.url), 'utf8');
const between = (/** @type {string} */ from, /** @type {string} */ to) => {
  const start = src.indexOf(from);
  expect(start).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf(to, start));
};

describe('ページの中で別の配信・投稿へ移ったとき', () => {
  it('席の集計が先に気づいても、鏡と数字ごと切り替える', () => {
    const head = between('const aggregateParticipants = async () => {', 'aggregateInFlight = true;');
    expect(head).toContain('if (activeLiveId && activeLiveId !== liveId) { switchVenueLive(liveId); return; }');
  });

  it('切り替えは、話題と場の空気の元になる鏡を捨てる', () => {
    const body = between('const switchVenueLive = (liveId, restart = true) => {', '\n  };');
    for (const line of ['laneMirrorSnap = null;', 'if (speechLiveId !== liveId) pickupRing = [];', 'statCardsSelfSnap = null;', 'panelSummarySnap = null;']) expect(body).toContain(line);
  });

  it('前の投稿の集計が走っているときは、終わるのを待って今の投稿を集計する', () => {
    const head = between('const aggregateParticipants = async () => {', 'let _aggregateDone');
    expect(head).toContain('aggregatingLiveId !== liveIdFromPathname()');
    expect(head).toContain('aggregateInFlight = true; aggregatingLiveId = liveId;');
  });

  it('閉じているあいだに移ったら、取り直しを始める前に切り替える(定期の集計を二重に始めない)', () => {
    const start = between('const startAggregation = () => {', 'const _catchUpLiveId');
    expect(start).toContain('switchVenueLive(openedLiveId, false);');
  });

  it('読んでいるあいだに移ったら、前の投稿の鏡を採らない', () => {
    const catchUp = between('const _catchUpLiveId = _pageLiveId();', 'laneMirrorSnap = snap;');
    expect(catchUp).toContain('if (_pageLiveId() !== _catchUpLiveId) return;');
  });
});
