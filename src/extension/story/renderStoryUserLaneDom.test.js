/** @vitest-environment happy-dom */
import { describe, it, expect, vi } from 'vitest';
import {
  getStoryLaneRepaintCounts,
  paintStoryUserLaneDomFilled,
  paintStoryUserLaneDomEmptyGuides,
  resetStoryUserLaneDom,
  syncStoryUserLaneStatsInPlace,
  skipStoryUserLanePaint,
  getStoryLanePaintSkipCounts,
  shouldKeepStoryUserLaneTilesOnEmpty,
  shouldKeepStoryUserLaneTilesOnShrink,
  makeLaneShrinkKeepClock,
  laneShrinkKeepExpired,
  STORY_USER_LANE_SHRINK_KEEP_MAX_MS
} from './renderStoryUserLaneDom.js';

/**
 * ★応援レーン(アイコン列)churn 根治(v0.1.1039)の回帰防止。
 *   真因: syncStorySourceEntries が毎 poll で gift/ad picks を [] にリセット→2段paint で fillLaneTier が
 *   無条件 innerHTML='' → 内容同一の段(りんく/こん太/たぬ姉)まで img 破棄→再ロードして churn。
 *   本テストは「同一 items なら段の DOM ノードを温存(=img 破棄しない=churn しない)」を固定する。
 */

const IO = {
  storyAvatarLoadGuard: { pickDisplaySrc: (s) => s, noteRemoteAttempt: () => {} },
  isHttpOrHttpsUrl: (u) => /^https?:/.test(String(u || '')),
  storyTileUsesYukkuriTvStyle: () => false,
  upgradeAnonymousAvatarImage: () => {}
};
const FACES = { faceLink: 'l.png', faceGift: 'g.png', faceAd: 'a.png', faceKonta: 'k.png', faceTanu: 't.png' };

/** 各段の DOM 要素一式(happy-dom で組む)。 */
function makeEls() {
  const mk = () => document.createElement('div');
  const els = {
    stack: mk(), laneLink: mk(), laneGift: mk(), laneAd: mk(), laneKonta: mk(), laneTanu: mk(),
    hintLink: mk(), linkWrap: mk(), giftWrap: mk(), adWrap: mk(),
    guideTop: mk(), guideLinesTop: mk(), guideMidGift: mk(), guideLinesMidGift: mk(),
    guideMidAd: mk(), guideLinesMidAd: mk(), guideMidKonta: mk(), guideLinesMidKonta: mk(),
    guideMidTanu: mk(), guideLinesMidTanu: mk(), guideBottom: mk(), guideLinesBottom: mk()
  };
  els.laneLink.id = 'sceneStoryUserLaneLink';
  return els;
}

const cell = (userId, displaySrc, nameLine) => ({
  displaySrc,
  title: nameLine,
  meta: { idLine: userId ? String(userId) : '匿名', nameLine },
  entry: { userId: userId || '' }
});

const LINK = [cell('12345', 'https://cdn/1.jpg', '太郎')];
const TANU = [cell('a:AAA', 'ident-a.svg', '匿名A'), cell('a:BBB', 'ident-b.svg', '匿名B')];

function paint(els, buckets) {
  paintStoryUserLaneDomFilled(els, FACES, buckets, 3, IO, {});
}

describe('fillLaneTier 段単位 diff-skip — churn 根治', () => {
  it('wrapTileEl 未指定なら従来どおり cell が段直下に入る', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: [] });

    expect(els.laneLink.children.length).toBe(1);
    expect(els.laneLink.firstElementChild?.classList.contains('nl-story-userlane-cell')).toBe(true);
    expect(els.laneLink.firstElementChild?.classList.contains('nlsb-seat')).toBe(false);
  });

  it('wrapTileEl 指定時は生成済み人物タイルを外側ラッパーに入れられる', () => {
    const els = makeEls();
    /** @type {Array<{ userId: string, index: number }>} */
    const calls = [];
    paintStoryUserLaneDomFilled(
      els,
      FACES,
      { link: LINK, gift: [], ad: [], konta: [], tanu: [] },
      1,
      IO,
      {
        wrapTileEl: (tileEl, item, index) => {
          const wrap = document.createElement('div');
          wrap.className = 'nlsb-seat';
          wrap.dataset.seatIndex = String(index);
          wrap.appendChild(tileEl);
          calls.push({ userId: String(item.entry?.userId || ''), index });
          return wrap;
        }
      }
    );

    const wrap = els.laneLink.firstElementChild;
    expect(calls).toEqual([{ userId: '12345', index: 0 }]);
    expect(wrap?.classList.contains('nlsb-seat')).toBe(true);
    expect(wrap?.querySelector('.nl-story-userlane-cell')).toBeTruthy();
  });

  it('data-thumb: 実サムネ(http)は "1"・匿名(identicon)は "0"(サムネ持ち=大/匿名=小の出し分け)', () => {
    const els = makeEls();
    // link=http displaySrc / tanu=identicon(非http) displaySrc
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    const linkCell = els.laneLink.firstElementChild;
    expect(linkCell?.getAttribute('data-thumb')).toBe('1');
    for (const tanuCell of Array.from(els.laneTanu.children)) {
      expect(tanuCell.getAttribute('data-thumb')).toBe('0');
    }
  });

  it('id の無い会場段でも data-lane-name で repaint 計器を分類する', () => {
    const els = makeEls();
    els.laneLink.id = '';
    els.laneLink.dataset.laneName = 'link';
    const before = getStoryLaneRepaintCounts();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: [] });
    const after = getStoryLaneRepaintCounts();

    expect(after.link).toBe(before.link + 1);
    expect(after.unknown).toBe(before.unknown);
  });

  it('同一 items で2回描いても各段の cell ノードを温存する(img 破棄しない=churn しない)', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    const tanuCellsBefore = Array.from(els.laneTanu.children);
    const linkCellBefore = els.laneLink.firstChild;
    expect(tanuCellsBefore.length).toBe(2);

    // 同一 items でもう一度(poll 再入相当)。
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    const tanuCellsAfter = Array.from(els.laneTanu.children);
    // ★同一ノード=DOM を触っていない(img 再ロードなし)。
    expect(tanuCellsAfter.length).toBe(2);
    expect(tanuCellsAfter[0]).toBe(tanuCellsBefore[0]);
    expect(tanuCellsAfter[1]).toBe(tanuCellsBefore[1]);
    expect(els.laneLink.firstChild).toBe(linkCellBefore);
  });

  it('★巻き添えなし: gift 段だけ []→[1件] に変わっても他段(りんく/たぬ姉)の cell は温存', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    const linkBefore = els.laneLink.firstChild;
    const tanuBefore = Array.from(els.laneTanu.children);

    // gift 段だけ充填(2段paint の Phase-1→2 相当)。
    paint(els, { link: LINK, gift: [cell('999', 'https://cdn/g.jpg', 'ギフト太郎')], ad: [], konta: [], tanu: TANU });
    // りんく段・たぬ姉段は温存(巻き添え全消しが起きない=churn 根治の核)。
    expect(els.laneLink.firstChild).toBe(linkBefore);
    expect(Array.from(els.laneTanu.children)).toEqual(tanuBefore);
    // gift 段だけ新たに描かれる。
    expect(els.laneGift.children.length).toBe(1);
  });

  it('データが実際に変わったら その段だけ差し替える(過剰 skip 回帰ガード)', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    const tanuBefore = els.laneTanu.firstChild;
    // たぬ姉の nameLine を変える。
    const TANU2 = [cell('a:AAA', 'ident-a.svg', '匿名A-改'), cell('a:BBB', 'ident-b.svg', '匿名B')];
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU2 });
    expect(els.laneTanu.firstChild).not.toBe(tanuBefore); // 差し替わった
  });

  it('resetStoryUserLaneDom 後は cache が無効化され、同一 items でも再描画される', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    resetStoryUserLaneDom(els); // 直接 innerHTML='' で消す経路
    expect(els.laneTanu.children.length).toBe(0);
    // reset 後に同一 items を描くと、cache 無効化で確実に再描画される(空のまま残らない)。
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    expect(els.laneTanu.children.length).toBe(2);
  });
});

