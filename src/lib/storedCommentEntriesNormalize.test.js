import { describe, expect, it } from 'vitest';
import { normalizeStoredCommentEntries, createStoredCommentEntriesFolder } from './storedCommentEntriesNormalize.js';
import { DEDUPE_TIME_BUCKET_MS } from './storedCommentDedupeKey.js';

/**
 * characterization test（元の挙動を固定）。
 * popup-entry.js から Track A で切り出した normalizeStoredCommentEntries の
 * 入出力を、切り出し前と同じであることを固定する。
 *
 * dedupe キーは storedCommentDedupeKey が正本。数字 commentNo は `no:<num>` で
 * 一意に決まるので、テストは主に数字 commentNo を使って決定的に組む。
 */

const row = (e) => ({ commentNo: '', liveId: 'lv1', userId: '', text: '', ...e });

describe('normalizeStoredCommentEntries（切り出し前と同じ）', () => {
  it('配列でなければ next=[]・changed=false', () => {
    expect(normalizeStoredCommentEntries(/** @type {any} */ (null))).toEqual({
      next: [],
      changed: false
    });
  });

  it('要素1件以下はそのまま返す（同一参照・changed=false）', () => {
    const one = [row({ commentNo: '1', text: 'あ' })];
    const r = normalizeStoredCommentEntries(one);
    expect(r.next).toBe(one);
    expect(r.changed).toBe(false);
  });

  it('異なる数字 commentNo は重複しない（全件残る・changed=false）', () => {
    const list = [
      row({ commentNo: '1', text: 'あ' }),
      row({ commentNo: '2', text: 'い' }),
      row({ commentNo: '3', text: 'う' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(3);
    expect(r.changed).toBe(false);
  });

  it('同じ数字 commentNo は 1 行にマージ（changed=true・件数が減る）', () => {
    const list = [
      row({ commentNo: '10', text: 'やあ', userId: '111' }),
      row({ commentNo: '10', text: 'やあ', userId: '111' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(1);
    expect(r.changed).toBe(true);
  });

  it('マージ後も最初の出現位置に残る（順序保存）', () => {
    const list = [
      row({ commentNo: '1', text: 'first' }),
      row({ commentNo: '2', text: 'dup-a', userId: '1' }),
      row({ commentNo: '3', text: 'last' }),
      row({ commentNo: '2', text: 'dup-a', userId: '1' })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next.map((e) => e.commentNo)).toEqual(['1', '2', '3']);
    expect(r.changed).toBe(true);
  });

  it('数字でない commentNo は text/uid/時刻バケットで判定（同一なら統合）', () => {
    // commentNo が空 → t:<liveId>|<uid>|<text>|<bucket> キー。
    const list = [
      row({ commentNo: '', liveId: 'lvX', userId: 'u1', text: 'こんばんは', capturedAt: 1000 }),
      row({ commentNo: '', liveId: 'lvX', userId: 'u1', text: 'こんばんは', capturedAt: 1000 })
    ];
    const r = normalizeStoredCommentEntries(list);
    expect(r.next).toHaveLength(1);
    expect(r.changed).toBe(true);
  });
});

/**
 * ★実害(2026-12-13): 番号の無いコメントの写し(数秒ずれ)が10分の区切りの両側に落ちると、
 *   一覧に2回出て、その人の件数(人の一覧・順位)も1つ多くなっていた。
 */
describe('10分の区切りをまたいだ同じ発言', () => {
  const EDGE = Math.ceil(1_800_000_000_000 / DEDUPE_TIME_BUCKET_MS) * DEDUPE_TIME_BUCKET_MS;
  const say = (/** @type {number} */ at, extra = {}) => row({ userId: 'u1', text: 'わこつ', capturedAt: at, ...extra });

  it('★区切りの1秒前と1秒後の写しは1行に畳む(区切りの内側の2秒差と同じ扱い)', () => {
    const inside = normalizeStoredCommentEntries([say(EDGE - 5000), say(EDGE - 3000)]);
    const across = normalizeStoredCommentEntries([say(EDGE - 1000), say(EDGE + 1000, { nickname: 'なまえ' })]);
    expect(inside.next).toHaveLength(1);
    expect(across.next).toHaveLength(1);
    expect(across.changed).toBe(true);
    // 捨てずに統合する(あとから来た写しの名前を補う)・時刻は先の行のまま
    expect(across.next[0]).toMatchObject({ capturedAt: EDGE - 1000, nickname: 'なまえ' });
  });

  it('区切りをまたいでも10分以上離れた同じ文言は別の発言として残す', () => {
    const r = normalizeStoredCommentEntries([say(EDGE - 6 * 60_000), say(EDGE + 5 * 60_000)]);
    expect(r.next).toHaveLength(2);
  });

  it('別の人の同じ文言は区切りをまたいでも畳まない', () => {
    const r = normalizeStoredCommentEntries([say(EDGE - 1000), say(EDGE + 1000, { userId: 'u2' })]);
    expect(r.next).toHaveLength(2);
  });

  it('分けて渡す版(createStoredCommentEntriesFolder)も全件版と同じ結果', () => {
    const rows = [say(EDGE - 1000), row({ commentNo: '5', text: 'x' }), say(EDGE + 1000), say(EDGE + 20 * 60_000)];
    const whole = normalizeStoredCommentEntries(rows);
    const folder = createStoredCommentEntriesFolder();
    folder.add(rows.slice(0, 2));
    const parts = folder.add(rows.slice(2));
    expect(parts.next).toEqual(whole.next);
    expect(parts.changed).toBe(whole.changed);
    expect(whole.next).toHaveLength(3);
  });
});
