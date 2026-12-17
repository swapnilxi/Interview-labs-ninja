'use client';

import React from 'react';
import PracticeMode from './PracticeMode';

interface UnifiedPracticeProps {
  onSwitchTab?: (tab: 'quick-practice' | 'progress' | 'question-bank') => void;
}

/**
 * Unified Practice module: combines Today's 10 (resume/JD tailoring, focus topics, weekly streak,
 * AI-tuned generation) and Practice Mode (missions, custom drills, XP, AI scoring, AI tutor, View All)
 * into a single module.
 */
export default function UnifiedPractice({ onSwitchTab }: UnifiedPracticeProps) {
  return <PracticeMode onSwitchTab={onSwitchTab} />;
}
