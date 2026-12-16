import type { LmsClass, LmsLesson, LmsProjectPlanItem, LmsSubject } from '../types';

export type AgentTaskInput = { lmsClass: LmsClass; subject?: LmsSubject | null; lesson?: LmsLesson; item?: LmsProjectPlanItem; setup?: boolean };
const clean = (value: unknown, max = 3000) => String(value ?? '').replace(/\b(?:sk|AIza|ghp|github_pat)[-_][A-Za-z0-9_-]{12,}\b/g, '[REDACTED]').trim().slice(0, max);
export function taskFilename(title: string, setup = false) {
  if (setup) return 'day_00_agent_task.md';
  const day = /^day\s*0*(\d+)\b/i.exec(title.trim());
  const slug = day ? 'day_' + day[1].padStart(2, '0') : clean(title, 100).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'topic';
  return slug + '_agent_task.md';
}
function locate(plan: LmsProjectPlanItem[], id?: string): LmsProjectPlanItem | undefined {
  for (const item of plan) {
    if (id && item.lesson_id === id) return item;
    const nested = locate(item.sublessons || [], id);
    if (nested) return nested;
  }
}
export function buildAgentTask({ lmsClass, subject, lesson, item, setup }: AgentTaskInput) {
  const plan = subject?.project_plan || [];
  const target = item || locate(plan, lesson?.id);
  const title = setup ? 'Day 0 — Project details & scaffold' : lesson?.title || target?.title || 'Implementation task';
  const project = subject?.name || lmsClass.name;
  const context = subject?.context_summary || subject?.project_context || subject?.ai_context || '';
  const markdown = [
    '# ' + clean(title, 180),
    '## Project / subject\n' + clean(project, 180) + ' · Class: ' + clean(lmsClass.name, 180) + '\n' + clean(subject?.description || lmsClass.description, 650),
    '## Context\n' + (clean(context, 3500) || 'Inspect the repository and confirm the missing requirements before implementing.') + (lmsClass.ai_context ? '\nClass guidance: ' + clean(lmsClass.ai_context, 750) : ''),
    setup ? '## Task\nInspect the current workspace. If a repository exists, preserve its code, data, tests and configuration; document the architecture and identify gaps. Otherwise propose a minimal stack and scaffold a runnable project: README, dependency manifest, source and test folders, .env.example with placeholders only, and local run/test commands. Create a concise project index with scope, milestones, decisions and next action.' : '## Task\nInspect the existing repository and project index first. Implement only this lesson scope: ' + (clean(target?.focus || lesson?.summary || title, 1300)) + (target?.original_input ? '\nOriginal question/topic: ' + clean(target.original_input, 850) : ''),
    !setup && lesson?.summary ? '## Lesson outcome\n' + clean(lesson.summary, 900) : '',
    !setup && target?.context ? '## Step context\n' + clean(target.context, 1000) : '',
    setup && plan.length ? '## Planned milestones (not evidence of completion)\n' + plan.filter(p=>p.kind!=='questions').slice(0,16).map(p=>'- '+clean(p.title,160)).join('\n') : '',
    '## Acceptance checklist\n- [ ] Implement only the agreed scope; use synthetic or explicitly supplied data.\n- [ ] Add or update focused tests and run relevant checks.\n- [ ] Document changed files, commands, assumptions, actual results and blockers.\n- [ ] Update the project index with the next small milestone; never mark work complete without verification.\n- [ ] Preserve existing data and credentials. Do not deploy, spend money or publish externally without explicit approval.'
  ].filter(Boolean).join('\n\n');
  return { title, filename: taskFilename(title, setup), markdown };
}
