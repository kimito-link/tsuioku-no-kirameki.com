import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  YT_VOICE_ASSIGN_CAP,
  YT_VOICE_SEEN_STEP_MS,
  ytHashVoice,
  createYtVoiceAssignLru,
  ytVoiceLruResolve,
  ytVoiceLruHasWrites,
  ytVoiceLruTakeWrites,
  ytVoiceLruRestoreWrites,
  ytVoiceLruSize,
} from './ytVoiceAssignLru.js';
import { YT_DEFAULT_STYLE_IDS } from './ytVoiceQueue.js';

const STYLES = Array.from(YT_DEFAULT_STYLE_IDS);
const HOUR = 3600 * 1000;

describe('ytHashVoice(保存なしで決まる声)', () => {
  it('既定で覚える人数は数千人(1人 100 バイト前後)', () => {
    expect(YT_VOICE_ASSIGN_CAP).toBeGreaterThanOrEqual(1000);
    expect(YT_VOICE_ASSIGN_CAP).toBeLessThanOrEqual(10000);
  });
  it('同じ人・同じ声の候補なら、何度でも同じ声', () => {
    const a = ytHashVoice('yt:UCabc', STYLES);
    const b = ytHashVoice('yt:UCabc', STYLES.slice());
    expect(a).toEqual(b);
  });
  it('声の候補の中からしか選ばない', () => {
    for (let i = 0; i < 500; i++) {
      expect([5, 7, 9]).toContain(ytHashVoice(`yt:U${i}`, [5, 7, 9]).styleId);
    }
  });
  it('2.6万人を26声に配ると、どの声も平均の ±20% に収まる', () => {
    /** @type {Map<number, number>} */
    const count = new Map();
    const n = 26000;
    for (let i = 0; i < n; i++) {
      const s = ytHashVoice(`yt:UC${i.toString(36)}x${i * 7919}`, STYLES).styleId;
      count.set(s, (count.get(s) || 0) + 1);
    }
    expect(count.size).toBe(STYLES.length);
    const avg = n / STYLES.length;
    for (const c of count.values()) {
      expect(c).toBeGreaterThan(avg * 0.8);
      expect(c).toBeLessThan(avg * 1.2);
    }
  });
});

