import { describe, it, expect } from 'vitest';
import { buildDedupeKey } from './commentRecord.js';
import { storedCommentDedupeKey, createStoredCommentIndex, DEDUPE_TIME_BUCKET_MS } from './storedCommentDedupeKey.js';

/**
 * ★このテストが守っている実害:
 *   「記録が本家コメを101%上回る」二重計上。
 *   commentNo を持たない行(匿名主体の配信で多い)を読み直すと capturedAt が
 *   振り直されてキーが変わり、同じコメントが2件に増えていた。
 */
describe('storedCommentDedupeKey', () => {
  describe('commentNo があるとき', () => {
    it('commentNo だけでキーが決まる(他が違っても同一)', () => {
      const a = storedCommentDedupeKey({
        commentNo: '123',
        liveId: 'lv1',
        text: 'こんにちは',
        capturedAt: 1000
      });
      const b = storedCommentDedupeKey({
        commentNo: '123',
        liveId: 'lv1',
        text: 'こんにちは',
        capturedAt: 999999
      });
      expect(a).toBe(b);
      expect(a).toBe('no:123');
    });

    it('commentNo が違えば別キー', () => {
      expect(storedCommentDedupeKey({ commentNo: '1' })).not.toBe(
        storedCommentDedupeKey({ commentNo: '2' })
      );
    });
  });

  describe('★commentNo が無いとき(二重計上が起きていた経路)', () => {
    it('capturedAt が読み直しでズレても同じキーになる(これが今回の修正)', () => {
      const base = { liveId: 'lv1', userId: '', text: 'わこつ' };
      // 1回目の読み取り: 保存済みの capturedAt
      const first = storedCommentDedupeKey({ ...base, capturedAt: 1_700_000_000_000 });
      // 2回目の読み取り: capturedAt 無しで届き Date.now() が振られた(3秒後)
      const second = storedCommentDedupeKey({ ...base, capturedAt: 1_700_000_003_000 });
      expect(second).toBe(first);
    });

    it('★旧実装なら別キーになっていたことを示す(退化検知)', () => {
      const base = { liveId: 'lv1', userId: '', text: 'わこつ' };
      const oldKey = (e) => `${e.liveId}|${e.text}|${e.capturedAt}`;
      const a = { ...base, capturedAt: 1_700_000_000_000 };
      const b = { ...base, capturedAt: 1_700_000_003_000 };
      // 旧: 別キー(＝二重計上)
      expect(oldKey(a)).not.toBe(oldKey(b));
      // 新: 同一キー(＝畳み込まれる)
      expect(storedCommentDedupeKey(a)).toBe(storedCommentDedupeKey(b));
    });

    it('別の人が同じ文言を書いたら別キー(畳み込みすぎない)', () => {
      const at = 1_700_000_000_000;
      const a = storedCommentDedupeKey({ liveId: 'lv1', userId: 'u1', text: '888', capturedAt: at });
      const b = storedCommentDedupeKey({ liveId: 'lv1', userId: 'u2', text: '888', capturedAt: at });
      expect(a).not.toBe(b);
    });

    it('別配信なら別キー', () => {
      const at = 1_700_000_000_000;
      expect(
        storedCommentDedupeKey({ liveId: 'lv1', text: '888', capturedAt: at })
      ).not.toBe(storedCommentDedupeKey({ liveId: 'lv2', text: '888', capturedAt: at }));
    });

    it('★時間バケットを跨いだ同一文言は別キー(後日の再発言を消さない)', () => {
      const base = { liveId: 'lv1', userId: 'u1', text: 'おつ' };
      const t0 = 1_700_000_000_000;
      const later = t0 + DEDUPE_TIME_BUCKET_MS * 2;
      expect(storedCommentDedupeKey({ ...base, capturedAt: t0 })).not.toBe(
        storedCommentDedupeKey({ ...base, capturedAt: later })
      );
    });

    it('文言の表記ゆれは正規化して同一視する', () => {
      const at = 1_700_000_000_000;
      const a = storedCommentDedupeKey({ liveId: 'lv1', text: 'おつ', capturedAt: at });
      const b = storedCommentDedupeKey({ liveId: 'lv1', text: '  おつ  ', capturedAt: at });
      expect(a).toBe(b);
    });
  });

  describe('壊れた入力', () => {
    it('null/undefined でも throw しない', () => {
      expect(() => storedCommentDedupeKey(null)).not.toThrow();
      expect(() => storedCommentDedupeKey(undefined)).not.toThrow();
    });

    it('capturedAt が不正でも throw せずキーを返す', () => {
      for (const bad of [null, undefined, NaN, -1, 'abc', {}]) {
        expect(() =>
          storedCommentDedupeKey({ liveId: 'lv1', text: 'a', capturedAt: bad })
        ).not.toThrow();
      }
    });

    it('commentNo が数値文字列でないなら本文経路へ倒す', () => {
      const k = storedCommentDedupeKey({ commentNo: 'abc', liveId: 'lv1', text: 'a' });
      expect(k.startsWith('t:')).toBe(true);
    });
  });
});

/**
 * ★このテストが守っている実害(2026-12-13):
 *   キーは時刻を10分ごとに丸めるので、同じコメントの写し(数秒ずれ)が区切りの両側に落ちると別キーになり、
 *   一覧に2回出て、その人の件数も1つ多くなっていた。前後のバケットを引いて拾う。
 */
