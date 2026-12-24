import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-audit-'));
const bundle = path.join(tmp, 'audit.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/audit.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  createPluginAuditService,
  buildAuditQueryParams,
  buildAuditDiff,
  auditExportFilename,
  pluginAuditPermissions,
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

test('auditoría: filtros vacíos fuera y ascending normalizado', () => {
  const params = buildAuditQueryParams({
    actor: '  ana ',
    action: '',
    module: undefined,
    entity_type: 'users',
    date_from: '2026-01-01',
    ascending: true,
  });
  assert.deepEqual(params, {
    actor: 'ana',
    entity_type: 'users',
    date_from: '2026-01-01',
    ascending: '1',
  });
  assert.deepEqual(buildAuditQueryParams({ ascending: '0' }), {});
  assert.deepEqual(buildAuditQueryParams(undefined), {});
});

test('auditoría: diff ignora id/_row_version y marca cambios', () => {
  const rows = buildAuditDiff(
    { id: 1, _row_version: 2, title: 'A', price: '10', same: 'x' },
    { id: 1, _row_version: 3, title: 'B', price: '10', same: 'x' },
  );
  assert.deepEqual(
    rows.map((r) => [r.key, r.changed]),
    [
      ['price', false],
      ['same', false],
      ['title', true],
    ],
  );
  assert.equal(rows.find((r) => r.key === 'title').before, 'A');
  assert.equal(rows.find((r) => r.key === 'title').after, 'B');
});

test('auditoría: nombre de exportación desde Content-Disposition', () => {
  assert.equal(
    auditExportFilename('attachment; filename="audit-20260101.csv"', 'csv'),
    'audit-20260101.csv',
  );
  assert.equal(auditExportFilename(undefined, 'json'), 'audit.json');
});

test('auditoría: permisos fail-closed sin flags', () => {
  assert.deepEqual(
    pluginAuditPermissions({ read: true, export: null }),
    { read: true, export: false },
  );
  assert.deepEqual(
    pluginAuditPermissions({ read: undefined, export: undefined }),
    { read: false, export: false },
  );
});

test('auditoría: list envía filtros, paginación y cabeceras de sesión', async () => {
  const calls = [];
  const service = createPluginAuditService({
    baseUrl: 'http://test/restapi/',
    fingerprint: 'fp-1',
    sessionId: 'sess-1',
    csrfToken: 'csrf-1',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({
        code: 200,
        data: {
          items: [{ id: 1, action: 'update', changed_fields: ['title'] }],
          total: 41,
          page: 2,
          per_page: 20,
        },
      });
    },
  });
  const page = await service.list(
    { module: 'plugin_api', actor: 'ana', action: '' },
    2,
    20,
  );
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^http:\/\/test\/restapi\/audit\/events\?/);
  assert.match(calls[0].url, /module=plugin_api/);
  assert.match(calls[0].url, /actor=ana/);
  assert.match(calls[0].url, /page=2/);
  assert.match(calls[0].url, /per_page=20/);
  assert.doesNotMatch(calls[0].url, /action=/);
  assert.equal(calls[0].init.headers['X-CSRF-Token'], 'csrf-1');
  assert.equal(calls[0].init.headers['X-Session-ID'], 'sess-1');
  assert.equal(calls[0].init.headers['X-Fingerprint'], 'fp-1');
  assert.equal(page.total, 41);
  assert.equal(page.items[0].action, 'update');
});

test('auditoría: detalle 403 se traduce a PluginPermissionError', async () => {
  const service = createPluginAuditService({
    fetchImpl: async () =>
      jsonResponse({ code: 403, message: 'Forbidden' }, 403),
  });
  await assert.rejects(
    () => service.get(9),
    (error) =>
      error.constructor.name === 'PluginPermissionError' &&
      error.status === 403 &&
      error.code === 'permission_denied',
  );
});

test('auditoría: export devuelve blob, nombre y cabeceras de truncado', async () => {
  const service = createPluginAuditService({
    fetchImpl: async (url) => {
      assert.match(url, /format=json/);
      assert.match(url, /limit=10/);
      return new Response('{"rows":[]}', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'content-disposition': 'attachment; filename="audit-x.json"',
          'x-audit-export-truncated': '1',
          'x-audit-export-count': '10',
        },
      });
    },
  });
  const result = await service.export({ module: 'plugin_api' }, 'json', 10);
  assert.equal(result.filename, 'audit-x.json');
  assert.equal(result.truncated, true);
  assert.equal(result.count, 10);
  assert.equal(typeof result.blob.text, 'function');
});
