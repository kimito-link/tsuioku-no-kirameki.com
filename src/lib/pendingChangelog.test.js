import { describe, it, expect } from 'vitest';
import {
  parsePendingNote,
  combinePendingNotes,
  nextVersion,
  jstDate,
  applyVersionJson,
  insertChangelogEntry,
  updateLpIndex,
  readVersions,
  isUserFacingPath,
  judgePrVersionPolicy,
  isReleaseBotPullRequest,
  planReleaseRetry,
  LABEL_STACKED,
  LABEL_NO_CHANGELOG,
  RELEASE_BOT_LOGIN,
  RELEASE_BOT_USER_ID,
  RELEASE_COMMIT_MARK
} from './pendingChangelog.js';

const ITEM = '動画の上に、盛り上がりの数字と関連する数字が並ぶようになりました';
const note = (summary, platforms, items = [ITEM]) =>
  `---\nsummary: ${summary}\n${platforms ? `platforms: ${platforms}\n` : ''}---\n${items.map((t) => `- ${t}`).join('\n')}\n`;

describe('parsePendingNote', () => {
  it('summary・platforms・項目を読む（CRLF でも同じ）', () => {
    const r = parsePendingNote(note('盛り上がりの数字が出ます', 'youtube, niconico').replace(/\n/g, '\r\n'));
    expect(r.violations).toEqual([]);
    expect(r.note).toEqual({ summary: '盛り上がりの数字が出ます', platforms: ['youtube', 'niconico'], items: [ITEM] });
  });

  it('platforms を書かなければ全サービス共通（欄そのものが無い）', () => {
    const r = parsePendingNote(note('盛り上がりの数字が出ます'));
    expect(r.note && 'platforms' in r.note).toBe(false);
  });

  it('changelog と同じ決まりで赤にする（35 字・20 字・開発者語・platforms・枠なし）', () => {
    expect(parsePendingNote(note('あ'.repeat(36))).violations.join()).toMatch(/35/);
    expect(parsePendingNote(note('一言', '', ['短い'])).violations.join()).toMatch(/短すぎる/);
    expect(parsePendingNote(note('一言', 'nico')).violations.join()).toMatch(/知らない ID/);
    expect(parsePendingNote(note('一言', 'all, kick')).violations.join()).toMatch(/all/);
    expect(parsePendingNote(note('一言', '', [])).violations.join()).toMatch(/items/);
    expect(parsePendingNote('- だけの行').violations.join()).toMatch(/---/);
  });
});

describe('combinePendingNotes', () => {
  it('名前順に並べ、一言は先頭・項目はすべて・README は読まない', () => {
    const r = combinePendingNotes([
      { name: 'b.md', text: note('二つ目', 'kick', ['キックの視聴者数が正しく出るようになりました']) },
      { name: 'README.md', text: 'ここは説明' },
      { name: 'a.md', text: note('一つ目', 'youtube') }
    ]);
    expect(r.violations).toEqual([]);
    expect(r.used).toEqual(['a.md', 'b.md']);
    expect(r.entry).toEqual({ summary: '一つ目', platforms: ['youtube', 'kick'], items: [ITEM, 'キックの視聴者数が正しく出るようになりました'] });
  });

  it('1 件でも全サービス共通なら platforms を書かない。all があれば all だけ', () => {
    expect(combinePendingNotes([{ name: 'a.md', text: note('一', 'youtube') }, { name: 'b.md', text: note('二') }]).entry).not.toHaveProperty('platforms');
    expect(combinePendingNotes([{ name: 'a.md', text: note('一', 'youtube') }, { name: 'b.md', text: note('二', 'all') }]).entry?.platforms).toEqual(['all']);
  });

  it('1 件でも不合格ならまとめない（版を付けない）', () => {
    const r = combinePendingNotes([{ name: 'a.md', text: note('一') }, { name: 'b.md', text: note('一', 'nico') }]);
    expect(r.entry).toBeNull();
    expect(r.violations.join()).toMatch(/^b\.md:/);
  });
});

