import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(import.meta.dirname, '../extension/popup-entry.js'), 'utf8');

describe('フォロー情報の強制再取得が読む配信の ID(#1383)', () => {
  it('watch/ch… の snapshot の ID より先に、画面が読んでいる ID を使う', () => {
    const at = src.indexOf("$('devMonitorForceRefetchCommenterFollowBtn')?.addEventListener('click'");
    const body = src.slice(at, src.indexOf('forceRefetchAllCommenterFollowProfiles(lid, setStatus)', at));
    expect(at).toBeGreaterThan(0);
    expect(body).toMatch(/const lid = String\(\s*watchPopupLastPaintedLiveId \|\| watchMetaCache\.snapshot\?\.liveId/);
  });
});
