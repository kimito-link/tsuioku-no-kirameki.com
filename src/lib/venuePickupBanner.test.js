import { describe, expect, it } from 'vitest';
import {
  applyVenuePickupView,
  buildVenuePickupView,
  createVenuePickupBanner,
  venuePickupEdgeAt,
  venuePickupHintSide,
  venuePickupKeyStep
} from './venuePickupBanner.js';

/**
 * v0.1.1230: 会場のピックアップ枠(BSP風)。
 * ★出し先を①POPのtickerから会場ヘッダー直下へ移した理由:
 *   会場を見ている間 ticker はスクロール外で目に入らず、
 *   「埋もれるコメントを拾う」のに拾った先がまた埋もれていた。
 */

/** 最小の DOM スタブ(jsdom 非依存で書ける範囲に留める)。 */
function makeDocStub() {
  const mk = () => {
    const el = {
      className: '',
      textContent: '',
      dataset: {},
      children: [],
      attrs: {},
      append(...kids) { this.children.push(...kids); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; }
    };
    return el;
  };
  return { createElement: mk };
}

describe('createVenuePickupBanner', () => {
  it('枠・本文・メタの3要素を作る(DOMは1回だけ作って以後 remove しない前提)', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    expect(els.root).toBeTruthy();
    expect(els.body).toBeTruthy();
    expect(els.meta).toBeTruthy();
    expect(els.root.className).toContain('nlsb-pickup');
  });

  it('読み上げソフト向けの属性が付く', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    expect(els.root.attrs.role).toBe('status');
    expect(els.root.attrs['aria-live']).toBe('polite');
  });

  it('名前の行が本文の上（ニコ生・YouTube・ABEMA で同じ並び）', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    expect(els.main.children[0]).toBe(els.meta);
    expect(els.main.children[1]).toBe(els.body);
  });
});

describe('buildVenuePickupView', () => {
  it('本文が無ければ案内文を出す(枠は死に画面にしない)', () => {
    const v = buildVenuePickupView(null);
    expect(v.empty).toBe(true);
    expect(v.text).toContain('ここに1件ずつ');
  });

  it('選ばれたコメントの本文を出す', () => {
    const v = buildVenuePickupView({ entry: { text: 'これはえらばれたコメント' }, why: 'scored' });
    expect(v.empty).toBe(false);
    expect(v.text).toBe('これはえらばれたコメント');
  });

  it('★長文は切る(枠が伸びて下の段を押さないため)', () => {
    const long = 'あ'.repeat(200);
    const v = buildVenuePickupView({ entry: { text: long }, why: 'scored' }, { maxChars: 20 });
    expect(Array.from(v.text).length).toBeLessThanOrEqual(21); // 20 + 省略記号
    expect(v.text.endsWith('…')).toBe(true);
  });

  it('名前があれば添える', () => {
    const v = buildVenuePickupView({ entry: { text: 'やっほー', name: 'だるま' }, why: 'scored' });
    expect(v.meta).toBe('だるま');
  });

  it('★匿名は名前を出さない(無い名前を捏造しない)', () => {
    const v = buildVenuePickupView({ entry: { text: 'とくめいの発言', name: '' }, why: 'scored' });
    expect(v.meta).toBe('');
  });

  /**
   * ★実データで踏んだ穴: 会場の行は【ギフトでも text:'' のことがある】。
   *   案内文にフォールバックすると「選ばれているのに動いていない」ように見える。
   *   実装前に probe スクリプトで検出できた(手書きテストだけでは気づけなかった)。
   */
  it('★本文が空のギフトでも案内文に落ちない(選ばれた事実を言葉にする)', () => {
    const v = buildVenuePickupView({ entry: { text: '', name: 'ギフト主', kind: 'gift' }, why: 'gift' });
    expect(v.empty).toBe(false);
    expect(v.text).toContain('ギフト主');
    expect(v.meta).toContain('ギフト');
  });

  it('名前の無いギフトでも文になる', () => {
    const v = buildVenuePickupView({ entry: { text: '', name: '' }, why: 'gift' });
    expect(v.empty).toBe(false);
    expect(v.text).toContain('ギフト');
  });

  it('ギフトはギフトとして示す', () => {
    const v = buildVenuePickupView({ entry: { text: 'ありがとう', name: 'g' }, why: 'gift' });
    expect(v.meta).toContain('ギフト');
  });

  it('改行や連続空白は1つに畳む(枠が伸びない)', () => {
    const v = buildVenuePickupView({ entry: { text: 'あ   い\n\nう' }, why: 'scored' });
    expect(v.text).toBe('あ い う');
  });
});

