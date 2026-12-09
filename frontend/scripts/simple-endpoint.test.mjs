import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const { outputText } = ts.transpileModule(
  readFileSync(new URL('../src/modules/config/simpleEndpoint.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
);
const exports = {};
new Function('exports', outputText)(exports);
const { normalizeEndpointBaseUrl } = exports;

test('accepts HTTP(S) endpoint roots and preserves API prefixes', () => {
  assert.equal(
    normalizeEndpointBaseUrl('  https://EXAMPLE.com:443/api/v2/  '),
    'https://example.com/api/v2'
  );
  assert.equal(normalizeEndpointBaseUrl('http://example.test:8080'), 'http://example.test:8080');
  assert.equal(normalizeEndpointBaseUrl('https://example.com'), 'https://example.com');
});

test('rejects credentials, params, fragments, malformed input, and completion paths', () => {
  for (const input of [
    '',
    'ftp://example.com',
    'javascript:alert(1)',
    '//example.com/v1',
    'https://user:password@example.com/v1',
    'https://example.com/v1?key=example',
    'https://example.com/v1#',
    'https://example.com/v1/chat/completions/',
    'https://example.com/v1 hidden',
    'https://example.com\\v1',
    `https://example.com/${'x'.repeat(500)}`,
  ]) {
    assert.equal(normalizeEndpointBaseUrl(input), null, input);
  }
});
