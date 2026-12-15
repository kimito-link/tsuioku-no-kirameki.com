import { describe, it, expect } from 'vitest';
import {
  YT_LANES,
  YT_LANE_RULES,
  assignYtCommentLane,
  groupYtCommentsByLane,
} from './ytLaneAssign.js';

describe('YT_LANES / YT_LANE_RULES constants', () => {
  it('exposes the three lane ids', () => {
    expect(YT_LANES).toEqual({
      RINKU: 'rinku',
      KONTA: 'konta',
      TANUNEE: 'tanunee',
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(YT_LANES)).toBe(true);
  });

  it('YT_LANE_RULES is frozen with 3 rules in rinku / konta / tanunee order', () => {
    expect(Object.isFrozen(YT_LANE_RULES)).toBe(true);
    expect(YT_LANE_RULES).toHaveLength(3);
    expect(YT_LANE_RULES.map((r) => r.lane)).toEqual(['rinku', 'konta', 'tanunee']);
  });

  it('rinku rule describes owner / moderator and is not default', () => {
    const rule = YT_LANE_RULES[0];
    expect(rule.characterName).toBe('りんく');
    expect(rule.roleLabel).toBe('配信者視点');
    expect(rule.description).toBe('配信者本人・モデレーター');
    expect(rule.badges).toEqual(['owner', 'moderator']);
    expect(rule.kinds).toEqual([]);
    expect(rule.includeSupporterChannels).toBe(false);
    expect(rule.isDefault).toBe(false);
    expect(Object.isFrozen(rule.badges)).toBe(true);
    expect(Object.isFrozen(rule.kinds)).toBe(true);
  });

  it('konta rule describes member / paid kinds and supporter channels', () => {
    const rule = YT_LANE_RULES[1];
    expect(rule.characterName).toBe('こん太');
    expect(rule.roleLabel).toBe('ファン視点');
    expect(rule.badges).toEqual(['member']);
    expect(rule.kinds).toEqual([
      'superchat',
      'sticker',
      'membership',
      'membership_gift',
      'yt_gift',
    ]);
    expect(rule.includeSupporterChannels).toBe(true);
    expect(rule.isDefault).toBe(false);
    expect(Object.isFrozen(rule.badges)).toBe(true);
    expect(Object.isFrozen(rule.kinds)).toBe(true);
  });

  it('tanunee rule is the default with no badges / kinds', () => {
    const rule = YT_LANE_RULES[2];
    expect(rule.characterName).toBe('たぬ姉');
    expect(rule.roleLabel).toBe('案内役');
    expect(rule.badges).toEqual([]);
    expect(rule.kinds).toEqual([]);
    expect(rule.includeSupporterChannels).toBe(false);
    expect(rule.isDefault).toBe(true);
  });
});

describe('assignYtCommentLane - invalid / empty item', () => {
  it('returns tanunee for null / undefined', () => {
    expect(assignYtCommentLane(null)).toBe('tanunee');
    expect(assignYtCommentLane(undefined)).toBe('tanunee');
    expect(assignYtCommentLane()).toBe('tanunee');
  });

  it('returns tanunee for non-object primitives', () => {
    expect(assignYtCommentLane('owner')).toBe('tanunee');
    expect(assignYtCommentLane('')).toBe('tanunee');
    expect(assignYtCommentLane(0)).toBe('tanunee');
    expect(assignYtCommentLane(123)).toBe('tanunee');
    expect(assignYtCommentLane(true)).toBe('tanunee');
    expect(assignYtCommentLane(false)).toBe('tanunee');
    expect(assignYtCommentLane(NaN)).toBe('tanunee');
  });

  it('returns tanunee for empty object and empty array item', () => {
    expect(assignYtCommentLane({})).toBe('tanunee');
    expect(assignYtCommentLane([])).toBe('tanunee');
    expect(assignYtCommentLane({ badges: [], kind: 'text', channelId: '' })).toBe('tanunee');
  });

  it('returns tanunee for unrelated fields only', () => {
    expect(assignYtCommentLane({ text: 'テストコメント🎉', name: 'テストユーザー１' })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['verified'] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['subscriber', 'verified', '🎉'] })).toBe('tanunee');
  });
});

