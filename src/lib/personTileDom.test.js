/** @vitest-environment happy-dom */
import { describe, it, expect, vi } from 'vitest';
import { buildPersonTileEl, syncPersonTileInfluence } from './personTileDom.js';

/**
 * characterization test: buildPersonTileEl は renderStoryUserLaneDom.js:fillLaneTier の
 * ループ本体をそのまま切り出したもの。生成 DOM を1バイトも変えないことを固定する。
 */

/** @param {Partial<import('./personTileDom.js').PersonTileIo>} [over] */
function makeIo(over = {}) {
  return {
    // 既定はリクエストをそのまま使う(pickDisplaySrc は表示用差し替えの口だが、
    // 本テストでは「何が呼ばれ何が DOM に乗るか」を見たいので素通し)
    storyAvatarLoadGuard: {
      pickDisplaySrc: (s) => s,
      noteRemoteAttempt: vi.fn()
    },
    isHttpOrHttpsUrl: (u) => /^https?:\/\//.test(String(u)),
    storyTileUsesYukkuriTvStyle: () => false,
    ...over
  };
}

/** @param {Partial<import('./personTileDom.js').PersonTileItem>} [over] */
function makeItem(over = {}) {
  return {
    displaySrc: 'https://example.test/a.png',
    title: 'たろう',
    meta: { idLine: 'ID:123456', nameLine: 'たろう' },
    entry: { userId: '123456' },
    ...over
  };
}

