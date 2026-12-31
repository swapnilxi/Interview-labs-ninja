'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { isPublicPath } from '@/modules/auth/AuthGate';

export default function UiStage({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '';
  return <div data-motion-stage="" data-ui-shell={isPublicPath(path) ? undefined : ''}>{children}</div>;
}
