import sample from './content/catalogue.json';

interface Named {
  id: string;
  title: string;
}

export interface Catalogue {
  schemaVersion: string;
  phases: (Named & { start: number; end: number; focus: string[] })[];
  competencies: Named[];
  lessons: (Named & {
    day: number;
    phaseId: string;
    estimatedMinutes: number;
    competencies: string[];
    concept: string;
    objective?: string;
    framework?: string;
    example?: string;
    scenarioId?: string;
    milestone?: boolean;
    reflection?: string[];
    challenge?: string;
    assessment?: string;
    sections?: { title: string; paragraphs: string[] }[];
  })[];
  scenarios: (Named & {
    mode: string;
    context: string;
    dilemma: string;
    criteria: string[];
    example: string;
    characters?: string[];
    constraints?: string[];
    choices?: string[];
    followUps?: { id: string; label: string; prompt: string }[];
  })[];
  assessments: (Named & { prompt: string })[];
  books: (Named & { author: string; exercise?: string })[];
}

const idPattern = /^[a-z][a-z0-9-]{0,79}$/;
const isText = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

export function validateCatalogue(input: unknown): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return ['Catalogue must be an object.'];
  const data = input as Catalogue;
  if (data.schemaVersion !== '1.0.0') errors.push('schemaVersion must be 1.0.0.');
  const collections = [
    'phases',
    'competencies',
    'lessons',
    'scenarios',
    'assessments',
    'books',
  ] as const;
  const ids = new Set<string>();
  for (const name of collections) {
    const list = data[name];
    if (!Array.isArray(list)) {
      errors.push(name + ' must be an array.');
      continue;
    }
    list.forEach((item, index) => {
      const path = name + '[' + index + ']';
      if (!item || typeof item.id !== 'string' || !idPattern.test(item.id) || !isText(item.title)) {
        errors.push(path + ' requires a valid id and title.');
      } else if (ids.has(item.id)) {
        errors.push(path + ' duplicates ' + item.id + '.');
      } else {
        ids.add(item.id);
      }
    });
  }
  if (errors.length) return errors;
  const stringList = (value: unknown) => Array.isArray(value) && value.every(isText);
  const days = new Set<number>();
  for (const phase of data.phases) {
    if (
      !Number.isInteger(phase.start) ||
      !Number.isInteger(phase.end) ||
      phase.start < 1 ||
      phase.end > 90 ||
      phase.end < phase.start ||
      !stringList(phase.focus)
    ) {
      errors.push(phase.id + ' has invalid dates or focus.');
      continue;
    }
    for (let day = phase.start; day <= phase.end; day++) {
      if (days.has(day)) errors.push('Phase overlap on day ' + day + '.');
      days.add(day);
    }
  }
  if (days.size !== 90) errors.push('Phases must cover days 1 through 90.');
  const lessonDays = new Set<number>();
  for (const lesson of data.lessons) {
    const phase = data.phases.find((entry) => entry.id === lesson.phaseId);
    if (
      !phase ||
      !Number.isInteger(lesson.day) ||
      lesson.day < phase.start ||
      lesson.day > phase.end ||
      lessonDays.has(lesson.day)
    ) {
      errors.push(lesson.id + ' has an invalid or duplicate day.');
    }
    lessonDays.add(lesson.day);
    if (
      !isText(lesson.concept) ||
      !Number.isInteger(lesson.estimatedMinutes) ||
      lesson.estimatedMinutes < 1 ||
      !Array.isArray(lesson.competencies) ||
      !lesson.competencies.every((id) => data.competencies.some((entry) => entry.id === id)) ||
      (lesson.scenarioId !== undefined &&
        !data.scenarios.some((entry) => entry.id === lesson.scenarioId))
    ) {
      errors.push(lesson.id + ' has invalid lesson content or references.');
    }
    for (const field of ['objective', 'framework', 'example', 'challenge', 'assessment'] as const) {
      if (lesson[field] !== undefined && !isText(lesson[field]))
        errors.push(lesson.id + ' has an invalid ' + field + '.');
    }
    if (lesson.reflection !== undefined && !stringList(lesson.reflection))
      errors.push(lesson.id + ' has invalid reflection questions.');
    if (lesson.milestone !== undefined && typeof lesson.milestone !== 'boolean')
      errors.push(lesson.id + ' has an invalid milestone flag.');
    if (
      lesson.sections !== undefined &&
      (!Array.isArray(lesson.sections) ||
        !lesson.sections.every(
          (section) => section && isText(section.title) && stringList(section.paragraphs)
        ))
    ) {
      errors.push(lesson.id + ' has invalid optional sections.');
    }
  }
  for (const scenario of data.scenarios) {
    if (
      !['written', 'choice', 'branching', 'role-play', 'behavioral'].includes(scenario.mode) ||
      ![scenario.context, scenario.dilemma, scenario.example].every(isText) ||
      !stringList(scenario.criteria) ||
      (scenario.mode === 'choice' &&
        (!stringList(scenario.choices) || scenario.choices.length < 2)) ||
      (scenario.mode === 'branching' &&
        (!Array.isArray(scenario.followUps) || !scenario.followUps.length))
    ) {
      errors.push(scenario.id + ' has invalid scenario content.');
    }
    for (const field of ['characters', 'constraints', 'choices'] as const) {
      if (scenario[field] !== undefined && !stringList(scenario[field]))
        errors.push(scenario.id + ' has invalid ' + field + '.');
    }
    if (
      scenario.followUps !== undefined &&
      (!Array.isArray(scenario.followUps) ||
        !scenario.followUps.every(
          (entry) =>
            entry &&
            typeof entry.id === 'string' &&
            idPattern.test(entry.id) &&
            isText(entry.label) &&
            isText(entry.prompt)
        ) ||
        new Set(scenario.followUps.map((entry) => entry?.id)).size !== scenario.followUps.length)
    ) {
      errors.push(scenario.id + ' has invalid follow-ups.');
    }
  }
  for (const assessment of data.assessments)
    if (!isText(assessment.prompt)) errors.push(assessment.id + ' requires a prompt.');
  for (const book of data.books) {
    if (!isText(book.author) || (book.exercise !== undefined && !isText(book.exercise)))
      errors.push(book.id + ' has invalid reading content.');
  }
  return errors;
}

