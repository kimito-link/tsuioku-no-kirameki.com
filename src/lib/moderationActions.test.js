import { describe, it, expect } from 'vitest';
import { moderationPlanOf, moderationCommandOf, isModerationCommandText, MODERATION_RULES } from './moderationActions.js';
import { moderationTargetOf, setModerationTargetResolver } from './moderationTarget.js';

describe('moderationActions(その場の BAN の正本)', () => {
  it('Twitch はチャットのコマンド。タイムアウトは秒・取り消しあり', () => {
    const t = { platform: 'twitch', login: 'bad_guy' };
    expect(moderationPlanOf(t)).toMatchObject({ how: 'chat-command', canUndo: true });
    expect(moderationCommandOf(t, 'timeout')).toBe('/timeout bad_guy 600');
    expect(moderationCommandOf(t, 'ban')).toBe('/ban bad_guy');
    expect(moderationCommandOf(t, 'untimeout')).toBe('/untimeout bad_guy');
    expect(moderationCommandOf(t, 'unban')).toBe('/unban bad_guy');
  });

  it('Kick はタイムアウトが分・取り消しは /unban', () => {
    const t = { platform: 'kick', login: 'BadGuy' };
    expect(moderationCommandOf(t, 'timeout')).toBe('/timeout BadGuy 10');
    expect(moderationCommandOf(t, 'untimeout')).toBe('/unban BadGuy');
  });

  it('名前に空白や / を混ぜて別のコマンドを打たせない', () => {
    for (const login of ['a b', 'x /mod me', '/ban', '', 'ab']) {
      expect(moderationCommandOf({ platform: 'twitch', login }, 'ban')).toBe('');
    }
    expect(moderationPlanOf({ platform: 'twitch', login: 'x y' }).how).toBe('none');
    expect(moderationCommandOf({ platform: 'twitch', login: 'ok_name' }, /** @type {any} */ ('mod'))).toBe('');
  });

  it('チャットのコマンドは Twitch・Kick だけ(YouTube・ニコ生には打たない)', () => {
    for (const platform of Object.keys(MODERATION_RULES)) {
      const cmd = moderationCommandOf({ platform, login: 'some_user' }, 'ban');
      expect(Boolean(cmd)).toBe(platform === 'twitch' || platform === 'kick');
    }
  });

  it('受け手の確かめは正本から作れる形だけ通す', () => {
    expect(isModerationCommandText('twitch', '/ban bad_guy')).toBe(true);
    expect(isModerationCommandText('twitch', '/timeout bad_guy 600')).toBe(true);
    expect(isModerationCommandText('twitch', '/timeout bad_guy 99999')).toBe(false);
    expect(isModerationCommandText('twitch', 'こんにちは')).toBe(false);
    expect(isModerationCommandText('youtube', '/ban bad_guy')).toBe(false);
    expect(isModerationCommandText('kick', '/mod bad_guy')).toBe(false);
  });

  it('YouTube は名前で公式メニュー・ほかはページ・ABEMA と匿名は出さない', () => {
    expect(moderationPlanOf({ platform: 'youtube', name: '@abc' }).how).toBe('chat-menu');
    expect(moderationPlanOf({ platform: 'youtube', name: '' }).how).toBe('none');
    expect(moderationPlanOf({ platform: 'tiktok', url: 'https://www.tiktok.com/@abc' }).how).toBe('open-page');
    expect(moderationPlanOf({ platform: 'tiktok', url: 'javascript:alert(1)' }).how).toBe('none');
    expect(moderationPlanOf({ platform: 'abema', url: 'https://abema.tv/x' }).how).toBe('none');
    expect(moderationPlanOf({ platform: 'niconico', anonymous: true }).how).toBe('none');
    expect(moderationPlanOf({ platform: 'niconico', login: '123' }).how).toBe('guide');
  });
});

describe('moderationTarget(横の欄の人 → 相手)', () => {
  it('ニコ生の数字 ID と匿名', () => {
    expect(moderationTargetOf('12345', 'たろう')).toMatchObject({ platform: 'niconico', url: 'https://www.nicovideo.jp/user/12345' });
    expect(moderationTargetOf('a:xyz', '')).toMatchObject({ platform: 'niconico', anonymous: true });
  });

  it('登録された決め手が先(ほかのサービスの内部 ID)', () => {
    setModerationTargetResolver((uid) => (uid === '8000000001' ? { platform: 'twitch', login: 'bad_guy' } : null));
    try {
      expect(moderationTargetOf('8000000001', 'Bad')).toEqual({ platform: 'twitch', login: 'bad_guy' });
    } finally {
      setModerationTargetResolver(null);
    }
  });
});
