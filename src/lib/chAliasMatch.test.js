import { describe, expect, it } from 'vitest';
import { sameBroadcastAcrossChAlias, watchUrlMatchesBroadcastId } from './broadcastUrl.js';
import { responseAlignedWithWatchUrl, snapshotLooksAlignedWithWatchUrl } from './watchSnapshotAlignment.js';
import { resolveCommentPostWatchTarget } from './commentPostWatchTarget.js';
import { pickWatchTabIdForLive } from './comeviewLivePush.js';
import { shouldSkipMirrorForLiveId } from './passiveMirrorLiveIdGuard.js';
import { resolveLaneTickLiveId } from './laneTickProbe.js';

/**
 * PR B1: 照合(応答の liveId と watch URL・タブ URL)は【両辺とも】引き直す。
 * 次の段階で content の liveId が今の番組の lv… になっても、watch/ch… のタブ・URL と「同じ配信」と分かること。
 * 対応表を渡さない・対応が無い/古いときは今までどおり ID をそのまま比べること。
 */
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MIN = 60 * 1000;
const aliasBag = { ch2646436: { lv: 'lv349000099', beginAtMs: NOW - 60 * MIN, at: NOW - 10 * MIN } };
const ctx = { aliasBag, nowMs: NOW };
const CH_URL = 'https://live.nicovideo.jp/watch/ch2646436';
const LV_URL = 'https://live.nicovideo.jp/watch/lv349000099';

describe('sameBroadcastAcrossChAlias / watchUrlMatchesBroadcastId', () => {
  it('ch… と今の番組の lv… は同じ配信(どちらの向きでも)', () => {
    expect(sameBroadcastAcrossChAlias('ch2646436', 'lv349000099', aliasBag, NOW)).toBe(true);
    expect(sameBroadcastAcrossChAlias('LV349000099', 'ch2646436', aliasBag, NOW)).toBe(true);
    expect(watchUrlMatchesBroadcastId(CH_URL, 'lv349000099', aliasBag, NOW)).toBe(true);
  });
  it('別の番組・対応が無い・古いときは別の配信(そのまま一致は常に同じ)', () => {
    expect(sameBroadcastAcrossChAlias('ch2646436', 'lv1', aliasBag, NOW)).toBe(false);
    expect(sameBroadcastAcrossChAlias('ch2646436', 'lv349000099', null, NOW)).toBe(false);
    expect(sameBroadcastAcrossChAlias('ch2646436', 'lv349000099', aliasBag, NOW + 13 * 60 * MIN)).toBe(false);
    expect(sameBroadcastAcrossChAlias('ch2646436', 'ch2646436', null, NOW)).toBe(true);
    expect(sameBroadcastAcrossChAlias('', '', aliasBag, NOW)).toBe(false);
    expect(watchUrlMatchesBroadcastId('https://example.com/', 'lv1', aliasBag, NOW)).toBe(false);
  });
});

describe('watchSnapshotAlignment(応答・snapshot と watch URL)', () => {
  it('対応表なし: 今までどおり(lv… の応答は ch… の URL と別の配信)', () => {
    expect(responseAlignedWithWatchUrl({ liveId: 'ch2646436' }, CH_URL)).toBe(true);
    expect(responseAlignedWithWatchUrl({ liveId: 'lv349000099' }, CH_URL)).toBe(false);
    expect(snapshotLooksAlignedWithWatchUrl({ liveId: 'lv349000099' }, CH_URL, CH_URL)).toBe(false);
  });
  it('対応表あり: 今の番組の lv… の応答を ch… の URL で採用する(逆向きも)', () => {
    expect(responseAlignedWithWatchUrl({ liveId: 'lv349000099' }, CH_URL, ctx)).toBe(true);
    expect(responseAlignedWithWatchUrl({ liveId: 'ch2646436' }, LV_URL, ctx)).toBe(true);
    expect(snapshotLooksAlignedWithWatchUrl({ liveId: 'lv349000099', url: CH_URL }, CH_URL, CH_URL, ctx)).toBe(true);
    expect(snapshotLooksAlignedWithWatchUrl({ liveId: 'lv349000099' }, CH_URL, LV_URL, ctx)).toBe(true);
  });
  it('対応表あり: 別の番組はこれまでどおり捨てる', () => {
    expect(responseAlignedWithWatchUrl({ liveId: 'lv1' }, CH_URL, ctx)).toBe(false);
    expect(snapshotLooksAlignedWithWatchUrl({ liveId: 'lv1' }, CH_URL, CH_URL, ctx)).toBe(false);
  });
});

describe('resolveCommentPostWatchTarget(複数タブのタイブレーク)', () => {
  const cands = [{ url: 'https://live.nicovideo.jp/watch/lv5' }, { url: CH_URL }];
  it('表示中の配信が lv… で、タブが watch/ch…(同じ番組)ならそのタブ', () => {
    expect(resolveCommentPostWatchTarget(cands, 'lv349000099', ctx).url).toBe(CH_URL);
  });
  it('対応表なしは今までどおり(一致しなければ先頭)', () => {
    expect(resolveCommentPostWatchTarget(cands, 'lv349000099').url).toBe(cands[0].url);
    expect(resolveCommentPostWatchTarget(cands, 'ch2646436').url).toBe(CH_URL);
  });
});

describe('pickWatchTabIdForLive(コメビュが繋ぐタブ)', () => {
  const tabs = [{ id: 7, url: CH_URL, lastAccessed: 1 }];
  it('コメビュが lv… を読み、タブが watch/ch… でも繋ぐ(対応表あり)', () => {
    expect(pickWatchTabIdForLive(tabs, 'lv349000099', ctx)).toBe(7);
    expect(pickWatchTabIdForLive(tabs, 'lv349000099')).toBeNull();
    expect(pickWatchTabIdForLive(tabs, 'ch2646436')).toBe(7);
  });
});

describe('shouldSkipMirrorForLiveId(受動ビューの鏡)', () => {
  it('鏡が今の番組の lv…・面が ch… なら貼る(対応表あり)。無ければ今までどおり貼らない', () => {
    expect(shouldSkipMirrorForLiveId('lv349000099', 'ch2646436', ctx)).toBe(false);
    expect(shouldSkipMirrorForLiveId('lv349000099', 'ch2646436')).toBe(true);
    expect(shouldSkipMirrorForLiveId('lv1', 'ch2646436', ctx)).toBe(true);
  });
});

describe('resolveLaneTickLiveId(readIdFor)', () => {
  it('自タブの URL の生の ID を読む ID に通す(渡さなければ今までどおり)', () => {
    expect(resolveLaneTickLiveId({ inlineOwnWatchUrl: CH_URL, readIdFor: () => 'lv349000099' }).lid).toBe('lv349000099');
    expect(resolveLaneTickLiveId({ inlineOwnWatchUrl: CH_URL }).lid).toBe('ch2646436');
    expect(resolveLaneTickLiveId({ inlineOwnWatchUrl: CH_URL, readIdFor: (r) => r }).lid).toBe('ch2646436');
  });
});
