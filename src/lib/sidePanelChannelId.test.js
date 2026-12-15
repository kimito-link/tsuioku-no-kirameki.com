import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lvFromWatchUrl, pickLvFromTabs, pickPanelLv } from './sidePanelLvFromTabs.js';
import { readSidePanelLv, buildSidePanelIframeSrc, nextSidepanelIframeSrc } from './sidepanelIframeSrc.js';

// チャンネル放送(watch/ch…)のタブでも、サイドパネルが自分の配信を見つける。
//   lv だけを通すと、ch のタブを前面にしても直前の配信や別タブの lv を見せ続けていた。
const BASE = 'popup.html?inline=1&dock=sidepanel';
const CH_URL = 'https://live.nicovideo.jp/watch/ch2646436';
const LV_URL = 'https://live.nicovideo.jp/watch/lv351195145';

describe('サイドパネル: チャンネル放送(ch…)', () => {
  it('watch/ch… の URL から ch ID を取り出す', () => {
    expect(lvFromWatchUrl(CH_URL)).toBe('ch2646436');
    expect(lvFromWatchUrl(`${CH_URL}?ref=top`)).toBe('ch2646436');
    expect(lvFromWatchUrl('https://live.nicovideo.jp/watch/chabc')).toBe('');
  });

  it('前面が ch のタブなら、別タブの lv ではなく ch を見せる', () => {
    const p = pickPanelLv({ activeUrl: CH_URL, currentLv: '', watchTabs: [{ url: LV_URL }, { url: CH_URL }] });
    expect(p).toEqual({ lv: 'ch2646436', reason: 'active' });
  });

  it('watch タブが lv と ch の2つなら曖昧として選ばない(lv を勝手に掴まない)', () => {
    expect(pickLvFromTabs([{ url: LV_URL }, { url: CH_URL }]).reason).toBe('ambiguous');
    expect(pickLvFromTabs([{ url: CH_URL }])).toEqual({ lv: 'ch2646436', reason: 'single' });
  });

  it('いま見せている ch を保つ', () => {
    expect(pickPanelLv({ activeUrl: 'https://example.com/', currentLv: 'ch2646436', watchTabs: [] }))
      .toEqual({ lv: 'ch2646436', reason: 'keep' });
  });

  it('iframe の src に ch を載せる', () => {
    expect(readSidePanelLv('?lv=ch2646436')).toBe('ch2646436');
    expect(buildSidePanelIframeSrc(BASE, '?lv=ch2646436')).toBe(`${BASE}&lv=ch2646436`);
    expect(readSidePanelLv('?lv=co123')).toBe('');
  });

  it('前面タブが lv から ch に変わったら付け替える', () => {
    expect(nextSidepanelIframeSrc({ tabUrl: CH_URL, currentSrc: `${BASE}&lv=lv351195145`, nicoBase: BASE, shownLv: 'lv351195145' }))
      .toBe(`${BASE}&lv=ch2646436`);
    expect(nextSidepanelIframeSrc({ tabUrl: CH_URL, currentSrc: `${BASE}&lv=ch2646436`, nicoBase: BASE, shownLv: 'ch2646436' }))
      .toBeNull();
  });

  it('background.js も ch を通す(パネルを開く・ツールバー押下の記録)', () => {
    const code = readFileSync('extension/background.js', 'utf8');
    const m = /const SIDE_PANEL_LV_RE = (\/.+\/);/.exec(code);
    expect(m).toBeTruthy();
    const re = new Function(`return ${m?.[1]}`)();
    expect(re.test('ch2646436')).toBe(true);
    expect(re.test('lv351195145')).toBe(true);
    expect(re.test('co123')).toBe(false);
    expect(code).toContain('/\\/watch\\/(lv\\d{1,15}|ch\\d{1,15})/');
  });
});
