import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function load(path, context = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('exports', 'require', 'window', 'process', outputText)(
    exports,
    () => ({}),
    context.window,
    context.process ?? { env: {} }
  );
  return exports;
}

const { dsaPlannerStep, safeDsaPlannerReturn } = load('../src/lib/navigation/dsaPlannerReturn.ts');

test('the Config return link allows only the planner and retains the step and organizer', () => {
  assert.equal(dsaPlannerStep('style'), 'style');
  assert.equal(dsaPlannerStep('result'), null);
  assert.equal(
    safeDsaPlannerReturn('/dsa-lab?view=myplan&organize=1&plannerStep=patterns&ignored=remove'),
    '/dsa-lab?view=myplan&plannerStep=patterns&organize=1'
  );
  assert.equal(
    safeDsaPlannerReturn('/dsa-lab?view=week&plannerStep=review'),
    '/dsa-lab?view=week&plannerStep=review'
  );
  for (const link of [
    '//example.invalid/dsa-lab?view=week&plannerStep=review',
    '/config?view=week',
    '/dsa-lab?view=week&plannerStep=invalid',
  ]) {
    assert.equal(safeDsaPlannerReturn(link), null);
  }
});

const settings = (data = {}, mode = 'nextjs-api') =>
  load('../src/lib/services/settingsService.ts', {
    window: { localStorage: { getItem: () => JSON.stringify(data) } },
    process: { env: { NEXT_PUBLIC_BACKEND_MODE: mode } },
  });
test('no local or server key requires setup, or remains unknown if the metadata call fails', () => {
  const { aiPlannerSetupStatus } = settings();
  assert.equal(aiPlannerSetupStatus({ hasServerAiKey: false }), 'missing');
  assert.equal(aiPlannerSetupStatus(null), 'unknown');
  assert.equal(aiPlannerSetupStatus({ hasServerAiKey: true }), 'configured');
  assert.equal(
    settings({ geminiKey: '  ' }).aiPlannerSetupStatus({ hasServerAiKey: false }),
    'missing'
  );
});

test('a newly saved browser key or a supported keyless model does not show the missing-key warning', () => {
  const backend = { hasServerAiKey: false };
  assert.equal(
    settings({ geminiKey: 'test-key-not-real' }).aiPlannerSetupStatus(backend),
    'configured'
  );
  assert.equal(
    settings({ textGenerationModel: 'ollama' }, 'fastapi').aiPlannerSetupStatus(backend),
    'configured'
  );
  assert.equal(
    settings({ textGenerationModel: 'ollama' }).aiPlannerSetupStatus(backend),
    'missing'
  );
});
