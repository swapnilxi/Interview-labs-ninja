import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import CreateProjectPage from '@/modules/ai-lms/components/CreateProjectPage';
import RequireAuth from '@/modules/auth/RequireAuth';

interface PageProps {
  params: Promise<{ classSlug: string }>;
}

export const metadata: Metadata = {
  title: 'Add Project | AI LMS',
  description: 'Create a project or import one from Labs Project into your AI LMS class.',
};

export default async function NewProjectPage({ params }: PageProps) {
  const { classSlug } = await params;
  return (
    <>
      <Header />
      <RequireAuth feature="AI LMS">
        <main className="min-h-screen bg-background">
          <CreateProjectPage classSlug={classSlug} />
        </main>
      </RequireAuth>
    </>
  );
}
