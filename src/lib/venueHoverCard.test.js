/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import {
  readVenueTileThumbState,
  buildVenueHoverCardModel,
  HOVER_LAST_TEXT_MAX,
  createVenueHoverCardEl,
  renderVenueHoverCard,
  resolveVenueHoverCardPlacement,
  formatVenueHoverRelativeTime
} from './venueHoverCard.js';
import { avatarFallbackFaceForUrl } from './avatarFallbackFromUrl.js';

/**
 * venueHoverCard.js — 会場アイコンのホバープレビューカード(純ロジック+DOMビルダー)。
 * 設計正本: venue-avatar-hover-preview-DESIGN系(wayfinder→to-spec方式・SPEC.md §4.1)。
 * buildPersonTileEl(personTileDom.js)は一切変更しない・新しいID判定ロジックは作らない。
 */

describe('readVenueTileThumbState', () => {
  function makeCell({ src = '', tvFallback = false, complete = true, naturalWidth = 64 } = {}) {
    const cell = document.createElement('a');
    cell.className = 'nl-story-userlane-cell';
    const img = document.createElement('img');
    img.className = 'nl-story-userlane-avatar';
    if (tvFallback) img.classList.add('nl-avatar--tv-fallback');
    img.src = src;
    Object.defineProperty(img, 'complete', { value: complete, configurable: true });
    Object.defineProperty(img, 'naturalWidth', { value: naturalWidth, configurable: true });
    cell.appendChild(img);
    return cell;
  }

  it('data:image/svg+xml は identicon と判定する', () => {
    const cell = makeCell({ src: 'data:image/svg+xml;base64,ABC' });
    const state = readVenueTileThumbState(cell);
    expect(state.kind).toBe('identicon');
    expect(state.load).toBe('ok');
  });

  it('nl-avatar--tv-fallback クラスは tv-fallback と判定する', () => {
    const cell = makeCell({ src: 'https://example.test/tv.png', tvFallback: true });
    const state = readVenueTileThumbState(cell);
    expect(state.kind).toBe('tv-fallback');
  });

  it('http(s) URL(tv-fallbackでもidenticonでもない)は real-http と判定する', () => {
    const cell = makeCell({ src: 'https://example.test/real.png' });
    const state = readVenueTileThumbState(cell);
    expect(state.kind).toBe('real-http');
  });

  it('complete かつ naturalWidth=0 は failed(白丸)と判定する', () => {
    const cell = makeCell({ src: 'https://example.test/broken.png', complete: true, naturalWidth: 0 });
    const state = readVenueTileThumbState(cell);
    expect(state.load).toBe('failed');
  });

  it('未complete(読み込み中)は loading と判定する', () => {
    const cell = makeCell({ src: 'https://example.test/slow.png', complete: false, naturalWidth: 0 });
    const state = readVenueTileThumbState(cell);
    expect(state.load).toBe('loading');
  });

  it('complete かつ naturalWidth>0 は ok と判定する', () => {
    const cell = makeCell({ src: 'https://example.test/ok.png', complete: true, naturalWidth: 64 });
    const state = readVenueTileThumbState(cell);
    expect(state.load).toBe('ok');
  });

  it('imgの無いセル/nullでも落ちず kind=none load=loading を返す(観測のみ・例外を投げない)', () => {
    const emptyCell = document.createElement('span');
    expect(readVenueTileThumbState(emptyCell).kind).toBe('none');
    expect(readVenueTileThumbState(null).kind).toBe('none');
    expect(readVenueTileThumbState(undefined).kind).toBe('none');
  });
});

