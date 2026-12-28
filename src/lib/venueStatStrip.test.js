/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { buildVenueStatStripModel, createVenueStatStrip, VENUE_STAT_STRIP_STALE_MS, VENUE_STAT_STRIP_CSS } from './venueStatStrip.js';
import { statTextHasNoObtainableNumber } from './liveStatValuePlaceholder.js';
import { buildStatCardsMirrorSnapshot } from './statCardsMirror.js';

const NOW = 1_800_000_000_000;

/** パネルが実際に書く形(本物の buildStatCardsMirrorSnapshot で作る=形を似せて自作しない) */
function mirror(over = {}) {
  const snap = buildStatCardsMirrorSnapshot(
    {
      liveId: 'lv123',
      recordsText: '81',
      concurrent: { estText: '108', estIsPlaceholder: false, subText: '直接値' },
      visitor: { text: '350', isPlaceholder: false }
    },
    { nowMs: NOW - 5_000 }
  );
  snap.official = {
    summaryText: '',
    viewers: { text: '1,234', isPlaceholder: false },
    comments: { text: '567', isPlaceholder: false },
    streamAge: { text: '2時間36分', isPlaceholder: false },
    adPts: { text: '300', isPlaceholder: false },
    giftPts: { text: '1,200', isPlaceholder: false },
    eventGiftPts: { text: '', isPlaceholder: true },
    eventRank: { text: '', isPlaceholder: true },
    eventTitle: { text: '', isPlaceholder: true }
  };
  return { ...snap, ...over };
}
const byKey = (m) => Object.fromEntries(m.items.map((i) => [i.key, i]));

describe('buildVenueStatStripModel', () => {
  it('来場者数は1つだけ。カードの値がまだのときは公式統計の値で埋める', () => {
    const snap = mirror();
    snap.visitor = { text: '—', isPlaceholder: true };
    const m = buildVenueStatStripModel(snap, { liveId: 'LV123', nowMs: NOW });
    expect(m.items.filter((i) => i.label.startsWith('来場')).map((i) => i.text)).toEqual(['1,234']);
  });

  it('新しい鏡ならパネルと同じ文字をそのまま出す(7つ・順番も横の欄と同じ)', () => {
    const m = buildVenueStatStripModel(mirror(), { liveId: 'LV123', nowMs: NOW, recordedCount: 999 });
    expect(m.source).toBe('mirror');
    expect(m.stale).toBe(false);
    expect(m.items.map((i) => i.label)).toEqual(['記録', '推定同時接続', '来場者数', '公式コメント', '経過', '広告pt', 'ギフトpt', '推定（視聴者の購入額）', '推定（配信者の受取）']);
    // 受取: ニコ生は奨励金の計算が非公開なので金額を作らない(v0.1.2227)
    expect(byKey(m).estimatedStreamerTakeHome.text).toBe('—（公式の率が非公開）');
    const k = byKey(m);
    expect(k.records.text).toBe('999'); // 正本と鏡があるときは大きい方（凍った「記録 1」で正本を潰さない）
    expect(k.concurrent.text).toBe('108');
    expect(k.concurrent.unit).toBe('直接値');
    expect(k.visitor.text).toBe('350');
    expect(k.comments.text).toBe('567');
    expect(k.streamAge.text).toBe('2時間36分');
    expect(k.giftPts.text).toBe('1,200');
  });

  it('v0.1.2201 実機: 凍った鏡の「記録 1」より正本（状態ページと同じ件数）を出す', () => {
    const frozen = mirror({ recordsText: '1' });
    const m = buildVenueStatStripModel(frozen, { liveId: 'lv123', nowMs: NOW, recordedCount: 1956 });
    expect(byKey(m).records.text).toBe('1,956');
    const mid = buildVenueStatStripModel(frozen, { liveId: 'lv123', nowMs: NOW, recordedCount: 5 });
    expect(byKey(mid).records.text).toBe('5');
  });

  it('別の配信の鏡は使わない(記録だけは正本の件数で出す)', () => {
    const m = buildVenueStatStripModel(mirror({ liveId: 'lv999' }), { liveId: 'lv123', nowMs: NOW, recordedCount: 1500 });
    const k = byKey(m);
    expect(m.source).toBe('fallback');
    expect(k.records.text).toBe('1,500');
    expect(k.concurrent.text).toBe('—');
    expect(k.concurrent.isPlaceholder).toBe(true);
    expect(k.streamAge.text).toBe('—');
  });

  it('パネルが閉じて鏡が古い: 記録は正本で動き続け・経過は「—」・ほかは最後の値で stale', () => {
    const m = buildVenueStatStripModel(mirror({ capturedAt: NOW - VENUE_STAT_STRIP_STALE_MS - 1 }), { liveId: 'lv123', nowMs: NOW, recordedCount: 90 });
    const k = byKey(m);
    expect(m.stale).toBe(true);
    expect(m.source).toBe('fallback');
    expect(k.records.text).toBe('90');
    expect(k.streamAge.text).toBe('—');
    expect(k.concurrent.text).toBe('108');
  });

  it('鏡も件数も無い: 全部「—」(空白や undefined を出さない)', () => {
    const m = buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW });
    expect(m.source).toBe('none');
    for (const it of m.items) {
      expect(it.text).toBe(it.key === 'estimatedStreamerTakeHome' ? '—（公式の率が非公開）' : '—');
      expect(it.isPlaceholder).toBe(true);
      expect(it.unit).toBe('');
    }
  });

  it('壊れた鏡(フィールドが無い・型違い)でも落ちない', () => {
    const m = buildVenueStatStripModel({ liveId: 'lv123', capturedAt: NOW, concurrent: 'x', official: 5 }, { liveId: 'lv123', nowMs: NOW });
    expect(m.items).toHaveLength(8);
    expect(byKey(m).concurrent.text).toBe('—');
  });
});

