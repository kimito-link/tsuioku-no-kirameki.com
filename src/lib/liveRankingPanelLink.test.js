/**
 * 横の欄から公開の応援ランキング(/live/)へ、どの状態でも行ける導線の固定。
 * 新しいランキングは作らず、既存の /live/（ギフト・広告・コメント）へ開くだけ。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const popupHtml = readFileSync(path.join(repoRoot, 'extension', 'popup.html'), 'utf8');
const LIVE_URL = 'https://tsuioku-no-kirameki.com/live/';

/** @param {string} html @param {string} id */
function openTag(html, id) {
  const needle = `id="${id}"`;
  const at = html.indexOf(needle);
  if (at < 0) return null;
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

describe('横の欄 → 公開の応援ランキング(/live/)', () => {
  it('いま支えている人へのリンクが1本ある', () => {
    const tag = openTag(popupHtml, 'liveRankingLink');
    expect(tag).toBeTruthy();
    expect(tag).toMatch(/^<p\b/);
    expect(tag).toContain('class="nl-live-ranking-link"');
    expect(tag).not.toContain('hidden');
    expect(tag).not.toContain('data-nl-toolbar-only');

    const hrefCount = (popupHtml.match(/https:\/\/tsuioku-no-kirameki\.com\/live\//g) || []).length;
    expect(hrefCount).toBe(1);
    expect(popupHtml).toContain(`href="${LIVE_URL}"`);
    expect(popupHtml).toMatch(
      /id="liveRankingLink"[\s\S]*?href="https:\/\/tsuioku-no-kirameki\.com\/live\/"[\s\S]*?target="_blank"[\s\S]*?rel="noopener noreferrer"/
    );
    expect(popupHtml).toContain('いま支えている人（公開ランキング）');
    expect(popupHtml).toContain('公開の応援ランキングを新しいタブで開きます（ギフト・広告・コメント）');
  });

  it('この版で変わったことの直後・配信を探す案内の直前に置く', () => {
    const noticeEnd = popupHtml.indexOf('</aside>', popupHtml.indexOf('id="whatsNewNotice"'));
    const linkAt = popupHtml.indexOf('id="liveRankingLink"');
    const noWatchAt = popupHtml.indexOf('id="noWatchRankingHint"');
    expect(noticeEnd).toBeGreaterThan(0);
    expect(linkAt).toBeGreaterThan(noticeEnd);
    expect(noWatchAt).toBeGreaterThan(linkAt);
  });

  it('利用者向けに「内訳・用語（詳しく見る）」を出さない', () => {
    expect(popupHtml).not.toContain('内訳・用語（詳しく見る）');
  });
});
