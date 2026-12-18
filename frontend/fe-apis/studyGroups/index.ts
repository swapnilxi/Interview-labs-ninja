import { withDurableVercelSnapshot, withNeonRead, withNeonSync } from '@/lib/server/neonSync';
import { field, schema } from '../dsaLab/studyGroups';
import { pushUpdate } from '../lms/updates';
import { HttpError, withTodoDb, type TodoDb } from '../todo/_shared';
import { compileRoutes, dispatch, type TodoRoute } from '../todo/router';
import { mutateWorkspace } from './actions';
import { sourceOptions, sourceResources } from './catalog';
import type { GroupPush } from './notifications';
import { migrateStudyGroups } from './schema';
import { groupActor, learningRequests, workspace } from './workspace';

function inDb<T>(fn: (db: TodoDb) => T) {
  return withTodoDb((db) =>
    db.transaction(() => {
      schema(db);
      migrateStudyGroups(db);
      return fn(db);
    })
  );
}

const routes: TodoRoute[] = [
  {
    method: 'GET',
    path: '/study-groups/v2',
    handler: ({ userId, query }) =>
      inDb((db) => {
        const gid = query.get('group');
        if (query.get('review') === 'classes') {
          return {
            requests: learningRequests(
              db,
              userId,
              db.get('SELECT role FROM users WHERE id=?', userId)?.role
            ),
          };
        }
        if (!gid) throw new HttpError(422, 'Select a study group.');
        if (query.get('catalog') === '1') {
          const { role } = groupActor(db, gid, userId);
          const source = query.get('source');
          return source
            ? sourceResources(db, userId, role, source, field(query.get('sourceId'), 200))
            : sourceOptions(db, userId, role);
        }
        return workspace(db, gid, userId, query.get('subject'), query.get('item'));
      }),
  },
  {
    method: 'POST',
    path: '/study-groups/v2',
    handler: async ({ userId, json }) => {
      const body = await json();
      return inDb((db) => mutateWorkspace(db, userId, body));
    },
  },
];

const compiled = compileRoutes(routes);
const direct = (req: Request, path: string[]) => dispatch(compiled, req, path);
const read = withNeonRead(direct);
const write = withNeonSync(direct);
const durable = withDurableVercelSnapshot(
  direct,
  (req, path) => (req.method === 'GET' ? read(req, path) : write(req, path)),
  { updatedBy: 'study-groups-v2' }
);

export async function handleStudyGroupsV2(req: Request, path: string[]) {
  const result = await durable(req, path);
  if (!result.ok || req.method !== 'POST') return result;
  const { push, ...body } = (await result.json()) as { push?: GroupPush[]; [key: string]: unknown };
  // Push only after the snapshot write is confirmed, outside the retry loop.
  if (push?.length)
    await Promise.allSettled(push.filter((job) => job.recipientIds.length).map(pushUpdate));
  return Response.json(body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