describe('applyVenuePickupView — diff-skip', () => {
  it('同じ内容なら DOM を書き換えない', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    const view = buildVenuePickupView({ entry: { text: 'おなじ本文' }, why: 'scored' });
    expect(applyVenuePickupView(els, view)).toBe(true);
    expect(applyVenuePickupView(els, view)).toBe(false); // 2回目は書き換えない
  });

  it('内容が変われば書き換える', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    applyVenuePickupView(els, buildVenuePickupView({ entry: { text: 'ひとつめ' } }));
    expect(applyVenuePickupView(els, buildVenuePickupView({ entry: { text: 'ふたつめ' } }))).toBe(true);
  });

  it('★「消す側」(空へ戻る)も同じ経路を通る', () => {
    const els = createVenuePickupBanner(/** @type {any} */ (makeDocStub()));
    applyVenuePickupView(els, buildVenuePickupView({ entry: { text: 'なにか' } }));
    const back = applyVenuePickupView(els, buildVenuePickupView(null));
    expect(back).toBe(true);
    expect(els.root.attrs['data-empty']).toBe('1');
  });

  it('壊れた入力でも例外を投げない', () => {
    expect(() => applyVenuePickupView(null, buildVenuePickupView(null))).not.toThrow();
  });
});

describe('PICK UP の見た目は1つ', () => {
  it('狭い窓で大きさのボタンを隠すのはマウスのときだけ。指で触る画面では下の段に出したまま', async () => {
    const { VENUE_PICKUP_CSS } = await import('./venuePickupBanner.js');
    const touch = VENUE_PICKUP_CSS.split('and (hover: none) {')[1].split('@media')[0];
    expect(touch).toContain('flex: 0 0 100% !important');
    expect(touch).not.toMatch(/opacity: 0|pointer-events: none/);
    expect(VENUE_PICKUP_CSS.split('opacity: 0 !important')[0]).toMatch(/and \(hover: hover\) \{[^@]*$/);
  });

  it('本文は省略せず、文節の切れ目で折る。日本語と分かる印も付ける', async () => {
    const { VENUE_PICKUP_CSS } = await import('./venuePickupBanner.js');
    const css = VENUE_PICKUP_CSS.split('.nlsb-pickup .nlsb-pickup__body {')[1].split('}')[0];
    expect(css).toContain('white-space: normal !important');
    expect(css).toContain('word-break: auto-phrase !important');
    expect(createVenuePickupBanner(/** @type {any} */ (makeDocStub())).body.lang).toBe('ja');
  });

  it('幅は窓。欄へ縮める関数も配信ごとの分岐も無い', async () => {
    const { readFileSync } = await import('node:fs');
    const { VENUE_PICKUP_CSS } = await import('./venuePickupBanner.js');
    const bar = readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    const banner = readFileSync(new URL('./venuePickupBanner.js', import.meta.url), 'utf8');
    expect(VENUE_PICKUP_CSS).toContain('white-space: nowrap');
    expect(VENUE_PICKUP_CSS).not.toContain('line-clamp');
    expect(VENUE_PICKUP_CSS).toContain('100vw');
    expect(VENUE_PICKUP_CSS).not.toContain('is-fit-column');
    expect(VENUE_PICKUP_CSS).not.toContain('100% - 180px');
    expect(banner).not.toContain('applyVenuePickupBox');
    expect(banner).not.toContain('function venuePickupReadableBox');
    expect(bar).toContain('venuePickupPlacement');
    expect(bar).toContain('venuePickupDisplayWidth');
    expect(bar).toContain("pickupEls.root.style.setProperty('width', `${width}px`, 'important')");
    expect(bar).toContain('pickupEls.root.style.removeProperty(\'width\')');
    const drag = readFileSync(new URL('../extension/venuePickupDrag.js', import.meta.url), 'utf8');
    expect(drag).toContain('new ResizeObserver');
    expect(drag).toContain("window.addEventListener('resize', placeSoon)");
    expect(drag).toContain("window.visualViewport?.addEventListener('resize', placeSoon)");
    expect(drag).toContain('visualViewport');
    expect(bar).not.toContain('applyVenuePickupBox');
    expect(bar).not.toContain('venuePickupColumnPlacement');
    expect(bar).not.toContain('abemaCommentColumnRect');
  });
});

describe('venuePickupTopClearOf(会場の箱に重ねない)', () => {
  it('箱に掛かるときだけ、尻尾ごと箱の上へ上げる', async () => {
    const { venuePickupTopClearOf } = await import('./venuePickupBanner.js');
    const box = { top: 245, bottom: 700 };
    expect(venuePickupTopClearOf(440, 66, box, 728)).toBe(155); // ニコ生の狭い窓
    expect(venuePickupTopClearOf(20, 66, box, 728)).toBe(20); // もともと上にある
    expect(venuePickupTopClearOf(710, 66, box, 900)).toBe(710); // 箱より下
    expect(venuePickupTopClearOf(200, 66, box, 728)).toBe(155); // 下の端だけ掛かる
  });
  it('上に入らなければ箱の下、下にも入らなければ上の限界に置く', async () => {
    const { venuePickupTopClearOf } = await import('./venuePickupBanner.js');
    expect(venuePickupTopClearOf(200, 66, { top: 60, bottom: 500 }, 728)).toBe(504); // 会場を上へ動かした
    expect(venuePickupTopClearOf(200, 85, { top: 114, bottom: 520 }, 545)).toBe(20); // 低い窓で背の高い吹き出し(掛かるのは尻尾の先だけ)
  });
  it('吹き出しの高さが変わっても、上と下を行き来しない', async () => {
    const { venuePickupTopClearOf } = await import('./venuePickupBanner.js');
    const box = { top: 120, bottom: 580 }; // 68px は上に入り、85px は入らない高さ
    expect(venuePickupTopClearOf(300, 68, box, 728)).toBe(584);
    expect(venuePickupTopClearOf(300, 85, box, 728)).toBe(584);
  });
  it('どこでも同じだけ隠れるとき・大きさが分からないときは動かさない', async () => {
    const { venuePickupTopClearOf } = await import('./venuePickupBanner.js');
    expect(venuePickupTopClearOf(200, 66, { top: 0, bottom: 700 }, 728)).toBe(200); // 窓いっぱいの会場
    expect(venuePickupTopClearOf(200, 0, { top: 90, bottom: 500 }, 728)).toBe(200);
    expect(venuePickupTopClearOf(200, 66, { top: 0, bottom: 0 }, 728)).toBe(200);
  });
});

describe('venuePickupMaximizedRoom(最大化中に上を空ける)', () => {
  it('名前の行の有無で空ける高さが変わらず、吹き出しは尻尾ごとその中に入る', async () => {
    const { venuePickupMaximizedRoom } = await import('./venuePickupBanner.js');
    expect(venuePickupMaximizedRoom(66, 783)).toEqual({ room: 109, top: 19 });
    expect(venuePickupMaximizedRoom(85, 783)).toEqual({ room: 109, top: 0 });
    expect(venuePickupMaximizedRoom(200, 783)).toEqual({ room: 224, top: 0 });
  });
  it('窓の4割より大きいとき・まだ測れないときは空けない', async () => {
    const { venuePickupMaximizedRoom } = await import('./venuePickupBanner.js');
    expect(venuePickupMaximizedRoom(400, 783).room).toBe(0);
    expect(venuePickupMaximizedRoom(0, 783).room).toBe(0);
  });
});

describe('venuePickupPlacement(PICK UP を映像の上端中央へ)', () => {
  it('映像の中心に合わせ、幅は映像から余白を引いた分まで', async () => {
    const { venuePickupPlacement } = await import('./venuePickupBanner.js');
    // PC 実測(YouTube 1400px): 映像 x16 w960・会場 x0 → 中心 496・幅 936 は上限 860 で止まる
    expect(venuePickupPlacement({ left: 16, top: 68, width: 960, height: 540 }, { left: 0, top: 56, width: 1400 })).toEqual({ left: 496, top: 20, width: 860 });
    // 映像が狭いと映像の幅に収める
    expect(venuePickupPlacement({ left: 0, top: 200, width: 600, height: 338 }, { left: 0, top: 56, width: 1000 })).toEqual({ left: 300, top: 152, width: 576 });
    // 約250pxの欄は本編映像ではない。位置も合わせない（CSS の中央のまま）
    expect(venuePickupPlacement({ left: 900, top: 80, width: 274, height: 640 }, { left: 0, top: 0, width: 1400 })).toBeNull();
  });
  it('窓が細くなっても、広がれば同じ幅に戻る', async () => {
    const { venuePickupDisplayWidth } = await import('./venuePickupBanner.js');
    expect(venuePickupDisplayWidth(960, 1400)).toBe(860);
    expect(venuePickupDisplayWidth(640, 900)).toBe(616);
    expect(venuePickupDisplayWidth(960, 500)).toBe(468);
    expect(venuePickupDisplayWidth(274, 1400)).toBe(860);
    expect(venuePickupDisplayWidth(960, 1400)).toBe(860);
    expect(venuePickupDisplayWidth(0, 0)).toBe(0);
  });
  it('映像が見つからない・小さすぎるときは null(CSS の既定のまま)', async () => {
    const { venuePickupPlacement } = await import('./venuePickupBanner.js');
    expect(venuePickupPlacement(null, { left: 0, top: 0, width: 1000 })).toBeNull();
    expect(venuePickupPlacement({ left: 0, top: 0, width: 100, height: 60 }, { left: 0, top: 0, width: 1000 })).toBeNull();
  });
});

describe('PICK UP をドラッグで動かして覚える(v0.1.1899)', () => {
  it('保存値の形を確かめる(壊れた値は null=自動位置・範囲外は 0〜1 に締める)', async () => {
    const { normalizeVenuePickupSavedPos } = await import('./venuePickupBanner.js');
    expect(normalizeVenuePickupSavedPos(null)).toBeNull();
    expect(normalizeVenuePickupSavedPos('x')).toBeNull();
    expect(normalizeVenuePickupSavedPos({ cx: 'a', top: 0.2 })).toBeNull();
    expect(normalizeVenuePickupSavedPos({ cx: 0.3, top: 0.2 })).toEqual({ cx: 0.3, top: 0.2 });
    // 窓で締めるので会場の外(負・1超)も覚える。ただし極端な値は -2〜3 に締める
    expect(normalizeVenuePickupSavedPos({ cx: 1.5, top: -0.2 })).toEqual({ cx: 1.5, top: -0.2 });
    expect(normalizeVenuePickupSavedPos({ cx: 99, top: -99 })).toEqual({ cx: 3, top: -2 });
  });
  it('★吹き出しは丸ごと会場の中に締める(尻尾 20px 込み・画面の外へ失くさない)', async () => {
    const { clampVenuePickupPx } = await import('./venuePickupBanner.js');
    const layout = { width: 1000, height: 600 };
    const box = { width: 400, height: 80 };
    expect(clampVenuePickupPx(500, 100, layout, box)).toEqual({ left: 500, top: 100 });
    expect(clampVenuePickupPx(-50, -30, layout, box)).toEqual({ left: 200, top: 0 });
    expect(clampVenuePickupPx(5000, 5000, layout, box)).toEqual({ left: 800, top: 500 });
    // 会場より広い吹き出しは中央
    expect(clampVenuePickupPx(10, 10, { width: 300, height: 600 }, box).left).toBe(150);
  });
  it('★窓で締めれば会場の上端より上(ニコ生のヘッダーの上)まで持っていける(りんく実機 11/06「上に持っていける限界」)', async () => {
    const { clampVenuePickupPx, venuePickupViewportBounds } = await import('./venuePickupBanner.js');
    // 会場は画面の y=195 から。窓は 1024x1100
    const layout = { width: 1000, height: 800 };
    const bounds = venuePickupViewportBounds({ left: 0, top: 195 }, { width: 1024, height: 1100 });
    expect(bounds).toEqual({ minX: -0, minY: -195, maxX: 1024, maxY: 905 });
    expect(clampVenuePickupPx(500, -500, layout, { width: 400, height: 80 }, bounds)).toEqual({ left: 500, top: -195 });
  });
  it('★置いた位置は割合で覚え、窓の大きさが変わっても同じあたりに出る', async () => {
    const { venuePickupPosToSave, venuePickupSavedPlacement } = await import('./venuePickupBanner.js');
    const box = { width: 400, height: 80 };
    const saved = venuePickupPosToSave({ left: 300, top: 300 }, { width: 1000, height: 600 });
    expect(saved).toEqual({ cx: 0.3, top: 0.5 });
    expect(venuePickupSavedPlacement(saved, { width: 2000, height: 1200 }, box)).toEqual({ left: 600, top: 600 });
    // 小さくなって はみ出すなら内側へ
    expect(venuePickupSavedPlacement(saved, { width: 600, height: 300 }, box)).toEqual({ left: 200, top: 150 });
    expect(venuePickupSavedPlacement(null, { width: 600, height: 300 }, box)).toBeNull();
  });
});

describe('ライブ吹き出し・PICK UP の感情色分け（applyEmotionTone / EMOTION_TONE_CSS）', () => {
  const makeToneEl = () => {
    const props = new Map();
    const classes = new Set();
    const attrs = new Map();
    return /** @type {any} */ ({
      dataset: {},
      style: {
        setProperty: (k, v) => props.set(k, v),
        getPropertyValue: (k) => props.get(k) || '',
        removeProperty: (k) => props.delete(k)
      },
      classList: {
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      textContent: ''
    });
  };

  it('applyEmotionTone は通常コメントに --tone と data-emotion を付け、空文字・ギフト自動文には付けない', async () => {
    const { applyEmotionTone, EMOTION_TONE_CSS } = await import('./commentEmotionHeatmap.js');
    const el = makeToneEl();
    const cheer = applyEmotionTone(el, '応援してるよありがとう！');
    expect(cheer?.kind).toBe('cheer');
    expect(el.dataset.emotion).toBe('cheer');
    expect(el.style.getPropertyValue('--tone')).toBe(cheer?.color);

    // 空文字では属性を外す
    expect(applyEmotionTone(el, '   ')).toBeNull();
    expect(el.dataset.emotion).toBeUndefined();
    expect(el.style.getPropertyValue('--tone')).toBe('');

    // ギフト自動文には色を付けない（ニコ生の実ギフト形式・YouTube スパチャ/メンバー・Twitch Bits/サブスク・Kick KICKs/サブスクも除外）
    const giftAutoTexts = [
      // ニコ生
      '太郎 さんがギフトを贈りました',
      '太郎さんがギフト「応援メガホン（100pt）」を贈りました',
      '応援ペンライトを贈りました',
      '草を贈りました',
      '花束を贈りました',
      // YouTube Live
      'スーパーチャット ¥500',
      'メンバーになりました',
      'メンバーシップに加入しました',
      'メンバーシップギフトを5件贈りました',
      'メンバーシップギフト（応援）を贈りました',
      // Twitch
      'サブスク Tier 1',
      'サブスク Prime',
      '500 Bits',
      'Cheer100',
      'Cheer100 すごい！',
      'ギフトサブ 5 件',
      'ギフトサブ（応援）を贈りました',
      // Kick
      '100 KICKs',
      '100 Kicks',
      '500 KICKs を贈りました',
      'サブスク（1か月）',
      'ギフトサブ 1件',
    ];
    for (const txt of giftAutoTexts) {
      expect(applyEmotionTone(el, txt), txt).toBeNull();
      expect(el.dataset.emotion, txt).toBeUndefined();
      expect(el.style.getPropertyValue('--tone'), txt).toBe('');
    }

    // 通常コメントは誤除外せず、従来どおり感情色が付く
    const normalCases = [
      ['草', 'fun'],
      ['すごい', 'wow'],
      ['応援してるよありがとう！', 'cheer'],
      ['めっちゃリラックスしてて草', 'fun'],
      ['サブスク入ろうかな？', 'ask'],
    ];
    for (const [txt, expectedKind] of normalCases) {
      const res = applyEmotionTone(el, txt);
      expect(res?.kind, txt).toBe(expectedKind);
      expect(el.dataset.emotion, txt).toBe(expectedKind);
      expect(el.style.getPropertyValue('--tone'), txt).toBe(res?.color);
    }

    // 文の形が自動文と似ていても、視聴者の通常コメントは色を残す
    const keepColorComments = [
      '誕生日に花を贈りました',
      '100 Bits 欲しいな',
      'ギフトサブもらった！嬉しい',
      'メンバーシップギフトありがとう！',
    ];
    for (const txt of keepColorComments) {
      const res = applyEmotionTone(el, txt);
      expect(res, txt).not.toBeNull();
      expect(res?.color, txt).toBeTruthy();
      expect(el.dataset.emotion, txt).toBeTruthy();
      expect(el.style.getPropertyValue('--tone'), txt).toBe(res?.color);
    }

    // 共有 CSS に 18% color-mix と .nlsb-bubble / .nlsb-pickup / 4方向尻尾 / 色覚補助印 / 席の左色線ルールがある
    expect(EMOTION_TONE_CSS).toContain('.nlsb-bubble[data-emotion]');
    expect(EMOTION_TONE_CSS).toContain('.nlsb-pickup[data-emotion]');
    expect(EMOTION_TONE_CSS).toContain('color-mix(in srgb, var(--tone) 18%, #fffdf8)');
    expect(EMOTION_TONE_CSS).toContain(".nlsb-bubble[data-emotion][data-side='bottom']::after");
    expect(EMOTION_TONE_CSS).toContain(".nlsb-bubble[data-emotion][data-side='right']::after");
    expect(EMOTION_TONE_CSS).toContain(".nlsb-bubble[data-emotion][data-side='left']::after");
    expect(EMOTION_TONE_CSS).toContain('.nlsb-bubble__ico');
    expect(EMOTION_TONE_CSS).toContain('.nlsb-pickup__ico');
    expect(EMOTION_TONE_CSS).toContain('.nlsb-seat[data-emotion] > .nl-story-userlane-cell');
  });

  it('applyVenuePickupView は通常コメントに感情色と色覚補助印を付け、ギフト・空表示では色を付けず印を隠しバッジはオレンジのまま', async () => {
    const { applyVenuePickupView, VENUE_PICKUP_CSS } = await import('./venuePickupBanner.js');
    const ico = makeToneEl();
    const els = { root: makeToneEl(), body: makeToneEl(), meta: makeToneEl(), ico };
    applyVenuePickupView(els, { text: 'すごい神回！', meta: 'りんく', empty: false });
    expect(els.root.dataset.emotion).toBe('wow');
    expect(els.root.style.getPropertyValue('--tone')).not.toBe('');
    expect(ico.textContent).toBe('✦');

    // ギフトでは色を付けず印を隠す
    applyVenuePickupView(els, { text: 'りんく さんがギフトを贈りました', meta: '🎁 ギフト', empty: false });
    expect(els.root.dataset.emotion).toBeUndefined();
    expect(els.root.style.getPropertyValue('--tone')).toBe('');
    expect(ico.textContent).toBe('');

    // 空表示でも色を付けない
    applyVenuePickupView(els, { text: 'コメントが流れると、ここに1件ずつ大きく出るよ', meta: '', empty: true });
    expect(els.root.dataset.emotion).toBeUndefined();
    expect(ico.textContent).toBe('');

    // PICK UP バッジはオレンジのまま
    expect(VENUE_PICKUP_CSS).toContain('background: rgba(255, 152, 0, 0.9);');
  });
});

describe('PICK UP の大きさ(2026-12-19 目が悪い人でも)', () => {
  it('保存値は 1〜上限に締め、壊れた値は 1', async () => {
    const { normalizeVenuePickupScale, VENUE_PICKUP_SCALE_MAX } = await import('./venuePickupBanner.js');
    expect(normalizeVenuePickupScale(undefined)).toBe(1);
    expect(normalizeVenuePickupScale('abc')).toBe(1);
    expect(normalizeVenuePickupScale(0.5)).toBe(1);
    expect(normalizeVenuePickupScale(1.5625)).toBe(1.56);
    expect(normalizeVenuePickupScale(999)).toBe(VENUE_PICKUP_SCALE_MAX);
  });
  it('映像に合わせた幅を大きさに合わせて広げ、窓の幅で止める', async () => {
    const { venuePickupScaledWidth } = await import('./venuePickupBanner.js');
    expect(venuePickupScaledWidth(0, 3, 1280)).toBe(0);
    expect(venuePickupScaledWidth(860, 1, 1280)).toBe(860);
    expect(venuePickupScaledWidth(600, 1.25, 1280)).toBe(750);
    expect(venuePickupScaledWidth(860, 3, 1280)).toBe(1248);
    expect(venuePickupScaledWidth(800, 3, 1280, 0.5)).toBe(400); // ふちで決めた幅は、文字の大きさに引かれない
    expect(venuePickupScaledWidth(800, 1, 1280, 2)).toBe(1248);
  });
});

describe('venuePickupHintSide(「ドラッグで移動」の案内を顔に重ねない)', () => {
  // 幅480の窓: 吹き出し 16〜464・案内は幅350 → 横は 94〜444
  const pickup = { left: 16, top: 200, right: 464, bottom: 270 };
  const hint = { width: 350, height: 24 };
  const face = (/** @type {number} */ left, /** @type {number} */ top) => ({ left, top, right: left + 44, bottom: top + 44 });

  it('顔が無ければ上、窓の上端に近ければ下', () => {
    expect(venuePickupHintSide(pickup, hint, 800, [])).toBe('above');
    expect(venuePickupHintSide({ ...pickup, top: 10, bottom: 80 }, hint, 800, [])).toBe('below');
  });
  it('★上の右の顔に重なるなら下へ', () => {
    expect(venuePickupHintSide(pickup, hint, 800, [face(300, 150), face(350, 150), face(400, 150)])).toBe('below');
  });
  it('★上も下も顔に重なるときと、残りが窓の外のときは出さない', () => {
    expect(venuePickupHintSide(pickup, hint, 800, [face(400, 150), face(400, 272)])).toBe('');
    expect(venuePickupHintSide(pickup, hint, 290, [face(400, 150)])).toBe('');
  });
  it('案内に届かない顔と、スクロールで隠れた顔では動かさない', () => {
    expect(venuePickupHintSide(pickup, hint, 800, [face(20, 150), { left: 300, top: 180, right: 344, bottom: 170 }])).toBe('above');
  });
});

describe('PICK UP のふちと矢印キー(2026-12-27 りんく「ふちのところで拡大縮小するタイプがよいかも」)', () => {
  const box = { left: 100, top: 50, right: 700, bottom: 130 };

  it('辺・角・内側・外側を見分ける', () => {
    const at = (x, y) => venuePickupEdgeAt(box, x, y);
    expect([at(105, 90), at(695, 90), at(400, 53), at(400, 127)]).toEqual(['w', 'e', 'n', 's']);
    expect([at(112, 62), at(688, 62), at(112, 118), at(688, 118)]).toEqual(['nw', 'ne', 'sw', 'se']); // 角は丸いので、辺より内側まで
    expect([at(400, 90), at(125, 90), at(99, 90), at(400, 131)]).toEqual(['', '', '', '']);
  });

  it('↑→ は大きく、↓← は小さく。Ctrl などと一緒のときとほかのキーは何もしない', () => {
    const step = (key, mod = {}) => venuePickupKeyStep({ key, ...mod });
    expect([step('ArrowUp'), step('ArrowRight')]).toEqual([1.25, 1.25]);
    expect([step('ArrowDown'), step('ArrowLeft')]).toEqual([0.8, 0.8]);
    expect([step('a'), step('ArrowUp', { ctrlKey: true }), step('ArrowRight', { altKey: true })]).toEqual([0, 0, 0]);
  });
});

describe('PICK UP の窓に合わせた大きさ(venuePickupWindowScale)', () => {
  it('基準の 1280x720 以下では 1、大きい窓では幅と高さの比の小さいほう', async () => {
    const { venuePickupWindowScale, VENUE_PICKUP_SCALE_MAX } = await import('./venuePickupBanner.js');
    expect(venuePickupWindowScale(1280, 720)).toBe(1);
    expect(venuePickupWindowScale(800, 600)).toBe(1);
    expect(venuePickupWindowScale(320, 480)).toBe(1);
    expect(venuePickupWindowScale(1920, 1080)).toBe(1.5);
    expect(venuePickupWindowScale(2560, 1440)).toBe(2);
    expect(venuePickupWindowScale(3840, 2160)).toBe(3);
    // 横長で低い窓・縦長の窓は、短いほうに合わせる
    expect(venuePickupWindowScale(3840, 720)).toBe(1);
    expect(venuePickupWindowScale(1280, 2160)).toBe(1);
    expect(venuePickupWindowScale(1080, 1920)).toBe(1);
    expect(venuePickupWindowScale(20000, 20000)).toBe(15.63);
    expect(venuePickupWindowScale(40000, 40000)).toBe(VENUE_PICKUP_SCALE_MAX);
    expect(venuePickupWindowScale(0, 0)).toBe(1);
  });
});

describe('PICK UP の映像内の幅と狭い窓の余白', () => {
  it('いつもの幅は映像の内側で止め、映像が分からなければ変えない', async () => {
    const b = /** @type {any} */ (await import('./venuePickupBanner.js'));
    const scaled = b.venuePickupScaledWidth(860, 1.5, 1920);
    expect(b.venuePickupWithinVideo(scaled, { width: 1000, height: 562 })).toBe(976);
    expect(b.venuePickupWithinVideo(scaled, null)).toBe(1290);
    expect(b.venuePickupWithinVideo(1290, { width: 300, height: 562 })).toBe(1290);
    expect(b.venuePickupWithinVideo(800, { width: 1000, height: 562 })).toBe(800);
  });
  it('不足1pxでは余白だけを詰め、帯を広げない', async () => {
    const b = /** @type {any} */ (await import('./venuePickupBanner.js'));
    const p = b.planVenuePickupTight({ lack: 1, padLeft: 22, padRight: 36, width: 313, viewportWidth: 345 });
    expect(p.width).toBe(313);
    expect(p.extra).toBe(0);
    expect((22 - p.pad) + (36 - p.pad)).toBeGreaterThanOrEqual(1);
  });
  it('余白を下限まで詰めても足りないときだけ、足りない分だけ広げる', async () => {
    const b = /** @type {any} */ (await import('./venuePickupBanner.js'));
    const p = b.planVenuePickupTight({ lack: 50, padLeft: 22, padRight: 36, width: 258, viewportWidth: 290 });
    expect(p.pad).toBe(8);
    expect(p.extra).toBe(8);
    expect(p.width).toBe(266);
    expect(p.width).toBeLessThanOrEqual(282);
  });
  it('大きい窓でも自分で小さくした倍率を覚える', async () => {
    const b = await import('./venuePickupBanner.js');
    expect(b.normalizeVenuePickupChoice(0.5)).toBe(0.5);
    expect(b.venuePickupWindowScale(1905, 1080)).toBeLessThan(b.venuePickupWindowScale(1920, 1080));
  });
});

describe('venuePickupWideFromShown', () => {
  it('見えている幅から窓の倍率を割り戻して、保存する幅の倍率にする', async () => {
    const b = /** @type {any} */ (await import('./venuePickupBanner.js'));
    // 4K の窓倍率 3。表示幅 476 を 1.25 倍しても、保存値は 476*1.25/476/3
    expect(b.venuePickupWideFromShown(476, 476, 3, 1.25)).toBeCloseTo(1.25 / 3, 4);
    expect(b.venuePickupWideFromShown(476, 476, 1, 1.25)).toBeCloseTo(1.25, 4);
  });
});
