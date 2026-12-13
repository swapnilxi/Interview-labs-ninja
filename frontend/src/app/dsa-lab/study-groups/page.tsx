import { Suspense } from 'react';
import type { Metadata } from 'next';
import Header from '@/components/common/Header';
import RequireAuth from '@/modules/auth/RequireAuth';
import StudyGroups from '@/modules/labs/dsa-lab/studyGroups/StudyGroups';
export const metadata: Metadata={title:'Study groups — DSA Lab | Lab Ninja'};
export default function Page(){
  return <><Header/><RequireAuth feature="DSA study groups"><Suspense fallback={<p role="status" className="p-4">Loading study groups…</p>}><StudyGroups/></Suspense></RequireAuth></>;
}
