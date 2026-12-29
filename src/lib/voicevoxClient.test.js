import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VOICEVOX_BASE_URL,
  buildMergedVoiceText,
  buildVoiceReadingText,
  classifyVoicevoxAliveFailure,
  defaultVoicevoxAliveTimeoutMs,
  initializeVoicevoxSpeaker,
  isVoicevoxAlive,
  proxyTextResponse,
  probeVoicevoxAlive,
  isWhisperStyleName,
  listVoicevoxStyleIds,
  listVoicevoxStyles,
  probeVoicevoxGpuCapable,
  probeVoicevoxStreaming,
  synthesizeVoice,
  warmupVoicevoxQuery
} from './voicevoxClient.js';

/** 同じ文字の連打は読み上げで縮めるので、長さを試すときは違う文字を並べる。 */
const kana = (n) => Array.from({ length: n }, (_, i) => 'あいうえおかきくけこ'[i % 10]).join('');

afterEach(() => {
  vi.useRealTimers();
});

describe('isVoicevoxAlive', () => {
  it('GET /version が成功すれば true', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    await expect(isVoicevoxAlive({ fetchFn })).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledWith(
      `${VOICEVOX_BASE_URL}/version`,
      expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) })
    );
  });

  it('通信失敗は false', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(isVoicevoxAlive({ fetchFn })).resolves.toBe(false);
  });

  it('タイムアウト時は false', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(() => new Promise(() => {}));
    const pending = isVoicevoxAlive({ fetchFn, timeoutMs: 10 });
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBe(false);
  });
});

/*
 * ★v0.1.1326: ユーザー実機で VOICEVOX 0.25.2 が【起動しているのに】
 *   「VOICEVOXが見つかりません」と表示され、読み上げが ON にならなかった。
 *   ユーザーの言葉「たちあがってるけどね」。理由を区別しないと次の一手が決まらない。
 */
describe('classifyVoicevoxAliveFailure', () => {
  it('タイムアウトは timeout(起動しているが応答が無い)', () => {
    expect(classifyVoicevoxAliveFailure({ error: new Error('voicevox_timeout') })).toBe('timeout');
  });

  it('AbortError も timeout に寄せる(待ちきれず打ち切った)', () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    expect(classifyVoicevoxAliveFailure({ error: err })).toBe('timeout');
  });

  it('接続できない例外は refused(そもそも居ない)', () => {
    expect(classifyVoicevoxAliveFailure({ error: new TypeError('Failed to fetch') })).toBe('refused');
  });

  it('応答したが ok:false は http-error(起動しているがエラー)', () => {
    expect(classifyVoicevoxAliveFailure({ response: { ok: false } })).toBe('http-error');
  });

  it('fetchFn が無いときは no-fetch', () => {
    expect(classifyVoicevoxAliveFailure({ hasFetch: false })).toBe('no-fetch');
  });

  it('成功時は空文字(失敗していない)', () => {
    expect(classifyVoicevoxAliveFailure({ response: { ok: true } })).toBe('');
    expect(classifyVoicevoxAliveFailure({})).toBe('');
  });

  it('壊れた入力でも例外を投げない', () => {
    expect(() => classifyVoicevoxAliveFailure(/** @type {any} */ (null))).not.toThrow();
    expect(() => classifyVoicevoxAliveFailure(/** @type {any} */ (undefined))).not.toThrow();
  });
});

describe('probeVoicevoxAlive', () => {
  it('成功なら ok:true・reason は空', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    await expect(probeVoicevoxAlive({ fetchFn })).resolves.toEqual({ ok: true, reason: '' });
  });

  it('★タイムアウトは reason=timeout(「見つかりません」と言わせないための根拠)', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(() => new Promise(() => {}));
    const pending = probeVoicevoxAlive({ fetchFn, timeoutMs: 10 });
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual({ ok: false, reason: 'timeout' });
  });

  it('接続失敗は reason=refused', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(probeVoicevoxAlive({ fetchFn })).resolves.toEqual({ ok: false, reason: 'refused' });
  });

  it('ok:false は reason=http-error', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: false });
    await expect(probeVoicevoxAlive({ fetchFn })).resolves.toEqual({ ok: false, reason: 'http-error' });
  });
});

