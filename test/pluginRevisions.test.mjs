import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-revisions-'));
const bundle = path.join(tmp, 'revisions.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/revisions.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  createPluginRevisionService,
  pluginRevisionPermissions,
  buildRevisionDiff,
} = await import(pathToFileURL(bundle).href);

const conflictBundle = path.join(tmp, 'conflict.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/conflict.ts')],
  outfile: conflictBundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const { buildPluginConflictDiff, pluginConflictChangedRows } = await import(
  pathToFileURL(conflictBundle).href
);

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('revisiones: permisos fail-closed con resumen nulo/parcial', () => {
  assert.deepEqual(pluginRevisionPermissions(null), {
    read: false,
    restore: false,
  });
  assert.deepEqual(
    pluginRevisionPermissions({
      plugin: 'demo',
      isSuperadmin: false,
      core: {},
      module: {},
      effective: {
        read: 'all',
        create: 'own',
        update: 'own',
        delete: 'none',
        revisions: { read: true, restore: false },
      },
      revisions: { read: true, restore: false },
    }),
    { read: true, restore: false },
  );
});

test('revisiones: diff ignora id/_row_version y marca diferencias', () => {
  const rows = buildRevisionDiff(
    { id: 3, _row_version: 4, title: 'Nuevo', status: 'published' },
    { id: 3, _row_version: 1, title: 'Viejo', status: 'published' },
  );
  const changed = rows.filter((row) => row.changed);
  assert.deepEqual(changed.map((row) => row.key), ['title']);
  assert.equal(changed[0].current, 'Nuevo');
  assert.equal(changed[0].revision, 'Viejo');
});

test('revisiones: list envía plugin/table/recordId y paginación', async () => {
  const calls = [];
  const service = createPluginRevisionService({
    plugin: 'demo',
    baseUrl: 'http://test/restapi',
    fingerprint: 'fp',
    sessionId: 's',
    csrfToken: 'c',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({
        code: 200,
        data: {
          revisions: [
            {
              id: 2,
              action: 'update',
              changed_by: 'ana',
              changed_at: '2026-01-01 10:00:00',
              reason: null,
              snapshot: { title: 'A' },
            },
          ],
          count: 5,
          limit: 2,
          offset: 0,
        },
      });
    },
  });
  const page = await service.list('items', 7, { limit: 2, offset: 0 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/plugin\/revisions\?/);
  assert.match(calls[0].url, /plugin=demo/);
  assert.match(calls[0].url, /table=items/);
  assert.match(calls[0].url, /recordId=7/);
  assert.match(calls[0].url, /limit=2/);
  assert.equal(calls[0].init.headers['X-CSRF-Token'], 'c');
  assert.equal(page.count, 5);
  assert.equal(page.revisions[0].action, 'update');
});

test('revisiones: restore envía motivo y token, y devuelve el nuevo etag', async () => {
  let captured;
  const service = createPluginRevisionService({
    plugin: 'demo',
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({
        code: 200,
        data: {
          restored: true,
          revisionId: 4,
          newRevisionId: 9,
          affected: 1,
          etag: '7-5',
        },
      });
    },
  });
  const result = await service.restore('items', 4, 7, '  vuelve al estado A ', {
    etag: '"7-4"',
  });
  assert.match(captured.url, /\/plugin\/revisions\/4\/restore$/);
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['Content-Type'], 'application/json');
  const body = JSON.parse(captured.init.body);
  assert.deepEqual(body, {
    plugin: 'demo',
    table: 'items',
    recordId: 7,
    reason: 'vuelve al estado A',
    etag: '"7-4"',
  });
  assert.equal(result.restored, true);
  assert.equal(result.newRevisionId, 9);
  assert.equal(result.etag, '7-5');
});

test('revisiones: 403 se convierte en error de permiso y no en éxito', async () => {
  const service = createPluginRevisionService({
    plugin: 'demo',
    fetchImpl: async () =>
      jsonResponse({ code: 403, message: 'Forbidden' }, 403),
  });
  await assert.rejects(
    () => service.list('items', 1),
    (error) =>
      error.constructor.name === 'PluginPermissionError' &&
      error.status === 403,
  );
});

test('conflicto: diff entre enviado y actual', () => {
  const conflict = {
    token: { field: 'etag', submitted: '"1-2"', current: '"1-3"' },
    submitted: { title: 'Mío', status: 'draft', id: 1 },
    current: { title: 'Suyo', status: 'draft', id: 1 },
  };
  const rows = buildPluginConflictDiff(conflict);
  assert.deepEqual(
    rows.map((row) => [row.key, row.changed]),
    [
      ['status', false],
      ['title', true],
    ],
  );
  assert.deepEqual(
    pluginConflictChangedRows(conflict).map((row) => row.key),
    ['title'],
  );
  assert.deepEqual(pluginConflictChangedRows(null), []);
});
