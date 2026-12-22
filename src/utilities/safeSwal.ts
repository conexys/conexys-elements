import DOMPurify from 'dompurify';
import { sanitizeHtml } from './sanitizeHtml';

/**
 * Analisis005 A5-FE-03 — SweetAlert2 renderiza `title`/`html` como HTML.
 * Envoltorio que sanea ambas opciones con DOMPurify antes de invocar `fire`.
 */
export function sanitizeSwalOptions<T extends Record<string, any>>(options: T): T {
  if (!options || typeof options !== 'object') return options;
  const next: Record<string, any> = { ...options };
  if (typeof next.title === 'string' && next.title.length > 0) {
    next.title = sanitizeHtml(next.title);
  }
  if (typeof next.html === 'string' && next.html.length > 0) {
    next.html = DOMPurify.sanitize(next.html);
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
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as T;
}
