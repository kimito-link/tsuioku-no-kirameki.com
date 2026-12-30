/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import { INFLUENCE_ANNOUNCE_KEY, INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { followerSamplesStorageKey } from '../lib/platform/followerSampleStore.js';
import { collectInfluenceFaces } from '../lib/personTileDom.js';
import { beginVenueTiles, createVenueInfluenceMark, noteVenueBubbleSpeech, noteVenueTile, wireVenueInfluence } from './venueInfluenceMark.js';

function fakeEl() {
  const classes = new Set();
  const children = [];
  return {
    children,
    style: {},
    textContent: '',
    classList: {
      add(name) { classes.add(name); },
      contains(name) { return classes.has(name); },
    },
    append(node) { children.push(node); },
  };
}

describe('wireVenueInfluence', () => {
  /** @type {Document | undefined} */
  let savedDocument;

  afterEach(() => {
    if (savedDocument) globalThis.document = savedDocument;
    delete globalThis.chrome;
  });

  it('吹き出しを層へ足したときだけ人数の印を付ける', async () => {
    savedDocument = globalThis.document;
    const styles = [];
    globalThis.document = /** @type {any} */ ({
      getElementById: () => null,
      createElement: () => fakeEl(),
      head: { appendChild(node) { styles.push(node); return node; } },
      documentElement: { appendChild(node) { return node; } },
    });
    globalThis.chrome = /** @type {any} */ ({
      storage: {
        local: {
          get: () => Promise.resolve({
            [INFLUENCE_CACHE_KEY]: { 'nico:1572': { count: 8000, at: Date.now() } },
            [INFLUENCE_ANNOUNCE_KEY]: false,
            nls_follower_samples_lv1: [{ at: Date.now(), count: 10000, rounded: false }],
          }),
        },
        onChanged: { addListener() {}, removeListener() {} },
      },
    });
    const layer = {
      appendChild(node) { return node; },
    };
    wireVenueInfluence({
      bubbleLayer: layer,
      getVoicePlayer: () => ({ enabled: false }),
      getLiveId: () => 'lv1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const bubble = fakeEl();
    layer.appendChild(noteVenueBubbleSpeech(bubble, { userId: '1572', speakerKey: '1572' }));
    const plain = fakeEl();
    layer.appendChild(plain);
    expect(styles).toHaveLength(1);
    expect(bubble.children).toHaveLength(1);
    expect(bubble.children[0].textContent).toBe('8000');
    expect(plain.children).toHaveLength(0);
  });
});

function faceTile() {
  const cell = document.createElement('span');
  cell.className = 'nl-story-userlane-cell';
  const img = document.createElement('img');
  img.className = 'nl-story-userlane-avatar';
  cell.appendChild(img);
  return { cell, img };
}

describe('会場の人数', () => {
  it('控えにある人は全員出し、金色は影響力のある人だけ', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    expect(mark.noteStorage({
      [INFLUENCE_CACHE_KEY]: {
        newValue: {
          'nico:40': { count: 40, at: now },
          'nico:12000': { count: 12000, at: now },
          'nico:9': { count: null, at: now },
          'yt:UCownchannelownchannelow': { count: 46900000, at: now },
          'tw:@twitch': { count: 2512627, at: now },
          'ww:44510063': { count: 957, at: now },
          'sr:room40': { count: 40, at: now },
          'mx:18873012': { count: 3745, at: now },
        },
      },
      [followerSamplesStorageKey('lv1')]: {
        newValue: [{ at: now, count: 100000, rounded: false }],
      },
    })).toBe(true);

    expect(mark.markFor({ userId: '40' })).toEqual({ label: '40', gold: false });
    expect(mark.markFor({ userId: '12000' })).toEqual({ label: '1.2万', gold: true });
    expect(mark.markFor({ userId: '9' })).toBeNull();
    expect(mark.markFor({ userId: 'missing' })).toBeNull();
    expect(mark.markFor({ ytChannelId: 'UCownchannelownchannelow' })).toEqual({ label: '4690万', gold: true });
    expect(mark.markFor({ login: 'twitch' })).toEqual({ label: '251.2万', gold: true });
    expect(mark.markFor({ userId: 'ww:44510063' })).toEqual({ label: '957', gold: false });
    expect(mark.markFor({ userId: 'sr:room40' })).toEqual({ label: '40', gold: false });
    expect(mark.markFor({ userId: 'mx:18873012' })).toEqual({ label: '3745', gold: false });

    const quiet = faceTile();
    const gold = faceTile();
    const none = faceTile();
    const people = [
      { tile: quiet.cell, person: { entry: { userId: '40' } } },
      { tile: gold.cell, person: { entry: { userId: '12000' } } },
      { tile: none.cell, person: { entry: { userId: '9' } } },
    ];
    mark.patchTiles(people);
    expect(quiet.cell.querySelector('.nl-influence-tag')?.textContent).toBe('40');
    expect(quiet.cell.querySelector('.nl-influence-tag')?.className).toBe('nl-influence-tag is-quiet');
    expect(gold.cell.querySelector('.nl-influence-tag')?.textContent).toBe('1.2万');
    expect(gold.cell.querySelector('.nl-influence-tag')?.className).toBe('nl-influence-tag');
    expect(none.cell.querySelector('.nl-influence-tag')).toBeNull();
    expect(quiet.cell.querySelector('img')).toBe(quiet.img);
    mark.patchTiles(people);
    expect(quiet.cell.querySelectorAll('.nl-influence-tag')).toHaveLength(1);
    expect(gold.cell.querySelectorAll('.nl-influence-tag')).toHaveLength(1);
    expect(quiet.cell.querySelector('img')).toBe(quiet.img);

    const panel = document.createElement('div');
    panel.innerHTML = '<span class="nlsb-roster-title"><a href="/user/40">なな</a> の発言</span>';
    mark.noteSpeechUid('40');
    mark.paintCounts(panel);
    expect(panel.querySelector('.nlsb-speech-count')?.textContent).toBe('40');
    expect(panel.querySelector('.nlsb-speech-count')?.className).toBe('nlsb-speech-count');
    expect(mark.speechCountHtml('12000')).toBe('<span class="nlsb-speech-count is-gold">1.2万</span>');
    expect(mark.speechCountHtml('missing')).toBe('');
  });

  it('仮の数字でも席に残した他サービスのIDで人数を出す', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    mark.noteStorage({
      [INFLUENCE_CACHE_KEY]: {
        newValue: {
          'nico:8345678901': { count: 999999, at: now },
          'tw:58355428': { count: 2512627, at: now },
          'yt:UCownchannelownchannelow': { count: 12000, at: now },
        },
      },
      [followerSamplesStorageKey('lv1')]: { newValue: [{ at: now, count: 100000, rounded: false }] },
    });
    const twitch = { entry: { userId: '8345678901', ytChannelId: 'tw:58355428' } };
    const yt = { entry: { userId: '8123456789', ytChannelId: 'UCownchannelownchannelow' } };
    const unknown = { entry: { userId: '8000000001', ytChannelId: 'sr:missing' } };
    mark.stamp([twitch, yt, unknown]);
    expect(twitch.influenceLabel).toBe('251.2万');
    expect(twitch.influenceGold).toBe(true);
    expect(yt.influenceLabel).toBe('1.2万');
    expect(unknown.influenceLabel).toBeUndefined();
    const tile = faceTile().cell;
    mark.beginTiles();
    mark.noteTile(tile, twitch);
    mark.noteSpeechUid('8345678901');
    expect(mark.speechCountHtml('8345678901')).toBe('<span class="nlsb-speech-count is-gold">251.2万</span>');
    expect(mark.speechCountHtml('missing')).toBe('');
    const panel = document.createElement('div');
    panel.innerHTML = '<span class="nlsb-roster-title"><a href="https://www.twitch.tv/x">なな</a> の発言</span>';
    mark.paintCounts(panel);
    expect(panel.querySelector('.nlsb-speech-count')?.textContent).toBe('251.2万');
    expect(panel.querySelector('.nlsb-speech-count')?.className).toBe('nlsb-speech-count is-gold');
  });

  it('応援者トップの顔にも人数を付け、控えが変わったら追従する', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    // 応援者トップの人は仮の番号しか持たない。UC… はレーンの行から借りる
    const top = { userId: '8123456789', name: 'たろう' };
    mark.stamp([{ entry: { userId: '8123456789', ytChannelId: 'UCtopsupportertopsupport' } }]);
    const tile = faceTile().cell;
    mark.setTopTiles([{ tile, person: top }]);
    expect(tile.querySelector('.nl-influence-tag')).toBeNull();
    mark.noteStorage({
      [INFLUENCE_CACHE_KEY]: { newValue: { 'yt:UCtopsupportertopsupport': { count: 12000, at: now } } },
      [followerSamplesStorageKey('lv1')]: { newValue: [{ at: now, count: 100000, rounded: false }] },
    });
    mark.paintCounts(null);
    expect(tile.querySelector('.nl-influence-tag')?.textContent).toBe('1.2万');
  });

  it('席を1つ覚えるたびに、ほかの席を読み直さない(席数の2乗にしない)', () => {
    let reads = 0;
    const first = { entry: { get userId() { reads += 1; return '40'; } } };
    beginVenueTiles();
    noteVenueTile(faceTile().cell, first);
    const once = reads;
    expect(once).toBeGreaterThan(0);
    for (let i = 0; i < 50; i += 1) noteVenueTile(faceTile().cell, { entry: { userId: String(1000 + i) } });
    expect(reads).toBe(once);
    beginVenueTiles();
  });

  it('覚えた席には、控えの人数がその場で付く', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    mark.noteStorage({ [INFLUENCE_CACHE_KEY]: { newValue: { 'nico:40': { count: 40, at: now } } } });
    const tile = faceTile().cell;
    mark.noteTile(tile, { entry: { userId: '40' } });
    expect(tile.querySelector('.nl-influence-tag')?.textContent).toBe('40');
  });

  it('ライブの席を作り直しても、動画の席の人数は後から届いたときに付く', () => {
    // 2026-12-24 本物の YouTube 動画で、人数が後から届いた 14 人の席に札が出なかった(ライブの席の描き直しが動画の席の控えを捨てていた)
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    const videoTile = faceTile().cell;
    mark.beginTiles('video');
    mark.noteTile(videoTile, { userId: '8123456789', channelId: 'UCvideoseatvideoseatvide' }, 'video');
    mark.beginTiles();
    mark.noteTile(faceTile().cell, { entry: { userId: '40' } });
    expect(videoTile.querySelector('.nl-influence-tag')).toBeNull();
    mark.noteStorage({ [INFLUENCE_CACHE_KEY]: { newValue: { 'yt:UCvideoseatvideoseatvide': { count: 5300, at: now } } } });
    mark.paintCounts(null);
    expect(videoTile.querySelector('.nl-influence-tag')?.textContent).toBe('5300');
  });

  it('PICK UP に出したあとで人数が届いても、次の発言を待たずに名前の横へ付く', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    const box = document.createElement('div');
    const name = document.createElement('a');
    box.append(name);
    mark.setPickup(name, { userId: '40' });
    expect(box.querySelector('.nlsb-speech-count')).toBeNull();
    mark.noteStorage({ [INFLUENCE_CACHE_KEY]: { newValue: { 'nico:40': { count: 25000, at: now } } } });
    mark.paintCounts(null);
    expect(box.querySelector('.nlsb-speech-count')?.textContent).toBe('2.5万');
    mark.setPickup(name, { userId: '41' }); // 人数の無い人に替わったら消える
    mark.paintCounts(null);
    expect(box.querySelector('.nlsb-speech-count')).toBeNull();
  });

  it('応援者トップは、レーンの行が入れ替わったら付け直す', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    mark.noteStorage({ [INFLUENCE_CACHE_KEY]: { newValue: { 'yt:UCtopsupportertopsupport': { count: 300, at: now } } } });
    const tile = faceTile().cell;
    mark.setTopTiles([{ tile, person: { userId: '8123456789' } }]);
    expect(tile.querySelector('.nl-influence-tag')).toBeNull();
    mark.stamp([{ entry: { userId: '8123456789', ytChannelId: 'UCtopsupportertopsupport' } }]);
    expect(tile.querySelector('.nl-influence-tag')?.textContent).toBe('300');
  });

  it('ホバーカードは、開いている間に届いた人数も出し、閉じたら人の印を外す', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    const card = document.createElement('div');
    card.innerHTML = '<div class="nlsb-hover-card__name">はな</div><div class="nlsb-hover-card__id">ID</div>';
    document.body.append(card);
    mark.setHoverCard(card, '10000001');
    expect(card.querySelector('.nlsb-speech-count')).toBeNull();
    mark.noteStorage({ [INFLUENCE_CACHE_KEY]: { newValue: { 'nico:10000001': { count: 300, at: now } } } });
    mark.paintCounts(null);
    expect(card.querySelector('.nlsb-hover-card__name .nlsb-speech-count')?.textContent).toContain('300');
    expect(collectInfluenceFaces(document.body)).toEqual([expect.objectContaining({ keys: 'nico:10000001', hasBadge: true })]);
    mark.setHoverCard(null, '');
    expect(collectInfluenceFaces(document.body)[0].keys).toBe('');
    card.remove();
  });

  it('読み上げの設定だけでは席を更新しない', () => {
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    expect(mark.noteStorage({ [INFLUENCE_ANNOUNCE_KEY]: { newValue: true } })).toBe(false);
  });

  it('席の数字は控えの人数を付け、上限は無い', () => {
    const now = Date.now();
    const mark = createVenueInfluenceMark({ getLiveId: () => 'lv1' });
    /** @type {Record<string, { count: number, at: number }>} */
    const cache = {};
    /** @type {Array<{ entry: { userId: string }, influenceLabel?: string, influenceGold?: boolean }>} */
    const items = Array.from({ length: 12 }, (_, i) => {
      const userId = String(20000 + i);
      cache[`nico:${userId}`] = { count: i === 11 ? 40 : 20000, at: now };
      return { entry: { userId } };
    });
    mark.noteStorage({
      [INFLUENCE_CACHE_KEY]: { newValue: cache },
      [followerSamplesStorageKey('lv1')]: { newValue: [{ at: now, count: 100000, rounded: false }] },
    });
    mark.stamp(items);
    expect(items.filter((item) => item.influenceLabel)).toHaveLength(12);
    expect(items[0].influenceGold).toBe(true);
    expect(items[11]).toMatchObject({ influenceLabel: '40', influenceGold: false });
  });
});