describe('defaultVoicevoxAliveTimeoutMs', () => {
  it('プロキシ経由(content script)は長め 5000ms', () => {
    // 会場モード(SW プロキシ経由)は MV3 SW コールド起床で遅いので長め。
    expect(defaultVoicevoxAliveTimeoutMs(true)).toBe(5000);
  });
  it('直接 fetch(拡張ページ)は従来どおり 1500ms', () => {
    expect(defaultVoicevoxAliveTimeoutMs(false)).toBe(1500);
  });
});

describe('listVoicevoxStyleIds', () => {
  it('speaker.styles の id を順序維持で重複なく返す', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { styles: [{ id: 3 }, { id: 1 }] },
        { styles: [{ id: 1 }, { id: 8 }] }
      ]
    });
    await expect(listVoicevoxStyleIds({ fetchFn })).resolves.toEqual([3, 1, 8]);
  });

  it('不正レスポンスや失敗は空配列', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: false });
    await expect(listVoicevoxStyleIds({ fetchFn })).resolves.toEqual([]);
  });

  it('ささやき/ウィスパー系スタイルは除外する(ユーザー方針)', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { styles: [{ id: 0, name: 'ノーマル' }, { id: 3, name: 'ささやき' }] },
        { styles: [{ id: 5, name: 'ウィスパー' }, { id: 8, name: 'あまあま' }] }
      ]
    });
    // ささやき(3)とウィスパー(5)は除外され、ノーマル(0)とあまあま(8)だけ残る
    await expect(listVoicevoxStyleIds({ fetchFn })).resolves.toEqual([0, 8]);
  });
});

describe('isWhisperStyleName', () => {
  it('ささやき/囁き/ウィスパー/whisper を含む名前は true', () => {
    expect(isWhisperStyleName('ささやき')).toBe(true);
    expect(isWhisperStyleName('囁き')).toBe(true);
    expect(isWhisperStyleName('ウィスパー')).toBe(true);
    expect(isWhisperStyleName('Whisper')).toBe(true);
  });
  it('通常スタイル名は false', () => {
    expect(isWhisperStyleName('ノーマル')).toBe(false);
    expect(isWhisperStyleName('あまあま')).toBe(false);
    expect(isWhisperStyleName('')).toBe(false);
    expect(isWhisperStyleName(null)).toBe(false);
  });
});

describe('VOICEVOX がヘッダーだけ返して本文が止まったとき', () => {
  const fetchFn = async () => ({ ok: true, json: () => new Promise(() => {}) });
  it('audio_query の本文も時間内に打ち切って失敗の段階を伝える', async () => {
    vi.useFakeTimers();
    const onFailure = vi.fn();
    const pending = synthesizeVoice('本文', { styleId: 3 }, { fetchFn, audioQueryTimeoutMs: 50, onFailure });
    await vi.advanceTimersByTimeAsync(50);
    expect(onFailure).toHaveBeenCalledWith({ stage: 'query', error: expect.objectContaining({ message: expect.stringContaining('timeout') }) });
    await expect(pending).resolves.toBeNull();
  });

  for (const [name, read, fallback] of /** @type {const} */ ([
    ['話者一覧', listVoicevoxStyleIds, []],
    ['ストリーミング対応', probeVoicevoxStreaming, false],
    ['GPU 対応', probeVoicevoxGpuCapable, null],
  ])) {
    it(`${name}の本文が止まっても待ち続けない`, async () => {
      vi.useFakeTimers();
      const result = vi.fn();
      void read({ fetchFn, timeoutMs: 50 }).then(result);
      await vi.advanceTimersByTimeAsync(50);
      expect(result).toHaveBeenCalledWith(fallback);
    });
  }
});

