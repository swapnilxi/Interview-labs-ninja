'use client';

import React, { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Icon from '@/components/ui/AppIcon';
import { fileToPreviewDataUrl } from '@/lib/video/previewImage';
import {
  VIDEO_SHAPES,
  VIDEO_SHAPE_DEFAULT,
  VIDEO_URL_ERROR,
  cleanVideoTitle,
  describeVideo,
  looksLikeYouTube,
  normalizePreviewImage,
  normalizeVideoUrl,
  youTubeThumbnail,
  type VideoDescription,
  type VideoShape,
} from '@/lib/video/videoLinks';
import Markdown from '@/modules/labs/common/Markdown';
import { LAB_CHIP } from '@/modules/labs/common/WikiParts';
import { LinkIconPicker, LinkMark, guessLinkIcon, linkIconLabel } from '@/modules/labs/common/linkIcons';

/**
 * Links, videos and notes on a lab page, as rectangular cards, with an inline form to add more (Link or Note). Lab-only (the AI LMS keeps its own
 * list, components/ui/VideoLinks.tsx).
 *
 * Every item is a card: a video plays in place after Play (nothing from a provider is loaded for the player until then, and
 * a card never fetches a page to make a preview); a plain link is a card that opens in a new tab. The preview is, in order,
 * the image its owner attached, the thumbnail of a YouTube video (a fixed address built from its id), or a tile with the
 * card's mark (the icon the owner picked, else the site's favicon, else an icon guessed from the url: linkIcons.tsx). The
 * owner of a link picks its shape (wide: image on top; side: image on the left; slim: a small row), its image (an https
 * link, or an upload made small first) and its icon; only an admin chooses who sees it ("Only me" or "Everyone").
 *
 * A note is a text card (markdown, rendered with the labs' Markdown component): no url, no picture; a long one spans both
 * columns and opens with "Show more". Its owner edits its title and text. A note can also be an attached .md or .html
 * file (read in the browser; the server stores its text, `format` and `file_name`): a .md file becomes the note's
 * markdown, an .html file is shown in a sandboxed frame (`HtmlFrame`: scripts run, but without allow-same-origin, so the
 * page cannot reach the app, its storage or the login token).
 *
 * Presentational: the caller owns the list and passes `onAdd` / `onUpdate` / `onRemove`, which reject with a readable
 * message. `headerExtra` sits beside "Add link" and `children` under the header (the page's video script).
 */

export interface LinkCardItem {
  id: string | number;
  url: string;
  title: string;
  /** Added for everyone: shown with a tag. */
  shared?: boolean;
  /** The viewer cannot change or remove this one. */
  locked?: boolean;
  /** An https link or a data URL; '' or absent = none. */
  previewImage?: string;
  shape?: VideoShape;
  /** A link icon slug; '' or absent = automatic. */
  icon?: string;
  /** 'note' = a text card; absent = a link. */
  kind?: 'link' | 'note';
  /** A note's markdown text (or an attached file's text). */
  body?: string;
  /** A note's format: markdown (default), html, or code. */
  format?: NoteFormat;
  /** The .md/.html/code file a note was attached from; '' or absent = typed. */
  fileName?: string;
}

export type NoteFormat = 'markdown' | 'html' | 'code';

export interface LinkCardAdd {
  kind: 'link' | 'note';
  /** '' for a note. */
  url: string;
  /** A note's text; '' for a link. */
  body: string;
  /** A note's format and attached file name ('' = typed); markdown and '' for a link. */
  format: NoteFormat;
  fileName: string;
  title: string;
  shared: boolean;
  /** '' for none. */
  previewImage: string;
  shape: VideoShape | null;
  /** '' = automatic. */
  icon: string;
}

export interface LinkCardPatch {
  title?: string;
  /** A note's text. */
  body?: string;
  /** A note's format and attached file name ('' = none). */
  format?: NoteFormat;
  file_name?: string;
  preview_image?: string;
  shape?: VideoShape;
  shared?: boolean;
  icon?: string;
}

interface LinkCardsProps {
  items: LinkCardItem[];
  /** An admin: the add form and every card also get the audience control (Only me / Everyone). */
  canCurate: boolean;
  onAdd: (input: LinkCardAdd) => Promise<void>;
  onUpdate: (id: string | number, patch: LinkCardPatch) => Promise<void>;
  onRemove: (id: string | number) => Promise<void>;
  heading?: string;
  /** The line shown while the list is empty. */
  emptyHint: string;
  headerExtra?: ReactNode;
  children?: ReactNode;
}

const BTN =
  'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[2.25rem]';
/** The secondary button of the section, for a control beside "Add link" (the script button). */
export const LINK_CARD_BTN = BTN;
const BTN_PRIMARY =
  'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground transition-colors hover:mix-bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[2.25rem]';
const BTN_QUIET =
  'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[2.25rem]';
const ICON_BTN =
  'inline-flex h-[2.75rem] w-[2.75rem] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60 sm:h-[2.25rem] sm:w-[2.25rem]';
const INPUT =
  'w-full rounded-lg border border-border bg-input px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:mix-ring-primary/40';
const LABEL = 'mb-1.5 block text-sm font-semibold text-foreground';

/** The longest note, in characters (NOTE_MAX in backend/modules/lab_sections/videos.py and fe-apis/labSections/videos.ts). */
const NOTE_MAX = 5000;
/** A note longer than this is clamped (with "Show more") and spans both columns. */
const NOTE_LONG_CHARS = 360;
const NOTE_LONG_LINES = 8;

/** The longest attached .md/.html file, in characters (FILE_MAX in videos.py and fe-apis/labSections/videos.ts). */
const FILE_MAX = 200000;
const FILE_ACCEPT = '.md,.markdown,.html,.htm,text/markdown,text/html';
const CODE_FILE_ACCEPT =
  '.py,.js,.jsx,.ts,.tsx,.mjs,.cjs,.java,.c,.cc,.cpp,.cxx,.h,.hpp,.cs,.go,.rs,.rb,.php,.swift,.kt,.kts,.scala,.sh,.bash,.zsh,.sql,.json,.yaml,.yml,.toml,.xml,.css,.scss,.sass,.less,.txt,.r,.lua,.dart,text/plain';

const noteLength = (text: string) => Array.from(text.trim()).length;

/** A note's attached file, as the form holds it. */
interface AttachedFile {
  format: NoteFormat;
  name: string;
}

/** markdown for .md/.markdown, html for .html/.htm, code for code/text files, else null. */
function fileFormat(name: string): NoteFormat | null {
  const match =
    /\.(md|markdown|html|htm|py|js|jsx|ts|tsx|mjs|cjs|java|c|cc|cpp|cxx|h|hpp|cs|go|rs|rb|php|swift|kt|kts|scala|sh|bash|zsh|sql|json|yaml|yml|toml|xml|css|scss|sass|less|txt|r|lua|dart)$/i.exec(
      name
    );
  if (!match) return null;
  const ext = match[1].toLowerCase();
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  return 'code';
}

/** A file name the servers accept: no path, at most 200 characters (the extension kept). */
function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[/\\\u0000-\u001f]/g, '').trim();
  if (Array.from(clean).length <= 200) return clean;
  const ext = /\.[a-z]+$/i.exec(clean)?.[0] ?? '';
  return Array.from(clean).slice(0, 200 - ext.length).join('') + ext;
}

