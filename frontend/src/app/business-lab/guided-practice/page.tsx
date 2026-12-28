import { Suspense } from 'react';
import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import RequireAuth from '@/modules/auth/RequireAuth';
import { LabScreenLoading } from '@/modules/labs/common/labNavigation';
import BusinessGuidedPage from '@/modules/labs/guided/BusinessGuidedPage';

export const metadata: Metadata = {
  title: 'Guided Path — Business Lab',
  description:
    'A guided path through one business lesson: practice in your own words, an AI coach, structured answers, XP and achievements.',
};

export default function BusinessGuidedPracticePage() {
  return (
    <>
      <Header />
      <RequireAuth feature="Guided Path">
        {/* The open topic and question are read from the URL (useSearchParams), which needs a Suspense boundary */}
        <Suspense fallback={<LabScreenLoading />}>
          <BusinessGuidedPage />
        </Suspense>
      </RequireAuth>
    </>
  );
}