describe('synthesizeVoice', () => {
  it('audio_query と synthesis を順に呼び offset を加算する', async () => {
    const wav = new Uint8Array([1, 2, 3]).buffer;
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pitchScale: 0.1, speedScale: 1, intonationScale: 1 })
      })
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: async () => wav
      });

    await expect(
      synthesizeVoice(
        'こんにちは',
        { styleId: 8, pitchOffset: -0.03, speedOffset: 0.1 },
        { fetchFn }
      )
    ).resolves.toBe(wav);

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[0][0]).toBe(
      `${VOICEVOX_BASE_URL}/audio_query?text=%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF&speaker=8`
    );
    const synthesisInit = fetchFn.mock.calls[1][1];
    expect(fetchFn.mock.calls[1][0]).toBe(
      `${VOICEVOX_BASE_URL}/synthesis?speaker=8`
    );
    expect(JSON.parse(synthesisInit.body)).toMatchObject({
      pitchScale: 0.07,
      speedScale: 1.1,
      intonationScale: 1
    });
  });

  it('v0.1.1063: 出力は16kHzモノラル固定(合成30%高速化の実測に基づく)', async () => {
    const wav = new Uint8Array([1]).buffer;
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pitchScale: 0, speedScale: 1, outputSamplingRate: 24000, outputStereo: true })
      })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => wav });
    await synthesizeVoice('本文', { styleId: 3 }, { fetchFn });
    const body = JSON.parse(fetchFn.mock.calls[1][1].body);
    expect(body.outputSamplingRate).toBe(16000);
    expect(body.outputStereo).toBe(false);
  });

  it('audio_query 失敗時は synthesis を呼ばず null', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: false });
    await expect(
      synthesizeVoice('本文', { styleId: 3 }, { fetchFn })
    ).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('synthesis 失敗時は null', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pitchScale: 0, speedScale: 1 })
      })
      .mockRejectedValueOnce(new Error('failed'));
    await expect(
      synthesizeVoice('本文', { styleId: 3 }, { fetchFn })
    ).resolves.toBeNull();
  });

  it('audio_query のタイムアウト時は null', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(() => new Promise(() => {}));
    const pending = synthesizeVoice(
      '本文',
      { styleId: 3 },
      { fetchFn, audioQueryTimeoutMs: 10 }
    );
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
  });

  it('audio_query の時間切れは stage:query で知らせる(2026-10-26・以前は synth と区別できなかった)', async () => {
    vi.useFakeTimers();
    const onFailure = vi.fn();
    const fetchFn = vi.fn(() => new Promise(() => {}));
    const pending = synthesizeVoice('本文', { styleId: 3 }, { fetchFn, audioQueryTimeoutMs: 10, onFailure });
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
    expect(onFailure.mock.calls[0][0].stage).toBe('query');
  });

  it('synthesis の時間切れは stage:synth で知らせる', async () => {
    vi.useFakeTimers();
    const onFailure = vi.fn();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pitchScale: 0, speedScale: 1 }) })
      .mockImplementationOnce(() => new Promise(() => {}));
    const pending = synthesizeVoice('本文', { styleId: 3 }, { fetchFn, synthesisTimeoutMs: 10, onFailure });
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
    expect(onFailure.mock.calls[0][0].stage).toBe('synth');
  });

  it('warmupVoicevoxQuery は「あ」で audio_query を1回だけ投げる(結果は捨てる)', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true }));
    await expect(warmupVoicevoxQuery(8, { fetchFn })).resolves.toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const url = String(fetchFn.mock.calls[0][0]);
    expect(url).toContain('/audio_query?');
    expect(url).toContain('speaker=8');
    await expect(warmupVoicevoxQuery(-1, { fetchFn })).resolves.toBe(false);
    await expect(warmupVoicevoxQuery(3, { fetchFn: async () => { throw new Error('down'); } })).resolves.toBe(false);
  });

  it('synthesis のタイムアウト時も null', async () => {
    vi.useFakeTimers();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pitchScale: 0, speedScale: 1 })
      })
      .mockImplementationOnce(() => new Promise(() => {}));
    const pending = synthesizeVoice(
      '本文',
      { styleId: 3 },
      { fetchFn, synthesisTimeoutMs: 10 }
    );
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  // ★v0.1.1004: synthesis は 200 OK だが body 読み取り(arrayBuffer)が永遠 pending=
  //   読み上げが await_prefetch 固着する真因。body 読み取りもタイムアウトして null にする。
  it('synthesis は OK でも arrayBuffer() が永遠 pending ならタイムアウトで null(固着の根治)', async () => {
    vi.useFakeTimers();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pitchScale: 0, speedScale: 1 })
      })
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: () => new Promise(() => {}) // 永遠に解決しない body 読み取り
      });
    const pending = synthesizeVoice(
      '本文',
      { styleId: 3 },
      { fetchFn, synthesisTimeoutMs: 10 }
    );
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('空本文は fetch せず null', async () => {
    const fetchFn = vi.fn();
    await expect(
      synthesizeVoice('   ', { styleId: 3 }, { fetchFn })
    ).resolves.toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('buildVoiceReadingText', () => {
  it('名前と本文を読点でつなぐ', () => {
    expect(buildVoiceReadingText({ name: 'りすなー', text: 'こんにちは' })).toBe(
      'りすなー、こんにちは'
    );
  });

  it('URLをURL省略へ置換する', () => {
    expect(
      buildVoiceReadingText({
        name: '',
        text: '詳細 https://example.com/path?q=1 を見て'
      })
    ).toBe('詳細 URL省略 を見て');
  });

  it('本文を最大60文字へ切り詰める', () => {
    const result = buildVoiceReadingText({ name: '', text: kana(80) });
    expect(Array.from(result)).toHaveLength(60);
  });

  it('最大文字数を省略すると従来どおり本文を60文字にする', () => {
    expect(
      buildVoiceReadingText({
        name: 'りすなー',
        text: kana(61)
      })
    ).toBe(`りすなー、${kana(60)}`);
  });

  it('最大文字数40では本文を40文字にする', () => {
    const result = buildVoiceReadingText(
      { name: '', text: kana(60) },
      { maxChars: 40 }
    );
    expect(result).toBe(kana(40));
  });

  it('不正な最大文字数は60へ戻す', () => {
    expect(
      buildVoiceReadingText(
        { name: '', text: kana(70) },
        { maxChars: 'invalid' }
      )
    ).toBe(kana(60));
    expect(
      buildVoiceReadingText(
        { name: '', text: kana(70) },
        { maxChars: -1 }
      )
    ).toBe(kana(60));
  });

  it('名前は本文の最大文字数に含めない', () => {
    expect(
      buildVoiceReadingText(
        { name: `${kana(80)}さん`, text: kana(50) },
        { maxChars: 40 }
      )
    ).toBe(`${kana(80)}さん、${kana(40)}`);
  });

  it('v0.1.1813: 名前も本文と同じく整える(www・絵文字だけの名前)', () => {
    expect(buildVoiceReadingText({ name: 'たろうｗｗｗ', text: 'こんにちは' })).toBe('たろうわらわら、こんにちは');
    expect(buildVoiceReadingText({ name: '🌸🌸', text: 'こんにちは' })).toBe('こんにちは');
  });

  it('空本文は名前があっても空文字', () => {
    expect(buildVoiceReadingText({ name: 'りすなー', text: '  ' })).toBe('');
  });

  it('左の腕が ヽ の顔文字だけのコメントは名前も読まない(前: 「たろう、ヽ」を読みに回していた)', () => {
    expect(buildVoiceReadingText({ name: 'たろう', text: 'ヽ(・∀・)ﾉ' })).toBe('');
  });

  it('ほかの腕(و・ʅ ʃ・m9・ε≡≡ヘ)の顔文字だけのコメントも読まず、本文つきは本文だけ読む(前: 「たろう、و」「たろう、m9」)', () => {
    for (const text of ['٩(ˊᗜˋ*)و', 'ʅ(´-ω-`)ʃ', 'm9(^Д^)', 'ε≡≡ﾍ( ´Д`)ﾉ']) {
      expect(buildVoiceReadingText({ name: 'たろう', text })).toBe('');
    }
    expect(buildVoiceReadingText({ name: 'たろう', text: 'はい論破 m9(^Д^)' })).toBe('たろう、はい論破');
    expect(buildVoiceReadingText({ name: '', text: 'にげろε≡≡ﾍ( ´Д`)ﾉ' })).toBe('にげろ');
    expect(buildVoiceReadingText({ name: '', text: '3m先のm9a' })).toBe('3m先のm9a');
  });

  it('٩(๑❛ᴗ❛๑)۶・ε=ε= の顔文字だけのコメントも読まず、本文つきは本文だけ読む(前: 「たろう、٩(๑ ᴗ ๑)۶」「たろう、ε=ε=」)', () => {
    for (const text of ['٩(๑❛ᴗ❛๑)۶', 'ε=ε=', 'ε=ε=┏(・_・)┛', '(っ´ω`c)', 'OTL']) {
      expect(buildVoiceReadingText({ name: 'たろう', text })).toBe('');
    }
    expect(buildVoiceReadingText({ name: 'たろう', text: 'できた٩(๑❛ᴗ❛๑)۶' })).toBe('たろう、できた');
    expect(buildVoiceReadingText({ name: '', text: 'にげろε=ε=' })).toBe('にげろ');
    expect(buildVoiceReadingText({ name: '', text: '1=1です' })).toBe('1=1です');
  });
});

describe('buildMergedVoiceText', () => {
  it('複数件なら残り件数を末尾へ付ける', () => {
    expect(
      buildMergedVoiceText({
        name: '',
        body: '8888',
        count: 4
      })
    ).toBe('パチパチ、ほか3件'); // 2026-10-28: 拍手の 8 は「パチパチ」と読む
  });

  it('1件なら残り件数を付けない', () => {
    expect(
      buildMergedVoiceText({
        name: 'りすなー',
        body: 'こんにちは',
        count: 1
      })
    ).toBe('りすなー、こんにちは');
  });

  it('本文を40文字に切り詰めた後で残り件数を付ける', () => {
    expect(
      buildMergedVoiceText(
        {
          name: 'りすなー',
          body: kana(50),
          count: 3
        },
        { maxChars: 40 }
      )
    ).toBe(`りすなー、${kana(40)}、ほか2件`);
  });
});

describe('proxyTextResponse(Background 経由の応答)', () => {
  it('204(中身なし)でも例外にならず ok の Response になる', () => {
    const r = proxyTextResponse({ text: '', status: 204 });
    expect(r.ok).toBe(true);
    expect(r.status).toBe(204);
  });
  it('本文つきの 200 はそのまま読める', async () => {
    const r = proxyTextResponse({ text: '{"a":1}', status: 200 });
    expect(await r.text()).toBe('{"a":1}');
  });
  it('状態が壊れていたら 502(失敗扱い)', () => {
    expect(proxyTextResponse({ text: 'x', status: 0 }).ok).toBe(false);
  });
  it('content script から initialize_speaker(204)を頼んでも打ち切りを待たずに true', async () => {
    const sendMessage = vi.fn((_msg, cb) => cb({ text: '', status: 204, ok: true }));
    vi.stubGlobal('chrome', { runtime: { sendMessage, lastError: undefined } });
    try {
      expect(await initializeVoicevoxSpeaker(8, { timeoutMs: 1000 })).toBe(true);
      expect(sendMessage.mock.calls[0][0].url).toContain('/initialize_speaker?speaker=8');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('probeVoicevoxGpuCapable', () => {
  const ok = (body) => async () => ({ ok: true, json: async () => body });
  it('cuda か dml が true なら true(使えるだけ・今の状態ではない)', async () => {
    expect(await probeVoicevoxGpuCapable({ fetchFn: ok({ cpu: true, cuda: false, dml: true }) })).toBe(true);
    expect(await probeVoicevoxGpuCapable({ fetchFn: ok({ cpu: true, cuda: true, dml: false }) })).toBe(true);
  });
  it('どちらも無ければ false', async () => {
    expect(await probeVoicevoxGpuCapable({ fetchFn: ok({ cpu: true, cuda: false, dml: false }) })).toBe(false);
  });
  it('読めない・失敗・形が違うときは null(案内を出さない)', async () => {
    expect(await probeVoicevoxGpuCapable({ fetchFn: async () => ({ ok: false, status: 404 }) })).toBe(null);
    expect(await probeVoicevoxGpuCapable({ fetchFn: async () => { throw new Error('down'); } })).toBe(null);
    expect(await probeVoicevoxGpuCapable({ fetchFn: ok(null) })).toBe(null);
  });
  it('/supported_devices を GET で読む', async () => {
    const fetchFn = vi.fn(ok({ cpu: true, dml: true }));
    await probeVoicevoxGpuCapable({ fetchFn, baseUrl: 'http://x:1/' });
    expect(fetchFn.mock.calls[0][0]).toBe('http://x:1/supported_devices');
    expect(fetchFn.mock.calls[0][1]?.method).toBe('GET');
  });
});

it('選択用の話者名は取得した名前とスタイル名を保ち、壊れた行とささやきを除く', async () => {
  const fetchFn = vi.fn().mockResolvedValue({ ok: true, json: async () => [
    null, { name: '試験話者', styles: [null, { id: -1, name: '不正' }, { id: 7, name: '通常' }, { id: 8, name: 'ささやき' }] },
    { name: '別話者', styles: [{ id: 7, name: '重複' }, { id: 9, name: '通常' }] }
  ] });
  expect(await listVoicevoxStyles({ fetchFn })).toEqual([
    { id: 7, name: '試験話者（通常）' }, { id: 9, name: '別話者（通常）' }
  ]);
});
