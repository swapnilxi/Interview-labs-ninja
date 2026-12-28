/**
 * fe-apis/labSections/quiz.ts
 *
 * Port of backend/modules/lab_sections/quiz.py: the quiz prompt and the validation/shuffling of
 * the model's answer. The prompt text is copied verbatim so both backends ask the same thing --
 * keep the two in sync.
 */

import type { QuizQuestion } from './db';

const DOMAINS: Record<string, string> = {
  dsa: 'Data Structures & Algorithms interview',
  cv: 'Computer Vision interview',
  system_design: 'System Design interview',
  communication: 'Business Communication & Leadership',
  finance: 'Finance & AI-in-Finance',
  business: 'Business & E-commerce Growth',
  python: 'Python programming',
  genai: 'Generative AI & AI engineering',
};

interface QuizProfile {
  category: string;
  related: string;
  /** '{count}' is replaced with the number of questions. */
  focus: string;
  closing: string;
}

// What the quiz asks about: the interview labs share the default (the original DSA-shaped text), the others have
// their own. Same texts as _DEFAULT_PROFILE / _PROFILES in backend/modules/lab_sections/quiz.py.
const DEFAULT_PROFILE: QuizProfile = {
  category: 'Pattern family',
  related: 'Related problems in the same family',
  focus:
    "Write {count} questions that are about this specific topic AND the concepts around it: the problem's key " +
    'insight and invariant, its time/space complexity, edge cases and common bugs, the underlying pattern and the ' +
    'prerequisite ideas, and how it differs from or generalises to the related problems listed. Mix the kinds: ' +
    'conceptual, complexity, bug-spotting / edge case, pattern recognition ("which approach fits this variant?"), ' +
    'and short predict-the-result questions.',
  closing: 'Test understanding that matters in an interview, not trivia.',
};
const PROFILES: Record<string, QuizProfile> = {
  communication: {
    category: 'Skill area',
    related: 'Related lessons in the same area',
    focus:
      'Write {count} questions that are about this specific skill AND the ideas around it: choosing the right ' +
      'words, tone and structure for a situation, spotting what is wrong with a message or reply, the frameworks ' +
      'behind the skill, and how it changes with the audience (a manager, a client, a team, another culture). ' +
      'Mix the kinds: scenario judgement ("which reply works best here?"), spot-the-mistake, business English ' +
      'word choice and grammar, framework recognition, and short what-happens-next questions.',
    closing: 'Test judgement that matters in real conversations at work, not trivia.',
  },
  business: {
    category: 'Area', related: 'Related lessons',
    focus: 'Write {count} applied business questions on this topic: funnel metrics, customer choices, unit economics, experiment design and trade-offs. Use small hypothetical numbers and clear assumptions.',
    closing: 'Test decisions, not trivia.',
  },
  finance: {
    category: 'Area',
    related: 'Related lessons in the same area',
    focus:
      'Write {count} questions that are about this specific topic AND the concepts around it: what the key terms ' +
      'mean, small calculations with round numbers, how to read a result correctly, common beginner ' +
      'misconceptions, and, where the topic involves data or AI, what the model or code is doing and where it can ' +
      'go wrong. Mix the kinds: conceptual, quick calculation (numbers small enough to work out in your head), ' +
      'interpret-the-result, spot-the-mistake, and which-method-fits-this-case questions.',
    closing: 'Test understanding a beginner needs to use this in real life or at work, not trivia.',
  },
  python: {
    category: 'Area',
    related: 'Related lessons in the same area',
    focus:
      'Write {count} questions that are about this specific topic AND the concepts around it: what a short ' +
      'snippet prints or returns (write the 1-3 line snippet inline in the question, statements separated by ' +
      'semicolons), how the feature works under the hood, common bugs and gotchas, the Pythonic way to write ' +
      'something, and when to use this feature instead of an alternative. Mix the kinds: predict-the-output, ' +
      'spot-the-bug, conceptual, and which-version-is-more-Pythonic questions.',
    closing: 'Test understanding that matters when writing real Python, not trivia.',
  },
  genai: {
    category: 'Area',
    related: 'Related lessons in the same area',
    focus:
      'Write {count} questions that are about this specific topic AND the concepts around it: what the key terms ' +
      'mean, how the mechanism works step by step (tokens, embeddings, attention, retrieval, tool calls), what a ' +
      'short snippet or configuration does (write it inline in the question), where it fails (hallucination, ' +
      'context limits, cost, latency, prompt injection), and which design fits a given situation. Mix the kinds: ' +
      'conceptual, trade-off ("which approach fits this case?"), spot-the-failure, small calculation with round ' +
      'numbers (tokens, dimensions, cost), and what-happens-next questions.',
    closing: 'Test understanding that matters when building and reasoning about real AI systems, not trivia.',
  },
};

// Only the most recent questions go back into the prompt: enough to steer away from repeats.
const MAX_PREVIOUS_IN_PROMPT = 40;
const PREVIOUS_CHARS = 220;

