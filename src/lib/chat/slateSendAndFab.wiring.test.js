import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = dirname(fileURLToPath(import.meta.url));
const repo = join(dir, '../../..');
const readYt = (rel) => readFileSync(join(repo, 'extension-youtube/src', rel), 'utf8');
const readRepo = (rel) => readFileSync(join(repo, rel), 'utf8');

describe('Twitch / Kick の送信と会場モードボタンの被り回避', () => {
  it('Twitch も Kick も slateEditableInsert を使い、textContent を直接代入しない', () => {
    for (const file of ['tw-content-entry.js', 'kick-content-entry.js']) {
      const src = readYt(file);
      expect(src).toContain("from '../../src/lib/chat/slateEditableInsert.js'");
      expect(src).toContain('insertTextIntoChatEditableAsync(input, text, { sleep })');
      expect(src).toContain('chatEditableHasExactText(input, text)');
      expect(src).not.toMatch(/input\.textContent\s*=\s*text/);
      expect(src).toContain("reason: 'value-not-set'");
      expect(src).toContain(file === 'tw-content-entry.js' ? 'twInputBlockReason(inserted.reason)' : 'reason: inserted.reason');
    }
  });

  it('横の欄(popup-entry.js が頼む ytNicoShim.js)も会場も、失敗理由に送り先のサービス名を渡す', () => {
    const shim = readYt('ytNicoShim.js');
    expect(readYt('sidepanel-nico-entry.js')).toMatch(/ytNicoShim\.js[\s\S]*popup-entry\.js/);
    expect(shim).toContain("ytCommentSendReasonText(code, String(res?.note || ''), platformOfStreamKey(vid)?.id || '')");
    expect(readYt('venue-inline-entry.js')).toContain("ytCommentSendReasonText(reason, '', STAT_PLATFORM)");
  });

  it('Twitch / Kick の視聴ページで会場トグル退避を入れ、venueBar.js は増やさない', () => {
    const inline = readYt('venue-inline-entry.js');
    expect(inline).toContain("from '../../src/lib/venueToggleClearance.js'");
    expect(inline).toContain('applyVenueToggleClearance(document, PAGE_PLATFORM?.id)');
    expect(inline).toMatch(/function sync\(\) \{[\s\S]*applyVenueToggleClearance\(document, PAGE_PLATFORM\?\.id\)/);
    const venue = readRepo('src/extension/venueBar.js');
    expect(venue.endsWith('\n') ? venue.slice(0, -1).split('\n').length : venue.split('\n').length).toBeLessThanOrEqual(7555);
    expect(venue).not.toContain('data-nlsb-platform');
    expect(venue).not.toContain('nlsb-venue-toggle-clearance');
  });

  it('会場の根が消えたら同じ配信でも載せ直し、映像列へ移ったら html 直下へ戻す', () => {
    const inline = readYt('venue-inline-entry.js');
    expect(inline).toContain("from '../../src/lib/venueOverlayHost.js'");
    expect(inline).toContain('reattachVenueOverlayHost(document.getElementById(');
    // マウントは vid 変更の中だけに置かない（根が消えて同じ配信だと戻らないため）
    expect(inline).toMatch(/if \(vid !== mountedVid\) \{[\s\S]*ensureBaseFontSize\(\);\s*\}\s*[\s\S]*if \(!document\.getElementById\('nlsb-venue-root'\)/);
  });
});
