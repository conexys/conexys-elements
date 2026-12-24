import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-upload-'));
const bundle = path.join(tmp, 'uploads.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/uploads.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  uploadPluginFile,
  validatePluginUpload,
  parsePluginUploadResponse,
} = await import(pathToFileURL(bundle).href);

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('upload: validación previa de fichero, tamaño y tipo', () => {
  assert.equal(validatePluginUpload(null), 'file_required');
  assert.equal(
    validatePluginUpload({ name: 'a.zip', size: 200 }, { maxBytes: 100 }),
    'file_too_large',
  );
  assert.equal(
    validatePluginUpload(
      { name: 'a.exe', size: 10, type: 'application/x-msdownload' },
      { allowedTypes: ['.zip', 'application/zip'] },
    ),
    'invalid_type',
  );
  assert.equal(
    validatePluginUpload(
      { name: 'a.zip', size: 10, type: 'application/zip' },
      { maxBytes: 100, allowedTypes: ['.zip'] },
    ),
    null,
  );
});

test('upload: parsea respuesta y rechaza payload sin url', () => {
  const parsed = parsePluginUploadResponse(
    {
      code: 200,
      data: {
        path: '/tmp/x',
        url: '/uploads/plugins/demo/abc.zip',
        stored_name: 'abc.zip',
        original_name: 'paquete.zip',
        size: 1234,
        hash: 'f'.repeat(64),
        mime_type: 'application/zip',
        deduplicated: false,
      },
    },
    200,
  );
  assert.equal(parsed.url, '/uploads/plugins/demo/abc.zip');
  assert.equal(parsed.original_name, 'paquete.zip');
  assert.equal(parsed.size, 1234);
  assert.throws(() => parsePluginUploadResponse({ code: 200, data: {} }, 200));
});

test('upload: envía FormData con plugin y cabeceras de sesión', async () => {
  let captured;
  const blob = new Blob(['hola'], { type: 'application/zip' });
  const result = await uploadPluginFile({
    file: blob,
    fileName: 'demo.zip',
    plugin: 'demo',
    baseUrl: 'http://test/restapi/',
    fingerprint: 'fp',
    sessionId: 's',
    csrfToken: 'c',
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({
        code: 200,
        data: {
          url: '/uploads/plugins/demo/hash.zip',
          original_name: 'demo.zip',
          filename: 'demo.zip',
          size: 4,
          hash: 'a'.repeat(64),
          mime_type: 'application/zip',
          deduplicated: false,
        },
      });
    },
  });
  assert.equal(captured.url, 'http://test/restapi/pluginupload');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['X-CSRF-Token'], 'c');
  assert.equal(captured.init.headers['X-Session-ID'], 's');
  assert.equal(captured.init.headers['X-Fingerprint'], 'fp');
  assert.equal(captured.init.headers['Content-Type'], undefined);
  assert.ok(captured.init.body instanceof FormData);
  assert.equal(captured.init.body.get('plugin'), 'demo');
  assert.ok(captured.init.body.get('file'));
  assert.equal(result.original_name, 'demo.zip');
});

test('upload: 413 y 403 se convierten en errores tipados', async () => {
  const tooLarge = await uploadPluginFile({
    file: new Blob(['x']),
    fileName: 'big.zip',
    plugin: 'demo',
    fetchImpl: async () =>
      jsonResponse({ code: 413, message: 'Too large' }, 413),
  }).catch((error) => error);
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.code, 'file_too_large');

  const forbidden = await uploadPluginFile({
    file: new Blob(['x']),
    fileName: 'a.zip',
    plugin: 'demo',
    fetchImpl: async () =>
      jsonResponse({ code: 403, message: 'Forbidden' }, 403),
  }).catch((error) => error);
  assert.equal(forbidden.constructor.name, 'PluginPermissionError');
  assert.equal(forbidden.status, 403);
});
