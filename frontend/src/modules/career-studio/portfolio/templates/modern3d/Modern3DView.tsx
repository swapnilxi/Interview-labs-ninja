'use client';

/**
 * Modern3D — true spatial 3D Three.js portfolio experience.
 *
 * Uses a persistent full-viewport WebGL world (`ThreeDScene`) with a
 * scroll-linked CatmullRomCurve3 camera flight through the visible content
 * stations, plus optional orbit controls and click-to-inspect project objects.
 *
 * Works both on the full-page `/p/[slug]` route (window scroll) and inside
 * `ViewEditor`'s split-pane `overflow-y-auto` preview container.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ACCENT_HEX } from '../../../shared/portfolioTemplates';
import type { PortfolioTheme, PortfolioWidget, ThreeDSceneStyle } from '../../../shared/types';
import ThreeDScene, { type ThreeDProjectItem, type StationId } from './ThreeDScene';

const PROJECT_GRADIENTS: Array<[string, string]> = [
  ['#7c3aed', '#06b6d4'],
  ['#f97316', '#ec4899'],
  ['#06b6d4', '#22c55e'],
  ['#ec4899', '#7c3aed'],
  ['#22c55e', '#06b6d4'],
  ['#f97316', '#7c3aed'],
];

function projectGradientPair(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return PROJECT_GRADIENTS[Math.abs(h) % PROJECT_GRADIENTS.length];
}

function safeLink(value: unknown): string | null {
  return typeof value === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(value.trim())
    ? value.trim()
    : null;
}

function modern3DCss(accentHex: string): string {
  return `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700;800&family=Inter:wght@400;500;600&display=swap');
.m3-root { font-family: 'Inter', ui-sans-serif, sans-serif; background: #050816; color: #e2e8f0; position: relative; }
.m3-root * { box-sizing: border-box; }
.m3-root h1, .m3-root h2, .m3-root h3 { font-family: 'Space Grotesk', ui-sans-serif, sans-serif; margin: 0; }
.m3-stage { position: sticky; top: 0; height: 100dvh; width: 100%; overflow: hidden; z-index: 0; }
.m3-hud-top { position: sticky; top: 0; z-index: 40; pointer-events: none; }
.m3-progress-track { height: 3px; background: rgba(255,255,255,.08); width: 100%; }
.m3-progress-bar { height: 100%; background: linear-gradient(90deg, ${accentHex}, #06b6d4); transition: width 80ms linear; }
.m3-hud-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 20px; pointer-events: auto; }
.m3-nav-pills { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px; border-radius: 999px; background: rgba(5,8,22,.72); border: 1px solid rgba(255,255,255,.12); backdrop-filter: blur(14px); }
.m3-mobile-nav { display: none; min-height: 44px; max-width: 180px; border: 1px solid rgba(255,255,255,.2); border-radius: 10px; background: #0b1022; color: #fff; padding: 0 12px; font-size: 14px; }
.m3-nav-pill { border: 0; background: transparent; color: #94a3b8; font-size: 12px; font-weight: 600; padding: 6px 12px; border-radius: 999px; cursor: pointer; transition: all .2s ease; }
.m3-nav-pill:hover { color: #fff; }
.m3-nav-pill[data-active='true'] { background: ${accentHex}; color: #fff; box-shadow: 0 0 18px ${accentHex}66; }
.m3-orbit-btn { min-height: 44px; border: 1px solid rgba(255,255,255,.16); background: rgba(5,8,22,.75); color: #e2e8f0; font-size: 12px; font-weight: 600; padding: 7px 14px; border-radius: 999px; cursor: pointer; backdrop-filter: blur(14px); transition: all .2s ease; }
.m3-orbit-btn[data-active='true'] { border-color: ${accentHex}; background: ${accentHex}33; color: #fff; }
.m3-stations { position: relative; z-index: 10; margin-top: -100dvh; pointer-events: none; }
.m3-station { min-height: 100dvh; display: flex; align-items: center; padding: 84px 24px 64px; }
.m3-panel { pointer-events: auto; max-width: 560px; width: 100%; border-radius: 20px; border: 1px solid rgba(255,255,255,.12); background: rgba(7,11,28,.72); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); padding: 28px; box-shadow: 0 24px 60px rgba(0,0,0,.45); }
.m3-panel-wide { max-width: 720px; }
.m3-badge { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; border: 1px solid ${accentHex}55; background: ${accentHex}1f; color: #fff; font-size: 12px; font-weight: 600; margin-bottom: 14px; }
.m3-name { font-size: clamp(2.4rem, 6vw, 4.4rem); font-weight: 800; line-height: 1.05; letter-spacing: -.03em; color: #fff; white-space: nowrap; }
.m3-role { margin-top: 10px; font-size: 18px; font-weight: 600; color: ${accentHex}; }
.m3-tagline { margin-top: 10px; font-size: 15px; line-height: 1.6; color: #cbd5e1; }
.m3-cta-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
.m3-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer; transition: transform .18s ease, box-shadow .18s ease; border: 0; }
.m3-btn:hover { transform: translateY(-2px); }
.m3-btn-primary { background: ${accentHex}; color: #fff; box-shadow: 0 10px 26px -8px ${accentHex}aa; }
.m3-btn-ghost { background: rgba(255,255,255,.07); color: #f8fafc; border: 1px solid rgba(255,255,255,.15); }
.m3-num { font-size: 11px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: ${accentHex}; display: block; margin-bottom: 6px; }
.m3-h2 { font-size: clamp(1.5rem, 3vw, 2.1rem); font-weight: 700; color: #fff; margin-bottom: 14px; }
.m3-chip-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.m3-chip { padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); color: #e2e8f0; cursor: pointer; transition: all .18s ease; }
.m3-chip[data-selected='true'], .m3-chip:hover { border-color: ${accentHex}; background: ${accentHex}29; color: #fff; }
.m3-proj-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.m3-proj-mini { text-align: left; border-radius: 12px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); padding: 14px; cursor: pointer; color: inherit; transition: border-color .2s ease, transform .2s ease; }
.m3-proj-mini:hover { border-color: ${accentHex}; transform: translateY(-2px); }
.m3-cover-wrap { display: block; position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 7px; overflow: hidden; margin-bottom: 12px; }
.m3-project-cover, .m3-project-fallback { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.m3-modal-cover { width: 100%; max-height: 240px; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 10px; margin-top: 18px; }
.m3-tl-list { display: flex; flex-direction: column; gap: 12px; }
.m3-tl-card { border-left: 2px solid ${accentHex}; padding: 10px 14px; background: rgba(255,255,255,.04); border-radius: 0 12px 12px 0; }
.m3-modal-backdrop { position: fixed; inset: 0; z-index: 80; background: rgba(2,6,23,.78); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 20px; }
.m3-modal { max-width: 560px; max-height: calc(100dvh - 40px); overflow-y: auto; width: 100%; border-radius: 20px; border: 1px solid rgba(255,255,255,.16); background: #0b1022; color: #e2e8f0; padding: 26px; box-shadow: 0 28px 80px rgba(0,0,0,.6); }
.m3-nav-pill:focus-visible, .m3-orbit-btn:focus-visible, .m3-mobile-nav:focus-visible, .m3-btn:focus-visible, .m3-chip:focus-visible, .m3-proj-mini:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
@media (max-width: 700px) {
  .m3-hud-bar { padding: 10px 12px; }
  .m3-section-nav, .m3-style-nav { display: none; }
  .m3-mobile-nav { display: block; }
  .m3-station { padding: 100px 16px 32px; align-items: end; }
  .m3-panel { padding: 20px; }
  .m3-name { white-space: normal; overflow-wrap: anywhere; }
}
@media (prefers-reduced-motion: reduce) {
  .m3-progress-bar, .m3-nav-pill, .m3-orbit-btn, .m3-btn, .m3-chip, .m3-proj-mini { transition: none; }
}
@media print {
  .m3-root { background: #fff; color: #111827; }
  .m3-hud-top, .m3-stage { display: none !important; }
  .m3-stations { margin: 0; }
  .m3-station { min-height: 0; display: block; padding: 16px 0; break-inside: avoid; }
  .m3-panel { max-width: none; padding: 0; border: 0; border-radius: 0; background: #fff; box-shadow: none; color: #111827; backdrop-filter: none; }
  .m3-name, .m3-h2, .m3-proj-mini .text-white, .m3-tl-card .text-white { color: #111827 !important; }
  .m3-tagline, .m3-proj-mini .text-slate-400, .m3-tl-card .text-slate-400, .m3-tl-card .text-slate-300 { color: #374151 !important; }
  .m3-chip, .m3-proj-mini, .m3-tl-card { color: #111827; background: #fff; border-color: #d1d5db; }
  .m3-btn { color: #111827; box-shadow: none; background: #fff; border: 1px solid #d1d5db; }
  .m3-modal-backdrop { display: none; }
}
`;
}

function extractContent(widgets: PortfolioWidget[]) {
  const visible = widgets.filter((w) => !w.is_hidden);
  const hero = visible.find((w) => w.widget_type === 'hero')?.content || {};
  const contact = visible.find((w) => w.widget_type === 'contact')?.content || {};
  const about = visible.find((w) => w.widget_type === 'about' || w.widget_type === 'custom')?.content?.text || '';
  const skillsWidget = visible.find((w) => w.widget_type === 'skills');
  const skills: string[] = (skillsWidget?.content?.groups || []).flatMap((g: any) => g.items || []).filter(Boolean);
  const itemsOf = (matches: (wtype: string) => boolean) =>
    visible
      .filter((w) => matches(w.widget_type))
      .flatMap((w) => (Array.isArray(w.content?.items) ? w.content.items : []))
      .filter((it: any) => it && (it.title || it.subtitle || (it.bullets || []).length));
  const passthrough = new Set(['hero', 'contact', 'about', 'custom', 'skills', 'stats', 'projects']);
  const projects = itemsOf((wtype) => wtype === 'projects');
  const experience = itemsOf((wtype) => !passthrough.has(wtype));
  return { hero, contact, about, skills, projects, experience };
}

function findScrollParent(el: HTMLElement | null): HTMLElement | Window {
  let cur = el?.parentElement ?? null;
  while (cur) {
    const style = window.getComputedStyle(cur);
    if (/(auto|scroll)/.test(style.overflowY) && cur.scrollHeight > cur.clientHeight + 2) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return window;
}

export default function Modern3DView({ widgets, theme }: { widgets: PortfolioWidget[]; theme?: PortfolioTheme | null }) {
  const accentHex = ACCENT_HEX[theme?.accent || 'violet'] || ACCENT_HEX.violet;
  const { hero, contact, about, skills, projects, experience } = useMemo(() => extractContent(widgets), [widgets]);

  const rootRef = useRef<HTMLDivElement>(null);
  const heroNameRef = useRef<HTMLHeadingElement>(null);
  const closeProjectRef = useRef<HTMLButtonElement>(null);
  const stationRefs = useRef<Array<HTMLElement | null>>([]);

  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeStation, setActiveStation] = useState(0);
  const [orbitMode, setOrbitMode] = useState(false);
  const [sceneStyle, setSceneStyle] = useState<ThreeDSceneStyle>(theme?.sceneStyle || 'nebula');
  const [selectedProjectIdx, setSelectedProjectIdx] = useState<number | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const handleWebGLUnavailable = useCallback(() => setWebglFailed(true), []);

  useEffect(() => {
    if (selectedProjectIdx === null) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeProjectRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedProjectIdx(null);
      if (event.key !== 'Tab') return;
      const modal = closeProjectRef.current?.closest('[role="dialog"]');
      const focusable = modal?.querySelectorAll<HTMLElement>('button, a[href]');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [selectedProjectIdx]);

  useEffect(() => {
    if (theme?.sceneStyle) setSceneStyle(theme.sceneStyle);
  }, [theme?.sceneStyle]);

  const threeProjects: ThreeDProjectItem[] = useMemo(
    () =>
      projects.map((p: any, i: number) => ({
        title: p.title || `Project ${i + 1}`,
        subtitle: p.subtitle || '',
        bullets: Array.isArray(p.bullets) ? p.bullets.filter(Boolean) : [],
        image_url: p.image_url || undefined,
        live_url: p.live_url || undefined,
        repo_url: p.repo_url || undefined,
        gradient: projectGradientPair(p.title || String(i)),
      })),
    [projects]
  );

  const stations = useMemo(() => {
    const list: Array<{ id: StationId; label: string }> = [{ id: 'hero', label: 'Hero' }];
    if (about) list.push({ id: 'about', label: 'About' });
    if (skills.length > 0) list.push({ id: 'skills', label: 'Skills' });
    if (projects.length > 0) list.push({ id: 'projects', label: 'Projects' });
    if (experience.length > 0) list.push({ id: 'experience', label: 'Experience' });
    list.push({ id: 'contact', label: 'Contact' });
    return list;
  }, [about, skills.length, projects.length, experience.length]);
  const stationIds = useMemo(() => stations.map((station) => station.id), [stations]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scroller = findScrollParent(root);

    const update = () => {
      const viewportTop = scroller === window ? 0 : (scroller as HTMLElement).getBoundingClientRect().top;
      const viewportHeight = scroller === window ? window.innerHeight : (scroller as HTMLElement).clientHeight;
      const distance = root.scrollHeight - viewportHeight;
      const pct = distance > 0
        ? Math.min(1, Math.max(0, (viewportTop - root.getBoundingClientRect().top) / distance))
        : 0;
      setScrollProgress(pct);
      const idx = Math.min(stations.length - 1, Math.max(0, Math.round(pct * (stations.length - 1))));
      setActiveStation(idx);
    };

    update();
    scroller.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      scroller.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [stations.length]);

  useEffect(() => {
    if (!heroNameRef.current) return;
    const chars = heroNameRef.current.querySelectorAll('.m3-char');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = gsap.fromTo(chars, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.02, ease: 'power3.out' });
    return () => { animation.kill(); gsap.set(chars, { clearProps: 'all' }); };
  }, [hero.headline]);

  useLayoutEffect(() => {
    const nameEl = heroNameRef.current;
    if (!nameEl) return;
    const fit = () => {
      nameEl.style.fontSize = '';
      const available = nameEl.clientWidth;
      const natural = nameEl.scrollWidth;
      if (available > 0 && natural > available) {
        const current = parseFloat(window.getComputedStyle(nameEl).fontSize);
        nameEl.style.fontSize = `${(current * available / natural) * 0.98}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(nameEl);
    document.fonts?.ready?.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, [hero.headline]);

  const jumpToStation = useCallback((idx: number) => {
    setOrbitMode(false);
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    stationRefs.current[idx]?.scrollIntoView({ behavior: behavior as ScrollBehavior, block: 'start' });
  }, []);

  const name: string = hero.headline || 'Your Name';
  const nameChars = Array.from(name).map((c, i) => (
    <span key={i} className="m3-char inline-block">{c === ' ' ? '\u00A0' : c}</span>
  ));
  const links: Array<{ label?: string; url?: string }> = Array.isArray(contact.links) ? contact.links : [];
  const primaryCtaUrl = safeLink(hero.ctaUrl) || (contact.email ? `mailto:${contact.email}` : null);
  const activeProject = selectedProjectIdx !== null ? threeProjects[selectedProjectIdx] : null;
  let refIdx = 0;

  return (
    <div ref={rootRef} className="m3-root w-full">
      <style dangerouslySetInnerHTML={{ __html: modern3DCss(accentHex) }} />

      <div className="m3-hud-top">
        <div className="m3-progress-track">
          <div className="m3-progress-bar" style={{ width: `${Math.round(scrollProgress * 100)}%` }} />
        </div>
        <div className="m3-hud-bar">
          <nav aria-label="Portfolio sections" className="m3-nav-pills m3-section-nav">
            {stations.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                data-active={activeStation === idx ? 'true' : 'false'}
                onClick={() => jumpToStation(idx)}
                className="m3-nav-pill"
              >
                {String(idx + 1).padStart(2, '0')} {st.label}
              </button>
            ))}
          </nav>
          <select
            className="m3-mobile-nav"
            aria-label="Portfolio section"
            value={activeStation}
            onChange={(event) => jumpToStation(Number(event.target.value))}
          >
            {stations.map((station, index) => <option key={station.id} value={index}>{station.label}</option>)}
          </select>
          <div className="flex items-center gap-2">
            <div className="m3-nav-pills m3-style-nav" role="group" aria-label="3D environment style">
              {(['nebula', 'cybergrid', 'studio'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  data-active={sceneStyle === st ? 'true' : 'false'}
                  onClick={() => setSceneStyle(st)}
                  className="m3-nav-pill capitalize"
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-active={orbitMode ? 'true' : 'false'}
              onClick={() => setOrbitMode((o) => !o)}
              className="m3-orbit-btn"
              title="Toggle free 3D camera orbit & zoom"
            >
              {orbitMode ? 'Exit 3D Orbit' : 'Explore 3D'}
            </button>
          </div>
        </div>
      </div>

      {/* Persistent full-viewport 3D Three.js stage */}
      <div className="m3-stage" aria-hidden="true">
        {!webglFailed ? (
          <ThreeDScene
            accentHex={accentHex}
            sceneStyle={sceneStyle}
            stationIds={stationIds}
            skills={skills}
            projects={threeProjects}
            experienceCount={experience.length}
            scrollProgress={scrollProgress}
            orbitMode={orbitMode}
            onSelectProject={setSelectedProjectIdx}
            onSelectSkill={setSelectedSkill}
            onWebGLUnavailable={handleWebGLUnavailable}
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: `radial-gradient(circle at 70% 30%, ${accentHex}29, #050816 65%)`,
            }}
          />
        )}
      </div>

      {/* Scroll-driven spatial stations aligned with the 3D camera flight */}
      <div className="m3-stations">
        <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station">
          <div className="m3-panel">
            {hero.available && <div className="m3-badge">● Available for work</div>}
            <h1 ref={heroNameRef} className="m3-name">{nameChars}</h1>
            {hero.subheadline && <p className="m3-role">{hero.subheadline}</p>}
            {hero.tagline && <p className="m3-tagline">{hero.tagline}</p>}
            <div className="m3-cta-row">
              {primaryCtaUrl && (
                <a href={primaryCtaUrl} className="m3-btn m3-btn-primary">{hero.ctaLabel || 'Get in touch'}</a>
              )}
              {safeLink(links[0]?.url) && (
                <a href={safeLink(links[0]?.url)!} target="_blank" rel="noreferrer" className="m3-btn m3-btn-ghost">
                  {links[0].label || 'View work'}
                </a>
              )}
            </div>
          </div>
        </section>

        {about && (
          <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station justify-end">
            <div className="m3-panel">
              <span className="m3-num">About</span>
              <h2 className="m3-h2">Background</h2>
              <p className="m3-tagline">{about}</p>
            </div>
          </section>
        )}

        {skills.length > 0 && (
          <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station">
            <div className="m3-panel">
              <span className="m3-num">Expertise</span>
              <h2 className="m3-h2">Skills &amp; tools</h2>
              <div className="m3-chip-grid">
                {skills.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    data-selected={selectedSkill === s ? 'true' : 'false'}
                    onClick={() => setSelectedSkill(selectedSkill === s ? null : s)}
                    className="m3-chip"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {threeProjects.length > 0 && (
          <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station justify-center">
            <div className="m3-panel m3-panel-wide">
              <span className="m3-num">Selected work</span>
              <h2 className="m3-h2">Projects</h2>
              <div className="m3-proj-list">
                {threeProjects.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSelectedProjectIdx(i)}
                    className="m3-proj-mini"
                  >
                    <span className="m3-cover-wrap">
                      <span className="m3-project-fallback" style={{ background: `linear-gradient(135deg, ${p.gradient[0]}, ${p.gradient[1]})` }} />
                      {p.image_url && (
                        <img
                          src={p.image_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="m3-project-cover"
                          onError={(event) => { event.currentTarget.style.display = 'none'; }}
                        />
                      )}
                    </span>
                    <div className="text-sm font-semibold text-white">{p.title}</div>
                    {p.subtitle && <div className="mt-1 text-xs text-slate-400">{p.subtitle}</div>}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {experience.length > 0 && (
          <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station justify-end">
            <div className="m3-panel">
              <span className="m3-num">Career</span>
              <h2 className="m3-h2">Experience</h2>
              <div className="m3-tl-list">
                {experience.map((it: any, i: number) => (
                  <div key={i} className="m3-tl-card">
                    <div className="text-sm font-semibold text-white">
                      {it.title}{it.subtitle ? ` — ${it.subtitle}` : ''}
                    </div>
                    {it.date && <div className="mt-0.5 text-xs text-slate-400">{it.date}</div>}
                    {(it.bullets || []).filter(Boolean).length > 0 && (
                      <ul className="mt-1.5 list-disc pl-4 text-xs text-slate-300 space-y-0.5">
                        {it.bullets.filter(Boolean).map((b: string, j: number) => <li key={j}>{b}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section ref={(el) => { stationRefs.current[refIdx++] = el; }} className="m3-station justify-center">
          <div className="m3-panel text-center">
            <span className="m3-num">Contact</span>
            <h2 className="m3-h2">Let&apos;s work together</h2>
            {contact.email && (
              <a href={`mailto:${contact.email}`} className="m3-btn m3-btn-primary mt-2">
                {contact.email}
              </a>
            )}
            {links.length > 0 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {links.map((l, i) =>
                  safeLink(l.url) ? (
                    <a key={i} href={safeLink(l.url)!} target="_blank" rel="noreferrer" className="m3-btn m3-btn-ghost text-xs">
                      {l.label || l.url}
                    </a>
                  ) : null
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {activeProject && (
        <div
          className="m3-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="m3-project-title"
          onClick={() => setSelectedProjectIdx(null)}
        >
          <div className="m3-modal" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="m3-project-title" className="text-xl font-bold text-white">{activeProject.title}</h3>
                {activeProject.subtitle && (
                  <p className="mt-1 text-sm text-slate-400">{activeProject.subtitle}</p>
                )}
              </div>
              <button
                ref={closeProjectRef}
                type="button"
                onClick={() => setSelectedProjectIdx(null)}
                className="m3-orbit-btn"
              >
                Close
              </button>
            </div>
            {activeProject.image_url && (
              <img
                src={activeProject.image_url}
                alt={`${activeProject.title} project cover`}
                className="m3-modal-cover"
                onError={(event) => { event.currentTarget.style.display = 'none'; }}
              />
            )}
            {activeProject.bullets && activeProject.bullets.length > 0 && (
              <ul className="mt-4 list-disc pl-5 text-sm text-slate-300 space-y-1.5">
                {activeProject.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            {(safeLink(activeProject.live_url) || safeLink(activeProject.repo_url)) && (
              <div className="mt-5 flex flex-wrap gap-2">
                {safeLink(activeProject.live_url) && (
                  <a href={safeLink(activeProject.live_url)!} target="_blank" rel="noreferrer" className="m3-btn m3-btn-primary text-xs">
                    Live Demo ↗
                  </a>
                )}
                {safeLink(activeProject.repo_url) && (
                  <a href={safeLink(activeProject.repo_url)!} target="_blank" rel="noreferrer" className="m3-btn m3-btn-ghost text-xs">
                    Source Code ↗
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