describe('ytVoiceLruResolve(最近の人だけ覚える)', () => {
  it('新しい人はハッシュの声で、覚えて書き出し待ちに入る', () => {
    const st = createYtVoiceAssignLru({});
    const v = ytVoiceLruResolve(st, 'UCnew', STYLES, 1000);
    expect(v.userKey).toBe('yt:UCnew');
    expect(v.added).toBe(true);
    expect(v.styleId).toBe(ytHashVoice('yt:UCnew', STYLES).styleId);
    const w = ytVoiceLruTakeWrites(st);
    expect(Object.keys(w.put)).toEqual(['yt:UCnew']);
    expect(w.put['yt:UCnew']).toMatchObject({ styleId: v.styleId, seenAt: 1000 });
    expect(ytVoiceLruHasWrites(st)).toBe(false);
  });

  it('保存済みの声は、今のハッシュと違っても勝つ(声の候補が変わっても同じ人は同じ声)', () => {
    const st = createYtVoiceAssignLru({ 'yt:UCold': { styleId: 999, pitchOffset: 0.03, speedOffset: 0.05 } });
    const v = ytVoiceLruResolve(st, 'UCold', STYLES, 1000);
    expect(v).toMatchObject({ styleId: 999, pitchOffset: 0.03, speedOffset: 0.05, added: false });
  });

  it('過去分(remember: false)は声だけ決め、いま話している人を押し出さない', () => {
    const st = createYtVoiceAssignLru({ 'yt:UCold': { styleId: 999, pitchOffset: 0, speedOffset: 0 } }, { cap: 2 });
    ytVoiceLruResolve(st, 'UCnow', STYLES, 1000);
    ytVoiceLruTakeWrites(st);
    for (let i = 0; i < 100; i++) {
      const v = ytVoiceLruResolve(st, `P${i}`, STYLES, 2000 + i, { remember: false });
      expect(v.styleId).toBe(ytHashVoice(`yt:P${i}`, STYLES).styleId);
    }
    expect(ytVoiceLruResolve(st, 'UCold', STYLES, 3000, { remember: false }).styleId).toBe(999);
    expect([...st.map.keys()]).toEqual(['yt:UCold', 'yt:UCnow']);
    expect(ytVoiceLruHasWrites(st)).toBe(false);
  });

  it('同じ人のコメントが続いても、6時間に1回しか書き出さない', () => {
    const st = createYtVoiceAssignLru({});
    const t0 = 1_800_000_000_000;
    ytVoiceLruResolve(st, 'UCa', STYLES, t0);
    ytVoiceLruTakeWrites(st);
    for (let t = 1; t < 50; t++) ytVoiceLruResolve(st, 'UCa', STYLES, t0 + t * 60 * 1000);
    expect(ytVoiceLruHasWrites(st)).toBe(false);
    ytVoiceLruResolve(st, 'UCa', STYLES, t0 + YT_VOICE_SEEN_STEP_MS);
    expect(Object.keys(ytVoiceLruTakeWrites(st).put)).toEqual(['yt:UCa']);
  });

  it('上限を超えたら、いちばん長く来ていない人を忘れて消す予定に入れる', () => {
    const st = createYtVoiceAssignLru({}, { cap: 3 });
    ytVoiceLruResolve(st, 'A', STYLES, 1 * HOUR);
    ytVoiceLruResolve(st, 'B', STYLES, 2 * HOUR);
    ytVoiceLruResolve(st, 'C', STYLES, 3 * HOUR);
    ytVoiceLruTakeWrites(st); // 3人とも書き出した
    // A がまた来た(6時間以上あと)→ A は最近の人になる
    ytVoiceLruResolve(st, 'A', STYLES, 10 * HOUR);
    ytVoiceLruResolve(st, 'D', STYLES, 11 * HOUR);
    expect(ytVoiceLruSize(st)).toBe(3);
    const w = ytVoiceLruTakeWrites(st);
    expect(w.remove).toEqual(['yt:B']);
    expect(Object.keys(w.put).sort()).toEqual(['yt:A', 'yt:D']);
  });

  it('忘れた人がまた来ても、ハッシュで同じ声になる(保存なしで一貫)', () => {
    const st = createYtVoiceAssignLru({}, { cap: 1 });
    const first = ytVoiceLruResolve(st, 'B', STYLES, 0);
    ytVoiceLruResolve(st, 'C', STYLES, 1);
    const again = ytVoiceLruResolve(st, 'B', STYLES, 2);
    expect(again.styleId).toBe(first.styleId);
    expect(again.pitchOffset).toBe(first.pitchOffset);
  });

  it('何万人来ても、覚える人数は上限で止まり、書き出し待ちも上限を超えない', () => {
    const st = createYtVoiceAssignLru({}, { cap: 100 });
    for (let i = 0; i < 20000; i++) ytVoiceLruResolve(st, `U${i}`, STYLES, i);
    expect(ytVoiceLruSize(st)).toBe(100);
    const w = ytVoiceLruTakeWrites(st);
    expect(Object.keys(w.put).length).toBe(100);
    // 消す予定は「保存されていたかもしれない人」の分だけ。1回も書いていない人は消す必要が無いので数に入れない
    expect(w.remove.length).toBe(0);
  });

  it('書き出した後に忘れた人だけ、消す予定に入る', () => {
    const st = createYtVoiceAssignLru({}, { cap: 2 });
    ytVoiceLruResolve(st, 'A', STYLES, 0);
    ytVoiceLruResolve(st, 'B', STYLES, 1);
    ytVoiceLruTakeWrites(st);
    ytVoiceLruResolve(st, 'C', STYLES, 2);
    expect(ytVoiceLruTakeWrites(st).remove).toEqual(['yt:A']);
  });

  it('新しい人を足すたびに地図全体を写さない(同じ Map を使い続ける)', () => {
    const st = createYtVoiceAssignLru({});
    const before = st.map;
    for (let i = 0; i < 50; i++) ytVoiceLruResolve(st, `U${i}`, STYLES, i);
    expect(st.map).toBe(before);
  });

  it('書き出しに失敗したら、書き出し待ちを戻す', () => {
    const st = createYtVoiceAssignLru({}, { cap: 1 });
    ytVoiceLruResolve(st, 'A', STYLES, 0);
    ytVoiceLruTakeWrites(st);
    ytVoiceLruResolve(st, 'B', STYLES, 1);
    const w = ytVoiceLruTakeWrites(st);
    ytVoiceLruRestoreWrites(st, w);
    const again = ytVoiceLruTakeWrites(st);
    expect(Object.keys(again.put)).toEqual(['yt:B']);
    expect(again.remove).toEqual(['yt:A']);
  });
});

