import type { Metadata } from 'next';
import PasswordRecoveryModule from '@/modules/auth/PasswordRecoveryModule';

export const metadata: Metadata = {
  title: 'Reset your password - LabNinja',
  referrer: 'no-referrer',
};

export default function PasswordRecoveryPage() {
  return <PasswordRecoveryModule />;
}
