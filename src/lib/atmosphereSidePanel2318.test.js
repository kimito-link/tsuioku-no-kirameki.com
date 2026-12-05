import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ATMOSPHERE_LIVE_TEXT_CAP,
  liveAtmosphereSnapshotFrom,
  atmosphereSnapshotOf,
  atmosphereSummaryLine,
  computeAtmosphereBalance,
  precomputedAtmosphereIn,
  recentAtmosphereRows,
} from './atmosphereBalance.js';
import { ATMOSPHERE_COMPACT_CSS } from './atmosphereBalanceRender.js';

/** 記録したコメント(古い→新しい)。名前ありの3人が多く書き、匿名が混ざる。 */
function recorded(n) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const named = i % 3 !== 0;
    rows.push({
      commentNo: String(i + 1),
      text: i % 5 === 0 ? 'がんばれ！' : (i % 7 === 0 ? 'www' : `こんにちは ${i}`),
      userId: named ? `u${i % 4}` : `a:anon${i}`,
      nickname: named ? `なまえ${i % 4}` : '',
    });
  }
  return rows;
}

describe('v0.1.2318 場の空気: 記録したコメントから数え、横の欄と会場をそろえる', () => {
  it('記録の最後の ATMOSPHERE_LIVE_TEXT_CAP 件だけを使う', () => {
    const rows = recentAtmosphereRows(recorded(1200));
    expect(rows.length).toBe(ATMOSPHERE_LIVE_TEXT_CAP);
    expect(rows[rows.length - 1].text).toContain('1199');
    expect(rows[0]).toEqual(expect.objectContaining({ userId: expect.any(String), name: expect.any(String) }));
  });

  it('アイコン列の数人分ではないので「1人あたり 1件・匿名 100%」にならない', () => {
    const bal = computeAtmosphereBalance(recentAtmosphereRows(recorded(300)), { includeHint: false });
    const line = atmosphereSummaryLine(bal);
    expect(line).not.toContain('匿名 100%');
    expect(bal.perPersonAvg).toBeGreaterThan(1);
    expect(bal.top3Share).toBeGreaterThan(0);
  });

  it('鏡に載せた結果から会場が描く数字は、横の欄が計算した数字と同じ', () => {
    const bal = computeAtmosphereBalance(recentAtmosphereRows(recorded(420)), { includeHint: false });
    const snap = atmosphereSnapshotOf(bal, { liveId: 'LV1' });
    expect(snap).toBeTruthy();
    expect(JSON.stringify(snap)).not.toMatch(/こんにちは|がんばれ/); // 本文は鏡に載せない
    expect(snap).not.toHaveProperty('atMs'); // 時刻が入ると「同じ内容なら書かない」が効かない
    const laneMirror = { liveId: 'lv1', link: [{ userId: 'a:x', recentTexts: ['x'] }], atmosphere: snap };
    // 会場は [鏡, 動画の板] の形で渡す
    const venue = computeAtmosphereBalance([JSON.parse(JSON.stringify(laneMirror)), null], { includeHint: false });
    expect(atmosphereSummaryLine(venue)).toBe(atmosphereSummaryLine(bal));
    expect(venue.sig).toBe(bal.sig);
    expect(venue.bands.map((b) => b.count)).toEqual(bal.bands.map((b) => b.count));
  });

  it('別の配信の記録からは作らない', () => {
    const state = { liveId: 'lv1', storageRowsForCurrentLive: recorded(30) };
    expect(liveAtmosphereSnapshotFrom(state, 'LV1')).toBeTruthy();
    expect(liveAtmosphereSnapshotFrom(state, 'lv2')).toBeNull();
    expect(liveAtmosphereSnapshotFrom({ liveId: 'lv1', storageRowsForCurrentLive: [] }, 'lv1')).toBeNull();
  });

  it('壊れた・別版の結果は使わず、これまでどおりセルから数える', () => {
    expect(precomputedAtmosphereIn({ atmosphere: { v: 99, total: 5, classified: 5, bands: [] } })).toBeNull();
    expect(precomputedAtmosphereIn({ atmosphere: { v: 1, total: 0, classified: 0, bands: [] } })).toBeNull();
    expect(precomputedAtmosphereIn(null)).toBeNull();
    expect(atmosphereSnapshotOf(computeAtmosphereBalance([]))).toBeNull();
  });

  it('横の欄の帯は会場用の order: 11 を打ち消す(数字のすぐ下に出る)', () => {
    expect(ATMOSPHERE_COMPACT_CSS).toMatch(/\.nlsb-atm\.nlsb-atm--light[^{]*\{\s*order:\s*0;/);
    expect(ATMOSPHERE_COMPACT_CSS).toMatch(/\.nlsb-atm \{[^}]*order: 11;/); // 会場はそのまま
  });

  it('popup-entry: 帯は記録から作った結果を鏡にも載せる(画面で分けない=atmosphereEverySurface.test.js)', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    const calls = src.split('\n').filter((l) => l.includes('paintLiveStatCardsAtmosphere(document'));
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const l of calls) expect(l).not.toContain('INLINE_SIDE_PANEL');
  });

  it('レーンの鏡は渡された場の空気をそのまま載せる', async () => {
    const { buildLaneMirrorSnapshot } = await import('./laneMirror.js');
    const atm = atmosphereSnapshotOf(computeAtmosphereBalance(recentAtmosphereRows(recorded(50))), { liveId: 'lv9' });
    const snap = buildLaneMirrorSnapshot({ liveId: 'lv9', buckets: {} }, { nowMs: 1, atmosphere: atm });
    expect(snap.atmosphere).toEqual(atm);
    expect(buildLaneMirrorSnapshot({ liveId: 'lv9', buckets: {} }, { nowMs: 1 })).not.toHaveProperty('atmosphere');
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('try { paintLiveStatCardsAtmosphere(document, atmSnap');
    expect(src).toContain('cap: laneMirrorCapFromBuckets(input?.buckets), atmosphere: atmSnap');
    expect(src).toContain('liveAtmosphereSnapshotFrom(STORY_SOURCE_STATE, input && input.liveId)');
  });
});
