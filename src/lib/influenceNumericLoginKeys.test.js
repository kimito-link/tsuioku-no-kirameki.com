import { describe, expect, it } from 'vitest';
import { influenceKeysForPerson } from './influentialViewer.js';

describe('数字だけのログイン名・ユーザー名と、同じ数字のユーザーID の別人を取り違えない', () => {
  it('Twitch 録画で login が数字だけなら、数字のユーザーID の鍵 tw:<数字> は使わず tw:@<login> だけで引く', () => {
    expect(influenceKeysForPerson({ id: 'tw:12345', login: '12345' })).toEqual(['tw:@12345']);
    expect(influenceKeysForPerson({ channelId: 'tw:12345', login: '12345' })).toEqual(['tw:@12345']);
  });
  it('login が無い Twitch の行と、login が英字を含む行は今までどおり', () => {
    expect(influenceKeysForPerson({ id: 'tw:12345' })).toEqual(['tw:12345']);
    expect(influenceKeysForPerson({ id: 'tw:777', login: 'abc' })).toEqual(['tw:777', 'tw:@abc']);
  });
  it('TikTok で login が数字だけで uid と違うなら tt:@<uniqueId> だけで引く。uid と同じなら今までどおり', () => {
    expect(influenceKeysForPerson({ id: 'tt:12345', userId: '999', login: '12345' })).toEqual(['tt:@12345']);
    expect(influenceKeysForPerson({ id: 'tt:12345', userId: '12345', login: '12345' })).toEqual(['tt:12345', 'tt:@12345']);
  });

  it('Twitch で uid と数字のログイン名が同じ本人なら、uid の鍵 tw:<uid> を残して tw:@login も足す', () => {
    expect(influenceKeysForPerson({ id: 'tw:12345', userId: '12345', login: '12345' })).toEqual(['tw:12345', 'tw:@12345']);
    expect(influenceKeysForPerson({ id: 'tw:12345', userId: 'tw:12345', login: '12345' })).toEqual(['tw:12345', 'tw:@12345']);
  });
});
