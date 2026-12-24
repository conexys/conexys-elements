import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-client-'));
const bundle = path.join(tmp, 'pluginClient.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/client.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  createPluginClient,
  PluginApiError,
  PluginPermissionError,
  PluginConflictError,
  PluginValidationError,
} = await import(pathToFileURL(bundle).href);

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mockFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    return responder(url, init);
  };
  return { fetchImpl, calls };
}

function makeClient(fetchImpl) {
  return createPluginClient({
    plugin: 'demoplugin',
    baseUrl: '/restapi',
    fingerprint: 'fp-123',
    sessionId: 'sess-1',
    csrfToken: 'csrf-abc',
    fetchImpl,
  });
}

test('list/get envían cookie, sesión, fingerprint, CSRF y filtros JSON', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.includes('id=7')) {
      return jsonResponse(
        { data: { records: [{ id: 7, title: 'Hola', etag: '"7-2"' }], etag: '"7-2"' }, code: 200 },
        200,
        { ETag: '"7-2"' },
      );
    }
    return jsonResponse({
      data: { records: [{ id: 1, title: 'A' }], count: 1, revisionsEnabled: true },
      code: 200,
    });
  });
  const client = makeClient(fetchImpl);

  const list = await client.list('items', {
    filters: { status: 'open' },
    orderBy: 'title',
    orderDir: 'DESC',
    limit: 10,
    offset: 5,
  });
  assert.equal(list.records.length, 1);
  assert.equal(list.count, 1);
  assert.equal(list.revisionsEnabled, true);
  assert.match(calls[0].url, /^\/restapi\/plugin\/get\?/);
  const listParams = new URL(calls[0].url, 'http://localhost').searchParams;
  assert.equal(listParams.get('plugin'), 'demoplugin');
  assert.equal(listParams.get('table'), 'items');
  assert.equal(listParams.get('filters'), JSON.stringify({ status: 'open' }));
  assert.equal(listParams.get('orderBy'), 'title');
  assert.equal(listParams.get('orderDir'), 'DESC');
  assert.equal(listParams.get('limit'), '10');
  assert.equal(listParams.get('offset'), '5');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.headers['X-CSRF-Token'], 'csrf-abc');
  assert.equal(calls[0].init.headers['X-Session-ID'], 'sess-1');
  assert.equal(calls[0].init.headers['X-Fingerprint'], 'fp-123');
  assert.equal(calls[0].init.headers['X-Session-Type'], 'cookie');

  const got = await client.get('items', 7);
  assert.deepEqual(got.data, { id: 7, title: 'Hola', etag: '"7-2"' });
  assert.equal(got.etag, '"7-2"');
  assert.equal(new URL(calls[1].url, 'http://localhost').searchParams.get('id'), '7');
});

test('create/update/remove envían If-Match/etag y devuelven el ETag nuevo', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.includes('/plugin/create')) {
      return jsonResponse(
        { data: { id: 9, result: 'Success', etag: '"9-1"' }, code: 201 },
        201,
        { ETag: '"9-1"' },
      );
    }
    if (url.includes('/plugin/update')) {
      return jsonResponse(
        { data: { affected: 1, changed: 1, etag: '"9-2"' }, code: 200 },
        200,
        { ETag: '"9-2"' },
      );
    }
    return jsonResponse(
      { data: { affected: 1, etag: '"9-3"' }, code: 200 },
      200,
      { ETag: '"9-3"' },
    );
  });
  const client = makeClient(fetchImpl);

  const created = await client.create('items', { title: 'Nuevo' });
  assert.equal(created.etag, '"9-1"');
  assert.deepEqual(calls[0].body, { plugin: 'demoplugin', table: 'items', data: { title: 'Nuevo' } });
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['X-CSRF-Token'], 'csrf-abc');

  const updated = await client.update('items', 9, { title: 'Editado' }, { etag: '"9-1"' });
  assert.equal(updated.etag, '"9-2"');
  assert.equal(calls[1].init.headers['If-Match'], '"9-1"');
  assert.equal(calls[1].body.etag, '"9-1"');
  assert.equal(calls[1].body.id, 9);
  assert.equal(calls[1].body.data.title, 'Editado');

  const removed = await client.remove('items', 9, { etag: '"9-2"' });
  assert.equal(removed.etag, '"9-3"');
  assert.equal(calls[2].init.method, 'DELETE');
  assert.equal(calls[2].init.headers['If-Match'], '"9-2"');
  assert.equal(calls[2].body.etag, '"9-2"');

  // Sin ETag no se envía If-Match ni etag en el body (modo legacy).
  await client.update('items', 9, { title: 'Sin token' });
  assert.equal(calls[3].init.headers['If-Match'], undefined);
  assert.equal(calls[3].body.etag, undefined);
});

