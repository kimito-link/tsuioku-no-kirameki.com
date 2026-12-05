import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../../extension/marketing-export.html', import.meta.url), 'utf8');
const entry = readFileSync(new URL('../extension/marketing-export-entry.js', import.meta.url), 'utf8');

describe('サポーター案内の配線(書き出し画面)', () => {
  it('書き出し後の画面にお試しのお知らせ枠があり、完了時に塗る', () => {
    for (const id of ['mktDoneSupporter', 'mktDoneSupporterTitle', 'mktDoneSupporterText', 'mktDoneSupporterBtn']) {
      expect(html).toContain(`id="${id}"`);
    }
    const done = entry.slice(entry.indexOf('function showDoneStage'), entry.indexOf('function showErrorStage'));
    expect(done).toContain('paintSupporterStatusNotice()');
  });

  it('関所の画面はサービスの言葉の一覧と料金を塗る', () => {
    expect(html).toContain('id="mktLockList"');
    expect(html).toContain('id="mktLockPrice"');
    const lock = entry.slice(entry.indexOf('function showLockStage'));
    expect(lock.slice(0, 600)).toContain('paintLockPitch(lid)');
  });

  it('関所の既定の文に特定サービスの言葉(スパチャ)を使わない', () => {
    const lockHtml = html.slice(html.indexOf('<section id="mktLockStage">'));
    expect(lockHtml.slice(0, 800)).not.toContain('スパチャ');
  });
});
