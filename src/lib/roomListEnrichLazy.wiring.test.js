import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { orderRankedRooms } from './rankedRoomsOrder.js';
import { partitionRankedRoomsForStrip } from './topSupportRankAnonymousFold.js';

// 2026-12-06 遅い PC: ルーム一覧は顔と直近件数を足した写しを画面に出る人の分だけ作る。
//   並べ替えと匿名の振り分けがその2つを見ないことを固定する(見るようになったら写しの作り方を戻す)。
describe('ルーム一覧: 顔と直近件数は画面に出る人の分だけ', () => {
  it('並びと振り分けは avatarUrl・recentCount に左右されない', () => {
    const rooms = Array.from({ length: 40 }, (_, i) => ({ userKey: i % 5 === 0 ? `a:${i}` : String(1000 + i), count: 40 - (i % 7), nickname: `n${i}` }));
    const withExtra = rooms.map((r, i) => ({ ...r, avatarUrl: `https://x/${(i * 7) % 13}.png`, recentCount: (i * 3) % 11 }));
    const prev = ['1003', '1001'];
    const a = orderRankedRooms(rooms, prev).ordered.map((r) => r.userKey);
    const b = orderRankedRooms(withExtra, prev).ordered.map((r) => r.userKey);
    expect(a).toEqual(b);
    const pa = partitionRankedRoomsForStrip(orderRankedRooms(rooms, prev).ordered, { foldAnonymous: true }).map((r) => r.userKey);
    const pb = partitionRankedRoomsForStrip(orderRankedRooms(withExtra, prev).ordered, { foldAnonymous: true }).map((r) => r.userKey);
    expect(pa).toEqual(pb);
  });

  it('popup は帯とカードの分だけ enrichRoom を通す', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf('function renderUserRooms('), src.indexOf('async function sendMessageToWatchTabs('));
    expect(body).toContain('orderRankedRooms(rooms,');
    expect(body).toMatch(/stripCandidates\.slice\(0, TOP_SUPPORT_RANK_STRIP_MAX\)\.map\(enrichRoom\)/);
    expect(body).toMatch(/rankedRooms\.slice\(0, MAX_VISIBLE_ROOMS\)\.map\(enrichRoom\)/);
  });
});
