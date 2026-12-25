import { describe, expect, it } from 'vitest';
import {
  bootPlatformId,
  bootSubBoardIds,
  foreignPageNoun,
  foreignPanelCopy,
  panelExtraChips,
  platformSectionPlan,
  resolvePlatformId,
  rewriteForeignWording,
  tallySupportItems,
  venueItemsForPlatform,
  videoVenueItems,
} from './platformMetrics.js';

const ytSupport = () => tallySupportItems([
  { kind: 'superchat', amount: 1000, currency: 'JPY' },
  { kind: 'superchat', amount: 5, currency: 'USD' },
  { kind: 'sticker', amount: 200, currency: 'JPY' },
  { kind: 'membership' },
  { kind: 'membership_gift', giftCount: 3 },
  { kind: 'membership_gift', giftCount: 0 },
  { kind: 'membership_gift' },
]);

describe('resolvePlatformId', () => {
  it('明示・配信キー・ホストからサービスを決める', () => {
    expect(resolvePlatformId('YouTube')).toBe('youtube');
    expect(resolvePlatformId({ streamKey: 'tw.alice.1' })).toBe('twitch');
    expect(resolvePlatformId({ streamKey: 'kk.room.2' })).toBe('kick');
    expect(resolvePlatformId({ streamKey: 'ab.ch.9' })).toBe('abema');
    expect(resolvePlatformId({ hostname: 'abema.tv' })).toBe('abema');
    expect(resolvePlatformId({ hostname: 'www.youtube.com' })).toBe('youtube');
    expect(resolvePlatformId({ liveId: 'lv123' })).toBe('niconico');
    expect(resolvePlatformId({ platform: 'showroom' })).toBe('showroom');
    expect(resolvePlatformId({})).toBe('niconico');
  });
});