const VENUE_PLATFORMS = ['niconico', 'youtube', 'twitch', 'kick', 'abema', 'showroom', 'mixch', 'whowatch', 'twitcasting', 'tiktok'];

describe('数字が取れない欄は出さない', () => {
  it('ニコ生の受取が「—（公式の率が非公開）」のときはその欄を隠す。数のある欄は残す', () => {
    const strip = createVenueStatStrip(document);
    const model = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, recordedCount: 12 });
    strip.paint(model);
    const take = strip.el.querySelector('[data-stat="estimatedStreamerTakeHome"]');
    expect(take.hidden).toBe(true);
    expect(take.querySelector('.nlsb-stat__val').textContent).toBe('—（公式の率が非公開）');
    expect(strip.el.querySelector('[data-stat="records"]').hidden).toBe(false);
    expect(strip.el.querySelector('[data-stat="giftPts"]').hidden).toBe(false);
    expect(VENUE_STAT_STRIP_CSS).toContain('.nlsb-stat[hidden] { display: none; }');
  });

  it('どのサービスでも「—」だけの欄は隠し、読み込み中と数は出す', () => {
    for (const platform of VENUE_PLATFORMS) {
      const model = buildVenueStatStripModel(null, { liveId: 'lv1', nowMs: NOW, platform, recordedCount: 4 });
      const strip = createVenueStatStrip(document, { platform });
      strip.paint(model);
      for (const it of model.items) {
        const cell = strip.el.querySelector(`[data-stat="${it.key}"]`);
        expect(cell, `${platform} ${it.key}`).toBeTruthy();
        expect(cell.hidden, `${platform} ${it.label} ${it.text}`).toBe(statTextHasNoObtainableNumber(it.text));
      }
      expect(strip.el.querySelector('[data-stat="records"]').hidden).toBe(false);
    }
  });

  it('あとから数が付いた欄は出す', () => {
    const strip = createVenueStatStrip(document);
    const hidden = {
      source: 'none', stale: false, ageMs: null, contentKind: '',
      items: [
        { key: 'records', label: '記録', text: '—', unit: '', isPlaceholder: true, face: '' },
        { key: 'estimatedStreamerTakeHome', label: '推定（配信者の受取）', text: '約¥2,400', unit: '', isPlaceholder: false, face: '' }
      ]
    };
    strip.paint(hidden);
    expect(strip.el.querySelector('[data-stat="records"]').hidden).toBe(true);
    expect(strip.el.querySelector('[data-stat="estimatedStreamerTakeHome"]').hidden).toBe(false);
    strip.paint({
      ...hidden,
      items: [
        { key: 'records', label: '記録', text: '8', unit: '件', isPlaceholder: false, face: '' },
        hidden.items[1]
      ]
    });
    expect(strip.el.querySelector('[data-stat="records"]').hidden).toBe(false);
  });
});

