import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import VerifyDirectoryView from '@/modules/verify/VerifyDirectoryView';

export const metadata: Metadata = {
  title: 'Certificate Verify - Lab-Ninja',
  description: 'Verify official certificates by organization and serial number.',
};

export default function VerifyPage() {
  return (
    <>
      <Header />
      <div className="pt-[60px]">
        <VerifyDirectoryView />
      </div>
    </>
  );
}
