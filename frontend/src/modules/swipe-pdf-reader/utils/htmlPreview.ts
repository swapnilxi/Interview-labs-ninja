/** Build sandboxed preview markup. Interactive mode must use an opaque origin (allow-scripts, never allow-same-origin). */
const STATIC_CSP =
  "default-src 'none'; img-src data: blob: https: http:; media-src data: blob: https: http:; " +
  "style-src 'unsafe-inline' https: http:; font-src data: https: http:; form-action 'none'; frame-src 'none'; base-uri 'none'";
const INTERACTIVE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; " +
  "media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";

export function prepareHtml(source: string, readingCss = '', interactive = false): string {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  // Disallow source-controlled redirects and bases in either mode.
  doc.querySelectorAll('base, meta[http-equiv]').forEach((el) => el.remove());
  if (!interactive) doc.querySelectorAll('script').forEach((el) => el.remove());
  const csp = doc.createElement('meta');
  csp.httpEquiv = 'Content-Security-Policy';
  csp.content = interactive ? INTERACTIVE_CSP : STATIC_CSP;
  const charset = doc.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  const viewport = doc.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  doc.querySelectorAll('meta[name="viewport"], meta[charset]').forEach((el) => el.remove());
  const style = doc.createElement('style');
  style.textContent = readingCss || 'img,video{max-width:100%;height:auto;}';
  // Place the policy before every source-controlled resource or script.
  doc.head.prepend(csp, charset, viewport, style);
  if (!interactive) {
    doc.querySelectorAll('a[href]').forEach((el) => {
      if (!(el.getAttribute('href') || '').startsWith('#')) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    });
  }
  return '<!doctype html>' + doc.documentElement.outerHTML;
}
