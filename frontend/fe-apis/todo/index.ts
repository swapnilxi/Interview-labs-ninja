/**
 * fe-apis/todo/index.ts
 *
 * The To-Do suite's Next.js backend (nextjs-api mode) — a TypeScript reimplementation of
 * backend/modules/ai_todo. Serves /todo/* and /pareto/* (next.config.mjs rewrites them to
 * /api/todo/* and /api/pareto/*). A change to ai_todo's Python routers/db must be mirrored
 * here, or the two backend modes silently diverge (see CLAUDE.md, "Dual deployment modes").
 */

import { withDurableVercelSnapshot, withNeonRead, withNeonSync } from '@/lib/server/neonSync';
import { compileRoutes, dispatch } from './router';
import { routes as tasksCoreRoutes } from './tasks/handlersCore';
import { routes as tasksPlanningRoutes } from './tasks/handlersPlanning';
import { routes as quickRoutes } from './quick/handlers';
import { routes as projectRoutes } from './projects/handlers';
import { routes as projectPlanRoutes } from './projects/planHandlers';
import { routes as goalRoutes } from './goals/handlers';
import { routes as scheduleRoutes } from './schedules/handlers';
import { routes as routineRoutes } from './routines/handlers';
import { routes as agentRoutes } from './agent/handlers';
import { routes as importRoutes } from './importData/handlers';
import { routes as paretoRoutes } from './pareto/handlers';

const TODO_ROUTES = compileRoutes([
  ...tasksCoreRoutes,
  ...tasksPlanningRoutes,
  ...quickRoutes,
  ...projectRoutes,
  ...projectPlanRoutes,
  ...goalRoutes,
  ...scheduleRoutes,
  ...routineRoutes,
  ...agentRoutes,
  ...importRoutes,
]);

const PARETO_ROUTES = compileRoutes(paretoRoutes);

async function dispatchTodo(req: Request, segments: string[]): Promise<Response> {
  return dispatch(TODO_ROUTES, req, segments);
}

async function dispatchPareto(req: Request, segments: string[]): Promise<Response> {
  return dispatch(PARETO_ROUTES, req, segments);
}

// Writes push lab_ninja.sqlite3 to Neon afterwards (Vercel's /tmp isn't durable).
const writeTodo = withNeonSync(dispatchTodo);
const writePareto = withNeonSync(dispatchPareto);
// Reads first pull Neon's copy if another Vercel instance wrote since (phone vs desktop).
const readTodo = withNeonRead(dispatchTodo);
const readPareto = withNeonRead(dispatchPareto);

/** POSTs that only read (the Assistant chat): no Neon push afterwards. */
const READ_ONLY_POSTS = new Set(['agent/chat']);

function legacyTodo(req: Request, segments: string[]): Promise<Response> {
  const route = segments.join('/');
  // Listing Routines can create the initial Dailies group. Persist it before
  // returning its ID, without a nested sync lock inside the handler.
  const readOnly = (req.method === 'GET' && route !== 'routines') || READ_ONLY_POSTS.has(route);
  return readOnly ? readTodo(req, segments) : writeTodo(req, segments);
}

function legacyPareto(req: Request, segments: string[]): Promise<Response> {
  return req.method === 'GET' ? readPareto(req, segments) : writePareto(req, segments);
}

const durableTodo = withDurableVercelSnapshot(dispatchTodo, legacyTodo);
const durablePareto = withDurableVercelSnapshot(dispatchPareto, legacyPareto);
// These handlers can make external AI calls. Never repeat them automatically
// after a snapshot race (even though the database edit hasn't committed).
const durableTodoNoReplay = withDurableVercelSnapshot(dispatchTodo, legacyTodo, { retryConflicts: false });
const durableScheduleRun = withDurableVercelSnapshot(dispatchTodo, legacyTodo, {
  retryConflicts: false,
  // The run handler records provider failures before returning this status.
  isRecordedFailure: (result) => result.status === 502,
});
const durableParetoNoReplay = withDurableVercelSnapshot(dispatchPareto, legacyPareto, { retryConflicts: false });

function authConfigured(): boolean {
  if (!process.env.VERCEL) return true;
  const secret = process.env.LABNINJA_JWT_SECRET?.trim();
  return Boolean(secret && secret !== 'dev-secret-lab-ninja-key');
}

function missingAuthConfiguration(): Promise<Response> {
  return Promise.resolve(Response.json(
    { detail: 'To-do service is unavailable. Try again later.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } }
  ));
}

export function handleTodo(req: Request, segments: string[]): Promise<Response> {
  if (!authConfigured()) return missingAuthConfiguration();
  // Ordinary CRUD may be replayed from an untouched request after a version
  // conflict. Other POST/PUT/PATCH/DELETE routes can invoke AI or notifications:
  // conservatively return a retryable failure instead of repeating side effects.
  const route = segments.join('/');
  if (req.method === 'POST' && /^schedules\/\d+\/run$/.test(route)) return durableScheduleRun(req, segments);
  const replayable = req.method === 'GET' ||
    /^routines(?:\/(?:groups|items)(?:\/\d+(?:\/(?:items|move-out))?)?)?$/.test(route) ||
    /^quick-tasks(?:\/\d+(?:\/move-to-routine)?)?$/.test(route) ||
    /^tasks(?:\/\d+(?:\/notes(?:\/\d+)?|\/move-to-routine)?)?$/.test(route);
  return (replayable ? durableTodo : durableTodoNoReplay)(req, segments);
}

export function handlePareto(req: Request, segments: string[]): Promise<Response> {
  if (!authConfigured()) return missingAuthConfiguration();
  return (req.method === 'GET' ? durablePareto : durableParetoNoReplay)(req, segments);
}