describe('buildVenueHoverCardModel', () => {
  const baseThumb = { src: 'https://example.test/a.png', kind: 'real-http', load: 'ok' };

  it('数値ID(5〜14桁)は idKind=registered になり「本登録」ラベルが付く', () => {
    const model = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'たろう', count: 3, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(model.idKind).toBe('registered');
    expect(model.idLine).toContain('本登録');
    expect(model.idLine).toContain('12345678');
  });

  it('本登録の境界: 4桁以下/15桁以上は registered にしない(personTileDom.jsと同じisNumericNicoUserId基準)', () => {
    const tooShort = buildVenueHoverCardModel({
      uid: '1234', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(tooShort.idKind).not.toBe('registered');
    const tooLong = buildVenueHoverCardModel({
      uid: '123456789012345', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(tooLong.idKind).not.toBe('registered');
  });

  it('匿名(a:xxx)は idKind=anonymous でカード情報自体は全部出る(全員主役)', () => {
    const model = buildVenueHoverCardModel({
      uid: 'a:xyz', displayName: '匿名さん', count: 5, hasGift: true, giftCount: 1, venueRank: 0, thumb: baseThumb
    });
    expect(model.idKind).toBe('anonymous');
    expect(model.idLine).toContain('匿名');
    expect(model.displayName).toBe('匿名さん');
    expect(model.statLine).toContain('5');
  });

  it('uidが空ならidKind=noneでも情報は出る', () => {
    const model = buildVenueHoverCardModel({
      uid: '', displayName: '名無し', count: 1, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(model.idKind).toBe('none');
    expect(model.displayName).toBe('名無し');
  });

  it('load!==ok の http サムネは avatarSrc を空にする(失敗URLの野良再プローブ禁止)', () => {
    const failedModel = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://example.test/broken.png', kind: 'real-http', load: 'failed' }
    });
    expect(failedModel.avatarSrc).toBe('');
    const okModel = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://example.test/ok.png', kind: 'real-http', load: 'ok' }
    });
    expect(okModel.avatarSrc).toBe('https://example.test/ok.png');
  });

  it('identicon/tv-fallback はload状態に関わらずavatarSrcをそのまま出す(生成物でありネットワーク先ではない)', () => {
    const model = buildVenueHoverCardModel({
      uid: 'a:xyz', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'data:image/svg+xml;base64,ABC', kind: 'identicon', load: 'ok' }
    });
    expect(model.avatarSrc).toBe('data:image/svg+xml;base64,ABC');
  });

  it('venueRank 1〜3 だけ statLine に順位が入り、0/4以上では入らない', () => {
    const rank1 = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 1, thumb: baseThumb
    });
    expect(rank1.statLine).toContain('🥇');
    const rank2 = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 2, thumb: baseThumb
    });
    expect(rank2.statLine).toContain('🥈');
    const rank3 = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 3, thumb: baseThumb
    });
    expect(rank3.statLine).toContain('🥉');
    const rank0 = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(rank0.statLine).not.toMatch(/[🥇🥈🥉]/u);
    const rank4 = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 4, thumb: baseThumb
    });
    expect(rank4.statLine).not.toMatch(/[🥇🥈🥉]/u);
  });

  it('hasGift=trueならギフト件数がstatLineに入る', () => {
    const model = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: true, giftCount: 3, venueRank: 0, thumb: baseThumb
    });
    expect(model.statLine).toContain('3');
  });

  it('hasGift=falseならギフト言及なし', () => {
    const model = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(model.statLine).not.toContain('🎁');
  });

  it('thumbStatusLabelがkind/loadの組み合わせごとに人間可読な文言を返す(diagMode:trueのとき)', () => {
    // 2026-07-30(MVP-1): thumbStatusLabelはdiagMode:trueのときだけ非空になる仕様に変更。
    expect(buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://x', kind: 'real-http', load: 'ok' }, diagMode: true
    }).thumbStatusLabel).toContain('実サムネ');
    expect(buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://x', kind: 'real-http', load: 'failed' }, diagMode: true
    }).thumbStatusLabel).toContain('失敗');
    expect(buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: '', kind: 'none', load: 'loading' }, diagMode: true
    }).thumbStatusLabel).toContain('読み込み中');
    expect(buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'data:image/svg+xml;x', kind: 'identicon', load: 'ok' }, diagMode: true
    }).thumbStatusLabel).toContain('代替顔');
    expect(buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://x', kind: 'tv-fallback', load: 'ok' }, diagMode: true
    }).thumbStatusLabel).toContain('公式デフォルト');
  });

  it('不正入力(undefined/null相当のフィールド)でも落ちない', () => {
    expect(() => buildVenueHoverCardModel({})).not.toThrow();
    const model = buildVenueHoverCardModel({});
    expect(model.idKind).toBe('none');
  });

  // 2026-07-30(council-fable設計・venue-hover-card-content-DESIGN.md MVP-1): 診断情報
  // (サムネ状態ラベル)は🩺状態パネル開時のみ表示する。thumbKind/thumbLoadはdiagModeに
  // 関わらず常に返す(dataset刻印=機械層はモード非依存・地雷G-4)。
  describe('diagMode(サムネ診断ラベルの表示ゲート)', () => {
    const baseThumb = { src: 'https://example.test/a.png', kind: 'real-http', load: 'ok' };

    it('diagMode未指定ならthumbStatusLabelは空文字', () => {
      const model = buildVenueHoverCardModel({
        uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
      });
      expect(model.thumbStatusLabel).toBe('');
    });

    it('diagMode:falseならthumbStatusLabelは空文字', () => {
      const model = buildVenueHoverCardModel({
        uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb,
        diagMode: false
      });
      expect(model.thumbStatusLabel).toBe('');
    });

    it('diagMode:trueなら現行どおりのラベルが返る', () => {
      const model = buildVenueHoverCardModel({
        uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb,
        diagMode: true
      });
      expect(model.thumbStatusLabel).toBe('実サムネ');
    });

    it('diagMode:trueで読み込み失敗(白丸)ならその旨のラベルが返る', () => {
      const model = buildVenueHoverCardModel({
        uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: { src: 'https://example.test/broken.png', kind: 'real-http', load: 'failed' },
        diagMode: true
      });
      expect(model.thumbStatusLabel).toContain('失敗');
    });

    it('thumbKind/thumbLoadはdiagModeに関わらず常に値を持つ(機械層はモード非依存)', () => {
      const withDiag = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb, diagMode: true
      });
      const withoutDiag = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb, diagMode: false
      });
      expect(withDiag.thumbKind).toBe('real-http');
      expect(withDiag.thumbLoad).toBe('ok');
      expect(withoutDiag.thumbKind).toBe('real-http');
      expect(withoutDiag.thumbLoad).toBe('ok');
    });
  });
});

