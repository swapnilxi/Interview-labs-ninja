'use client';

import { useEffect, useRef } from 'react';
import { getToken } from '@/lib/auth/tokenStore';
import { mountStudio } from './browser/mount.js';

export default function FramecraftStudio() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!host.current) return;
    const studio = mountStudio(host.current, {
      endpoint: '/api/framecraft',
      brandOnly: true,
      fetcher: (url: string, init: RequestInit) => {
        const headers = new Headers(init.headers);
        const token = getToken();
        if (token) headers.set('Authorization', `Bearer ${token}`);
        return fetch(url, { ...init, headers });
      },
    });
    return () => studio.destroy();
  }, []);

  return <div ref={host} />;
}
