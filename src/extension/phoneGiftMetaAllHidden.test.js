// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { restoreTimelineItemsForHtml } from '../../src/lib/commentTimelineMirror.js';
import { buildSupportTimelineBodyHtml } from '../../src/lib/supportTimelineHtml.js';
import { summarizeTimelineGifts } from '../../src/lib/supportActivityTimeline.js';

function loadPainter() {
  const src = readFileSync('app/live-view.js', 'utf8');
  const start = src.indexOf('let _lastSupportTimelineSig =');
  const end = src.indexOf('function paintGiftHistoryMirror', start);
  const fn = src.slice(start, end > start ? end : start + 4000);
  const factory = new Function('document', 'restoreTimelineItemsForHtml', 'buildSupportTimelineBodyHtml', 'summarizeTimelineGifts', '_STRIP_DEFAULT_THUMB', fn + '\nreturn paintSupportTimelineMirror;');
  return factory(document, restoreTimelineItemsForHtml, buildSupportTimelineBodyHtml, summarizeTimelineGifts, '');
}

describe('repro gift total when all hidden', () => {
  it('hides gift total after every row is hidden', () => {
    document.body.innerHTML = '<div id="supportTimelineBody"></div><span id="supportTimelineGiftMeta" hidden></span><div id="supportTimelineDetails"></div>';
    const paint = loadPainter();
    const now = Date.now();
    paint({
      liveId: 'lv1',
      capturedAt: now,
      rows: [{ kind: 'gift', userId: '1', name: 'a', text: 'gift', itemName: 'gift', point: 100, at: now, no: '1' }]
    });
    const meta = document.getElementById('supportTimelineGiftMeta');
    const before = { hidden: meta.hidden, text: meta.textContent };
    paint({ liveId: 'lv1', capturedAt: now + 1, rows: [], allHidden: true });
    const after = { hidden: meta.hidden, text: meta.textContent, body: document.getElementById('supportTimelineBody').textContent };
    console.log('GIFT', JSON.stringify({ before, after }));
    expect(before.hidden).toBe(false);
    expect(after.hidden).toBe(true);
  });
});
