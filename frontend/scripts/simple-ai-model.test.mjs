import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function load(relative, deps = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (name) => deps[name] ?? {});
  return exports;
}
const config = load('../src/lib/services/settingsService.ts');
const settingsImport = { '@/lib/services/settingsService': config };
const catalog = load('../src/modules/config/catalog.ts', settingsImport);
const { customModelCandidate } = load('../src/modules/config/simpleAiModel.ts', {
  ...settingsImport,
  './catalog': catalog,
});

test('an unlisted model stays pinned to the provider the user chose', () => {
  const choice = customModelCandidate('Groq', ' example/model ', config.DEFAULT_SETTINGS, 'abc');
  assert.equal(choice.value, 'groq::example/model');
  assert.deepEqual(choice.entry, { id: 'abc', provider: 'groq', model: 'example/model' });
});
test('picking a preset or adding the same ID again does not duplicate it', () => {
  const preset = catalog.PROVIDER_BY_KEY.OpenAI.models[0];
  assert.deepEqual(customModelCandidate('OpenAI', preset.id, config.DEFAULT_SETTINGS, 'x'), {
    value: preset.id,
  });
  const saved = {
    ...config.DEFAULT_SETTINGS,
    customModels: [{ id: 'a', provider: 'groq', model: 'example/model' }],
  };
  assert.deepEqual(customModelCandidate('Groq', 'example/model', saved, 'b'), {
    value: 'groq::example/model',
  });
});
test('Ollama keeps the selected pulled model alongside its routing value', () => {
  const c = customModelCandidate('Ollama', 'llama3.2:latest', config.DEFAULT_SETTINGS, 'x');
  assert.equal(c.value, 'ollama');
  assert.equal(c.ollamaModel, 'llama3.2:latest');
});