/** A card title for a file: an html page's <title>, a markdown file's first heading, else its name. */
function titleFromFile(text: string, format: NoteFormat, name: string): string {
  let found = '';
  if (format === 'html') {
    try {
      // Parsing only: DOMParser never runs the page's scripts.
      found = new DOMParser().parseFromString(text, 'text/html').title;
    } catch {
      found = '';
    }
  } else {
    found = /^#{1,3}[ \t]+(.+?)[ \t#]*$/m.exec(text)?.[1] ?? '';
  }
  found = found.replace(/\s+/g, ' ').trim();
  if (!found) found = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  return Array.from(found).slice(0, 120).join('');
}

/** "12 KB" for an attached file's text. */
function fileSize(text: string): string {
  const bytes = new Blob([text]).size;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ReadFile = { ok: true; file: AttachedFile; text: string; title: string } | { ok: false; error: string };

/** Reads a dropped or picked file into a note. */
async function readNoteFile(file: File): Promise<ReadFile> {
  const format = fileFormat(file.name);
  if (!format) return { ok: false, error: 'Attach a .md, .html, or code file.' };
  // UTF-8 uses at most 4 bytes a character: anything bigger than this cannot fit.
  if (file.size > FILE_MAX * 4) {
    return { ok: false, error: `An attached file can be at most ${FILE_MAX.toLocaleString()} characters.` };
  }
  let text: string;
  try {
    text = (await file.text()).replace(/\r\n?/g, '\n').trim();
  } catch {
    return { ok: false, error: 'That file could not be read.' };
  }
  if (!text) return { ok: false, error: 'That file is empty.' };
  if (Array.from(text).length > FILE_MAX) {
    return { ok: false, error: `An attached file can be at most ${FILE_MAX.toLocaleString()} characters.` };
  }
  const name = safeFileName(file.name);
  return { ok: true, file: { format, name }, text, title: titleFromFile(text, format, name) };
}

/** The length error for a note's text (an attached file may be longer), or null. */
function noteLimitError(text: string, file: AttachedFile | null): string | null {
  if (file) {
    return noteLength(text) > FILE_MAX
      ? `An attached file can be at most ${FILE_MAX.toLocaleString()} characters.`
      : null;
  }
  return noteLength(text) > NOTE_MAX ? `A note can be at most ${NOTE_MAX} characters.` : null;
}

/** Saves a note's text as its file (a download: nothing is opened or run). */
function downloadNote(text: string, name: string, format: NoteFormat) {
  const type =
    format === 'html'
      ? 'text/html;charset=utf-8'
      : format === 'code'
        ? 'text/plain;charset=utf-8'
        : 'text/markdown;charset=utf-8';
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens an attached HTML page in a new browser tab via a temporary Blob URL. */
function openHtmlInNewTab(html: string) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * An attached html page, in a sandboxed frame: its scripts and styles run, but in an opaque origin (no
 * allow-same-origin), so it cannot read the app's cookies, storage or login, or reach the page around it. Links it opens
 * go to a new tab. Drawn on white, as a page expects.
 */
function HtmlFrame({ html, title, className }: { html: string; title: string; className: string }) {
  return (
    <iframe
      title={title}
      srcDoc={html}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      loading="lazy"
      className={`block w-full rounded-lg border border-border bg-white ${className}`}
    />
  );
}
const isLongNote = (text: string) =>
  text.length > NOTE_LONG_CHARS || text.split('\n').length > NOTE_LONG_LINES;

/** Cmd/Ctrl+Enter in a note's text box. */
const isSaveChord = (event: React.KeyboardEvent) =>
  event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing;

const PROVIDER_NAME: Record<VideoDescription['provider'], string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  loom: 'Loom',
  file: 'Video file',
  link: 'Link',
};

const SHAPE_LABEL: Record<VideoShape, string> = { wide: 'Wide', side: 'Side', slim: 'Slim' };

/** 90 -> "1:30", 3723 -> "1:02:03". */
function formatStart(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** The player starts as soon as the person has asked for it: one press, not two. (Loom does not take the parameter.) */
function autoplayUrl(desc: VideoDescription): string {
  const url = desc.embedUrl ?? '';
  if (desc.provider !== 'youtube' && desc.provider !== 'vimeo') return url;
  return `${url}${url.includes('?') ? '&' : '?'}autoplay=1`;
}

const splitLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.';
}

/** The image to draw for a stored preview: only what the servers would accept (https or an image data URL), else none. */
function safeImage(value: string | undefined): string {
  const checked = normalizePreviewImage(value ?? '');
  return checked.ok ? checked.image : '';
}

// ── Small controls ───────────────────────────────────────────────────────────────────────────────────────────────

/** A glyph of each shape, 24 x 16: the wide card (image over text), the side card, the slim row. */
function ShapeGlyph({ shape }: { shape: VideoShape }) {
  return (
    <svg
      width="24"
      height="16"
      viewBox="0 0 24 16"
      fill="none"
      aria-hidden="true"
      className="flex-shrink-0"
    >
      <rect
        x="0.75"
        y="0.75"
        width="22.5"
        height="14.5"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {shape === 'wide' && (
        <>
          <rect x="3" y="3" width="18" height="5.5" rx="1" fill="currentColor" opacity="0.55" />
          <rect x="3" y="10.5" width="11" height="1.5" rx="0.75" fill="currentColor" />
        </>
      )}
      {shape === 'side' && (
        <>
          <rect x="3" y="3" width="8" height="10" rx="1" fill="currentColor" opacity="0.55" />
          <rect x="13" y="4.5" width="8" height="1.5" rx="0.75" fill="currentColor" />
          <rect x="13" y="8" width="5.5" height="1.5" rx="0.75" fill="currentColor" />
        </>
      )}
      {shape === 'slim' && (
        <>
          <rect x="3" y="5" width="5" height="6" rx="1" fill="currentColor" opacity="0.55" />
          <rect x="10" y="6" width="11" height="1.5" rx="0.75" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

/** A radio group drawn as a segmented control (the repo's `todo-segmented` look is for tabs; this one carries a glyph). */
function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; glyph?: ReactNode }[];
  onChange: (value: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1.5">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold transition-colors sm:min-h-[2.25rem] ${
              on
                ? 'mix-border-primary/50 lab-tint lab-ink'
                : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            {option.glyph}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The preview image of a link: an https link to paste, or a file to upload (made small in the browser first). */
function PreviewField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploaded = value.startsWith('data:');
  const shown = safeImage(value);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await fileToPreviewDataUrl(file));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <label htmlFor={`${id}-url`} className={LABEL}>
        Preview image <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <div className="flex items-start gap-3">
        <div className="relative aspect-video w-[7.5rem] flex-shrink-0 overflow-hidden rounded-lg border border-border mix-bg-foreground/[0.05]">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shown}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
              <Icon name="PhotoIcon" size={20} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <input
            id={`${id}-url`}
            type="text"
            inputMode="url"
            value={uploaded ? '' : value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={uploaded ? 'Uploaded image in use' : 'Paste an https:// link to an image'}
            autoComplete="off"
            spellCheck={false}
            className={INPUT}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={BTN}
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              <Icon name="ArrowUpTrayIcon" size={14} />
              <span>{busy ? 'Preparing…' : 'Upload image'}</span>
            </button>
            {value && (
              <button
                type="button"
                className={BTN_QUIET}
                onClick={() => onChange('')}
                disabled={busy}
              >
                Remove image
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void pick(event.target.files?.[0])}
            />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            JPEG, PNG, WebP or GIF. An upload is resized to fit 200 KB.
          </p>
          {error && (
            <p role="alert" className="text-xs text-error">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ShapeField({
  value,
  onChange,
}: {
  value: VideoShape;
  onChange: (shape: VideoShape) => void;
}) {
  return (
    <div>
      <p className={LABEL}>Shape</p>
      <Segmented
        label="Card shape"
        value={value}
        onChange={(v) => onChange(v as VideoShape)}
        options={VIDEO_SHAPES.map((shape) => ({
          value: shape,
          label: SHAPE_LABEL[shape],
          glyph: <ShapeGlyph shape={shape} />,
        }))}
      />
    </div>
  );
}

function AudienceField({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (shared: boolean) => void;
}) {
  return (
    <div>
      <p className={LABEL}>Visible to</p>
      <Segmented
        label="Who can see this link"
        value={value ? 'everyone' : 'me'}
        onChange={(v) => onChange(v === 'everyone')}
        options={[
          { value: 'me', label: 'Only me' },
          { value: 'everyone', label: 'Everyone' },
        ]}
      />
    </div>
  );
}

// ── The player and the media block ───────────────────────────────────────────────────────────────────────────────

function Player({ desc, title }: { desc: VideoDescription; title: string }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden bg-black">
      {desc.provider === 'file' ? (
        <video
          src={desc.embedUrl}
          controls
          autoPlay
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full"
        >
          Your browser cannot play this video file. Use “Open link”.
        </video>
      ) : (
        <iframe
          src={autoplayUrl(desc)}
          title={`${title}, video player`}
          className="absolute inset-0 h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
    </div>
  );
}

/** The picture area of a card: the preview image, else a soft tile with the card's mark (and the host on larger cards). */
function Media({
  src,
  failed,
  onFailed,
  desc,
  canEmbed,
  url,
  icon,
  compact,
  className,
}: {
  src: string;
  failed: boolean;
  onFailed: () => void;
  desc: VideoDescription;
  canEmbed: boolean;
  url: string;
  icon: string;
  compact: boolean;
  className: string;
}) {
  const showImage = !!src && !failed;
  const kind = linkIconLabel(icon || guessLinkIcon(url));
  return (
    <div className={`link-card-media relative overflow-hidden ${className}`}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={onFailed}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center">
          <LinkMark
            url={url}
            icon={icon || (desc.kind === 'playlist' || canEmbed ? 'video' : '')}
            size={compact ? 1.75 : 3}
            className={compact ? 'rounded-lg' : 'shadow-sm'}
          />
          {!compact && (
            <span className="flex max-w-full flex-wrap items-center justify-center gap-x-1.5 text-xs font-medium leading-tight text-muted-foreground">
              <span>{kind}</span>
              {desc.host && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="break-all">{desc.host}</span>
                </>
              )}
            </span>
          )}
        </span>
      )}
      {canEmbed && showImage && (
        <span
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white">
            <Icon name="PlayIcon" variant="solid" size={16} />
          </span>
        </span>
      )}
    </div>
  );
}

// ── One card ─────────────────────────────────────────────────────────────────────────────────────────────────────

function LinkCard({
  item,
  preferHorizontal = false,
  canEdit,
  canCurate,
  busy,
  playing,
  onPlay,
  onStop,
  onRemove,
  onUpdate,
}: {
  item: LinkCardItem;
  preferHorizontal?: boolean;
  canEdit: boolean;
  canCurate: boolean;
  busy: boolean;
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onRemove: () => Promise<void>;
  onUpdate: (patch: LinkCardPatch) => Promise<void>;
}) {
  const editId = useId();
  const desc = useMemo(() => describeVideo(item.url), [item.url]);
  const isVideo = desc.provider !== 'link' || !!desc.embedUrl;
  const rawShape: VideoShape =
    item.shape && (VIDEO_SHAPES as readonly string[]).includes(item.shape)
      ? item.shape
      : VIDEO_SHAPE_DEFAULT;
  const shape: VideoShape =
    preferHorizontal && isVideo && rawShape === 'wide' ? 'side' : rawShape;
  const attached = safeImage(item.previewImage);
  const src = attached || youTubeThumbnail(desc) || '';
  const [failedSrc, setFailedSrc] = useState('');
  const title = item.title || desc.label;
  const canEmbed = !!desc.embedUrl;
  const openLabel = desc.provider === 'youtube' ? 'Open on YouTube' : 'Open link';

  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftPreview, setDraftPreview] = useState('');
  const [draftShape, setDraftShape] = useState<VideoShape>(shape);
  const [draftShared, setDraftShared] = useState(false);
  const [draftIcon, setDraftIcon] = useState('');

  const openEditor = () => {
    setDraftTitle(item.title);
    setDraftPreview(item.previewImage ?? '');
    setDraftShape(shape);
    setDraftShared(!!item.shared);
    setDraftIcon(item.icon ?? '');
    setEditError(null);
    setEditing(true);
  };

  const save = async () => {
    const patch: LinkCardPatch = {};
    const cleaned = cleanVideoTitle(draftTitle);
    if (!cleaned.ok) {
      setEditError(cleaned.error);
      return;
    }
    const preview = normalizePreviewImage(draftPreview);
    if (!preview.ok) {
      setEditError(preview.error);
      return;
    }
    if (cleaned.title !== item.title) patch.title = cleaned.title;
    if (preview.image !== (item.previewImage ?? '')) patch.preview_image = preview.image;
    if (draftShape !== shape) patch.shape = draftShape;
    if (canCurate && draftShared !== !!item.shared) patch.shared = draftShared;
    if (draftIcon !== (item.icon ?? '')) patch.icon = draftIcon;
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await onUpdate(patch);
      setEditing(false);
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError(errorMessage(err));
      setRemoving(false);
      setConfirming(false);
    }
  };

  const chips: string[] = [];
  if (item.title && desc.provider !== 'link') chips.push(PROVIDER_NAME[desc.provider]);
  if (desc.kind === 'playlist') chips.push('Playlist');
  else if (desc.playlistId) chips.push('In a playlist');
  if (desc.start) chips.push(`Starts at ${formatStart(desc.start)}`);

  const media = (
    <Media
      src={src}
      failed={failedSrc === src}
      onFailed={() => setFailedSrc(src)}
      desc={desc}
      canEmbed={canEmbed}
      url={item.url}
      icon={item.icon ?? ''}
      compact={shape === 'slim'}
      className={
        shape === 'wide'
          ? 'aspect-video w-full'
          : shape === 'side'
            ? 'aspect-video w-full self-stretch'
            : 'h-[3rem] w-[5.25rem] rounded-md'
      }
    />
  );
  /** The sizing lives on the button / link around the picture, so a percentage width has a definite parent. */
  const pictureWrap =
    shape === 'wide'
      ? 'w-full'
      : shape === 'side'
        ? 'flex w-full flex-shrink-0 self-stretch sm:w-[40%] sm:min-w-[8.5rem] sm:max-w-[17rem]'
        : 'flex-shrink-0';

  /** What a press on the picture does: play a video, or open a plain link. A button / link of its own is below, so it is not a tab stop. */
  const pictureAction = (content: ReactNode, extra = '') =>
    canEmbed ? (
      <button
        type="button"
        tabIndex={-1}
        onClick={onPlay}
        aria-label={`Play ${title}`}
        className={`block cursor-pointer text-left ${extra}`}
      >
        {content}
      </button>
    ) : (
      <a
        href={desc.href}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={-1}
        aria-label={`Open ${title} (opens in a new tab)`}
        className={`block ${extra}`}
      >
        {content}
      </a>
    );

  const titleBlock = (
    <div className="min-w-0 flex-1">
      <p className="break-words text-sm font-semibold leading-snug text-foreground">{title}</p>
      {(item.shared || chips.length > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {item.shared && <span className={LAB_CHIP}>Everyone</span>}
          {chips.map((chip) => (
            <span key={chip} className={LAB_CHIP}>
              {chip}
            </span>
          ))}
        </div>
      )}
      {item.title && desc.provider === 'link' && desc.host && (
        <p className="mt-1 break-all text-xs text-muted-foreground">{desc.host}</p>
      )}
    </div>
  );

  const openLink = (
    <a href={desc.href} target="_blank" rel="noopener noreferrer" className={BTN}>
      <Icon name="ArrowTopRightOnSquareIcon" size={14} />
      <span>{openLabel}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );

  const actions = (
    <div
      className={`flex flex-wrap items-center gap-2 ${shape === 'wide' ? 'border-t border-border p-2.5' : 'pt-2.5'}`}
    >
      {confirming ? (
        <>
          <p className="mr-auto text-sm text-foreground">Remove this link?</p>
          <button
            type="button"
            className={BTN}
            onClick={() => setConfirming(false)}
            disabled={removing}
          >
            Keep it
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            onClick={remove}
            disabled={removing || busy}
          >
            {removing ? 'Removing…' : 'Remove'}
          </button>
        </>
      ) : (
        <>
          {canEmbed &&
            (playing ? (
              <button
                type="button"
                className={BTN}
                onClick={onStop}
                aria-label={`Close the player for ${title}`}
              >
                <Icon name="XMarkIcon" size={14} />
                <span>Close player</span>
              </button>
            ) : (
              <button
                type="button"
                className={BTN_PRIMARY}
                onClick={onPlay}
                aria-label={`Play ${title}`}
              >
                <Icon name="PlayIcon" size={14} />
                <span>Play</span>
              </button>
            ))}
          {openLink}
          {canEdit && (
            <span className="ml-auto flex items-center gap-1">
              <button
                type="button"
                className={BTN_QUIET}
                onClick={() => (editing ? setEditing(false) : openEditor())}
                aria-expanded={editing}
                aria-controls={editId}
                disabled={busy}
                aria-label={`Edit ${title}`}
              >
                <Icon name="PencilSquareIcon" size={14} />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className={BTN_QUIET}
                onClick={() => {
                  setError(null);
                  setConfirming(true);
                }}
                disabled={busy}
                aria-label={`Remove ${title}`}
              >
                <Icon name="TrashIcon" size={14} />
                <span>Remove</span>
              </button>
            </span>
          )}
        </>
      )}
    </div>
  );

  const slimActions = (
    <div className="flex flex-shrink-0 items-center gap-0.5">
      {canEmbed && (
        <button
          type="button"
          className={ICON_BTN}
          onClick={playing ? onStop : onPlay}
          aria-label={playing ? `Close the player for ${title}` : `Play ${title}`}
        >
          <Icon name={playing ? 'XMarkIcon' : 'PlayIcon'} size={16} />
        </button>
      )}
      <a
        href={desc.href}
        target="_blank"
        rel="noopener noreferrer"
        className={ICON_BTN}
        aria-label={`${openLabel}: ${title} (opens in a new tab)`}
      >
        <Icon name="ArrowTopRightOnSquareIcon" size={16} />
      </a>
      {canEdit && (
        <button
          type="button"
          className={ICON_BTN}
          onClick={() => (editing ? setEditing(false) : openEditor())}
          aria-expanded={editing}
          aria-controls={editId}
          aria-label={`Edit ${title}`}
          disabled={busy}
        >
          <Icon name="PencilSquareIcon" size={16} />
        </button>
      )}
      {canEdit && (
        <button
          type="button"
          className={ICON_BTN}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          aria-label={`Remove ${title}`}
          disabled={busy}
        >
          <Icon name="TrashIcon" size={16} />
        </button>
      )}
    </div>
  );

  const editor = editing && (
    <form
      id={editId}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) {
          event.stopPropagation();
          setEditing(false);
        }
      }}
      className="space-y-3 border-t border-border p-3 sm:p-4"
    >
      <div>
        <label htmlFor={`${editId}-title`} className={LABEL}>
          Title <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id={`${editId}-title`}
          type="text"
          value={draftTitle}
          onChange={(event) => setDraftTitle(event.target.value)}
          maxLength={120}
          autoComplete="off"
          className={INPUT}
        />
      </div>
      <PreviewField id={editId} value={draftPreview} onChange={setDraftPreview} />
      <LinkIconPicker value={draftIcon} onChange={setDraftIcon} />
      <ShapeField value={draftShape} onChange={setDraftShape} />
      {canCurate && <AudienceField value={draftShared} onChange={setDraftShared} />}
      {editError && (
        <p role="alert" className="text-xs text-error">
          {editError}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          className={BTN_QUIET}
          onClick={() => setEditing(false)}
          disabled={saving}
        >
          Cancel
        </button>
        <button type="submit" className={BTN_PRIMARY} disabled={saving || busy}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );

  const errorLine = error && (
    <p role="alert" className="border-t border-border px-3 py-2 text-xs text-error">
      {error}
    </p>
  );

  // The player of a side or slim card opens under its row, across the card; a wide card plays in place of its picture.
  const belowPlayer = playing && canEmbed && shape !== 'wide' && (
    <div className="border-t border-border p-3">
      <div className="max-w-[44rem] overflow-hidden rounded-lg">
        <Player desc={desc} title={title} />
      </div>
    </div>
  );

  const span = shape === 'wide' ? '' : 'sm:col-span-full';

  if (shape === 'wide') {
    return (
      <li className={`lab-edge lab-edge-link overflow-hidden rounded-xl border bg-card ${span}`}>
        {playing && canEmbed ? (
          <Player desc={desc} title={title} />
        ) : (
          pictureAction(media, pictureWrap)
        )}
        <div className="p-3">{titleBlock}</div>
        {actions}
        {editor}
        {errorLine}
      </li>
    );
  }

  if (shape === 'side') {
    return (
      <li className={`lab-edge lab-edge-link overflow-hidden rounded-xl border bg-card ${span}`}>
        <div className="flex flex-col sm:flex-row">
          {pictureAction(media, pictureWrap)}
          <div className="flex min-w-0 flex-1 flex-col justify-between p-3">
            {titleBlock}
            {actions}
          </div>
        </div>
        {belowPlayer}
        {editor}
        {errorLine}
      </li>
    );
  }

  // slim
  return (
    <li className={`lab-edge lab-edge-link overflow-hidden rounded-xl border bg-card ${span}`}>
      <div className="flex items-center gap-3 p-2.5">
        {pictureAction(media, pictureWrap)}
        {confirming ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-foreground">Remove this link?</p>
            <button
              type="button"
              className={BTN}
              onClick={() => setConfirming(false)}
              disabled={removing}
            >
              Keep it
            </button>
            <button
              type="button"
              className={BTN_PRIMARY}
              onClick={remove}
              disabled={removing || busy}
            >
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </div>
        ) : (
          <>
            {titleBlock}
            {slimActions}
          </>
        )}
      </div>
      {belowPlayer}
      {editor}
      {errorLine}
    </li>
  );
}

// ── A note ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The title and text boxes of a note (the add form and a note's editor), with its attached .md/.html file. */
function NoteFields({
  id,
  mode = 'note',
  title,
  body,
  file,
  onTitle,
  onBody,
  onFile,
  onSave,
  autoFocus = false,
}: {
  id: string;
  mode?: 'note' | 'code';
  title: string;
  body: string;
  file: AttachedFile | null;
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
  onFile: (value: AttachedFile | null) => void;
  onSave: () => void;
  autoFocus?: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const html = file?.format === 'html';
  const isCodeMode = mode === 'code' || file?.format === 'code';
  const limit = file ? FILE_MAX : NOTE_MAX;
  const count = noteLength(body);
  const over = count > limit;

  const attach = async (picked: File | undefined) => {
    if (!picked) return;
    const read = await readNoteFile(picked);
    if ('error' in read) {
      setFileError(read.error);
      return;
    }
    setFileError(null);
    onFile(read.file);
    onBody(read.text);
    if (!title.trim()) onTitle(read.title);
  };

  // A markdown file's text stays as the note (now typed); an html page goes with its file.
  const detach = () => {
    if (html) onBody('');
    onFile(null);
    setFileError(null);
  };

  return (
    <>
      <div>
        <label htmlFor={`${id}-note-title`} className={LABEL}>
          Title <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id={`${id}-note-title`}
          type="text"
          value={title}
          onChange={(event) => onTitle(event.target.value)}
          maxLength={120}
          autoComplete="off"
          placeholder={isCodeMode ? 'What is this code about? (e.g. Two Sum solution)' : 'What is this note about?'}
          className={INPUT}
        />
      </div>
      <div
        onDragOver={(event) => {
          if (!Array.from(event.dataTransfer.types).includes('Files')) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragging(false);
          void attach(event.dataTransfer.files[0]);
        }}
        className={`-m-1.5 rounded-xl p-1.5 transition-shadow ${dragging ? 'ring-2 mix-ring-primary/50 lab-tint' : ''}`}
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {html ? (
            <p className="text-sm font-semibold text-foreground">Page</p>
          ) : (
            <label htmlFor={`${id}-note-body`} className="text-sm font-semibold text-foreground">
              {isCodeMode ? 'Code' : 'Note'}
            </label>
          )}
          <button
            type="button"
            className={`${BTN_QUIET} -mr-2`}
            onClick={() => fileInput.current?.click()}
            aria-describedby={`${id}-note-help`}
          >
            <Icon name="PaperClipIcon" size={14} />
            <span>{file ? 'Replace file' : isCodeMode ? 'Attach code file' : 'Attach .md or .html'}</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={isCodeMode ? CODE_FILE_ACCEPT : FILE_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              void attach(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        {file && (
          <div className="mb-2 flex items-center gap-2.5 rounded-lg border border-border mix-bg-foreground/[0.03] p-2">
            <span
              className="flex h-[2.25rem] w-[2.25rem] flex-shrink-0 items-center justify-center rounded-lg lab-tint lab-ink"
              aria-hidden="true"
            >
              <Icon name={html ? 'CodeBracketIcon' : 'DocumentTextIcon'} size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-all text-sm font-semibold leading-snug text-foreground">{file.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {html ? 'HTML page' : file.format === 'code' ? 'Code file' : 'Markdown file'} · {fileSize(body)}
              </p>
            </div>
            <button type="button" className={ICON_BTN} onClick={detach} aria-label={`Remove the file ${file.name}`}>
              <Icon name="XMarkIcon" size={16} />
            </button>
          </div>
        )}

        {html ? (
          <HtmlFrame html={body} title={title.trim() || file?.name || 'Attached page'} className="h-[16rem]" />
        ) : (
          <textarea
            id={`${id}-note-body`}
            rows={7}
            value={body}
            autoFocus={autoFocus}
            onChange={(event) => onBody(event.target.value)}
            onKeyDown={(event) => {
              if (isSaveChord(event)) {
                event.preventDefault();
                onSave();
              }
            }}
            placeholder={
              isCodeMode
                ? 'Paste or write your code here…'
                : 'Write anything: a key idea, a summary, steps to remember, a snippet…'
            }
            spellCheck={!isCodeMode}
            aria-describedby={`${id}-note-help`}
            className={`${INPUT} min-h-[9rem] resize-y leading-relaxed ${isCodeMode ? 'font-mono text-xs' : ''}`}
          />
        )}
        <p
          id={`${id}-note-help`}
          className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground"
        >
          <span>
            {html
              ? 'Shown as a page in a sandbox: its scripts run, but it cannot reach the app or your login.'
              : isCodeMode
                ? 'Paste code or drop a code file (.py, .js, .ts, .cpp, .java, .go, etc.) here.'
                : file
                  ? 'Edit the text here if you like. Markdown works.'
                  : 'Markdown works: **bold**, lists, `code`, links. Or drop a .md or .html file here.'}
          </span>
          <span className={over ? 'font-semibold text-error' : ''}>
            {count.toLocaleString()} / {limit.toLocaleString()}
          </span>
        </p>
        {fileError && (
          <p role="alert" className="mt-1 text-xs text-error">
            {fileError}
          </p>
        )}
      </div>
    </>
  );
}

function NoteCard({
  item,
  canEdit,
  canCurate,
  onRemove,
  onUpdate,
}: {
  item: LinkCardItem;
  canEdit: boolean;
  canCurate: boolean;
  onRemove: () => Promise<void>;
  onUpdate: (patch: LinkCardPatch) => Promise<void>;
}) {
  const editId = useId();
  const body = item.body ?? '';
  const html = item.format === 'html';
  const code = item.format === 'code';
  const fileName = item.fileName ?? '';
  const long = html || isLongNote(body);
  const title = item.title || fileName || (code ? 'Code' : 'Note');
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftFile, setDraftFile] = useState<AttachedFile | null>(null);
  const [draftShared, setDraftShared] = useState(false);

  const openEditor = () => {
    setDraftTitle(item.title);
    setDraftBody(body);
    setDraftFile(fileName ? { format: item.format ?? 'markdown', name: fileName } : null);
    setDraftShared(!!item.shared);
    setEditError(null);
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    const cleaned = cleanVideoTitle(draftTitle);
    if (!cleaned.ok) {
      setEditError(cleaned.error);
      return;
    }
    const text = draftBody.trim();
    if (!text) {
      setEditError('Write something in the note.');
      return;
    }
    const limitError = noteLimitError(text, draftFile);
    if (limitError) {
      setEditError(limitError);
      return;
    }
    const patch: LinkCardPatch = {};
    if (cleaned.title !== item.title) patch.title = cleaned.title;
    if (text !== body) patch.body = text;
    const nextFormat: NoteFormat = draftFile?.format ?? (code ? 'code' : 'markdown');
    const nextName = draftFile?.name ?? '';
    if (nextFormat !== (item.format ?? 'markdown')) patch.format = nextFormat;
    if (nextName !== fileName) patch.file_name = nextName;
    if (canCurate && draftShared !== !!item.shared) patch.shared = draftShared;
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await onUpdate(patch);
      setEditing(false);
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError(errorMessage(err));
      setRemoving(false);
      setConfirming(false);
    }
  };

  const copy = () => {
    try {
      void navigator.clipboard.writeText(body).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
    } catch {
      /* clipboard unavailable (insecure context) */
    }
  };

  return (
    <li
      className={`lab-edge flex flex-col overflow-hidden rounded-xl border bg-card ${long || editing ? 'sm:col-span-full' : ''}`}
    >
      <div className="flex items-start gap-3 p-3 pb-0">
        <span
          className="flex h-[2.25rem] w-[2.25rem] flex-shrink-0 items-center justify-center rounded-lg lab-tint lab-ink"
          aria-hidden="true"
        >
          <Icon name={html || code ? 'CodeBracketIcon' : fileName ? 'DocumentTextIcon' : 'PencilSquareIcon'} size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold leading-snug text-foreground">{title}</p>
          {fileName && fileName !== title && (
            <p className="mt-0.5 break-all text-xs text-muted-foreground">{fileName}</p>
          )}
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className={LAB_CHIP}>
              {html ? 'HTML page' : code ? 'Code' : fileName ? 'Markdown file' : 'Note'}
            </span>
            {item.shared && <span className={LAB_CHIP}>Everyone</span>}
          </div>
        </div>
        {html && !editing && (
          <div className="flex flex-shrink-0 items-center gap-1">
            <button
              type="button"
              className={ICON_BTN}
              onClick={() => openHtmlInNewTab(body)}
              title="Open in new tab"
              aria-label={`Open ${title} in new tab`}
            >
              <Icon name="ArrowTopRightOnSquareIcon" size={16} />
            </button>
            <button
              type="button"
              className={ICON_BTN}
              onClick={() => setFullscreen(true)}
              title="Expand HTML screen"
              aria-label={`Expand ${title} screen`}
            >
              <Icon name="ArrowsPointingOutIcon" size={16} />
            </button>
          </div>
        )}
      </div>

      {fullscreen &&
        html &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex flex-col mix-bg-background/95 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(event) => {
              if (event.target === event.currentTarget) setFullscreen(false);
            }}
          >
            <div className="flex items-center gap-3 border-b border-border bg-card px-4 py-2.5">
              <button
                type="button"
                className={BTN}
                onClick={() => setFullscreen(false)}
                aria-label="Back to page"
              >
                <Icon name="ArrowLeftIcon" size={14} />
                <span>Back</span>
              </button>
              <span
                className="flex h-[2rem] w-[2rem] flex-shrink-0 items-center justify-center rounded-lg lab-tint lab-ink"
                aria-hidden="true"
              >
                <Icon name="CodeBracketIcon" size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{title}</p>
                {fileName && fileName !== title && (
                  <p className="truncate text-xs text-muted-foreground">{fileName}</p>
                )}
              </div>
              <div className="flex flex-shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  className={ICON_BTN}
                  onClick={() => openHtmlInNewTab(body)}
                  title="Open in new tab"
                  aria-label={`Open ${title} in new tab`}
                >
                  <Icon name="ArrowTopRightOnSquareIcon" size={16} />
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => setFullscreen(false)}
                  title="Shrink HTML screen"
                  aria-label="Shrink expanded HTML view"
                >
                  <Icon name="ArrowsPointingInIcon" size={14} />
                  <span>Shrink</span>
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 p-3 sm:p-[1.25rem]">
              <HtmlFrame html={body} title={title} className="h-full w-full" />
            </div>
          </div>,
          document.body
        )}

      {!editing && (
        <div className="relative px-3 pt-2">
          <div
            id={`${editId}-body`}
            className={long && !expanded && !html ? 'max-h-[11rem] overflow-hidden' : ''}
          >
            {html ? (
              <HtmlFrame html={body} title={title} className={expanded ? 'h-[75vh]' : 'h-[20rem]'} />
            ) : code ? (
              <pre className="overflow-x-auto rounded-lg border border-border mix-bg-foreground/[0.03] p-3 font-mono text-xs leading-relaxed text-foreground">
                <code>{body}</code>
              </pre>
            ) : (
              <Markdown content={body} className="break-words" />
            )}
          </div>
          {long && !expanded && !html && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[3rem] bg-gradient-to-t from-card to-transparent"
            />
          )}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 p-2.5 pt-2">
        {confirming ? (
          <>
            <p className="mr-auto text-sm text-foreground">Remove this note?</p>
            <button type="button" className={BTN} onClick={() => setConfirming(false)} disabled={removing}>
              Keep it
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={remove} disabled={removing}>
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </>
        ) : (
          !editing && (
            <>
              {long && (
                <button
                  type="button"
                  className={BTN_QUIET}
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={expanded}
                  aria-controls={`${editId}-body`}
                >
                  {html ? (
                    <Icon name={expanded ? 'ArrowsPointingInIcon' : 'ArrowsPointingOutIcon'} size={14} />
                  ) : (
                    <Icon name={expanded ? 'ChevronUpIcon' : 'ChevronDownIcon'} size={14} />
                  )}
                  <span>{html ? (expanded ? 'Smaller' : 'Taller') : expanded ? 'Show less' : 'Show more'}</span>
                </button>
              )}
              <button type="button" className={BTN_QUIET} onClick={copy} aria-label={`Copy ${title}`}>
                <Icon name={copied ? 'CheckIcon' : 'ClipboardDocumentIcon'} size={14} />
                <span>{copied ? 'Copied' : html ? 'Copy HTML' : code ? 'Copy code' : 'Copy'}</span>
              </button>
              {fileName && (
                <button
                  type="button"
                  className={BTN_QUIET}
                  onClick={() => downloadNote(body, fileName, item.format ?? 'markdown')}
                  aria-label={`Download ${fileName}`}
                >
                  <Icon name="ArrowDownTrayIcon" size={14} />
                  <span>Download</span>
                </button>
              )}
              {canEdit && (
                <span className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    className={BTN_QUIET}
                    onClick={openEditor}
                    aria-expanded={false}
                    aria-controls={editId}
                    aria-label={`Edit ${title}`}
                  >
                    <Icon name="PencilSquareIcon" size={14} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className={BTN_QUIET}
                    onClick={() => {
                      setError(null);
                      setConfirming(true);
                    }}
                    aria-label={`Remove ${title}`}
                  >
                    <Icon name="TrashIcon" size={14} />
                    <span>Remove</span>
                  </button>
                </span>
              )}
            </>
          )
        )}
      </div>

      {editing && (
        <form
          id={editId}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !saving) {
              event.stopPropagation();
              setEditing(false);
            }
          }}
          className="space-y-3 border-t border-border p-3 sm:p-4"
        >
          <NoteFields
            id={editId}
            title={draftTitle}
            body={draftBody}
            file={draftFile}
            onTitle={setDraftTitle}
            onBody={setDraftBody}
            onFile={setDraftFile}
            onSave={() => void save()}
            autoFocus={!html}
          />
          {canCurate && <AudienceField value={draftShared} onChange={setDraftShared} />}
          {editError && (
            <p role="alert" className="text-xs text-error">
              {editError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" className={BTN_QUIET} onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={BTN_PRIMARY} disabled={saving}>
              {saving ? 'Saving…' : 'Save note'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="border-t border-border px-3 py-2 text-xs text-error">
          {error}
        </p>
      )}
    </li>
  );
}

/** What a single pasted link will become: its picture or mark, its name and where it is from. */
function LinkDetected({ url, title, icon, preview }: { url: string; title: string; icon: string; preview: string }) {
  const desc = useMemo(() => describeVideo(url), [url]);
  const src = safeImage(preview) || youTubeThumbnail(desc) || '';
  const [failedSrc, setFailedSrc] = useState('');
  const canEmbed = !!desc.embedUrl;
  const facts = [
    desc.provider === 'link' ? linkIconLabel(icon || guessLinkIcon(url)) : PROVIDER_NAME[desc.provider],
    desc.kind === 'playlist' ? 'Playlist' : null,
    desc.start ? `Starts at ${formatStart(desc.start)}` : null,
    canEmbed ? 'Plays on the page' : 'Opens in a new tab',
  ].filter(Boolean);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border mix-bg-foreground/[0.03] p-2">
      <Media
        src={src}
        failed={failedSrc === src}
        onFailed={() => setFailedSrc(src)}
        desc={desc}
        canEmbed={canEmbed}
        url={url}
        icon={icon}
        compact
        className="h-[3rem] w-[5.25rem] flex-shrink-0 rounded-md"
      />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold leading-snug text-foreground">
          {title.trim() || desc.label}
        </p>
        <p className="mt-0.5 break-words text-xs text-muted-foreground">
          {facts.join(' · ')}
          {desc.host ? ` · ${desc.host}` : ''}
        </p>
      </div>
    </div>
  );
}

