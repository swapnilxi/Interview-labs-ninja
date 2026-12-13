'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { projectService, type Project as TodoProject } from '@/lib/services/projectService';
import { toast } from '@/lib/ui/toast';
import {
  loadSimulationState,
  saveSimulationState,
  type CompanySimulationProject,
  type CompanySimulationState,
  type SimulationCompany,
  type SimulationDifficulty,
} from './companySimulationStore';
import { primaryButton } from './ui';

const ACCENT_STYLES: Record<
  SimulationCompany['accent'],
  { border: string; badge: string; dot: string }
> = {
  blue: {
    border: 'border-blue-500/30 hover:border-blue-500/50',
    badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-300 border-blue-500/30',
    dot: 'bg-blue-500',
  },
  sky: {
    border: 'border-sky-400/30 hover:border-sky-400/50',
    badge: 'bg-sky-500/10 text-sky-600 dark:text-sky-300 border-sky-400/30',
    dot: 'bg-sky-400',
  },
  indigo: {
    border: 'border-indigo-500/30 hover:border-indigo-500/50',
    badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
    dot: 'bg-indigo-500',
  },
  emerald: {
    border: 'border-emerald-500/30 hover:border-emerald-500/50',
    badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  amber: {
    border: 'border-amber-500/30 hover:border-amber-500/50',
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/30',
    dot: 'bg-amber-500',
  },
  purple: {
    border: 'border-purple-500/30 hover:border-purple-500/50',
    badge: 'bg-purple-500/10 text-purple-600 dark:text-purple-300 border-purple-500/30',
    dot: 'bg-purple-500',
  },
};

export default function CompanySimulationView() {
  const [state, setState] = useState<CompanySimulationState>(() => loadSimulationState());
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');

  const [addCompanyOpen, setAddCompanyOpen] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyTagline, setCompanyTagline] = useState('');
  const [companyDesc, setCompanyDesc] = useState('');
  const [companyAccent, setCompanyAccent] = useState<SimulationCompany['accent']>('indigo');

  const [addProjectOpen, setAddProjectOpen] = useState(false);
  const [projCompanyId, setProjCompanyId] = useState('');
  const [projTitle, setProjTitle] = useState('');
  const [projSummary, setProjSummary] = useState('');
  const [projDifficulty, setProjDifficulty] = useState<SimulationDifficulty>('Advanced');
  const [projHours, setProjHours] = useState('12');
  const [projTech, setProjTech] = useState('');
  const [projTasks, setProjTasks] = useState('');

  const [attachTarget, setAttachTarget] = useState<CompanySimulationProject | null>(null);
  const [todoProjects, setTodoProjects] = useState<TodoProject[]>([]);
  const [todoLoading, setTodoLoading] = useState(false);
  const [selectedTodoId, setSelectedTodoId] = useState<string>('__new__');
  const [newFolderName, setNewFolderName] = useState('');
  const [attaching, setAttaching] = useState(false);

  useEffect(() => {
    setState(loadSimulationState());
  }, []);

  const updateState = (next: CompanySimulationState) => {
    setState(next);
    saveSimulationState(next);
  };

  const handleAddCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;
    const id = `${companyName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const nextCompany: SimulationCompany = {
      id,
      name: companyName.trim(),
      tagline: companyTagline.trim() || 'Production Engineering Simulation',
      description: companyDesc.trim() || `Simulate real-world engineering workflows at ${companyName.trim()}.`,
      accent: companyAccent,
      isCustom: true,
    };
    updateState({ ...state, companies: [...state.companies, nextCompany] });
    setCompanyName('');
    setCompanyTagline('');
    setCompanyDesc('');
    setAddCompanyOpen(false);
    setSelectedCompany(id);
    toast.success(`Added ${nextCompany.name}`);
  };

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    const companyId = projCompanyId || state.companies[0]?.id;
    if (!companyId || !projTitle.trim()) return;
    const techStack = projTech
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const tasks = projTasks
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((title, i) => ({ id: `task-${Date.now()}-${i}`, title, completed: false }));
    const nextProj: CompanySimulationProject = {
      id: `sim-${Date.now().toString(36)}`,
      companyId,
      title: projTitle.trim(),
      summary: projSummary.trim() || 'Production engineering simulation brief.',
      difficulty: projDifficulty,
      estimatedHours: Math.max(1, Number(projHours) || 10),
      techStack: techStack.length ? techStack : ['Architecture', 'Production'],
      tasks: tasks.length
        ? tasks
        : [{ id: `task-${Date.now()}-0`, title: 'Design system architecture & milestones', completed: false }],
      isCustom: true,
    };
    updateState({ ...state, projects: [nextProj, ...state.projects] });
    setProjTitle('');
    setProjSummary('');
    setProjTech('');
    setProjTasks('');
    setAddProjectOpen(false);
    toast.success(`Added simulation project “${nextProj.title}”`);
  };

  const toggleTask = (projectId: string, taskId: string) => {
    updateState({
      ...state,
      projects: state.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
            }
          : p
      ),
    });
  };

  const openAttachDialog = async (project: CompanySimulationProject) => {
    if (attachTarget?.id === project.id) {
      setAttachTarget(null);
      return;
    }
    setAttachTarget(project);
    setNewFolderName(project.title);
    setSelectedTodoId(project.linkedTodoProjectId ? String(project.linkedTodoProjectId) : '__new__');
    setTodoLoading(true);
    try {
      const list = await projectService.fetchProjects();
      setTodoProjects(list);
    } finally {
      setTodoLoading(false);
    }
  };

  const handleAttachToPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachTarget) return;
    setAttaching(true);
    try {
      const company = state.companies.find((c) => c.id === attachTarget.companyId);
      let targetId: number | null = null;
      let targetTitle = '';

      if (selectedTodoId === '__new__') {
        const title = newFolderName.trim() || attachTarget.title;
        const created = await projectService.createProject({
          title,
          description: `${company ? `[${company.name}] ` : ''}${attachTarget.summary}`,
        });
        if (!created) throw new Error('Could not create To-Do plan folder');
        targetId = created.id;
        targetTitle = created.title;
      } else {
        targetId = Number(selectedTodoId);
        targetTitle = todoProjects.find((p) => p.id === targetId)?.title ?? 'Plan folder';
      }

      for (const task of attachTarget.tasks) {
        await projectService.createNode(targetId, {
          title: task.title,
          node_type: 'action',
          generation_type: 'manual',
          context: company ? `Company Simulation: ${company.name} — ${attachTarget.title}` : attachTarget.title,
        });
      }

      updateState({
        ...state,
        projects: state.projects.map((p) =>
          p.id === attachTarget.id
            ? { ...p, linkedTodoProjectId: targetId, linkedTodoProjectTitle: targetTitle }
            : p
        ),
      });
      toast.success(`Attached “${attachTarget.title}” to To-Do Plan folder “${targetTitle}”`);
      setAttachTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to attach to To-Do plan');
    } finally {
      setAttaching(false);
    }
  };

  const filteredProjects =
    selectedCompany === 'ALL'
      ? state.projects
      : state.projects.filter((p) => p.companyId === selectedCompany);

  return (
    <div className="space-y-8">
      {/* Header & actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="font-heading text-xl font-semibold text-foreground">
            Company Simulation
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add companies and production simulation projects, track engineering briefs, and attach any project directly to a{' '}
            <Link href="/ai-todo?tab=plan" className="font-medium lab-ink hover:underline">
              To-Do Plan folder
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAddCompanyOpen((v) => !v)}
            className="todo-btn todo-btn-secondary h-9 px-3 text-xs font-semibold"
          >
            <Icon name="BuildingOffice2Icon" size={14} />
            Add Company
          </button>
          <button
            type="button"
            onClick={() => {
              setProjCompanyId(selectedCompany !== 'ALL' ? selectedCompany : (state.companies[0]?.id ?? ''));
              setAddProjectOpen((v) => !v);
            }}
            className={primaryButton}
          >
            <Icon name="PlusIcon" size={15} />
            Add Company Project
          </button>
        </div>
      </div>

      {/* Add Company Form */}
      {addCompanyOpen && (
        <form onSubmit={handleAddCompany} className="lab-edge rounded-2xl bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">New Simulation Company</h3>
            <button type="button" onClick={() => setAddCompanyOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Company name (e.g. Stripe, OpenAI)"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Team / focus tagline (e.g. Payments & Distributed Ledger)"
              value={companyTagline}
              onChange={(e) => setCompanyTagline(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Company engineering constraints, stack, or overview..."
            value={companyDesc}
            onChange={(e) => setCompanyDesc(e.target.value)}
            className="todo-input w-full px-3 py-2 text-sm resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <span>Accent:</span>
              <select
                value={companyAccent}
                onChange={(e) => setCompanyAccent(e.target.value as SimulationCompany['accent'])}
                className="todo-input h-8 px-2 text-xs"
              >
                <option value="blue">Blue</option>
                <option value="sky">Sky</option>
                <option value="indigo">Indigo</option>
                <option value="emerald">Emerald</option>
                <option value="amber">Amber</option>
                <option value="purple">Purple</option>
              </select>
            </label>
            <button type="submit" className={primaryButton}>
              Save Company
            </button>
          </div>
        </form>
      )}

      {/* Add Company Project Form */}
      {addProjectOpen && (
        <form onSubmit={handleAddProject} className="lab-edge rounded-2xl bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">New Company Simulation Project</h3>
            <button type="button" onClick={() => setAddProjectOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={projCompanyId || state.companies[0]?.id || ''}
              onChange={(e) => setProjCompanyId(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            >
              {state.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Project title"
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Brief summary of the engineering problem..."
            value={projSummary}
            onChange={(e) => setProjSummary(e.target.value)}
            className="todo-input w-full px-3 py-2 text-sm resize-none"
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={projDifficulty}
              onChange={(e) => setProjDifficulty(e.target.value as SimulationDifficulty)}
              className="todo-input px-3 py-2 text-sm"
            >
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
              <option value="Staff">Staff</option>
            </select>
            <input
              type="number"
              min={1}
              max={200}
              placeholder="Estimated hours"
              value={projHours}
              onChange={(e) => setProjHours(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Tech stack (comma-separated)"
              value={projTech}
              onChange={(e) => setProjTech(e.target.value)}
              className="todo-input px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            placeholder="Tasks / milestones (one per line)..."
            value={projTasks}
            onChange={(e) => setProjTasks(e.target.value)}
            className="todo-input w-full px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button type="submit" className={primaryButton}>
              Create Simulation Project
            </button>
          </div>
        </form>
      )}

      {/* Company Overview Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {state.companies.map((company) => {
          const style = ACCENT_STYLES[company.accent] ?? ACCENT_STYLES.indigo;
          const count = state.projects.filter((p) => p.companyId === company.id).length;
          return (
            <button
              key={company.id}
              type="button"
              onClick={() => setSelectedCompany((prev) => (prev === company.id ? 'ALL' : company.id))}
              className={`text-left rounded-2xl border bg-card p-5 space-y-2.5 transition-colors ${style.border} ${
                selectedCompany === company.id ? 'ring-2 ring-primary/40' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                  {company.name}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {count} {count === 1 ? 'project' : 'projects'}
                </span>
              </div>
              <h3 className="text-base font-semibold text-foreground">{company.tagline}</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">{company.description}</p>
            </button>
          );
        })}
      </div>

      {/* Company Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCompany('ALL')}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            selectedCompany === 'ALL'
              ? 'border-primary/40 lab-tint lab-ink'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          All Companies ({state.projects.length})
        </button>
        {state.companies.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedCompany(c.id)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedCompany === c.id
                ? 'border-primary/40 lab-tint lab-ink'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Simulation Projects Grid */}
      <div className="grid gap-4 md:grid-cols-2 items-start">
        {filteredProjects.map((project) => {
          const company = state.companies.find((c) => c.id === project.companyId);
          const style = ACCENT_STYLES[company?.accent ?? 'indigo'];
          const doneCount = project.tasks.filter((t) => t.completed).length;

          return (
            <article key={project.id} className="lab-edge flex flex-col justify-between rounded-2xl bg-card p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {company && (
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.badge}`}>
                      {company.name}
                    </span>
                  )}
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {project.difficulty}
                  </span>
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                    {project.estimatedHours}h
                  </span>
                  <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
                    {doneCount}/{project.tasks.length} tasks
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-foreground">{project.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{project.summary}</p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {project.techStack.map((tech) => (
                    <span key={tech} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {tech}
                    </span>
                  ))}
                </div>

                <ul className="space-y-1.5 border-t pt-3">
                  {project.tasks.map((task) => (
                    <li key={task.id}>
                      <label className="flex items-start gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={task.completed}
                          onChange={() => toggleTask(project.id, task.id)}
                          className="mt-0.5 rounded border-border"
                        />
                        <span className={task.completed ? 'line-through text-muted-foreground' : 'text-foreground'}>
                          {task.title}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                {project.linkedTodoProjectId ? (
                  <Link
                    href={`/ai-todo?tab=plan&project=${project.linkedTodoProjectId}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Icon name="FolderIcon" size={14} />
                    <span>Open in Plan: {project.linkedTodoProjectTitle || 'Folder'}</span>
                    <Icon name="ArrowTopRightOnSquareIcon" size={12} />
                  </Link>
                ) : (
                  <span className="text-xs text-muted-foreground">Not linked to a To-Do Plan yet</span>
                )}
                <button
                  type="button"
                  onClick={() => void openAttachDialog(project)}
                  aria-expanded={attachTarget?.id === project.id}
                  className="todo-btn todo-btn-secondary h-8 px-3 text-xs font-semibold"
                >
                  <Icon name="LinkIcon" size={13} />
                  {project.linkedTodoProjectId ? 'Sync / Re-attach' : 'Attach to To-Do Plan'}
                </button>
              </div>

              {attachTarget?.id === project.id && (
                <form onSubmit={handleAttachToPlan} className="border-t pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-foreground">
                        Attach to To-Do Plan Folder
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        Exports {attachTarget.tasks.length} tasks into{' '}
                        <span className="font-medium text-foreground">AI To-Do → Plan &amp; Project</span>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachTarget(null)}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Close
                    </button>
                  </div>
                  {todoLoading ? (
                    <p className="text-xs text-muted-foreground">Loading your To-Do Plan folders…</p>
                  ) : (
                    <div className="grid gap-2.5">
                      <select
                        value={selectedTodoId}
                        onChange={(e) => setSelectedTodoId(e.target.value)}
                        className="todo-input px-3 py-2 text-xs"
                      >
                        <option value="__new__">+ Create new To-Do Plan folder</option>
                        {todoProjects.map((tp) => (
                          <option key={tp.id} value={String(tp.id)}>
                            {tp.title}
                          </option>
                        ))}
                      </select>
                      {selectedTodoId === '__new__' && (
                        <input
                          type="text"
                          required
                          placeholder="New folder name"
                          value={newFolderName}
                          onChange={(e) => setNewFolderName(e.target.value)}
                          className="todo-input px-3 py-2 text-xs"
                        />
                      )}
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setAttachTarget(null)} className="todo-btn todo-btn-ghost h-8 px-3 text-xs">
                      Cancel
                    </button>
                    <button type="submit" disabled={attaching || todoLoading} className="todo-btn todo-btn-primary h-8 px-3 text-xs">
                      {attaching ? 'Attaching…' : 'Attach to Plan Folder'}
                    </button>
                  </div>
                </form>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
