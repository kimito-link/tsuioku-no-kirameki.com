import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SINGLE_SOURCE_RULES, findScattered } from './single-source-rules.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'extension-youtube/src'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => /\.m?js$/.test(f) && !/\.test\.js$/.test(f) && existsSync(join(root, f)))
  .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));

describe('1か所だけに置く決まり', () => {
  it.each(SINGLE_SOURCE_RULES)('$id: $what', (rule) => {
    expect(existsSync(join(root, rule.canonical))).toBe(true);
    expect(findScattered(rule, files), `${rule.canonical} を使ってください`).toEqual([]);
  });

  it.each(SINGLE_SOURCE_RULES)('$id: 正本の外に書くと、場所を名指しする', (rule) => {
    const bad = {
      'chat-send-confirm': "return { ok, reason: ok ? '' : 'still-in-box' };",
      'shared-diag-save': 'void chrome.storage.local.set({ yt_diag_zz_chat: snap });',
      'comment-before-open': 'if (row.skipVoice === true) return false;',
      'profile-cache-writer': 'await storageSetSafe({ [KEY_USER_COMMENT_PROFILE_CACHE]: popupUserCommentProfileMap });',
      'influence-read': 'const n = readInfluenceCount(map, key, Date.now());',
      'comment-person': "const uid = c.userId || `anon:${(c.commentNo || '').slice(0, 12)}`;",
      'influence-rank': 'people.sort((a, b) => b.followerCount - a.followerCount);',
      'influence-badge': "tag.className = 'nl-influence-tag is-quiet';",
      'negative-visibility': 'const items = buildSupportActivityTimeline(comments, gifts);',
      'face-on-error': 'img.onerror = () => { img.hidden = true; };',
      'nico-anonymous-id': 'const anon = /^a:/.test(uid);',
      'nico-anonymous-number': 'const name = `匿名${n}`;',
      'yt-channel-url': 'a.href = `https://www.youtube.com/channel/${id}`;',
      'video-person-page': 'return { id, channelUrl: igProfileUrl(handle) };',
      'video-person-name': "const name = fromAria.replace(/^@/, '').slice(0, 80);",
      'loading-mark': "status.textContent = '読み込み中…';",
      'face-person-key': 'img.src = guard.pickDisplaySrc(row.avatarUrl);',
      'x-intent-url': 'chrome.tabs.create({ url: `https://x.com/intent/post?text=${t}` });',
    }[rule.id];
    expect(bad, 'この決まりの悪い例を足してください').toBeTruthy();
    expect(findScattered(rule, [{ file: 'src/new-screen.js', text: `\n${bad}` }])).toEqual(['src/new-screen.js:2']);
  });
});
