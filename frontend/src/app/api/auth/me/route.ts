import { type NextRequest } from 'next/server';
import { handleMe } from 'fe-apis/auth';
import { withNeonRead, withTursoAccountSnapshot } from '@/lib/server/neonSync';

const me = async (req: NextRequest) => handleMe(req);
export const GET = withTursoAccountSnapshot(me, withNeonRead(me));
