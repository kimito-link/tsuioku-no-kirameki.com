import { describe, expect, it } from 'vitest';
import { TRIAL_MS } from './supporterLicense.js';
import { FREE_FEATURES_LINE, supporterLockPitch, supporterPriceLine, supporterStatusNotice } from './supporterUpsell.js';

describe('supporterStatusNotice(書き出し後のお試し・猶予のお知らせ)', () => {
  it('お試し中は残り日数と終わる日、料金表どおりの金額を出す', () => {
    const first = Date.UTC(2026, 11, 1, 3, 0, 0); // 2026-12-01 12:00 JST
    const n = supporterStatusNotice({ reason: 'trial', trialDaysLeft: 10, firstSeenAtMs: first });
    expect(n?.tone).toBe('info');
    expect(n?.title).toContain('あと10日');
    expect(n?.text).toContain('2026年12月15日まで');
    expect(n?.text).toContain('月額 980円（税込）');
    expect(n?.text).toContain('年額 9,800円（税込）');
    expect(n?.text).toContain(FREE_FEATURES_LINE);
    expect(first + TRIAL_MS).toBe(Date.UTC(2026, 11, 15, 3, 0, 0));
  });

  it('残り3日以下は目立たせる', () => {
    expect(supporterStatusNotice({ reason: 'trial', trialDaysLeft: 3 })?.tone).toBe('urgent');
    expect(supporterStatusNotice({ reason: 'trial', trialDaysLeft: 1 })?.title).toBe('お試しは あと1日 です');
  });

  it('初めてレポートができた日が分からなければ日付を作らない', () => {
    const n = supporterStatusNotice({ reason: 'trial', trialDaysLeft: 5 });
    expect(n?.text).not.toMatch(/月\d+日まで/);
  });

  it('猶予中は期限切れを知らせる', () => {
    expect(supporterStatusNotice({ reason: 'grace' })?.tone).toBe('urgent');
  });

  it('サポーター・開発用・確かめられない・関所が開いている・判定なしには出さない', () => {
    for (const reason of ['licensed', 'dev_build', 'unverifiable', 'gate_open', 'locked']) {
      expect(supporterStatusNotice({ reason, trialDaysLeft: 5 })).toBeNull();
    }
    expect(supporterStatusNotice(null)).toBeNull();
    expect(supporterStatusNotice({ reason: 'trial', trialDaysLeft: 0 })).toBeNull();
  });
});

describe('supporterLockPitch(お試しが終わった人への案内)', () => {
  it('ニコ生はギフトの言葉', () => {
    const p = supporterLockPitch('niconico');
    expect(p.items.join('\n')).toContain('ギフトを贈ってくれた人');
    expect(p.items.join('\n')).not.toContain('スーパーチャット');
    expect(p.price).toBe(supporterPriceLine());
  });

  it('YouTube はスーパーチャット・メンバー、Twitch は Bits・サブスク', () => {
    expect(supporterLockPitch('youtube').items.join('\n')).toContain('スーパーチャット・メンバー');
    expect(supporterLockPitch('twitch').items.join('\n')).toContain('Bits・サブスク');
  });

  it('ギフトの章が無い ABEMA ではギフトの行を出さない', () => {
    const text = supporterLockPitch('abema').items.join('\n');
    expect(text).not.toMatch(/ギフト|記録と、公式の単価/);
    expect(text).toContain('初めて書いてくれた人');
  });

  it('サービスが分からなければ特定のサービスの言葉を使わない', () => {
    const text = supporterLockPitch('').items.join('\n');
    expect(text).toContain('ギフト・投げ銭');
  });
});
