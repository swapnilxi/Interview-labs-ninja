import { Suspense } from 'react';
import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import LearningJourney from '@/modules/learning-journey/LearningJourney';

export const metadata: Metadata = { title: 'My Learning Journey | LabNinja' };

export default function JourneyPage() {
  return (
    <>
      <Header />
      <Suspense
        fallback={
          <p className="p-4" role="status">
            Loading your journey…
          </p>
        }
      >
        <LearningJourney />
      </Suspense>
    </>
  );
}