describe('createYtVoiceAssignLru(前の版の保存の引き継ぎ)', () => {
  it('時刻の無い前の版の保存は消さずに全部残し、古い側に並べる', () => {
    /** @type {Record<string, any>} */
    const legacy = {};
    for (let i = 0; i < 10; i++) legacy[`yt:L${i}`] = { styleId: 100 + i, pitchOffset: 0, speedOffset: 0 };
    const st = createYtVoiceAssignLru(legacy, { cap: 3 });
    expect(ytVoiceLruSize(st)).toBe(10);
    expect(ytVoiceLruHasWrites(st)).toBe(false);
    // 前の版の人の声はそのまま
    expect(ytVoiceLruResolve(st, 'L7', STYLES, 1).styleId).toBe(107);
  });

  it('前の版の人がまた来たら時刻が付いて残り、上限を超えた分は来ていない前の版の人から少しずつ忘れる', () => {
    /** @type {Record<string, any>} */
    const legacy = {};
    for (let i = 0; i < 6; i++) legacy[`yt:L${i}`] = { styleId: 100 + i, pitchOffset: 0, speedOffset: 0 };
    const st = createYtVoiceAssignLru(legacy, { cap: 3 });
    ytVoiceLruResolve(st, 'L5', STYLES, 1); // 来た → 時刻が付き、最近の側へ
    ytVoiceLruResolve(st, 'N1', STYLES, 2); // 新しい人 → 2人忘れる
    expect(ytVoiceLruSize(st)).toBe(5);
    ytVoiceLruResolve(st, 'N2', STYLES, 3);
    expect(ytVoiceLruSize(st)).toBe(4);
    const w = ytVoiceLruTakeWrites(st);
    expect(w.remove.sort()).toEqual(['yt:L0', 'yt:L1', 'yt:L2', 'yt:L3']);
    expect(st.map.get('yt:L5').styleId).toBe(105);
  });

  it('時刻のある保存が上限を超えていたら、最後に来た時刻の新しい順に上限まで残す', () => {
    const st = createYtVoiceAssignLru({
      'yt:a': { styleId: 1, seenAt: 300 },
      'yt:b': { styleId: 2, seenAt: 100 },
      'yt:c': { styleId: 3, seenAt: 200 },
      'yt:legacy': { styleId: 4 },
    }, { cap: 2 });
    expect([...st.map.keys()]).toEqual(['yt:legacy', 'yt:c', 'yt:a']);
    expect(ytVoiceLruTakeWrites(st).remove).toEqual(['yt:b']);
  });

  it('壊れた値・壊れた保存は無視して投げない', () => {
    expect(ytVoiceLruSize(createYtVoiceAssignLru(null))).toBe(0);
    // @ts-expect-error
    expect(ytVoiceLruSize(createYtVoiceAssignLru([1, 2]))).toBe(0);
    expect(ytVoiceLruSize(createYtVoiceAssignLru({ 'yt:x': 'str', 'yt:y': null, 'yt:z': { styleId: 1 } }))).toBe(1);
  });
});

describe('配線(YouTube 版の記録係)', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
  const queue = readFileSync(new URL('./ytVoiceQueue.js', import.meta.url), 'utf8');
  const store = readFileSync(new URL('./ytSplitPersistStore.js', import.meta.url), 'utf8');
  it('コメントの声は上限つきの控えで決める', () => {
    expect(bg).toContain('ytVoiceLruResolve(voiceLru, rawItem');
    expect(bg).toContain('remember: rawItem.skipVoice !== true');
    expect(bg).toContain('createYtVoiceAssignLru(');
    expect(bg).not.toMatch(/resolveYtVoiceForChannel\(rawItem/);
  });
  it('書き出しは変わった人と忘れた人だけ(全員の JSON を比べ直さない)', () => {
    expect(bg).toContain('ytVoiceLruTakeWrites(voiceAssignMem)');
    expect(bg).toContain('deleteVoicePeople(');
    expect(bg).not.toContain('voiceSavedJson');
    expect(store).toMatch(/export async function deleteVoicePeople/);
  });
  it('新しい人ごとに割り当て全体を写さない', () => {
    expect(queue).not.toMatch(/\.\.\.currentMap/);
  });
});
