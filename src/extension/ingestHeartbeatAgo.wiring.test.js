import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatAgoLabel } from '../lib/cardFreshnessNote.js';

const popup = readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8');
const heartbeat = popup.slice(popup.indexOf('async function updateIngestHeartbeatDisplay'), popup.indexOf('最終取り込み ${ageLabel}（しばらく'));

describe('ポップアップ「最終取り込み」の経過は、数日前でも日で読める', () => {
  it('経過の言い方は共有の formatAgoLabel で作る(自前の秒/分/時間だけの組み立てに戻さない)', () => {
    expect(heartbeat).toContain('const ageLabel = formatAgoLabel(ageSec * 1000);');
    expect(heartbeat).not.toMatch(/Math\.floor\(ageSec \/ 3600\)\}時間前/);
  });
  it('3日前の取り込みは「72時間前」でなく「3日前」', () => {
    expect(formatAgoLabel(72 * 3_600_000)).toBe('3日前');
    expect(formatAgoLabel(5 * 3_600_000)).toBe('5時間前');
    expect(formatAgoLabel(12 * 60_000)).toBe('12分前');
  });
});
