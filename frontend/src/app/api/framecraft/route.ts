import { handleFramecraft } from 'fe-apis/framecraft';
import { withNeonRead } from '@/lib/server/neonSync';

export const runtime = 'nodejs';
const syncedFramecraft = withNeonRead(handleFramecraft);
export const POST = syncedFramecraft;
export const GET = syncedFramecraft;
export const HEAD = syncedFramecraft;
