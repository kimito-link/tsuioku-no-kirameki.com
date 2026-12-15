import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// NDGR の再接続・backward で同じギフト(同じ meta.id)が再送されると、ギフト回数(nls_gift_users)と
//   個別ギフト(nls_gift_events)が二重に数えられていた。page-intercept-entry は MAIN world の IIFE で
//   直接ユニットテストを組めないため、ソースを読んで「meta.id で再送を落とす」「messageId を渡す」を固定する。

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, 'page-intercept-entry.js'), 'utf8');

describe('page-intercept-entry.js はギフトの再送を meta.id で落とす', () => {
  const start = src.indexOf('const giftList = result.gifts || [];');
  const end = src.indexOf('postNlsIntercept({ type: MSG_GIFT_USERS', start);
  const block = src.slice(start, end);

  it('ギフト1件ずつ、meta.id を既存の重複判定(_ndgrDedupe)にかけてから流す', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(block).toMatch(/_ndgrDedupe\.accept\(\{ liveId: _liveId, messageId: `gift:\$\{g\.messageId\}` \}\)/);
    expect(block.indexOf('_ndgrDedupe.accept')).toBeLessThan(block.indexOf('giftUsers.push('));
  });

  it('保存側でも重複を落とせるよう messageId を payload に載せる', () => {
    expect(block).toMatch(/g\.messageId \? \{ messageId: g\.messageId \} : \{\}/);
  });
});