describe('resolveVenueHoverCardPlacement', () => {
  const viewport = { width: 1280, height: 800 };

  it('上に十分な余白があれば placement=above になる', () => {
    const result = resolveVenueHoverCardPlacement({
      anchor: { left: 500, top: 300, width: 48, height: 48 },
      card: { width: 200, height: 150 },
      viewport
    });
    expect(result.placement).toBe('above');
    expect(result.top).toBeLessThan(300);
  });

  it('上に入らないとき placement=below にフリップする', () => {
    const result = resolveVenueHoverCardPlacement({
      anchor: { left: 500, top: 10, width: 48, height: 48 },
      card: { width: 200, height: 150 },
      viewport
    });
    expect(result.placement).toBe('below');
    expect(result.top).toBeGreaterThan(10);
  });

  it('左端で viewport 内にクランプされる(margin既定8px)', () => {
    const result = resolveVenueHoverCardPlacement({
      anchor: { left: 2, top: 300, width: 48, height: 48 },
      card: { width: 200, height: 150 },
      viewport
    });
    expect(result.left).toBeGreaterThanOrEqual(8);
  });

  it('右端で viewport 内にクランプされる', () => {
    const result = resolveVenueHoverCardPlacement({
      anchor: { left: 1270, top: 300, width: 48, height: 48 },
      card: { width: 200, height: 150 },
      viewport
    });
    expect(result.left + 200).toBeLessThanOrEqual(1280 - 8 + 0.001);
  });

  it('anchor/card/viewportが不正でも例外を投げず有限の座標を返す', () => {
    const result = resolveVenueHoverCardPlacement({});
    expect(Number.isFinite(result.left)).toBe(true);
    expect(Number.isFinite(result.top)).toBe(true);
  });
});

