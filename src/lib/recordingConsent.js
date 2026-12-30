/**
 * recordingConsent.js — 記録を始める前の説明と同意(Chrome ウェブストアの User Data Policy・2026-08-01 施行)。
 *
 * 状態(chrome.storage.local の KEY_RECORDING_CONSENT。ニコ生版と他サービス版で共有する1つのキー):
 *   'pending' … 新しく入れて、まだ同意していない。記録は止まっている
 *   'notice'  … 前から使っている人に、記録するものが増えたことをまだ知らせていない。記録は止めない
 *   'agreed'  … 同意した・知らせを読んだ
 *   なし      … 開発版など、案内の対象でない
 *
 * 画面(はじめにページ・横の欄)は 'agreed' を書くだけ。記録のスイッチを動かすのは裏方1人(createRecordingConsentOwner)。
 */
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from './storageKeys.js';
import { ytMergedStorageKey } from './youtube/ytMergedIsolation.js';

/** 記録のスイッチ。ニコ生版と、同梱した他サービス版の2つある。 */
export const RECORDING_KEYS = Object.freeze([KEY_RECORDING, ytMergedStorageKey(KEY_RECORDING)]);

/** 画面に出す文。はじめにページと横の欄で同じものを使う。 */
export const RECORDING_CONSENT_TEXT = Object.freeze({
  pending: {
    title: '記録を始める前に',
    body: [
      '開いた配信や動画のコメント・ギフトと、コメントした人の公開の名前・ID・アイコン・フォロワー数を、このPCの中だけに記録します。応援してくれた人を順位や会場で見せるためです。',
      'このPCの外へ送るのは、スマホで見る・音声の文字起こしなどを自分で使ったときと、公式イベントの順位を調べるとき(イベントの番号だけ)です。',
      '記録は横の欄のスイッチでいつでも止められます。'
    ],
    button: '同意して始める'
  },
  notice: {
    title: '記録するものが増えました',
    body: ['コメントした人の公開のフォロワー数も、このPCの中に記録するようになりました。顔の横に出すためで、外へは送りません。'],
    button: 'わかりました'
  }
});

/**
 * 裏方(service worker)用。
 * @param {{ get: (keys: string[]) => Promise<Record<string, unknown>>, set: (items: Record<string, unknown>) => Promise<void> }} storage
 */
export function createRecordingConsentOwner(storage) {
  const setRecording = (/** @type {boolean} */ on) => Object.fromEntries(RECORDING_KEYS.map((k) => [k, on]));
  /** 読み出し。失敗したら1回だけ読み直す。2回とも失敗したら undefined */
  const readWithRetry = async (/** @type {string[]} */ keys) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const bag = await storage.get(keys);
        if (bag && typeof bag === 'object') return bag;
      } catch {
        /* もう1回だけ読む */
      }
    }
    return undefined;
  };
  /** 変更の知らせは1つずつ順に処理する(前の処理の途中に後の OFF が割り込まない) */
  let chain = Promise.resolve();
  let depth = 0;
  // スイッチ起点で同意済みと両方 ON を書いたあと、その同意の知らせをまだ処理していない間だけ true。
  //   この間に自分で OFF へ戻したら、同意のために ON にしたもう一方も戻す(記録を始めない)
  let switchConsentAwaitingEvent = false;
  /** @param {Record<string, { oldValue?: unknown, newValue?: unknown }>} changes */
  const handle = async (changes) => {
    const consent = changes[KEY_RECORDING_CONSENT];
    if (consent?.oldValue === 'pending' && consent.newValue === 'agreed') {
      // スイッチを ON にしたことで同意になったときは、同じ書き込みで両方のスイッチも ON にしてある。
      //   ここで改めて ON にすると、その間に自分で OFF へ戻した記録が再開してしまう
      const fromSwitch = RECORDING_KEYS.some((k) => changes[k]?.newValue === true);
      if (fromSwitch) {
        switchConsentAwaitingEvent = false;
        // 知らせが届くまでに自分で OFF へ戻していたら、同意のために ON にしたもう一方も戻す
        const now = await readWithRetry([...RECORDING_KEYS]);
        if (now && RECORDING_KEYS.some((k) => now[k] === false)) return storage.set(setRecording(false));
        return undefined;
      }
      return storage.set(setRecording(true));
    }
    // 説明を見たまま、横の欄のスイッチを ON にした場合も同意と同じに扱う
    if (
      switchConsentAwaitingEvent &&
      RECORDING_KEYS.some((k) => changes[k] && changes[k].newValue === false) &&
      !RECORDING_KEYS.some((k) => changes[k]?.newValue === true)
    ) {
      switchConsentAwaitingEvent = false;
      return storage.set(setRecording(false));
    }
    if (RECORDING_KEYS.some((k) => changes[k]?.newValue === true)) {
      // 読んでいる間に OFF へ戻していたら同意にしない(自分で止めた記録が、同意済みになって再開しないように)
      // 読めなかったときは同意済みにしない(同意待ちのまま。次にスイッチを入れ直したときにまた見る)
      const bag = await readWithRetry([KEY_RECORDING_CONSENT, ...RECORDING_KEYS]);
      if (bag && bag[KEY_RECORDING_CONSENT] === 'pending' && RECORDING_KEYS.some((k) => bag[k] === true)) {
        // 同意と両方のスイッチ ON を同じ書き込みにする(この書き込みの知らせで、もう一度 ON にしない)
        switchConsentAwaitingEvent = true;
        return storage.set({ [KEY_RECORDING_CONSENT]: 'agreed', ...setRecording(true) });
      }
    }
    return undefined;
  };
  return {
    /** 新しく入れたとき: 同意まで記録を止める */
    begin: () => storage.set({ [KEY_RECORDING_CONSENT]: 'pending', ...setRecording(false) }),
    /** 更新したとき: まだ何も知らせていない人に一度だけ知らせる */
    async noticeOnUpdate() {
      const bag = await storage.get([KEY_RECORDING_CONSENT]);
      if (bag[KEY_RECORDING_CONSENT] === undefined) await storage.set({ [KEY_RECORDING_CONSENT]: 'notice' });
    },
    /**
     * storage.onChanged を受けて、同意と記録のスイッチを揃える。
     * @param {Record<string, { oldValue?: unknown, newValue?: unknown }>} changes
     */
    onChanged(changes) {
      // 試験の代わりの保存のように、書き込みの中から知らせが返ってくる場合は、その場で処理する(待つと止まってしまう)
      if (depth > 0) return handle(changes);
      const run = chain.then(async () => {
        depth++;
        try {
          return await handle(changes);
        } finally {
          depth--;
        }
      });
      chain = run.catch(() => {});
      return run;
    }
  };
}
