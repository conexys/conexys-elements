import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('sdk-translations.ts está sincronizado con src/language/*/global.json', () => {
  const out = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'generate-sdk-translations.mjs'), '--check'],
    { encoding: 'utf8' },
  );
  assert.match(out, /actualizado/);
});