describe('createVenueStatStrip', () => {
  it('描いた値が DOM に入り、同じ値なら描き直さない(ちらつかない)', () => {
    const strip = createVenueStatStrip(document, { faces: { link: 'a.png' } });
    const model = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW });
    expect(strip.paint(model)).toBe(true);
    expect(strip.el.querySelector('[data-stat="records"] .nlsb-stat__val').textContent).toBe('81');
    expect(strip.el.querySelector('[data-stat="streamAge"] .nlsb-stat__val').textContent).toBe('2時間36分');
    expect(strip.el.dataset.source).toBe('mirror');
    expect(strip.el.querySelectorAll('.nlsb-stat')).toHaveLength(9);
    expect(strip.paint(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW + 1000 }))).toBe(false);
  });

  it('古くなったら is-stale と説明の title が付き、戻れば外れる', () => {
    const strip = createVenueStatStrip(document);
    strip.paint(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW + VENUE_STAT_STRIP_STALE_MS * 2 }));
    expect(strip.el.classList.contains('is-stale')).toBe(true);
    expect(strip.el.title).toContain('パネル');
    strip.paint(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW }));
    expect(strip.el.classList.contains('is-stale')).toBe(false);
    expect(strip.el.hasAttribute('title')).toBe(false);
  });
});

describe('動画・録画の「記録」は、横の欄の鏡と会場の写しの進んでいる方', () => {
  const snap = (/** @type {number|undefined} */ readComments, capturedAt = NOW - 2_000) => mirror({
    capturedAt, platform: 'youtube', platformFacts: { platform: 'youtube', contentKind: 'video', viewCount: 1000, readComments },
  });
  const records = (/** @type {any} */ m, /** @type {any} */ s) => byKey(buildVenueStatStripModel(m, { liveId: 'lv123', nowMs: NOW, selfSnap: s, platform: 'youtube' })).records?.text;

  it.each([
    ['鏡が遅れている', snap(305, NOW - 14_000), snap(904), '904'],
    ['鏡にまだ数が無い', snap(undefined), snap(904), '904'],
    ['鏡の方が進んでいる', snap(904), snap(305), '904'],
    ['写しが無い', snap(305), null, '305'],
    ['写しが別の配信', snap(305), { ...snap(904), liveId: 'lv999' }, '305'],
  ])('%s', (_name, m, s, want) => expect(records(m, s)).toBe(want));
});