describe('assignYtCommentLane - rinku by broadcaster channel', () => {
  it('matches when channelId equals broadcasterChannelId', () => {
    expect(
      assignYtCommentLane({ channelId: 'ch-test-1' }, { broadcasterChannelId: 'ch-test-1' }),
    ).toBe('rinku');
  });

  it('does not match when ids differ', () => {
    expect(
      assignYtCommentLane({ channelId: 'ch-test-1' }, { broadcasterChannelId: 'ch-test-2' }),
    ).toBe('tanunee');
  });

  it('does not match when both ids are empty strings', () => {
    expect(assignYtCommentLane({ channelId: '' }, { broadcasterChannelId: '' })).toBe('tanunee');
    expect(assignYtCommentLane({}, {})).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: '' }, {})).toBe('tanunee');
  });

  it('does not match when only one side is empty / missing / null', () => {
    expect(assignYtCommentLane({ channelId: 'ch-test-1' }, { broadcasterChannelId: '' })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: '' }, { broadcasterChannelId: 'ch-test-1' })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: null }, { broadcasterChannelId: 'ch-test-1' })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 'ch-test-1' }, { broadcasterChannelId: null })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: undefined }, { broadcasterChannelId: undefined })).toBe('tanunee');
  });

  it('is case-sensitive for channel ids', () => {
    expect(
      assignYtCommentLane({ channelId: 'Ch-Test-1' }, { broadcasterChannelId: 'ch-test-1' }),
    ).toBe('tanunee');
    expect(
      assignYtCommentLane({ channelId: 'CH-TEST-1' }, { broadcasterChannelId: 'ch-test-1' }),
    ).toBe('tanunee');
  });

  it('does not trim whitespace in channel ids', () => {
    expect(
      assignYtCommentLane({ channelId: ' ch-test-1 ' }, { broadcasterChannelId: 'ch-test-1' }),
    ).toBe('tanunee');
    expect(
      assignYtCommentLane({ channelId: ' ch-test-1' }, { broadcasterChannelId: ' ch-test-1' }),
    ).toBe('rinku');
  });

  it('stringifies numeric channel ids before comparing', () => {
    expect(assignYtCommentLane({ channelId: 123 }, { broadcasterChannelId: '123' })).toBe('rinku');
    expect(assignYtCommentLane({ channelId: '123' }, { broadcasterChannelId: 123 })).toBe('rinku');
    expect(assignYtCommentLane({ channelId: 0 }, { broadcasterChannelId: '0' })).toBe('tanunee');
  });

  it('matches full-width, emoji and huge ids only when exactly equal', () => {
    expect(
      assignYtCommentLane({ channelId: 'ｃｈ－テスト' }, { broadcasterChannelId: 'ｃｈ－テスト' }),
    ).toBe('rinku');
    expect(
      assignYtCommentLane({ channelId: 'ch-🎉-1' }, { broadcasterChannelId: 'ch-🎉-1' }),
    ).toBe('rinku');
    expect(
      assignYtCommentLane({ channelId: 'ＯＷＮＥＲ' }, { broadcasterChannelId: 'owner' }),
    ).toBe('tanunee');
    const huge = `ch-${'a'.repeat(10000)}`;
    expect(assignYtCommentLane({ channelId: huge }, { broadcasterChannelId: huge })).toBe('rinku');
    expect(assignYtCommentLane({ channelId: huge }, { broadcasterChannelId: `${huge}x` })).toBe('tanunee');
  });
});