/**
 * ★v0.1.1041「タイル出入り」根治: 同一配信 backfill 谷間で picked/entries が一瞬空になっても、
 *   既にタイルがあれば畳まない判定。配信切替や真の空では畳む。
 */
describe('shouldKeepStoryUserLaneTilesOnEmpty', () => {
  function elsWithTanu(n) {
    const els = makeEls();
    for (let i = 0; i < n; i += 1) els.laneTanu.appendChild(document.createElement('div'));
    return els;
  }
  it('同一 liveId でタイルがあれば keep=true(畳まない)', () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(2), 'lv1', 'lv1')).toBe(true);
  });
  it('配信切替(liveId 不一致)なら keep=false(畳む=古い配信を残さない)', () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(2), 'lv2', 'lv1')).toBe(false);
  });
  // ★v0.1.1233(穴3): lid='' は「切替」ではなく「URL不明」。
  //   popup-entry.js の `if (!hasWatch) syncStorySourceEntries('', [])` で空になる窓が実在し、
  //   ここで畳むと「同一配信なのにサムネが減る」(lane-tiles-vanish-MAP.md §1.4 穴3)。
  it("lid空('')は切替扱いしない: タイルがあれば keep=true(no-url谷間で畳まない)", () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(2), '', 'lv1')).toBe(true);
  });
  it("lid空('')でも実タイルが無ければ keep=false(真の空は畳む)", () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(makeEls(), '', 'lv1')).toBe(false);
  });
  it("一度も描いていない(last空)なら keep=false(守るものが無い)", () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(2), 'lv1', '')).toBe(false);
  });
  it('タイルが1つも無ければ keep=false(真の空は畳む)', () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(makeEls(), 'lv1', 'lv1')).toBe(false);
  });
  it('一度も描いていない(lastTiledLid 空)なら keep=false', () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(2), 'lv1', '')).toBe(false);
  });
  it('大文字小文字/前後空白を正規化して比較', () => {
    expect(shouldKeepStoryUserLaneTilesOnEmpty(elsWithTanu(1), ' LV1 ', 'lv1')).toBe(true);
  });
});

/**
 * ★heavyRace再発(大配信+backfill)の即効対策(HANDOFF-heavyrace-backfill-IMPL.md A)。
 *   heavy未settleの暫定描画(短い候補)が、一度出た完全な描画(多タイル)を上書き退化させるのを防ぐ。
 */
describe('shouldKeepStoryUserLaneTilesOnShrink', () => {
  /** 5段合計で prev タイルを持つ els(段は分散させる)。 */
  function elsWithTiles(prev) {
    const els = makeEls();
    const lanes = [els.laneLink, els.laneGift, els.laneAd, els.laneKonta, els.laneTanu];
    for (let i = 0; i < prev; i += 1) lanes[i % lanes.length].appendChild(document.createElement('div'));
    return els;
  }

  it('同一lv+暫定+大幅減(200→74)は keep=true(前回の完全描画を守る)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv1', 'lv1', 74, true)).toBe(true);
  });

  it('settled(provisional=false)なら同条件でも keep=false(正当な減少は描く)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv1', 'lv1', 74, false)).toBe(false);
  });

  it('配信切替(lv不一致)なら keep=false(古い配信を残さない)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv2', 'lv1', 74, true)).toBe(false);
  });

  it('前回タイル0(初回)なら keep=false(守るものが無い)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(makeEls(), 'lv1', 'lv1', 0, true)).toBe(false);
  });

  // ★v0.1.1233 契約変更(lane-tiles-vanish-SPEC.md §2-B):
  //   旧「微減(200→190=95%)は keep=false(60%以上は描く)」を反転する。
  //   根拠: 名簿キーパー(v0.1.1232)でユーザー段 picked は同一配信内で単調増加になった。
  //   暫定供給の縮小は「正当な減少」ではなく常に「供給が不完全」を意味する。
  //   ユーザー確定の不変条件では 95% は「微減だから許す」ではなく「5%の人が消えた」。
  it('微減(200→199)でも暫定中は keep=true(名簿導入後は1枚の減も供給不完全のしるし)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv1', 'lv1', 199, true)).toBe(true);
  });

  it('同数(200→200)は keep=false(減っていないので描く=内容更新を止めない)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv1', 'lv1', 200, true)).toBe(false);
  });

  it('増加(200→260)は keep=false(増える方向は当然描く)', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), 'lv1', 'lv1', 260, true)).toBe(false);
  });

  it("lid空('')は切替扱いしない: 暫定+縮小なら keep=true(リセット窓でタイルを守る)", () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(200), '', 'lv1', 10, true)).toBe(true);
  });

  // ★v0.1.1233: 旧「境界(prev=100・ratio0.6): next=59→keep true / next=60→false」は削除した。
  //   STORY_USER_LANE_SHRINK_KEEP_RATIO 定数そのものを廃止したため、そのテストは
  //   存在しない定数を検証する形になり維持できない(削除理由の記録)。
  //   新しい境界(1枚差)は直上の「微減(200→199)」「同数(200→200)」が担保する。
  it('境界(1枚差): next=prev-1→keep true / next=prev→false', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(100), 'lv1', 'lv1', 99, true)).toBe(true);
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(100), 'lv1', 'lv1', 100, true)).toBe(false);
  });

  it('lv正規化(前後空白/大小)して比較', () => {
    expect(shouldKeepStoryUserLaneTilesOnShrink(elsWithTiles(100), ' LV1 ', 'lv1', 10, true)).toBe(true);
  });
});

