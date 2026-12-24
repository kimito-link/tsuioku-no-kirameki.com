import { describe, it, expect } from 'vitest';
import { CHECKS, exitCodeOf, openSpeedVerdict, panelShowsPage, venuePeopleOf } from './open-speed-verdict.mjs';

const good = { live: true, entrySec: 2, firstRecordSec: 3, records: 12, endSec: 30, siteSec: 1, panelSec: 1, people: 8, venuePeople: 8, casterFace: '本人', returnSec: 1, returnFrom: 'Kick', opened: true, closed: true, reopened: true };
const marks = (raw) => CHECKS.map((n) => openSpeedVerdict(raw)[n].mark).join('');

describe('openSpeedVerdict', () => {
  it('全部そろえば ○', () => expect(marks(good)).toBe('○○○○○○○'));
  it('出ない・遅い・切り替わらない・閉じられないは ×', () => {
    expect(marks({ ...good, entrySec: null })).toBe('×○○○—○○');
    expect(marks({ ...good, entrySec: 40, firstRecordSec: null, records: 0 })).toBe('××○○○—○');
    expect(marks({ ...good, panelSec: null, returnSec: null, closed: false })).toBe('○○×××○○');
  });
  it('件数はあるのに人が出ない・顔が「未取得」・別のサービスのままが長いのは ×', () => {
    expect(marks({ ...good, people: 0 })).toBe('○○○○○×○');
    expect(marks({ ...good, venuePeople: 0 })).toBe('○○○○○×○');
    expect(marks({ ...good, casterFace: '仮' })).toBe('○○○○○○×');
    expect(marks({ ...good, siteSec: 8, panelSec: 9 })).toBe('○○×○○○○');
  });
  it('確かめられなかったものを ○ にしない', () => {
    expect(marks({ live: true, blocked: '人の確認が出た' })).toBe('———————');
    expect(marks({ ...good, firstRecordSec: null, records: 0, noChat: 'チャットが出ない', casterFace: '' })).toBe('○—○○○——');
    expect(marks({ ...good, covered: 'お知らせ', opened: false, closed: false, reopened: false })).toBe('○○○○——○');
    expect(marks({ ...good, live: false, firstRecordSec: null, records: null })).toBe('○—○○○—○');
  });
});

describe('exitCodeOf', () => {
  const code = (...raws) => exitCodeOf(raws.map(openSpeedVerdict));
  const first = { ...good, returnFrom: undefined, returnSec: null };
  it('1件目に戻る先が無いのは、確かめ残しに数えない', () => expect(code(first, good)).toBe(0));
  it('確かめられなかったものがあれば 2、×があれば 1', () => {
    expect(code(first, { live: true, blocked: '人の確認が出た' })).toBe(2);
    expect(code({ live: true, blocked: '人の確認が出た' }, { ...good, people: 0 })).toBe(1);
  });
});

it('会場の見出しから、ほかの人数とつなげずに参加者だけを読む', () => {
  expect(venuePeopleOf('会場参加者 52人 ・ ほか 20人')).toBe(52);
  expect(venuePeopleOf('会場参加者 0人 ・ ほか 5人')).toBe(0);
  expect(venuePeopleOf('会場参加者 1,234人')).toBe(1234);
  expect(venuePeopleOf('')).toBe(0);
});

describe('panelShowsPage', () => {
  const page = { site: 'tiktok', title: 'エースを昇進させると売上が落ちる理由 | TikTok' };
  it('別のサービスの記録・同じサービスの別の配信は違うと言う', () => {
    expect(panelShowsPage({ site: 'youtube', title: 'エースを昇進させると売上が落ちる理由' }, page)).toBe(false);
    expect(panelShowsPage({ site: 'tiktok', title: '前に見た配信', name: '前の人' }, page)).toBe(false);
    expect(panelShowsPage({ site: 'tiktok', title: '-', name: '' }, page)).toBe(false);
  });
  it('題名か配信者名がページにあれば合っている', () => {
    expect(panelShowsPage({ site: 'tiktok', title: 'エースを昇進させると売上が落ちる理由' }, page)).toBe(true);
    expect(panelShowsPage({ site: 'twitch', title: '', name: 'Foo_Bar' }, { site: 'twitch', title: 'foo_bar - Twitch' })).toBe(true);
  });
});
