import { setTextWithLoading } from '../lib/loadingMark.js';
import { KEY_VOICE_ASSIGNMENTS } from '../lib/voiceKeys.js';
import { voiceAssignmentMap, voiceSpeakerKeyForItem } from '../lib/voiceAssignment.js';
import { listVoicevoxStyles } from '../lib/voicevoxClient.js';

// 同じ画面で続けて選んでも、後の保存が先の保存を追い越さない。
let writes = Promise.resolve();

/**
 * 人物詳細内の標準select。人物の切替後に返った応答は元の要素だけに反映する。
 * @param {{ userId?: unknown, nickname?: unknown }} who
 * @param {{ document?: Document, storageGet?: (key: string) => Promise<any>, storageSet?: (items: Record<string, unknown>) => Promise<unknown>, listStyles?: () => Promise<{ id: number, name: string }[]> }} deps
 */
export function createVoicePersonSelect(who, deps = {}) {
  const doc = deps.document || document;
  const storageGet = deps.storageGet || ((key) => chrome.storage.local.get(key));
  const storageSet = deps.storageSet || ((items) => chrome.storage.local.set(items));
  const loadStyles = deps.listStyles || listVoicevoxStyles;
  const key = voiceSpeakerKeyForItem(who);
  const label = doc.createElement('label');
  label.className = 'nlsb-voice-select';
  label.append('声 ');
  const select = doc.createElement('select');
  select.disabled = true;
  const auto = doc.createElement('option');
  auto.value = '';
  auto.textContent = '自動';
  select.append(auto);
  const note = doc.createElement('span');
  setTextWithLoading(note, '話者一覧を取得中');
  label.append(select, note);
  /** @type {{ id: number, name: string }[]} */
  let styles = [];
  void Promise.resolve().then(() => Promise.all([loadStyles(), storageGet(KEY_VOICE_ASSIGNMENTS)])).then(([available, bag]) => {
    styles = available.filter((s) => s && Number.isInteger(s.id) && s.id >= 0 && typeof s.name === 'string' && s.name.trim());
    if (!styles.length) { setTextWithLoading(note, 'VOICEVOXの話者一覧を取得できません'); return; }
    const saved = voiceAssignmentMap(bag?.[KEY_VOICE_ASSIGNMENTS])[key];
    for (const style of styles) {
      const option = doc.createElement('option');
      option.value = String(style.id);
      option.textContent = style.name;
      select.append(option);
    }
    const selected = styles.some((s) => s.id === saved?.styleId);
    select.value = selected ? String(saved.styleId) : '';
    select.disabled = false;
    setTextWithLoading(note, saved && !selected ? '指定した声が見つかりません' : '');
  }).catch(() => { setTextWithLoading(note, 'VOICEVOXの話者一覧を取得できません'); });
  select.addEventListener('change', () => {
    const value = select.value;
    if (value !== '' && !styles.some((s) => String(s.id) === value)) return;
    setTextWithLoading(note, '保存中');
    writes = writes.catch(() => {}).then(async () => {
      const bag = await storageGet(KEY_VOICE_ASSIGNMENTS);
      const assignments = { ...voiceAssignmentMap(bag?.[KEY_VOICE_ASSIGNMENTS]) };
      if (value === '') delete assignments[key];
      else assignments[key] = { styleId: Number(value), pitchOffset: 0, speedOffset: 0 };
      await storageSet({ [KEY_VOICE_ASSIGNMENTS]: assignments });
      setTextWithLoading(note, '');
    }).catch(() => { setTextWithLoading(note, '声を保存できませんでした'); });
  });
  return label;
}