export function buildQuizPrompt(a: {
  lab: string;
  topicName: string;
  topicBrief: string;
  category: string;
  prerequisites: string[];
  relatedTopics: string[];
  subtopicName: string;
  subtopicBrief: string;
  previousQuestions: string[];
  count: number;
  sectionGuidance?: string;
  standingContext?: string;
  /** From labProjects/knowledge quizPromptParts ('' = no project). */
  projectBlocks?: string;
  projectRules?: string;
}): string {
  const domain = DOMAINS[a.lab] ?? 'technical interview';
  const profile = PROFILES[a.lab] ?? DEFAULT_PROFILE;
  const lines = [`Topic: ${a.topicName}`];
  if (a.topicBrief) lines.push(`Brief: ${a.topicBrief}`);
  if (a.category) lines.push(`${profile.category}: ${a.category}`);
  const prereqs = a.prerequisites.filter(Boolean);
  if (prereqs.length) lines.push('Prerequisites: ' + prereqs.join(', '));
  const related = a.relatedTopics.filter(Boolean);
  if (related.length) lines.push(`${profile.related}: ` + related.join('; '));
  if (a.subtopicName) {
    const focus = a.subtopicBrief ? `${a.subtopicName} — ${a.subtopicBrief}` : a.subtopicName;
    lines.push(`Learner is currently on this sub-topic: ${focus}`);
  }
  let context = lines.join('\n') + (a.projectBlocks ?? '');

  const standing = (a.standingContext ?? '').trim();
  if (standing) {
    context +=
      '\n\nStanding context about the learner (applies to every section of this lab; use it to tailor depth, ' +
      `examples and language):\n"""\n${standing}\n"""`;
  }
  const guidance = (a.sectionGuidance ?? '').trim();
  if (guidance) {
    context += `\n\nQuiz requirements from the learner (follow these closely, in addition to the rules below):\n${guidance}`;
  }

  const prev = a.previousQuestions
    .filter((q) => q && q.trim())
    .map((q) => q.trim().replace(/\n/g, ' ').slice(0, PREVIOUS_CHARS))
    .slice(-MAX_PREVIOUS_IN_PROMPT);
  let avoid = '';
  if (prev.length) {
    const listing = prev.map((q) => `- ${q}`).join('\n');
    avoid = `\n\nThe learner has already seen these questions. Do not repeat them or ask near-duplicates; cover new ground:\n${listing}`;
  }

  return `You are a senior coach writing a multiple-choice quiz for a ${domain} prep app.

${context}

${profile.focus.split('{count}').join(String(a.count))}${a.projectRules ?? ''}

Rules:
- Exactly 4 options per question, exactly one correct. Distractors must be plausible and reflect real misconceptions, not obvious throwaways. Never use "all of the above" or "none of the above".
- Make the four options similar in length and level of detail; the correct one must not be the longest or most specific.
- Every question must stand alone: never refer to code, a snippet, a figure or a table that isn't written out in the question itself. If a question needs a snippet, describe it in a sentence or two.
- Plain text only in "q", the options and "explanation": no markdown, no code fences. A short inline expression such as nums[i] - k is fine.
- "explanation" is 1-3 sentences: why the correct option is right and why the most tempting wrong one is not.
- ${profile.closing}${avoid}

Respond with ONLY a JSON array of ${a.count} objects, no text outside it, each shaped exactly:
{"q": "question text", "options": ["option A", "option B", "option C", "option D"], "answer": <0-3, index of the correct option>, "explanation": "..."}`;
}

function asAnswerIndex(value: unknown): number | null {
  if (typeof value === 'boolean') return null;
  if (typeof value === 'number')
    return Number.isInteger(value) && value >= 0 && value <= 3 ? value : null;
  if (typeof value === 'string') {
    const v = value.trim();
    if (/^\d+$/.test(v) && Number(v) <= 3) return Number(v);
    if (v.length === 1 && 'ABCD'.includes(v.toUpperCase())) return 'ABCD'.indexOf(v.toUpperCase());
  }
  return null;
}

/**
 * Keep well-formed questions only and shuffle each one's options. Models strongly favour putting the
 * right answer in B or C, so options are shuffled here and `answer` re-pointed at where it landed.
 */
export function normalizeQuestions(
  raw: unknown,
  random: () => number = Math.random
): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const q = typeof rec.q === 'string' ? rec.q : rec.question;
    const opts = rec.options;
    const explanation = typeof rec.explanation === 'string' ? rec.explanation : '';
    const ans = asAnswerIndex(rec.answer);
    if (
      typeof q !== 'string' ||
      !q.trim() ||
      !Array.isArray(opts) ||
      opts.length !== 4 ||
      ans === null
    )
      continue;
    if (!opts.every((o) => typeof o === 'string' && o.trim())) continue;
    const options = (opts as string[]).map((o) => o.trim());
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) continue;
    const key = q.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const order = [0, 1, 2, 3];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    out.push({
      q: q.trim(),
      options: order.map((i) => options[i]),
      answer: order.indexOf(ans),
      explanation: explanation.trim(),
    });
  }
  return out;
}
