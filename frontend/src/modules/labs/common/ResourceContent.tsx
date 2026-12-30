import Icon from '@/components/ui/AppIcon';
import MarkdownLite from '@/modules/labs/common/MarkdownLite';
import { describeVideo, normalizeVideoUrl } from '@/lib/video/videoLinks';

export function resourceLabel(raw: string): { href: string; label: string; icon: string } | null {
  const result = normalizeVideoUrl(raw);
  if (!result.ok) return null;
  let url: URL;
  try { url = new URL(result.url); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const isHost = (domain: string) => host === domain || host.endsWith('.' + domain);
  if (isHost('linkedin.com')) return { href: result.url, label: 'Open LinkedIn post', icon: 'LinkIcon' };
  if (describeVideo(result.url).provider !== 'link') return { href: result.url, label: 'Watch source video', icon: 'PlayCircleIcon' };
  if (['arxiv.org', 'doi.org', 'openreview.net', 'aclanthology.org', 'papers.nips.cc', 'cv-foundation.org', 'thecvf.com'].some(isHost) || /\.pdf$/i.test(url.pathname)) {
    return { href: result.url, label: 'Open research paper', icon: 'DocumentTextIcon' };
  }
  return { href: result.url, label: 'Open article or resource', icon: 'LinkIcon' };
}

/** Saved study notes and the original resource, including link-only subtopics. */
export default function ResourceContent({ content, sourceUrl }: { content?: string; sourceUrl?: string }) {
  const source = sourceUrl ? resourceLabel(sourceUrl) : null;
  if (!content && !source) return null;
  return (
    <div className="lab-card p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="lab-caption">Learning resource</p>
        {source && (
          <a href={source.href} target="_blank" rel="noopener noreferrer"
            className="todo-focus flex items-center gap-1 rounded text-xs font-medium lab-ink hover:underline">
            <Icon name={source.icon} size={14} />
            {source.label}
          </a>
        )}
      </div>
      {content && <MarkdownLite content={content} />}
    </div>
  );
}

