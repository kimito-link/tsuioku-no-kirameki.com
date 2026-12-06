import { describe, it, expect } from 'vitest';
import { venueStandalonePlatform } from './venuePagePlatform.js';
import { buildVenueStatStripModel } from '../venueStatStrip.js';

const sp = (q) => new URLSearchParams(q);

describe('別窓の会場はサービスを先に決める(2026-12-05 PC 実測: Twitch・Kick で最初ニコ生の帯が出た)', () => {
  it('?pf= があればそれを使う', () => {
    expect(venueStandalonePlatform(sp('lv=lv123456789012&pf=twitch'))).toBe('twitch');
    expect(venueStandalonePlatform(sp('lv=lv123456789012&pf=kick'))).toBe('kick');
    expect(venueStandalonePlatform(sp('lv=lv123456789012&pf=twitcasting'))).toBe('twitcasting');
  });
  it('形の悪い ?pf= は使わない', () => {
    expect(venueStandalonePlatform(sp('lv=lv1&pf=<x>'))).toBe('');
  });
  it('?vid= の配信キーからも決める(YouTube の動画 id は youtube)', () => {
    expect(venueStandalonePlatform(sp('vid=tw.zerost_s.123456789'))).toBe('twitch');
    expect(venueStandalonePlatform(sp('vid=jNQXAC9IVRw'))).toBe('youtube');
  });
  it('どちらも無ければ空(ニコ生の別窓は今まで通り)', () => {
    expect(venueStandalonePlatform(sp('lv=lv123456789012'))).toBe('');
  });
  it('決めたサービスなら最初の帯にニコ生の項目が出ない', () => {
    for (const p of ['twitch', 'kick', 'twitcasting']) {
      const labels = buildVenueStatStripModel(null, { platform: venueStandalonePlatform(sp(`lv=lv1&pf=${p}`)) }).items.map((i) => i.label);
      expect(labels).not.toContain('推定同時接続');
      expect(labels).not.toContain('来場者数');
      expect(labels).not.toContain('広告pt');
    }
  });
});