describe('laneShrinkKeepExpired(keep の時間上限=出口4・永久staleを防ぐ非常口)', () => {
  it('初回 keep で時計が始まり、MAX_MS 以内は false(まだ守る)', () => {
    const clock = makeLaneShrinkKeepClock();
    expect(laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: true, nowMs: 1000 })).toBe(false);
    expect(
      laneShrinkKeepExpired(clock, {
        liveId: 'lv1',
        wouldKeep: true,
        nowMs: 1000 + STORY_USER_LANE_SHRINK_KEEP_MAX_MS - 1
      })
    ).toBe(false);
  });

  it('同一lvで keep が MAX_MS 超で連続したら true(縮小でも描く非常口)', () => {
    const clock = makeLaneShrinkKeepClock();
    laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: true, nowMs: 1000 });
    expect(
      laneShrinkKeepExpired(clock, {
        liveId: 'lv1',
        wouldKeep: true,
        nowMs: 1000 + STORY_USER_LANE_SHRINK_KEEP_MAX_MS + 1
      })
    ).toBe(true);
  });

  it('途中で wouldKeep=false(描けた)なら時計はリセットされる', () => {
    const clock = makeLaneShrinkKeepClock();
    laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: true, nowMs: 1000 });
    laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: false, nowMs: 2000 });
    // 描けた時点で仕切り直し=ここから MAX_MS 計り直し。
    expect(
      laneShrinkKeepExpired(clock, {
        liveId: 'lv1',
        wouldKeep: true,
        nowMs: 2000 + STORY_USER_LANE_SHRINK_KEEP_MAX_MS - 1
      })
    ).toBe(false);
  });

  it('lv が変わったら時計は仕切り直し(前配信の経過を持ち込まない)', () => {
    const clock = makeLaneShrinkKeepClock();
    laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: true, nowMs: 1000 });
    expect(
      laneShrinkKeepExpired(clock, {
        liveId: 'lv2',
        wouldKeep: true,
        nowMs: 1000 + STORY_USER_LANE_SHRINK_KEEP_MAX_MS + 1
      })
    ).toBe(false);
  });

  it('wouldKeep=false のときは常に false(描くべき場面で非常口は関係ない)', () => {
    const clock = makeLaneShrinkKeepClock();
    expect(laneShrinkKeepExpired(clock, { liveId: 'lv1', wouldKeep: false, nowMs: 9_999_999 })).toBe(false);
  });
});

describe('guides:false(v0.1.1120 会場用) — 案内帯/空段ノート/hint/フッターの描画パス除外', () => {
  const BUCKETS = { link: [], gift: [], ad: [], konta: [], tanu: TANU };

  it('guides:false で ガイド帯5種+フッターが hidden かつ innerHTML 空', () => {
    const els = makeEls();
    paintStoryUserLaneDomFilled(els, FACES, BUCKETS, 2, IO, { guides: false });
    for (const g of [els.guideTop, els.guideMidGift, els.guideMidKonta, els.guideMidTanu, els.guideBottom]) {
      expect(g.hidden).toBe(true);
    }
    for (const l of [els.guideLinesTop, els.guideLinesMidGift, els.guideLinesMidKonta, els.guideLinesMidTanu, els.guideLinesBottom]) {
      expect(l.innerHTML).toBe('');
    }
  });

  it('guides:false で 空段説明ノートと りんくヒントも出ない(タイルは従来どおり描く)', () => {
    const els = makeEls();
    document.body.append(els.laneLink, els.laneGift, els.laneKonta, els.laneTanu);
    paintStoryUserLaneDomFilled(els, FACES, BUCKETS, 2, IO, { guides: false });
    expect(document.querySelectorAll('.nl-story-userlane__empty-note').length).toBe(0);
    expect(els.hintLink.hidden).toBe(true);
    expect(els.laneTanu.children.length).toBe(2); // タイル本体は不変
  });

  it('モード遷移: guides:true で描いた帯/ノートが guides:false の再paintで能動的に消える(残骸ゼロ)', () => {
    const els = makeEls();
    document.body.append(els.laneLink, els.laneGift, els.laneKonta, els.laneTanu);
    paintStoryUserLaneDomFilled(els, FACES, BUCKETS, 2, IO, {});
    expect(els.guideTop.hidden).toBe(false);
    expect(document.querySelectorAll('.nl-story-userlane__empty-note').length).toBeGreaterThan(0);
    paintStoryUserLaneDomFilled(els, FACES, BUCKETS, 2, IO, { guides: false });
    expect(els.guideTop.hidden).toBe(true);
    expect(els.guideLinesTop.innerHTML).toBe('');
    expect(document.querySelectorAll('.nl-story-userlane__empty-note').length).toBe(0);
  });

  it('opts 省略(①③status)は従来どおり全ガイドが出る=既存挙動不変', () => {
    const els = makeEls();
    paintStoryUserLaneDomFilled(els, FACES, BUCKETS, 2, IO, {});
    expect(els.guideTop.hidden).toBe(false);
    expect(els.guideLinesTop.innerHTML).not.toBe('');
    expect(els.guideBottom.hidden).toBe(false);
    expect(els.guideLinesBottom.innerHTML).not.toBe('');
  });
});

/**
 * v0.1.1562: タイル 3 行目(🎁📣💬)は【属性だけ】で運ぶ(DOM 要素 +0)。
 *   最重要の不変条件=stats だけが変わっても cell ノードを作り直さない(ちらつき対策 6 版の保護)。
 */
