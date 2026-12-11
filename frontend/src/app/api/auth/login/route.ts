import { handleLogin } from 'fe-apis/auth';
import { withNeonRead, withTursoAccountSnapshot } from '@/lib/server/neonSync';

export const POST = withTursoAccountSnapshot(handleLogin, withNeonRead(handleLogin));
