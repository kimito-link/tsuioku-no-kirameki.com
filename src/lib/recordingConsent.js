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

  // 決まりは1つ: 利用者の最後の操作を優先する。
  //   同意の処理が記録のスイッチを書くときは、書く直前に最新のスイッチを読み直し、
  //   その間に利用者が OFF へ戻していたら ON にしない(スイッチで同意したときは、同意のために書いた分も OFF に戻す)。
  //   知らせは届いた順に1つずつ処理する。
  /** @type {{ changes: Record<string, { oldValue?: unknown, newValue?: unknown }>, done: () => void }[]} */
  const queue = [];
  let running = false;
  let writing = false;
  /** 利用者が自分でスイッチを OFF にした回数 */
  let offCount = 0;
  /** 同意待ちのときに利用者がスイッチを ON にして同意になった(まだその同意の知らせを処理していない) */
  let agreedBySwitch = false;

  const isOff = (/** @type {Record<string, { newValue?: unknown }>} */ changes) =>
    RECORDING_KEYS.some((k) => changes[k] && changes[k].newValue === false);
  const isOn = (/** @type {Record<string, { newValue?: unknown }>} */ changes) =>
    RECORDING_KEYS.some((k) => changes[k]?.newValue === true);

  /** 自分の書き込み。書き込みの中から同期で返ってくる知らせ(試験の代わりの保存)は、その場で続けて処理する */
  const write = async (/** @type {Record<string, unknown>} */ items) => {
    writing = true;
    try {
      await storage.set(items);
    } finally {
      writing = false;
    }
  };

  /** @param {Record<string, { oldValue?: unknown, newValue?: unknown }>} changes */
  const handle = async (changes) => {
    const consent = changes[KEY_RECORDING_CONSENT];
    if (consent?.oldValue === 'pending' && consent.newValue === 'agreed') {
      const bySwitch = agreedBySwitch;
      agreedBySwitch = false;
      const offBefore = offCount;
      const latest = await readWithRetry([...RECORDING_KEYS]);
      // この知らせより後に届いた OFF(まだ処理していない)も、利用者の最後の操作として見る
      const offQueued = queue.some((q) => isOff(q.changes) && !isOn(q.changes));
      const offNow = latest ? RECORDING_KEYS.some((k) => latest[k] === false) && !RECORDING_KEYS.some((k) => latest[k] === true) : false;
      const userTurnedOff = offCount !== offBefore || offQueued || offNow;
      if (bySwitch) {
        // スイッチで同意した: どれかのスイッチがまだ ON なら両方始める。全部 OFF なら始めない
        if (userTurnedOff || (latest && !RECORDING_KEYS.some((k) => latest[k] === true))) {
          if (latest && RECORDING_KEYS.some((k) => latest[k] === true)) return write(setRecording(false));
          if (!latest && (offCount !== offBefore || offQueued)) return write(setRecording(false));
          return undefined;
        }
        // 読めなかったときは、スイッチで同意した時点で ON にしてあるので触らない
        if (!latest) return undefined;
        if (RECORDING_KEYS.every((k) => latest[k] === true)) return undefined;
        return write(setRecording(true));
      }
      // 「同意して始める」: 今までどおり両方始める。ただしその間に利用者が OFF にしたら ON にしない
      if (offCount !== offBefore || offQueued) return undefined;
      return write(setRecording(true));
    }
    // 説明を見たまま、横の欄のスイッチを ON にした場合も同意と同じに扱う
    if (isOn(changes)) {
      // 読んでいる間に OFF へ戻していたら同意にしない(自分で止めた記録が、同意済みになって再開しないように)
      // 読めなかったときは同意済みにしない(同意待ちのまま。次にスイッチを入れ直したときにまた見る)
      const bag = await readWithRetry([KEY_RECORDING_CONSENT, ...RECORDING_KEYS]);
      if (bag && bag[KEY_RECORDING_CONSENT] === 'pending' && RECORDING_KEYS.some((k) => bag[k] === true)) {
        agreedBySwitch = true;
        return write({ [KEY_RECORDING_CONSENT]: 'agreed' });
      }
    }
    return undefined;
  };

  const drain = async () => {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const item = /** @type {{ changes: Record<string, { oldValue?: unknown, newValue?: unknown }>, done: () => void }} */ (queue.shift());
        try {
          await handle(item.changes);
        } finally {
          item.done();
        }
      }
    } finally {
      running = false;
    }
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
    async onChanged(changes) {
      // 利用者の OFF は、届いた時点で数える(順番待ちの間に同意の処理が書いても、最後の操作として残る)
      if (isOff(changes) && !isOn(changes) && !changes[KEY_RECORDING_CONSENT]) offCount++;
      if (writing) {
        // 自分の書き込みの知らせ。呼び出し元の書き込みが終わる前に処理する
        await handle(changes);
        return;
      }
      await new Promise((resolve) => {
        queue.push({ changes, done: () => resolve(undefined) });
        void drain();
      });
    }
  };
}
