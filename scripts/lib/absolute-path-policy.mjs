import { createHash } from 'node:crypto';

const TOKEN_END = new Set(['"', "'", '`', '<', '>', '(', ')', '[', ']']);
const KINDS = new Set(['windows-drive', 'unc', 'file-uri', 'unix-root']);
const START = /file:\/\/(?=\/?[^/\s"'`<>])|\\{2,}\?\\+[A-Za-z]:\\+|[A-Za-z]:(?:\\+|\/+)|\\{2,}[\p{L}\p{N}_.-]+\\+|\/[A-Za-z]\/(?=(?:Users|Windows|Program Files|ProgramData|tmp|temp)(?:\/|$))|\/(?:Users|home|tmp|private|Volumes|mnt|media|workspace|workspaces|root|opt|etc|var|usr|srv|Applications|Library|System|bin|sbin|dev|proc|run)(?=\/|$|[\s"'`])/giu;
// One backslash then u/x and hex digits is a JS string escape (esbuild writes non-ASCII as \uXXXX), not a separator.
const JS_ESCAPE_AFTER_DRIVE = /^(?:u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]{1,6}\}|x[0-9A-Fa-f]{2})/;
const WEB_URI = /(?:https?|chrome-extension|moz-extension|chrome|data):[^\s"'`<>]+/gi;

/** Machine-local paths only; web origins and ordinary root-relative web routes are not filesystem paths. */
export function findAbsolutePaths(text) {
  if (typeof text !== 'string') throw new Error('Expected text');
  const findings = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const urls = [...line.matchAll(new RegExp(WEB_URI.source, WEB_URI.flags))].map((m) => [m.index, m.index + m[0].length]);
    const re = new RegExp(START.source, START.flags);
    let m;
    let urlIndex = 0;
    while ((m = re.exec(line))) {
      const start = m.index;
      while (urlIndex < urls.length && urls[urlIndex][1] <= start) urlIndex++;
      if (urlIndex < urls.length && start >= urls[urlIndex][0] && start < urls[urlIndex][1]) continue;
      const prev = line[start - 1] || '';
      let kind;
      if (m[0].toLowerCase().startsWith('file:')) kind = 'file-uri';
      else if (m[0].startsWith('\\')) kind = 'unc';
      else if (m[0].startsWith('/')) kind = 'unix-root';
      else kind = 'windows-drive';
      if (kind === 'unc' && (prev === '"' || prev === "'")) {
        const parts = m[0].match(/^(\\+)[^\\]+(\\+)$/);
        if (parts && parts[1].length < 2 * parts[2].length) continue;
      }
      if (kind === 'unix-root' && /[\w:/]/.test(prev)) continue;
      // Mac のホームは大文字の Users。小文字の users は API の URL の一部(ふわっちの users の下のプロフィール、ミクチャの users の下の ranking)で、機械のパスではない。
      if (kind === 'unix-root' && /^\/(?:[A-Za-z]\/)?us[e]rs(?:\/|$)/.test(m[0])) continue;
      if (kind === 'windows-drive' && /[\w.+-]/.test(prev)) continue;
      // Only a lone backslash can be the escape's own; two or more leave an escaped, real separator before it.
      if (kind === 'windows-drive' && m[0].length === 3 && m[0][2] === '\\'
          && JS_ESCAPE_AFTER_DRIVE.test(line.slice(start + 3))) continue;
      // A forward slash after a ternary/object key in minified JS is commonly a regex, not a drive.
      if (kind === 'windows-drive' && m[0].includes('/') && prev && !/[\s"'`(=<]/.test(prev)) continue;
      if (kind === 'windows-drive' && m[0].includes('/') && !/["'`]/.test(prev) && line.slice(0, start).includes('?')
          && /^\/(?:\\.|[^/\r\n])+\/[dgimsuvy]*\.(?:test|exec|source|flags)\b/.test(line.slice(start + 2))) continue;
      let end = start + m[0].length;
      const quote = /["'`]/.test(prev) ? prev : '';
      while (end < line.length) {
        const ch = line[end];
        let escaped = false;
        if (quote && ch === quote) { let n = end - 1; while (n >= start && line[n] === String.fromCharCode(92)) { escaped = !escaped; n--; } }
        if (quote ? ch === quote && !escaped : (/\s/.test(ch) || TOKEN_END.has(ch))) break;
        end++;
      }
      findings.push({ line: i + 1, column: start + 1, kind, value: line.slice(start, end) });
      re.lastIndex = end;
    }
  }
  return findings;
}

export const pathHash = (value) => createHash('sha256').update(value).digest('hex');
const keyOf = (entry) => JSON.stringify([entry.file, entry.kind, entry.pathHash]);
export function occurrenceCounts(files) {
  const counts = new Map();
  for (const { file, text } of files) {
    for (const hit of findAbsolutePaths(text)) {
      const entry = { file, kind: hit.kind, pathHash: pathHash(hit.value) };
      const key = keyOf(entry);
      if (!counts.has(key)) counts.set(key, { ...entry, count: 0, locations: [] });
      const row = counts.get(key);
      row.count++;
      row.locations.push({ line: hit.line, column: hit.column });
    }
  }
  return counts;
}

export function validatePathBaseline(baseline) {
  if (!baseline || baseline.schemaVersion !== 1 || !Array.isArray(baseline.entries)
      || typeof baseline.approvedSourceCommit !== 'string' || !/^[a-f0-9]{40}$/.test(baseline.approvedSourceCommit)) throw new Error('Invalid absolute-path baseline');
  const seen = new Set();
  for (const entry of baseline.entries) {
    if (!entry || typeof entry.file !== 'string' || !entry.file || entry.file.startsWith('/') || entry.file.includes('\\')
        || entry.file.split('/').some((part) => !part || part === '.' || part === '..')
        || /^[A-Za-z]:/.test(entry.file) || !KINDS.has(entry.kind) || !/^[a-f0-9]{64}$/.test(entry.pathHash)
        || !Number.isSafeInteger(entry.count) || entry.count < 1) throw new Error('Invalid absolute-path baseline entry');
    const key = keyOf(entry);
    if (seen.has(key)) throw new Error('Duplicate absolute-path baseline entry');
    seen.add(key);
  }
  return baseline;
}

export function judgeAbsolutePaths(files, baseline) {
  validatePathBaseline(baseline);
  const actual = occurrenceCounts(files);
  const approved = new Map(baseline.entries.map((entry) => [keyOf(entry), entry]));
  const issues = [];
  for (const [key, entry] of actual) {
    const allowed = approved.get(key)?.count || 0;
    if (entry.count > allowed) issues.push({ ...entry, type: 'new-or-increased', allowed });
  }
  // Removed values must also be removed from the ledger; dormant exceptions must not accumulate.
  for (const [key, entry] of approved) {
    const count = actual.get(key)?.count || 0;
    if (count < entry.count) issues.push({ file: entry.file, kind: entry.kind, pathHash: entry.pathHash, count, allowed: entry.count, locations: [], type: 'stale-baseline' });
  }
  return issues;
}