describe('createVenueHoverCardEl / renderVenueHoverCard', () => {
  it('カードDOM構造(クラス・子順序)を持つ', () => {
    const doc = document;
    const cardEl = createVenueHoverCardEl(doc);
    expect(cardEl.className).toBe('nlsb-hover-card');
    const avatarBox = cardEl.querySelector('.nlsb-hover-card__avatar-box');
    expect(avatarBox).toBeTruthy();
    expect(avatarBox.querySelector('.nlsb-hover-card__avatar')).toBeTruthy();
    expect(cardEl.querySelector('.nlsb-hover-card__body')).toBeTruthy();
    expect(cardEl.querySelector('.nlsb-hover-card__name')).toBeTruthy();
    expect(cardEl.querySelector('.nlsb-hover-card__id')).toBeTruthy();
    expect(cardEl.querySelector('.nlsb-hover-card__stats')).toBeTruthy();
    expect(cardEl.querySelector('.nlsb-hover-card__thumb-status')).toBeTruthy();
  });

  it('renderVenueHoverCardはモデルの中身をDOMへ反映する', () => {
    const cardEl = createVenueHoverCardEl(document);
    const model = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'たろう', count: 3, hasGift: true, giftCount: 2, venueRank: 1,
      thumb: { src: 'https://example.test/a.png', kind: 'real-http', load: 'ok' }
    });
    renderVenueHoverCard(cardEl, model);
    expect(cardEl.querySelector('.nlsb-hover-card__name').textContent).toBe('たろう');
    expect(cardEl.querySelector('.nlsb-hover-card__id').textContent).toContain('本登録');
    expect(cardEl.querySelector('.nlsb-hover-card__avatar').src).toContain('example.test/a.png');
    expect(cardEl.dataset.thumbKind).toBe('real-http');
    expect(cardEl.dataset.thumbLoad).toBe('ok');
  });

  it('avatarSrcが空ならavatar imgをhiddenにする', () => {
    const cardEl = createVenueHoverCardEl(document);
    const model = buildVenueHoverCardModel({
      uid: '12345678', displayName: 'x', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: 'https://example.test/broken.png', kind: 'real-http', load: 'failed' }
    });
    renderVenueHoverCard(cardEl, model);
    expect(cardEl.querySelector('.nlsb-hover-card__avatar').hidden).toBe(true);
  });

  it('読めない顔は正本のゆっくり顔になり、別の人へ使い回しても前の失敗は残らない', () => {
    const urlA = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/12345.jpg';
    const urlB = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/34/67890.jpg';
    const cardEl = createVenueHoverCardEl(document);
    const img = cardEl.querySelector('.nlsb-hover-card__avatar');
    renderVenueHoverCard(cardEl, buildVenueHoverCardModel({
      uid: '12345', displayName: 'A', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: urlA, kind: 'real-http', load: 'ok' }
    }));
    img.dispatchEvent(new Event('error'));
    expect(img.hidden).toBe(false);
    expect(img.src).toBe(avatarFallbackFaceForUrl(urlA));
    renderVenueHoverCard(cardEl, buildVenueHoverCardModel({
      uid: '67890', displayName: 'B', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: urlB, kind: 'real-http', load: 'ok' }
    }));
    img.dispatchEvent(new Event('error'));
    expect(img.src).toBe(avatarFallbackFaceForUrl(urlB));
    renderVenueHoverCard(cardEl, buildVenueHoverCardModel({
      uid: '1', displayName: 'C', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: '', kind: 'none', load: 'loading' }
    }));
    expect(img.hidden).toBe(true);
  });

  it('2回目のrenderでノードを再生成しない(同一要素の中身差し替え)', () => {
    const cardEl = createVenueHoverCardEl(document);
    const nameEl1 = cardEl.querySelector('.nlsb-hover-card__name');
    renderVenueHoverCard(cardEl, buildVenueHoverCardModel({
      uid: '1', displayName: 'A', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: '', kind: 'none', load: 'loading' }
    }));
    renderVenueHoverCard(cardEl, buildVenueHoverCardModel({
      uid: '2', displayName: 'B', count: 0, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: { src: '', kind: 'none', load: 'loading' }
    }));
    const nameEl2 = cardEl.querySelector('.nlsb-hover-card__name');
    expect(nameEl1).toBe(nameEl2);
    expect(nameEl2.textContent).toBe('B');
  });
});

