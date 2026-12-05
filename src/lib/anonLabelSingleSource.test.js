import { describe, expect, it } from 'vitest';
import { anonymousDisplayLabel } from './nicoUserPage.js';
import { comeviewAnonLabel } from './comeviewUserNotes.js';

/*
 * ★匿名NNN の正本が1本であることを機械に見張らせる（2026-08-30）。
 *
 *   ■ なぜ要るか
 *     この2つは【別々に実装された】ため、同じ人に別の番号を出していた。実測:
 *       a:1234567890 → 会場 匿名890 / コメビュ 匿名644
 *       a:9876543210 → 会場 匿名210 / コメビュ 匿名604
 *     ＝会場で「匿名890さん」だった人が、コメビュでは「匿名644さん」。
 *     同じ人だと分からない＝匿名さんを覚えられない。
 *
 *   ■ これは今日直した「発言1と発言70で揺れる」と★同じ型
 *     表示の正本が2本あると、人は同期し続けられない（AGENTS.md §12.8）。
 *
 *   ■ 番号の決め方（2026-12-05 作り直し・りんく選択）
 *     旧「数字があれば末尾3桁・無ければハッシュ(1〜999)」は、実機の匿名 ID(英数字16字・数字まばら)で
 *     番号が偏り、実配信で 40人中2組が同じ番号になった。今はキー全体の FNV-1a で 1〜9999
 *     （状態を持たない＝どの画面でも同じ人は同じ番号）。下の「かぶり」試験が退化を見張る。
 *
 *   ★このテストが無いと、片方だけ直されて再び割れる。
 */

const SAMPLES = [
  'a:d8KyTJKlU_rTi7sC', // ★実機の形（comeviewUserNotes.test.js:64 から採った）
  'sIEHqCaHKR_Pe1v1ZU61TnVABv8', // ★タイムシフトの形（a: 無し・lv342383970 実測・v0.1.1558）
  'a:1234567890',
  'a:9876543210',
  'a:00000123',
  'a:abcdef',
  'a:1',
  'a:zzzz_ZZZZ-9999',
  'a:513'
];

describe('★匿名NNN の正本は1本（2つの入口が同じ番号を返す）', () => {
  it.each(SAMPLES)('%s は両方で同じ番号になる', (uid) => {
    expect(comeviewAnonLabel(uid)).toBe(anonymousDisplayLabel(uid));
  });

  it('★番号がバラけること自体も確かめる（全部同じ番号なら「一致」は無意味）', () => {
    const labels = new Set(SAMPLES.map((u) => comeviewAnonLabel(u)));
    expect(labels.size).toBeGreaterThan(1);
  });
});

describe('既存契約は維持する（統合で壊さない）', () => {
  it('comeviewAnonLabel は匿名形式でない ID に付けない（空文字）', () => {
    // comeviewUserNotes.test.js:69-72 と同じ契約。
    // ★ここが正本側と違う点なので、委譲しても残さなければならない。
    expect(comeviewAnonLabel('41199319')).toBe('');
    expect(comeviewAnonLabel('')).toBe('');
    expect(comeviewAnonLabel('名無しさん')).toBe('');
  });

  it('anonymousDisplayLabel は匿名形式でなくても番号を出す（席の名前に使うため）', () => {
    // nicoUserPage.test.js:55-57 の契約。空キーでも「匿名N」を返す。
    expect(anonymousDisplayLabel('名無しさん')).toMatch(/^匿名\d{1,4}$/);
    expect(anonymousDisplayLabel('')).toMatch(/^匿名\d{1,4}$/);
  });

  it('キー全体のハッシュで番号化する(nicoUserPage.test.js と同じ・2026-12-05 作り直し)', () => {
    expect(anonymousDisplayLabel('a:99999456')).toBe('匿名3086');
    expect(comeviewAnonLabel('a:99999456')).toBe('匿名3086');
  });

  it('同じ ID は常に同じ番号（描画ごとに変わらない）', () => {
    expect(comeviewAnonLabel('a:abcdef')).toBe(comeviewAnonLabel('a:abcdef'));
  });
});

describe('★番号のかぶりが少ない（2026-12-05 作り直し・退化を見張る）', () => {
  // 決まった並びの疑似乱数(試験ごとに同じ ID 群になる)。
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  function ids(n, len, seed) {
    let x = seed >>> 0;
    const next = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 8);
    return Array.from({ length: n }, () => 'a:' + Array.from({ length: len }, () => ALPHA[next() % 64]).join(''));
  }
  const dupCount = (list) => list.length - new Set(list.map(anonymousDisplayLabel)).size;

  it('実機の形(a: + 英数字16字) 100人で、同じ番号になる人は 3 人以下', () => {
    // 旧方式はこの形で平均 18 人がかぶっていた(乱数 2000 回の平均)。新方式の平均は 0.5 人。
    expect(dupCount(ids(100, 16, 20261205))).toBeLessThanOrEqual(3);
  });

  it('数字だけの連番 ID(a:1000000〜) 100人でも、同じ番号になる人は 3 人以下', () => {
    const seq = Array.from({ length: 100 }, (_, i) => `a:${1000000 + i}`);
    expect(dupCount(seq)).toBeLessThanOrEqual(3);
  });

  it('番号は 1〜9999', () => {
    for (const k of ids(500, 16, 7)) {
      const n = Number(anonymousDisplayLabel(k).replace('匿名', ''));
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(9999);
    }
  });
});
