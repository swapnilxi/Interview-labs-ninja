/**
 * Client-side preview renderers for the Template Designer. These mirror the
 * backend (career_studio/render.py) closely enough for a faithful live preview
 * inside an <iframe srcDoc>, so the user sees changes instantly without saving.
 * The backend remains the source of truth for the actual export.
 */

import { ACCENT_HEX, type PortfolioTemplateSpec, type ResumeTemplateSpec } from '../shared/types';
import { initials } from '../shared/portfolioTemplates';
import { BASE_CSS as PORTFOLIO_BASE_CSS, getCss as getPortfolioTemplateCss } from '../portfolio/templates';

/** Minimal shape shared by CareerView.sections and Resume.sections — enough to
 * render a real preview instead of sample data, when a profile is in context. */
export interface PreviewSection {
  section_type: string;
  title?: string | null;
  content?: any;
  is_hidden?: boolean;
  hidden?: boolean;
}

const FONT_STACKS: Record<string, string> = {
  serif: "Georgia, 'Times New Roman', serif",
  sans: 'Helvetica, Arial, sans-serif',
  mono: "'Courier New', monospace",
};

const RESUME_BASE_CSS = `
* { box-sizing: border-box; }
html { color: #1a1a1a; line-height: 1.4; }
body { margin: 0; padding: 28px 34px; }
a { color: inherit; text-decoration: none; }
.header .name { margin: 0; }
.header .role { margin: 2px 0 4px; }
.header .contact { font-size: 9.5pt; color: #555; }
.sec { margin-top: 14px; }
.sec h2 { text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 4px; }
.item { margin-bottom: 8px; }
.item-title { font-weight: bold; }
.item-sub { color: #444; font-style: italic; font-size: 10pt; margin-bottom: 2px; }
ul { margin: 3px 0 0 16px; padding: 0; }
li { margin-bottom: 2px; font-size: 10pt; }
.summary { font-size: 10pt; margin: 2px 0; }
`;

function resumeCssFromSpec(spec: ResumeTemplateSpec, accentHex: string): string {
  const bodyFont = FONT_STACKS[spec.font] || FONT_STACKS.sans;
  const nameFont = FONT_STACKS[spec.nameFont || spec.font] || bodyFont;
  const size = { compact: '9.5pt', normal: '10.5pt', relaxed: '11pt' }[spec.density] || '10.5pt';
  const secGap = { compact: '9px', normal: '14px', relaxed: '18px' }[spec.density] || '14px';
  const nameSize = { compact: '18pt', normal: '21pt', relaxed: '23pt' }[spec.density] || '21pt';
  const align = spec.headerAlign === 'center' ? 'center' : 'left';
  const ink = '#1a1a1a';
  let nameColor = spec.nameColor === 'accent' ? accentHex : ink;
  let roleColor = '#444';
  let contactColor = '#555';
  let headerCss: string;
  if (spec.headerStyle === 'rule') headerCss = `.header { text-align:${align}; border-bottom:2px solid #222; padding-bottom:8px; }`;
  else if (spec.headerStyle === 'sidebar') headerCss = `.header { text-align:left; border-left:5px solid ${accentHex}; padding:4px 0 6px 12px; }`;
  else if (spec.headerStyle === 'band') {
    headerCss = `.header { text-align:${align}; background:${accentHex}; padding:16px 18px; }`;
    nameColor = '#fff'; roleColor = '#f4f0ff'; contactColor = '#ece7fb';
  } else headerCss = `.header { text-align:${align}; padding-bottom:8px; }`;

  const h = spec.heading;
  const hColor = { accent: accentHex, muted: '#9a9aa5', ink: '#111' }[h.color] || '#111';
  const hAlign = h.align === 'center' ? 'center' : 'left';
  const hFont = h.font ? FONT_STACKS[h.font] || bodyFont : bodyFont;
  const parts = [`font-size:11pt`, `color:${hColor}`, `text-align:${hAlign}`, `font-family:${hFont}`];
  if (h.uppercase) parts.push('text-transform:uppercase', `letter-spacing:${h.spacing === 'wide' ? '0.18em' : '0.06em'}`);
  else parts.push('text-transform:none', 'letter-spacing:0');
  if (h.rule === 'under') parts.push('border-bottom:1px solid #bbb', 'padding-bottom:2px');
  else if (h.rule === 'leftbar') parts.push(`border-left:3px solid ${accentHex}`, 'padding-left:6px');

  return `
    body { font-family:${bodyFont}; font-size:${size}; }
    ${headerCss}
    .header .name { font-family:${nameFont}; font-size:${nameSize}; color:${nameColor}; }
    .header .role { font-size:11.5pt; color:${roleColor}; }
    .header .contact { color:${contactColor}; } .header .contact a { color:${contactColor}; }
    .sec { margin-top:${secGap}; }
    .sec h2 { ${parts.join(';')}; }
  `;
}

