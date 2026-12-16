// Repair only the observed missing separator. Never remove a hook or run it.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export function repairSettings(settings, exists = fs.existsSync) {
  const next = structuredClone(settings);
  let repaired = 0;
  for (const event of ['PostToolUse', 'PostToolUseFailure']) {
    for (const group of next.hooks?.[event] || []) {
      for (const hook of group.hooks || []) {
        if (hook.type !== 'command' || typeof hook.command !== 'string') continue;
        // Match a quoted file operand, never arbitrary command text.
        hook.command = hook.command.replace(/"([^"\r\n]+[\\/]kimito-link-reply-suggest[\\/]\.artifacts[\\/]agent-health-updates[\\/]hook\.cjs)"/g, (quoted, file) => {
          if (exists(file)) return quoted;
          const fixed = file.replace(/(\u30c7\u30b9\u30af\u30c8\u30c3\u30d7)(Resilio)([\\/])/, '$1/$2$3');
          if (fixed === file || !exists(fixed)) throw new Error('Known health hook target is missing; restore the target before retrying. No settings were written.');
          repaired++;
          return `"${fixed}"`;
        });
      }
    }
  }
  return { settings: next, repaired };
}

export function main(args = process.argv.slice(2)) {
  const target = path.join(os.homedir(), '.claude', 'settings.json');
  if (!fs.existsSync(target)) { console.log('[health-hook] No user settings; nothing to repair'); return 0; }
  try {
    const original = fs.readFileSync(target, 'utf8');
    const result = repairSettings(JSON.parse(original.replace(/^\uFEFF/, '')));
    if (!result.repaired) { console.log('[health-hook] No malformed health hook'); return 0; }
    if (!args.includes('--apply')) {
      console.error(`[health-hook] ${result.repaired} broken paths found; run npm run repair:claude-hook -- --apply to preserve a backup and repair them.`);
      return 1;
    }
    // Preserve exact original bytes, refuse concurrent edits, never delete anything.
    const backup = `${target}.before-health-hook-${Date.now()}.json`;
    fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
    if (fs.readFileSync(target, 'utf8') !== original) throw new Error('Settings changed concurrently; stopped without overwriting them.');
    fs.writeFileSync(target, JSON.stringify(result.settings, null, 2) + '\n', 'utf8');
    console.log(`[health-hook] Repaired ${result.repaired} paths; original preserved in ${path.basename(backup)}`);
    return 0;
  } catch (error) { console.error(`[health-hook] BLOCKED: ${error.message}`); return 1; }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
