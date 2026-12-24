import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FOLLOWER_NOUN } from '../../src/lib/platform/followerCountSample.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const popup = source('../../src/extension/popup-entry.js');
const marks = source('../../src/extension/influenceMarks.js');
const popupHtml = source('../../extension/popup.html');
const sidepanelHtml = source('../../extension/yt-sidepanel.html');
const commonHead = source('../../src/lib/broadcasterHead.js');
const vodRead = source('../../src/lib/videoWatch/vodCommentsFromDom.js');
const genericVodCard = source('../../src/lib/videoWatch/videoWatchCard.js');
const youtubeVodCard = source('../../src/lib/youtube/ytVideoWatchCard.js');
const nicoVodCard = source('../../src/lib/niconico/nicoVideoWatchCard.js');

describe('配信者人数の配線契約', () => {
  it('ライブ POP/サイドパネルは保存済み標本を読み、変更を監視して同じカードへ描く', () => {
    // 2026-12-24: 読み出しと監視は人数の部品(influenceMarks.js)1か所。横の欄はその部品から受け取って描く
    expect(marks).toContain('followerSamplesStorageKey(liveId)');
    expect(marks).toContain('followerSampleForDisplay(storedSamples)');
    expect(marks).toContain('chrome.storage?.onChanged');
    expect(popup).toContain('marks.streamerSample()');
    expect(popup).toContain('broadcasterCountText(followerSample');
    expect(popupHtml).toContain('id="casterBannerCount"');
    expect(sidepanelHtml).toContain('id="casterBannerCount"');
    expect(sidepanelHtml).toContain('.nl-caster-banner__count');
  });

  it('動画系すべてが共有ヘッダーに公式人数を渡す', () => {
    expect(commonHead).toContain('FOLLOWER_NOUN');
    expect(commonHead).toContain('formatFollowerSampleText');
    expect(genericVodCard).toContain('count: model.broadcasterCount');
    expect(youtubeVodCard).toContain('count: head.subscribersText');
    expect(nicoVodCard).toContain('count: model.facts?.followers');
    expect(vodRead).toContain('followerSampleFromDom(doc, platform)');
    expect(vodRead).toContain('followerSampleFromTcDocument(doc)');
  });

  it('11 サービスの呼称は共有ヘッダーの1か所で管理する', () => {
    expect(Object.keys(FOLLOWER_NOUN).sort()).toEqual([
      'abema', 'instagram', 'kick', 'mixch', 'niconico', 'showroom', 'tiktok', 'twitcasting', 'twitch', 'whowatch', 'youtube',
    ]);
  });
});
