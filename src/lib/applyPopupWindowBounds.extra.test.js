import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isPopupWindowAtBounds, applyPopupWindowBounds } from './applyPopupWindowBounds.js';

function createWindowsApi({ after = undefined, getImpl = null, updateImpl = null } = {}) {
  const update = updateImpl ? vi.fn(updateImpl) : vi.fn(async () => ({}));
  const get = getImpl ? vi.fn(getImpl) : vi.fn(async () => after);
  return { update, get };
}

describe('isPopupWindowAtBounds', () => {
  it('width と height が両方とも数値で厳密に一致するときだけ true', () => {
    expect(isPopupWindowAtBounds({ width: 800, height: 600 }, { width: 800, height: 600 })).toBe(true);
    expect(isPopupWindowAtBounds({ width: 1, height: 1 }, { width: 1, height: 1 })).toBe(true);
    expect(isPopupWindowAtBounds({ width: 0, height: 0 }, { width: 0, height: 0 })).toBe(true);
  });

  it('win が null / undefined のとき false', () => {
    expect(isPopupWindowAtBounds(null, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds(undefined, { width: 800, height: 600 })).toBe(false);
  });

  it('片方だけ違うとき false', () => {
    expect(isPopupWindowAtBounds({ width: 801, height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: 601 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 799, height: 599 }, { width: 800, height: 600 })).toBe(false);
  });

  it('文字列の数値は false（厳密一致・型チェック）', () => {
    expect(isPopupWindowAtBounds({ width: '800', height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: '600' }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: '800', height: '600' }, { width: '800', height: '600' })).toBe(false);
  });

  it('bounds が null / undefined のとき false', () => {
    expect(isPopupWindowAtBounds({ width: 800, height: 600 }, null)).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: 600 }, undefined)).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: 600 }, {})).toBe(false);
  });

  it('空文字・全角文字・絵文字は数値ではないので false', () => {
    expect(isPopupWindowAtBounds({ width: '', height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: '８００', height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: '６００' }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: '🙂', height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: '🙂🙂' }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: 600 }, { width: '８００', height: 600 })).toBe(false);
  });

  it('欠けたプロパティ・null 値は false', () => {
    expect(isPopupWindowAtBounds({}, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: null, height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: undefined }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: true, height: 600 }, { width: 800, height: 600 })).toBe(false);
  });

  it('境界値・負数・小数・巨大な値', () => {
    expect(isPopupWindowAtBounds({ width: -1, height: -1 }, { width: -1, height: -1 })).toBe(true);
    expect(isPopupWindowAtBounds({ width: 800.5, height: 600.25 }, { width: 800.5, height: 600.25 })).toBe(true);
    expect(isPopupWindowAtBounds({ width: 800.5, height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(
      isPopupWindowAtBounds(
        { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER },
        { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER },
      ),
    ).toBe(true);
    expect(
      isPopupWindowAtBounds(
        { width: Number.MAX_SAFE_INTEGER, height: 600 },
        { width: Number.MAX_SAFE_INTEGER - 1, height: 600 },
      ),
    ).toBe(false);
    expect(isPopupWindowAtBounds({ width: 1e21, height: 1e21 }, { width: 1e21, height: 1e21 })).toBe(true);
  });

  it('NaN は両方 NaN でも一致しないため false、Infinity は両方同じなら true', () => {
    expect(isPopupWindowAtBounds({ width: NaN, height: 600 }, { width: NaN, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: 800, height: NaN }, { width: 800, height: NaN })).toBe(false);
    expect(isPopupWindowAtBounds({ width: Infinity, height: Infinity }, { width: Infinity, height: Infinity })).toBe(true);
    expect(isPopupWindowAtBounds({ width: Infinity, height: 600 }, { width: 800, height: 600 })).toBe(false);
    expect(isPopupWindowAtBounds({ width: -0, height: 0 }, { width: 0, height: 0 })).toBe(true);
  });

  it('余分なプロパティは無視される', () => {
    expect(
      isPopupWindowAtBounds(
        { width: 800, height: 600, id: 'sample-id-001', label: 'テスト用🙂' },
        { width: 800, height: 600 },
      ),
    ).toBe(true);
  });
});

describe('applyPopupWindowBounds', () => {
  let windowsApi;

  beforeEach(() => {
    windowsApi = createWindowsApi({ after: { width: 800, height: 600 } });
  });

  it('最初に update(windowId, { height, width }) を1回呼び、幅が一致すればそれで終わる', async () => {
    await applyPopupWindowBounds(windowsApi, 42, { width: 800, height: 600 });

    expect(windowsApi.update).toHaveBeenCalledTimes(1);
    expect(windowsApi.update).toHaveBeenCalledWith(42, { height: 600, width: 800 });
    expect(windowsApi.get).toHaveBeenCalledTimes(1);
    expect(windowsApi.get).toHaveBeenCalledWith(42);
  });

  it('読み直した width が違うときだけ、もう1回同じ引数で update する', async () => {
    const api = createWindowsApi({ after: { width: 1024, height: 600 } });

    await applyPopupWindowBounds(api, 7, { width: 800, height: 600 });

    expect(api.update).toHaveBeenCalledTimes(2);
    expect(api.update).toHaveBeenNthCalledWith(1, 7, { height: 600, width: 800 });
    expect(api.update).toHaveBeenNthCalledWith(2, 7, { height: 600, width: 800 });
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('height だけ違うときは update は1回だけ', async () => {
    const api = createWindowsApi({ after: { width: 800, height: 480 } });

    await expect(applyPopupWindowBounds(api, 7, { width: 800, height: 600 })).resolves.toBeUndefined();
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it('height も width も違うときは width 違いにより2回目が呼ばれる', async () => {
    const api = createWindowsApi({ after: { width: 640, height: 480 } });

    await applyPopupWindowBounds(api, 7, { width: 800, height: 600 });

    expect(api.update).toHaveBeenCalledTimes(2);
  });

  it('get が undefined / null を返すときは update は1回だけで Promise は解決する', async () => {
    const apiUndefined = createWindowsApi({ after: undefined });
    await expect(applyPopupWindowBounds(apiUndefined, 1, { width: 800, height: 600 })).resolves.toBeUndefined();
    expect(apiUndefined.update).toHaveBeenCalledTimes(1);

    const apiNull = createWindowsApi({ getImpl: async () => null });
    await expect(applyPopupWindowBounds(apiNull, 1, { width: 800, height: 600 })).resolves.toBeUndefined();
    expect(apiNull.update).toHaveBeenCalledTimes(1);
  });

  it('読み直した width が数値でないときは update は1回だけで Promise は解決する', async () => {
    for (const badWidth of ['800', '８００', '', '🙂', null, undefined, true, {}, []]) {
      const api = createWindowsApi({ after: { width: badWidth, height: 600 } });
      await expect(applyPopupWindowBounds(api, 3, { width: 800, height: 600 })).resolves.toBeUndefined();
      expect(api.update).toHaveBeenCalledTimes(1);
    }
  });

  it('get が reject しても update は1回だけで Promise は解決する', async () => {
    const api = createWindowsApi({ getImpl: async () => { throw new Error('sample get failure'); } });

    await expect(applyPopupWindowBounds(api, 9, { width: 800, height: 600 })).resolves.toBeUndefined();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('最初の update が reject したら Promise も reject され、get は呼ばれない', async () => {
    const err = new Error('sample update failure');
    const api = createWindowsApi({ updateImpl: async () => { throw err; } });

    await expect(applyPopupWindowBounds(api, 9, { width: 800, height: 600 })).rejects.toBe(err);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.get).not.toHaveBeenCalled();
  });

  it('2回目の update が reject しても、読み直し側の try 内なので Promise は解決する', async () => {
    let calls = 0;
    const api = createWindowsApi({
      after: { width: 1024, height: 600 },
      updateImpl: async () => {
        calls += 1;
        if (calls === 2) throw new Error('sample second update failure');
        return {};
      },
    });

    await expect(applyPopupWindowBounds(api, 5, { width: 800, height: 600 })).resolves.toBeUndefined();
    expect(api.update).toHaveBeenCalledTimes(2);
  });

  it('境界値・巨大な値・0・負数・小数をそのまま update に渡す', async () => {
    const cases = [
      { width: 0, height: 0 },
      { width: -1, height: -1 },
      { width: 800.5, height: 600.25 },
      { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER },
      { width: 1e21, height: 1e21 },
    ];
    for (const bounds of cases) {
      const api = createWindowsApi({ after: { width: bounds.width, height: bounds.height } });
      await applyPopupWindowBounds(api, 11, bounds);
      expect(api.update).toHaveBeenCalledTimes(1);
      expect(api.update).toHaveBeenCalledWith(11, { height: bounds.height, width: bounds.width });
    }
  });

  it('windowId は 0・負数・巨大な値でもそのまま渡される', async () => {
    for (const id of [0, -1, Number.MAX_SAFE_INTEGER]) {
      const api = createWindowsApi({ after: { width: 800, height: 600 } });
      await applyPopupWindowBounds(api, id, { width: 800, height: 600 });
      expect(api.update).toHaveBeenCalledWith(id, { height: 600, width: 800 });
      expect(api.get).toHaveBeenCalledWith(id);
    }
  });

  it('bounds の width が NaN のとき、数値の読み直し結果とは異なるため2回目が呼ばれる', async () => {
    const api = createWindowsApi({ after: { width: 800, height: 600 } });

    await applyPopupWindowBounds(api, 2, { width: NaN, height: 600 });

    expect(api.update).toHaveBeenCalledTimes(2);
    expect(api.update).toHaveBeenNthCalledWith(1, 2, { height: 600, width: NaN });
    expect(api.update).toHaveBeenNthCalledWith(2, 2, { height: 600, width: NaN });
  });

  it('bounds が null / undefined のときは update せず reject する', async () => {
    const apiNull = createWindowsApi({ after: { width: 800, height: 600 } });
    await expect(applyPopupWindowBounds(apiNull, 1, null)).rejects.toThrow(TypeError);
    expect(apiNull.update).not.toHaveBeenCalled();

    const apiUndefined = createWindowsApi({ after: { width: 800, height: 600 } });
    await expect(applyPopupWindowBounds(apiUndefined, 1, undefined)).rejects.toThrow(TypeError);
    expect(apiUndefined.update).not.toHaveBeenCalled();
  });

  it('bounds の width が空文字・全角・絵文字でも、値はそのまま update に渡される', async () => {
    for (const badWidth of ['', '８００', '🙂']) {
      const api = createWindowsApi({ after: { width: badWidth, height: 600 } });
      await applyPopupWindowBounds(api, 4, { width: badWidth, height: 600 });
      expect(api.update).toHaveBeenCalledTimes(1);
      expect(api.update).toHaveBeenCalledWith(4, { height: 600, width: badWidth });
    }
  });

  it('読み直した width が文字列のときは、bounds が同じ文字列でも2回目は呼ばれない', async () => {
    const api = createWindowsApi({ after: { width: '800', height: 600 } });

    await applyPopupWindowBounds(api, 4, { width: '800', height: 600 });

    expect(api.update).toHaveBeenCalledTimes(1);
  });
});