describe('タイル stats 属性(data-stats)— ちらつき固定', () => {
  const withStats = (c, stats) => ({ ...c, stats });
  const metaOf = (laneEl, i = 0) => laneEl.children[i].querySelector('.nl-story-userlane-meta');
  const S1 = { commentCount: 12, giftPt: 1200, adPt: null };

  it('stats 付きアイテムの meta に data-stats が付き、無いアイテムには付かない', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: TANU });
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('🎁1,200 💬12');
    expect(metaOf(els.laneTanu, 0).hasAttribute('data-stats')).toBe(false);
  });

  it('★同一 items で stats だけ変えて 2 回描く → cell は同一参照・data-stats だけ更新・repaint カウントは増えない', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    const cellBefore = els.laneLink.firstElementChild;
    const countsBefore = getStoryLaneRepaintCounts();
    paint(els, {
      link: [withStats(LINK[0], { commentCount: 13, giftPt: 1200, adPt: null })],
      gift: [], ad: [], konta: [], tanu: []
    });
    expect(els.laneLink.firstElementChild).toBe(cellBefore);
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('🎁1,200 💬13');
    expect(getStoryLaneRepaintCounts()).toEqual(countsBefore);
  });

  it('stats が消えたら属性も消える(古い数字を残さない)', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    paint(els, { link: [LINK[0]], gift: [], ad: [], konta: [], tanu: [] });
    expect(metaOf(els.laneLink).hasAttribute('data-stats')).toBe(false);
  });

  it('値が同じなら setAttribute を呼ばない(無駄な style 再計算を起こさない)', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    const meta = metaOf(els.laneLink);
    const spy = vi.spyOn(meta, 'setAttribute');
    paint(els, { link: [withStats(LINK[0], { ...S1 })], gift: [], ad: [], konta: [], tanu: [] });
    expect(spy).not.toHaveBeenCalled();
  });

  it('描かない経路用 syncStoryUserLaneStatsInPlace は DOM を作り直さず属性だけ更新する', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: TANU });
    const cellBefore = els.laneLink.firstElementChild;
    syncStoryUserLaneStatsInPlace(els, {
      link: [withStats(LINK[0], { commentCount: 99, giftPt: null, adPt: null })],
      gift: [], ad: [], konta: [],
      tanu: [withStats(TANU[0], { commentCount: 2, giftPt: null, adPt: null }), TANU[1]]
    });
    expect(els.laneLink.firstElementChild).toBe(cellBefore);
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('💬99');
    expect(metaOf(els.laneTanu, 0).getAttribute('data-stats')).toBe('💬2');
    expect(metaOf(els.laneTanu, 1).hasAttribute('data-stats')).toBe(false);
  });

  it('sync は件数が食い違う(貼り替え前の)段では何もしない=落ちない', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: [] });
    expect(() =>
      syncStoryUserLaneStatsInPlace(els, { link: [], gift: [], ad: [], konta: [], tanu: TANU })
    ).not.toThrow();
  });

  it('会場の席ラッパ越しでもタイル本体に付く', () => {
    const els = makeEls();
    paintStoryUserLaneDomFilled(
      els, FACES, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] }, 1, IO,
      { wrapTileEl: (t) => { const w = document.createElement('div'); w.className = 'nlsb-seat'; w.append(t); return w; } }
    );
    const meta = els.laneLink.querySelector('.nl-story-userlane-cell .nl-story-userlane-meta');
    expect(meta.getAttribute('data-stats')).toBe('🎁1,200 💬12');
    syncStoryUserLaneStatsInPlace(els, { link: [withStats(LINK[0], { commentCount: 50, giftPt: null, adPt: null })], gift: [], ad: [], konta: [], tanu: [] });
    expect(meta.getAttribute('data-stats')).toBe('💬50');
  });

  it('resetStoryUserLaneDom 後は node 控えが無効化され、同一 items でも再生成されて stats が付く', () => {
    const els = makeEls();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    resetStoryUserLaneDom(els);
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('🎁1,200 💬12');
  });

  it('脚注: stats を出しているときだけ注記が出る。sync で付け外しされる', () => {
    const els = makeEls();
    paint(els, { link: [LINK[0]], gift: [], ad: [], konta: [], tanu: [] });
    expect(els.guideLinesBottom.querySelector('.nl-story-userlane-guide__legend')).toBeNull();
    syncStoryUserLaneStatsInPlace(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    expect(els.guideLinesBottom.querySelector('.nl-story-userlane-guide__legend')).not.toBeNull();
    syncStoryUserLaneStatsInPlace(els, { link: [LINK[0]], gift: [], ad: [], konta: [], tanu: [] });
    expect(els.guideLinesBottom.querySelector('.nl-story-userlane-guide__legend')).toBeNull();
    paint(els, { link: [withStats(LINK[0], S1)], gift: [], ad: [], konta: [], tanu: [] });
    expect(els.guideLinesBottom.querySelector('.nl-story-userlane-guide__legend')).not.toBeNull();
  });
});

describe('段見出しの人数(v0.1.1563)', () => {
  const countOf = (linesEl) => linesEl.querySelector('.nl-story-userlane-guide__count')?.textContent ?? null;

  it('各段の案内帯の末尾に、その段の表示人数「N人」が出る', () => {
    const els = makeEls();
    paint(els, {
      link: LINK,
      gift: [cell('999', 'https://cdn/g.jpg', 'ギフト太郎'), cell('998', 'https://cdn/h.jpg', 'ギフト花子')],
      ad: [cell('', 'https://cdn/ad.jpg', '広告主')],
      konta: [],
      tanu: TANU
    });
    expect(countOf(els.guideLinesTop)).toBe('1人');
    expect(countOf(els.guideLinesMidGift)).toBe('2人');
    expect(countOf(els.guideLinesMidAd)).toBe('1人');
    expect(countOf(els.guideLinesMidKonta)).toBe('0人'); // 空段もそのまま「0人」(空段ノートは既存のまま)
    expect(countOf(els.guideLinesMidTanu)).toBe('2人');
  });

  it('guides:false(会場の fallback 等)では案内帯ごと描かない=人数も出ない', () => {
    const els = makeEls();
    paintStoryUserLaneDomFilled(els, FACES, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU }, 3, IO, { guides: false });
    expect(els.guideLinesTop.innerHTML).toBe('');
    expect(els.guideLinesMidTanu.innerHTML).toBe('');
  });

  it('人数が変われば次の paint で追従する', () => {
    const els = makeEls();
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: TANU });
    paint(els, { link: LINK, gift: [], ad: [], konta: [], tanu: [...TANU, cell('a:CCC', 'ident-c.svg', '匿名C')] });
    expect(countOf(els.guideLinesMidTanu)).toBe('3人');
  });
});

/**
 * v0.1.1565: ギフト増分バッジ(data-pulse / is-gifted)も属性とクラスだけで運ぶ。
 *   cell(タイル本体)に付く。クラスは「変わったときだけ」付け外し=CSS アニメは class 追加時に 1 回だけ走る。
 */
