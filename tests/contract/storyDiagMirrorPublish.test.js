import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// 実際のpopupの関数を実行し、DOMの差分抑制と鏡への送信を別々に確かめる。
const source = readFileSync(new URL('../../src/extension/popup-entry.js', import.meta.url), 'utf8');
const render = source.slice(source.indexOf('function renderStoryAvatarDiag()'), source.indexOf('function resetStoryAvatarDiagState()'));

describe('診断の集計時刻の受け渡し', () => {
  it('同じHTMLなら描き直さず、更新された集計時刻だけを鏡へ届ける', () => {
    let htmlWrites = 0;
    const el = { hidden: false, get innerHTML() { return ''; }, set innerHTML(v) { htmlWrites++; } };
    const sent = [];
    const state = { breakdown: { sampledAt: 1000 } };
    const context = {
      $: id => id === 'storyAvatarDiag' ? el : null,
      buildStoryAvatarDiagHtml: () => '<p>同じ件数</p>',
      buildStoryAvatarDiagVerboseHtml: () => '<p>同じ内訳</p>',
      STORY_AVATAR_DIAG_STATE: state, STORY_SOURCE_STATE: { liveId: 'lv123' },
      storyAvatarDiagLastRenderSig: '', storyAvatarDiagLastPublishSig: '',
      mergeAndScheduleFlush: (key, snap) => sent.push(snap.breakdown.sampledAt),
    };
    runInNewContext(render + ';renderStoryAvatarDiag();', context);
    state.breakdown = { sampledAt: 61000 };
    runInNewContext('renderStoryAvatarDiag();', context);
    expect(sent).toEqual([1000, 61000]);
    expect(htmlWrites).toBe(1);
    runInNewContext('renderStoryAvatarDiag();', context);
    expect(sent).toEqual([1000, 61000]);
    // 同じ1分の中の数え直しは保存を増やさない。
    state.breakdown = { sampledAt: 90000 };
    runInNewContext('renderStoryAvatarDiag();', context);
    expect(sent).toEqual([1000, 61000]);
  });
});