test('403 lanza PluginPermissionError (HTTP y body-code legacy)', async () => {
  const http = mockFetch(() =>
    jsonResponse({ statusCode: 403, message: 'Forbidden resource' }, 403),
  );
  const client = makeClient(http.fetchImpl);
  await assert.rejects(
    () => client.create('items', { title: 'x' }),
    (err) => {
      assert.ok(err instanceof PluginPermissionError);
      assert.ok(err instanceof PluginApiError);
      assert.equal(err.status, 403);
      assert.equal(err.name, 'PluginPermissionError');
      return true;
    },
  );

  const legacy = mockFetch(() =>
    jsonResponse({ data: null, code: 403, error: 'This table does not declare an ownership column' }),
  );
  await assert.rejects(
    () => makeClient(legacy.fetchImpl).update('items', 1, { title: 'y' }),
    (err) => {
      assert.ok(err instanceof PluginPermissionError);
      assert.equal(err.status, 403);
      assert.match(err.message, /ownership column/);
      return true;
    },
  );
});

test('409 lanza PluginConflictError con token/current/submitted', async () => {
  const conflictPayload = {
    statusCode: 409,
    error: 'OptimisticLockConflict',
    message: 'The record was modified by another user',
    token: { field: 'etag', submitted: '"7-2"', current: '"7-3"' },
    submitted: { title: 'mío' },
    current: { id: 7, title: 'actual', version: 3 },
  };
  const { fetchImpl } = mockFetch(() => jsonResponse(conflictPayload, 409));
  const client = makeClient(fetchImpl);
  await assert.rejects(
    () => client.update('items', 7, { title: 'mío' }, { etag: '"7-2"' }),
    (err) => {
      assert.ok(err instanceof PluginConflictError);
      assert.equal(err.status, 409);
      assert.equal(err.code, 'OptimisticLockConflict');
      assert.deepEqual(err.token, conflictPayload.token);
      assert.equal(err.current.title, 'actual');
      assert.equal(err.submitted.title, 'mío');
      assert.equal(err.payload.statusCode, 409);
      return true;
    },
  );
});

test('422 lanza PluginValidationError con campos de guarda o formato', async () => {
  const guard = mockFetch(() =>
    jsonResponse(
      {
        code: 422,
        error: 'Texto de respaldo',
        errorKey: 'plugin_error_key',
        fields: ['download_url', 'min_version'],
        plugin: 'demoplugin',
        table: 'items',
      },
      422,
    ),
  );
  await assert.rejects(
    () => makeClient(guard.fetchImpl).update('items', 1, { title: 'z' }),
    (err) => {
      assert.ok(err instanceof PluginValidationError);
      assert.equal(err.status, 422);
      assert.equal(err.validationCode, 'Texto de respaldo');
      assert.deepEqual(err.fields, ['download_url', 'min_version']);
      assert.equal(err.errors.length, 2);
      return true;
    },
  );

  const format = mockFetch(() =>
    jsonResponse(
      {
        code: 422,
        error: 'invalid_format',
        field: 'doc_url',
        format: 'url',
        reason: 'must be an absolute URL',
      },
      422,
    ),
  );
  await assert.rejects(
    () => makeClient(format.fetchImpl).create('items', { doc_url: 'javascript:alert(1)' }),
    (err) => {
      assert.ok(err instanceof PluginValidationError);
      assert.equal(err.field, 'doc_url');
      assert.equal(err.validationCode, 'invalid_format');
      assert.equal(err.reason, 'must be an absolute URL');
      return true;
    },
  );
});

test('search/count serializan parámetros y errores de red son PluginApiError', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.includes('/plugin/search')) {
      return jsonResponse({ data: { records: [{ id: 1 }], count: 1 }, code: 200 });
    }
    return jsonResponse({ data: { count: 42 }, code: 200 });
  });
  const client = makeClient(fetchImpl);
  const found = await client.search('items', {
    search: 'hola',
    fields: ['title', 'body'],
    limit: 20,
    offset: 0,
  });
  assert.equal(found.records.length, 1);
  assert.equal(found.count, 1);
  const searchParams = new URL(calls[0].url, 'http://localhost').searchParams;
  assert.equal(searchParams.get('search'), 'hola');
  assert.equal(searchParams.get('fields'), 'title,body');
  assert.equal(searchParams.get('limit'), '20');

  const total = await client.count('items', { status: 'open' });
  assert.equal(total, 42);
  assert.equal(
    new URL(calls[1].url, 'http://localhost').searchParams.get('filters'),
    JSON.stringify({ status: 'open' }),
  );

  const offline = createPluginClient({
    plugin: 'demoplugin',
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  await assert.rejects(
    () => offline.list('items'),
    (err) => {
      assert.ok(err instanceof PluginApiError);
      assert.equal(err.status, 0);
      assert.equal(err.code, 'network_error');
      return true;
    },
  );
});

test('createPluginClient exige plugin', () => {
  assert.throws(() => createPluginClient({}), (err) => {
    assert.ok(err instanceof PluginApiError);
    assert.equal(err.code, 'invalid_client_options');
    return true;
  });
});

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});
