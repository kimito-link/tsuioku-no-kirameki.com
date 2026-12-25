import { describe, it, expect } from 'vitest';
import { buildVenueOfficialBoardView, NICO_OFFICIAL_BOARD_HEADING } from './venueOfficialBoardView.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { officialDomRankingRowsToStripRooms } from './officialDomRankingRowsToStripRooms.js';
import { topSupportRankLineModels } from './topSupportRankStripLines.js';
import { venueOfficialBoardWords } from './youtube/ytWording.js';
import { STREAM_PLATFORMS } from './platform/streamPlatform.js';

const rows = [
  { rank: 1, name: 'ゲスト', contribution: 12000, isAnonymous: false, thumbnailUrl: 'https://example.com/a.jpg' },
  { rank: 2, name: 'たろう', contribution: 3400, isAnonymous: false, thumbnailUrl: '' },
  null,
  { rank: 4, name: 'はなこ', contribution: 50, isAnonymous: false, thumbnailUrl: 'javascript:alert(1)' },
  { rank: 5, name: 'じろう', contribution: 10, isAnonymous: false, thumbnailUrl: '' },
];

describe('buildVenueOfficialBoardView', () => {
  it('アイコン未設定の人の白い丸(blank.jpg)は、席と同じその人のゆっくり顔に替える', () => {
    const blank = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg';
    const v = buildVenueOfficialBoardView({ liveId: 'lv351952736', rows: [
      { rank: 1, name: 'たろう', contribution: 1, thumbnailUrl: blank, userPageUrl: 'https://www.nicovideo.jp/user/4046119' },
      { rank: 2, name: 'はなこ', contribution: 1, thumbnailUrl: blank }
    ] }, 'lv351952736');
    expect(v?.rows.map((r) => r.thumbnailUrl)).toEqual([anonymousIdenticonDataUrl('4046119', 64), anonymousIdenticonDataUrl('name:はなこ', 64)]);
  });

  it('ニコ生(本物の lv)は公式のギフト貢献度として上位3人を出す・「ゲスト」はそのまま', () => {
    const v = buildVenueOfficialBoardView({ liveId: 'lv351952736', rows }, 'lv351952736');
    expect(v?.heading).toBe(NICO_OFFICIAL_BOARD_HEADING);
    expect(v?.rows.map((r) => r.name)).toEqual(['ゲスト', 'たろう', 'はなこ']);
    expect(v?.rows[0].value).toBe('12,000貢');
    expect(v?.rows[2].rank).toBe(4);
  });

  it('危ない画像 URL は使わない(壊れた1件は捨てて残りを描く)', () => {
    const v = buildVenueOfficialBoardView({ liveId: 'lv1', rows }, 'lv1');
    expect(decodeURIComponent(v?.rows[2].thumbnailUrl || '')).toContain('>は</text>');
  });

  it('利用者 ID もアイコンも無い人は、横の欄の順位表と同じ頭文字の丸(順位が違っても同じ)', () => {
    const row = (/** @type {number} */ rank) => ({ rank, name: 'sample_fan_9999', contribution: 5, isAnonymous: false, thumbnailUrl: '' });
    const face = buildVenueOfficialBoardView({ liveId: 'lv1', rows: [row(1)] }, 'lv1')?.rows[0].thumbnailUrl;
    expect(decodeURIComponent(face || '')).toContain('>S</text>');
    const panel = topSupportRankLineModels(officialDomRankingRowsToStripRooms([{ name: '先頭' }, row(2)]), { defaultThumbSrc: '' });
    expect(panel[1].thumbSrc).toBe(face);
  });

  it('他のサービス(疑似 lv)は公式の印 venueBoard があるときだけ出す', () => {
    const lv = 'lv900000000001';
    expect(buildVenueOfficialBoardView({ liveId: lv, rows }, lv)).toBeNull();
    const words = venueOfficialBoardWords(STREAM_PLATFORMS.kick, 'WEEK');
    const v = buildVenueOfficialBoardView({ liveId: lv, rows, venueBoard: words }, lv);
    expect(v?.heading).toBe(words.heading);
    expect(v?.rows[0].value).toBe(`12,000 ${words.unit}`);
  });

  it('他サービスの身元(influenceId)は、札を引く手がかりだけに使う。顔は名前のまま', () => {
    const lv = 'lv900000000001';
    const words = venueOfficialBoardWords(STREAM_PLATFORMS.kick, 'WEEK');
    const at = (/** @type {object} */ more) => buildVenueOfficialBoardView({ liveId: lv, venueBoard: words, rows: [{ rank: 1, name: 'Kicker', contribution: 9, ...more }] }, lv);
    const v = at({ influenceId: 'kk:1002' });
    expect(v?.rows[0]).toMatchObject({ userId: 'kk:1002', faceKey: 'name:Kicker' });
    expect(v?.sig).not.toBe(at({})?.sig); // 身元が後から分かったら描き直す
  });

  it('別の配信の値・空の値は出さない', () => {
    expect(buildVenueOfficialBoardView({ liveId: 'lv2', rows }, 'lv1')).toBeNull();
    expect(buildVenueOfficialBoardView({ liveId: 'lv1', rows: [] }, 'lv1')).toBeNull();
    expect(buildVenueOfficialBoardView(null, 'lv1')).toBeNull();
  });

  it('同じ中身なら sig も同じ(描き直さない)', () => {
    const a = buildVenueOfficialBoardView({ liveId: 'lv1', rows }, 'lv1');
    const b = buildVenueOfficialBoardView({ liveId: 'lv1', rows: rows.map((r) => (r ? { ...r } : r)) }, 'lv1');
    expect(a?.sig).toBe(b?.sig);
  });
});

describe('venueOfficialBoardWords', () => {
  it('YouTube はトップファン・XP', () => {
    expect(venueOfficialBoardWords(null)).toEqual({ heading: 'YouTube 公式のトップファン', unit: 'XP' });
  });
  it('横の欄と同じ見出し(サービスと期間)', () => {
    expect(venueOfficialBoardWords(STREAM_PLATFORMS.kick, 'ALLTIME').heading).toBe('Kick 公式の KICKs ランキング（累計）');
    expect(venueOfficialBoardWords(STREAM_PLATFORMS.kick, 'ALLTIME').unit).toBe('KICKs');
    expect(venueOfficialBoardWords(STREAM_PLATFORMS.tiktok, 'STREAM').heading).toBe('TikTok 公式の視聴者ランキング（この配信）');
    expect(venueOfficialBoardWords(STREAM_PLATFORMS.tiktok, 'STREAM').unit).toBe('コイン');
  });
});
