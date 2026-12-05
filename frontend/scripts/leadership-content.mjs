import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ts from 'typescript';

const modulePath = fileURLToPath(
  new URL('../src/modules/leadership-lab/catalogue.ts', import.meta.url)
);
const target = new URL('../src/modules/leadership-lab/content/catalogue.json', import.meta.url);
const { outputText } = ts.transpileModule(fs.readFileSync(modulePath, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});
const exports = {};
Function('exports', 'require', outputText)(exports, createRequire(modulePath));
const { validateCatalogue } = exports;

const collections = ['phases', 'competencies', 'lessons', 'scenarios', 'assessments', 'books'];
function merge(current, patch) {
  if (!patch || patch.schemaVersion !== current.schemaVersion)
    throw new Error('Import requires the current schemaVersion.');
  for (const key of Object.keys(patch)) {
    if (key !== 'schemaVersion' && !collections.includes(key))
      throw new Error('Unknown collection ' + key + '.');
  }
  const merged = { ...current };
  for (const collection of collections) {
    if (!(collection in patch)) continue;
    const incoming = patch[collection];
    if (!Array.isArray(incoming)) throw new Error(collection + ' must be an array.');
    const seen = new Set();
    const records = new Map(current[collection].map((record) => [record.id, record]));
    incoming.forEach((record, index) => {
      if (!record || typeof record.id !== 'string')
        throw new Error(collection + '[' + index + '] requires an id.');
      if (seen.has(record.id))
        throw new Error(collection + ' contains duplicate ID ' + record.id + '.');
      seen.add(record.id);
      records.set(record.id, record);
    });
    merged[collection] = [...records.values()];
  }
  return merged;
}

try {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && flag !== '--write'))
    throw new Error('Usage: node scripts/leadership-content.mjs [file.json [--write]]');
  const current = JSON.parse(fs.readFileSync(target, 'utf8'));
  const next = file ? merge(current, JSON.parse(fs.readFileSync(file, 'utf8'))) : current;
  const errors = validateCatalogue(next);
  if (errors.length) throw new Error(errors.join('\n'));
  if (file && flag === '--write') {
    const temp = new URL('./catalogue.json.tmp', target);
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' });
    try {
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  console.log(
    `Valid Leadership Lab catalogue (${next.lessons.length} lessons, ${next.scenarios.length} scenarios).`
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
