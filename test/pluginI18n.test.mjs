import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const LANGS = ['ca', 'de', 'en', 'es', 'eu', 'fr', 'gl', 'it', 'pt'];
const NAMESPACES = [
  'pluginAudit',
  'pluginRevisions',
  'pluginConflict',
  'pluginUpload',
  'pluginTable',
];

function load(lang) {
  return JSON.parse(
    readFileSync(new URL(`../src/language/${lang}/global.json`, import.meta.url), 'utf8'),
  );
}

function keysOf(value, prefix = '') {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.keys(value)
    .sort()
    .flatMap((key) => keysOf(value[key], prefix ? `${prefix}.${key}` : key));
}

test('i18n: los 9 idiomas tienen las mismas claves de componentes de plugins', () => {
  const base = load('en');
  const baseKeys = keysOf(
    Object.fromEntries(NAMESPACES.map((name) => [name, base[name]])),
  );
  for (const lang of LANGS) {
    const data = load(lang);
    const keys = keysOf(
      Object.fromEntries(NAMESPACES.map((name) => [name, data[name]])),
    );
    assert.deepEqual(keys, baseKeys, `claves distintas en ${lang}`);
  }
});

test('i18n: claves de plugin sin vacíos ni tipos no texto', () => {
  for (const lang of LANGS) {
    const data = load(lang);
    for (const name of NAMESPACES) {
      assert.ok(data[name], `falta ${name} en ${lang}`);
      for (const [key, value] of Object.entries(data[name])) {
        assert.equal(typeof value, 'string', `${lang}.${name}.${key}`);
        assert.ok(value.trim().length > 0, `${lang}.${name}.${key} vacío`);
      }
    }
  }
});
