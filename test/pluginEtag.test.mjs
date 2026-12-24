import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-etag-'));
const bundle = path.join(tmp, 'pluginEtag.mjs');
await build({
  entryPoints: [path.resolve('src/utilities/pluginEtag.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  extractPluginConcurrencyToken,
  buildPluginConcurrencyFields,
  extractPluginConflict,
  isPluginValidationError,
  extractPluginErrorMessage,
} = await import(pathToFileURL(bundle).href);

test('prioriza ETag y mantiene fallback a version/updated_at', () => {
  assert.deepEqual(
    extractPluginConcurrencyToken({ etag: '"7-3"', version: 2, updated_at: '2026-12-24 10:00:00' }),
    { etag: '"7-3"' },
  );
  assert.deepEqual(extractPluginConcurrencyToken({ version: 2 }), { version: 2 });
  assert.deepEqual(
    extractPluginConcurrencyToken({ updated_at: '2026-12-24 10:00:00' }),
    { updated_at: '2026-12-24 10:00:00' },
  );
  assert.equal(extractPluginConcurrencyToken(null), null);
});

test('construye campos de concurrencia en el nivel superior del body', () => {
  assert.deepEqual(buildPluginConcurrencyFields({ etag: '"7-3"' }), { etag: '"7-3"' });
  assert.deepEqual(buildPluginConcurrencyFields({ version: 2, updated_at: '2026-12-24 10:00:00' }), {
    version: 2,
    updated_at: '2026-12-24 10:00:00',
  });
  assert.deepEqual(buildPluginConcurrencyFields(null), {});
});

test('detecta conflicto 409 y valida errores 422', () => {
  const conflict = extractPluginConflict({
    response: {
      status: 409,
      data: {
        token: { field: 'etag', submitted: '"7-2"', current: '"7-3"' },
        submitted: { title: 'mío' },
        current: { id: 7, title: 'actual' },
      },
    },
  });
  assert.deepEqual(conflict?.token, {
    field: 'etag',
    submitted: '"7-2"',
    current: '"7-3"',
  });
  assert.equal(extractPluginConflict({ response: { status: 400, data: {} } }), null);

  const validation = { response: { status: 422, data: { error: 'REQUIRED_FIELD' } } };
  assert.equal(isPluginValidationError(validation), true);
  assert.equal(extractPluginErrorMessage(validation), 'REQUIRED_FIELD');
  assert.equal(
    extractPluginErrorMessage({ response: { status: 400, data: { message: ['campo A', 'campo B'] } } }),
    'campo A. campo B',
  );
});

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});
