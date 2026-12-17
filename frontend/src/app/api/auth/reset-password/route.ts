import { handleResetPassword } from 'fe-apis/auth/passwordReset';
import { withDurableVercelSnapshot } from '@/lib/server/neonSync';

export const POST = withDurableVercelSnapshot(handleResetPassword, handleResetPassword, { updatedBy: 'auth-durable' });
