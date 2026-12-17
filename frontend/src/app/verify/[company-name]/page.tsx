import type { Metadata } from 'next';
import { Suspense } from 'react';
import Header from '@/components/common/Header';
import VerifyCompanyView from '@/modules/verify/VerifyCompanyView';

type Props = {
  params: Promise<{ 'company-name': string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { 'company-name': raw } = await params;
  const name = decodeURIComponent(raw);
  return {
    title: `${name} Certificate Verify - Lab-Ninja`,
    description: `Verify certificates issued by ${name}.`,
  };
}

export default async function VerifyCompanyPage({ params }: Props) {
  const { 'company-name': raw } = await params;
  const companySlug = decodeURIComponent(raw);

  return (
    <>
      <Header />
      <div className="pt-[60px]">
        <Suspense
          fallback={
            <div className="flex min-h-[60vh] items-center justify-center">
              <div className="h-9 w-9 animate-spin rounded-full border-4 border-primary/25 border-t-primary" />
            </div>
          }
        >
          <VerifyCompanyView companySlug={companySlug} />
        </Suspense>
      </div>
    </>
  );
}
