import { handleForgotPassword } from 'fe-apis/auth/passwordReset';
import { withNeonRead } from '@/lib/server/neonSync';

export const POST = withNeonRead(handleForgotPassword);
