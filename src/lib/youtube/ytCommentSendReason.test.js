import { describe, it, expect } from 'vitest';
import { ytCommentSendReasonText } from './ytCommentSendReason.js';

describe('YouTube へ送れなかった理由の日本語', () => {
  it('知っている理由は日本語・知らない理由は空', () => {
    expect(ytCommentSendReasonText('not-signed-in')).toContain('ログイン');
    expect(ytCommentSendReasonText('zzz')).toBe('');
    expect(ytCommentSendReasonText('value-not-set', '', 'showroom')).toContain('公式の入力欄');
    expect(ytCommentSendReasonText('value-not-set', '', 'showroom')).toContain('SHOWROOM');
  });
  it('制限中はログインと言わず、YouTube の案内文を添える', () => {
    const t = ytCommentSendReasonText('chat-restricted', 'メンバー限定モードです');
    expect(t).not.toContain('ログイン');
    expect(t).toContain('メンバー限定モードです');
  });
  it('Twitch の still-in-box は YouTube ではなく Twitch 側と出す', () => {
    const t = ytCommentSendReasonText('still-in-box', '', 'twitch');
    expect(t).toContain('Twitch 側の画面を確認してください');
    expect(t).not.toContain('YouTube');
    expect(ytCommentSendReasonText('chat-rules', '', 'twitch')).toContain('Twitch のチャットルールに同意');
    const k = ytCommentSendReasonText('value-not-set', '', 'kick');
    expect(k).toContain('Kick 側');
    expect(k).not.toContain('YouTube');
    const kh = ytCommentSendReasonText('input-hidden', '', 'kick');
    expect(kh).toContain('隠れていて');
    expect(kh).toContain('Kick 側');
  });
});
