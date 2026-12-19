import type { ProgressCount } from './metrics';

export type Subject = {
  id: string;
  title: string;
  description: string;
  source: 'legacy' | 'lab' | 'lms' | 'custom';
  sourceId: string;
  position: number;
  archived: number;
  weeklyTarget: number;
};

export type Item = {
  id: string;
  resourceId: string | null;
  title: string;
  description: string;
  topic: string;
  difficulty: string;
  kind: string;
  href: string;
  dueOn: string | null;
  addedBy: number | null;
  assignedTo: number | null;
  doneBy: number[];
  eligibleCount: number;
};

export type Member = { id: number; name: string; role: string; isHost: boolean; canNudge: boolean };
export type SubjectMetrics = ProgressCount & {
  subjectId: string;
  days: Record<string, number>;
  target: number;
};
export type MemberMetrics = Member & { subjects: SubjectMetrics[] };
export type Preferences = {
  muted: boolean;
  optedIn: boolean;
  quietStart: string;
  quietEnd: string;
  timezone: string;
};
export type RequestStatus = 'pending' | 'changes' | 'rejected' | 'approved' | 'linked';
export type LearningRequest = {
  id: string;
  groupId: string;
  groupName: string;
  userId: number;
  kind: 'class' | 'subject' | 'resource';
  title: string;
  description: string;
  objectives: string;
  context: string;
  response: string;
  status: RequestStatus;
  subjectId: string | null;
};
export type Workspace = {
  subjects: Subject[];
  members: MemberMetrics[];
  me: number;
  canManage: boolean;
  isMember: boolean;
  preferences: Preferences;
  today: string;
  week: string[];
  items: Item[];
  requests: LearningRequest[];
  discussion: { id: string; body: string; userId: number; name: string; createdAt: string }[];
};
