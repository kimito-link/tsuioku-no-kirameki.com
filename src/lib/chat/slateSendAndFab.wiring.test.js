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
      expect(src).toContain('insertTextIntoSlateEditable(input, text)');
      expect(src).toContain('slateEditableLooksAccepted(input, text)');
      expect(src).not.toMatch(/input\.textContent\s*=\s*text/);
      expect(src).toContain("reason: 'value-not-set'");
    }
  });

  it('サイドパネルは失敗理由に selectedVideoId のサービス名を渡す', () => {
    const src = readYt('sidepanel-entry.js');
    expect(src).toContain("from '../../src/lib/platform/streamPlatform.js'");
    expect(src).toContain(
      "ytCommentSendReasonText(reason, String(res?.note || ''), platformOfStreamKey(selectedVideoId)?.id || '')",
    );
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
});
