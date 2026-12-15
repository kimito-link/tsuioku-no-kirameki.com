import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWatchUrlFromBroadcastId, isBroadcastId } from './broadcastUrl.js';
import {
  NLS_LIVE_CHANNEL_SWITCH_TYPE,
  buildLiveChannelSwitchPayload,
  extractSwitchedLiveIdFromMessage,
  isLiveChannelSwitchMessageValid
} from './liveChannelSwitch.js';

/**
 * チャンネル放送（/watch/ch…）のタブでも、watch ページ内パネルが自タブの放送 ID を持つこと。
 * lv だけを通していた頃は、ch タブのパネルが自分の ID を受け取れず、
 * 「今いるウィンドウの前面タブ」の放送（別の配信）を表示していた。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

describe('放送 ID の判定と watch URL 組み立て', () => {
  it('lv と ch の両方を放送 ID として通す', () => {
    expect(isBroadcastId('lv350229229')).toBe(true);
    expect(isBroadcastId('ch2646440')).toBe(true);
    expect(isBroadcastId('CH2646440')).toBe(true);
  });

  it('ID 以外は通さない', () => {
    expect(isBroadcastId('')).toBe(false);
    expect(isBroadcastId(null)).toBe(false);
    expect(isBroadcastId('lv')).toBe(false);
    expect(isBroadcastId('co123')).toBe(false);
    expect(isBroadcastId('lv123abc')).toBe(false);
    expect(isBroadcastId('https://live.nicovideo.jp/watch/lv1')).toBe(false);
  });

  it('ch からも watch URL を組み立てる', () => {
    expect(buildWatchUrlFromBroadcastId('ch2646440')).toBe(
      'https://live.nicovideo.jp/watch/ch2646440'
    );
    expect(buildWatchUrlFromBroadcastId(' LV42 ')).toBe('https://live.nicovideo.jp/watch/lv42');
    expect(buildWatchUrlFromBroadcastId('co1')).toBe('');
  });
});

describe('配信切替の通知は ch でも届く', () => {
  it('ch への切替 payload を組み立て、受け側も受け付ける', () => {
    const p = buildLiveChannelSwitchPayload('CH2646440', 'n1');
    expect(p).toMatchObject({ type: NLS_LIVE_CHANNEL_SWITCH_TYPE, lv: 'ch2646440', nonce: 'n1' });
    const ev = { data: p };
    expect(isLiveChannelSwitchMessageValid(ev, 'n1')).toBe(true);
    expect(extractSwitchedLiveIdFromMessage(ev)).toBe('ch2646440');
  });

  it('大文字や空白まじりの生値は受け側で弾く（送る側は正規化済みを送る）', () => {
    expect(
      isLiveChannelSwitchMessageValid(
        { data: { type: NLS_LIVE_CHANNEL_SWITCH_TYPE, nonce: 'n1', lv: 'CH1' } },
        'n1'
      )
    ).toBe(false);
    expect(
      isLiveChannelSwitchMessageValid(
        { data: { type: NLS_LIVE_CHANNEL_SWITCH_TYPE, nonce: 'n1', lv: ' lv1' } },
        'n1'
      )
    ).toBe(false);
  });
});

describe('配線: パネルへ渡す自タブ ID が ch でも落ちない', () => {
  it('content-entry は iframe の lv= に ch も載せる', () => {
    const content = read('src/extension/content-entry.js');
    expect(content).toContain("if (isBroadcastId(ownLv)) u.searchParams.set('lv', ownLv);");
    expect(content).not.toContain("if (/^lv\\d+$/.test(ownLv)) u.searchParams.set('lv', ownLv);");
  });

  it('popup-entry は自タブ watch URL を ch からも組み立てる', () => {
    const popup = read('src/extension/popup-entry.js');
    const i = popup.indexOf('function buildInlineOwnWatchUrlFromLv(lv) {');
    expect(i).toBeGreaterThan(0);
    const block = popup.slice(i, popup.indexOf('\n}', i));
    expect(block).toContain('buildWatchUrlFromBroadcastId(lv)');
  });
});