describe('タイル pulse 属性(data-pulse / is-gifted)', () => {
  const GIFT = { giftDelta: 1200, giftTier: 'large' };
  const withPulse = (c, pulse) => ({ ...c, pulse });
  const lane = (items) => ({ link: items, gift: [], ad: [], konta: [], tanu: [] });

  it('gift の pulse は cell に data-pulse="+1,200pt"・data-pulse-tier・is-gifted が付く', () => {
    const els = makeEls();
    paint(els, lane([withPulse(LINK[0], GIFT)]));
    const c = els.laneLink.firstElementChild;
    expect(c.getAttribute('data-pulse')).toBe('+1,200pt');
    expect(c.getAttribute('data-pulse-tier')).toBe('large');
    expect(c.classList.contains('is-gifted')).toBe(true);
  });

  it('pulse の無いタイルには何も付かない', () => {
    const els = makeEls();
    paint(els, lane([LINK[0]]));
    const c = els.laneLink.firstElementChild;
    expect(c.hasAttribute('data-pulse')).toBe(false);
    expect(c.hasAttribute('data-pulse-tier')).toBe(false);
    expect(c.classList.contains('is-gifted')).toBe(false);
  });

  it('★pulse だけが変わっても cell は同一参照・repaint カウント不変・属性とクラスだけ更新、消えたら外れる', () => {
    const els = makeEls();
    paint(els, lane([LINK[0]]));
    const c = els.laneLink.firstElementChild;
    const before = getStoryLaneRepaintCounts();
    paint(els, lane([withPulse(LINK[0], GIFT)]));
    expect(els.laneLink.firstElementChild).toBe(c);
    expect(c.getAttribute('data-pulse')).toBe('+1,200pt');
    expect(c.classList.contains('is-gifted')).toBe(true);
    paint(els, lane([LINK[0]]));
    expect(c.hasAttribute('data-pulse')).toBe(false);
    expect(c.classList.contains('is-gifted')).toBe(false);
    expect(getStoryLaneRepaintCounts()).toEqual(before);
  });

  it('値が同じなら setAttribute/classList を触らない(アニメを再発火させない)', () => {
    const els = makeEls();
    paint(els, lane([withPulse(LINK[0], GIFT)]));
    const c = els.laneLink.firstElementChild;
    const spyAttr = vi.spyOn(c, 'setAttribute');
    const spyClass = vi.spyOn(c.classList, 'add');
    paint(els, lane([withPulse(LINK[0], { ...GIFT })]));
    expect(spyAttr).not.toHaveBeenCalled();
    expect(spyClass).not.toHaveBeenCalled();
  });

  it('描かない経路用 sync でも pulse が追従する', () => {
    const els = makeEls();
    paint(els, lane([LINK[0]]));
    const c = els.laneLink.firstElementChild;
    syncStoryUserLaneStatsInPlace(els, lane([withPulse(LINK[0], GIFT)]));
    expect(c.getAttribute('data-pulse')).toBe('+1,200pt');
    expect(c.classList.contains('is-gifted')).toBe(true);
  });
});

describe('熱い人バッジ(is-hot・v0.1.1566)', () => {
  const HOT = { heat: 3, heatTier: 'medium' };
  const lane = (items) => ({ link: items, gift: [], ad: [], konta: [], tanu: [] });
  const wp = (c, pulse) => ({ ...c, pulse });

  it('heat の pulse は data-pulse="+3件"・is-hot が付き、is-gifted は付かない', () => {
    const els = makeEls();
    paint(els, lane([wp(LINK[0], HOT)]));
    const c = els.laneLink.firstElementChild;
    expect(c.getAttribute('data-pulse')).toBe('+3件');
    expect(c.getAttribute('data-pulse-tier')).toBe('medium');
    expect(c.classList.contains('is-hot')).toBe(true);
    expect(c.classList.contains('is-gifted')).toBe(false);
  });

  it('★heat だけが変わっても cell は同一参照・repaint 不変。消えたら is-hot も外れる(60秒失効)', () => {
    const els = makeEls();
    paint(els, lane([LINK[0]]));
    const c = els.laneLink.firstElementChild;
    const before = getStoryLaneRepaintCounts();
    paint(els, lane([wp(LINK[0], HOT)]));
    paint(els, lane([wp(LINK[0], { heat: 5, heatTier: 'large' })]));
    expect(els.laneLink.firstElementChild).toBe(c);
    expect(c.getAttribute('data-pulse')).toBe('+5件');
    expect(c.getAttribute('data-pulse-tier')).toBe('large');
    paint(els, lane([LINK[0]]));
    expect(c.hasAttribute('data-pulse')).toBe(false);
    expect(c.classList.contains('is-hot')).toBe(false);
    expect(getStoryLaneRepaintCounts()).toEqual(before);
  });

  it('gift と heat が同時なら gift を表示(is-gifted のみ)。gift が消えたら hot に切り替わる', () => {
    const els = makeEls();
    paint(els, lane([wp(LINK[0], { giftDelta: 500, giftTier: 'large', ...HOT })]));
    const c = els.laneLink.firstElementChild;
    expect(c.getAttribute('data-pulse')).toBe('+500pt');
    expect(c.classList.contains('is-gifted')).toBe(true);
    expect(c.classList.contains('is-hot')).toBe(false);
    paint(els, lane([wp(LINK[0], HOT)]));
    expect(c.getAttribute('data-pulse')).toBe('+3件');
    expect(c.classList.contains('is-gifted')).toBe(false);
    expect(c.classList.contains('is-hot')).toBe(true);
  });
});

describe('sync は別人の値を貼らない(v0.1.1568・reality-checker 指摘)', () => {
  const wp = (c, extra) => ({ ...c, ...extra });
  const lane = (items) => ({ link: [], gift: [], ad: [], konta: [], tanu: items });

  it('件数が同じでも顔ぶれが違う段には stats / pulse を書かない(縮小ガード・鏡 skip の経路)', () => {
    const els = makeEls();
    paint(els, lane([wp(TANU[0], { stats: { commentCount: 1, giftPt: null, adPt: null } }), TANU[1]]));
    const cells = Array.from(els.laneTanu.children);
    // DOM は A,B のまま。供給だけが C,D(同数・別人)に入れ替わった状態で sync が呼ばれる。
    const C = cell('a:CCC', 'ident-c.svg', '匿名C');
    const D = cell('a:DDD', 'ident-d.svg', '匿名D');
    syncStoryUserLaneStatsInPlace(els, lane([
      wp(C, { stats: { commentCount: 99, giftPt: null, adPt: null }, pulse: { giftDelta: 500, giftTier: 'large' } }),
      D
    ]));
    expect(cells[0].querySelector('.nl-story-userlane-meta').getAttribute('data-stats')).toBe('💬1'); // 旧のまま
    expect(cells[0].hasAttribute('data-pulse')).toBe(false);
  });

  it('同じ顔ぶれなら従来どおり追従する', () => {
    const els = makeEls();
    paint(els, lane([TANU[0], TANU[1]]));
    syncStoryUserLaneStatsInPlace(els, lane([wp(TANU[0], { stats: { commentCount: 7, giftPt: null, adPt: null } }), TANU[1]]));
    expect(els.laneTanu.children[0].querySelector('.nl-story-userlane-meta').getAttribute('data-stats')).toBe('💬7');
  });
});