// ── The list with its add form ───────────────────────────────────────────────────────────────────────────────────

type AddMode = 'link' | 'note' | 'code';

export default function LinkCards({
  items,
  canCurate,
  onAdd,
  onUpdate,
  onRemove,
  heading = 'Videos, links and notes',
  emptyHint,
  headerExtra,
  children,
}: LinkCardsProps) {
  const formId = useId();
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<AddMode>('link');
  const [urlText, setUrlText] = useState('');
  const [titleText, setTitleText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteFile, setNoteFile] = useState<AttachedFile | null>(null);
  const [shared, setShared] = useState(false);
  const [preview, setPreview] = useState('');
  const [shape, setShape] = useState<VideoShape>(VIDEO_SHAPE_DEFAULT);
  const [icon, setIcon] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [playingId, setPlayingId] = useState<string | number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const urlRef = useRef<HTMLTextAreaElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);

  // The video being played is gone (removed, or the list changed under it): stop showing a player for it.
  useEffect(() => {
    if (playingId !== null && !items.some((v) => v.id === playingId)) setPlayingId(null);
  }, [items, playingId]);

  // Focus the first box of the chosen tab when the form opens or the tab changes.
  useEffect(() => {
    if (!formOpen) return;
    if (mode === 'link') urlRef.current?.focus();
    else noteRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  }, [formOpen, mode]);

  const lines = splitLines(urlText);
  const several = lines.length > 1;
  const showYouTubeHelper = mode === 'link' && lines.some((line) => looksLikeYouTube(line));
  const singleUrl = !several && lines.length === 1 ? normalizeVideoUrl(lines[0]) : null;
  const detected = singleUrl?.ok ? singleUrl.url : '';

  const openForm = (next: AddMode) => {
    setMode(next);
    setFormErrors([]);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setUrlText('');
    setTitleText('');
    setNoteText('');
    setNoteFile(null);
    setShared(false);
    setPreview('');
    setShape(VIDEO_SHAPE_DEFAULT);
    setIcon('');
    setCustomOpen(false);
    setFormErrors([]);
    addButtonRef.current?.focus();
  };

  const submitNote = async () => {
    const title = cleanVideoTitle(titleText);
    if (!title.ok) {
      setFormErrors([title.error]);
      return;
    }
    const text = noteText.trim();
    if (!text) {
      setFormErrors(['Write something in the note.']);
      return;
    }
    const limitError = noteLimitError(text, noteFile);
    if (limitError) {
      setFormErrors([limitError]);
      return;
    }
    setSubmitting(true);
    try {
      await onAdd({
        kind: 'note',
        url: '',
        body: text,
        format: noteFile?.format ?? (mode === 'code' ? 'code' : 'markdown'),
        fileName: noteFile?.name ?? '',
        title: titleText,
        shared: canCurate && shared,
        previewImage: '',
        shape: null,
        icon: '',
      });
      setAnnouncement(noteFile ? `${noteFile.name} added.` : mode === 'code' ? 'Code added.' : 'Note added.');
      closeForm();
    } catch (err) {
      setFormErrors([errorMessage(err)]);
    } finally {
      setSubmitting(false);
    }
  };

  const submitLinks = async () => {
    if (lines.length === 0) {
      setFormErrors([VIDEO_URL_ERROR]);
      return;
    }
    // Check every line before anything is sent, so a typo never leaves half a list added.
    for (let i = 0; i < lines.length; i++) {
      const checked = normalizeVideoUrl(lines[i]);
      if (!checked.ok) {
        setFormErrors([several ? `Line ${i + 1}: ${checked.error}` : checked.error]);
        return;
      }
    }
    if (!several) {
      const title = cleanVideoTitle(titleText);
      if (!title.ok) {
        setFormErrors([title.error]);
        return;
      }
      const image = normalizePreviewImage(preview);
      if (!image.ok) {
        setFormErrors([image.error]);
        return;
      }
    }
    setSubmitting(true);
    const failed: { line: string; number: number; reason: string }[] = [];
    let added = 0;
    for (let i = 0; i < lines.length; i++) {
      try {
        await onAdd({
          kind: 'link',
          url: lines[i],
          body: '',
          format: 'markdown',
          fileName: '',
          title: several ? '' : titleText,
          shared: canCurate && shared,
          previewImage: several ? '' : preview,
          shape,
          icon: several ? '' : icon,
        });
        added += 1;
      } catch (err) {
        failed.push({ line: lines[i], number: i + 1, reason: errorMessage(err) });
      }
    }
    setSubmitting(false);
    if (failed.length === 0) {
      setAnnouncement(added === 1 ? 'Link added.' : `Added ${added} links.`);
      closeForm();
      return;
    }
    // What did not go in stays in the box, so it can be fixed and sent again.
    setUrlText(failed.map((f) => f.line).join('\n'));
    setFormErrors(
      several
        ? [
            `Added ${added} of ${lines.length}.`,
            ...failed.map((f) => `Line ${f.number}: ${f.reason}`),
          ]
        : [failed[0].reason]
    );
  };

  const submit = async () => {
    if (submitting) return;
    setFormErrors([]);
    if (mode === 'note' || mode === 'code') await submitNote();
    else await submitLinks();
  };

  const empty = items.length === 0;
  const noteCount = items.filter((item) => item.kind === 'note').length;

  /** What "Customize card" holds right now, shown while it is closed. */
  const customSummary = [
    preview ? 'Own image' : null,
    icon ? `${linkIconLabel(icon)} icon` : null,
    SHAPE_LABEL[shape],
  ]
    .filter(Boolean)
    .join(' · ');

  const primaryLabel = submitting
    ? mode === 'note' || mode === 'code'
      ? 'Saving…'
      : 'Adding…'
    : mode === 'code'
      ? 'Add code'
      : mode === 'note'
        ? 'Add note'
        : several
          ? `Add ${lines.length} links`
          : 'Add link';

  return (
    <section
      aria-label={heading}
      className="reading-card overflow-hidden rounded-xl p-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-[1.25rem] py-[1rem] sm:px-[1.5rem]">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg mix-bg-foreground/[0.05]">
            <Icon name="Squares2X2Icon" size={16} className="text-muted-foreground" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-heading text-[15px] font-semibold leading-snug tracking-[-0.01em] text-foreground">
                {heading}
              </h3>
              {!empty && (
                <span
                  className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground"
                  title={
                    noteCount
                      ? `${items.length - noteCount} links, ${noteCount} notes`
                      : `${items.length} links`
                  }
                >
                  {items.length}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs font-normal leading-relaxed text-muted-foreground">
              {empty ? emptyHint : noteCount ? `${items.length - noteCount} links · ${noteCount} notes` : `${items.length} saved`}
            </p>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {headerExtra}
          {!formOpen && (
            <button
              ref={addButtonRef}
              type="button"
              className={BTN}
              onClick={() => openForm('link')}
              aria-expanded={false}
              aria-controls={formId}
            >
              <Icon name="PlusIcon" size={14} />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4 p-[1.25rem] sm:p-[1.5rem]">

      {formOpen && (
        <form
          id={formId}
          aria-label="Add to this page"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !submitting) {
              event.stopPropagation();
              closeForm();
            }
          }}
          className="lab-edge overflow-hidden rounded-xl border bg-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-3 py-2.5 sm:px-4">
            <p className="text-sm font-semibold text-foreground">Add to this page</p>
            <Segmented
              label="What to add"
              value={mode}
              onChange={(v) => {
                setFormErrors([]);
                setMode(v as AddMode);
              }}
              options={[
                {
                  value: 'link',
                  label: 'Link or video',
                  glyph: <Icon name="LinkIcon" size={14} />,
                },
                {
                  value: 'note',
                  label: 'Note or file',
                  glyph: <Icon name="PencilSquareIcon" size={14} />,
                },
                {
                  value: 'code',
                  label: 'Code',
                  glyph: <Icon name="CodeBracketIcon" size={14} />,
                },
              ]}
            />
          </div>

          <div className="space-y-4 p-3 sm:p-4">
            {mode === 'link' ? (
              <>
                <div>
                  <label htmlFor={`${formId}-url`} className={LABEL}>
                    Link
                  </label>
                  <textarea
                    id={`${formId}-url`}
                    ref={urlRef}
                    rows={Math.min(
                      5,
                      Math.max(1, several ? lines.length + 1 : Math.ceil(urlText.length / 52))
                    )}
                    value={urlText}
                    onChange={(event) => setUrlText(event.target.value)}
                    onKeyDown={(event) => {
                      // Enter sends, Shift+Enter starts another line (a list of links, one per line).
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void submit();
                      }
                    }}
                    placeholder="https://"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={formErrors.length > 0}
                    aria-describedby={`${formId}-url-help${formErrors.length > 0 ? ` ${formId}-errors` : ''}`}
                    className={`${INPUT} resize-none break-all`}
                  />
                  <p id={`${formId}-url-help`} className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    YouTube, Vimeo and Loom videos play right here. Docs, repos, articles and any other https://
                    link open in a new tab. Several links? Put one on each line.
                  </p>
                </div>

                {detected && (
                  <LinkDetected url={detected} title={titleText} icon={icon} preview={preview} />
                )}
                {several && (
                  <p className="rounded-lg border border-border mix-bg-foreground/[0.03] px-3 py-2 text-xs text-muted-foreground">
                    {lines.length} links will be added, each with its own title from the link. Change titles and
                    pictures on the cards afterwards.
                  </p>
                )}

                {!several && (
                  <div>
                    <label htmlFor={`${formId}-title`} className={LABEL}>
                      Title <span className="font-normal text-muted-foreground">(optional)</span>
                    </label>
                    <input
                      id={`${formId}-title`}
                      type="text"
                      value={titleText}
                      onChange={(event) => setTitleText(event.target.value)}
                      maxLength={120}
                      autoComplete="off"
                      placeholder="A name for the card"
                      className={INPUT}
                    />
                  </div>
                )}

                <div className="rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setCustomOpen((v) => !v)}
                    aria-expanded={customOpen}
                    aria-controls={`${formId}-custom`}
                    className="flex min-h-[2.75rem] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-foreground transition-colors hover:bg-muted sm:min-h-[2.5rem]"
                  >
                    <Icon name="SwatchIcon" size={16} className="text-muted-foreground" />
                    <span>Customize card</span>
                    <span className="ml-auto truncate text-xs font-normal text-muted-foreground">
                      {customSummary}
                    </span>
                    <Icon
                      name={customOpen ? 'ChevronUpIcon' : 'ChevronDownIcon'}
                      size={14}
                      className="flex-shrink-0 text-muted-foreground"
                    />
                  </button>
                  {customOpen && (
                    <div id={`${formId}-custom`} className="space-y-4 border-t border-border p-3">
                      {!several && <PreviewField id={formId} value={preview} onChange={setPreview} />}
                      {!several && <LinkIconPicker value={icon} onChange={setIcon} />}
                      <ShapeField value={shape} onChange={setShape} />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div ref={noteRef} className="space-y-4">
                <NoteFields
                  id={formId}
                  mode={mode === 'code' ? 'code' : 'note'}
                  title={titleText}
                  body={noteText}
                  file={noteFile}
                  onTitle={setTitleText}
                  onBody={setNoteText}
                  onFile={setNoteFile}
                  onSave={() => void submit()}
                />
              </div>
            )}

            {canCurate && <AudienceField value={shared} onChange={setShared} />}
            {showYouTubeHelper && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Private videos and playlists play only for the YouTube account that owns them.
              </p>
            )}
            {formErrors.length > 0 && (
              <div id={`${formId}-errors`} role="alert" className="space-y-0.5 text-xs text-error">
                {formErrors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-3 py-2.5 sm:px-4">
            <p className="mr-auto hidden text-xs text-muted-foreground sm:block">
              {mode === 'note' || mode === 'code'
                ? noteFile?.format === 'html'
                  ? 'Esc to close'
                  : 'Ctrl + Enter (Cmd + Enter on a Mac) to add · Esc to close'
                : 'Enter to add · Shift + Enter for another link · Esc to close'}
            </p>
            <button type="button" className={BTN_QUIET} onClick={closeForm} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className={BTN_PRIMARY} disabled={submitting}>
              {primaryLabel}
            </button>
          </div>
        </form>
      )}

      {children}

      {empty && !formOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border mix-bg-foreground/[0.025] px-4 py-3">
          <span className="text-xs font-medium text-muted-foreground">
            Add a YouTube/Vimeo link, markdown note, or .md / .html file
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_QUIET} onClick={() => openForm('link')}>
              <Icon name="LinkIcon" size={14} />
              <span>Add a link</span>
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => openForm('note')}>
              <Icon name="PencilSquareIcon" size={14} />
              <span>Write a note</span>
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => openForm('note')}>
              <Icon name="PaperClipIcon" size={14} />
              <span>Attach file</span>
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => openForm('code')}>
              <Icon name="CodeBracketIcon" size={14} />
              <span>Add code</span>
            </button>
          </div>
        </div>
      )}

      {!empty && (() => {
        const linkCount = items.filter((item) => item.kind !== 'note').length;
        const gridCols = linkCount >= 3 ? 'sm:grid-cols-2 md:grid-cols-3' : 'sm:grid-cols-2';
        return (
          <ul className={`grid grid-flow-row-dense gap-3 ${gridCols}`}>
            {items.map((item) =>
              item.kind === 'note' ? (
                <NoteCard
                  key={item.id}
                  item={item}
                  canEdit={!item.locked}
                  canCurate={canCurate}
                  onRemove={async () => {
                    await onRemove(item.id);
                    setAnnouncement('Note removed.');
                  }}
                  onUpdate={async (patch) => {
                    await onUpdate(item.id, patch);
                    setAnnouncement('Note updated.');
                  }}
                />
              ) : (
                <LinkCard
                  key={item.id}
                  item={item}
                  preferHorizontal={linkCount === 1}
                  canEdit={!item.locked}
                  canCurate={canCurate}
                  busy={false}
                  playing={playingId === item.id}
                  onPlay={() => setPlayingId(item.id)}
                  onStop={() => setPlayingId(null)}
                  onRemove={async () => {
                    await onRemove(item.id);
                    setAnnouncement('Link removed.');
                  }}
                  onUpdate={async (patch) => {
                    await onUpdate(item.id, patch);
                    setAnnouncement('Link updated.');
                  }}
                />
              )
            )}
          </ul>
        );
      })()}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