describe('assignYtCommentLane - rinku by badges', () => {
  it('matches owner / moderator case-insensitively', () => {
    expect(assignYtCommentLane({ badges: ['owner'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['moderator'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['OWNER'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['Moderator'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['MoDeRaToR'] })).toBe('rinku');
  });

  it('rinku wins over konta when both badges are present', () => {
    expect(assignYtCommentLane({ badges: ['MODERATOR', 'member'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['member', 'owner'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['member'], kind: 'superchat' })).toBe('konta');
  });

  it('rinku badge wins over konta kind', () => {
    expect(assignYtCommentLane({ badges: ['owner'], kind: 'superchat' })).toBe('rinku');
    expect(assignYtCommentLane({ badges: ['moderator'], kind: 'membership' })).toBe('rinku');
  });

  it('treats null / undefined / falsy badge elements as empty string', () => {
    expect(assignYtCommentLane({ badges: [null, 'OWNER'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: [undefined, 'moderator'] })).toBe('rinku');
    expect(assignYtCommentLane({ badges: [null] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: [undefined] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: [0, false, ''] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['', null, undefined] })).toBe('tanunee');
  });

  it('stringifies non-string badge elements without matching rinku / konta', () => {
    expect(assignYtCommentLane({ badges: [123, true] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: [{}] })).toBe('tanunee');
  });

  it('ignores badges when it is not an array', () => {
    expect(assignYtCommentLane({ badges: 'owner' })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: 'moderator' })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: null })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: undefined })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: 123 })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: { 0: 'owner' } })).toBe('tanunee');
  });

  it('does not trim badge values and does not match full-width badges', () => {
    expect(assignYtCommentLane({ badges: [' owner'] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['owner '] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['ＯＷＮＥＲ'] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['ｏｗｎｅｒ'] })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: ['🎉owner'] })).toBe('tanunee');
  });
});