const SAMPLE_RESUME_BODY = `
  <div class="header">
    <h1 class="name">Jane Candidate</h1>
    <div class="role">Senior Software Engineer</div>
    <div class="contact">jane@example.com · (555) 010-2040 · San Francisco · linkedin.com/in/jane</div>
  </div>
  <section class="sec"><h2>Summary</h2>
    <p class="summary">Engineer with 8 years building reliable, high-scale web platforms. Ships pragmatically, mentors teams, and cares about the details users feel.</p>
  </section>
  <section class="sec"><h2>Experience</h2>
    <div class="item"><div class="item-title">Staff Engineer — Acme Corp</div>
      <div class="item-sub">2021 – Present</div>
      <ul><li>Led the payments rewrite, cutting checkout latency 40%.</li><li>Mentored 6 engineers; ran the design-review guild.</li></ul>
    </div>
    <div class="item"><div class="item-title">Engineer — Globex</div>
      <div class="item-sub">2017 – 2021</div>
      <ul><li>Built the notifications service (12M msgs/day).</li></ul>
    </div>
  </section>
  <section class="sec"><h2>Skills</h2>
    <p class="summary"><b>Languages:</b> Python, TypeScript, Go &nbsp; <b>Cloud:</b> AWS, Postgres, Kafka</p>
  </section>
`;

