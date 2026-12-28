'use client';

import TopicLab from '@/modules/labs/common/TopicLab';
import { BUSINESS_LAB } from './labConfig';

export default function BusinessLabModule() {
  return <TopicLab config={BUSINESS_LAB} />;
}
