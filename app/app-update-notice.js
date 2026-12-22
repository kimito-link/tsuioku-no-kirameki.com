/**
 * スマホアプリ(mobile/・Capacitor)で、ストアに新しい版が出ていたら更新を案内する。ブラウザでは何もしない。
 *
 *   Android: Google Play のアプリ内更新(Play が「この端末で更新できる」と答えたときだけ)。使えなければ Play のページを開く。
 *   iPhone : App Store に公開中の版を調べ、新しければ App Store のページを開く。
 *   どちらもストアに聞くので、審査中の版は案内されない。調べられなければ何も出さず、アプリはそのまま使える。
 *
 *   更新を調べる部品(@capawesome/capacitor-app-update)が入っていない最初の版(1.0.0)だけは自分で調べられない。
 *   update-notes.json の android.liveVersion(Play で公開したあとに書き換える)と比べて、Play のページを開く。
 *
 * @module app-update-notice
 */
import { UPDATE_NOTES_PATH, pickUpdateNote, shouldShowUpdateReady } from '../src/lib/updateReady.js';

const DISMISSED_KEY = 'nls_app_update_dismissed_v1';
const FIRST_VERSION = '1.0.0';
const APP_STORE_ID = '6826728669';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.kimito.link.tsuioku';
// プラグインの列挙値(updateAvailability / AppUpdateResultCode)
const UPDATE_AVAILABLE = 2;
const UPDATE_IN_PROGRESS = 3;
const RESULT_OK = 0;
const RESULT_CANCELED = 1;

async function readNotes(fetchImpl) {
  try {
    const res = await fetchImpl(`/tsuioku-no-kirameki${UPDATE_NOTES_PATH}`, { cache: 'no-store' });
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

/**
 * 案内する更新があれば { id, note, apply }、無ければ null。
 * id は「あとで」を覚えるための版。apply は更新を始める。
 * @param {{ cap: any, fetchImpl?: typeof fetch, open?: (url: string) => void }} a
 */
export async function findAppUpdate({ cap, fetchImpl = fetch, open = (url) => { window.open(url, '_blank'); } }) {
  if (!cap?.isNativePlatform?.()) return null;
  const android = cap.getPlatform() === 'android';
  const notes = await readNotes(fetchImpl);
  const live = notes.android?.liveVersion;

  if (!cap.isPluginAvailable('AppUpdate')) {
    if (!android || !shouldShowUpdateReady({ running: FIRST_VERSION, ready: live })) return null;
    return {
      id: String(live),
      note: pickUpdateNote(notes.app, { running: FIRST_VERSION, ready: live }),
      apply: async () => open(PLAY_URL)
    };
  }

  const store = cap.Plugins.AppUpdate;
  const info = await store.getAppUpdateInfo({ country: 'JP' });
  if (info.updateAvailability !== UPDATE_AVAILABLE && info.updateAvailability !== UPDATE_IN_PROGRESS) return null;
  const openStore = () => store.openAppStore({ appId: APP_STORE_ID });
  return {
    id: String((android ? info.availableVersionCode : info.availableVersionName) || ''),
    note: pickUpdateNote(notes.app, { running: info.currentVersionName, ready: android ? live : info.availableVersionName }),
    apply: async () => {
      if (!android || !info.immediateUpdateAllowed) return openStore();
      const code = await store.performImmediateUpdate().then((r) => r.code, () => -1);
      if (code !== RESULT_OK && code !== RESULT_CANCELED) await openStore();
    }
  };
}

const STYLE = `
#appUpdateNotice{box-sizing:border-box;max-width:460px;margin:0 auto 14px;padding:14px;border:1px solid #e3c9b5;border-radius:12px;
  background:#fffdf9;color:#4a3b34;font:14px/1.6 system-ui,-apple-system,sans-serif}
#appUpdateNotice p{margin:0}
#appUpdateNotice div{display:flex;gap:8px;margin-top:10px}
#appUpdateNotice button{flex:1 1 0;min-height:44px;border:1px solid #e3c9b5;border-radius:10px;background:#fff;color:#4a3b34;font:600 15px/1.2 system-ui,-apple-system,sans-serif}
#appUpdateNotice button:first-child{border-color:#4a3b34;background:#4a3b34;color:#fff}
`;

/** ページの先頭に案内を出す。 @param {any} [cap] */
export async function mountAppUpdateNotice(cap = /** @type {any} */ (globalThis).Capacitor) {
  const update = await findAppUpdate({ cap }).catch(() => null);
  if (!update || localStorage.getItem(DISMISSED_KEY) === update.id) return;
  const box = document.createElement('aside');
  box.id = 'appUpdateNotice';
  const style = document.createElement('style');
  style.textContent = STYLE;
  const title = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = 'アプリの新しい版が出ています';
  title.append(strong);
  const note = document.createElement('p');
  note.textContent = update.note;
  const row = document.createElement('div');
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.textContent = '更新する';
  apply.addEventListener('click', () => { void update.apply().catch(() => {}); });
  const later = document.createElement('button');
  later.type = 'button';
  later.textContent = 'あとで';
  later.addEventListener('click', () => {
    localStorage.setItem(DISMISSED_KEY, update.id);
    box.remove();
  });
  row.append(apply, later);
  box.append(style, title, note, row);
  document.body.prepend(box);
}