describe('パネルを開かなくても数字が付く(会場が自分で作った写し)', () => {
  const self = () => mirror({ capturedAt: NOW - 3_000, recordsText: '70', concurrent: { estText: '55', estIsPlaceholder: false, subText: '直接値' } });

  it('鏡が無いとき、自分で作った写しを出す(source=self・stale ではない)', () => {
    const m = buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, selfSnap: self() });
    const k = byKey(m);
    expect(m.source).toBe('self');
    expect(m.stale).toBe(false);
    expect(k.concurrent.text).toBe('55');
    expect(k.records.text).toBe('70');
    expect(k.streamAge.text).toBe('2時間36分');
  });

  it('新しい鏡があれば鏡が正(パネルと同じ数字)', () => {
    const m = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, selfSnap: self() });
    expect(m.source).toBe('mirror');
    expect(byKey(m).concurrent.text).toBe('108');
  });

  it('鏡が古いとき、新しい写しに切り替わる。記録はその場で動く正本の件数が優先', () => {
    const m = buildVenueStatStripModel(mirror({ capturedAt: NOW - 300_000 }), { liveId: 'lv123', nowMs: NOW, selfSnap: self(), recordedCount: 75 });
    const k = byKey(m);
    expect(m.source).toBe('self');
    expect(k.concurrent.text).toBe('55');
    expect(k.records.text).toBe('75');
  });

  it('★鏡が新しく見えても動いていない(隠れた欄が1回書いたきり)なら写しを出す(2026-11-10 PC 実測: ニコ生で最初の約1分 記録 1 のまま)', () => {
    const m = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, selfSnap: self(), mirrorLive: false });
    expect(m.source).toBe('self');
    expect(byKey(m).concurrent.text).toBe('55');
    // 写しがまだ無いあいだは鏡のまま(空にしない)
    expect(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, mirrorLive: false }).source).toBe('mirror');
    // 動いている鏡は鏡が正
    expect(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, selfSnap: self(), mirrorLive: true }).source).toBe('mirror');
  });

  it('横の欄が開いていても、記録の数だけは後から取った方を出す(欄の描き直しを待たない)', () => {
    const records = (/** @type {any} */ mirrorSnap, /** @type {any} */ selfSnap) =>
      buildVenueStatStripModel(mirrorSnap, { liveId: 'lv123', nowMs: NOW, selfSnap, mirrorLive: true }).items.find((i) => i.key === 'records')?.text;
    const older = { capturedAt: NOW - 5_000 };
    const newer = { capturedAt: NOW - 1_000 };
    expect(records(mirror({ ...older, recordsText: '5' }), mirror({ ...newer, recordsText: '6' }))).toBe('6');
    // 配信者が消したコメントの分は減ってよい
    expect(records(mirror({ ...newer, recordsText: '5' }), mirror({ ...older, recordsText: '6' }))).toBe('5');
    expect(records(mirror({ ...older, recordsText: '5' }), mirror({ ...newer, recordsText: '—' }))).toBe('5');
    // 横の欄が読み終わる前に書いた「—」は、先に取れている数を隠さない(2026-12-28 TikTok のおすすめで動画を送った直後)
    expect(records(mirror({ ...newer, recordsText: '—' }), mirror({ ...older, recordsText: '1' }))).toBe('1');
    expect(records(mirror({ ...older, recordsText: '5' }), mirror({ ...newer, recordsText: '6', liveId: 'lv9' }))).toBe('5');
  });

  it('別の配信の写し・古い写しは使わない', () => {
    expect(buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, selfSnap: mirror({ liveId: 'lv9' }) }).source).toBe('none');
    const old = buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, selfSnap: mirror({ capturedAt: NOW - 300_000 }) });
    expect(old.source).toBe('none');
  });

  it('YouTube の鏡では来場者数・公式コメント・広告pt・ギフトpt を出さない', () => {
    const snap = mirror();
    snap.platform = 'youtube';
    snap.platformFacts = { viewers: 80, streamAgeProvenance: 'official', support: null };
    const m = buildVenueStatStripModel(snap, { liveId: 'lv123', nowMs: NOW });
    expect(m.items.map((i) => i.label)).toEqual(['記録', '同時視聴者数', '経過']);
    expect(byKey(m).concurrent.text).toBe('80');
    expect(byKey(m).concurrent.unit).toBe('人');
    const strip = createVenueStatStrip(document);
    expect(strip.paint(m)).toBe(true);
    expect(strip.el.querySelector('[data-stat="visitor"]')).toBeNull();
    expect(strip.el.querySelector('[data-stat="adPts"]')).toBeNull();
    expect(strip.el.querySelector('[data-stat="concurrent"] .nlsb-stat__label').textContent).toBe('同時視聴者数');
    expect(strip.paint(buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW }))).toBe(true);
    expect(strip.el.querySelectorAll('.nlsb-stat')).toHaveLength(9);
  });

  it('YouTube の会場は、ニコ生の形の鏡が同じ配信でも来場や広告ptを出さない', () => {
    const m = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW, platform: 'youtube' });
    expect(m.items.map((i) => i.label)).toEqual(['記録', '同時視聴者数', '経過']);
    expect(m.items.some((i) => i.label === '来場' || i.label === '広告pt' || i.label === '来場者数')).toBe(false);
  });

  it('ページのサービスが分かっているときは、鏡が来る前からニコ生のチップを出さない', () => {
    const m = buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, platform: 'twitch' });
    expect(m.items.map((i) => i.label)).toEqual(['記録', '視聴者数', '経過']);
    // 視聴者数は最初から「読み込み中」(「—」「推定中」にしない)
    expect(m.items.map((i) => i.text)).toEqual(['—', '読み込み中', '—']);
  });

  it('★記録件数が分からない(null)とき「0件」と出さない(2026-11-10 実機: パネル未起動で「記録 0件」)', () => {
    const k = byKey(buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, recordedCount: null }));
    expect(k.records.text).toBe('—');
    expect(byKey(buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, recordedCount: 0 })).records.text).toBe('0');
  });

  it('第2引数のコメントから、数字の帯の下に場の空気を出し、追加で更新する', () => {
    const host = document.createElement('div');
    const strip = createVenueStatStrip(document);
    host.appendChild(strip.el);
    const model = buildVenueStatStripModel(mirror(), { liveId: 'lv123', nowMs: NOW });
    expect(strip.paint(model, [
      { text: '応援してます、大好き！', userId: 'u1', name: '花子' },
      { text: '次の曲は何ですか？', userId: 'u2', name: '次郎' },
    ])).toBe(true);
    const atm = host.querySelector('[data-atmosphere-host]');
    expect(atm).toBeTruthy();
    expect(atm.hidden).toBe(false);
    expect(atm.textContent).toContain('場の空気');
    const sig = atm.getAttribute('data-sig');
    expect(strip.paint(model, [
      { text: '応援してます、大好き！', userId: 'u1', name: '花子' },
      { text: '次の曲は何ですか？', userId: 'u2', name: '次郎' },
    ])).toBe(false);
    expect(atm.getAttribute('data-sig')).toBe(sig);
    expect(strip.paint(model, [
      { text: '応援してます、大好き！', userId: 'u1', name: '花子' },
      { text: '次の曲は何ですか？', userId: 'u2', name: '次郎' },
      { text: 'www 笑った', userId: 'u3', name: '三郎' },
    ])).toBe(true);
    expect(atm.getAttribute('data-sig')).not.toBe(sig);
  });
});