export function normalizeCatalogue(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input;
  const raw = input as Record<string, any>;
  // Already in flat Catalogue shape
  if (Array.isArray(raw.phases) && Array.isArray(raw.books)) return input;

  const manifestPhases: any[] = Array.isArray(raw.manifest?.phases) ? raw.manifest.phases : [];
  const rawLessons: any[] = Array.isArray(raw.lessons) ? raw.lessons : [];
  const rawScenarios: any[] = Array.isArray(raw.scenarios) ? raw.scenarios : [];
  const rawAssessments: any[] = Array.isArray(raw.assessments) ? raw.assessments : [];
  const rawBooks: any[] = Array.isArray(raw.readingList) ? raw.readingList : [];

  const phases = manifestPhases.map((p) => {
    const focusSet = new Set<string>();
    for (const l of rawLessons) {
      if (l.phaseId === p.id && typeof l.title === 'string') {
        const baseTitle = l.title.split(' — ')[0].trim();
        if (baseTitle) focusSet.add(baseTitle);
      }
    }
    return {
      id: p.id,
      title: p.title,
      start: p.startDay ?? p.start,
      end: p.endDay ?? p.end,
      focus: Array.from(focusSet),
    };
  });

  const competencies = (Array.isArray(raw.competencies) ? raw.competencies : []).map((c: any) => ({
    id: c.id,
    title: c.title,
  }));

  const lessons = rawLessons.map((l) => {
    const conceptObj = l.concept && typeof l.concept === 'object' ? l.concept : null;
    const concept =
      typeof l.concept === 'string'
        ? l.concept
        : [conceptObj?.summary, conceptObj?.explanation].filter(Boolean).join(' — ');
    const frameworks: any[] = Array.isArray(conceptObj?.frameworks) ? conceptObj.frameworks : [];
    const framework =
      typeof l.framework === 'string'
        ? l.framework
        : frameworks.length
          ? frameworks.map((f) => `${f.name}: ${(f.steps || []).join(' → ')}`).join('\n')
          : undefined;
    const examples: any[] = Array.isArray(conceptObj?.examples) ? conceptObj.examples : [];
    const example =
      typeof l.example === 'string'
        ? l.example
        : examples.length
          ? examples.map((e) => `${e.context} → ${e.response}`).join('\n')
          : undefined;
    const challenge =
      typeof l.challenge === 'string'
        ? l.challenge
        : l.dailyChallenge?.instructions || l.dailyChallenge?.title;
    const assessment =
      typeof l.assessment === 'string'
        ? l.assessment
        : l.assessment?.questions?.[0]?.prompt;

    return {
      id: l.id,
      title: l.title,
      day: l.day,
      phaseId: l.phaseId,
      estimatedMinutes: l.estimatedMinutes,
      competencies: l.competencies,
      concept,
      objective: l.objective ?? l.learningObjectives?.[0],
      framework,
      example,
      scenarioId: l.scenarioId ?? l.scenarioIds?.[0],
      milestone: l.milestone,
      reflection: l.reflection ?? l.reflectionQuestions,
      challenge,
      assessment,
      sections: l.sections,
    };
  });

  const scenarios = rawScenarios.map((s) => ({
    id: s.id,
    title: s.title,
    mode: s.mode ?? s.type ?? 'written',
    context: s.context,
    dilemma: s.dilemma,
    criteria: s.criteria ?? s.evaluationCriteria ?? [],
    example: s.example ?? s.exemplaryResponse ?? '',
    characters: s.characters,
    constraints: s.constraints,
    choices: s.choices,
    followUps: Array.isArray(s.followUps)
      ? s.followUps.map((f: any, idx: number) =>
          typeof f === 'string'
            ? { id: `follow-up-${idx + 1}`, label: f, prompt: f }
            : f
        )
      : undefined,
  }));

  const assessments = rawAssessments.map((a) => ({
    id: a.id,
    title: a.title,
    prompt: a.prompt ?? (Array.isArray(a.questions) ? a.questions.join(' ') : ''),
  }));

  const books = rawBooks.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    exercise: b.exercise,
  }));

  return {
    schemaVersion: raw.schemaVersion,
    phases,
    competencies,
    lessons,
    scenarios,
    assessments,
    books,
  };
}

const normalizedSample = normalizeCatalogue(sample);
export const catalogueErrors = validateCatalogue(normalizedSample);
export const catalogue: Catalogue | null = catalogueErrors.length
  ? null
  : (normalizedSample as Catalogue);
