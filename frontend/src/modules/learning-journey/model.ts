import type { DSATopic } from '../labs/dsa-lab/types';

export const STAGES = [
  { id: 'understand', title: 'Understand', sections: ['problem', 'prerequisites'] },
  { id: 'intuition', title: 'Build intuition', sections: ['theory', 'hyperparameters'] },
  { id: 'approaches', title: 'Explore approaches', sections: ['approaches', 'comparison'] },
  { id: 'visualize', title: 'Visualize', sections: ['visual'] },
  { id: 'implement', title: 'Implement', sections: ['implementation'] },
  {
    id: 'recall',
    title: 'Master and recall',
    sections: ['pitfalls', 'quiz', 'interview', 'applications', 'paper', 'references'],
  },
] as const;
export type StageId = (typeof STAGES)[number]['id'];
export type RecallGrade = 'again' | 'recalled';
export const REVIEW_DAYS = [1, 3, 7, 14, 30] as const;

export interface LearningAttempt {
  correct: boolean;
  assisted: boolean;
  at: number;
}

export interface TopicEvidence {
  attempts: Record<string, LearningAttempt>;
  independentSolvedAt?: number;
  independentAttemptedAt?: number;
  review?: { due: number; interval: number; successful: number };
}

export interface LearningPosition {
  topicId: string;
  subtopicId?: string;
  stage: StageId;
  at: number;
}

export interface LearningNote {
  id: string;
  topicId: string;
  text: string;
  kind: 'quiz' | 'code' | 'manual';
  at: number;
  count: number;
  resolved: boolean;
}

export interface JourneyData {
  position: LearningPosition | null;
  visits: Record<string, number>;
  evidence: Record<string, TopicEvidence>;
  notes: LearningNote[];
  minutes: number;
  objective: string;
  savedTopics: string[];
}

export const EMPTY_JOURNEY: JourneyData = {
  position: null,
  visits: {},
  evidence: {},
  notes: [],
  minutes: 30,
  objective: '',
  savedTopics: [],
};

export const EMPTY_EVIDENCE: TopicEvidence = { attempts: {} };

export function isStage(value: string | null | undefined): value is StageId {
  return STAGES.some(({ id }) => id === value);
}

export function topicHref(id: string, stage: StageId = 'understand', subtopicId?: string) {
  const params = new URLSearchParams({ topic: id, stage, from: 'journey' });
  if (subtopicId) params.set('sub', subtopicId);
  return `/dsa-lab?${params}`;
}

export function cataloguePatterns(topics: readonly DSATopic[]) {
  const groups = new Map<string, DSATopic[]>();
  for (const topic of topics) {
    const existing = groups.get(topic.category);
    if (existing) existing.push(topic);
    else groups.set(topic.category, [topic]);
  }
  return [...groups].map(([name, problems], index) => ({ name, problems, index }));
}

export function scheduleReview(
  previous: TopicEvidence['review'],
  grade: RecallGrade,
  at: number
): NonNullable<TopicEvidence['review']> {
  if (previous && grade === 'recalled' && at < previous.due) return previous;
  const interval =
    grade === 'again' ? 0 : Math.min(previous ? previous.interval + 1 : 0, REVIEW_DAYS.length - 1);
  const due = new Date(at);
  due.setDate(due.getDate() + REVIEW_DAYS[interval]);
  return {
    due: due.getTime(),
    interval,
    successful: (previous?.successful ?? 0) + Number(grade === 'recalled'),
  };
}

export function recordQuizAnswer(
  data: JourneyData,
  topicId: string,
  question: string,
  correct: boolean,
  assisted: boolean,
  at: number
): JourneyData {
  const previous = data.evidence[topicId] ?? EMPTY_EVIDENCE;
  const key = `quiz:${question.slice(0, 1200)}`;
  const attempts = Object.hasOwn(previous.attempts, key)
    ? previous.attempts
    : {
        ...previous.attempts,
        [key]: { correct, assisted, at },
      };
  const id = `${topicId}:${key}`;
  const oldNote = data.notes.find((entry) => entry.id === id);
  const review = !correct
    ? scheduleReview(previous.review, 'again', at)
    : (previous.review ?? scheduleReview(undefined, 'again', at));
  const notes = correct
    ? data.notes
    : [
        {
          id,
          topicId,
          text: question,
          kind: 'quiz' as const,
          at,
          count: (oldNote?.count ?? 0) + 1,
          resolved: false,
        },
        ...data.notes.filter((entry) => entry.id !== id),
      ];
  return {
    ...data,
    notes,
    evidence: { ...data.evidence, [topicId]: { ...previous, attempts, review } },
  };
}

export function recordIndependentRun(
  data: JourneyData,
  topicId: string,
  passed: boolean,
  at: number
): JourneyData {
  const previous = data.evidence[topicId] ?? EMPTY_EVIDENCE;
  return {
    ...data,
    evidence: {
      ...data.evidence,
      [topicId]: {
        ...previous,
        independentAttemptedAt: previous.independentAttemptedAt ?? at,
        independentSolvedAt: previous.independentSolvedAt ?? (passed ? at : undefined),
        review: previous.review ?? scheduleReview(undefined, 'again', at),
      },
    },
  };
}

export const MASTERY_RULES = { quizQuestions: 3, quizAccuracy: 0.75, recalls: 2 };

export function mastery(evidence: TopicEvidence | undefined, visited: boolean, completed: boolean) {
  const independent = Object.values(evidence?.attempts ?? {}).filter((a) => !a.assisted);
  const correct = independent.filter((a) => a.correct).length;
  const proficient =
    independent.length >= MASTERY_RULES.quizQuestions &&
    correct / independent.length >= MASTERY_RULES.quizAccuracy;
  if (
    proficient &&
    evidence?.independentSolvedAt &&
    (evidence.review?.successful ?? 0) >= MASTERY_RULES.recalls
  )
    return 'Mastered';
  if (proficient) return 'Proficient';
  if (
    independent.length ||
    evidence?.independentSolvedAt ||
    evidence?.independentAttemptedAt ||
    evidence?.review
  )
    return 'Developing';
  if (visited || completed) return 'Learning';
  return 'Unexplored';
}

export function localDay(at: number) {
  const date = new Date(at);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function completionTime(value: string | null) {
  if (!value) return NaN;
  return Date.parse(
    /^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d$/.test(value) ? value.replace(' ', 'T') + 'Z' : value
  );
}

export function learningStreak(times: number[], at: number) {
  const days = new Set(times.filter(Number.isFinite).map(localDay));
  const cursor = new Date(at);
  if (!days.has(localDay(at))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(localDay(cursor.getTime()))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
