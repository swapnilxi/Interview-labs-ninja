import { Suspense } from 'react';
import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import RequireAuth from '@/modules/auth/RequireAuth';
import LeadershipLab from '@/modules/leadership-lab/LeadershipLab';
import './leadership.css';

export const metadata: Metadata = {
  title: 'Leadership Lab — Lab Ninja',
  description: 'A 90-day practical workbook for aspiring engineering managers.',
};

export default function LeadershipLabPage() {
  return (
    <>
      <Header />
      <RequireAuth feature="Leadership Lab">
        <Suspense
          fallback={
            <main className="lab-page ll-shell" role="status">
              Loading Leadership Lab…
            </main>
          }
        >
          <LeadershipLab />
        </Suspense>
      </RequireAuth>
    </>
  );
}