describe('版の書き換え', () => {
  it('nextVersion は末尾だけ 1 つ進める。形が違えば投げる', () => {
    expect(nextVersion('0.1.2372')).toBe('0.1.2373');
    expect(() => nextVersion('v1')).toThrow();
  });

  it('jstDate は日本時間の日付（UTC 15 時は翌日）', () => {
    expect(jstDate(new Date('2026-12-04T15:00:00Z'))).toBe('2026-12-05');
  });

  it('applyVersionJson は最初の version だけを差し替え、整形を残す', () => {
    const src = '{\n  "name": "x",\n  "version": "0.1.1",\n  "dep": { "version": "9.9.9" }\n}\n';
    expect(applyVersionJson(src, '0.1.2')).toBe(src.replace('0.1.1', '0.1.2'));
    expect(() => applyVersionJson('{}', '0.1.2')).toThrow();
  });

  it('insertChangelogEntry は先頭に入れ、readVersions が読める形にする', () => {
    const src = "export const EXTENSION_CHANGELOG = Object.freeze([\n  Object.freeze({\n    version: '0.1.1',\n  }),\n]);\n";
    const out = insertChangelogEntry(src, { version: '0.1.2', date: '2026-12-04', summary: "it's", platforms: ['youtube'], items: [ITEM] });
    expect(out).toContain("summary: 'it\\'s'");
    expect(out).toContain("platforms: Object.freeze(['youtube'])");
    expect(readVersions({ packageJson: '{"version":"0.1.2"}', manifestJson: '', changelogJs: out })).toEqual({ package: '0.1.2', manifest: null, changelog: '0.1.2' });
  });

  it('updateLpIndex は箱・直近一覧（前の版を先頭へ・数は同じ）・フッター・meta をそろえる', () => {
    const lp = [
      '<meta name="description" content="追憶（v0.1.1）">',
      '<section data-whats-new-version="0.1.1">',
      '<a class="lp-whats-new-box__ver" href="/changelog.html#v0.1.1"><strong>v0.1.1</strong></a>',
      '<span data-whats-new-summary>前の一言</span>',
      '<ul class="lp-whats-new-box__items" data-whats-new-items>',
      '  <li>前の項目</li>',
      '</ul>',
      '<ul class="lp-whats-new-recent">',
      '  <li data-whats-new-recent="0.1.0"><a href="/changelog.html#v0.1.0"><strong>v0.1.0</strong></a> 零</li>',
      '  <li data-whats-new-recent="0.0.9"><a href="/changelog.html#v0.0.9"><strong>v0.0.9</strong></a> 九</li>',
      '</ul>',
      '<footer data-part="footer" data-version="0.1.1"></footer>'
    ].join('\n');
    const out = updateLpIndex(lp, { version: '0.1.2', summary: '新しい<一言>', items: [ITEM] });
    expect(out).toContain('content="追憶（v0.1.2）"');
    expect(out).toContain('data-whats-new-version="0.1.2"');
    expect(out).toContain('#v0.1.2"><strong>v0.1.2</strong>');
    expect(out).toContain('<span data-whats-new-summary>新しい&lt;一言&gt;</span>');
    expect(out).toContain(`  <li>${ITEM}</li>`);
    expect(out).not.toContain('前の項目');
    expect(out).toMatch(/data-whats-new-recent="0\.1\.1"><a href="\/changelog\.html#v0\.1\.1"><strong>v0\.1\.1<\/strong><\/a> 前の一言<\/li>\n {2}<li data-whats-new-recent="0\.1\.0"/);
    expect(out).not.toContain('0.0.9');
    expect(out).toContain('data-part="footer" data-version="0.1.2"');
  });

  it('updateLpIndex は印が見つからなければ投げる（黙って半端に書かない）', () => {
    expect(() => updateLpIndex('<p>なにもない</p>', { version: '0.1.2', summary: 'x', items: [ITEM] })).toThrow();
  });
});

