import { describe, expect, it } from 'vitest';
import { platformOfRecordKey } from './recordKeyPlatform.js';
import { serviceOfStreamKey } from '../youtube/ytPanelStreamDiag.js';
import { mediaKitWordingPlatformId } from './platformMetrics.js';

describe('platformOfRecordKey(記録の鍵 → サービス)', () => {
  it('録画の鍵はそのサービス(YouTube にしない)', () => {
    expect(platformOfRecordKey('twvod:2345678901')?.id).toBe('twitch');
    expect(platformOfRecordKey('kkvod:xqc/abcde-12345')?.id).toBe('kick');
    expect(platformOfRecordKey('tcmov:someone/812345678')?.id).toBe('twitcasting');
    expect(platformOfRecordKey('abep:90-2069_s1_p2')?.id).toBe('abema');
    expect(platformOfRecordKey('ttvid:someone/7300000000000000000')?.id).toBe('tiktok');
  });

  it('配信キーは今までどおり', () => {
    expect(platformOfRecordKey('kk.someone.123')?.id).toBe('kick');
  });

  it('YouTube の動画 ID・空・知らない鍵は null(YouTube 扱いのまま)', () => {
    expect(platformOfRecordKey('dQw4w9WgXcQ')).toBeNull();
    expect(platformOfRecordKey('')).toBeNull();
    expect(platformOfRecordKey(undefined)).toBeNull();
    expect(platformOfRecordKey('twvod:abc')).toBeNull();
  });
});

describe('serviceOfStreamKey(横の欄の計器・古い画面の判定)', () => {
  it('Twitch の録画を YouTube と取り違えない', () => {
    expect(serviceOfStreamKey('twvod:2345678901')).toBe('twitch');
    expect(serviceOfStreamKey('kkvod:xqc/abcde-12345')).toBe('kick');
    expect(serviceOfStreamKey('dQw4w9WgXcQ')).toBe('youtube');
  });
});

describe('分析レポートの言葉のサービス(mediaKitWordingPlatformId + platformOfRecordKey)', () => {
  /** @param {string} key */
  const pick = (key) => mediaKitWordingPlatformId({ exportLv: 'lv900000000001', videoIdForLv: () => key, platformOfKey: platformOfRecordKey });
  it('録画の分析はそのサービスの言葉(YouTube の言葉にしない)', () => {
    expect(pick('twvod:2345678901')).toBe('twitch');
    expect(pick('kkvod:xqc/abcde-12345')).toBe('kick');
  });
  it('YouTube の動画は今まで通り youtube', () => {
    expect(pick('dQw4w9WgXcQ')).toBe('youtube');
  });
});
