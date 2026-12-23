import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
});
const tmp = await mkdtemp(path.join(tmpdir(), 'safe-swal-'));
const bundle = path.join(tmp, 'safeSwal.mjs');
await build({
  entryPoints: [path.resolve('src/utilities/safeSwal.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'browser',
});
const { createSafeSwal, sanitizeSwalOptions } = await import(pathToFileURL(bundle).href);

test('sanitizeSwalOptions cubre todos los sinks HTML de SweetAlert2 (A5-V-19)', () => {
  const payload = '<img src=x onerror=alert(1)>Hola <b>mundo</b>';
  const options = sanitizeSwalOptions({
    title: payload,
    html: payload,
    footer: payload,
    confirmButtonText: payload,
    cancelButtonText: payload,
    denyButtonText: payload,
    inputPlaceholder: payload,
    inputLabel: payload,
    loaderHtml: payload,
    closeButtonHtml: payload,
    iconHtml: payload,
    progressSteps: [payload, '2'],
  });
  for (const key of [
    'title', 'html', 'footer', 'confirmButtonText', 'cancelButtonText', 'denyButtonText',
    'inputPlaceholder', 'inputLabel', 'loaderHtml', 'closeButtonHtml', 'iconHtml',
  ]) {
    assert.ok(!options[key].includes('onerror'), `${key} aún contiene onerror`);
    assert.ok(options[key].includes('Hola'), `${key} perdió texto legítimo`);
  }
  assert.ok(options.title.includes('<b>mundo</b>'));
  assert.ok(!options.progressSteps[0].includes('onerror'));
});

test('showValidationMessage sanea el mensaje al pasar por createSafeSwal', () => {
  const received = [];
  const fakeSwal = {
    fire: () => undefined,
    showValidationMessage: (message) => received.push(message),
  };
  const safe = createSafeSwal(fakeSwal);
  safe.showValidationMessage('<img src=x onerror=alert(1)>Código incorrecto');
  assert.equal(received.length, 1);
  assert.ok(!received[0].includes('onerror'));
  assert.ok(received[0].includes('Código incorrecto'));
});

test.after(async () => {
  await rm(tmp, { recursive: true, force: true });
});