describe('judgePrVersionPolicy', () => {
  const same = { package: '0.1.1', manifest: '0.1.1', changelog: '0.1.1' };
  const base = { baseRef: 'master', labels: [], changedFiles: ['src/lib/a.js'], baseVersions: same, headVersions: same, addedNotes: [{ name: '.pending-changelog/a.md', text: note('一言') }] };

  it('メモありで版を変えていない master 向けの PR は通る', () => {
    expect(judgePrVersionPolicy(base)).toMatchObject({ ok: true, violations: [] });
  });

  it('master 向けで版を上げていたら赤', () => {
    const r = judgePrVersionPolicy({ ...base, headVersions: { ...same, package: '0.1.2' } });
    expect(r.ok).toBe(false);
    expect(r.violations.join()).toMatch(/package の版/);
  });

  it('利用者に届くファイルを変えてメモが無ければ赤。no-changelog ラベルなら通る', () => {
    expect(judgePrVersionPolicy({ ...base, addedNotes: [] }).ok).toBe(false);
    expect(judgePrVersionPolicy({ ...base, addedNotes: [], labels: [LABEL_NO_CHANGELOG] }).ok).toBe(true);
  });

  it('テスト・文書・CI だけの PR はメモが要らない', () => {
    expect(judgePrVersionPolicy({ ...base, addedNotes: [], changedFiles: ['src/lib/a.test.js', 'docs/x.md', '.github/workflows/ci.yml'] }).ok).toBe(true);
  });

  it('メモが不合格なら赤（ラベルでも許さない）', () => {
    const r = judgePrVersionPolicy({ ...base, labels: [LABEL_NO_CHANGELOG], addedNotes: [{ name: '.pending-changelog/a.md', text: note('一言', 'nico') }] });
    expect(r.ok).toBe(false);
  });

  it('向き先が master 以外は赤。stacked-pr ラベルのときだけ通る', () => {
    expect(judgePrVersionPolicy({ ...base, baseRef: 'feat/x' }).ok).toBe(false);
    expect(judgePrVersionPolicy({ ...base, baseRef: 'feat/x', labels: [LABEL_STACKED] }).ok).toBe(true);
  });

  const bot = {
    authorLogin: RELEASE_BOT_LOGIN,
    authorId: RELEASE_BOT_USER_ID,
    title: `chore(release): 0.1.2 ${RELEASE_COMMIT_MARK}`
  };
  const bumped = { ...base, headVersions: { package: '0.1.2', manifest: '0.1.2', changelog: '0.1.2' }, addedNotes: [] };

  it('release-bot 自身の PR（login と user id と題名の印）だけ版上げを許す', () => {
    expect(isReleaseBotPullRequest(bot)).toBe(true);
    const r = judgePrVersionPolicy({ ...bumped, ...bot });
    expect(r.ok).toBe(true);
    expect(r.violations).toEqual([]);
    expect(r.notes.join()).toMatch(/対象外/);
  });

  it('題名に印があっても人間の PR は版上げで赤。login だけ・id だけでも通さない', () => {
    expect(judgePrVersionPolicy({ ...bumped, ...bot, authorLogin: 'someone' }).ok).toBe(false);
    expect(judgePrVersionPolicy({ ...bumped, ...bot, authorId: 1 }).ok).toBe(false);
    expect(judgePrVersionPolicy({ ...bumped, ...bot, title: 'chore(release): 0.1.2' }).ok).toBe(false);
    expect(judgePrVersionPolicy({ ...bumped, title: bot.title }).ok).toBe(false);
    expect(isReleaseBotPullRequest({ authorLogin: RELEASE_BOT_LOGIN, authorId: RELEASE_BOT_USER_ID, title: 'ただの更新' })).toBe(false);
  });

  it('master が進んでいたら取り直し、同じ先頭なら PR を作る', () => {
    expect(planReleaseRetry({ builtFromSha: 'aaa', masterSha: 'bbb' }).action).toBe('publish-behind');
    expect(planReleaseRetry({ builtFromSha: '', masterSha: 'bbb' }).action).toBe('retry');
    expect(planReleaseRetry({ builtFromSha: 'aaa', masterSha: 'aaa' }).action).toBe('publish');
  });

  it('isUserFacingPath: src と extension* は数え、テスト・dist・md は数えない', () => {
    expect(isUserFacingPath('src/lib/a.js')).toBe(true);
    expect(isUserFacingPath('extension-youtube/src/x.js')).toBe(true);
    expect(isUserFacingPath('extension/manifest.json')).toBe(true);
    expect(isUserFacingPath('extension/dist/a.js')).toBe(false);
    expect(isUserFacingPath('src/lib/a.test.js')).toBe(false);
    expect(isUserFacingPath('scripts/x.mjs')).toBe(false);
  });
});
