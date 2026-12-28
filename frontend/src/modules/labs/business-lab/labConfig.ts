import type { SectionDef } from '@/modules/labs/common/labSectionDefaults';
import type { TopicLabConfig } from '@/modules/labs/common/topicLabTypes';

export const BUSINESS_SECTION_DEFS: readonly SectionDef[] = [
  {
    "id": "prerequisites",
    "label": "Prerequisites",
    "icon": "AcademicCapIcon",
    "subtitle": "Terms and skills to know",
    "guidance": "List concrete prior skills and terms."
  },
  {
    "id": "concepts",
    "label": "Business concepts & mini lecture",
    "icon": "LightBulbIcon",
    "subtitle": "Strategy, customers and decisions",
    "guidance": "Teach the core concept, why it matters, a realistic example, and a trade-off. Define each term. Include two reputable business learning links with titles and relevance.",
    "aiGenerated": true
  },
  {
    "id": "growth",
    "label": "E-commerce growth",
    "icon": "PresentationChartLineIcon",
    "subtitle": "Funnel, channels and experiments",
    "guidance": "Identify the funnel stage, propose a measurable experiment, hypothesis, primary metric, guardrail and decision rule. Include two reputable e-commerce learning links.",
    "aiGenerated": true
  },
  {
    "id": "finance",
    "label": "Finance & unit economics",
    "icon": "CalculatorIcon",
    "subtitle": "Metrics and worked examples",
    "guidance": "Define relevant metrics and formulas with units; work a small explicitly hypothetical INR example. Distinguish sales, margin and cash flow. Include two reputable finance learning links.",
    "aiGenerated": true
  },
  {
    "id": "technical",
    "label": "Technical / ML",
    "icon": "CodeBracketIcon",
    "subtitle": "Analytics, data and AI",
    "guidance": "Explain analytics or ML only when useful to the decision, data inputs, baseline, evaluation and limitations. Include two reputable technical learning links.",
    "aiGenerated": true
  },
  {
    "id": "implementation",
    "label": "Practical implementation",
    "icon": "ClipboardDocumentListIcon",
    "subtitle": "Apply it to your selected project",
    "guidance": "Create small ordered actionable steps with a deliverable and a done-when check. Use selected project context and known progress. Distinguish sample and real data; no customer PII. End with a concise handoff: artifact, check and next task.",
    "aiGenerated": true
  },
  {
    "id": "case-study",
    "label": "Case study & trade-offs",
    "icon": "BuildingLibraryIcon",
    "subtitle": "Evaluate a real-world decision",
    "guidance": "Use a realistic, clearly labeled illustrative case or verifiable documented example. Compare alternatives, assumptions and risks. Never invent company metrics.",
    "aiGenerated": true
  },
  {
    "id": "quiz",
    "label": "Quiz",
    "icon": "TrophyIcon",
    "subtitle": "Apply and check understanding",
    "guidance": "Test decision-making, metrics and experiment design with realistic short scenarios."
  },
  {
    "id": "references",
    "label": "Resources & lectures",
    "icon": "BookOpenIcon",
    "subtitle": "Further learning by discipline",
    "guidance": "Organize two links each under Business, E-commerce growth, Finance and Technical/ML. Prefer official docs, recognized courses or university lectures. Give a title and reason; never invent URLs or claim verification without it. Include supplied project resource links when relevant.",
    "aiGenerated": true
  }
];

export const BUSINESS_LAB: TopicLabConfig = {
  lab: 'business', guideKey: 'business', apiPrefix: '/business', shellLab: 'business',
  icon: 'BriefcaseIcon', title: 'Business', labName: 'Business Lab', wikiTitle: 'Business Lab',
  wikiDescription: 'Learn business strategy, e-commerce growth, unit economics and data-driven decisions by building real projects.',
  noun: { one: 'lesson', many: 'lessons' }, sectionDefs: BUSINESS_SECTION_DEFS,
  ownPrereqTitle: 'Study these skills first',
  prereqBaseline: { '*': [{ title: 'Foundations', items: ['Percentages and basic spreadsheet formulas', 'Define a customer, a product and a measurable business goal'] }] },
  customTopic: { brief: 'Custom business lesson.', difficulty: 'Medium', prerequisites: [] },
  recentKey: 'business-lab-recent-topics', guidedPractice: 'business',
};
