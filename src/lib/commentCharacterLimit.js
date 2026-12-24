/** @type {Readonly<Record<string, number>>} */
const OFFICIAL_LIMITS = Object.freeze({
  niconico: 75,
  twitcasting: 140,
  youtube: 200,
  twitch: 500,
});

/** @type {ReadonlyArray<[string, readonly string[]]>} */
const PLATFORM_HOSTS = [
  ['niconico', ['nicovideo.jp', 'niconico.jp']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['twitch', ['twitch.tv']],
  ['kick', ['kick.com']],
  ['twitcasting', ['twitcasting.tv']],
  ['whowatch', ['whowatch.tv']],
  ['showroom', ['showroom-live.com']],
  ['mixch', ['mixch.tv']],
  ['tiktok', ['tiktok.com']],
  ['abema', ['abema.tv']],
  ['instagram', ['instagram.com']],
];

const LIMIT_ATTRIBUTES = ['maxlength', 'data-maxlength', 'data-max-length', 'data-max-characters'];
const COMMENT_FIELD_HINT = /comment|chat|message|発言|コメント|チャット|メッセージ/i;

/**
 * @param {string} value
 * @returns {number | null}
 */
function positiveLimit(value) {
  const parsed = Number.parseInt(String(value || '').trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * @param {Element} el
 * @returns {number | null}
 */
function fieldLimit(el) {
  for (const attr of LIMIT_ATTRIBUTES) {
    const value = el.getAttribute(attr);
    if (value === null) continue;
    const limit = positiveLimit(value);
    if (limit !== null) return limit;
  }
  const propertyLimit = Number(/** @type {HTMLInputElement | HTMLTextAreaElement} */ (el).maxLength);
  return Number.isInteger(propertyLimit) && propertyLimit > 0 ? propertyLimit : null;
}

/**
 * @param {Element} el
 * @returns {boolean}
 */
function isCommentField(el) {
  const form = el.closest('form, [role="form"]');
  const metadata = [
    el.getAttribute('placeholder'),
    el.getAttribute('aria-label'),
    el.getAttribute('name'),
    el.getAttribute('id'),
    el.getAttribute('title'),
    el.getAttribute('data-placeholder'),
    el.getAttribute('data-testid'),
    String(el.getAttribute('class') || ''),
    form?.getAttribute('aria-label'),
    form?.getAttribute('name'),
    String(form?.getAttribute('class') || ''),
  ].join(' ');
  return COMMENT_FIELD_HINT.test(metadata);
}

/**
 * Read a limit only from a comment-like official editable field. Ambiguous pages are
 * left to the known platform limit rather than borrowing a cap from an unrelated form.
 * @param {Document} doc
 * @returns {number | null}
 */
export function readOfficialCommentMaxLength(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return null;
  const fields = [];
  for (const el of Array.from(doc.querySelectorAll(
    'textarea[maxlength], input[maxlength], [contenteditable="true"][maxlength], ' +
      'textarea[data-maxlength], input[data-maxlength], [contenteditable="true"][data-maxlength], ' +
      'textarea[data-max-length], input[data-max-length], [contenteditable="true"][data-max-length], ' +
      'textarea[data-max-characters], input[data-max-characters], [contenteditable="true"][data-max-characters]'
  ))) {
    if (el.closest('.nlsb-compose, .nl-comment-compose')) continue;
    const limit = fieldLimit(el);
    if (limit !== null) fields.push({ el, limit });
  }
  const labeled = fields.filter(({ el }) => isCommentField(el));
  if (labeled.length === 1) return labeled[0].limit;
  if (labeled.length > 1) {
    const focused = labeled.filter(({ el }) => el === doc.activeElement);
    return focused.length === 1 ? focused[0].limit : null;
  }
  return null;
}

/**
 * @param {string} platform
 * @param {Document} doc
 * @returns {string}
 */
function normalizedPlatform(platform, doc) {
  const raw = String(platform || '').trim().toLowerCase();
  /** @type {Record<string, string>} */
  const aliases = {
    nico: 'niconico',
    nicovideo: 'niconico',
    twicas: 'twitcasting',
    'twit-casting': 'twitcasting',
    mx: 'mixch',
    'mix-channel': 'mixch',
    sr: 'showroom',
    ww: 'whowatch',
  };
  if (aliases[raw]) return aliases[raw];
  if (/^(niconico|youtube|twitch|kick|twitcasting|whowatch|showroom|mixch|tiktok|abema|instagram)$/.test(raw)) return raw;
  const host = String(doc?.location?.hostname || '').toLowerCase();
  for (const [id, domains] of PLATFORM_HOSTS) {
    if (domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) return id;
  }
  return '';
}

/**
 * The official field's explicit limit takes precedence. Numeric defaults are limited
 * to known official caps; unknown services intentionally return null.
 * @param {Document} doc
 * @param {string} [platform]
 * @returns {number | null}
 */
export function resolveCommentCharacterLimit(doc, platform = '') {
  const nativeLimit = readOfficialCommentMaxLength(doc);
  if (nativeLimit !== null) return nativeLimit;
  const id = normalizedPlatform(platform, doc);
  return Object.prototype.hasOwnProperty.call(OFFICIAL_LIMITS, id) ? OFFICIAL_LIMITS[id] : null;
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement} input
 * @param {HTMLElement} counter
 * @param {number | null} [limit]
 */
export function paintCommentCharacterCounter(input, counter, limit = input?.maxLength) {
  const max = Number.isInteger(limit) && Number(limit) > 0 ? Number(limit) : null;
  if (max === null) {
    counter.hidden = true;
    counter.textContent = '';
    return;
  }
  const remaining = Math.max(0, max - String(input.value || '').length);
  counter.hidden = false;
  counter.textContent = `残り ${remaining}`;
  counter.setAttribute('aria-label', `残り ${remaining}文字`);
  counter.title = `あと${remaining}文字入力できます`;
}