describe('buildPersonTileEl', () => {
  it('数値ID(5〜14桁)は <a> リンクセルになり href/target/rel が付く', () => {
    const cell = buildPersonTileEl(makeItem({ entry: { userId: '123456' } }), makeIo());
    expect(cell.tagName).toBe('A');
    expect(cell.className).toBe('nl-story-userlane-cell nl-story-userlane-cell--linkable');
    expect(cell.getAttribute('href')).toBe('https://www.nicovideo.jp/user/123456');
    expect(cell.getAttribute('target')).toBe('_blank');
    expect(cell.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('匿名(a:xxx)など非数値IDは <span> セルでリンクにしない', () => {
    const cell = buildPersonTileEl(
      makeItem({ entry: { userId: 'a:anon' }, meta: { idLine: 'a:anon', nameLine: '匿名' } }),
      makeIo()
    );
    expect(cell.tagName).toBe('SPAN');
    expect(cell.className).toBe('nl-story-userlane-cell');
    expect(cell.getAttribute('href')).toBeNull();
  });

  // ドリフト検知: リンク可否は domain 正本 isNumericNicoUserId(^\d{5,14}$=本登録)に統一した。
  // venue 席(venueBar)も同基準。緩い nicoUserPageUrl(^\d{1,18}$)へ戻すと境界(4桁以下/15桁以上)で
  // popup と venue がズレ、これらが落ちる。
  it('本登録の境界: 5桁はリンク、4桁以下はリンクにしない', () => {
    const linkable = buildPersonTileEl(makeItem({ entry: { userId: '12345' } }), makeIo());
    expect(linkable.tagName).toBe('A');
    expect(linkable.getAttribute('href')).toBe('https://www.nicovideo.jp/user/12345');
    const tooShort = buildPersonTileEl(makeItem({ entry: { userId: '1234' } }), makeIo());
    expect(tooShort.tagName).toBe('SPAN');
    expect(tooShort.getAttribute('href')).toBeNull();
  });

  it('本登録の境界: 14桁はリンク、15桁以上はリンクにしない', () => {
    const linkable = buildPersonTileEl(makeItem({ entry: { userId: '12345678901234' } }), makeIo());
    expect(linkable.tagName).toBe('A');
    const tooLong = buildPersonTileEl(makeItem({ entry: { userId: '123456789012345' } }), makeIo());
    expect(tooLong.tagName).toBe('SPAN');
    expect(tooLong.getAttribute('href')).toBeNull();
  });

  it('userId が無い行も落ちずに <span> セルになる', () => {
    const cell = buildPersonTileEl(makeItem({ entry: {} }), makeIo());
    expect(cell.tagName).toBe('SPAN');
    expect(cell.className).toBe('nl-story-userlane-cell');
  });

  it('img/meta の構造(class・子の順序・テキスト)が固定どおり', () => {
    const cell = buildPersonTileEl(
      makeItem({ meta: { idLine: 'ID:123456', nameLine: 'たろう' } }),
      makeIo()
    );
    const img = cell.querySelector('img');
    const meta = cell.querySelector('.nl-story-userlane-meta');
    expect(img?.className).toBe('nl-story-userlane-avatar');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('decoding')).toBe('async');
    // 2026-06-22 会場「全員500人」: loading="lazy" は会場の3D変形でサムネ未ロードを招いたため撤回。
    //   即ロードに戻した(lazy 属性は付けない)。遅延化は会場側 IntersectionObserver で別途。
    expect(img?.getAttribute('loading')).toBe(null);
    // 子は img → meta の順
    expect(cell.children[0]).toBe(img);
    expect(cell.children[1]).toBe(meta);
    const idRow = meta?.querySelector('.nl-story-userlane-meta__id');
    const nameRow = meta?.querySelector('.nl-story-userlane-meta__name');
    expect(idRow?.textContent).toBe('ID:123456');
    expect(nameRow?.textContent).toBe('たろう');
    // meta の子は id → name の順
    expect(meta?.children[0]).toBe(idRow);
    expect(meta?.children[1]).toBe(nameRow);
  });

  it('人数の印が無いときは顔の直下に何も足さない。印があるときだけ右下に出す', () => {
    const plain = buildPersonTileEl(makeItem(), makeIo());
    expect(plain.querySelector('.nl-influence-tag')).toBeNull();
    expect(plain.children[0].tagName).toBe('IMG');
    const marked = buildPersonTileEl(makeItem({ influenceLabel: '1.2万', influenceGold: true }), makeIo());
    const tag = marked.querySelector('.nl-influence-tag');
    expect(tag?.textContent).toBe('1.2万');
    expect(tag?.className).toBe('nl-influence-tag');
    expect(marked.children[0].className).toBe('nl-influence-face');
    expect(marked.querySelector('img')?.className).toBe('nl-story-userlane-avatar');
    const quiet = buildPersonTileEl(makeItem({ influenceLabel: '40', influenceGold: false }), makeIo());
    expect(quiet.querySelector('.nl-influence-tag')?.className).toBe('nl-influence-tag is-quiet');
    expect(quiet.querySelector('.nl-influence-tag')?.textContent).toBe('40');
  });

  it('使い回したタイルは同じ顔のまま人数だけ付く。不明なら札を外す', () => {
    const cell = buildPersonTileEl(makeItem(), makeIo());
    const img = cell.querySelector('img');
    syncPersonTileInfluence(cell, { influenceLabel: '40', influenceGold: false });
    expect(cell.querySelector('img')).toBe(img);
    expect(cell.querySelector('.nl-influence-tag')?.textContent).toBe('40');
    expect(cell.querySelector('.nl-influence-tag')?.className).toBe('nl-influence-tag is-quiet');
    syncPersonTileInfluence(cell, { influenceLabel: '1.2万', influenceGold: true });
    expect(cell.querySelector('img')).toBe(img);
    expect(cell.querySelector('.nl-influence-tag')?.className).toBe('nl-influence-tag');
    syncPersonTileInfluence(cell, {});
    expect(cell.querySelector('.nl-influence-tag')).toBeNull();
    expect(cell.querySelector('img')).toBe(img);
  });

  it('表示 src は pickDisplaySrc の戻りを使い、noteRemoteAttempt にはリクエスト元を渡す', () => {
    const note = vi.fn();
    const io = makeIo({
      storyAvatarLoadGuard: {
        pickDisplaySrc: () => 'https://cdn.test/display.png',
        noteRemoteAttempt: note
      }
    });
    const cell = buildPersonTileEl(makeItem({ displaySrc: 'https://origin.test/req.png' }), io);
    const img = cell.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://cdn.test/display.png');
    expect(note).toHaveBeenCalledWith(img, 'https://origin.test/req.png', '123456');
  });

  it('tv-fallback 判定が true のとき nl-avatar--tv-fallback class が付く', () => {
    const cell = buildPersonTileEl(makeItem(), makeIo({ storyTileUsesYukkuriTvStyle: () => true }));
    const img = cell.querySelector('img');
    expect(img?.classList.contains('nl-avatar--tv-fallback')).toBe(true);
  });

  it('http(s) 画像のとき referrerPolicy=no-referrer が付く', () => {
    const cell = buildPersonTileEl(makeItem({ displaySrc: 'https://x.test/a.png' }), makeIo());
    expect(cell.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('data: 画像(非http)では referrerPolicy を付けない', () => {
    const io = makeIo();
    const cell = buildPersonTileEl(makeItem({ displaySrc: 'data:image/png;base64,AAAA' }), io);
    expect(cell.querySelector('img')?.getAttribute('referrerpolicy')).toBeNull();
  });

  it('tip: userId が idLine と違うと "title | uid"、同じなら title だけ', () => {
    const diff = buildPersonTileEl(
      makeItem({ title: 'たろう', entry: { userId: '123456' }, meta: { idLine: 'ID:123456', nameLine: 'たろう' } }),
      makeIo()
    );
    expect(diff.querySelector('img')?.getAttribute('title')).toBe('たろう | 123456');
    expect(diff.getAttribute('title')).toBe('たろう | 123456');

    const same = buildPersonTileEl(
      makeItem({ title: 'はな', entry: { userId: 'a:zzz' }, meta: { idLine: 'a:zzz', nameLine: 'はな' } }),
      makeIo()
    );
    expect(same.querySelector('img')?.getAttribute('title')).toBe('はな');
  });

  it('SVG プレースホルダ + userId のとき upgradeAnonymousAvatarImage(img, uid, 64) を呼ぶ', () => {
    const upgrade = vi.fn();
    const io = makeIo({ upgradeAnonymousAvatarImage: upgrade });
    const cell = buildPersonTileEl(
      makeItem({ displaySrc: 'data:image/svg+xml;utf8,<svg/>', entry: { userId: 'a:anon' } }),
      io
    );
    expect(upgrade).toHaveBeenCalledTimes(1);
    expect(upgrade).toHaveBeenCalledWith(cell.querySelector('img'), 'a:anon', 64);
  });

  it('upgradeAnonymousAvatarImage 未提供でも SVG プレースホルダで落ちない', () => {
    const io = makeIo(); // upgrade なし
    expect(() =>
      buildPersonTileEl(makeItem({ displaySrc: 'data:image/svg+xml;utf8,<svg/>' }), io)
    ).not.toThrow();
  });
});

describe('buildPersonTileEl: 合成済みの顔があるなら、最初から顔(PNG)を出す(v0.1.1685・ちらつき対策)', () => {
  const SVG = 'data:image/svg+xml;charset=utf-8,%3Csvg%3E';
  const PNG = 'data:image/png;base64,AAAA';

  it('★匿名の仮の顔(SVG)が要求され、合成済みの顔(PNG)がメモリにあれば、img は最初から PNG(SVG→PNG の差し替えちらつきを出さない)', () => {
    const upgrade = vi.fn();
    const cell = buildPersonTileEl(
      makeItem({ displaySrc: SVG, entry: { userId: 'a:anon1' }, meta: { idLine: 'a:anon1', nameLine: '匿名' } }),
      makeIo({ upgradeAnonymousAvatarImage: upgrade, cachedAnonymousFace: (k) => (k === 'a:anon1' ? PNG : '') })
    );
    const img = cell.querySelector('img');
    expect(img.getAttribute('src')).toBe(PNG);
    // 顔の管理(キー付け・あとの差し替え)は従来どおり呼ぶ
    expect(upgrade).toHaveBeenCalledTimes(1);
  });

  it('★合成済みの顔が無ければ、従来どおり SVG から始まる(変化なし)', () => {
    const cell = buildPersonTileEl(
      makeItem({ displaySrc: SVG, entry: { userId: 'a:anon2' }, meta: { idLine: 'a:anon2', nameLine: '匿名' } }),
      makeIo({ upgradeAnonymousAvatarImage: vi.fn(), cachedAnonymousFace: () => '' })
    );
    expect(cell.querySelector('img').getAttribute('src')).toBe(SVG);
  });

  it('★本物のアイコン URL(SVG でない)は、顔のキャッシュがあっても触らない', () => {
    const cell = buildPersonTileEl(
      makeItem({ displaySrc: 'https://example.test/a.png' }),
      makeIo({ upgradeAnonymousAvatarImage: vi.fn(), cachedAnonymousFace: () => PNG })
    );
    expect(cell.querySelector('img').getAttribute('src')).toBe('https://example.test/a.png');
  });

  it('cachedAnonymousFace を渡さない呼び出し(会場など)は従来どおり', () => {
    const cell = buildPersonTileEl(
      makeItem({ displaySrc: SVG, entry: { userId: 'a:anon3' }, meta: { idLine: 'a:anon3', nameLine: '匿名' } }),
      makeIo({ upgradeAnonymousAvatarImage: vi.fn() })
    );
    expect(cell.querySelector('img').getAttribute('src')).toBe(SVG);
  });
});

describe('buildPersonTileEl: 遠いマスの画像は近くに来てから読む(v0.1.2010・deferFarImages)', () => {
  const FALLBACK = 'data:image/svg+xml;utf8,<svg/>';
  /** @param {(img: any) => Promise<boolean>} whenNearViewport */
  const ioFar = (whenNearViewport, over = {}) => makeIo({
    storyAvatarLoadGuard: { pickDisplaySrc: () => FALLBACK, noteRemoteAttempt: vi.fn() },
    deferFarImages: true,
    whenNearViewport,
    ...over
  });

  it('★指定が無ければ今までどおり(lazy を付けない・確かめはすぐ始める)', () => {
    const io = makeIo({ storyAvatarLoadGuard: { pickDisplaySrc: () => FALLBACK, noteRemoteAttempt: vi.fn() } });
    const cell = buildPersonTileEl(makeItem(), io);
    const img = cell.querySelector('img');
    expect(img.getAttribute('loading')).toBe(null);
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).toHaveBeenCalledTimes(1);
  });

  it('★指定があれば loading=lazy が付き、本物の顔の確かめは近くに来るまで始めない', async () => {
    /** @type {(v: boolean) => void} */ let resolveNear = () => {};
    const io = ioFar(() => new Promise((r) => { resolveNear = r; }));
    const cell = buildPersonTileEl(makeItem(), io);
    document.body.appendChild(cell);
    const img = cell.querySelector('img');
    expect(img.getAttribute('loading')).toBe('lazy');
    // v0.1.2265: 遠いマスの最初の src は代わりの顔(本物の HTTPS を先に指すと白い空のマスになる)
    expect(img.getAttribute('src')).toBe(FALLBACK);
    expect(img.getAttribute('src')).not.toBe('https://example.test/a.png');
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).not.toHaveBeenCalled();
    resolveNear(true);
    await Promise.resolve(); await Promise.resolve();
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).toHaveBeenCalledTimes(1);
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).toHaveBeenCalledWith(img, 'https://example.test/a.png', makeItem().entry.userId);
    cell.remove();
  });

  it('v0.1.2250: ニコの式の usericon URL(404 が多い)は従来どおり代わりの顔から', () => {
    const io = ioFar(() => new Promise(() => {}));
    const item = makeItem();
    item.displaySrc = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/1234/12345678.jpg';
    const img = buildPersonTileEl(item, io).querySelector('img');
    expect(img.getAttribute('src')).toBe(FALLBACK);
  });

  it('v0.1.2265: 遠いマスの最初の src は代わりの顔(HTTPS のままで空にしない)', () => {
    const io = ioFar(() => new Promise(() => {}));
    const img = buildPersonTileEl(makeItem(), io).querySelector('img');
    expect(img.getAttribute('src')).toBe(FALLBACK);
    expect(img.getAttribute('src') || '').not.toMatch(/^https?:/);
    expect(img.getAttribute('src')).toBeTruthy();
    img.src = 'https://example.test/a.png';
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toBe(FALLBACK);
  });

  it('★近くに来る前に外されたマス(near=false)は確かめを始めない', async () => {
    const io = ioFar(() => Promise.resolve(false));
    buildPersonTileEl(makeItem(), io);
    await Promise.resolve(); await Promise.resolve();
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).not.toHaveBeenCalled();
  });

  it('★もう読めると分かっている顔(表示 src が要求どおり)は待たせない', () => {
    const io = ioFar(() => new Promise(() => {}), { storyAvatarLoadGuard: { pickDisplaySrc: (s) => s, noteRemoteAttempt: vi.fn() } });
    buildPersonTileEl(makeItem(), io);
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).toHaveBeenCalledTimes(1);
  });

  it('★whenNearViewport が無ければ deferFarImages だけでは何も変えない', () => {
    const io = makeIo({ storyAvatarLoadGuard: { pickDisplaySrc: () => FALLBACK, noteRemoteAttempt: vi.fn() }, deferFarImages: true });
    const cell = buildPersonTileEl(makeItem(), io);
    expect(cell.querySelector('img').getAttribute('loading')).toBe(null);
    expect(io.storyAvatarLoadGuard.noteRemoteAttempt).toHaveBeenCalledTimes(1);
  });
});

