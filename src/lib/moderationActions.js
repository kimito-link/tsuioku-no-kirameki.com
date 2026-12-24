/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】配信中の BAN・タイムアウトのサービス別の手段と、チャットに打つコマンド
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】その場の BAN をどのサービスでどうするかの判断根拠はこのファイルのみ
 *
 * moderationActions.js — 配信中のその場の BAN・タイムアウトの正本(2026-12-08 りんく「モデレーターや運営者がリアルタイムに BAN できれば便利」)。
 *
 * サービスごとの違いはこの表1か所に置く。画面(横の欄)・中継(background)・各ページの入口はここを引く。
 *
 * - chat-command: そのサービスの公式のチャット欄に、公式のモデレーター用コマンドを打つ(Twitch・Kick)。
 *   打つのは配信ページの入力欄=りんくのログイン中のアカウントの権限そのまま。拡張の権限は増えない。
 * - chat-menu: その人の最新のコメントの公式メニュー(⋮)を開く。選ぶのは本人(YouTube)。
 *   YouTube には外から打てるコマンドが無く、公式の API はアカウントの連携(新しい権限)が要るため。
 * - open-page: その人のページを開く(ブロックや通報はそのページのメニューから)。
 * - guide: 外から操作する公式の手段が無い。どこで操作するかだけ出す(ニコ生の配信用ブロック)。
 * - none: 何も出さない(ABEMA のように人のページが無い・匿名)。
 *
 * ★コマンドに入れるのは、そのサービスのログイン名の形をしている文字だけ(名前に「/」や空白を混ぜて
 *   別のコマンドを打たせない)。形が合わない人には chat-command を出さない。
 * @module moderationActions
 */

/** タイムアウトの長さ(分)。 */
export const MODERATION_TIMEOUT_MIN = 10;

/** @typedef {'timeout' | 'ban' | 'untimeout' | 'unban'} ModerationAction */
/** @typedef {'chat-command' | 'chat-menu' | 'open-page' | 'guide' | 'none'} ModerationHow */

/**
 * @typedef {{
 *   how: ModerationHow,
 *   name: string,
 *   loginRe?: RegExp,
 *   command?: (action: ModerationAction, login: string) => string,
 *   canUndo?: boolean,
 *   note: string,
 * }} ModerationRule
 */

/** @type {Readonly<Record<string, ModerationRule>>} */
export const MODERATION_RULES = Object.freeze({
  twitch: {
    how: 'chat-command',
    name: 'Twitch',
    loginRe: /^[a-z0-9_]{3,25}$/,
    // Twitch のチャットのコマンド。タイムアウトは秒。
    command: (action, login) =>
      action === 'timeout' ? `/timeout ${login} ${MODERATION_TIMEOUT_MIN * 60}`
        : action === 'ban' ? `/ban ${login}`
          : action === 'untimeout' ? `/untimeout ${login}`
            : `/unban ${login}`,
    canUndo: true,
    note: '配信者かモデレーターのアカウントでログインしているときだけ効きます。',
  },
  kick: {
    how: 'chat-command',
    name: 'Kick',
    loginRe: /^[A-Za-z0-9_]{2,25}$/,
    // Kick のチャットのコマンド。タイムアウトは分。タイムアウトの取り消しも /unban(Kick の案内)。
    command: (action, login) =>
      action === 'timeout' ? `/timeout ${login} ${MODERATION_TIMEOUT_MIN}`
        : action === 'ban' ? `/ban ${login}`
          : `/unban ${login}`,
    canUndo: true,
    note: '配信者かモデレーターのアカウントでログインしているときだけ送ります。',
  },
  youtube: {
    how: 'chat-menu',
    name: 'YouTube',
    note: 'YouTube のチャットで、その人の最新のコメントのメニューを開きます。配信者かモデレーターなら「ユーザーをタイムアウト」か「チャンネルでユーザーを非表示」が出るので選んでください(それ以外のアカウントでは「報告」「ブロック」だけです)。取り消しは YouTube Studio の「チャンネルの設定」から。',
  },
  niconico: {
    how: 'guide',
    name: 'ニコ生',
    note: 'ニコ生には外から操作する公式の手段がありません。放送ページのコメント一覧で、その人のコメントから「配信用ブロック」を選んでください。',
  },
  tiktok: { how: 'open-page', name: 'TikTok', note: 'その人のページを開きます。ブロックや通報はそのページのメニューから。' },
  twitcasting: { how: 'open-page', name: 'ツイキャス', note: 'その人のページを開きます。ブロックや通報はそのページのメニューから。' },
  showroom: { how: 'open-page', name: 'SHOWROOM', note: 'その人のページを開きます。ブロックや通報はそのページのメニューから。' },
  mixch: { how: 'open-page', name: 'ミクチャ', note: 'その人のページを開きます。ブロックや通報はそのページのメニューから。' },
  whowatch: { how: 'open-page', name: 'ふわっち', note: 'その人のページを開きます。ブロックや通報はそのページのメニューから。' },
  instagram: { how: 'open-page', name: 'Instagram', note: 'その人のページを開きます。ブロックや報告はそのページのメニューから。' },
  abema: { how: 'none', name: 'ABEMA', note: '' },
});