describe('createStoredCommentIndex(区切りの両側の同じ発言)', () => {
  // 10分の区切りちょうど(DEDUPE_TIME_BUCKET_MS の倍数)
  const EDGE = Math.ceil(1_700_000_000_000 / DEDUPE_TIME_BUCKET_MS) * DEDUPE_TIME_BUCKET_MS;
  const base = { liveId: 'lv1', userId: 'u1', text: 'わこつ' };
  /** @param {any[]} rows */
  const index = (rows) => {
    const made = createStoredCommentIndex((i) => rows[i]);
    rows.forEach((r, i) => made.add(r, i));
    return made;
  };

  it('区切りの1秒前と1秒後は別キーのまま(キー自体は変えない)', () => {
    expect(storedCommentDedupeKey({ ...base, capturedAt: EDGE - 1000 })).not.toBe(
      storedCommentDedupeKey({ ...base, capturedAt: EDGE + 1000 })
    );
  });

  it('★区切りをまたいだ2秒差の写しは、前のバケットの行を見つける', () => {
    const rows = [{ ...base, capturedAt: EDGE - 1000 }];
    expect(index(rows).find({ ...base, capturedAt: EDGE + 1000 })).toBe(0);
  });

  it('★後ろのバケットの行も見つける(新しい写しが先に並んだとき)', () => {
    const rows = [{ ...base, capturedAt: EDGE + 1000 }];
    expect(index(rows).find({ ...base, capturedAt: EDGE - 1000 })).toBe(0);
  });

  it('隣のバケットでも10分以上離れていれば別の発言(再発言を消さない)', () => {
    const rows = [{ ...base, capturedAt: EDGE - DEDUPE_TIME_BUCKET_MS + 1000 }];
    expect(index(rows).find({ ...base, capturedAt: EDGE + 1000 })).toBeUndefined();
  });

  it('別の人・別の文言・番号つき・来場・時刻なしは対象外', () => {
    const rows = [{ ...base, capturedAt: EDGE - 1000 }];
    const m = index(rows);
    expect(m.find({ ...base, userId: 'u2', capturedAt: EDGE + 1000 })).toBeUndefined();
    expect(m.find({ ...base, text: 'おつ', capturedAt: EDGE + 1000 })).toBeUndefined();
    expect(m.find({ ...base, commentNo: '12', capturedAt: EDGE + 1000 })).toBeUndefined();
    expect(m.find({ ...base, capturedAt: 0 })).toBeUndefined();
    expect(m.find(null)).toBeUndefined();
  });
});

describe('画面から読んだ来場のお知らせ', () => {
  it('読み直した行(時刻だけ違う)は同じキー。通信の来場とは別のキー', () => {
    const at = (/** @type {number} */ capturedAt, arrivalCapture = 'dom') =>
      storedCommentDedupeKey({ liveId: 'lv1', text: '「ゲーム」が好きな1人が来場しました', capturedAt, arrivalCapture });
    expect(at(1_000_000)).toBe(at(9_000_000));
    expect(at(1_000_000, 'ndgr')).not.toBe(at(9_000_000, 'ndgr'));
    expect(at(1_000_000)).not.toBe(at(1_000_000, 'ndgr'));
  });
});

describe('番号の無い行: 保存と画面で、同じ1件かどうかの答えが同じ', () => {
  const row = (/** @type {Record<string, unknown>} */ over) => ({ liveId: 'lv1', userId: 'a:abcdefgh', text: '888', vpos: 100, capturedAt: 5_000_000, ...over });
  const same = (/** @type {any} */ a, /** @type {any} */ b) => [
    buildDedupeKey('lv1', a) === buildDedupeKey('lv1', b),
    storedCommentDedupeKey(a) === storedCommentDedupeKey(b)
  ];

  it('同じ人・同じ文でも、vpos が違えば別の1件(10分以内の連投が画面で減らない)', () => {
    expect(same(row({}), row({ vpos: 300, capturedAt: 5_002_000 }))).toEqual([false, false]);
  });

  it('vpos が同じなら、取り込んだ時刻が何十分違っても1件(過去の読み直しで増えない)', () => {
    expect(same(row({}), row({ capturedAt: 9_000_000 }))).toEqual([true, true]);
  });

  it('人が違えば別の1件。人か vpos が分からない行は、いままでどおり時刻で決める', () => {
    expect(same(row({}), row({ userId: 'a:zzzzzzzz' }))).toEqual([false, false]);
    expect(storedCommentDedupeKey(row({ vpos: null }))).toMatch(/^t:/);
    expect(storedCommentDedupeKey(row({ userId: '' }))).toMatch(/^t:/);
  });

  it('vpos のある写しと無い写しは10分未満の差なら1件。10分以上離れていれば別の1件', () => {
    const rows = [row({}), row({ userId: 'a:zzzzzzzz', vpos: undefined })];
    const m = createStoredCommentIndex((i) => rows[i]);
    rows.forEach((r, i) => m.add(r, i));
    expect(m.find(row({ vpos: undefined, capturedAt: 5_001_000 }))).toBe(0);
    expect(m.find(row({ vpos: undefined, capturedAt: 5_000_000 + DEDUPE_TIME_BUCKET_MS }))).toBeUndefined();
    expect(m.find(row({ userId: 'a:zzzzzzzz', vpos: 7, capturedAt: 5_001_000 }))).toBe(1);
    m.join(row({ userId: 'a:zzzzzzzz', vpos: 7, capturedAt: 5_001_000 }), 1);
    expect(m.find(row({ userId: 'a:zzzzzzzz', vpos: 9, capturedAt: 5_001_000 }))).toBeUndefined();
  });
});
