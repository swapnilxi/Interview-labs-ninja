export interface RecordData {
  step?: number;
  stepId?: string;
  studyDates?: string[];
  notes?: string;
  reflection?: string;
  complete?: boolean;
  bookmark?: boolean;
  challenge?: boolean;
  scenarioId?: string;
  lessonId?: string;
  answer?: string;
  feedback?: string;
  coachingHistory?: { branch?: string; response: string; feedback: string }[];
  feedbackSource?: 'ai' | 'guide';
  branch?: string;
  followUp?: string;
  rating?: Record<string, number>;
  assessmentId?: string;
  evidence?: string;
  commitment?: string;
  title?: string;
  category?: string;
  date?: string;
  competency?: string;
  phase?: string;
  percent?: number;
  takeaway?: string;
  exercise?: string;
}

export interface LearnerRecord {
  kind: 'lesson' | 'scenario' | 'journal' | 'assessment' | 'reading';
  id: string;
  data: RecordData;
  updatedAt: string;
}

export type SaveRecord = (
  kind: LearnerRecord['kind'],
  id: string,
  data: RecordData
) => Promise<boolean>;

export function localDate() {
  return new Date().toLocaleDateString('sv-SE');
}
