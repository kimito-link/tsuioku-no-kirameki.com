/**
 * ライブの横の欄の「場の空気」帯の配線。
 * 視聴者の行動ボードをライブで再表示しないことと、既存のレーン鏡の描画周期から呼ぶことを固定する。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
}

describe('ライブ横欄の場の空気の配線', () => {
  const popup = read('src/extension/popup-entry.js');

  it('既存の paintLiveStatCardsAtmosphere を、レーン鏡の publish と受動の鏡読みから呼ぶ', () => {
    expect(popup).toContain("import { paintLiveStatCardsAtmosphere } from '../lib/atmosphereBalanceRender.js'");
    const publish = popup.split('function publishLaneMirror(input)')[1] || '';
    const publishHead = publish.slice(0, 600);
    expect(publishHead).toContain('paintLiveStatCardsAtmosphere(document, atmSnap ? { atmosphere: atmSnap } : (input && input.buckets), atmSnap ? { peopleRows: STORY_SOURCE_STATE.storageRowsForCurrentLive } : {})'); // 2026-12-08 ネガティブ寄りの人(設定で ON)は横の欄の記録から
    expect(publishHead).not.toContain('if (INLINE_SIDE_PANEL) {'); // ニコ生の POP にも出す(画面で分けない)
    expect(publishHead.indexOf('paintLiveStatCardsAtmosphere')).toBeLessThan(publishHead.indexOf('_laneMirrorPacer.gate'));
    const passive = popup.split('async function applyLaneMirrorForPassive()')[1] || '';
    expect(passive.slice(0, 2500)).toContain('paintLiveStatCardsAtmosphere(document, snap)');
  });

  it('ライブ配信の視聴者の行動ボードは、動画専用のまま出さない', () => {
    expect(popup).toMatch(/sources:\s*'video'/);
    expect(popup).toMatch(/ライブ配信には視聴者の行動ボードを出さない/);
  });

  it('popup-entry.js は 21,935 行を超えない', () => {
    const lines = popup.endsWith('\n') ? popup.slice(0, -1).split('\n') : popup.split('\n');
    expect(lines.length).toBeLessThanOrEqual(21935);
  });
});
