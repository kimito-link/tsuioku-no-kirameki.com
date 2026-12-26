import { describe, expect, it } from 'vitest';
import { enrichVenueRowsWithProfileAvatars } from './venueAvatar.js';
import { setPersonFaceResolver } from './personDisplayResolver.js';

const NICO_ICON = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/103/10340018.jpg';

describe('enrichVenueRowsWithProfileAvatars', () => {
  it('avatar が空の行をプロファイルキャッシュの avatarUrl で補強する', () => {
    const rows = [{ userId: '10340018', name: '隣の家のねこ', avatar: '', capturedAt: 100 }];
    const profileMap = { 10340018: { avatarUrl: NICO_ICON } };
    const out = enrichVenueRowsWithProfileAvatars(rows, profileMap);
    expect(out[0].avatar).toBe(NICO_ICON);
    expect(out[0].avatarObserved).toBe(true);
  });

  it('既に avatar(http)がある行はそのまま・observed true', () => {
    const rows = [{ userId: '1', name: 'A', avatar: NICO_ICON, capturedAt: 1 }];
    const out = enrichVenueRowsWithProfileAvatars(rows, {});
    expect(out[0].avatar).toBe(NICO_ICON);
    expect(out[0].avatarObserved).toBe(true);
  });

  it('URL埋め込みuidとエントリuidが食い違う取り違えは弾く(配信者アイコン混入防止・UID生成URLへfallback)', () => {
    // profileMap の avatarUrl が uid=10340018 のものなのに、エントリは別人(999)
    const rows = [{ userId: '999', name: 'べつじん', avatar: '', capturedAt: 1 }];
    const profileMap = { 999: { avatarUrl: NICO_ICON } };
    const out = enrichVenueRowsWithProfileAvatars(rows, profileMap);
    // 取り違えの NICO_ICON(10340018 のもの)は採用しないが、999 自身の確定パターン URL は生成される。
    expect(out[0].avatar).toBe('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/0/999.jpg');
    expect(out[0].avatarObserved).toBe(true);
  });

  it('ニコ生以外の人は、記録から分かっている本人のアイコンを入れる(集計を待たない)', () => {
    const own = 'https://files.kick.com/images/user/70777/own.webp';
    setPersonFaceResolver((uid) => (uid === '8123456789' ? own : ''));
    try {
      const out = enrichVenueRowsWithProfileAvatars([
        { userId: '8123456789', name: 'じぶん', avatar: '', capturedAt: 1 },
        { userId: '8123456780', name: 'べつの人', avatar: '', capturedAt: 1 },
      ], {});
      expect(out[0]).toMatchObject({ avatar: own, avatarObserved: true });
      expect(out[1].avatar).not.toBe(own);
    } finally {
      setPersonFaceResolver(null);
    }
  });

  it('匿名(数値以外)uid はプロファイルにサムネが無ければ avatar 空のまま(=会場側でゆっくり顔生成)', () => {
    const rows = [{ userId: 'a:abc', name: '', avatar: '', capturedAt: 1 }];
    const out = enrichVenueRowsWithProfileAvatars(rows, {});
    expect(out[0].avatar).toBe('');
    expect(out[0].avatarObserved).toBe(false);
    expect(out[0].userId).toBe('a:abc'); // 匿名も行は保持(観客席で顔つきにする)
  });

  it('数値uidはプロファイルにサムネが無くても UID から確定パターンで生成する(popup と同じ動作)', () => {
    const rows = [{ userId: '10340018', name: '隣の家のねこ', avatar: '', capturedAt: 1 }];
    const out = enrichVenueRowsWithProfileAvatars(rows, {});
    expect(out[0].avatar).toBe(
      'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1034/10340018.jpg'
    );
    expect(out[0].avatarObserved).toBe(true);
  });

  it('data URL は http でないので observed 扱いしない(プロファイル補強の対象)', () => {
    const rows = [{ userId: '10340018', name: 'X', avatar: 'data:image/svg+xml;...', capturedAt: 1 }];
    const out = enrichVenueRowsWithProfileAvatars(rows, { 10340018: { avatarUrl: NICO_ICON } });
    // data URL を上書きして実サムネを優先(http が取れたら本物を出す)
    expect(out[0].avatar).toBe(NICO_ICON);
    expect(out[0].avatarObserved).toBe(true);
  });

  it('preCount/preHasGift/preGiftCount 等の未知フィールドを保持する(VIP常連光らせの契約・v0.1.734の轍)', () => {
    const rows = [
      {
        userId: '10340018',
        name: '常連さん',
        avatar: '',
        capturedAt: 100,
        preCount: 7,
        preHasGift: true,
        preGiftCount: 2
      }
    ];
    const out = enrichVenueRowsWithProfileAvatars(rows, { 10340018: { avatarUrl: NICO_ICON } });
    expect(out[0].avatar).toBe(NICO_ICON);
    expect(out[0].preCount).toBe(7);
    expect(out[0].preHasGift).toBe(true);
    expect(out[0].preGiftCount).toBe(2);
  });

  it('非配列・不正要素を安全に無視', () => {
    expect(enrichVenueRowsWithProfileAvatars(null, {})).toEqual([]);
    expect(enrichVenueRowsWithProfileAvatars([null, {}], null)).toEqual([
      { userId: '', name: '', avatar: '', text: '', capturedAt: 0, avatarObserved: false }
    ]);
  });
});