describe('assignYtCommentLane - konta by badges / kind / supporter', () => {
  it('matches member badge case-insensitively', () => {
    expect(assignYtCommentLane({ badges: ['member'] })).toBe('konta');
    expect(assignYtCommentLane({ badges: ['MEMBER'] })).toBe('konta');
    expect(assignYtCommentLane({ badges: ['Member'] })).toBe('konta');
    expect(assignYtCommentLane({ badges: ['verified', 'member'] })).toBe('konta');
    expect(assignYtCommentLane({ badges: [' member'] })).toBe('tanunee');
  });

  it('matches all konta kinds case-insensitively', () => {
    expect(assignYtCommentLane({ kind: 'superchat' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'SUPERCHAT' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'SuperChat' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'sticker' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'STICKER' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'membership' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'Membership' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'membership_gift' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'MEMBERSHIP_GIFT' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'yt_gift' })).toBe('konta');
    expect(assignYtCommentLane({ kind: 'YT_GIFT' })).toBe('konta');
  });

  it('defaults kind to text for missing / empty / falsy kind', () => {
    expect(assignYtCommentLane({ kind: '' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: null })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: undefined })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 0 })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: false })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'text' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'TEXT' })).toBe('tanunee');
  });

  it('does not match near-miss kinds', () => {
    expect(assignYtCommentLane({ kind: 'superchat ' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: ' superchat' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'super_chat' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'membershipgift' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'gift' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: '🎉' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 'ｓｕｐｅｒｃｈａｔ' })).toBe('tanunee');
    expect(assignYtCommentLane({ kind: 123 })).toBe('tanunee');
  });

  it('matches supporter channel via array', () => {
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: ['s'] })).toBe('konta');
    expect(
      assignYtCommentLane({ channelId: 'ch-sup-1' }, { supporterChannelIds: ['other', 'ch-sup-1'] }),
    ).toBe('konta');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: [] })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: ['other'] })).toBe('tanunee');
  });

  it('matches supporter channel via Set', () => {
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: new Set(['s']) })).toBe('konta');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: new Set() })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: new Set(['other']) })).toBe('tanunee');
  });

  it('ignores supporter list when it is neither Set nor array', () => {
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: 's' })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: 123 })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: null })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, { supporterChannelIds: { has: () => true } })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' }, {})).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 's' })).toBe('tanunee');
  });

  it('does not match supporter when channelId is empty, even if list contains empty string', () => {
    expect(assignYtCommentLane({ channelId: '' }, { supporterChannelIds: [''] })).toBe('tanunee');
    expect(assignYtCommentLane({}, { supporterChannelIds: [''] })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: '' }, { supporterChannelIds: new Set(['']) })).toBe('tanunee');
  });

  it('supporter matching is exact and case-sensitive, with stringified channelId', () => {
    expect(assignYtCommentLane({ channelId: 'S' }, { supporterChannelIds: ['s'] })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: ' s' }, { supporterChannelIds: ['s'] })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 123 }, { supporterChannelIds: ['123'] })).toBe('konta');
    // supporter array elements are not stringified: numeric 123 does not match '123'
    expect(assignYtCommentLane({ channelId: 123 }, { supporterChannelIds: [123] })).toBe('tanunee');
    expect(assignYtCommentLane({ channelId: 'ch-🎉' }, { supporterChannelIds: ['ch-🎉'] })).toBe('konta');
  });

  it('rinku still wins over supporter konta', () => {
    expect(
      assignYtCommentLane(
        { channelId: 'ch-test-1' },
        { broadcasterChannelId: 'ch-test-1', supporterChannelIds: ['ch-test-1'] },
      ),
    ).toBe('rinku');
    expect(
      assignYtCommentLane(
        { channelId: 's', badges: ['owner'] },
        { supporterChannelIds: ['s'] },
      ),
    ).toBe('rinku');
  });

  it('handles huge supporter lists and huge badge arrays', () => {
    const supporters = Array.from({ length: 10000 }, (_, i) => `ch-sup-${i}`);
    expect(assignYtCommentLane({ channelId: 'ch-sup-9999' }, { supporterChannelIds: supporters })).toBe('konta');
    expect(assignYtCommentLane({ channelId: 'ch-sup-none' }, { supporterChannelIds: supporters })).toBe('tanunee');
    const badges = Array.from({ length: 1000 }, () => 'verified');
    expect(assignYtCommentLane({ badges })).toBe('tanunee');
    expect(assignYtCommentLane({ badges: [...badges, 'member'] })).toBe('konta');
  });
});

