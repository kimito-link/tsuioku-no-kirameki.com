import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_KNOWN_FLAKE_RETRIES = 3;
const root = fileURLToPath(new URL('../../', import.meta.url));

export function validateFlakeRegistry(registry) {
  if (!registry || registry.schemaVersion !== 1 || registry.maxRetries !== MAX_KNOWN_FLAKE_RETRIES || !Array.isArray(registry.tests)) {
    throw new Error('Invalid known-flake registry (maximum retries must be 3)');
  }
  const seen = new Set();
  for (const entry of registry.tests) {
    if (!entry || typeof entry.file !== 'string' || !/^tests\/e2e\/[\w/-]+\.spec\.js$/.test(entry.file)
        || entry.file.split('/').includes('..') || typeof entry.title !== 'string' || !entry.title.trim()
        || typeof entry.reason !== 'string' || !entry.reason.trim()) throw new Error('Invalid known-flake entry');
    const key = JSON.stringify([entry.file, entry.title]);
    if (seen.has(key)) throw new Error('Duplicate known-flake entry');
    seen.add(key);
  }
  return registry;
}

export const knownFlakeRegistry = validateFlakeRegistry(JSON.parse(readFileSync(new URL('../../tests/e2e/known-flakes.json', import.meta.url), 'utf8')));

export function retriesForTest(registry, file, title) {
  validateFlakeRegistry(registry);
  return registry.tests.some((entry) => entry.file === file && entry.title === title) ? registry.maxRetries : 0;
}

/** Exact registry lookup; declarations stay in the spec so CLI file filters and locations are preserved. */
export function knownFlakeRetries(metaUrl, title) {
  const file = path.relative(root, fileURLToPath(metaUrl)).split(path.sep).join('/');
  return retriesForTest(knownFlakeRegistry, file, title);
}
