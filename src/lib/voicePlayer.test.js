import { resolveVoiceForUser } from './voiceAssignment.js';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VoicePlayer, VOICE_ALIVE_RETRY_BACKOFF_MS } from './voicePlayer.js';
import { applyStoredMoodPrefs, KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from './moodPrefs.js';
import { StreamedVoice } from './voiceStream.js';

describe('VoicePlayer', () => {
  let mockStorage;
  let mockAudio;
  let player;

  beforeEach(() => {
    mockStorage = {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue()
    };
    mockAudio = {
      play: vi.fn().mockResolvedValue(),
      pause: vi.fn(),
      addEventListener: vi.fn((event, cb) => {
        if (event === 'ended') {
          // auto trigger ended immediately for testing
          setTimeout(cb, 0);
        }
      }),
      removeEventListener: vi.fn()
    };
    
    player = new VoicePlayer({
      storage: mockStorage,
      isObsMode: () => false,
      audioConstructor: function() { return mockAudio; },
      createObjectURL: vi.fn().mockReturnValue('blob:test'),
      revokeObjectURL: vi.fn(),
      fetchVoicevoxAlive: vi.fn().mockResolvedValue(true),
      fetchVoiceStyleIds: vi.fn().mockResolvedValue([1, 2, 3]),
      fetchSynthesizeVoice: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
      resolveVoice: vi.fn().mockReturnValue({ speaker: 1, speedOffset: 0 })
    });
  });

  /*
   * ★v0.1.1326: ユーザー実機「読み上げONボタンおしてもONにならない」の根治。
   *   従来は生存確認に失敗すると disable({persist:true}) で【OFFをstorageに保存】し、
   *   ユーザーの「ONにしたい」意思を消していた。VOICEVOX は起動しているのに
   *   プロキシ(MV3 SW)のコールド起床が間に合わず失敗する経路があるため、
   *   失敗のたびに設定が OFF に書き換わっていた。
   */
  describe('enable() 失敗時のふるまい', () => {
    it('★失敗しても OFF を storage に永続保存しない(ユーザーの意思を消さない)', async () => {
      const p = new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return mockAudio; },
        createObjectURL: vi.fn(),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(false),
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([]),
        fetchSynthesizeVoice: vi.fn(),
        resolveVoice: vi.fn()
      });
      mockStorage.set.mockClear();
      await p.enable();
      expect(p.enabled).toBe(false);
      expect(p.readingWanted).toBe(true);
      expect(p.toggleBusy).toBe(false);
      // ON の意思は残す。OFF は書かない(エンジンが居ないだけでボタンを戻さない)。
      const wroteFalse = mockStorage.set.mock.calls.some(
        (c) => c[0] && c[0][p.VOICE_READING_ENABLED_KEY] === false
      );
      expect(wroteFalse).toBe(false);
      expect(mockStorage.set).toHaveBeenCalledWith({ [p.VOICE_READING_ENABLED_KEY]: true });
    });

    it('★失敗後もボタンが押せる状態に戻る(toggleBusy が解除される)', async () => {
      const p = new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return mockAudio; },
        createObjectURL: vi.fn(),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(false),
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([]),
        fetchSynthesizeVoice: vi.fn(),
        resolveVoice: vi.fn()
      });
      await p.enable();
      expect(p.toggleBusy).toBe(false);
    });

    it('★失敗理由を onLoadingState の第2引数で渡す(timeout を「見つかりません」と言わせない)', async () => {
      const onLoadingState = vi.fn();
      const p = new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return mockAudio; },
        createObjectURL: vi.fn(),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(false),
        probeVoicevoxAlive: vi.fn().mockResolvedValue({ ok: false, reason: 'timeout' }),
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([]),
        fetchSynthesizeVoice: vi.fn(),
        resolveVoice: vi.fn(),
        onLoadingState
      });
      await p.enable();
      expect(onLoadingState).toHaveBeenCalledWith('notfound', 'timeout');
    });

    it('再試行で復帰したら ON になる(SW コールド起床の取りこぼしを拾う)', async () => {
      const probe = vi.fn()
        .mockResolvedValueOnce({ ok: false, reason: 'timeout' })
        .mockResolvedValueOnce({ ok: false, reason: 'timeout' })
        .mockResolvedValue({ ok: true, reason: '' });
      const p = new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return mockAudio; },
        createObjectURL: vi.fn(),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(false),
        probeVoicevoxAlive: probe,
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([1]),
        fetchSynthesizeVoice: vi.fn(),
        resolveVoice: vi.fn()
      });
      await p.enable();
      expect(p.enabled).toBe(true);
      expect(probe.mock.calls.length).toBeGreaterThan(1);
    });

    it('probeVoicevoxAlive 未配線でも従来どおり動く(後方互換)', async () => {
      const p = new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return mockAudio; },
        createObjectURL: vi.fn(),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(true),
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([1]),
        fetchSynthesizeVoice: vi.fn(),
        resolveVoice: vi.fn()
      });
      await p.enable();
      expect(p.enabled).toBe(true);
    });
  });

  /*
   * ★v0.1.1327: ユーザー実機「読み上げONボタンをおしても一瞬ONになって戻ってしまう」。
   *   v1326 で enable() の失敗経路は直したが、この症状は【一度ONになってから】戻るので
   *   別経路だった。真犯人は再生パスの NotAllowedError ハンドラが disable() を
   *   呼んでいたこと(voicePlayer.js の playResult.catch)。
   *   Chrome の自動再生ブロックは「この1件が鳴らせなかった」だけで、機能が壊れた
   *   わけではないのに、読み上げごと OFF に落としていた。
   */
  describe('自動再生ブロック(NotAllowedError)のふるまい', () => {
    function makeBlockedPlayer(extra = {}) {
      const blockedAudio = {
        play: vi.fn().mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })),
        pause: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      };
      return new VoicePlayer({
        storage: mockStorage,
        isObsMode: () => false,
        audioConstructor: function () { return blockedAudio; },
        createObjectURL: vi.fn().mockReturnValue('blob:test'),
        revokeObjectURL: vi.fn(),
        fetchVoicevoxAlive: vi.fn().mockResolvedValue(true),
        fetchVoiceStyleIds: vi.fn().mockResolvedValue([1]),
        fetchSynthesizeVoice: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
        resolveVoice: vi.fn().mockReturnValue({ speaker: 1, speedOffset: 0 }),
        ...extra
      });
    }

    it('★解錠が失敗しても enable は成功する(ブロックで諦めない)', async () => {
      const p = makeBlockedPlayer();
      await p.enable({ persist: false });
      expect(p.enabled).toBe(true);
    });

    it('primeAudioUnlock はブロックされても false を返すだけで投げない', async () => {
      const blocked = {
        play: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' })),
        pause: vi.fn()
      };
      const p = makeBlockedPlayer({ unlockAudioConstructor: function () { return blocked; } });
      await expect(p.primeAudioUnlock()).resolves.toBe(false);
    });

    it('解錠できるときは true(無音を1回鳴らして以後を解錠する)', async () => {
      const okAudio = { play: vi.fn().mockResolvedValue(undefined), pause: vi.fn() };
      const p = makeBlockedPlayer({ unlockAudioConstructor: function () { return okAudio; } });
      await expect(p.primeAudioUnlock()).resolves.toBe(true);
      expect(okAudio.play).toHaveBeenCalled();
    });

    it('★解錠用 Audio は再生用の audioConstructor を消費しない(計測をずらさない)', async () => {
      let playbackAudioCount = 0;
      const okAudio = { play: vi.fn().mockResolvedValue(undefined), pause: vi.fn() };
      const p = makeBlockedPlayer({
        audioConstructor: function () {
          playbackAudioCount += 1;
          return { play: vi.fn().mockResolvedValue(), pause: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
        },
        unlockAudioConstructor: function () { return okAudio; }
      });
      await p.primeAudioUnlock();
      expect(playbackAudioCount).toBe(0);
    });

    /*
     * ★これが本命の断言。上の enable 系だけでは【再生パスの disable()】を捕まえられず、
     *   変異(disable を戻す)がすり抜けた=偽陽性の緑だった。実際に1件流し込んで
     *   NotAllowedError を起こし、それでも enabled が落ちないことを固定する。
     */
    it('★再生がブロックされても読み上げはONのまま(一瞬ONになって戻る の再発防止)', async () => {
      const p = makeBlockedPlayer();
      await p.enable({ persist: false });
      expect(p.enabled).toBe(true);
      p.enqueue([{ kind: 'comment', text: 'てすと', nickname: 'ゆーざー', userId: '1' }]);
      // 合成→再生(reject)まで走らせる。
      await vi.waitFor(() => {
        expect(Number(p.diag.audioBlockedTotal) || 0).toBeGreaterThan(0);
      }, { timeout: 3000 });
      // ★ブロックされても OFF に落ちない。
      expect(p.enabled).toBe(true);
    });

    it('★ブロックされた件数が計器に残る(無音の切り分けができる)', async () => {
      const p = makeBlockedPlayer();
      await p.enable({ persist: false });
      p.enqueue([{ kind: 'comment', text: 'てすと2', nickname: 'ゆーざー', userId: '2' }]);
      await vi.waitFor(() => {
        expect(Number(p.diag.audioBlockedTotal) || 0).toBeGreaterThan(0);
      }, { timeout: 3000 });
    });

    it('enable() は非同期処理の前に解錠を試みる(クリックの延長でいられる唯一の瞬間)', async () => {
      const p = makeBlockedPlayer();
      const order = [];
      p.primeAudioUnlock = vi.fn(async () => { order.push('unlock'); return true; });
      p.probeVoicevoxAlive = vi.fn(async () => { order.push('probe'); return { ok: true, reason: '' }; });
      await p.enable({ persist: false });
      expect(order).toEqual(['unlock', 'probe']);
    });
  });

  it('initializes disabled by default', async () => {
    await player.initialize();
    expect(player.enabled).toBe(false);
  });

  it('forceOn なら保存状態 false でも自動 ON にし storage に残す(会場モード)', async () => {
    // 保存状態は未設定(=OFF)だが forceOn で自動 ON にする。
    mockStorage.get = vi.fn().mockResolvedValue({});
    await player.initialize({ forceOn: true });
    expect(player.enabled).toBe(true);
    // forceOn は persist:true なので storage に ON を残す(以後も復元される)。
    expect(mockStorage.set).toHaveBeenCalledWith({ 'nls_voice_reading_enabled_v1': true });
  });

  it('forceOn でも OBS モードなら自動 ON しない(無音オーバーレイ維持)', async () => {
    player.isObsMode = () => true;
    await player.initialize({ forceOn: true });
    expect(player.enabled).toBe(false);
  });

  it('enables voice reading', async () => {
    const onToggle = vi.fn();
    player.onToggle = onToggle;
    await player.enable({ persist: true });
    expect(player.enabled).toBe(true);
    expect(onToggle).toHaveBeenLastCalledWith(true, false, false); // enabled, readNameEnabled, busy
    expect(mockStorage.set).toHaveBeenCalledWith({ 'nls_voice_reading_enabled_v1': true });
  });
  
  it('enqueues items and plays them', async () => {
    await player.enable({ persist: false });
    player.enqueue([{ kind: 'comment', userId: 'user1', nickname: 'Alice', text: 'Hello' }]);

    // Playback should start automatically
    await new Promise(r => setTimeout(r, 50));

    expect(mockAudio.play).toHaveBeenCalled();
    expect(player.queue.length).toBe(0);
  });

  it('v0.1.771: 実再生時に onAudioStart→onAudioEnd を通知する(吹き出しを読み上げに連動)', async () => {
    await player.enable({ persist: false });
    const onAudioStart = vi.fn();
    const onAudioEnd = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u1', nickname: 'A', text: 'Hello', onAudioStart, onAudioEnd }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onAudioStart).toHaveBeenCalledTimes(1);
    expect(onAudioEnd).toHaveBeenCalledTimes(1); // mockAudio が ended を即発火
  });

  it('遅い合成のあいだは onAudible を呼ばず、playing でそのコメントの合図を出す', async () => {
    await player.enable({ persist: false });
    /** @type {Function|null} */
    let onPlaying = null;
    /** @type {Function|null} */
    let onEnded = null;
    const audio = {
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      addEventListener: vi.fn((ev, cb) => {
        if (ev === 'playing') onPlaying = cb;
        if (ev === 'ended') onEnded = cb;
      }),
      removeEventListener: vi.fn()
    };
    player.audioConstructor = function () { return audio; };
    /** @type {(v: ArrayBuffer) => void} */
    let resolveSynth = () => {};
    player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
    const first = vi.fn();
    const started = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u', nickname: 'なな', text: 'いま読んで', onAudible: first, onAudioStart: started }]);
    await new Promise((r) => setTimeout(r, 30));
    expect(first).not.toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
    resolveSynth(new ArrayBuffer(8));
    await new Promise((r) => setTimeout(r, 40));
    expect(audio.play).toHaveBeenCalled();
    expect(started).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(typeof onPlaying).toBe('function');
    onPlaying();
    expect(first).toHaveBeenCalledTimes(1);
    /** @type {(v: ArrayBuffer) => void} */
    let resolveNext = () => {};
    player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveNext = r; }));
    const second = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u2', nickname: 'はち', text: 'つぎのコメント', onAudible: second }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(second).not.toHaveBeenCalled();
    if (onEnded) onEnded();
    resolveNext(new ArrayBuffer(8));
    await new Promise((r) => setTimeout(r, 40));
    expect(second).not.toHaveBeenCalled();
    expect(typeof onPlaying).toBe('function');
    onPlaying();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    if (onEnded) onEnded();
  });

  it('合成できず鳴らないコメントは onAudible を呼ばない', async () => {
    player.fetchSynthesizeVoice = vi.fn().mockResolvedValue(null);
    await player.enable({ persist: false });
    const onAudible = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u', nickname: 'なな', text: '捨てる', onAudible }]);
    await new Promise((r) => setTimeout(r, 40));
    expect(onAudible).not.toHaveBeenCalled();
  });

  it('v0.1.771: 合成に失敗して鳴らなかった item は onAudioStart を呼ばない(resolved のみ)', async () => {
    // 合成が null を返す(=WAV が得られず再生に到達しない)。
    player.fetchSynthesizeVoice = vi.fn().mockResolvedValue(null);
    await player.enable({ persist: false });
    const onAudioStart = vi.fn();
    const onAudioEnd = vi.fn();
    const onPlayStart = vi.fn(); // resolved(消費)信号は来る
    player.enqueue([{ kind: 'comment', userId: 'u2', nickname: 'B', text: 'x', onAudioStart, onAudioEnd, onPlayStart }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onAudioStart).not.toHaveBeenCalled();
    expect(onAudioEnd).not.toHaveBeenCalled();
    expect(onPlayStart).toHaveBeenCalled(); // 消費されたことは通知される
  });

  it('v0.1.799: 鳴らず破棄(合成失敗)で onDropped を呼ぶ(吹き出しを unvoiced へ)', async () => {
    player.fetchSynthesizeVoice = vi.fn().mockResolvedValue(null); // 合成失敗=再生に到達しない
    await player.enable({ persist: false });
    const onAudioStart = vi.fn();
    const onDropped = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u3', nickname: 'C', text: 'x', onAudioStart, onDropped }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onAudioStart).not.toHaveBeenCalled();
    expect(onDropped).toHaveBeenCalledTimes(1); // 鳴らなかった→drop 通知
  });

  it('v0.1.1811: 読む文字が無い(絵文字だけ)コメントは合成せず onDropped を呼ぶ', async () => {
    await player.enable({ persist: false });
    player.fetchSynthesizeVoice.mockClear();
    const onAudioStart = vi.fn();
    const onDropped = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u5', nickname: 'E', text: '😂😂', onAudioStart, onDropped }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(onAudioStart).not.toHaveBeenCalled();
    expect(player.fetchSynthesizeVoice).not.toHaveBeenCalled();
  });

  it('v0.1.1812: コメビュで NG にした人は読まず onDropped を呼ぶ(変更も追従する)', async () => {
    let listener = null;
    player.storageOnChanged = { addListener: (fn) => { listener = fn; } };
    mockStorage.get.mockResolvedValue({ nls_comeview_ng_v1: [{ key: 'u:ng1', name: 'X' }] });
    await player.initialize();
    await player.enable({ persist: false });
    player.fetchSynthesizeVoice.mockClear();
    const onDropped = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'ng1', nickname: 'X', text: 'こんにちは', onDropped }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(player.fetchSynthesizeVoice).not.toHaveBeenCalled();
    expect(player.diag.ngMutedTotal).toBe(1);
    // NG を外したら次から読む
    listener({ nls_comeview_ng_v1: { newValue: [] } }, 'local');
    player.enqueue([{ kind: 'comment', userId: 'ng1', nickname: 'X', text: 'こんにちは' }]);
    await new Promise(r => setTimeout(r, 50));
    expect(player.fetchSynthesizeVoice).toHaveBeenCalledTimes(1);
  });

  it('2026-12-05 聞き分け: 「読まない」の人は声にせず onDropped(変更も追従する)', async () => {
    let listener = null;
    player.storageOnChanged = { addListener: (fn) => { listener = fn; } };
    mockStorage.get.mockResolvedValue({ nls_voice_person_modes_v1: { 'u:m1': { mode: 'mute', name: 'M', at: 1 } } });
    await player.initialize();
    await player.enable({ persist: false });
    player.fetchSynthesizeVoice.mockClear();
    const onDropped = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'm1', nickname: 'M', text: 'こんにちは', onDropped }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect(player.fetchSynthesizeVoice).not.toHaveBeenCalled();
    expect(player.diag.personMutedTotal).toBe(1);
    listener({ nls_voice_person_modes_v1: { newValue: {} } }, 'local');
    player.enqueue([{ kind: 'comment', userId: 'm1', nickname: 'M', text: 'こんにちは' }]);
    await new Promise(r => setTimeout(r, 50));
    expect(player.fetchSynthesizeVoice).toHaveBeenCalledTimes(1);
  });

  it('2026-12-24: ネガティブを出さない設定のときは、画面に出さないコメントを声にもしない', async () => {
    await player.initialize();
    await player.enable({ persist: false });
    player.fetchSynthesizeVoice.mockClear();
    const onDropped = vi.fn();
    try {
      applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: false });
      player.enqueue([{ kind: 'comment', userId: 'n1', nickname: 'N', text: 'きもい消えろ', onDropped }]);
      await new Promise(r => setTimeout(r, 50));
      expect(onDropped).toHaveBeenCalledTimes(1);
      expect(player.fetchSynthesizeVoice).not.toHaveBeenCalled();
    } finally {
      applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: true });
    }
    player.enqueue([{ kind: 'comment', userId: 'n1', nickname: 'N', text: 'きもい消えろ' }]);
    await new Promise(r => setTimeout(r, 50));
    expect(player.fetchSynthesizeVoice).toHaveBeenCalledTimes(1);
  });

  it('2026-12-24: 途中で出さない設定にしたら、待っているネガティブな声だけ外す(ギフトの一言は残す)', async () => {
    await player.initialize();
    await player.enable({ persist: false });
    const bad = vi.fn();
    const good = vi.fn();
    player.queue = [
      { commentText: 'きもい消えろ', body: 'きもい消えろ', onDropped: bad },
      { commentText: 'かわいい', body: 'かわいい', onDropped: good },
      { commentText: '', body: 'ギフト、花を贈りました。きもい消えろ', onDropped: good }
    ];
    player._current = { item: { commentText: 'きもい消えろ' }, audioStarted: false, cancelled: false };
    try {
      applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: false });
      player.dropHiddenNegative();
      expect(player.queue.map((q) => q.commentText)).toEqual(['かわいい', '']);
      expect(bad).toHaveBeenCalledTimes(1);
      expect(good).not.toHaveBeenCalled();
      expect(player._current.cancelled).toBe(true);
    } finally {
      applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: true });
      player.queue = [];
      player._current = null;
    }
  });

  it('2026-12-13: コメビュで名前読みを切り替えたら、開いたままの会場も次の声から追従する', async () => {
    let listener = null;
    player.storageOnChanged = { addListener: (fn) => { listener = fn; } };
    const onToggle = vi.fn();
    player.onToggle = onToggle;
    mockStorage.get.mockResolvedValue({ nls_voice_read_name_enabled_v1: false });
    await player.initialize();
    await player.enable({ persist: false });
    player.fetchSynthesizeVoice.mockClear();
    player.enqueue([{ kind: 'comment', userId: 'n1', nickname: 'たろう', text: 'こんにちは' }]);
    await new Promise(r => setTimeout(r, 50));
    expect(String(player.fetchSynthesizeVoice.mock.calls[0]?.[0] || '')).not.toContain('たろう');
    listener({ nls_voice_read_name_enabled_v1: { newValue: true } }, 'local');
    expect(player.readNameEnabled).toBe(true);
    expect(onToggle).toHaveBeenLastCalledWith(true, true, false);
    player.fetchSynthesizeVoice.mockClear();
    player.enqueue([{ kind: 'comment', userId: 'n1', nickname: 'たろう', text: 'こんばんは' }]);
    await new Promise(r => setTimeout(r, 50));
    expect(String(player.fetchSynthesizeVoice.mock.calls[0]?.[0] || '')).toContain('たろう');
    listener({ nls_voice_read_name_enabled_v1: { newValue: false } }, 'local');
    expect(player.readNameEnabled).toBe(false);
  });

  it('2026-12-13: コメビュで人ごとの声を変えたら、開いたままの会場も次の声から追従する', async () => {
    let listener = null;
    player.storageOnChanged = { addListener: (fn) => { listener = fn; } };
    mockStorage.get.mockResolvedValue({ nls_voice_assignments_v1: { a1: { styleId: 2 } } });
    await player.initialize();
    expect(player.assignments).toEqual({ a1: { styleId: 2 } });
    const item = { userKey: 'a1', text: '合成試験', enqueuedAt: Date.now() };
    const abort = new AbortController();
    player.prefetches.set(item, { abort, generation: player.generation, promise: Promise.resolve(new ArrayBuffer(8)) });
    const stopCurrent = vi.fn();
    player.stopCurrent = stopCurrent;
    listener({ nls_voice_assignments_v1: { newValue: { a1: { styleId: 3 } } } }, 'local');
    expect(abort.signal.aborted).toBe(false); // 切るとエンジンがいつ空くか分からず、75秒は次を頼めない
    expect(player.prefetches.has(item)).toBe(false);
    expect(stopCurrent).not.toHaveBeenCalled();
    player.resolveVoice = resolveVoiceForUser;
    await player._ensurePrefetch(item, player.generation);
    expect(player.fetchSynthesizeVoice.mock.calls.at(-1)[1].styleId).toBe(3);

    expect(player.assignments).toEqual({ a1: { styleId: 3 } });
    // 壊れた値・消した値は「割り当て無し」に戻す(起動時と同じ扱い)
    listener({ nls_voice_assignments_v1: { newValue: [1, 2] } }, 'local');
    expect(player.assignments).toEqual({});
    listener({ nls_voice_assignments_v1: { oldValue: { a1: { styleId: 3 } } } }, 'local');
    expect(player.assignments).toEqual({});
  });

  it('2026-12-05 聞き分け: 「先に読む」の人は前に入れ、混んでいても飛ばさない', async () => {
    mockStorage.get.mockResolvedValue({ nls_voice_person_modes_v1: { 'u:f1': { mode: 'first', name: 'F', at: 1 } } });
    await player.initialize();
    player.enabled = true;
    player.playing = true; // 再生中(列が消費されない)にして並びだけを見る
    player._drainQueue = async () => {};
    player._startPrefetch = () => {};
    // 同じ人の2回目以降(初コメ扱いにならない)で混ませる
    player.enqueue([{ kind: 'comment', userId: 'a', nickname: 'A', text: 'いち', liveId: 'lv1' }]);
    player.enqueue([{ kind: 'comment', userId: 'b', nickname: 'B', text: 'に', liveId: 'lv1' }]);
    player.enqueue([{ kind: 'comment', userId: 'f1', nickname: 'F', text: 'おはよう', liveId: 'lv1' }]);
    player.enqueue([{ kind: 'comment', userId: 'f1', nickname: 'F', text: 'もう一回', liveId: 'lv1' }]);
    const f = player.queue.filter((q) => q.userKey === 'f1');
    expect(f.map((q) => q.body)).toEqual(['おはよう', 'もう一回']);
    expect(f.every((q) => q.priority === 'high' && q.importance === 'favorite')).toBe(true);
    expect(player.diag.personFirstTotal).toBe(2);
    expect(player.personModeOf({ userId: 'f1' })).toBe('first');
    expect(player.previewImportant({ userId: 'f1', text: 'x', liveId: 'lv1' })).toBe(true);
  });

  it('v0.1.799: 実再生時は onDropped を【呼ばない】(speaking を壊さない=ずれ再発防止)', async () => {
    await player.enable({ persist: false });
    const onAudioStart = vi.fn();
    const onDropped = vi.fn();
    player.enqueue([{ kind: 'comment', userId: 'u4', nickname: 'D', text: 'Hello', onAudioStart, onDropped }]);
    await new Promise(r => setTimeout(r, 50));
    expect(onAudioStart).toHaveBeenCalledTimes(1); // 鳴った
    expect(onDropped).not.toHaveBeenCalled(); // 再生では drop 通知しない
  });

  it('v0.1.799: flushPendingQueue / stop は待機 item に onDropped を通知する', async () => {
    let resolveSynth;
    player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
    await player.enable({ persist: false });
    const onDropped = vi.fn();
    player.enqueue([
      { kind: 'comment', userId: 'a', nickname: 'A', text: '1', onDropped },
      { kind: 'comment', userId: 'b', nickname: 'B', text: '2', onDropped },
      { kind: 'comment', userId: 'c', nickname: 'C', text: '3', onDropped }
    ]);
    await new Promise(r => setTimeout(r, 10));
    const waiting = player.queue.length;
    expect(waiting).toBeGreaterThan(0);
    player.flushPendingQueue();
    expect(onDropped).toHaveBeenCalledTimes(waiting); // 待機分すべてに drop 通知
    if (resolveSynth) resolveSynth(null);
  });

  it('v0.1.800: enqueue した瞬間に合成を即起動する(Δ短縮・吹き出しと同時化)', async () => {
    let resolveSynth;
    const synth = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
    player.fetchSynthesizeVoice = synth;
    await player.enable({ persist: false });
    synth.mockClear(); // enable 後に enqueue ぶんだけ数える
    player.enqueue([{ kind: 'comment', userId: 'p1', nickname: 'P', text: 'はやく合成して' }]);
    // drain の setTimeout を待たずに、enqueue 内の即時 prefetch で合成が起動していること。
    expect(synth).toHaveBeenCalled();
    if (resolveSynth) resolveSynth(null);
  });

  describe('2026-10-26: 声を少しずつ受け取る(ストリーミング)', () => {
    /** @param {{ supported?: boolean, weak?: boolean }} o */
    async function setup(o = {}) {
      mockStorage.get.mockResolvedValue(o.weak ? { nls_voice_weak_pc_v1: true } : {});
      const streamedAudio = {
        play: vi.fn().mockResolvedValue(),
        pause: vi.fn(),
        addEventListener: vi.fn((event, cb) => { if (event === 'ended') setTimeout(cb, 0); }),
        removeEventListener: vi.fn()
      };
      const createStreamedAudio = vi.fn(() => streamedAudio);
      player.probeVoiceStreaming = vi.fn().mockResolvedValue(o.supported !== false);
      player.createStreamedAudio = createStreamedAudio;
      await player.enable({ persist: false });
      await new Promise((r) => setTimeout(r, 0));
      return { createStreamedAudio, streamedAudio };
    }

    it('遅い PC と分かっていて待ちが無ければ、少しずつ受け取りを頼み、Web Audio 側で鳴らす', async () => {
      const voice = new StreamedVoice(16000);
      voice.append(new Int16Array(16000));
      voice.finish();
      const synth = vi.fn().mockResolvedValue(voice);
      player.fetchSynthesizeVoice = synth;
      const { createStreamedAudio, streamedAudio } = await setup({ weak: true });
      player.enqueue([{ kind: 'comment', userId: 's1', nickname: 'S', text: 'みじかい' }]);
      await new Promise((r) => setTimeout(r, 50));
      expect(synth.mock.calls[0][2].stream).toBe(true);
      expect(createStreamedAudio).toHaveBeenCalledWith(voice, 100);
      expect(streamedAudio.play).toHaveBeenCalled();
      expect(mockAudio.play).not.toHaveBeenCalled();
    });

    it('速い PC の短いコメント・エンジンが非対応なら頼まない', async () => {
      const synth = vi.fn().mockResolvedValue(new ArrayBuffer(8));
      player.fetchSynthesizeVoice = synth;
      await setup({ weak: false });
      player.enqueue([{ kind: 'comment', userId: 's2', nickname: 'S', text: 'みじかい' }]);
      await new Promise((r) => setTimeout(r, 30));
      expect(synth.mock.calls[0][2].stream).toBeUndefined();

      const synth2 = vi.fn().mockResolvedValue(new ArrayBuffer(8));
      player.fetchSynthesizeVoice = synth2;
      await setup({ weak: true, supported: false });
      player.enqueue([{ kind: 'comment', userId: 's3', nickname: 'S', text: 'みじかい' }]);
      await new Promise((r) => setTimeout(r, 30));
      expect(synth2.mock.calls[0][2].stream).toBeUndefined();
    });

    it('鳴っている間に来たコメントは丸ごと受け取る(先読みが合成を隠す・速さの補正を残す)', async () => {
      const synth = vi.fn().mockResolvedValue(new ArrayBuffer(8));
      player.fetchSynthesizeVoice = synth;
      await setup({ weak: true });
      player.stopCurrent = () => {}; // 何か鳴っている
      player.enqueue([{ kind: 'comment', userId: 's4', nickname: 'S', text: 'あとから' }]);
      expect(synth.mock.calls[0][2].stream).toBeUndefined();
    });

    it('Web Audio の部品が無い会場でも、少しずつ届いた声は丸ごと再生で鳴らす', async () => {
      const voice = new StreamedVoice(16000);
      voice.append(new Int16Array(8));
      voice.finish();
      player.fetchSynthesizeVoice = vi.fn().mockResolvedValue(voice);
      await setup({ weak: true });
      player.createStreamedAudio = vi.fn(() => null);
      player.enqueue([{ kind: 'comment', userId: 's5', nickname: 'S', text: 'まるごと' }]);
      await new Promise((r) => setTimeout(r, 50));
      expect(mockAudio.play).toHaveBeenCalled();
    });
  });

  it('v0.1.800: kickPrefetch は読み上げOFFなら何もしない(暴走/無駄合成しない)', async () => {
    const synth = vi.fn().mockResolvedValue(new ArrayBuffer(8));
    player.fetchSynthesizeVoice = synth;
    // enable していない(=disabled)。queue に直接積んでも kickPrefetch は no-op。
    player.queue = [{ userKey: 'x', name: '', body: 'y', count: 1, enqueuedAt: Date.now(), priority: 'normal' }];
    player.kickPrefetch();
    expect(synth).not.toHaveBeenCalled();
  });

  it('v0.1.773: flushPendingQueue は待機中キューを破棄し件数を返す(長時間ラグ対策)', async () => {
    // 合成を保留させて drain を止め、キューに溜める。
    let resolveSynth;
    player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
    await player.enable({ persist: false });
    const onPlayStart = vi.fn();
    player.enqueue([
      { kind: 'comment', userId: 'a', nickname: 'A', text: '1', onPlayStart },
      { kind: 'comment', userId: 'b', nickname: 'B', text: '2', onPlayStart },
      { kind: 'comment', userId: 'c', nickname: 'C', text: '3', onPlayStart }
    ]);
    await new Promise(r => setTimeout(r, 10));
    // 先頭1件は drain で shift され合成待ち。残りが queue に積まれている。
    const before = player.queue.length;
    expect(before).toBeGreaterThan(0);
    const dropped = player.flushPendingQueue();
    expect(dropped).toBe(before);
    expect(player.queue.length).toBe(0);
    expect(onPlayStart).toHaveBeenCalled(); // 破棄分は消費通知される
    if (resolveSynth) resolveSynth(null); // 後始末
  });

  it('v0.1.781: 全部 stale でも最新の1件は読む(ゼロ音声回帰の防止)', async () => {
    const synthCalls = [];
    player.fetchSynthesizeVoice = vi.fn((text) => {
      synthCalls.push(String(text || ''));
      return Promise.resolve(new ArrayBuffer(8));
    });
    await player.enable({ persist: false });
    // enqueue の自動 drain レースを避けるため、queue を直接セットして all-stale 状態を作る
    //   (全件 2.5s 超に backdate)。drain の allStale 分岐が「最新を残す」かを単体で検証する。
    const past = Date.now() - 99999;
    const mk = (text) => ({
      userKey: text, name: '', body: text, count: 1,
      enqueuedAt: past, priority: 'normal'
    });
    player.queue = [mk('old1'), mk('old2'), mk('newest')];
    await player._drainQueue();
    await new Promise(r => setTimeout(r, 20));
    // all-stale でも最新(newest)は合成される=ゼロ音声にならない(全捨て回帰の防止)。
    expect(synthCalls.some((t) => t.includes('newest'))).toBe(true);
  });

  describe('2026-07-24(段階1=apply・council-fable設計venue-bubble-voice-realtime-max-DESIGN.md): 実効上限の実適用', () => {
    it('初期状態(_effectiveQueueMax=8)はデフォルト挙動(件数ゲート8件)のまま', async () => {
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      expect(player._effectiveQueueMax).toBe(8);
      const items = Array.from({ length: 10 }, (_, i) => ({
        kind: 'comment', userId: `u${i}`, nickname: `N${i}`, text: `msg${i}`
      }));
      player.enqueue(items);
      await new Promise((r) => setTimeout(r, 10));
      // 先頭1件はdrainでshift済み・残りqueueは実効上限(8)でクランプされる。
      expect(player.queue.length).toBeLessThanOrEqual(8);
      if (resolveSynth) resolveSynth(null);
    });

    it('長いコメントが溜まると、文字数の見積もりで実際に溢れがdropされる(v0.1.1800)', async () => {
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      player._paceState.charMsEma = 140; // 1文字0.14秒(PC 試験の長い声と同じくらい)
      const onDropped = vi.fn();
      const long = Array.from({ length: 60 }, (_, i) => 'あいうえおかきくけこ'[i % 10]).join(''); // 連打は縮めるので違う文字で
      const items = Array.from({ length: 10 }, (_, i) => ({
        kind: 'comment', userId: `u${i}`, nickname: `N${i}`, text: `${long}${i}`, onDropped
      }));
      player.enqueue(items);
      await new Promise((r) => setTimeout(r, 10));
      // 1件 7秒前後=予算6秒を超えるので床(5)まで絞られる。
      expect(player.queue.length).toBeLessThanOrEqual(5);
      expect(player.diag.queueMaxByChars).toBe(5);
      // 溢れた分は既存のdroppedループを通り、onDroppedが呼ばれている(地雷G-3: 通知漏れ防止)。
      expect(onDropped).toHaveBeenCalled();
      if (resolveSynth) resolveSynth(null);
    });

    it('長い声の直後(処理時間の平均が膨らんで上限5)でも、短いコメント10件は8件まで残る(v0.1.1800)', async () => {
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      player._effectiveQueueMax = 5; // 従来ならここで3件飛ばしていた
      player._paceState.charMsEma = 140;
      const onDropped = vi.fn();
      const items = Array.from({ length: 10 }, (_, i) => ({
        kind: 'comment', userId: `u${i}`, nickname: `N${i}`, text: `草${i}`, onDropped
      }));
      player.enqueue(items);
      await new Promise((r) => setTimeout(r, 10));
      expect(player.queue.length).toBeGreaterThanOrEqual(7);
      expect(player.diag.queueMaxByChars).toBe(8);
      if (resolveSynth) resolveSynth(null);
    });
  });

  describe('v0.1.1801 声を作るのが遅い PC', () => {
    it('合成の比が測れていれば、作る時間も数えて上限を絞る', async () => {
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      player._paceState.charMsEma = 125;
      player.diag.warmRtfSamples = 5;
      player.diag.warmSynthRtfPermille = 2000;
      const items = Array.from({ length: 10 }, (_, i) => ({
        kind: 'comment', userId: `u${i}`, nickname: `N${i}`, text: `草${i}`
      }));
      player.enqueue(items);
      await new Promise((r) => setTimeout(r, 10));
      expect(player.diag.queueMaxByChars).toBe(5); // 比を数えなければ 8(前のテスト)
      if (resolveSynth) resolveSynth(null);
    });
  });

  describe('v0.1.1088計器(voice-tempo-realtime-SYNTHESIS §3 Phase 1): E2E/統合', () => {
    it('実再生時にlastE2eMs/e2eAvgMsを計測する(到着→発声)', async () => {
      await player.enable({ persist: false });
      expect(player.diag.lastE2eMs).toBe(-1); // 未計測の初期値
      player.enqueue([{ kind: 'comment', userId: 'e1', nickname: 'E', text: 'こんにちは' }]);
      await new Promise((r) => setTimeout(r, 50));
      expect(player.diag.lastE2eMs).toBeGreaterThanOrEqual(0);
      expect(player.diag.e2eAvgMs).toBeGreaterThanOrEqual(0);
    });

    it('合成失敗(鳴らない)ときはE2Eを更新しない', async () => {
      player.fetchSynthesizeVoice = vi.fn().mockResolvedValue(null);
      await player.enable({ persist: false });
      player.enqueue([{ kind: 'comment', userId: 'e2', nickname: 'E2', text: 'x' }]);
      await new Promise((r) => setTimeout(r, 50));
      expect(player.diag.lastE2eMs).toBe(-1); // 再生に到達しない=計測されない
    });

    it('mergeRepeatedVoiceItemで吸収された件数をmergeTotalへ累計する', async () => {
      // 合成を保留させてdrainを止め、同文が確実にキューへ残っている間にmergeさせる。
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      expect(player.diag.mergeTotal).toBe(0);
      player.enqueue([
        { kind: 'comment', userId: 'm1', nickname: 'M1', text: '8888' },
        { kind: 'comment', userId: 'm2', nickname: 'M2', text: '8888' },
        { kind: 'comment', userId: 'm3', nickname: 'M3', text: '8888' }
      ]);
      await new Promise((r) => setTimeout(r, 10));
      expect(player.diag.mergeTotal).toBe(2); // 先頭以外の2件が同文で吸収される
      if (resolveSynth) resolveSynth(null);
    });
  });

  it('初回 alive-check 失敗でも1回リトライして成功すれば有効化する(SWコールド起床対策)', async () => {
    // 1回目 false(SW 寝てる)→ 2回目 true(SW 起きた)を模す。
    const aliveProbe = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    player.fetchVoicevoxAlive = aliveProbe;
    await player.enable({ persist: false });
    expect(aliveProbe).toHaveBeenCalledTimes(2);
    expect(player.enabled).toBe(true);
  });

  it('alive-check 全滅なら無効化して notfound を通知(VOICEVOX 未起動)', async () => {
    const aliveProbe = vi.fn().mockResolvedValue(false);
    player.fetchVoicevoxAlive = aliveProbe;
    // v0.1.770: 起動待ちの状態は onLoadingState が所有(表示は遅延ガード付きの driver 側)。
    const states = [];
    player.onLoadingState = (s) => states.push(s);
    await player.enable({ persist: false });
    /*
     * ★v0.1.1326: 初回 + リトライ1回(計2) → 初回 + リトライ3回(計4)へ増やした。
     *   会場モードは MV3 SW のコールド起床が既定タイムアウト(5000ms)に間に合わず
     *   落ちることがあり、リトライ1回では取りこぼして「押してもONにならない」に
     *   なっていた(ユーザー実機)。未起動なら各回とも即 refused で返るので待ちは増えない。
     */
    expect(aliveProbe).toHaveBeenCalledTimes(1 + VOICE_ALIVE_RETRY_BACKOFF_MS.length);
    expect(player.enabled).toBe(false);
    // checking → connecting(再試行) → (disable で idle) → notfound の順。最後は notfound。
    expect(states[0]).toBe('checking');
    expect(states).toContain('connecting');
    expect(states[states.length - 1]).toBe('notfound');
  });

  it('成功時は checking→ready を通知する', async () => {
    player.fetchVoicevoxAlive = vi.fn().mockResolvedValue(true);
    player.fetchVoiceStyleIds = vi.fn().mockResolvedValue([0]);
    const states = [];
    player.onLoadingState = (s) => states.push(s);
    await player.enable({ persist: false });
    expect(player.enabled).toBe(true);
    expect(states[0]).toBe('checking');
    expect(states[states.length - 1]).toBe('ready');
  });

  describe('v0.1.768 合成パイプライン深さ(先読み深化)', () => {
    /** 合成を保留できる Deferred を作る(同時 in-flight 数を観測するため)。 */
    function makeGatedSynth() {
      const calls = [];
      let maxConcurrent = 0;
      let inFlight = 0;
      const fn = vi.fn(() => {
        inFlight += 1;
        maxConcurrent = Math.max(maxConcurrent, inFlight);
        let resolveFn;
        const promise = new Promise((res) => {
          resolveFn = () => {
            inFlight -= 1;
            res(new ArrayBuffer(8));
          };
        });
        calls.push({ resolveFn });
        return promise;
      });
      return { fn, calls, get maxConcurrent() { return maxConcurrent; } };
    }

    it('バックログがあっても合成は1件ずつ(遅いCPUを並行依頼で埋めない)', async () => {
      const gated = makeGatedSynth();
      player.fetchSynthesizeVoice = gated.fn;
      // 音声は ended を手動で起こす(再生中の状態を保てるように)。
      const endedHandlers = [];
      mockAudio.addEventListener = vi.fn((event, cb) => {
        if (event === 'ended') endedHandlers.push(cb);
      });
      await player.enable({ persist: false });

      // 6件まとめて投入しても、同時に頼む合成は1件。
      player.enqueue(
        Array.from({ length: 6 }, (_, i) => ({
          kind: 'comment',
          userId: `u${i}`,
          nickname: `n${i}`,
          text: `comment ${i}`
        }))
      );
      // マイクロタスクを回して先読みが起動するのを待つ。
      await new Promise((r) => setTimeout(r, 20));

      expect(gated.maxConcurrent).toBe(1);
      expect(gated.calls.length).toBe(1);

      // 後始末: 保留中の合成を全て解決し、再生も全て ended にして drain を終わらせる。
      for (const c of gated.calls) c.resolveFn();
      while (endedHandlers.length) endedHandlers.shift()();
      await new Promise((r) => setTimeout(r, 20));
      for (const c of gated.calls) c.resolveFn?.();
      while (endedHandlers.length) endedHandlers.shift()();
    });

    it('v0.1.1088計器: diag.lastDepth が実際の先読み深さに更新される(化石計器の修理)', async () => {
      const gated = makeGatedSynth();
      player.fetchSynthesizeVoice = gated.fn;
      const endedHandlers = [];
      mockAudio.addEventListener = vi.fn((event, cb) => {
        if (event === 'ended') endedHandlers.push(cb);
      });
      await player.enable({ persist: false });
      expect(player.diag.lastDepth).toBe(0); // 初期値(まだ何も積んでいない)

      player.enqueue(
        Array.from({ length: 6 }, (_, i) => ({
          kind: 'comment', userId: `u${i}`, nickname: `n${i}`, text: `comment ${i}`
        }))
      );
      await new Promise((r) => setTimeout(r, 20));
      // 6件の詰まりなら resolveVoiceSynthDepth により深さ3(上限)が代入されているはず。
      expect(player.diag.lastDepth).toBeGreaterThanOrEqual(1);

      for (const c of gated.calls) c.resolveFn();
      while (endedHandlers.length) endedHandlers.shift()();
      await new Promise((r) => setTimeout(r, 20));
      for (const c of gated.calls) c.resolveFn?.();
      while (endedHandlers.length) endedHandlers.shift()();
    });

    it('落ち着いている時(1件のみ)は1件だけ合成し無駄打ちしない', async () => {
      const gated = makeGatedSynth();
      player.fetchSynthesizeVoice = gated.fn;
      const endedHandlers = [];
      mockAudio.addEventListener = vi.fn((event, cb) => {
        if (event === 'ended') endedHandlers.push(cb);
      });
      await player.enable({ persist: false });

      player.enqueue([{ kind: 'comment', userId: 'u0', nickname: 'n0', text: 'solo' }]);
      await new Promise((r) => setTimeout(r, 20));

      // 待機1件=深さは pending(=1) で頭打ち=同時1件だけ。
      expect(gated.maxConcurrent).toBe(1);

      for (const c of gated.calls) c.resolveFn();
      while (endedHandlers.length) endedHandlers.shift()();
      await new Promise((r) => setTimeout(r, 20));
    });
  });

  describe('遅い合成の途中でも ON/OFF がすぐ効く', () => {
    const item = { kind: 'comment', userId: 'u1', nickname: 'n', text: 'hello' };

    it('合成が返る前に OFF にすると、その声は鳴らさず待ちも空', async () => {
      let resolveSynth;
      /** @type {AbortSignal|undefined} */
      let signal;
      player.fetchSynthesizeVoice = vi.fn((_t, _v, opts) => {
        signal = opts && opts.signal;
        return new Promise((r) => { resolveSynth = r; });
      });
      await player.enable({ persist: false });
      player.enqueue([item]);
      await Promise.resolve();
      expect(player.fetchSynthesizeVoice).toHaveBeenCalledTimes(1);
      player.disable();
      expect(player.enabled).toBe(false);
      expect(player.readingWanted).toBe(false);
      expect(player.queue).toEqual([]);
      expect(player.toggleBusy).toBe(false);
      // 依頼は切らない(切ると75秒は次を頼めない)。できた声を鳴らさないことは下で見る。
      expect(signal && signal.aborted).toBe(false);
      resolveSynth(new ArrayBuffer(8));
      await new Promise((r) => setTimeout(r, 20));
      expect(mockAudio.play).not.toHaveBeenCalled();
    });

    it('生存確認が返る前に OFF にすると、後から成功しても ON に戻らない', async () => {
      let resolveProbe;
      player.probeVoicevoxAlive = vi.fn(() => new Promise((r) => { resolveProbe = r; }));
      const pending = player.enable({ persist: false });
      await Promise.resolve();
      expect(player.readingWanted).toBe(true);
      expect(typeof resolveProbe).toBe('function');
      player.disable();
      expect(player.readingWanted).toBe(false);
      expect(player.toggleBusy).toBe(false);
      resolveProbe({ ok: true, reason: '' });
      await pending;
      expect(player.enabled).toBe(false);
      expect(player.readingWanted).toBe(false);
    });

    it('保存が OFF になったら、合成中でもすぐ止める', async () => {
      /** @type {(changes: object, area: string) => void} */
      let listener = () => {};
      player.storageOnChanged = { addListener: (fn) => { listener = fn; } };
      player._watchVolumeSetting();
      let resolveSynth;
      player.fetchSynthesizeVoice = vi.fn(() => new Promise((r) => { resolveSynth = r; }));
      await player.enable({ persist: false });
      player.enqueue([item]);
      await Promise.resolve();
      listener({ [player.VOICE_READING_ENABLED_KEY]: { newValue: false } }, 'local');
      expect(player.readingWanted).toBe(false);
      expect(player.enabled).toBe(false);
      expect(player.queue).toEqual([]);
      resolveSynth(new ArrayBuffer(8));
      await new Promise((r) => setTimeout(r, 20));
      expect(mockAudio.play).not.toHaveBeenCalled();
    });

    it('つながっていないときもボタンは ON のまま。OFF は書かない', async () => {
      player.engineRetryMs = 0;
      player.fetchVoicevoxAlive = vi.fn().mockResolvedValue(false);
      const states = [];
      player.onLoadingState = (s, reason) => states.push([s, reason]);
      await player.enable({ persist: false });
      expect(player.readingWanted).toBe(true);
      expect(player.enabled).toBe(false);
      expect(player.toggleBusy).toBe(false);
      expect(states[states.length - 1]).toEqual(['notfound', 'refused']);
    });

    it('エンジンが後から起きると、押し直さずに声を出せる状態になる', async () => {
      player.engineRetryMs = 20;
      let n = 0;
      player.probeVoicevoxAlive = vi.fn(async () => {
        n += 1;
        if (n <= 4) return { ok: false, reason: 'refused' };
        return { ok: true, reason: '' };
      });
      await player.enable({ persist: false });
      expect(player.enabled).toBe(false);
      expect(player.readingWanted).toBe(true);
      await new Promise((r) => setTimeout(r, 80));
      expect(player.enabled).toBe(true);
      expect(player.readingWanted).toBe(true);
    });
  });
});
