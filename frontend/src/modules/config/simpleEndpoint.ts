/** The settings profile accepts up to 100 added models across all providers. */
export const MAX_ADDED_MODELS = 100;

/** Accept a service base URL, not credentials or a URL containing request parameters. */
export function normalizeEndpointBaseUrl(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 500 || !/^https?:\/\/[^/]/i.test(value) || /[\s\\?#]/.test(value))
    return null;
  try {
    const url = new URL(value);
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      /\/chat\/completions\/*$/i.test(url.pathname)
    )
      return null;
    const normalized = url.href.replace(/\/+$/, '');
    return normalized.length <= 500 ? normalized : null;
  } catch {
    return null;
  }
}