function esc(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function titleCase(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Renders a resume section list into the same markup shape as SAMPLE_RESUME_BODY
 * (.header/.sec/.item classes), so a real profile's data previews faithfully
 * inside the Template Designer instead of generic sample copy. */
function buildResumePreviewBody(sections: PreviewSection[]): string {
  const visible = sections.filter((s) => !(s.hidden ?? s.is_hidden));
  const personal = visible.find((s) => s.section_type === 'personal_info');
  const pc = personal?.content || {};
  const contactBits = [pc.email, pc.phone, pc.location, ...((pc.links || []) as any[]).map((l) => (l && typeof l === 'object' ? l.url || l.label : l))].filter(Boolean);

  const header = `
    <div class="header">
      <h1 class="name">${esc(pc.name || 'Your Name')}</h1>
      ${pc.title ? `<div class="role">${esc(pc.title)}</div>` : ''}
      ${contactBits.length ? `<div class="contact">${contactBits.map((b) => esc(b)).join(' · ')}</div>` : ''}
    </div>`;

  const sectionsHtml = visible
    .filter((s) => s.section_type !== 'personal_info')
    .map((s) => {
      const title = s.title || titleCase(s.section_type);
      const content = s.content || {};
      if (s.section_type === 'summary') {
        return content.text ? `<section class="sec"><h2>${esc(title)}</h2><p class="summary">${esc(content.text)}</p></section>` : '';
      }
      if (s.section_type === 'skills') {
        const groups = content.groups || [];
        if (!groups.length) return '';
        const line = groups.map((g: any) => `<b>${esc(g.name || '')}:</b> ${(g.items || []).map((i: any) => esc(i)).join(', ')}`).join(' &nbsp; ');
        return `<section class="sec"><h2>${esc(title)}</h2><p class="summary">${line}</p></section>`;
      }
      const items = content.items || [];
      if (!items.length) return '';
      const itemsHtml = items
        .map(
          (it: any) => `
        <div class="item">
          <div class="item-title">${esc(it.title || '')}${it.subtitle ? ` — ${esc(it.subtitle)}` : ''}</div>
          ${it.date ? `<div class="item-sub">${esc(it.date)}</div>` : ''}
          ${(it.bullets || []).length ? `<ul>${it.bullets.map((b: any) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
        </div>`,
        )
        .join('');
      return `<section class="sec"><h2>${esc(title)}</h2>${itemsHtml}</section>`;
    })
    .join('');

  return header + sectionsHtml;
}

export function resumePreviewHtml(spec: ResumeTemplateSpec, sections?: PreviewSection[]): string {
  const accentHex = ACCENT_HEX[spec.accent] || ACCENT_HEX.violet;
  const css = RESUME_BASE_CSS + resumeCssFromSpec(spec, accentHex);
  const hasRealData = !!sections?.some((s) => (s.content && Object.keys(s.content).length > 0) || s.section_type === 'personal_info');
  const body = hasRealData ? buildResumePreviewBody(sections!) : SAMPLE_RESUME_BODY;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
}

/** Renders a resume section list into the portfolio preview's markup shape
 * (.hero/.w/h2/.para/.chip classes) — same idea as buildResumePreviewBody,
 * mirroring the backend's resolved_to_widgets: personal_info becomes the
 * hero, summary becomes "About", skills become chips, everything else
 * becomes an items section. */
/** Builds the shared avatar markup (photo when set, else initials-in-ring). */
function avatarHtml(pc: any): string {
  const name = pc.name || 'Your Name';
  const inner = pc.avatar_url ? `<img src="${esc(pc.avatar_url)}" alt="" />` : esc(initials(name));
  return `<div class="avatar-ring"><div class="avatar">${inner}</div></div>`;
}

/** A LinkX link-in-bio card: icon square + title/subtitle + optional badge + arrow. */
function linkBtnHtml(l: any): string {
  const url = typeof l === 'object' ? l.url || '' : l;
  const label = typeof l === 'object' ? l.label || l.url || '' : l;
  if (typeof l !== 'object') {
    return `<a class="link-btn" href="${esc(url)}"><span class="link-icon">🔗</span><span class="link-text"><span class="link-title">${esc(label)}</span></span><span class="link-arrow">→</span></a>`;
  }
  const icon = l.icon || label[0] || '🔗';
  const featuredTag = l.featured ? '<span class="featured-tag">Featured</span>' : '';
  const badge = l.badge ? `<span class="link-badge">${esc(l.badge)}</span>` : '';
  return (
    `<a class="link-btn${l.featured ? ' featured' : ''}" href="${esc(url)}">` +
    `<span class="link-icon">${esc(icon)}</span>` +
    `<span class="link-text"><span class="link-title">${esc(label)}</span>${l.subtitle ? `<span class="link-sub">${esc(l.subtitle)}</span>` : ''}</span>` +
    `${featuredTag}${badge}<span class="link-arrow">→</span></a>`
  );
}

function buildPortfolioPreviewBody(sections: PreviewSection[], isLinkX: boolean, heroExtra = ''): string {
  const visible = sections.filter((s) => !(s.hidden ?? s.is_hidden));
  const personal = visible.find((s) => s.section_type === 'personal_info');
  const pc = personal?.content || {};
  const availPill = pc.available ? '<div class="avail-pill">Open to work</div>' : '';
  const heroInner = `${pc.avatar_url ? avatarHtml(pc) : ''}<h1>${esc(pc.name || 'Your Name')}</h1>${pc.title ? `<p>${esc(pc.title)}</p>` : ''}${availPill}`;
  const hero = isLinkX
    ? `<div class="hero">${avatarHtml(pc)}<h1>${esc(pc.name || 'Your Name')}</h1>${pc.title ? `<p>${esc(pc.title)}</p>` : ''}${pc.tagline ? `<p>${esc(pc.tagline)}</p>` : ''}${availPill}</div>`
    : heroExtra
      ? `<div class="hero"><div class="hero-copy">${heroInner}</div><div class="hero-3d">${heroExtra}</div></div>`
      : `<div class="hero">${heroInner}</div>`;

  const linkxBlock = (() => {
    if (!isLinkX) return '';
    const bits = [pc.email, pc.phone, pc.location].filter(Boolean);
    const links = (pc.links || []).filter((l: any) => (l && typeof l === 'object' ? l.url || l.label : l));
    if (!bits.length && !links.length) return '';
    const meta = bits.length ? `<p class="contact-meta">${bits.map((b: any) => esc(b)).join(' · ')}</p>` : '';
    const btns = links.map((l: any) => linkBtnHtml(l)).join('');
    return `<section class="w">${meta}${btns}</section>`;
  })();

  const sectionsHtml = visible
    .filter((s) => s.section_type !== 'personal_info')
    .map((s) => {
      const title = s.title || titleCase(s.section_type);
      const content = s.content || {};
      if (s.section_type === 'summary') {
        return content.text ? `<section class="w"><h2>${esc(title)}</h2><p class="para">${esc(content.text)}</p></section>` : '';
      }
      if (s.section_type === 'skills') {
        const chips = (content.groups || []).flatMap((g: any) => g.items || []);
        if (!chips.length) return '';
        return `<section class="w"><h2>${esc(title)}</h2><div>${chips.map((c: any) => `<span class="chip">${esc(c)}</span>`).join('')}</div></section>`;
      }
      const items = content.items || [];
      if (!items.length) return '';
      const itemsHtml = items
        .map((it: any) => {
          const head = [it.title, it.subtitle].filter(Boolean).map((v) => esc(v)).join(' — ');
          const bullets = (it.bullets || []).length ? `<ul>${it.bullets.map((b: any) => `<li>${esc(b)}</li>`).join('')}</ul>` : '';
          return `<p class="para"><b>${head}</b>${it.date ? ` (${esc(it.date)})` : ''}</p>${bullets}`;
        })
        .join('');
      return `<section class="w"><h2>${esc(title)}</h2>${itemsHtml}</section>`;
    })
    .join('');

  return hero + linkxBlock + sectionsHtml;
}

/** Inline SVG 3D wireframe icosahedron + glowing orbital ring for Modern3D/Visionary thumbnails. */
function cosmicSceneSvg(accentHex: string, variant: 'modern3d' | 'visionary'): string {
  const extraOrbit =
    variant === 'visionary'
      ? `<ellipse cx="70" cy="60" rx="48" ry="15" transform="rotate(24 70 60)" fill="none" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="1.2"/>
         <circle cx="20" cy="22" r="1.1" fill="#f8fafc" fill-opacity="0.7"/>
         <circle cx="122" cy="28" r="1" fill="#f8fafc" fill-opacity="0.55"/>
         <circle cx="116" cy="96" r="1.2" fill="#38bdf8" fill-opacity="0.65"/>`
      : `<circle cx="24" cy="24" r="1" fill="#f8fafc" fill-opacity="0.55"/>
         <circle cx="118" cy="92" r="1.1" fill="#f8fafc" fill-opacity="0.5"/>`;

  return `<svg class="cosmic-svg" viewBox="0 0 140 120" width="112" height="96" aria-hidden="true">
    <defs>
      <radialGradient id="cosmicGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.45"/>
        <stop offset="65%" stop-color="${accentHex}" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="${accentHex}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="70" cy="60" r="54" fill="url(#cosmicGlow)"/>
    <circle cx="70" cy="60" r="44" fill="none" stroke="${accentHex}" stroke-opacity="0.28" stroke-width="1" stroke-dasharray="3 4"/>
    <ellipse cx="70" cy="60" rx="54" ry="18" transform="rotate(-18 70 60)" fill="none" stroke="${accentHex}" stroke-opacity="0.3" stroke-width="5"/>
    <ellipse cx="70" cy="60" rx="54" ry="18" transform="rotate(-18 70 60)" fill="none" stroke="${accentHex}" stroke-opacity="0.95" stroke-width="1.5"/>
    ${extraOrbit}
    <polygon points="70,29 97,44 97,76 70,91 43,76 43,44" fill="${accentHex}" fill-opacity="0.14" stroke="${accentHex}" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="56,52 84,52 70,76" fill="${accentHex}" fill-opacity="0.22" stroke="#f8fafc" stroke-opacity="0.92" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M56,52 L70,29 M56,52 L43,44 M56,52 L43,76 M84,52 L70,29 M84,52 L97,44 M84,52 L97,76 M70,76 L43,76 M70,76 L70,91 M70,76 L97,76" fill="none" stroke="#f8fafc" stroke-opacity="0.68" stroke-width="1.05" stroke-linecap="round"/>
    <circle cx="70" cy="29" r="2" fill="#f8fafc"/>
    <circle cx="97" cy="44" r="1.8" fill="#f8fafc"/>
    <circle cx="97" cy="76" r="1.8" fill="#f8fafc"/>
    <circle cx="70" cy="91" r="2" fill="#f8fafc"/>
    <circle cx="43" cy="76" r="1.8" fill="#f8fafc"/>
    <circle cx="43" cy="44" r="1.8" fill="#f8fafc"/>
    <circle cx="56" cy="52" r="2" fill="${accentHex}" stroke="#f8fafc" stroke-width="0.9"/>
    <circle cx="84" cy="52" r="2" fill="${accentHex}" stroke="#f8fafc" stroke-width="0.9"/>
    <circle cx="70" cy="76" r="2" fill="${accentHex}" stroke="#f8fafc" stroke-width="0.9"/>
  </svg>`;
}

export function portfolioPreviewHtml(spec: PortfolioTemplateSpec, sections?: PreviewSection[]): string {
  const accentHex = ACCENT_HEX[spec.accent] || ACCENT_HEX.violet;
  const serif = spec.font === 'serif';
  const fontStack = serif ? FONT_STACKS.serif : FONT_STACKS.sans;
  const layoutCard = spec.layout === 'card';
  const centered = spec.layout === 'centered' ? 'text-align:center;' : '';
  const isLinkX = spec.background === 'linkx';
  const isModern3D = spec.background === 'modern3d';
  const isVisionary = spec.background === 'visionary';
  const hasRealData = !!sections?.some((s) => (s.content && Object.keys(s.content).length > 0) || s.section_type === 'personal_info');

  if (isModern3D || isVisionary) {
    // Modern3D and Visionary have no static css() in templates/index.ts because
    // they render full Three.js/motion scenes at runtime; give them a dedicated
    // dark cosmic HTML+SVG preview here instead of aliasing to minimal.
    const cosmicVariant = isVisionary ? 'visionary' : 'modern3d';
    const bgHex = isVisionary ? '#020617' : '#050816';
    const secondaryGlow = isVisionary ? '#38bdf826' : '#06b6d422';
    const cosmicSvg = cosmicSceneSvg(accentHex, cosmicVariant);
    const eyebrowColor = accentHex === '#334155' ? '#cbd5e1' : accentHex;
    const cosmicCss = `
      * { box-sizing:border-box; }
      html, body { margin:0; min-height:100%; background:${bgHex}; color:#f8fafc; font-family:${fontStack}; line-height:1.5; }
      ${PORTFOLIO_BASE_CSS}
      .pf-shell { min-height:100%; padding:18px 16px; background:radial-gradient(ellipse at 78% 18%, ${accentHex}38 0%, transparent 55%), radial-gradient(ellipse at 18% 82%, ${secondaryGlow} 0%, transparent 50%), ${bgHex}; }
      .pf-card { max-width:760px; margin:0 auto; border-radius:18px; padding:12px 16px; }
      .hero { display:flex; align-items:center; justify-content:space-between; gap:16px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.14); box-shadow:0 0 32px ${accentHex}2a, inset 0 1px 0 rgba(255,255,255,0.12); backdrop-filter:blur(12px); color:#f8fafc; border-radius:14px; padding:14px 18px; margin-bottom:14px; ${spec.layout === 'centered' ? 'flex-direction:column; text-align:center;' : ''} }
      .hero-copy { flex:1; min-width:0; }
      .hero-eyebrow { display:inline-block; font-size:10px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:${eyebrowColor}; background:rgba(255,255,255,0.06); border:1px solid ${accentHex}66; border-radius:999px; padding:2px 9px; margin-bottom:6px; }
      .hero h1 { font-size:24px; margin:0; color:#f8fafc; letter-spacing:-0.02em; }
      .hero p { color:#94a3b8; margin:5px 0 0; font-size:13.5px; }
      .hero-3d { flex-shrink:0; display:flex; align-items:center; justify-content:center; }
      .cosmic-svg { display:block; width:112px; height:96px; }
      .w { background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); backdrop-filter:blur(12px); border-radius:12px; padding:14px 16px; margin-bottom:12px; ${centered} }
      h2 { color:#f8fafc; font-size:15px; margin:0 0 6px; padding-left:9px; border-left:3px solid ${accentHex}; ${spec.layout === 'centered' ? 'border-left:none; padding-left:0;' : ''} }
      .para, li { margin:0; color:#94a3b8; font-size:13px; }
      .para b { color:#f8fafc; }
      ul { margin:6px 0 0 18px; padding:0; }
      .chip { display:inline-block; background:rgba(255,255,255,0.08); color:#f8fafc; border:1px solid ${accentHex}66; border-radius:999px; padding:3px 10px; font-size:12px; margin:0 4px 4px 0; }
    `;
    const cosmicInner = hasRealData
      ? buildPortfolioPreviewBody(sections!, false, cosmicSvg)
      : `<div class="hero">
           <div class="hero-copy">
             <span class="hero-eyebrow">${isVisionary ? 'Visionary 3D' : 'Interactive 3D'}</span>
             <h1>Jane Candidate</h1>
             <p>Senior Software Engineer · 3D Portfolio</p>
           </div>
           <div class="hero-3d">${cosmicSvg}</div>
         </div>
         <section class="w"><h2>About</h2><p class="para">Engineer who builds reliable, high-scale web platforms and immersive 3D experiences.</p></section>
         <section class="w"><h2>Skills</h2>
           <div><span class="chip">Three.js</span><span class="chip">TypeScript</span><span class="chip">WebGL</span><span class="chip">Postgres</span></div>
         </section>
         <section class="w"><h2>Projects</h2><p class="para"><b>Payments rewrite</b> — cut checkout latency 40% across the fleet.</p></section>`;
    const cosmicBody = `
      <div class="pf-shell pf-tpl-${cosmicVariant}">
        <div class="pf-card">${cosmicInner}</div>
      </div>`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${cosmicCss}</style></head><body>${cosmicBody}</body></html>`;
  }

  const cssTemplateId = spec.background;
  const css = `
    * { box-sizing:border-box; }
    body { margin:0; color:#1f2430; font-family:${fontStack}; line-height:1.5; }
    ${PORTFOLIO_BASE_CSS}
    ${getPortfolioTemplateCss(cssTemplateId, accentHex)}
    .pf-shell { min-height:100%; padding:26px 16px; }
    .pf-card { max-width:760px; margin:0 auto; border-radius:18px; padding:24px; }
    .hero { background:${accentHex}; color:#fff; border-radius:14px; padding:34px 22px; text-align:center; margin-bottom:20px; }
    .hero h1 { font-size:26px; margin:0; }
    .hero p { opacity:.92; margin:6px 0 0; }
    .contact-meta { text-align:center; font-size:12px; color:#6b7280; margin:0 0 14px; }
    .w { ${layoutCard ? 'background:#fff;border:1px solid #ececf1;border-radius:12px;padding:16px 18px;' : ''} margin-bottom:16px; ${centered} }
    h2 { color:${accentHex}; font-size:17px; margin:0 0 8px; }
    .para { margin:0; }
    .chip { display:inline-block; background:${accentHex}1a; color:${accentHex}; border-radius:999px; padding:3px 10px; font-size:13px; margin:0 4px 4px 0; }
  `;
  const inner = hasRealData
    ? buildPortfolioPreviewBody(sections!, isLinkX)
    : isLinkX
      ? `<div class="hero"><div class="avatar-ring"><div class="avatar">JC</div></div><h1>Jane Candidate</h1><p>Senior Software Engineer</p><div class="avail-pill">Open to work</div></div>
         <section class="w"><p class="contact-meta">jane@example.com · San Francisco</p>
           ${linkBtnHtml({ icon: '💼', label: 'LinkedIn', url: '#', featured: true })}
           ${linkBtnHtml({ icon: '🐙', label: 'GitHub', subtitle: 'Open-source work', url: '#' })}
           ${linkBtnHtml({ icon: '🌐', label: 'Personal site', badge: 'New', url: '#' })}
         </section>`
      : `<div class="hero"><h1>Jane Candidate</h1><p>Senior Software Engineer · Portfolio</p></div>
       <section class="w"><h2>About</h2><p class="para">Engineer who builds reliable, high-scale web platforms and cares about craft.</p></section>
       <section class="w"><h2>Skills</h2>
         <div><span class="chip">Python</span><span class="chip">TypeScript</span><span class="chip">AWS</span><span class="chip">Postgres</span></div>
       </section>
       <section class="w"><h2>Projects</h2><p class="para"><b>Payments rewrite</b> — cut checkout latency 40% across the fleet.</p></section>`;
  const body = `
    <div class="pf-shell pf-tpl-${cssTemplateId}">
      <div class="pf-card">${inner}</div>
    </div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
}
