#!/usr/bin/env node
/**
 * Genera `src/plugin-sdk/sdk-translations.ts` a partir de los JSON de idioma.
 *
 * Los componentes compartidos de plugin usan `useTranslation('global')` con
 * los namespaces `pluginAudit`, `pluginRevisions`, `pluginConflict`,
 * `pluginUpload` y `pluginTable`. Los plugins consumen `PLUGIN_SDK_TRANSLATIONS`
 * a través de `mergePluginSdkTranslations` para no duplicar esos textos.
 *
 * Uso: node scripts/generate-sdk-translations.mjs [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { format } from 'prettier';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = ['ca', 'de', 'en', 'es', 'eu', 'fr', 'gl', 'it', 'pt'];
const NAMESPACES = [
  'pluginAudit',
  'pluginRevisions',
  'pluginConflict',
  'pluginUpload',
  'pluginTable',
];
const OUT_FILE = path.join(ROOT, 'src', 'plugin-sdk', 'sdk-translations.ts');

function loadLocale(locale) {
  return JSON.parse(
    readFileSync(path.join(ROOT, 'src', 'language', locale, 'global.json'), 'utf8'),
  );
}

function buildContent() {
  const lines = [];
  lines.push('/**');
  lines.push(' * Generado por scripts/generate-sdk-translations.mjs — no editar a mano.');
  lines.push(' *');
  lines.push(' * Copia los namespaces de los componentes compartidos desde');
  lines.push(' * src/language/<locale>/global.json para que los plugins puedan fusionarlos');
  lines.push(' * en su i18next (namespace `global`) sin duplicar los textos.');
  lines.push(' */');
  lines.push('');
  lines.push('export const PLUGIN_SDK_NAMESPACES = [');
  for (const ns of NAMESPACES) lines.push(`  '${ns}',`);
  lines.push('] as const;');
  lines.push('');
  lines.push(
    'export type PluginSdkTranslationResources = Record<string, { global: Record<string, Record<string, string>> }>;',
  );
  lines.push('');
  lines.push('export const PLUGIN_SDK_TRANSLATIONS: PluginSdkTranslationResources = {');
  for (const locale of LOCALES) {
    const data = loadLocale(locale);
    lines.push(`  ${locale}: {`);
    lines.push('    global: {');
    for (const ns of NAMESPACES) {
      lines.push(`      ${ns}: {`);
      const entries = Object.entries(data[ns] ?? {}).sort(([a], [b]) => a.localeCompare(b));
      for (const [key, value] of entries) {
        lines.push(`        ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
      }
      lines.push('      },');
    }
    lines.push('    },');
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push('/**');
  lines.push(' * Fusiona las traducciones de los componentes compartidos (`global`) con los');
  lines.push(' * recursos del plugin. Las traducciones del plugin pisan a las de la librería');
  lines.push(' * y se completan los idiomas que falten con `en`.');
  lines.push(' */');
  lines.push(
    'export function mergePluginSdkTranslations<T extends Record<string, any>>(resources: T | null | undefined): T {',
  );
  lines.push('  const source = (resources ?? {}) as Record<string, any>;');
  lines.push('  const merged: Record<string, any> = {};');
  lines.push('  for (const locale of Object.keys(PLUGIN_SDK_TRANSLATIONS)) {');
  lines.push('    const fallback = PLUGIN_SDK_TRANSLATIONS[locale] ?? PLUGIN_SDK_TRANSLATIONS.en;');
  lines.push('    merged[locale] = { ...fallback, ...(source[locale] ?? {}) };');
  lines.push('    merged[locale].global = {');
  lines.push('      ...fallback.global,');
  lines.push('      ...(source[locale]?.global ?? {}),');
  lines.push('    };');
  lines.push('  }');
  lines.push('  for (const [locale, value] of Object.entries(source)) {');
  lines.push('    if (merged[locale]) continue;');
  lines.push('    merged[locale] = { ...value };');
  lines.push('  }');
  lines.push('  return merged as T;');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

const rawContent = buildContent();
const content = await format(rawContent, {
  parser: 'typescript',
  singleQuote: true,
  trailingComma: 'all',
});

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUT_FILE, 'utf8');
  } catch {
    current = '';
  }
  if (current !== content) {
    console.error('sdk-translations.ts está desactualizado; ejecuta generate-sdk-translations.mjs');
    process.exit(1);
  }
  console.log('sdk-translations.ts actualizado');
} else {
  writeFileSync(OUT_FILE, content, 'utf8');
  console.log(`escrito ${path.relative(ROOT, OUT_FILE)}`);
}
