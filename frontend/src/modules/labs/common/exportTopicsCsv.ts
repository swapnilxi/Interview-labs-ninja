/**
 * Exports a lab's topics (pattern/category, topic/question, difficulty, brief, prerequisites,
 * companies, subtopics, and metadata) as an RFC 4180 CSV file with UTF-8 BOM.
 */

export interface ExportableLabTopic {
  id: string;
  name: string;
  brief: string;
  category: string;
  difficulty?: string;
  prerequisites?: string[];
  companies?: string[];
  subtopics?: { id?: string; name: string }[];
  isCustom?: boolean;
  isShared?: boolean;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildTopicsCsv(
  labName: string,
  topics: readonly ExportableLabTopic[]
): string {
  const headers = [
    'Lab',
    'Pattern / Category',
    'Topic / Question',
    'Difficulty',
    'Brief / Details',
    'Prerequisites',
    'Companies',
    'Subtopics',
    'Subtopic Count',
    'Custom',
    'Visibility',
    'Topic ID',
  ];

  const rows = topics.map((t) => {
    const subs = t.subtopics ?? [];
    const visibility = t.isCustom ? (t.isShared ? 'Everyone' : 'Only you') : 'Built-in';
    return [
      labName,
      t.category ?? '',
      t.name ?? '',
      t.difficulty ?? '',
      t.brief ?? '',
      (t.prerequisites ?? []).join('; '),
      (t.companies ?? []).join('; '),
      subs.map((s) => s.name).join('; '),
      String(subs.length),
      t.isCustom ? 'Yes' : 'No',
      visibility,
      t.id ?? '',
    ].map(escapeCsvCell);
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function downloadTopicsCsv(
  labKey: string,
  labName: string,
  topics: readonly ExportableLabTopic[]
): void {
  if (typeof window === 'undefined' || !topics.length) return;
  const csv = buildTopicsCsv(labName, topics);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const date = new Date().toISOString().slice(0, 10);
  const slug = labKey.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-topics-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