describe('描かない経路の唯一の入口 skipStoryUserLanePaint(v0.1.1572)', () => {
  const wp = (c, extra) => ({ ...c, ...extra });
  const lane = (items) => ({ link: items, gift: [], ad: [], konta: [], tanu: [] });

  it('stats だけを追従し、DOM は貼り替えない(cell 同一参照・repaint 不変)', () => {
    const els = makeEls();
    paint(els, lane([wp(LINK[0], { stats: { commentCount: 1, giftPt: null, adPt: null } })]));
    const c = els.laneLink.firstElementChild;
    const before = getStoryLaneRepaintCounts();
    skipStoryUserLanePaint(els, lane([wp(LINK[0], { stats: { commentCount: 9, giftPt: null, adPt: null } })]), 'sig-same');
    expect(els.laneLink.firstElementChild).toBe(c);
    expect(c.querySelector('.nl-story-userlane-meta').getAttribute('data-stats')).toBe('💬9');
    expect(getStoryLaneRepaintCounts()).toEqual(before);
  });

  it('理由別に回数を数える。未知の理由は throw(打ち間違いで計器が黙って外れない)', () => {
    const els = makeEls();
    paint(els, lane([LINK[0]]));
    const b = getStoryLanePaintSkipCounts();
    skipStoryUserLanePaint(els, lane([LINK[0]]), 'shrink-guard');
    skipStoryUserLanePaint(els, lane([LINK[0]]), 'mirror-sig-same');
    const a = getStoryLanePaintSkipCounts();
    expect(a['shrink-guard']).toBe(b['shrink-guard'] + 1);
    expect(a['mirror-sig-same']).toBe(b['mirror-sig-same'] + 1);
    expect(a['sig-same']).toBe(b['sig-same']);
    expect(() => skipStoryUserLanePaint(els, lane([LINK[0]]), 'sig-sane')).toThrow();
    expect(getStoryLanePaintSkipCounts()).toEqual(a);
  });
});


describe('案内帯・空段ノートは【同じ内容なら DOM に触らない】(v0.1.1579・/live/ の安定さの輸入)', () => {
  // /live/ は 1人1行・60秒周期で、見出しの作り直しがそもそも目に入らない。拡張は件数やバッジが
  // 数秒ごとに変わるたびに paint が走り、同じ文言の見出し(キャラ画像つき)・脚注・空段の説明を
  // innerHTML で毎回作り直していた(devtools 実測: 更新10回で見出し系 約110ノードの追加+削除)。
  const SAME = { link: LINK, gift: [], ad: [], konta: [], tanu: TANU };
  const GUIDE_KEYS = ['guideLinesTop', 'guideLinesMidGift', 'guideLinesMidKonta', 'guideLinesMidTanu', 'guideLinesBottom'];
  const nodesOf = (els) => Object.fromEntries(GUIDE_KEYS.map((k) => [k, Array.from(els[k].childNodes)]));
  const emptyNotes = (els) => Array.from(els.stack.querySelectorAll('.nl-story-userlane__empty-note'));

  const mount = (els) => {
    // 空段ノートは lane 要素の直後に挿す仕様なので、stack の下に lane 要素を置く
    for (const k of ['laneLink', 'laneGift', 'laneAd', 'laneKonta', 'laneTanu']) els.stack.appendChild(els[k]);
    return els;
  };

  it('同じ buckets で 2 回 paint しても、見出し・脚注の子ノードは同一のまま(作り直さない)', () => {
    const els = mount(makeEls());
    paint(els, SAME);
    const before = nodesOf(els);
    expect(before.guideLinesTop.length).toBeGreaterThan(0); // 空振りで緑にしない
    paint(els, SAME);
    const after = nodesOf(els);
    for (const k of GUIDE_KEYS) {
      expect(after[k].length).toBe(before[k].length);
      after[k].forEach((n, i) => expect(n, `${k}[${i}]`).toBe(before[k][i]));
    }
  });

  it('同じ buckets で 2 回 paint しても、空段ノート(gift/konta が空)は同一ノードのまま', () => {
    const els = mount(makeEls());
    paint(els, SAME);
    const before = emptyNotes(els);
    expect(before.length).toBeGreaterThan(0); // gift と konta が空 → ノートがある
    paint(els, SAME);
    const after = emptyNotes(els);
    expect(after.length).toBe(before.length);
    after.forEach((n, i) => expect(n, `note[${i}]`).toBe(before[i]));
  });

  it('人数が変わったときは見出しを書き直す(安定化で更新を止めない)', () => {
    const els = mount(makeEls());
    paint(els, SAME);
    const topBefore = els.guideLinesTop.firstChild;
    paint(els, { ...SAME, link: [...LINK, cell('777', 'https://cdn/7.jpg', '次郎')] });
    expect(els.guideLinesTop.querySelector('.nl-story-userlane-guide__count')?.textContent).toBe('2人');
    expect(els.guideLinesTop.firstChild).not.toBe(topBefore);
  });

  it('空だった段に人が来たら空段ノートを外す(ノートが居座らない)', () => {
    const els = mount(makeEls());
    paint(els, SAME);
    expect(emptyNotes(els).length).toBeGreaterThan(0);
    paint(els, { ...SAME, gift: [cell('999', 'https://cdn/g.jpg', 'ギフト太郎')], konta: [cell('555', 'https://cdn/k.jpg', 'こん太')] });
    expect(emptyNotes(els).length).toBe(0);
  });

  it('外から中身を消された(reset)あとの paint は、同じ内容でも書き直して復元する', () => {
    const els = mount(makeEls());
    paint(els, SAME);
    resetStoryUserLaneDom(els);
    expect(els.guideLinesTop.innerHTML).toBe('');
    paint(els, SAME);
    expect(els.guideLinesTop.innerHTML).not.toBe('');
    expect(emptyNotes(els).length).toBeGreaterThan(0);
  });

  it('★別経路(paintStoryUserLaneDomEmptyGuides が直接書いた)あとに同じ内容を paint しても、見出しと脚注が復元される(reality-checker 指摘の穴)', () => {
    const els = mount(makeEls());
    const opts = { recordedCommentRowsTotal: 50 };
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, opts);
    const topFilled = els.guideLinesTop.innerHTML;
    const bottomFilled = els.guideLinesBottom.innerHTML;
    expect(topFilled).toContain('nl-story-userlane-guide__count');
    paintStoryUserLaneDomEmptyGuides(els, FACES, opts); // 人数なしの見出しに直接書き換える
    expect(els.guideLinesTop.innerHTML).not.toContain('nl-story-userlane-guide__count');
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, opts); // 同じ内容に戻る
    expect(els.guideLinesTop.innerHTML).toBe(topFilled);
    expect(els.guideLinesBottom.innerHTML).toBe(bottomFilled);
  });

  it('guides:false ⇄ true の切替で案内帯が出入りする', () => {
    const els = mount(makeEls());
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, {});
    const on = els.guideLinesTop.innerHTML;
    expect(on).not.toBe('');
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, { guides: false });
    expect(els.guideLinesTop.innerHTML).toBe('');
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, {});
    expect(els.guideLinesTop.innerHTML).toBe(on);
  });

  it('脚注は pickedLength / recordedCommentRowsTotal が変われば書き直される', () => {
    const els = mount(makeEls());
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, { recordedCommentRowsTotal: 10 });
    const a = els.guideLinesBottom.innerHTML;
    paintStoryUserLaneDomFilled(els, FACES, SAME, 3, IO, { recordedCommentRowsTotal: 99 });
    expect(els.guideLinesBottom.innerHTML).not.toBe(a);
  });
});