// 2026-07-30(council-fable設計・venue-hover-card-content-DESIGN.md MVP-2): 「最後に
// コメントした時刻」を相対時刻でstatLineに追加する。参加者データに既に存在するlastAt
// (新規API取得なし)から算出する純関数。
describe('formatVenueHoverRelativeTime', () => {
  it('59秒未満は「たった今」', () => {
    expect(formatVenueHoverRelativeTime(1000, 1000 + 59_000)).toBe('たった今');
  });

  it('60秒ちょうどは「1分前」(境界)', () => {
    expect(formatVenueHoverRelativeTime(1, 60_001)).toBe('1分前');
  });

  it('59分は「59分前」、60分(1時間)は「1時間前」', () => {
    expect(formatVenueHoverRelativeTime(1, 1 + 59 * 60_000)).toBe('59分前');
    expect(formatVenueHoverRelativeTime(1, 1 + 60 * 60_000)).toBe('1時間前');
  });

  it('23時間は「23時間前」、24時間(1日)は「1日前」', () => {
    expect(formatVenueHoverRelativeTime(1, 1 + 23 * 3_600_000)).toBe('23時間前');
    expect(formatVenueHoverRelativeTime(1, 1 + 24 * 3_600_000)).toBe('1日前');
  });

  it('29日は「29日前」、30日超は空文字(クロック異常とみなしfail-closed)', () => {
    expect(formatVenueHoverRelativeTime(1, 1 + 29 * 86_400_000)).toBe('29日前');
    expect(formatVenueHoverRelativeTime(1, 1 + 30 * 86_400_000 + 1)).toBe('');
  });

  it('負値(時計ズレ)は「たった今」に丸める', () => {
    expect(formatVenueHoverRelativeTime(1000, 500)).toBe('たった今');
  });

  it('lastAt/nowMsが0・負・NaN・非数値なら空文字(壊れない)', () => {
    expect(formatVenueHoverRelativeTime(0, 1000)).toBe('');
    expect(formatVenueHoverRelativeTime(-1, 1000)).toBe('');
    expect(formatVenueHoverRelativeTime(NaN, 1000)).toBe('');
    expect(formatVenueHoverRelativeTime(1000, 0)).toBe('');
    expect(formatVenueHoverRelativeTime('x', 1000)).toBe('');
  });
});