describe('groupYtCommentsByLane', () => {
  it('returns empty groups for non-array input', () => {
    const empty = { rinku: [], konta: [], tanunee: [] };
    expect(groupYtCommentsByLane(null)).toEqual(empty);
    expect(groupYtCommentsByLane(undefined)).toEqual(empty);
    expect(groupYtCommentsByLane()).toEqual(empty);
    expect(groupYtCommentsByLane('owner')).toEqual(empty);
    expect(groupYtCommentsByLane('')).toEqual(empty);
    expect(groupYtCommentsByLane(123)).toEqual(empty);
    expect(groupYtCommentsByLane(true)).toEqual(empty);
    expect(groupYtCommentsByLane({})).toEqual(empty);
    expect(groupYtCommentsByLane({ length: 1 })).toEqual(empty);
  });

  it('returns empty groups for an empty array', () => {
    expect(groupYtCommentsByLane([])).toEqual({ rinku: [], konta: [], tanunee: [] });
  });

  it('groups the documented example, skipping null', () => {
    const owner = { badges: ['owner'] };
    const sticker = { kind: 'sticker' };
    const plain = {};
    const result = groupYtCommentsByLane([owner, null, sticker, plain]);
    expect(result.rinku).toEqual([owner]);
    expect(result.konta).toEqual([sticker]);
    expect(result.tanunee).toEqual([plain]);
    expect(result.rinku).toHaveLength(1);
    expect(result.konta).toHaveLength(1);
    expect(result.tanunee).toHaveLength(1);
  });

  it('skips null / undefined / non-object elements but keeps object elements', () => {
    const plain = { text: 'テスト' };
    const arrItem = [];
    const result = groupYtCommentsByLane([null, undefined, 'owner', 123, true, plain, arrItem, NaN]);
    expect(result.rinku).toEqual([]);
    expect(result.konta).toEqual([]);
    expect(result.tanunee).toEqual([plain, arrItem]);
  });

  it('preserves original order within each lane', () => {
    const a = { id: 'a', badges: ['owner'] };
    const b = { id: 'b', kind: 'superchat' };
    const c = { id: 'c' };
    const d = { id: 'd', badges: ['moderator'] };
    const e = { id: 'e', badges: ['member'] };
    const f = { id: 'f', text: '全角テスト🎉' };
    const result = groupYtCommentsByLane([a, b, c, d, e, f]);
    expect(result.rinku).toEqual([a, d]);
    expect(result.konta).toEqual([b, e]);
    expect(result.tanunee).toEqual([c, f]);
  });

  it('keeps the same object references, not copies', () => {
    const a = { badges: ['owner'] };
    const result = groupYtCommentsByLane([a]);
    expect(result.rinku[0]).toBe(a);
  });

  it('passes opts through to lane assignment', () => {
    const broad = { channelId: 'ch-test-1' };
    const sup = { channelId: 'ch-sup-1' };
    const plain = { channelId: 'ch-other' };
    const result = groupYtCommentsByLane([broad, sup, plain], {
      broadcasterChannelId: 'ch-test-1',
      supporterChannelIds: ['ch-sup-1'],
    });
    expect(result.rinku).toEqual([broad]);
    expect(result.konta).toEqual([sup]);
    expect(result.tanunee).toEqual([plain]);

    const withSet = groupYtCommentsByLane([sup], {
      supporterChannelIds: new Set(['ch-sup-1']),
    });
    expect(withSet.konta).toEqual([sup]);
  });

  it('without opts, broadcaster / supporter items fall to tanunee', () => {
    const broad = { channelId: 'ch-test-1' };
    const sup = { channelId: 'ch-sup-1' };
    const result = groupYtCommentsByLane([broad, sup]);
    expect(result.tanunee).toEqual([broad, sup]);
    expect(result.rinku).toEqual([]);
    expect(result.konta).toEqual([]);
  });

  it('groups emoji / full-width content items as tanunee unless a rule matches', () => {
    const emoji = { text: '🎉🎉🎉', badges: ['🎉'] };
    const full = { text: '全角コメント', kind: 'ｓｕｐｅｒｃｈａｔ' };
    const paid = { text: '🎉', kind: 'superchat' };
    const result = groupYtCommentsByLane([emoji, full, paid]);
    expect(result.tanunee).toEqual([emoji, full]);
    expect(result.konta).toEqual([paid]);
  });

  it('returns fresh arrays on each call', () => {
    const first = groupYtCommentsByLane([]);
    const second = groupYtCommentsByLane([]);
    expect(first).not.toBe(second);
    expect(first.rinku).not.toBe(second.rinku);
    first.rinku.push({ badges: ['owner'] });
    expect(second.rinku).toEqual([]);
    expect(groupYtCommentsByLane([])).toEqual({ rinku: [], konta: [], tanunee: [] });
  });

  it('does not mutate the input array', () => {
    const a = { badges: ['owner'] };
    const b = {};
    const items = [a, null, b];
    groupYtCommentsByLane(items);
    expect(items).toEqual([a, null, b]);
    expect(items).toHaveLength(3);
  });

  it('handles a large input preserving counts', () => {
    const items = Array.from({ length: 1000 }, (_, i) => ({ id: `item-${i}` }));
    const result = groupYtCommentsByLane(items);
    expect(result.tanunee).toHaveLength(1000);
    expect(result.rinku).toHaveLength(0);
    expect(result.konta).toHaveLength(0);
    expect(result.tanunee[0]).toBe(items[0]);
    expect(result.tanunee[999]).toBe(items[999]);
  });
});