describe('fillLaneTier — 1人変わっても、同じ見た目の人のタイルは作り直さず使い回す(v0.1.1692)', () => {
  const A = cell('a:AAA', 'ident-a.svg', '匿名A');
  const B = cell('a:BBB', 'ident-b.svg', '匿名B');
  const C = cell('a:CCC', 'ident-c.svg', '匿名C');
  const D = cell('a:DDD', 'ident-d.svg', '匿名D');
  const tanu = (els) => Array.from(els.laneTanu.children);
  /** 会場の包み(席)の中のタイルも含めて、段のタイル本体を並び順で */
  const tilesIn = (els) => Array.from(els.laneTanu.children).map((w) => (w.firstElementChild && !w.matches('a,span.nl-story-userlane-cell,.nl-story-userlane-cell') ? w.firstElementChild : w));
  const buckets = (tanuItems) => ({ link: [], gift: [], ad: [], konta: [], tanu: tanuItems });

  it('★1人増えても、すでにいる人のタイル(=img)は同じ要素のまま・増えた人だけ新しい', () => {
    const els = makeEls();
    paint(els, buckets([A, B, C]));
    const [a0, b0, c0] = tanu(els);
    paint(els, buckets([A, B, C, D]));
    const after = tanu(els);
    expect(after.length).toBe(4);
    expect(after[0]).toBe(a0);
    expect(after[1]).toBe(b0);
    expect(after[2]).toBe(c0);
    expect(after[3]).not.toBe(c0);
  });

  it('★真ん中の1人が消えても、残る人のタイルは同じ要素のまま', () => {
    const els = makeEls();
    paint(els, buckets([A, B, C]));
    const [a0, , c0] = tanu(els);
    paint(els, buckets([A, C]));
    const after = tanu(els);
    expect(after.length).toBe(2);
    expect(after[0]).toBe(a0);
    expect(after[1]).toBe(c0);
  });

  it('★1人だけ見た目(displaySrc)が変わったら、その人だけ新しいタイル・ほかは温存', () => {
    const els = makeEls();
    paint(els, buckets([A, B, C]));
    const [a0, b0, c0] = tanu(els);
    const B2 = cell('a:BBB', 'ident-b-new.svg', '匿名B');
    paint(els, buckets([A, B2, C]));
    const after = tanu(els);
    expect(after[0]).toBe(a0);
    expect(after[1]).not.toBe(b0);
    expect(after[2]).toBe(c0);
  });

  it('★並びが入れ替わっても、同じ人のタイルを並べ替えて使う(作り直さない)', () => {
    const els = makeEls();
    paint(els, buckets([A, B, C]));
    const [a0, b0, c0] = tanu(els);
    paint(els, buckets([C, A, B]));
    const after = tanu(els);
    expect(after[0]).toBe(c0);
    expect(after[1]).toBe(a0);
    expect(after[2]).toBe(b0);
  });

  it('★使い回したタイルの data-userKey と data-thumb は、そのまま正しい', () => {
    const els = makeEls();
    paint(els, buckets([A, B]));
    paint(els, buckets([B, C]));
    const after = tanu(els);
    expect(after.length).toBe(2);
    expect(after[0].getAttribute('data-thumb')).toBe('0');
    expect(after[0].getAttribute('data-user-key')).toBeTruthy();
  });

  it('★v0.1.2217 会場(wrapTileEl あり)も、見た目が同じ人のタイルは使い回す(席の包みは毎回通す)', () => {
    const els = makeEls();
    /** @type {Map<string, HTMLElement>} */
    const seats = new Map();
    let wrapCalls = 0;
    const wrap = (tileEl, item) => {
      wrapCalls += 1;
      const k = String(item?.entry?.userId || '');
      let w = seats.get(k);
      if (!w) { w = document.createElement('div'); w.className = 'nlsb-seat'; seats.set(k, w); }
      if (!(w.firstChild === tileEl && w.childNodes.length === 1)) w.replaceChildren(tileEl);
      return w;
    };
    paintStoryUserLaneDomFilled(els, FACES, buckets([A, B]), 2, IO, { wrapTileEl: wrap });
    const before = tilesIn(els);
    wrapCalls = 0;
    paintStoryUserLaneDomFilled(els, FACES, buckets([A, B, C]), 3, IO, { wrapTileEl: wrap });
    const after = tilesIn(els);
    expect(after.length).toBe(3);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(wrapCalls).toBe(3);
    expect(after[0].parentElement?.className).toBe('nlsb-seat');
    expect(Array.from(els.laneTanu.children).every((w) => w.className === 'nlsb-seat')).toBe(true);
  });

  it('★v0.1.2217 会場で席から外れたタイルは使い回さない(新しく作る)', () => {
    const els = makeEls();
    const wrap = (tileEl) => { const w = document.createElement('div'); w.appendChild(tileEl); return w; };
    paintStoryUserLaneDomFilled(els, FACES, buckets([A, B]), 2, IO, { wrapTileEl: wrap });
    const before = tilesIn(els);
    before[0].remove(); // 席の片付けで外れた
    paintStoryUserLaneDomFilled(els, FACES, buckets([A, B, C]), 3, IO, { wrapTileEl: wrap });
    const after = tilesIn(els);
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).toBe(before[1]);
  });

  it('★作り直しを求められた段(invalidate)は、同じ人でも新しいタイルにする', async () => {
    const { invalidateStoryUserLaneTierKey } = await import('./renderStoryUserLaneDom.js');
    const els = makeEls();
    paint(els, buckets([A, B]));
    const before = tanu(els);
    invalidateStoryUserLaneTierKey(els.laneTanu);
    paint(els, buckets([A, B, C]));
    const after = tanu(els);
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });
});

