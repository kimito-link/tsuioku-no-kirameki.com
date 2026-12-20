import { describe, expect, it } from 'vitest';
import { countRowReads } from '../../tests/helpers/countRowReads.js';
import { createUserLaneCandidateFolder, userLaneCandidatesFromStorage } from './userLaneCandidatesFromStorage.js';
import { createAggregateCommentsFolder, aggregateCommentsByUser } from './userRooms.js';

describe('createUserLaneCandidateFolder', () => {
  it('分割して足しても、一度に数えた結果と同じ', () => {
    const rows = [];
    for (let i = 0; i < 30; i += 1) {
      rows.push({
        userId: `u${i % 5}`,
        nickname: i % 2 ? '長い名前だよ' : '短',
        text: `本文${i}`,
        capturedAt: 1_000 + i,
        liveId: 'lv1',
        avatarUrl: i % 5 === 0 ? 'https://example.com/a.png' : ''
      });
    }
    const opts = { broadcasterUid: 'caster', broadcasterIconUrl: 'https://example.com/caster.png', requireText: true };
    const once = userLaneCandidatesFromStorage(rows, 'lv1', opts);
    const folder = createUserLaneCandidateFolder('lv1', opts, true);
    folder.add(rows.slice(0, 12));
    const twice = folder.add(rows.slice(12));
    expect(twice).toEqual(once);
  });

  // ★速さは時間ではなく「行を読んだ回数」で固定する(2026-12-15)。
  //   以前は「50ms以内」だったが、普段 10ms の処理がテスト全体の実行中(CPU が混む)に 56ms になって2回落ちた。
  //   回数は混み具合で変わらない。時間は桁違いの退行だけを捕まえる目安として、ゆるい上限を残す。
  it('4万件のうしろに足す分は、1行あたり決まった回数しか読まない(総当たりにしない)', () => {
    const plain = [];
    for (let i = 0; i < 40000; i += 1) {
      plain.push({ userId: `u${i % 80}`, nickname: `n${i % 80}`, text: `t${i}`, capturedAt: i + 1, liveId: 'lv1' });
    }
    const counted = countRowReads(plain);
    const folder = createUserLaneCandidateFolder('lv1', { requireText: true }, true);
    folder.add(counted.rows.slice(0, 39000));
    counted.reset();
    const t0 = performance.now();
    const out = folder.add(counted.rows.slice(39000));
    const ms = performance.now() - t0;
    expect(out).toHaveLength(80);
    expect(out.reduce((s, r) => s + Number(r.commentCount || 0), 0)).toBe(40000);
    // 足した1,000件は80人全員に当たるので、80人ぶんの束(4万行)を作り直すのは今の作り。
    // 今は1行あたり約10回。総当たり(1行ごとに全件を見る)なら1行あたり数万回になる。
    expect(counted.total()).toBeLessThan(40000 * 30);
    expect(ms).toBeLessThan(2000);
  });

  it('足した行に出てこない人の束は、読み直さない', () => {
    const plain = [];
    for (let i = 0; i < 39000; i += 1) {
      plain.push({ userId: `u${i % 80}`, nickname: `n${i % 80}`, text: `t${i}`, capturedAt: i + 1, liveId: 'lv1' });
    }
    for (let i = 0; i < 1000; i += 1) {
      plain.push({ userId: `u${i % 2}`, nickname: `n${i % 2}`, text: `追加${i}`, capturedAt: 39001 + i, liveId: 'lv1' });
    }
    const counted = countRowReads(plain);
    const folder = createUserLaneCandidateFolder('lv1', { requireText: true }, true);
    folder.add(counted.rows.slice(0, 39000));
    counted.reset();
    const out = folder.add(counted.rows.slice(39000));
    expect(out).toHaveLength(80);
    expect(out.reduce((s, r) => s + Number(r.commentCount || 0), 0)).toBe(40000);
    let reread = 0;
    for (let i = 0; i < 39000; i += 1) {
      const uid = plain[i].userId;
      if (uid !== 'u0' && uid !== 'u1' && counted.readsOf(i) > 0) reread += 1;
    }
    expect(reread).toBe(0);
  });
});

describe('createAggregateCommentsFolder', () => {
  it('分割して足しても、一度に数えた件数と同じ', () => {
    const rows = [];
    for (let i = 0; i < 20; i += 1) {
      rows.push({ userId: `u${i % 4}`, nickname: `n${i % 4}`, text: `t${i}`, capturedAt: 500 + i });
    }
    const once = aggregateCommentsByUser(rows, { requireText: true });
    const folder = createAggregateCommentsFolder({ requireText: true });
    folder.add(rows.slice(0, 7));
    const twice = folder.add(rows.slice(7));
    expect(twice).toEqual(once);
  });
});
