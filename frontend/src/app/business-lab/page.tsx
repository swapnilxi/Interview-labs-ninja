import { Suspense } from 'react';
import type { Metadata } from 'next';
import BusinessLabModule from '@/modules/labs/business-lab/BusinessLabModule';

import Header from '@/components/common/Header';
import RequireAuth from '@/modules/auth/RequireAuth';
import { LabScreenLoading } from '@/modules/labs/common/labNavigation';

export const metadata: Metadata = {
  title: 'Business Lab — Lab Ninja',
  description:
    'Business strategy, e-commerce growth, unit economics and practical projects.',
};

export default function Page() {
  return (
    <>
      <Header />
      <RequireAuth feature="the Business Lab">
        {/* The open topic/subtopic is read from the URL (useSearchParams), which needs a Suspense boundary */}
        <Suspense fallback={<LabScreenLoading />}>
          <BusinessLabModule />
        </Suspense>
      </RequireAuth>
    </>
  );
}
