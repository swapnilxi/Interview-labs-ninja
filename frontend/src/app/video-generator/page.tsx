import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import FramecraftStudio from '@/modules/video-generator-framecraft/FramecraftStudio';

export const metadata: Metadata = {
  title: 'Video Generator (Framecraft) — Lab Ninja',
  description: 'Create, narrate, and export storyboard videos with Framecraft.',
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
