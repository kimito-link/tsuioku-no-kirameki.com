/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import {
  extractEmbeddedDataProps,
  pickViewerCountFromEmbeddedData,
  pickWsUrlFromEmbeddedData,
  pickProgramBeginAt,
  pickPlanningEventId,
  pickIsEventParticipating,
  pickProgramEndAt,
  pickProgramStatus,
  describeEmbeddedProgramElapsed,
  pickApiProgramLvForBroadcastId,
  embeddedPropsAreForOtherProgram
} from './embeddedDataExtract.js';

const SAMPLE_PROPS = JSON.stringify({
  site: {
    relive: {
      webSocketUrl:
        'wss://a.live2.nicovideo.jp/wsapi/v2/watch/lv345581403/timeshift?audience_token=abc'
    }
  },
  program: {
    statistics: { watchCount: 5200, commentCount: 310 },
    status: 'ON_AIR'
  },
  user: { isLoggedIn: true, isBroadcaster: false }
});

describe('extractEmbeddedDataProps', () => {
  it('#embedded-data の data-props から JSON を取得', () => {
    document.body.innerHTML = `<script id="embedded-data" data-props='${SAMPLE_PROPS}'></script>`;
    const obj = extractEmbeddedDataProps(document);
    expect(obj).not.toBeNull();
    expect(obj.site.relive.webSocketUrl).toContain('wss://');
  });

  it('&quot; エスケープされた data-props を処理', () => {
    const escaped = SAMPLE_PROPS.replace(/"/g, '&quot;');
    document.body.innerHTML = `<script id="embedded-data" data-props="${escaped}"></script>`;
    const obj = extractEmbeddedDataProps(document);
    expect(obj).not.toBeNull();
    expect(obj.program.status).toBe('ON_AIR');
  });

  it('要素が無い場合は null', () => {
    document.body.innerHTML = '<div>no data</div>';
    expect(extractEmbeddedDataProps(document)).toBeNull();
  });

  it('data-props が空の場合は null', () => {
    document.body.innerHTML = '<script id="embedded-data" data-props=""></script>';
    expect(extractEmbeddedDataProps(document)).toBeNull();
  });

  it('同一要素・同一 data-props はキャッシュを返し、属性変更で無効化する', () => {
    document.body.innerHTML = `<script id="embedded-data" data-props='${SAMPLE_PROPS}'></script>`;
    const first = extractEmbeddedDataProps(document);
    const second = extractEmbeddedDataProps(document);
    expect(second).toBe(first);
    const el = document.getElementById('embedded-data');
    el.setAttribute('data-props', JSON.stringify({ program: { status: 'ENDED' } }));
    const third = extractEmbeddedDataProps(document);
    expect(third).not.toBe(first);
    expect(third.program.status).toBe('ENDED');
  });
});

describe('pickViewerCountFromEmbeddedData', () => {
  it('program.statistics.watchCount を返す', () => {
    const props = JSON.parse(SAMPLE_PROPS);
    expect(pickViewerCountFromEmbeddedData(props)).toBe(5200);
  });

  it('watchCount がなければ null', () => {
    expect(pickViewerCountFromEmbeddedData({})).toBeNull();
    expect(pickViewerCountFromEmbeddedData({ program: {} })).toBeNull();
    expect(
      pickViewerCountFromEmbeddedData({ program: { statistics: {} } })
    ).toBeNull();
  });

  it('負値は null', () => {
    const props = { program: { statistics: { watchCount: -1 } } };
    expect(pickViewerCountFromEmbeddedData(props)).toBeNull();
  });
});

describe('pickWsUrlFromEmbeddedData', () => {
  it('site.relive.webSocketUrl を返す', () => {
    const props = JSON.parse(SAMPLE_PROPS);
    expect(pickWsUrlFromEmbeddedData(props)).toContain('wss://');
  });

  it('パスが無ければ null', () => {
    expect(pickWsUrlFromEmbeddedData({})).toBeNull();
    expect(pickWsUrlFromEmbeddedData({ site: {} })).toBeNull();
  });
});

describe('pickProgramBeginAt', () => {
  it('ISO 8601 文字列を epoch ms に変換', () => {
    const props = { program: { beginAt: '2024-08-18T12:28:17+09:00' } };
    const ms = pickProgramBeginAt(props);
    expect(ms).toBeTypeOf('number');
    expect(ms).toBeGreaterThan(0);
    expect(new Date(ms).getUTCFullYear()).toBe(2024);
  });

  it('Unix 秒 (< 1e12) を ms に変換', () => {
    const props = { program: { beginTime: 1723951697 } };
    const ms = pickProgramBeginAt(props);
    expect(ms).toBe(1723951697000);
  });

  it('epoch ms (>= 1e12) はそのまま', () => {
    const props = { program: { beginTime: 1723951697000 } };
    expect(pickProgramBeginAt(props)).toBe(1723951697000);
  });

  it('program.openTime にフォールバック', () => {
    const props = { program: { openTime: '2024-08-18T12:00:00+09:00' } };
    expect(pickProgramBeginAt(props)).toBeGreaterThan(0);
  });

  it('program.schedule.begin にフォールバック', () => {
    const props = { program: { schedule: { begin: '2024-08-18T12:00:00+09:00' } } };
    expect(pickProgramBeginAt(props)).toBeGreaterThan(0);
  });

  it('値が無ければ null', () => {
    expect(pickProgramBeginAt({})).toBeNull();
    expect(pickProgramBeginAt({ program: {} })).toBeNull();
    expect(pickProgramBeginAt(null)).toBeNull();
  });
});

describe('pickPlanningEventId', () => {
  it('planningEvent.id（正の整数）を数値文字列で返す', () => {
    expect(pickPlanningEventId({ planningEvent: { id: 472 } })).toBe('472');
    expect(pickPlanningEventId({ planningEvent: { id: '472' } })).toBe('472');
  });
  it('参加していない/不正 id は null', () => {
    expect(pickPlanningEventId({})).toBeNull();
    expect(pickPlanningEventId({ planningEvent: {} })).toBeNull();
    expect(pickPlanningEventId({ planningEvent: { id: 0 } })).toBeNull();
    expect(pickPlanningEventId({ planningEvent: { id: '0' } })).toBeNull();
    expect(pickPlanningEventId({ planningEvent: { id: 'abc' } })).toBeNull();
    expect(pickPlanningEventId(null)).toBeNull();
  });
});

describe('pickIsEventParticipating', () => {
  it('programAudition.isEnabled===true のときだけ true', () => {
    expect(pickIsEventParticipating({ programAudition: { isEnabled: true } })).toBe(true);
    expect(pickIsEventParticipating({ programAudition: { isEnabled: false } })).toBe(false);
    expect(pickIsEventParticipating({ programAudition: {} })).toBe(false);
    expect(pickIsEventParticipating({})).toBe(false);
    expect(pickIsEventParticipating(null)).toBe(false);
  });
});

// v0.1.1557: タイムシフト(終了済み枠)の経過が「開始〜現在」で 26703 時間になっていた不具合の根治。
//   実値は lv342383970(2023-09-18 放送): beginTime=1695034800 / endTime=1695040646 / status="ENDED"。
describe('pickProgramEndAt', () => {
  it('program.endTime(Unix秒) を ms に変換（lv342383970 実値 1695040646）', () => {
    expect(pickProgramEndAt({ program: { endTime: 1695040646 } })).toBe(1695040646000);
  });
  it('ms 値・ISO 文字列もそのまま/変換して返す', () => {
    expect(pickProgramEndAt({ program: { endTime: 1695040646000 } })).toBe(1695040646000);
    expect(pickProgramEndAt({ program: { endTime: '2023-09-18T13:37:26Z' } })).toBe(1695044246000);
  });
  it('endTime が無ければ null', () => {
    expect(pickProgramEndAt({ program: {} })).toBeNull();
    expect(pickProgramEndAt({})).toBeNull();
    expect(pickProgramEndAt(null)).toBeNull();
  });
  it('負値・0・非数値は null', () => {
    expect(pickProgramEndAt({ program: { endTime: -1 } })).toBeNull();
    expect(pickProgramEndAt({ program: { endTime: 0 } })).toBeNull();
    expect(pickProgramEndAt({ program: { endTime: 'abc' } })).toBeNull();
  });
});

describe('pickProgramStatus', () => {
  it('program.status を trim + 大文字で返す（"ENDED"）', () => {
    expect(pickProgramStatus({ program: { status: 'ENDED' } })).toBe('ENDED');
    expect(pickProgramStatus({ program: { status: ' ended ' } })).toBe('ENDED');
  });
  it('無ければ null', () => {
    expect(pickProgramStatus({ program: {} })).toBeNull();
    expect(pickProgramStatus({ program: { status: '' } })).toBeNull();
    expect(pickProgramStatus({ program: { status: 1 } })).toBeNull();
    expect(pickProgramStatus(null)).toBeNull();
  });
});

describe('describeEmbeddedProgramElapsed (v0.1.1557)', () => {
  it('ENDED + begin/end → endTime−beginTime の分（1695034800/1695040646 → 97）', () => {
    expect(
      describeEmbeddedProgramElapsed({ program: { status: 'ENDED', beginTime: 1695034800, endTime: 1695040646 } })
    ).toEqual({ ended: true, elapsedMin: 97 });
  });
  it('ENDED だが endTime 無し → ended:true・elapsedMin:null（「—」に倒す・now−begin の嘘を出さない）', () => {
    expect(describeEmbeddedProgramElapsed({ program: { status: 'ENDED', beginTime: 1695034800 } })).toEqual({
      ended: true,
      elapsedMin: null
    });
  });
  it('ENDED で end<begin → elapsedMin:null', () => {
    expect(
      describeEmbeddedProgramElapsed({ program: { status: 'ENDED', beginTime: 1695040646, endTime: 1695034800 } })
    ).toEqual({ ended: true, elapsedMin: null });
  });
  it('ON_AIR / status 無し → ended:false・elapsedMin:null（呼び出し側は従来どおり now−begin）', () => {
    expect(
      describeEmbeddedProgramElapsed({ program: { status: 'ON_AIR', beginTime: 1695034800, endTime: 1695040646 } })
    ).toEqual({ ended: false, elapsedMin: null });
    expect(describeEmbeddedProgramElapsed({ program: { beginTime: 1695034800, endTime: 1695040646 } })).toEqual({
      ended: false,
      elapsedMin: null
    });
  });
  it('props が null/配列/不正でも落ちない', () => {
    expect(describeEmbeddedProgramElapsed(null)).toEqual({ ended: false, elapsedMin: null });
    expect(describeEmbeddedProgramElapsed(undefined)).toEqual({ ended: false, elapsedMin: null });
    expect(describeEmbeddedProgramElapsed(/** @type {any} */ ([]))).toEqual({ ended: false, elapsedMin: null });
  });
});

describe('pickApiProgramLvForBroadcastId(貢献度ランキング API に渡す番組 ID)', () => {
  const chProps = {
    program: { nicoliveProgramId: 'lv349876543', status: 'ON_AIR' },
    socialGroup: { id: 'ch2646436', type: 'channel', name: 'テストチャンネル' }
  };
  it('lv の放送 ID はそのまま(埋め込みデータを見ない)', () => {
    expect(pickApiProgramLvForBroadcastId(null, 'lv351581496')).toBe('lv351581496');
    expect(pickApiProgramLvForBroadcastId(chProps, ' LV351581496 ')).toBe('lv351581496');
  });
  it('ch の放送 ID は埋め込みデータの番組 ID(lv…)に直す', () => {
    expect(pickApiProgramLvForBroadcastId(chProps, 'ch2646436')).toBe('lv349876543');
    expect(pickApiProgramLvForBroadcastId(chProps, 'CH2646436')).toBe('lv349876543');
  });
  it('nicoliveProgramId が無ければ program.id を使う', () => {
    expect(
      pickApiProgramLvForBroadcastId({ program: { id: 'LV1234' }, socialGroup: { id: 'ch7' } }, 'ch7')
    ).toBe('lv1234');
  });
  it('埋め込みデータのチャンネルが URL の ch と違えば叩かない(SPA で残った別ページのデータ)', () => {
    expect(pickApiProgramLvForBroadcastId(chProps, 'ch999')).toBe('');
    expect(
      pickApiProgramLvForBroadcastId({ program: { nicoliveProgramId: 'lv1' }, socialGroup: { id: 'co123' } }, 'ch7')
    ).toBe('');
    expect(pickApiProgramLvForBroadcastId({ program: { nicoliveProgramId: 'lv1' } }, 'ch7')).toBe('');
  });
  it('番組 ID が lv… でなければ空文字', () => {
    expect(
      pickApiProgramLvForBroadcastId({ program: { nicoliveProgramId: 'ch7' }, socialGroup: { id: 'ch7' } }, 'ch7')
    ).toBe('');
    expect(
      pickApiProgramLvForBroadcastId({ program: { nicoliveProgramId: 'lv1x' }, socialGroup: { id: 'ch7' } }, 'ch7')
    ).toBe('');
    expect(pickApiProgramLvForBroadcastId({ program: {}, socialGroup: { id: 'ch7' } }, 'ch7')).toBe('');
  });
  it('ch で埋め込みデータが無い・放送 ID が不正なら空文字', () => {
    expect(pickApiProgramLvForBroadcastId(null, 'ch7')).toBe('');
    expect(pickApiProgramLvForBroadcastId(chProps, '')).toBe('');
    expect(pickApiProgramLvForBroadcastId(chProps, 'co123')).toBe('');
    expect(pickApiProgramLvForBroadcastId(chProps, null)).toBe('');
  });
  it('watch/ch… のページの #embedded-data から読んだ props でも直せる', () => {
    document.body.innerHTML = `<script id="embedded-data" data-props='${JSON.stringify(chProps)}'></script>`;
    expect(pickApiProgramLvForBroadcastId(extractEmbeddedDataProps(document), 'ch2646436')).toBe('lv349876543');
    document.body.innerHTML = '';
  });
});

describe('embeddedPropsAreForOtherProgram: 残っている前の番組の埋め込みデータを見分ける', () => {
  const props = { program: { nicoliveProgramId: 'lv100', beginTime: 1700000000 }, socialGroup: { id: 'ch7' } };
  it('番組 ID が食い違うときだけ別の番組とみなす', () => {
    expect(embeddedPropsAreForOtherProgram(props, 'lv200')).toBe(true);
    expect(embeddedPropsAreForOtherProgram(props, 'LV100')).toBe(false);
  });
  it('チャンネル放送はチャンネルの ID で比べる', () => {
    expect(embeddedPropsAreForOtherProgram(props, 'ch7')).toBe(false);
    expect(embeddedPropsAreForOtherProgram(props, 'ch8')).toBe(true);
  });
  it('ID が書かれていない・放送 ID が無いときは判断しない', () => {
    expect(embeddedPropsAreForOtherProgram({ program: {} }, 'lv200')).toBe(false);
    expect(embeddedPropsAreForOtherProgram(null, 'lv200')).toBe(false);
    expect(embeddedPropsAreForOtherProgram(props, '')).toBe(false);
  });
});