describe('personTileLines: ID の行と名前の行が同じなら2重に出さない(2026-12-10)', async () => {
  const { personTileLines } = await import('./personTileDom.js');
  it('同じ文字(@ の有無・全角半角・大文字小文字の違いも)なら ID の行を空にし、名前は残す', () => {
    expect(personTileLines('山岡士郎-b8i', '山岡士郎-b8i')).toEqual({ idLine: '', nameLine: '山岡士郎-b8i' });
    expect(personTileLines('@KviBaba', 'kvibaba')).toEqual({ idLine: '', nameLine: 'kvibaba' });
  });
  it('違えば両方そのまま・空はそのまま', () => {
    expect(personTileLines('@romi_hoshino', '星野ロミ')).toEqual({ idLine: '@romi_hoshino', nameLine: '星野ロミ' });
    expect(personTileLines('', '')).toEqual({ idLine: '', nameLine: '' });
    // 長いハンドルは ID の行が短くなって届く。短くする前の ID で同じ人の名前か決める
    expect(personTileLines('Alanw…sic', 'Alanwalkermusic', '@Alanwalkermusic')).toEqual({ idLine: '', nameLine: 'Alanwalkermusic' });
    expect(personTileLines('Alanw…sic', 'アラン', '@Alanwalkermusic').idLine).toBe('Alanw…sic');
  });
});

describe('buildPersonTileEl: 名前が2重に出ない(2026-12-10 りんく「名前が2重にでてる」)', () => {
  it('ID の行と名前の行が同じ YouTube のハンドルの人は、名前を1回だけ出す', () => {
    const el = buildPersonTileEl(makeItem({ meta: { idLine: '山岡士郎-b8i', nameLine: '山岡士郎-b8i' }, entry: { userId: '山岡士郎-b8i' } }), makeIo());
    const id = el.querySelector('.nl-story-userlane-meta__id')?.textContent;
    const name = el.querySelector('.nl-story-userlane-meta__name')?.textContent;
    expect([id, name]).toEqual(['', '山岡士郎-b8i']);
  });
});