describe('buildVenueHoverCardModel: lastAt相対時刻のstatLine反映(MVP-2)', () => {
  const baseThumb = { src: '', kind: 'none', load: 'loading' };

  it('lastAt/nowMsが両方有効なら発言数の後ろに相対時刻が括弧で付く', () => {
    const model = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 12, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 3 * 60_000
    });
    expect(model.statLine).toContain('発言 12(3分前)');
  });

  it('lastAt/nowMsのどちらかが欠損なら現行どおり(後方互換恒等)', () => {
    const noTime = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 12, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb
    });
    expect(noTime.statLine).toBe('発言 12');
    const onlyLastAt = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 12, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb, lastAt: 1000
    });
    expect(onlyLastAt.statLine).toBe('発言 12');
    const onlyNowMs = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 12, hasGift: false, giftCount: 0, venueRank: 0, thumb: baseThumb, nowMs: 1000
    });
    expect(onlyNowMs.statLine).toBe('発言 12');
  });

  // 2026-07-31(ユーザー指摘): 広告段/ギフト段に載る条件は「投げたこと」で発言ではない。
  //   しかも count は preCount の最低1仕様(venueLaneMirrorSupply.js:100)で発言0でも1になるため、
  //   「発言 1(たった今)」という二重の嘘が出ていた。投擲段では件数を出さず時刻だけを出す。
  describe('段による出し分け(投擲段は「発言」と言わない)', () => {
    it('広告段は「広告(◯分前)」で、発言件数を出さない', () => {
      const model = buildVenueHoverCardModel({
        uid: '58269373', displayName: 'たつ', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 3 * 60_000, tier: 'ad'
      });
      expect(model.statLine).toContain('広告(3分前)');
      expect(model.statLine).not.toContain('発言');
      expect(model.statLine).not.toContain('1');
    });

    it('ギフト段は「ギフト(◯分前)」になる', () => {
      const model = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 1, hasGift: true, giftCount: 3, venueRank: 0,
        thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 30_000, tier: 'gift'
      });
      expect(model.statLine).toContain('ギフト(');
      expect(model.statLine).not.toContain('発言');
      // 🎁件数は投擲段でも意味があるので従来どおり併記される。
      expect(model.statLine).toContain('🎁3');
    });

    // 2026-07-31(ユーザー要望): 「多忙なあやりん」が何を言ったか分からない=名前と件数だけでは
  //   誰なのか思い出せない、という指摘。直前の発言内容をカードに出す。
  describe('直前の発言内容(lastText)', () => {
    it('発言段では直前の発言をそのまま返す', () => {
      const model = buildVenueHoverCardModel({
        uid: '78759947', displayName: '多忙なあやりん', count: 1, hasGift: false, giftCount: 0,
        venueRank: 0, thumb: baseThumb, tier: 'link', lastText: 'こんばんはー'
      });
      expect(model.lastText).toBe('こんばんはー');
    });

    it('長文は上限で畳んで省略記号を付ける(カードが席を覆わないように)', () => {
      const long = 'あ'.repeat(HOVER_LAST_TEXT_MAX + 20);
      const model = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 3, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: baseThumb, tier: 'link', lastText: long
      });
      expect(model.lastText).toBe(`${'あ'.repeat(HOVER_LAST_TEXT_MAX)}…`);
      expect(model.lastText.length).toBe(HOVER_LAST_TEXT_MAX + 1);
    });

    it('改行・連続空白は1つに畳む(カードの行数が暴れない)', () => {
      const model = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: baseThumb, tier: 'link', lastText: ' あ\n\nい   う  '
      });
      expect(model.lastText).toBe('あ い う');
    });

    it('投擲段(広告/ギフト)では出さない(発言していないのに本文が出る嘘を作らない)', () => {
      for (const tier of ['ad', 'gift']) {
        const model = buildVenueHoverCardModel({
          uid: '1', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
          thumb: baseThumb, tier, lastText: '本文があっても出さない'
        });
        expect(model.lastText).toBe('');
      }
    });

    it('lastText が無ければ空文字(行ごと消える・後方互換)', () => {
      const model = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: baseThumb, tier: 'link'
      });
      expect(model.lastText).toBe('');
    });
  });

  // 2026-07-31(ユーザー指摘): 広告段の #1/#5 等は uid を持たず席が割り当たらないため、
    //   ホバーカードのデータが一度も登録されず「ホバーしても無反応」だった。席なしでも
    //   カードを出せるよう、uid・lastAt が無くても表示名とラベルだけで成立することを固定する。
    it('席なし広告主(uid無し・lastAt無し)でも表示名とラベルが出る', () => {
      const model = buildVenueHoverCardModel({
        uid: '', displayName: 'ヨミヒトシラズ', count: 0, hasGift: false, giftCount: 0,
        venueRank: 0, thumb: baseThumb, tier: 'ad'
      });
      expect(model.displayName).toBe('ヨミヒトシラズ');
      expect(model.statLine).toBe('広告');
      // uid が無いので ID 行は出さない(空欄や「ID:」だけの行を作らない)。
      expect(model.idLine).toBe('');
      expect(model.idKind).toBe('none');
      // count:0 が「発言 0」として漏れ出さないこと(投擲段は件数を出さない設計)。
      expect(model.statLine).not.toContain('発言');
      expect(model.statLine).not.toContain('0');
    });

    it('時刻が取れない投擲段は件数を出さずラベルだけにする(嘘を作らない)', () => {
      const ad = buildVenueHoverCardModel({
        uid: '1', displayName: 'x', count: 1, hasGift: false, giftCount: 0, venueRank: 0,
        thumb: baseThumb, tier: 'ad'
      });
      expect(ad.statLine).toBe('広告');
    });

    it('発言段(link/konta/tanu)と段未指定は従来どおり「発言N」(後方互換恒等)', () => {
      for (const tier of ['link', 'konta', 'tanu', '', undefined]) {
        const model = buildVenueHoverCardModel({
          uid: '1', displayName: 'x', count: 12, hasGift: false, giftCount: 0, venueRank: 0,
          thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 3 * 60_000, tier
        });
        expect(model.statLine).toContain('発言 12(3分前)');
      }
    });
  });

  it('相対時刻が空文字を返すケース(30日超)は括弧ごと省略される', () => {
    const model = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 5, hasGift: false, giftCount: 0, venueRank: 0,
      thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 31 * 86_400_000
    });
    expect(model.statLine).toBe('発言 5');
  });

  it('ギフト・ランキングと併記しても順序と区切りが崩れない', () => {
    const model = buildVenueHoverCardModel({
      uid: '1', displayName: 'x', count: 12, hasGift: true, giftCount: 2, venueRank: 1,
      thumb: baseThumb, lastAt: 1000, nowMs: 1000 + 3 * 60_000
    });
    expect(model.statLine).toBe('発言 12(3分前) ・ 🎁2 ・ 🥇1位');
  });
});

/**
 * 2026-10-16(発言の証拠・v2): カードの発言の文言は speech(発言の証拠)だけから作る。段名で『発言』を抑える例外処理はやめた。
 *   症状: 広告 4,200pt の人(コメント無し)が りんく段 に昇格して「発言1・たった今・いま喋っている・ここで1回」と出ていた(下駄の count と鏡の発行時刻)。
 */
