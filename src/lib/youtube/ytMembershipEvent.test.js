import { describe, it, expect } from 'vitest';
import {
  parseYtMemberMonths,
  ytMembershipEventFromHeader,
  isYtMemberMilestoneRow,
  ytMembershipRowLabel,
} from './ytMembershipEvent.js';

describe('parseYtMemberMonths', () => {
  it('YouTube の書き方(日本語・英語)から月数を読む', () => {
    expect(parseYtMemberMonths('メンバー歴 12 か月')).toBe(12);
    expect(parseYtMemberMonths('Member for 1 month')).toBe(1);
    expect(parseYtMemberMonths('Member for 17 months')).toBe(17);
  });

  it('年が書いてあれば月にする(バッジの書き方「メンバー（1 年 2 か月）」と同じ形)', () => {
    expect(parseYtMemberMonths('メンバー歴 1 年 2 か月')).toBe(14);
    expect(parseYtMemberMonths('メンバー歴 2 年')).toBe(24);
    expect(parseYtMemberMonths('Member for 1 year 3 months')).toBe(15);
  });

  it('数が無ければ 0', () => {
    expect(parseYtMemberMonths('')).toBe(0);
    expect(parseYtMemberMonths('メンバー')).toBe(0);
  });
});

describe('ytMembershipEventFromHeader', () => {
  it('上の行が空なら加入、あれば継続(メンバー歴)', () => {
    expect(ytMembershipEventFromHeader('')).toEqual({ subEvent: 'sub' });
    expect(ytMembershipEventFromHeader('  ')).toEqual({ subEvent: 'sub' });
    expect(ytMembershipEventFromHeader('メンバー歴 6 か月')).toEqual({ subEvent: 'resub', subMonths: 6 });
    expect(ytMembershipEventFromHeader('عضو منذ شهر')).toEqual({ subEvent: 'resub' });
  });
});

describe('isYtMemberMilestoneRow / ytMembershipRowLabel', () => {
  it('YouTube のメンバー歴の行だけ。Twitch の再サブ・古い行は違う', () => {
    expect(isYtMemberMilestoneRow({ kind: 'membership', subEvent: 'resub', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa' })).toBe(true);
    expect(isYtMemberMilestoneRow({ ytKind: 'membership', subEvent: 'resub' })).toBe(true);
    expect(isYtMemberMilestoneRow({ ytKind: 'membership', subEvent: 'resub', ytPlatform: 'youtube' })).toBe(true);
    expect(isYtMemberMilestoneRow({ kind: 'membership', subEvent: 'resub', channelId: 'tw:1' })).toBe(false);
    expect(isYtMemberMilestoneRow({ ytKind: 'membership', subEvent: 'resub', ytPlatform: 'twitch' })).toBe(false);
    expect(isYtMemberMilestoneRow({ kind: 'membership' })).toBe(false);
    expect(isYtMemberMilestoneRow({ kind: 'membership', subEvent: 'sub' })).toBe(false);
    expect(isYtMemberMilestoneRow(null)).toBe(false);
  });

  it('呼び名: メンバー歴は月数つき、ほかはメンバー加入', () => {
    expect(ytMembershipRowLabel({ kind: 'membership', subEvent: 'resub', subMonths: 12 })).toBe('メンバー歴 12 か月');
    expect(ytMembershipRowLabel({ kind: 'membership', subEvent: 'resub' })).toBe('メンバー歴');
    expect(ytMembershipRowLabel({ kind: 'membership', subEvent: 'sub' })).toBe('メンバー加入');
    expect(ytMembershipRowLabel({ kind: 'membership' })).toBe('メンバー加入');
  });
});
