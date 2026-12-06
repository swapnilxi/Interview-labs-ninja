import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import FramecraftStudio from '@/modules/framecraft/FramecraftStudio';

export const metadata: Metadata = {
  title: 'Video Generator — Lab Ninja',
  description: 'Create, narrate, and export storyboard videos.',
};

export default function FramecraftPage() {
  return (
    <>
      <Header />
      <div className="lab-page min-h-screen bg-background pt-[60px]">
        <FramecraftStudio />
      </div>
    </>
  );
}
