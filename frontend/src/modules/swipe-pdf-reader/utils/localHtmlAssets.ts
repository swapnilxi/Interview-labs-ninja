import { decodeHtmlBytes } from './fileImport';

/** Resolve a link inside the explicitly selected folder, never an absolute URL or a path outside it. */
export function resolveLocalPath(documentPath: string, reference: string): string | null {
  if (!reference || /^(?:[a-z][a-z\d+.-]*:|[\\/#])/i.test(reference)) return null;
  const parts = documentPath.split('/').slice(0, -1);
  let decoded: string;
  try { decoded = decodeURIComponent(reference.split(/[?#]/)[0]); } catch { return null; }
  if (!decoded || /[\\\u0000]/.test(decoded)) return null;
  for (const part of decoded.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) return null; parts.pop(); }
    else parts.push(part);
  }
  return parts.join('/');
}

/** Embed basic sibling stylesheets, images and scripts so an imported folder HTML is portable and works offline. */
export async function embedLocalHtmlAssets(file: File, path: string, read: (path: string) => Promise<File | null>): Promise<File> {
  if (!/\.(?:html?|xhtml)$/i.test(file.name) || file.size > 10 * 1024 * 1024) return file;
  const source = decodeHtmlBytes(new Uint8Array(await file.arrayBuffer()));
  const doc = new DOMParser().parseFromString(source, 'text/html');
  let budget = Math.min(5 * 1024 * 1024, 10 * 1024 * 1024 - file.size);
  let changed = false;
  const asset = async (ref: string) => {
    const resolved = resolveLocalPath(path, ref);
    if (!resolved) return null;
    try {
      const a = await read(resolved);
      if (!a || a.size > budget || a.size > 2 * 1024 * 1024) return null;
      budget -= a.size;
      return a;
    } catch { return null; }
  };
  for (const link of Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'))) {
    const href = link.getAttribute('href') || '';
    if (!/\.css(?:[?#]|$)/i.test(href)) continue;
    const a = await asset(href);
    if (!a) continue;
    const css = await a.text();
    if (/<\/style/i.test(css)) continue;
    const style = doc.createElement('style');
    style.textContent = css;
    const media = link.getAttribute('media');
    if (media) style.media = media;
    link.replaceWith(style);
    changed = true;
  }
  for (const img of Array.from(doc.querySelectorAll('img[src]'))) {
    const ref = img.getAttribute('src') || '';
    if (!/\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico)(?:[?#]|$)/i.test(ref)) continue;
    const a = await asset(ref);
    if (!a) continue;
    const types: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon' };
    const ext = a.name.split('.').pop()?.toLowerCase() || '';
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(new Blob([a], { type: types[ext] || a.type }));
    }).catch(() => '');
    if (data) { img.setAttribute('src', data); img.removeAttribute('srcset'); changed = true; }
  }
  for (const script of Array.from(doc.querySelectorAll('script[src]'))) {
    const ref = script.getAttribute('src') || '';
    if (!/\.js(?:[?#]|$)/i.test(ref) || script.getAttribute('type') === 'module') continue;
    const a = await asset(ref);
    if (!a) continue;
    const js = await a.text();
    if (/<\/script/i.test(js)) continue;
    script.removeAttribute('src');
    script.textContent = js;
    changed = true;
  }
  if (!changed) return file;
  doc.querySelectorAll('meta[charset]').forEach(el => el.remove());
  const charset = doc.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  doc.head.prepend(charset);
  const result = new File(['<!doctype html>' + doc.documentElement.outerHTML], file.name, { type: 'text/html', lastModified: file.lastModified });
  return result.size <= 10 * 1024 * 1024 ? result : file;
}
