/**
 * Validation of a "create class" request body (POST /api/lms/classes).
 *
 * Twin of backend/modules/ai_lms/class_fields.py: same fields, limits, order and texts, so both servers answer a bad
 * request identically. Check with `python3 backend/tests/lms_class_create_test.py`. No imports, so that test can load
 * this file directly with Node.
 *
 * Text fields are trimmed before they are checked. Lengths count characters (code points), not UTF-16 units.
 */

export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 1000;
export const AI_CONTEXT_MAX = 3000;
export const ICON_MAX = 64;
export const ACCENT_MAX = 32;

const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

// Spelled out because JavaScript's trim() and Python's str.strip() disagree on a few characters. Same class in
// class_fields.py.
const WS =
  '[ \\t\\n\\r\\f\\v\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]';
const TRIM_RE = new RegExp(`^${WS}+|${WS}+$`, 'g');

function trim(text: string): string {
  return text.replace(TRIM_RE, '');
}

function chars(text: string): number {
  return Array.from(text).length;
}

const OPTIONAL_TEXT: [field: string, label: string, limit: number, limitText: string][] = [
  ['description', 'The description', DESCRIPTION_MAX, '1,000'],
  ['ai_context', 'The AI guidance', AI_CONTEXT_MAX, '3,000'],
  ['icon', 'The icon', ICON_MAX, '64'],
  ['accent_color', 'The accent colour', ACCENT_MAX, '32'],
];

export interface CleanClass {
  name: string;
  description: string;
  ai_context: string;
  icon: string;
  accent_color: string;
  request_id: string | null;
}

/** [clean values, {}] or [null, field errors]. */
export function validateCreateClass(body: unknown): [CleanClass | null, Record<string, string>] {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return [null, { body: 'Send the class as a JSON object.' }];
  }
  const input = body as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const clean: Record<string, unknown> = {};

  const name = input.name;
  if (name == null || (typeof name === 'string' && !trim(name))) {
    errors.name = 'Enter a class name.';
  } else if (typeof name !== 'string') {
    errors.name = 'The class name must be text.';
  } else if (chars(trim(name)) > NAME_MAX) {
    errors.name = `Keep the class name to ${NAME_MAX} characters or fewer.`;
  } else {
    clean.name = trim(name);
  }

  for (const [field, label, limit, limitText] of OPTIONAL_TEXT) {
    const value = input[field];
    if (value == null) {
      clean[field] = '';
    } else if (typeof value !== 'string') {
      errors[field] = `${label} must be text.`;
    } else if (chars(trim(value)) > limit) {
      errors[field] =
        `Keep ${label[0].toLowerCase() + label.slice(1)} to ${limitText} characters or fewer.`;
    } else {
      clean[field] = trim(value);
    }
  }

  const requestId = input.request_id;
  if (requestId == null || requestId === '') {
    clean.request_id = null;
  } else if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
    errors.request_id = 'request_id must be 8 to 64 letters, digits, - or _.';
  } else {
    clean.request_id = requestId;
  }

  if (Object.keys(errors).length) return [null, errors];
  return [clean as unknown as CleanClass, {}];
}

/**
 * A new class's URL slug. Twin of class_slug() in backend/modules/ai_lms/db.py (see there): accents fold to ASCII,
 * slugify()'s rules apply to ASCII only, and a name with nothing usable left gets `fallback` (the class's own id).
 */
export function classSlug(name: string, fallback: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0080-\uffff]/g, '') // non-ASCII, astral characters included (as surrogates)
    .toLowerCase()
    .replace(/[^a-z0-9 \t\n\r\f\v_-]/g, '')
    .replace(/[ \t\n\r\f\v_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}
