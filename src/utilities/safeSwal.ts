import DOMPurify from 'dompurify';
import { sanitizeHtml } from './sanitizeHtml';

/**
 * Analisis005 A5-FE-03 / A5-V-19 — SweetAlert2 renderiza como HTML tanto
 * `title`/`html` como textos de botón, footer, input, iconos, pasos y
 * validaciones. Este envoltorio sanea todas esas opciones con DOMPurify.
 */
const HTML_STRING_FIELDS = [
  'title',
  'html',
  'footer',
  'confirmButtonText',
  'cancelButtonText',
  'denyButtonText',
  'inputPlaceholder',
  'inputLabel',
  'loaderHtml',
  'closeButtonHtml',
  'iconHtml',
] as const;

export function sanitizeSwalOptions<T extends Record<string, any>>(options: T): T {
  if (!options || typeof options !== 'object') return options;
  const next: Record<string, any> = { ...options };
  for (const key of HTML_STRING_FIELDS) {
    if (typeof next[key] === 'string' && next[key].length > 0) {
      next[key] = DOMPurify.sanitize(next[key]);
    }
  }
  if (Array.isArray(next.progressSteps)) {
    next.progressSteps = next.progressSteps.map((step: unknown) =>
      typeof step === 'string' ? DOMPurify.sanitize(step) : step,
    );
  }
  return next as T;
}

export function createSafeSwal<T extends any>(swal: T): T {
  if (!swal || typeof (swal as any).fire !== 'function') return swal;
  return new Proxy(swal as any, {
    get(target, prop, receiver) {
      if (prop === 'fire') {
        return (options?: any, ...rest: any[]) =>
          target.fire(sanitizeSwalOptions(options), ...rest);
      }
      if (prop === 'showValidationMessage') {
        return (message?: unknown, ...rest: any[]) =>
          target.showValidationMessage(
            typeof message === 'string' ? sanitizeHtml(message) : message,
            ...rest,
          );
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as T;
}
