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
const { normalizeCatalogue, validateCatalogue } = exports;

const collections = ['phases', 'competencies', 'lessons', 'scenarios', 'assessments', 'books'];
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const collectionPath = (rich, name) =>
  rich && name === 'phases' ? 'manifest.phases' : rich && name === 'books' ? 'readingList' : name;

function getCollection(catalogue, path) {
  return path === 'manifest.phases' ? catalogue.manifest?.phases : catalogue[path];
}

function merge(current, patch, rich) {
  if (!isRecord(patch) || patch.schemaVersion !== current.schemaVersion)
    throw new Error('Import requires the current schemaVersion.');
  for (const key of Object.keys(patch)) {
    if (!['schemaVersion', 'manifest', 'readingList', ...collections].includes(key))
      throw new Error('Unknown collection ' + key + '.');
  }
  if ('manifest' in patch &&
      (!isRecord(patch.manifest) || !Object.hasOwn(patch.manifest, 'phases') ||
        Object.keys(patch.manifest).some((key) => key !== 'phases')))
    throw new Error('Import manifest must contain only phases.');
  if (('manifest' in patch && 'phases' in patch) || ('readingList' in patch && 'books' in patch))
    throw new Error('Specify each collection only once.');
  const merged = { ...current };
  for (const name of collections) {
    const path = collectionPath(rich, name);
    const patchPath = name === 'phases' && 'manifest' in patch ? 'manifest.phases'
      : name === 'books' && 'readingList' in patch ? 'readingList' : name;
    if (patchPath !== 'manifest.phases' && !Object.hasOwn(patch, patchPath)) continue;
    const incoming = getCollection(patch, patchPath);
    if (!Array.isArray(incoming)) throw new Error(patchPath + ' must be an array.');
    const seen = new Set();
    const records = new Map(getCollection(current, path).map((record) => [record.id, record]));
    incoming.forEach((record, index) => {
      if (!isRecord(record) || typeof record.id !== 'string')
        throw new Error(patchPath + '[' + index + '] requires an id.');
      if (seen.has(record.id)) throw new Error(patchPath + ' contains duplicate ID ' + record.id + '.');
      seen.add(record.id);
      const updated = { ...records.get(record.id), ...record };
      if (name === 'phases') {
        // Normalize input aliases only, leaving unrelated fields and other records untouched.
        for (const pair of [['start', 'startDay'], ['end', 'endDay']]) {
          const [alias, canonical] = rich ? pair : [...pair].reverse();
          if (Object.hasOwn(record, alias) && Object.hasOwn(record, canonical))
            throw new Error(record.id + ' specifies both ' + alias + ' and ' + canonical + '.');
          if (Object.hasOwn(record, alias)) updated[canonical] = record[alias];
          if (Object.hasOwn(record, alias) || Object.hasOwn(record, canonical)) delete updated[alias];
        }
      }
      records.set(record.id, updated);
    });
    const values = [...records.values()];
    if (path === 'manifest.phases') merged.manifest = { ...merged.manifest, phases: values };
    else merged[path] = values;
  }
  return merged;
}

function validateSource(input, rich) {
  for (const name of collections) {
    const path = collectionPath(rich, name);
    const rows = getCollection(input, path);
    if (!Array.isArray(rows)) throw new Error(path + ' must be an array.');
    if (!rows.every(isRecord)) throw new Error(path + ' must contain only records.');
  }
  if (rich && (Object.hasOwn(input, 'phases') || Object.hasOwn(input, 'books')))
    throw new Error('Use manifest.phases and readingList in the stored catalogue.');
  const normalized = normalizeCatalogue(input);
  const errors = validateCatalogue(normalized);
  const scenarioIds = new Set(input.scenarios.map((scenario) => scenario.id));
  for (const lesson of input.lessons) {
    if (Object.hasOwn(lesson, 'scenarioIds') &&
        (!Array.isArray(lesson.scenarioIds) || !lesson.scenarioIds.every((id) => scenarioIds.has(id))))
      errors.push(lesson.id + ' has invalid scenarioIds references.');
  }
  if (errors.length) throw new Error(errors.join('\n'));
}

try {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && flag !== '--write'))
    throw new Error('Usage: node scripts/leadership-content.mjs [file.json [--write]]');
  const current = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (!isRecord(current)) throw new Error('Catalogue must be an object.');
  const rich = Object.hasOwn(current, 'manifest') || Object.hasOwn(current, 'readingList');
  validateSource(current, rich);
  const next = file ? merge(current, JSON.parse(fs.readFileSync(file, 'utf8')), rich) : current;
  if (file) validateSource(next, rich);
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