describe('大きな段は窓の分だけ描く(v0.1.2320)', () => {
  const many = (n, prefix = 'u') => Array.from({ length: n }, (_, i) => cell(`${prefix}${100000 + i}`, `https://cdn/${prefix}${i}.jpg`, `人${i}`));
  const keysOf = (el) => Array.from(el.children).map((c) => c.dataset.userKey);
  const flush = async () => { for (let i = 0; i < 40; i += 1) await new Promise((r) => setTimeout(r, 0)); };

  it('1,000人の段は全員を DOM に置かず、名簿の人数は段に残る', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    const items = many(1000);
    let settled = 0;
    paintStoryUserLaneDomFilled(els, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, { onTiersSettled: () => { settled += 1; } });
    expect(els.laneLink.children.length).toBeGreaterThan(0);
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('1000');
    await flush();
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('1000');
    expect(settled).toBeGreaterThanOrEqual(1);
    const ref = makeEls();
    paintStoryUserLaneDomFilled(ref, FACES, { link: items, gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, { wrapTileEl: (t) => t });
    expect(keysOf(els.laneLink)).toEqual(keysOf(ref.laneLink));
    els.laneLink.remove();
  });

  it('人数が増えても DOM は窓のままで、名簿の人数だけが増える', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    const base = many(700);
    paintStoryUserLaneDomFilled(els, FACES, { link: base, gift: [], ad: [], konta: [], tanu: [] }, 700, IO, {});
    await flush();
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('700');
    const next = [...many(400, 'n'), ...base];
    paintStoryUserLaneDomFilled(els, FACES, { link: next, gift: [], ad: [], konta: [], tanu: [] }, 1100, IO, {});
    await flush();
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('1100');
    els.laneLink.remove();
  });

  it('描いている途中で別の並びが来たら、新しい名簿の人数になる', async () => {
    const els = makeEls();
    document.body.appendChild(els.laneLink);
    paintStoryUserLaneDomFilled(els, FACES, { link: many(1000, 'a'), gift: [], ad: [], konta: [], tanu: [] }, 1000, IO, {});
    const b = many(650, 'b');
    paintStoryUserLaneDomFilled(els, FACES, { link: b, gift: [], ad: [], konta: [], tanu: [] }, 650, IO, {});
    await flush();
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('650');
    expect(keysOf(els.laneLink).every((k) => String(k).startsWith('u:b'))).toBe(true);
    els.laneLink.remove();
  });

  it('ふつうの大きさの段でも、下限以上なら窓の分だけ描く', () => {
    const els = makeEls();
    paintStoryUserLaneDomFilled(els, FACES, { link: many(500), gift: [], ad: [], konta: [], tanu: [] }, 500, IO, {});
    expect(els.laneLink.children.length).toBeGreaterThan(0);
    expect(els.laneLink.children.length).toBeLessThan(400);
    expect(els.laneLink.getAttribute('data-lane-count')).toBe('500');
  });
});

describe('タイル stats/pulse — 同じ値のタイルは読みも書きもしない(v0.1.2226)', () => {
  const withSP = (c, stats, pulse) => ({ ...c, stats, pulse });
  const S = { commentCount: 12, giftPt: 1200, adPt: null };
  const P = { heat: 3, heatTier: 'warm' };
  const metaOf = (laneEl, i = 0) => laneEl.children[i].querySelector('.nl-story-userlane-meta');

  it('同じ値で sync を繰り返しても、タイルにも meta にも触らない', () => {
    const els = makeEls();
    paint(els, { link: [withSP(LINK[0], S, P)], gift: [], ad: [], konta: [], tanu: [] });
    const tile = els.laneLink.firstElementChild;
    const meta = metaOf(els.laneLink);
    expect(meta.getAttribute('data-stats')).toBe('🎁1,200 💬12');
    expect(tile.getAttribute('data-pulse')).toBe('+3件');
    const reads = [vi.spyOn(meta, 'getAttribute'), vi.spyOn(tile, 'getAttribute'), vi.spyOn(meta, 'setAttribute'), vi.spyOn(tile, 'setAttribute')];
    for (let i = 0; i < 5; i += 1) {
      syncStoryUserLaneStatsInPlace(els, { link: [withSP(LINK[0], { ...S }, { ...P })], gift: [], ad: [], konta: [], tanu: [] });
    }
    // 残るのは「同じ人か」(data-user-key)と meta かどうか(class)の確認だけ
    for (const spy of reads) expect(spy.mock.calls.filter((c) => c[0] !== 'class' && c[0] !== 'data-user-key')).toEqual([]);
  });

  it('値が変われば従来どおり書く(数字・増分・消える)', () => {
    const els = makeEls();
    paint(els, { link: [withSP(LINK[0], S, P)], gift: [], ad: [], konta: [], tanu: [] });
    const tile = els.laneLink.firstElementChild;
    syncStoryUserLaneStatsInPlace(els, { link: [withSP(LINK[0], { ...S, commentCount: 13 }, { heat: 4, heatTier: 'warm' })], gift: [], ad: [], konta: [], tanu: [] });
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('🎁1,200 💬13');
    expect(tile.getAttribute('data-pulse')).toBe('+4件');
    expect(tile.classList.contains('is-hot')).toBe(true);
    syncStoryUserLaneStatsInPlace(els, { link: [withSP(LINK[0], { ...S, commentCount: 13 }, { giftDelta: 500, giftTier: 'mega' })], gift: [], ad: [], konta: [], tanu: [] });
    expect(tile.getAttribute('data-pulse')).toBe('+500pt');
    expect(tile.getAttribute('data-pulse-tier')).toBe('mega');
    expect(tile.classList.contains('is-gifted')).toBe(true);
    expect(tile.classList.contains('is-hot')).toBe(false);
    syncStoryUserLaneStatsInPlace(els, { link: [LINK[0]], gift: [], ad: [], konta: [], tanu: [] });
    expect(metaOf(els.laneLink).hasAttribute('data-stats')).toBe(false);
    expect(tile.hasAttribute('data-pulse')).toBe(false);
    expect(tile.classList.contains('is-gifted')).toBe(false);
  });

  it('作り直したタイルには必ず書く(控えは要素ごと)', () => {
    const els = makeEls();
    paint(els, { link: [withSP(LINK[0], S, P)], gift: [], ad: [], konta: [], tanu: [] });
    resetStoryUserLaneDom(els);
    paint(els, { link: [withSP(LINK[0], S, P)], gift: [], ad: [], konta: [], tanu: [] });
    expect(metaOf(els.laneLink).getAttribute('data-stats')).toBe('🎁1,200 💬12');
    expect(els.laneLink.firstElementChild.getAttribute('data-pulse')).toBe('+3件');
  });
});