import { speechEvidence as _se } from './speechEvidence.js';
import { buildVenueHoverCardModel as _build } from './venueHoverCard.js';

describe('発言の証拠(speech)によるカード(v2)', () => {
  const NOW = 1_700_000_000_000;
  const base = { uid: '19707371', displayName: 'キリン', hasGift: false, giftCount: 0, venueRank: 0, nowMs: NOW };

  it('★証拠が無い人には、段が link でも「発言」「たった今」「いま喋っている」「ここで1回」「セリフ」を出さない(キリンの症状)', () => {
    const m = _build({ ...base, tier: 'link', count: 1, lastAt: NOW - 1000, lastText: '', recentTexts: [], speech: _se({ comments: 0, lastAt: null, texts: [] }) });
    expect(m.statLine).toContain('会場に居る');
    expect(m.statLine).not.toContain('発言');
    expect(m.statLine).not.toContain('たった今');
    expect(m.presenceNote).not.toContain('喋っている');
    expect(m.presenceNote).not.toContain('1回');
    expect(m.recentTexts).toEqual([]);
    expect(m.lastText).toBe('');
  });
  it('証拠が不明(null)でも同じ(鏡の旧セル・支援者のみ)', () => {
    const m = _build({ ...base, tier: 'link', count: 1, lastAt: NOW - 1000, speech: _se({}) });
    expect(m.statLine).toContain('会場に居る');
    expect(m.statLine).not.toContain('発言');
  });
  it('証拠が無い広告段・ギフト段の人は「広告」「ギフト」(時刻は言わない)', () => {
    expect(_build({ ...base, tier: 'ad', count: 1, lastAt: NOW - 1000, speech: _se({}) }).statLine).toBe('広告');
    expect(_build({ ...base, tier: 'gift', count: 1, lastAt: NOW - 1000, speech: _se({}) }).statLine).toBe('ギフト');
  });
  it('★証拠がある人は「発言 N(時刻)」と本文を出す', () => {
    const m = _build({ ...base, tier: 'konta', count: 99, lastAt: 1, speech: _se({ comments: 3, lastAt: NOW - 30_000, texts: ['こんばんは', 'やあ'] }) });
    expect(m.statLine).toContain('発言 3(たった今)');
    expect(m.recentTexts).toEqual(['こんばんは', 'やあ']);
    expect(m.lastText).toBe('こんばんは');
    expect(m.presenceNote).toContain('喋っている');
  });
  it('★広告段・ギフト段でも、発言の証拠があれば発言と本文を出す(段名で隠さない・ユーザー確認済み)', () => {
    const ad = _build({ ...base, tier: 'ad', count: 1, lastAt: NOW - 30_000, speech: _se({ comments: 2, lastAt: NOW - 30_000, texts: ['広告のあとに一言'] }) });
    expect(ad.statLine).toContain('発言 2');
    expect(ad.recentTexts).toEqual(['広告のあとに一言']);
    const gift = _build({ ...base, tier: 'gift', count: 1, lastAt: NOW - 30_000, speech: _se({ comments: 1, lastAt: NOW - 30_000, texts: ['ありがとう'] }) });
    expect(gift.statLine).toContain('発言 1');
    expect(gift.recentTexts).toEqual(['ありがとう']);
  });
  it('証拠ありで件数が不明(本文だけ)は「発言あり」(件数を捏造しない)', () => {
    const m = _build({ ...base, tier: 'link', speech: _se({ texts: ['本文だけ'] }) });
    expect(m.statLine).toContain('発言あり');
    expect(m.statLine).not.toMatch(/発言 \d/);
  });
  it('★鏡の発行時刻を lastAt に渡しても、証拠の lastAt が無ければ時刻を出さない', () => {
    const m = _build({ ...base, tier: 'link', count: 5, lastAt: NOW - 1000, speech: _se({ comments: 5, lastAt: null, texts: ['a'] }) });
    expect(m.statLine).toBe('発言 5');
  });
  it('★speech が無い入力(旧呼び出し)は従来のロジックのまま=広告段は「広告(時刻)」・投擲段は本文を出さない', () => {
    expect(_build({ ...base, tier: 'ad', count: 1, lastAt: NOW - 1000 }).statLine).toBe('広告(たった今)');
    expect(_build({ ...base, tier: 'ad', count: 1, lastAt: NOW - 1000, lastText: 'x', recentTexts: ['x'] }).recentTexts).toEqual([]);
  });
});