/**
 * @typedef {{ platform: string, login?: string, name?: string, url?: string, anonymous?: boolean }} ModerationTarget
 *   login: コマンドに使うログイン名(Twitch は login・Kick は username)
 *   name: 画面の名前(YouTube はチャットの名前の欄と同じ文字でメニューを探す)
 *   url: その人のページ
 */

/**
 * その人に出せる操作。
 * @param {ModerationTarget | null | undefined} target
 * @returns {{ how: ModerationHow, platformName: string, note: string, canUndo: boolean, url: string }}
 */
export function moderationPlanOf(target) {
  const rule = target ? MODERATION_RULES[String(target.platform || '')] : null;
  const none = { how: /** @type {ModerationHow} */ ('none'), platformName: rule?.name || '', note: '', canUndo: false, url: '' };
  if (!rule || !target || target.anonymous) return none;
  const url = safePageUrl(target.url);
  if (rule.how === 'chat-command') {
    if (!rule.loginRe?.test(String(target.login || ''))) return none;
    return { how: 'chat-command', platformName: rule.name, note: rule.note, canUndo: Boolean(rule.canUndo), url };
  }
  if (rule.how === 'chat-menu') {
    if (!String(target.name || '').trim()) return none;
    return { how: 'chat-menu', platformName: rule.name, note: rule.note, canUndo: false, url };
  }
  if (rule.how === 'open-page') {
    if (!url) return none;
    return { how: 'open-page', platformName: rule.name, note: rule.note, canUndo: false, url };
  }
  if (rule.how === 'guide') return { how: 'guide', platformName: rule.name, note: rule.note, canUndo: false, url };
  return none;
}

/**
 * チャットに打つコマンド。chat-command のサービスで、ログイン名の形が正しいときだけ。それ以外は ''。
 * @param {ModerationTarget | null | undefined} target
 * @param {ModerationAction} action
 */
export function moderationCommandOf(target, action) {
  if (!target || target.anonymous) return '';
  const rule = MODERATION_RULES[String(target.platform || '')];
  if (!rule || rule.how !== 'chat-command' || !rule.command) return '';
  if (!['timeout', 'ban', 'untimeout', 'unban'].includes(action)) return '';
  const login = String(target.login || '');
  if (!rule.loginRe?.test(login)) return '';
  return rule.command(action, login);
}

/**
 * 届いたコマンドが、この表から作れる形か(受け手のページ側の最後の確かめ)。
 * @param {string} platform
 * @param {unknown} text
 */
export function isModerationCommandText(platform, text) {
  const t = String(text || '');
  const m = t.match(/^\/(timeout|ban|untimeout|unban) (\S+)(?: \d+)?$/);
  if (!m) return false;
  return moderationCommandOf({ platform, login: m[2] }, /** @type {ModerationAction} */ (m[1])) === t;
}

/** 確かめの窓の文。 @param {ModerationAction} action @param {string} who */
export function moderationConfirmText(action, who) {
  const w = who || 'この人';
  if (action === 'timeout') return `${w} を ${MODERATION_TIMEOUT_MIN} 分タイムアウトしますか？`;
  if (action === 'ban') return `${w} を BAN しますか？`;
  if (action === 'untimeout') return `${w} のタイムアウトを取り消しますか？`;
  return `${w} の BAN を取り消しますか？`;
}

/** @param {unknown} u */
function safePageUrl(u) {
  const s = String(u || '');
  return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : '';
}
