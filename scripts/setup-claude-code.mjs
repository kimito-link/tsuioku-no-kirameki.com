#!/usr/bin/env node
// Merge the tracked project template; preserve permissions and unrelated hooks.
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), '.claude');
const agentsDir = path.join(dir, 'agents');
const TOOL_MARKUP_LINE_RE =
  /^\s*<\/?(?:content|invoke|parameter|tool_use|function_calls?)\b[^>]*>\s*$/gim;

function repairAgentDefinitions() {
  if (!fs.existsSync(agentsDir)) return;
  for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const agentPath = path.join(agentsDir, entry.name);
    const current = fs.readFileSync(agentPath, 'utf8');
    const repaired = current
      .replace(TOOL_MARKUP_LINE_RE, '')
      .replace(/\r?\n{3,}$/g, '\n');
    if (repaired !== current) {
      fs.writeFileSync(agentPath, repaired, 'utf8');
      console.log('Removed invalid tool markup:', agentPath);
    }
  }
}


repairAgentDefinitions();
const target = path.join(dir, 'settings.json');
const template = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json.example'), 'utf8'));
const original = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
const current = original ? JSON.parse(original.replace(/^\uFEFF/, '')) : {};
const next = { ...current, bashOutputMaxChars: template.bashOutputMaxChars, hooks: { ...current.hooks } };
for (const [event, groups] of Object.entries(template.hooks)) {
  const existing = next.hooks[event] || [];
  const additions = groups.filter(group => !existing.some(old => JSON.stringify(old) === JSON.stringify(group)));
  next.hooks[event] = [...existing, ...additions];
}
const serialized = JSON.stringify(next, null, 2) + '\n';
if (original !== serialized) {
  if (original !== null) fs.copyFileSync(target, `${target}.before-context-budget-${Date.now()}.json`, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(target, serialized, 'utf8');
}
console.log('Project context guard installed; permissions and unrelated hooks preserved.');
console.log('Run npm run claude:preflight before starting a fresh session.');