describe('tallySupportItems', () => {
  it('通貨は混ぜず、ギフトの内訳(giftCount 0)は足さない', () => {
    const t = ytSupport();
    expect(t.ready).toBe(true);
    expect(t.amounts.JPY).toBe(1200);
    expect(t.amounts.USD).toBe(5);
    expect(t.superchatCount).toBe(2);
    expect(t.stickerCount).toBe(1);
    expect(t.membershipCount).toBe(1);
    expect(t.membershipGiftCount).toBe(4);
  });

  it('YouTube のメンバー歴(subEvent=resub)は加入に数えず、別に数える。subEvent の無い古い行は今まで通り加入', () => {
    const join = { kind: 'membership', subEvent: 'sub', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa' };
    const milestone = { kind: 'membership', subEvent: 'resub', subMonths: 12, channelId: 'UCbbbbbbbbbbbbbbbbbbbbbb' };
    const t = tallySupportItems([join, milestone]);
    expect(t.membershipCount).toBe(1);
    expect(t.memberMilestoneCount).toBe(1);
    expect(t.resubCount).toBe(0);
    // 区別の無い古い行(subEvent なし)は分からないので加入のまま
    expect(tallySupportItems([{ kind: 'membership', channelId: 'UCcccccccccccccccccccccc' }, milestone]).membershipCount).toBe(1);
    // Twitch の再サブは今まで通りサブスクに入れて、うち再サブとして数える
    const tw = tallySupportItems([{ kind: 'membership', subEvent: 'resub', channelId: 'tw:1' }, { kind: 'membership', subEvent: 'resub', ytPlatform: 'twitch' }]);
    expect(tw.membershipCount).toBe(2);
    expect(tw.resubCount).toBe(2);
    expect(tw.memberMilestoneCount).toBe(0);
  });

  it('YouTube の横の欄はメンバー加入とメンバー歴を別のチップで出す', () => {
    const support = tallySupportItems([
      { kind: 'membership', subEvent: 'sub' },
      { kind: 'membership', subEvent: 'resub', subMonths: 6 },
      { kind: 'membership', subEvent: 'resub', subMonths: 24 },
    ]);
    const chips = panelExtraChips('youtube', { support });
    expect(chips.find((c) => c.key === 'members')?.text).toBe('1人');
    const ms = chips.find((c) => c.key === 'memberMilestones');
    expect(ms?.label).toBe('メンバー歴');
    expect(ms?.text).toBe('2件');
    expect(ms?.title).toContain('メンバー加入には数えていません');
    // メンバー歴だけの配信でも加入のチップは出さない
    const only = panelExtraChips('youtube', { support: tallySupportItems([{ kind: 'membership', subEvent: 'resub' }]) });
    expect(only.some((c) => c.key === 'members')).toBe(false);
    expect(only.some((c) => c.key === 'memberMilestones')).toBe(true);
  });

  it('空や壊れた行でも 0 の合計になる', () => {
    const t = tallySupportItems([null, { kind: 'nope' }, 'x']);
    expect(t.superchatCount).toBe(0);
    expect(t.membershipGiftCount).toBe(0);
  });
});

describe('platformSectionPlan', () => {
  it('ニコ生は今までの欄のまま', () => {
    const p = platformSectionPlan('niconico');
    expect(p.native).toBe(true);
    expect(p.visitorCard).toBe(true);
    expect(p.concurrentLabel).toBe('推定同時接続');
    expect(p.hide).toEqual([]);
  });

  it('他のサービスでは広告・来場・ギフト取得を隠す', () => {
    for (const id of ['youtube', 'twitch', 'kick', 'showroom']) {
      const p = platformSectionPlan(id);
      expect(p.visitorCard).toBe(false);
      expect(p.hide).toEqual(expect.arrayContaining(['programPoints', 'eventRank', 'giftRankingFetch']));
    }
    // 広告ランキングの欄は、2つめの公式ランキング(ギフトサブの順位)があるサービスだけ使う(platformSubBoard.js)
    for (const id of ['youtube', 'abema', 'mixch']) {
      expect(platformSectionPlan(id).hide).toContain('adRanking');
      expect(platformSectionPlan(id).subBoard).toBe(false);
    }
    // ふわっちは今日のフォロワーランキング(配信者が公開しているときだけ届く)
    for (const id of ['twitch', 'kick', 'showroom', 'whowatch']) {
      expect(platformSectionPlan(id).hide).not.toContain('adRanking');
      expect(platformSectionPlan(id).subBoard).toBe(true);
      expect(platformSectionPlan(id).sections.adRanking).toEqual({ show: true });
    }
    expect(platformSectionPlan('youtube').concurrentLabel).toBe('同時視聴者数');
    expect(platformSectionPlan('youtube').sections.contributionRanking.label).toBe('スパチャの合計順');
    expect(platformSectionPlan('youtube').sections.giftHistory.label).toBe('スーパーチャット・ギフト');
    expect(platformSectionPlan('twitch').sections.contributionRanking.label).toBe('Bits・ギフトサブの合計順');
    // 公式の順位表を入れているときは見出しも公式の名前(中身と見出しを食い違わせない)
    expect(platformSectionPlan('twitch', { officialBoard: true }).sections.contributionRanking.label).toBe('Twitch 公式の Bits ランキング');
    expect(platformSectionPlan('kick', { officialBoard: true }).sections.contributionRanking.label).toBe('Kick 公式の KICKs ランキング');
    expect(platformSectionPlan('youtube', { officialBoard: true }).sections.contributionRanking.label).toBe('トップファン');
    expect(platformSectionPlan('kick').sections.giftHistory.label).toBe('ギフトサブ');
    expect(platformSectionPlan('kick').sections.contributionRanking.sub).toBeUndefined();
  });

  it('ABEMA は視聴数とコメントだけで、ギフト欄は出さない', () => {
    const p = platformSectionPlan('abema');
    expect(p.concurrentLabel).toBe('視聴数');
    expect(p.hide).toEqual(expect.arrayContaining(['contributionRanking', 'giftHistory', 'adRanking']));
  });
});

describe('venueItemsForPlatform', () => {
  const bag = (over = {}) => ({
    records: { text: '12', isPlaceholder: false },
    concurrent: { text: '~40', isPlaceholder: false },
    streamAge: { text: '15分', isPlaceholder: false },
    facts: { viewers: 80, streamAgeProvenance: 'official', support: null, ...over },
  });

  it('ニコ生は null(今までの8つを壊さない)', () => {
    expect(venueItemsForPlatform('niconico', bag())).toBeNull();
  });

  it('YouTube は推定を公式の視聴者数にせず、数える前の合計は出さない', () => {
    const items = venueItemsForPlatform('youtube', bag());
    expect(items.map((i) => i.label)).toEqual(['記録', '同時視聴者数', '経過']);
    expect(items.find((i) => i.key === 'concurrent').text).toBe('80');
    expect(items.find((i) => i.key === 'concurrent').title).toContain('公式');
    expect(items.some((i) => i.label === '来場者数' || i.label === '広告pt' || i.label === '本家コメ')).toBe(false);
  });

  it('YouTube の通常動画は同時視聴者数の欄を再生回数にする（ライブの見出しは変えない）', () => {
    const live = venueItemsForPlatform('youtube', bag({ viewers: 80 }));
    expect(live.find((i) => i.key === 'concurrent').label).toBe('同時視聴者数');
    expect(live.find((i) => i.key === 'concurrent').text).toBe('80');
    const vod = venueItemsForPlatform('youtube', {
      records: { text: '0', isPlaceholder: false },
      concurrent: { text: '—', isPlaceholder: true },
      streamAge: { text: '—', isPlaceholder: true },
      facts: { contentKind: 'video', viewCount: 12345, viewers: 80 },
    });
    expect(vod.find((i) => i.key === 'concurrent').label).toBe('再生');
    expect(vod.find((i) => i.key === 'concurrent').text).toBe('12,345');
    expect(vod.find((i) => i.key === 'concurrent').unit).toBe('回');
  });

  it('動画の会場帯は公式の高評価とハイプポイントを、サービス名の分岐なしで出す', () => {
    const yt = venueItemsForPlatform('youtube', {
      records: { text: '0', isPlaceholder: false },
      concurrent: { text: '—', isPlaceholder: true },
      streamAge: { text: '—', isPlaceholder: true },
      facts: { contentKind: 'video', platform: 'youtube', viewCount: 12345, likes: 10, hypeCount: 3200 },
    });
    expect(yt.find((i) => i.key === 'likes')).toMatchObject({ label: '高評価', text: '10' });
    expect(yt.find((i) => i.key === 'hype')).toMatchObject({ label: 'ハイプポイント', text: '3,200' });
    const tw = venueItemsForPlatform('twitch', {
      records: { text: '0', isPlaceholder: false },
      concurrent: { text: '—', isPlaceholder: true },
      streamAge: { text: '—', isPlaceholder: true },
      facts: { contentKind: 'video', platform: 'twitch', viewCount: 9, likes: 10, hypeCount: 3 },
    });
    expect(tw.find((i) => i.key === 'likes')).toBeUndefined();
    expect(tw.find((i) => i.key === 'hype')).toBeUndefined();
    expect(tw.find((i) => i.key === 'bookmarks')).toBeUndefined();
    // ニコ動の会場バーは使わない(横の欄だけ)。共通の videoVenueItems で公式指標を出す
    const nico = videoVenueItems({
      contentKind: 'video',
      platform: 'niconico',
      viewCount: 23142299,
      likes: 46515,
      bookmarks: 183280,
      hypeCount: 3,
    });
    expect(nico.find((i) => i.key === 'likes')).toMatchObject({ label: '高評価', text: '46,515' });
    expect(nico.find((i) => i.key === 'bookmarks')).toMatchObject({ label: 'マイリスト', text: '183,280' });
    expect(nico.find((i) => i.key === 'hype')).toBeUndefined();
  });

  it('公式の視聴者数が無いとき、推定の ~ は出さない', () => {

    const items = venueItemsForPlatform('youtube', bag({ viewers: null }));
    expect(items.find((i) => i.key === 'concurrent').text).toBe('読み込み中');
  });

  it('YouTube の合計は円を先に出し、ドルは換算せず title に残す', () => {
    const items = venueItemsForPlatform('youtube', bag({ support: ytSupport() }));
    const paid = items.find((i) => i.key === 'superchat');
    expect(paid.label).toBe('スパチャ');
    expect(paid.text).toBe('¥1,200 · 3件（うちステッカー 1）'); // v0.1.2227: 件数を添える(ほかの通貨のスパチャでも数字が動く)
    expect(paid.title).toContain('USD 5');
    expect(paid.title).toContain('このPCの記録');
    // v0.1.2207: 推定が先頭、メンバー加入・メンバーギフトは 1 以上のとき出す
    expect(items.map((i) => i.key).slice(3)).toEqual(['estimatedViewerSpend', 'estimatedStreamerTakeHome', 'superchat', 'members', 'memberGifts']);
    expect(items.find((i) => i.key === 'members').text).toBe('1人');
    expect(items.find((i) => i.key === 'memberGifts').text).toBe('4件');
  });

  it('スパチャが無い YouTube は、0円の枠を出さず「推定 —」だけ出す(v0.1.2207)', () => {
    const items = venueItemsForPlatform('youtube', bag({ support: tallySupportItems([]) }));
    expect(items.map((i) => i.label)).toEqual(['記録', '同時視聴者数', '経過', '推定（視聴者の購入額）', '推定（配信者の受取）']);
    const est = items.find((i) => i.key === 'estimatedViewerSpend');
    expect(est.text).toBe('—');
    expect(est.isPlaceholder).toBe(true);
    expect(est.title).toContain('値段が公式で確認できる応援が来たら表示します');
    expect(items.some((i) => i.text === '¥0')).toBe(false);
  });

  it('Twitch は Bits・サブスク・ギフトサブ・レイド', () => {
    const support = tallySupportItems([
      { kind: 'superchat', amount: 300, currency: 'BITS' },
      { kind: 'membership' },
      { kind: 'membership_gift', giftCount: 2 },
      { kind: 'tw_raid', amount: 40 },
    ]);
    const items = venueItemsForPlatform('twitch', bag({ viewers: 10, support }));
    expect(items.map((i) => i.label)).toEqual(['記録', '視聴者数', '経過', '推定（視聴者の購入額）', '推定（配信者の受取）', 'Bits', 'サブスク', 'ギフトサブ', 'レイド']);
    expect(items.find((i) => i.key === 'estimatedViewerSpend').title).toContain('Bits は円にしていません');
    expect(items.find((i) => i.key === 'bits').text).toBe('300');
    expect(items.find((i) => i.key === 'raids').text).toBe('1');
    expect(items.find((i) => i.key === 'raids').title).toContain('40');
  });

  it('Twitch は数え始めた時刻を出す(開く前の分はさかのぼれないので、どこからの数かを見せる)', () => {
    // 消してよい: new Date(2026, 10, 16, 13, 2) は PC の時間帯の 13:02 を固定していた。記録の開始は日本時間。
    const t0 = Date.parse('2026-11-16T13:02:00+09:00');
    const support = tallySupportItems([
      { kind: 'text', recordedAt: t0 + 60_000 },
      { kind: 'membership', recordedAt: t0 },
      { kind: 'text', recordedAt: 0 },
    ]);
    expect(support.firstRecordedAt).toBe(t0);
    const items = venueItemsForPlatform('twitch', bag({ viewers: 10, support }));
    const since = items.find((i) => i.key === 'countSince');
    expect(since.label).toBe('記録の開始');
    expect(since.text).toBe('13:02〜');
    expect(since.title).toContain('Twitch が過去の分を出していない');
    expect(items.map((i) => i.label).at(-1)).toBe('記録の開始');
  });

  it('TikTok も数え始めた時刻を出す(ソケットをつないだ後の分しか来ない)', () => {
    // 消してよい: new Date(2026, 11, 5, 21, 7) は PC の時間帯の 21:07 を固定していた。記録の開始は日本時間。
    const t0 = Date.parse('2026-12-05T21:07:00+09:00');
    const support = tallySupportItems([{ kind: 'text', recordedAt: t0 }]);
    const since = panelExtraChips('tiktok', { support }).find((c) => c.key === 'countSince');
    expect(since.text).toBe('21:07〜');
    expect(since.title).toContain('TikTok が過去の分を出していない');
  });

  it('記録の時刻が無ければ数え始めは出さない', () => {
    const support = tallySupportItems([{ kind: 'membership' }]);
    expect(support.firstRecordedAt).toBe(0);
    expect(panelExtraChips('kick', { support }).some((c) => c.key === 'countSince')).toBe(false);
  });

  it('Kick は KICKs・サブスク・ギフトサブ', () => {
    const support = tallySupportItems([
      { kind: 'superchat', amount: 7, currency: 'KICKS' },
      { kind: 'membership_gift', giftCount: 1 },
    ]);
    const labels = venueItemsForPlatform('kick', bag({ support })).map((i) => i.label);
    expect(labels).toEqual(['記録', '視聴者数', '経過', '推定（視聴者の購入額）', '推定（配信者の受取）', 'KICKs', 'サブスク', 'ギフトサブ', 'ホスト']);
  });

  it('Kick のホストは回数と人数を数える(v0.1.2207)', () => {
    const support = tallySupportItems([
      { kind: 'kk_host', amount: 25 },
      { kind: 'kk_host', amount: 5 },
    ]);
    expect(support.hostCount).toBe(2);
    expect(support.hostViewers).toBe(30);
    const host = panelExtraChips('kick', { support }).find((c) => c.key === 'hosts');
    expect(host.text).toBe('2回');
    expect(host.title).toContain('30');
    // サブが 0 なら推定は「—」(¥0 にしない)
    const est = panelExtraChips('kick', { support }).find((c) => c.key === 'estimatedViewerSpend');
    expect(est.text).toBe('—');
    expect(est.placeholder).toBe(true);
    expect(est.title).toContain('KICKs は円にしていません');
  });

  it('まだ数えていない(ready でない)ときは「推定 —」も出さない', () => {
    for (const id of ['youtube', 'twitch', 'kick', 'twitcasting', 'mixch', 'tiktok', 'showroom', 'whowatch']) {
      expect(panelExtraChips(id, { support: null })).toEqual([]);
      expect(panelExtraChips(id, { support: { ready: false } })).toEqual([]);
    }
  });

  it('推定と合計は公式の数より前、数え始めは最後(v0.1.2207)', () => {
    const t0 = new Date(2026, 10, 16, 13, 2).getTime();
    const support = tallySupportItems([{ kind: 'superchat', amount: 500, currency: 'JPY', recordedAt: t0 }]);
    const keys = panelExtraChips('youtube', { support, official: { fans: 10 } }).map((c) => c.key);
    expect(keys[0]).toBe('estimatedViewerSpend');
    expect(keys.at(-1)).toBe('countSince');
  });

  it('ABEMA は視聴数と公式コメント。ギフトは出さない', () => {
    const items = venueItemsForPlatform('abema', {
      records: { text: '3', isPlaceholder: false },
      concurrent: { text: '—', isPlaceholder: true },
      streamAge: { text: '—', isPlaceholder: true },
      facts: { viewCount: 1000, viewers: 20, commentCount: 45 },
    });
    expect(items.map((i) => i.label)).toEqual(['記録', '視聴数', '経過', 'コメント']);
    expect(items.find((i) => i.key === 'concurrent').text).toBe('1,000');
    expect(items.find((i) => i.key === 'comments').text).toBe('45');
    expect(panelExtraChips('abema', { commentCount: null }).find((c) => c.key === 'comments').text).toBe('読み込み中');
  });

  it('SHOWROOM などは公式の特有の数が来るまで視聴者数と経過だけ(ニコ生の広告は出さない)', () => {
    const labels = venueItemsForPlatform('showroom', bag({ viewers: 4 })).map((i) => i.label);
    expect(labels).toEqual(['記録', '視聴者数', '経過']);
  });

  it('SHOWROOM はイベント順位・イベントpt・目標Lv をページの値のまま出す', () => {
    const official = { eventName: '春のイベント', eventRank: 3, eventPoint: 123456, eventGap: 5000, questLevel: 4, questPoint: 900, questGoal: 1500 };
    const items = venueItemsForPlatform('showroom', bag({ viewers: 4, official }));
    expect(items.map((i) => i.label)).toEqual(['記録', '視聴者数', '経過', 'イベント順位', 'イベントpt', '目標']);
    const rank = items.find((i) => i.key === 'eventRank');
    expect(rank.text).toBe('3位（上+5,000pt）');
    expect(rank.title).toContain('春のイベント');
    expect(rank.title).toContain('5,000');
    expect(items.find((i) => i.key === 'eventPoint').text).toBe('123,456pt');
    expect(items.find((i) => i.key === 'quest').text).toBe('Lv4');
    expect(items.find((i) => i.key === 'quest').title).toContain('900 / 1,500');
    expect(items.some((i) => /推定/.test(`${i.label}${i.title}`))).toBe(false);
  });

  it('ミクチャはレベル・ファン・ガチファン・ライバーランクpt(画面の言葉)。イベントpt は出さない。来ていない数は枠ごと出さない', () => {
    const chips = panelExtraChips('mixch', { official: { eventRank: 3, level: 12, fans: 34567, superfans: 210, liverRankScore: 45678, superfanBonus: 15 } });
    expect(chips.map((c) => c.label)).toEqual(['レベル', 'ファン', 'ガチファン', 'ライバーランクpt', 'イベント順位']);
    expect(chips[0].text).toBe('Lv12');
    expect(chips.find((c) => c.key === 'liverRank').title).toContain('15%');
    expect(panelExtraChips('mixch', { official: { fans: 5 } }).map((c) => c.key)).toEqual(['fans']);
    expect(panelExtraChips('mixch', { official: { eventPoint: 0, eventRank: 23 } }).map((c) => c.key)).toEqual(['eventRank']);
    expect(panelExtraChips('mixch', {})).toEqual([]);
  });

  it('ふわっちはイベント順位(複数は title に並べる)と累計視聴', () => {
    const chips = panelExtraChips('whowatch', {
      official: { eventRank: 2, eventName: 'A', events: [{ name: 'A', group: '新人', rank: 2 }, { name: 'B', group: '', rank: 9 }], totalViews: 1200 },
    });
    expect(chips.map((c) => c.label)).toEqual(['イベント順位', '累計視聴']);
    expect(chips[0].title).toContain('A(新人) 2位');
    expect(chips[0].title).toContain('B 9位');
  });

  it('ほかのサービスの欄の数は、能力表に無いサービスには出さない', () => {
    expect(panelExtraChips('youtube', { official: { eventRank: 1, level: 3 } })).toEqual([]);
    expect(panelExtraChips('niconico', { official: { eventRank: 1 } })).toEqual([]);
  });

  it('ABEMA は同時接続や経過 0分で視聴数を埋めない', () => {
    const items = venueItemsForPlatform('abema', {
      records: { text: '3', isPlaceholder: false },
      concurrent: { text: '40', isPlaceholder: false },
      streamAge: { text: '0分', isPlaceholder: false },
      facts: { viewers: 40 },
    });
    expect(items.find((i) => i.key === 'concurrent').text).toBe('読み込み中');
    expect(items.find((i) => i.key === 'concurrent').unit).toBe('');
    expect(items.find((i) => i.key === 'streamAge').text).toBe('読み込み中');
  });

  it('公式の開始時刻があるときの 0分は残す', () => {
    const items = venueItemsForPlatform('showroom', {
      records: { text: '1', isPlaceholder: false },
      concurrent: { text: '4', isPlaceholder: false },
      streamAge: { text: '0分', isPlaceholder: false },
      facts: { viewers: 4, streamAgeProvenance: 'official' },
    });
    expect(items.find((i) => i.key === 'streamAge').text).toBe('0分');
  });
});

describe('bootPlatformId', () => {
  it('stream と site と記録キーからサービスを決める', () => {
    expect(bootPlatformId('yt:abcdefghijk', '')).toBe('youtube');
    expect(bootPlatformId('twitch:demo', '')).toBe('twitch');
    expect(bootPlatformId('sr.roomkey.00000', '')).toBe('showroom');
    expect(bootPlatformId('', 'tiktok')).toBe('tiktok');
    expect(bootPlatformId('', 'abema')).toBe('abema');
    expect(bootPlatformId('', '')).toBe('');
    expect(bootSubBoardIds()).toEqual(['twitch', 'kick', 'showroom', 'whowatch']);
  });
});

describe('他サービスの欄の見出し', () => {
  it('公式の順位表があるときはその名前、無いときは合計順', () => {
    expect(platformSectionPlan('showroom').sections.contributionRanking.label).toBe('ギフトの合計順');
    expect(platformSectionPlan('showroom', { officialBoard: true }).sections.contributionRanking.label).toBe('累計のギフトランキング');
    expect(platformSectionPlan('mixch', { officialBoard: true }).sections.contributionRanking.label).toBe('今月のファンランキング');
    expect(platformSectionPlan('tiktok', { officialBoard: true }).sections.contributionRanking.label).toBe('視聴者ランキング');
    expect(platformSectionPlan('twitcasting', { officialBoard: true }).sections.contributionRanking.label).toBe('サポーターランキング');
    expect(platformSectionPlan('whowatch').sections.giftHistory.label).toBe('アイテム');
    expect(platformSectionPlan('whowatch').sections.contributionRanking.label).toBe('アイテムの合計順');
    expect(platformSectionPlan('whowatch', { officialBoard: true }).sections.contributionRanking.label).toBe('今月のフォロワーランキング');
    expect(platformSectionPlan('niconico').sections).toEqual({});
  });

  it('なふだはニコ生だけ。コメント欄は送信できるサービスに残す', () => {
    expect(platformSectionPlan('niconico').nameplate).toBe(true);
    expect(platformSectionPlan('niconico').commentPost).toBe(true);
    for (const id of ['youtube', 'twitch', 'kick', 'abema', 'showroom', 'mixch', 'whowatch', 'tiktok', 'twitcasting']) {
      const p = platformSectionPlan(id);
      expect(p.nameplate, id).toBe(false);
      expect(p.commentPost, id).toBe(true);
    }
    expect(platformSectionPlan('other').commentPost).toBe(false);
    expect(platformSectionPlan('other').nameplate).toBe(false);
  });

  it('下の折りたたみは能力表の言葉。広告と a: はニコ生だけ', () => {
    expect(foreignPanelCopy('niconico')).toBeNull();
    const showroom = foreignPanelCopy('showroom');
    expect(showroom.giftUsersLabel).toBe('ギフトユーザー（簡易）');
    expect(showroom.giftUsersLabel).not.toContain('広告');
    expect(showroom.timelineLabel).toBe('応援タイムライン（コメント＋ギフト）');
    expect(showroom.showGiftUsers).toBe(true);
    const abema = foreignPanelCopy('abema');
    expect(abema.showGiftUsers).toBe(false);
    expect(abema.timelineLabel).toBe('応援タイムライン（コメント）');
    expect(foreignPanelCopy('whowatch').timelineLabel).toContain('アイテム');
    expect(foreignPanelCopy('youtube').giftUsersLabel).toContain('スーパーチャット');
    expect(foreignPanelCopy('youtube').giftUsersLabel).not.toContain('広告');
  });
});

describe('rewriteForeignWording', () => {
  const services = ['youtube', 'twitch', 'kick', 'abema', 'showroom', 'mixch', 'whowatch', 'tiktok', 'twitcasting'];

  it('ニコ生以外のページの呼び方は能力表の pageNoun', () => {
    for (const id of services) {
      expect(foreignPageNoun(id), id).toBe('配信ページ');
    }
    expect(foreignPageNoun('niconico')).toBe('');
  });

  it('watch は配信ページ。ニコ生の文と 184・プレミアムはそのまま', () => {
    const samples = [
      ['watch を再読み込み', '配信ページを再読み込み'],
      ['ページ内パネルの位置・幅（watch）', 'ページ内パネルの位置・幅（配信ページ）'],
      ['watchページを再読み込み', '配信ページを再読み込み'],
      ['対象のwatchタブ', '対象の配信タブ'],
      ['定期サムネは watch\nページの表示', '定期サムネは配信ページの表示'],
      ['次に手前のタブで watch を開いたとき', '次に手前のタブで配信ページを開いたとき'],
      ['開発識別子として nicolivelog が含まれることがあります。', '開発識別子として 開発用の名前 が含まれることがあります。'],
      ['Downloads/nicolivelog-mcp/ に保存します', 'ダウンロードフォルダ に保存します'],
      ['別々の生放送を同時に見ても使えます', '別々の配信を同時に見ても使えます'],
    ];
    for (const id of services) {
      for (const [from, to] of samples) {
        expect(rewriteForeignWording(from, id), `${id} ${from}`).toBe(to);
        expect(rewriteForeignWording(to, id), id).toBe(to);
      }
    }
    const keep = [
      'watch を再読み込み',
      'ニコニコ公式のギフト貢献度ランキング（上位）を表示します。',
      'プレミアム会員（184）',
      'watchConcurrent',
      '本家コメ',
    ];
    for (const s of keep) expect(rewriteForeignWording(s, 'niconico')).toBe(s);
    expect(rewriteForeignWording('ニコニコ公式のギフト貢献度ランキング（上位）を表示します。', 'youtube')).toBe('ニコニコ公式のギフト貢献度ランキング（上位）を表示します。');
    expect(rewriteForeignWording('プレミアム会員（184）', 'abema')).toBe('プレミアム会員（184）');
    expect(rewriteForeignWording('watchConcurrent', 'twitch')).toBe('watchConcurrent');
    expect(rewriteForeignWording('本家コメ', 'showroom')).toBe('本家コメ');
  });
});

describe('公式の順位表を入れた欄の下の文(2026-12-05 PC 実配信)', () => {
  it('公式なら「このPCの記録です。」と書かない・合計順なら書く', () => {
    for (const id of ['showroom', 'mixch', 'whowatch', 'tiktok', 'twitcasting']) {
      expect(platformSectionPlan(id, { officialBoard: true }).sections.contributionRanking.sub).toBe('配信ページの公式の値です。');
      expect(platformSectionPlan(id, { officialBoard: false }).sections.contributionRanking.sub).toBe('このPCの記録です。');
    }
  });
  it('公式の順位表があるサービスの注記は、公式の順位表の合計を「このPCの記録から」と書かない', () => {
    expect(platformSectionPlan('showroom', { officialBoard: true }).note).not.toMatch(/^公式の数は、配信ページが出しているものだけです。合計は/);
  });
});

describe('欄全体の見出し(2026-12-05 PC 実配信・ふわっちの非公開ランキング)', () => {
  it('公式の順位表が無く合計順のときは「公式の数字」と書かない', () => {
    expect(platformSectionPlan('whowatch', { officialBoard: false }).lanesTitle).toBe('応援の順位と記録');
    expect(platformSectionPlan('whowatch', { officialBoard: true }).lanesTitle).toBe('公式の数字');
    expect(platformSectionPlan('abema').lanesTitle).toBe('公式の数字');
  });
});
