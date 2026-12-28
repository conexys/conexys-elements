import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const tmp = await mkdtemp(path.join(tmpdir(), 'plugin-hooks-'));
const bundle = path.join(tmp, 'controllers.mjs');
await build({
  entryPoints: [path.resolve('src/plugin-sdk/controllers.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const {
  createPluginTableController,
  createPluginCrudController,
  pluginPermissionAllows,
  pluginPermissionScope,
} = await import(pathToFileURL(bundle).href);

const conflictErrorModule = await import(pathToFileURL(bundle).href);

function permissionSummary(overrides = {}) {
  return {
    plugin: 'demoplugin',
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
    ...overrides,
  };
}

test('permisos: scope y allows respetan all/own/none y revisiones', () => {
  const summary = permissionSummary();
  assert.equal(pluginPermissionScope(summary, 'read'), 'all');
  assert.equal(pluginPermissionScope(summary, 'create'), 'own');
  assert.equal(pluginPermissionScope(summary, 'delete'), 'none');
  assert.equal(pluginPermissionAllows(summary, 'read', 'all'), true);
  assert.equal(pluginPermissionAllows(summary, 'create', 'all'), false);
  assert.equal(pluginPermissionAllows(summary, 'create', 'own'), true);
  assert.equal(pluginPermissionAllows(summary, 'delete'), false);
  assert.equal(pluginPermissionAllows(summary, 'revisions.read'), true);
  assert.equal(pluginPermissionAllows(summary, 'revisions.restore'), false);
  // Sin resumen (desconocido) las acciones normales se permiten; revisión no.
  assert.equal(pluginPermissionAllows(null, 'read'), true);
  assert.equal(pluginPermissionAllows(null, 'revisions.read'), false);
});

test('tabla: carga paginada, navega, busca, ordena y aplica filtros', async () => {
  const calls = [];
  const fakeClient = {
    async list(table, query) {
      calls.push({ method: 'list', table, query });
      const pageRows = [
        { id: query.offset + 1, title: 'A' },
        { id: query.offset + 2, title: 'B' },
      ];
      return { records: pageRows, count: 5, etag: null };
    },
    async search(table, params) {
      calls.push({ method: 'search', table, params });
      return { records: [{ id: 99, title: params.search }], count: 1 };
    },
  };
  const controller = createPluginTableController(fakeClient, 'items', {
    pageSize: 2,
    permissions: permissionSummary(),
  });

  await controller.actions.load();
  assert.equal(controller.getState().records.length, 2);
  assert.equal(controller.getState().total, 5);
  assert.equal(controller.getState().loaded, true);
  assert.deepEqual(calls[0].query, {
    filters: {},
    orderBy: undefined,
    orderDir: 'ASC',
    limit: 2,
    offset: 0,
  });

  await controller.actions.nextPage();
  assert.equal(controller.getState().page, 1);
  assert.equal(calls[1].query.offset, 2);

  // En la última página nextPage no navega.
  await controller.actions.setPage(2);
  const callCount = calls.length;
  await controller.actions.nextPage();
  assert.equal(calls.length, callCount);

  await controller.actions.setSearch('hola');
  assert.equal(controller.getState().page, 0);
  assert.equal(calls[calls.length - 1].method, 'search');
  assert.equal(calls[calls.length - 1].params.search, 'hola');
  assert.equal(calls[calls.length - 1].params.offset, 0);
  assert.equal(controller.getState().total, 1);

  await controller.actions.setFilters({ status: 'open' });
  await controller.actions.setSort('title', 'DESC');
  assert.equal(controller.getState().search, 'hola'); // sigue en modo búsqueda
  assert.equal(controller.getState().orderBy, 'title');

  await controller.actions.setSearch('');
  await controller.actions.setPageSize(10);
  const last = calls[calls.length - 1];
  assert.equal(last.method, 'list');
  assert.equal(last.query.limit, 10);
  assert.deepEqual(last.query.filters, { status: 'open' });
  assert.equal(last.query.orderBy, 'title');
  assert.equal(last.query.orderDir, 'DESC');

  assert.equal(controller.actions.can('read', 'all'), true);
  assert.equal(controller.actions.can('create', 'all'), false);
  assert.equal(controller.actions.can('delete'), false);
});

test('tabla: clasifica 409/422/403 y limpia errores al recargar', async () => {
  let mode = 'conflict';
  const fakeClient = {
    async list() {
      if (mode === 'conflict') {
        const err = new Error('conflict');
        err.name = 'PluginConflictError';
        err.status = 409;
        err.conflict = { token: { field: 'etag', submitted: 'a', current: 'b' }, submitted: {}, current: {} };
        // Simula la clase real mediante duck-typing no basta: el controlador
        // comprueba instanceof; se inyecta el error real del bundle.
        throw Object.assign(new conflictErrorModule.PluginConflictError('conflict', { error: 'conflict' }, err.conflict));
      }
      if (mode === 'validation') {
        throw new conflictErrorModule.PluginValidationError('bad', {
          error: 'invalid_format',
          field: 'doc_url',
          reason: 'bad url',
        });
      }
      if (mode === 'forbidden') {
        throw new conflictErrorModule.PluginPermissionError(403, 'forbidden', 'denied');
      }
      return { records: [{ id: 1 }], count: 1 };
    },
    async search() {
      return { records: [], count: 0 };
    },
  };
  const controller = createPluginTableController(fakeClient, 'items', { autoLoad: false });

  await controller.actions.load();
  assert.ok(controller.getState().conflict);
  assert.equal(controller.getState().conflict.token.field, 'etag');
  assert.equal(controller.getState().loading, false);

  mode = 'validation';
  await controller.actions.load();
  assert.ok(controller.getState().validationError);
  assert.equal(controller.getState().validationError.field, 'doc_url');
  assert.equal(controller.getState().conflict, null);

  mode = 'forbidden';
  await controller.actions.load();
  assert.ok(controller.getState().permissionError);
  assert.equal(controller.getState().permissionError.status, 403);

  mode = 'ok';
  await controller.actions.reload();
  assert.equal(controller.getState().error, null);
  assert.equal(controller.getState().records.length, 1);
  assert.equal(controller.getState().conflict, null);
});

test('CRUD: load/create/update con ETag y delete', async () => {
  const calls = [];
  const fakeClient = {
    async get(table, id) {
      calls.push({ method: 'get', table, id });
      return { data: { id: 5, title: 'Original' }, etag: '"5-1"' };
    },
    async create(table, data) {
      calls.push({ method: 'create', table, data });
      return { data: { id: 6, result: 'Success' }, etag: '"6-1"' };
    },
    async update(table, id, data, opts) {
      calls.push({ method: 'update', table, id, data, opts });
      return { data: { affected: 1, changed: 1 }, etag: '"5-2"' };
    },
    async remove(table, id, opts) {
      calls.push({ method: 'remove', table, id, opts });
      return { data: { affected: 1 }, etag: null };
    },
  };
  const controller = createPluginCrudController(fakeClient, 'items');

  await controller.actions.load(5);
  assert.equal(controller.getState().record.title, 'Original');
  assert.equal(controller.getState().etag, '"5-1"');

  // update sin ETag explícito usa el de la carga previa.
  await controller.actions.update(5, { title: 'Nuevo' });
  assert.equal(calls[1].opts.etag, '"5-1"');
  assert.equal(controller.getState().etag, '"5-2"');
  assert.equal(controller.getState().record.title, 'Nuevo');

  // update con ETag explícito lo respeta.
  await controller.actions.update(5, { title: 'Otro' }, { etag: '"5-2"' });
  assert.equal(calls[2].opts.etag, '"5-2"');

  await controller.actions.create({ title: 'Creado' });
  assert.equal(controller.getState().etag, '"6-1"');
  assert.equal(controller.getState().lastAction, 'create');
  assert.equal(controller.getState().lastResult.id, 6);

  await controller.actions.remove(5, { etag: '"5-2"' });
  assert.equal(calls[4].opts.etag, '"5-2"');
  assert.equal(controller.getState().record, null);
  assert.equal(controller.getState().etag, null);
});

test('CRUD: conflicto 409 conserva payload y reloadAfterConflict refresca ETag', async () => {
  let currentEtag = '"7-4"';
  const conflictPayload = {
    token: { field: 'etag', submitted: '"7-3"', current: '"7-4"' },
    submitted: { title: 'mío' },
    current: { id: 7, title: 'actual' },
  };
  const fakeClient = {
    async get() {
      return { data: { id: 7, title: 'actual' }, etag: currentEtag };
    },
    async create() {
      return { data: {}, etag: null };
    },
    async update() {
      throw new conflictErrorModule.PluginConflictError(
        'The record was modified by another user',
        { statusCode: 409, error: 'OptimisticLockConflict', ...conflictPayload },
        conflictPayload,
      );
    },
    async remove() {
      return { data: {}, etag: null };
    },
  };
  const controller = createPluginCrudController(fakeClient, 'items');
  controller.actions.setRecord({ id: 7, title: 'mío' }, '"7-3"');

  const result = await controller.actions.update(7, { title: 'mío' }, { etag: '"7-3"' });
  assert.equal(result, null);
  assert.equal(controller.getState().saving, false);
  assert.equal(controller.getState().conflict.token.current, '"7-4"');
  assert.equal(controller.getState().conflict.current.title, 'actual');

  // Recargar tras conflicto limpia el conflicto y actualiza registro/ETag.
  await controller.actions.reloadAfterConflict(7);
  assert.equal(controller.getState().conflict, null);
  assert.equal(controller.getState().record.title, 'actual');
  assert.equal(controller.getState().etag, '"7-4"');
  currentEtag = '"7-4"';
});

test('CRUD: 422 y 403 se exponen tipados y se limpian en el siguiente intento', async () => {
  let fail = 'validation';
  const fakeClient = {
    async get() {
      return { data: null, etag: null };
    },
    async create() {
      if (fail === 'validation') {
        throw new conflictErrorModule.PluginValidationError('invalid', {
          code: 422,
          error: 'invalid_format',
          field: 'url',
          reason: 'must be absolute',
        });
      }
      throw new conflictErrorModule.PluginPermissionError(403, 'forbidden', 'denied');
    },
    async update() {
      return { data: {}, etag: null };
    },
    async remove() {
      return { data: {}, etag: null };
    },
  };
  const controller = createPluginCrudController(fakeClient, 'items');
  await controller.actions.create({ url: 'x' });
  assert.ok(controller.getState().validationError);
  assert.equal(controller.getState().validationError.field, 'url');
  assert.equal(controller.getState().validationError.reason, 'must be absolute');

  fail = 'permission';
  await controller.actions.create({ url: 'https://example.com' });
  assert.ok(controller.getState().permissionError);
  assert.equal(controller.getState().permissionError.status, 403);
  assert.equal(controller.getState().validationError, null);

  controller.actions.clearErrors();
  assert.equal(controller.getState().error, null);
  assert.equal(controller.getState().permissionError, null);
  assert.equal(controller.getState().validationError, null);
});

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});
