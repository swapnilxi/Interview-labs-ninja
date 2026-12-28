'use client';

import { openLoginModal } from '@/components/auth/LoginModal';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocationSearch } from '@/lib/navigation/useLocationSearch';
import Icon from '@/components/ui/AppIcon';
import ThemeToggleIcon from '@/modules/common/ThemeToggleIcon';
import BrandMark from '@/modules/common/BrandMark';
import { initialsFor } from '@/lib/ui/initials';
import { useIsNativeApp } from '@/lib/pwa/installApp';
import { LAB_GROUPS, LABS_HOME, LABS_PROJECT_LINK, isLabsPath, navigableLabsInGroup } from '@/modules/labs/common/labCatalog';
import { useAuth } from '@/contexts/AuthContext';
import { LEARNING_NAV } from '@/modules/learning-journey/navigation';
import { lockScroll } from '@/lib/ui/layers';
import SidebarAssistant, { HammyAvatar, type SidebarAssistantHandle } from './SidebarAssistant';
import {
  SidebarMode,
  applySidebarMode,
  getStoredSidebarMode,
  setStoredSidebarMode,
  subscribeSidebarMode,
} from '@/lib/services/sidebarService';

/** iOS system colours for the icon tiles (`.nav-tile[data-tint]` in tailwind.css, light and dark values). */
type Tint = 'blue' | 'indigo' | 'purple' | 'pink' | 'red' | 'orange' | 'green' | 'teal' | 'cyan' | 'brown' | 'gray';

interface SidebarLink {
  label: string;
  path: string;
  icon: string;
  tint: Tint;
}

const DAILY_SESSION_LINKS: SidebarLink[] = [
  { label: 'Daily Session', path: '/daily-session?tab=session', icon: 'AcademicCapIcon', tint: 'blue' },
  { label: 'Practice Mode', path: '/daily-session?tab=practice', icon: 'SparklesIcon', tint: 'indigo' },
  { label: 'Quick Practice', path: '/daily-session?tab=quick-practice', icon: 'BoltIcon', tint: 'orange' },
  { label: 'Progress Dashboard', path: '/daily-session?tab=progress', icon: 'ChartBarIcon', tint: 'green' },
  { label: 'Question Bank', path: '/daily-session?tab=question-bank', icon: 'BookOpenIcon', tint: 'teal' },
];

// The Labs menu (labCatalog.ts): the Labs home, each group of labs, then Labs Project. Each lab keeps one tile colour.
const LAB_TINTS: Record<string, Tint> = {
  '/labs': 'gray',
  '/dsa-lab': 'blue',
  '/system-design-lab': 'indigo',
  '/cv-lab': 'teal',
  '/communication-lab': 'green',
  '/leadership-lab': 'teal',
  '/finance-lab': 'orange',
  '/business-lab': 'teal',
  '/python-lab': 'purple',
  '/genai-lab': 'red',
  '/labs-project': 'cyan',
};
const toLink = (l: { label: string; path: string; icon: string }): SidebarLink => ({
  label: l.label,
  path: l.path,
  icon: l.icon,
  tint: LAB_TINTS[l.path] ?? 'gray',
});
const LAB_GROUP_LINKS = LAB_GROUPS.map((g) => ({ ...g, links: navigableLabsInGroup(g.id).map(toLink) }));
const LAB_LINKS: SidebarLink[] = [toLink(LABS_HOME), ...LAB_GROUP_LINKS.flatMap((g) => g.links), toLink(LABS_PROJECT_LINK)];
/** Icon rail: a thin divider before each of these (between the groups of the Labs menu). */
const LAB_RAIL_DIVIDERS = [...LAB_GROUP_LINKS.map((g) => g.links[0]?.path), LABS_PROJECT_LINK.path].filter(Boolean) as string[];

const CAREER_LINKS: SidebarLink[] = [
  { label: 'Job Finder', path: '/career?tab=jobfinder', icon: 'MagnifyingGlassIcon', tint: 'cyan' },
  { label: 'Profiles', path: '/career?tab=profiles', icon: 'IdentificationIcon', tint: 'blue' },
  { label: 'Resumes', path: '/career?tab=resumes', icon: 'DocumentTextIcon', tint: 'indigo' },
  { label: 'Portfolios', path: '/career?tab=portfolios', icon: 'GlobeAltIcon', tint: 'teal' },
  { label: 'Templates', path: '/career?tab=templates', icon: 'SwatchIcon', tint: 'pink' },
];

const AI_TODO_LINKS: SidebarLink[] = [
  { label: 'Quick Daily', path: '/ai-todo?tab=quick', icon: 'BoltIcon', tint: 'orange' },
  { label: 'Smart To-Do', path: '/ai-todo?tab=smart', icon: 'CpuChipIcon', tint: 'purple' },
  { label: 'Plan & Project', path: '/ai-todo?tab=plan', icon: 'MapIcon', tint: 'green' },
  { label: 'Goals', path: '/ai-todo?tab=goals', icon: 'ViewfinderCircleIcon', tint: 'red' },
];

type TileSize = 'row' | 'sm' | 'rail' | 'railSub';
const TILE_CLASS: Record<TileSize, string> = { row: '', sm: 'nav-tile-sm', rail: 'nav-tile-rail', railSub: 'nav-tile-rail-sub' };
/** Glyph ≈ 58% of the tile, as in iOS Settings. */
const TILE_GLYPH: Record<TileSize, number> = { row: 19, sm: 17, rail: 22, railSub: 18 };

/**
 * An iOS app-icon tile: a rounded square in the item's colour with a white filled glyph. `soft` is the tinted
 * second-level look (coloured glyph on a light wash), used for sub-items that are not the current page.
 */
function NavTile({
  icon,
  tint,
  size = 'row',
  soft = false,
  children,
}: {
  icon?: string;
  tint: Tint;
  size?: TileSize;
  soft?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className={`nav-tile ${TILE_CLASS[size]} ${soft ? 'nav-tile-soft' : ''}`} data-tint={tint} aria-hidden="true">
      {children ?? <Icon name={icon as any} size={TILE_GLYPH[size]} variant="solid" />}
    </span>
  );
}

/**
 * Columns for the Apps grid from its own width: about 5.5rem a tile, never fewer than 3 or more than 6. The submenu row
 * goes after the last tile of the tapped app's row, so the row split has to match what is on screen.
 */
function useGridColumns<T extends HTMLElement>(ref: RefObject<T | null>, minTile = 88, minCols = 3, maxCols = 6) {
  const [cols, setCols] = useState(minCols);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = el.clientWidth;
      if (!w) return;
      setCols(Math.min(maxCols, Math.max(minCols, Math.floor((w + 4) / (minTile + 4)))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, minTile, minCols, maxCols]);
  return cols;
}

/**
 * Submenu items as a plain grid that wraps: 3 a row, 2 when the panel is too narrow for three whole tiles (a tile is
 * never narrower than 94px, what the longest word, "Communication", needs at 12px). Every item is always visible.
 */
function SubmenuGrid({ children, label }: { children: ReactNode; label: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cols = useGridColumns(wrapRef, 94, 2, 3);
  return (
    <div
      ref={wrapRef}
      role="group"
      aria-label={label}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {children}
    </div>
  );
}

/**
 * The full-width row a submenu opens in, placed right after the grid row of the app that owns it (so the rows below
 * move down). It keeps showing its last content while it closes, so the collapse animates instead of blanking.
 */
function AppSubmenuRow({
  openKey,
  col,
  cols,
  render,
}: {
  openKey: string | null;
  col: number;
  cols: number;
  render: (key: string) => ReactNode;
}) {
  const [last, setLast] = useState<{ key: string | null; col: number }>({ key: openKey, col });
  if (openKey && (openKey !== last.key || col !== last.col)) setLast({ key: openKey, col });
  const shownKey = openKey ?? last.key;
  const shownCol = openKey ? col : last.col;
  const open = Boolean(openKey);

  return (
    <div className="app-sub-row" data-open={open} aria-hidden={!open} inert={!open ? true : undefined}>
      <div className="app-sub-clip">
        <div className="app-sub-panel" style={{ ['--notch-x' as string]: `${((shownCol + 0.5) * 100) / cols}%` }}>
          <span className="app-sub-notch" aria-hidden="true" />
          {shownKey && (
            <div key={shownKey} className="app-sub-content">
              {render(shownKey)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  /** null until the header has read the stored theme (first render): the toggle then draws both icons and CSS picks one. */
  theme: 'light' | 'dark' | null;
  onToggleTheme: () => void;
  mode?: SidebarMode;
  onModeChange?: (mode: SidebarMode) => void;
  onOpenDrawer?: () => void;
}

export default function Sidebar({
  isOpen,
  onClose,
  theme,
  onToggleTheme,
  mode: propMode,
  onModeChange: propOnModeChange,
  onOpenDrawer,
}: SidebarProps) {
  const pathname = usePathname();
  const isNativeApp = useIsNativeApp();
  // Live ?query (same on server and first client render): the 'current tab' highlight must not read window.location in render.
  const search = useLocationSearch();
  const locationParams = new URLSearchParams(search);
  const { user, isGuest, isAdmin, logout } = useAuth();
  const canCall = user?.status === 'approved';
  const assistantRef = useRef<SidebarAssistantHandle>(null);
  const [internalMode, setInternalMode] = useState<SidebarMode>('expanded');

  const mode = propMode ?? internalMode;
  const setMode = (newMode: SidebarMode) => {
    if (propOnModeChange) {
      propOnModeChange(newMode);
    } else {
      setStoredSidebarMode(newMode);
      setInternalMode(newMode);
    }
  };

  // Enable the content-shift transition only after first paint (see `sidebar-animate` in tailwind.css).
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => document.documentElement.classList.add('sidebar-animate'))
    );
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const stored = getStoredSidebarMode();
    setInternalMode(stored);
    // Hydration can drop the pre-paint `has-sidebar-rail` class (seen on dark-mode loads),
    // leaving content under the rail; re-assert it from the stored mode.
    applySidebarMode(stored);
    return subscribeSidebarMode((m) => setInternalMode(m));
  }, []);

  const isDailySessionRoute =
    pathname === '/daily-session' ||
    pathname === '/progress-dashboard' ||
    pathname === '/question-bank';
  const isLabRoute = isLabsPath(pathname);
  const isCareerRoute = pathname === '/career' || pathname.startsWith('/career/');
  const isAiTodoRoute = pathname === '/ai-todo';

  const isSwapnilxi = user?.email?.toLowerCase() === 'swapnilgupta.xi@gmail.com';
  const mySpaceLabel = isSwapnilxi ? 'swapnilxi space' : 'MySpace';
  const mySpacePath = isSwapnilxi ? '/daily-session?tab=swapnilxi-space' : '/daily-session?tab=myspace';
  const dailySessionLinks: SidebarLink[] = [
    ...DAILY_SESSION_LINKS,
    {
      label: mySpaceLabel,
      path: mySpacePath,
      icon: isSwapnilxi ? 'ShieldCheckIcon' : 'UserCircleIcon',
      tint: isSwapnilxi ? 'indigo' : 'pink',
    },
  ];

  // Apps grid inline submenu ('daily' | 'labs' | 'todo' | 'career' | null).
  const [openAppSubmenu, setOpenAppSubmenu] = useState<'daily' | 'labs' | 'todo' | 'career' | null>(null);
  const appGridRef = useRef<HTMLDivElement>(null);
  const appCols = useGridColumns(appGridRef);

  // Icon rail: which groups are expanded inline (sub-icons render directly under the main icon).
  const [railOpen, setRailOpen] = useState({ daily: false, labs: false, todo: false, career: false });
  const setRailGroup = (g: keyof typeof railOpen, open: boolean) => setRailOpen((cur) => ({ ...cur, [g]: open }));

  // Rail tooltip: fixed-position so the scrolling <nav> can't clip it.
  const [railTip, setRailTip] = useState<{ label: string; top: number } | null>(null);

  // Rail account menu (Settings, Install app, theme, hide, log out): closes on outside click, Escape and navigation.
  const [railMenuOpen, setRailMenuOpen] = useState(false);
  const startCall = () => {
    setRailTip(null);
    setRailMenuOpen(false);
    const assistant = assistantRef.current;
    if (!assistant) return;
    // Keep the microphone request in this tap's browser activation.
    if (isOpen) onClose();
    assistant.call();
  };
  useEffect(() => {
    if (!railMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest('[data-rail-menu], [data-rail-menu-trigger]')) return;
      setRailMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRailMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [railMenuOpen]);
  useEffect(() => setRailMenuOpen(false), [pathname, search]);
  const tip = (label: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setRailTip({ label, top: r.top + r.height / 2 });
    },
    onMouseLeave: () => setRailTip(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setRailTip({ label, top: r.top + r.height / 2 });
    },
    onBlur: () => setRailTip(null),
  });

  useEffect(() => {
    if (isDailySessionRoute) setRailGroup('daily', true);
    if (isLabRoute) setRailGroup('labs', true);
    if (isAiTodoRoute) setRailGroup('todo', true);
    if (isCareerRoute) setRailGroup('career', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDailySessionRoute, isLabRoute, isAiTodoRoute, isCareerRoute]);

  useEffect(() => {
    if (isDailySessionRoute) setOpenAppSubmenu('daily');
    else if (isLabRoute) setOpenAppSubmenu('labs');
    else if (isAiTodoRoute) setOpenAppSubmenu('todo');
    else if (isCareerRoute) setOpenAppSubmenu('career');
  }, [isDailySessionRoute, isLabRoute, isAiTodoRoute, isCareerRoute]);

  const isDailySessionTabActive = (path: string) => {
    const currentTab = new URLSearchParams(search).get('tab') || 'session';
    const targetTab = new URLSearchParams(path.split('?')[1] || '').get('tab') || 'session';
    return (
      (pathname === '/daily-session' ||
        pathname === '/progress-dashboard' ||
        pathname === '/question-bank') &&
      currentTab === targetTab
    );
  };

  const isCareerLinkActive = (path: string) => {
    const currentTab = new URLSearchParams(search).get('tab') || 'resumes';
    const targetTab = new URLSearchParams(path.split('?')[1] || '').get('tab');
    if (targetTab) {
      return (pathname === '/career' || pathname.startsWith('/career/')) && currentTab === targetTab;
    }
    return pathname === path;
  };

  const isAiTodoTabActive = (path: string) => {
    if (pathname !== '/ai-todo') return false;
    const currentTab = new URLSearchParams(search).get('tab') || 'quick';
    const targetTab = new URLSearchParams(path.split('?')[1] || '').get('tab') || 'quick';
    return currentTab === targetTab;
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[data-modal-root][data-state="open"]')) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const releaseScroll = lockScroll();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      releaseScroll();
    };
  }, [isOpen, onClose]);

  const isActivePath = (path: string) =>
    path === '/swipe-learn'
      ? pathname === '/swipe-learn' || pathname === '/swipelearn'
      : pathname === path;

  const drawerRowClass = (active: boolean) => `drawer-row ${active ? 'drawer-row-active' : ''}`;

  /** Icon rail item: a 48px platter (hover / current) around the tile. `sub` = a 40px platter inside an open group. */
  const railItemClass = (active: boolean, sub = false) =>
    `rail-item ${sub ? 'rail-item-sub' : ''} ${active ? 'rail-item-active' : ''}`;

  /** A single rail destination: its tile, the current-page marker on the rail edge, and an optional corner dot. */
  const renderRailLink = (href: string, icon: string, tint: Tint, label: string, active: boolean, tipLabel = label, dot?: string) => (
    <Link
      href={href}
      className={railItemClass(active)}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      {...tip(tipLabel)}
    >
      <NavTile icon={icon} tint={tint} size="rail" />
      {dot && <span aria-hidden="true" className={`rail-dot ${dot}`} />}
      {active && <span aria-hidden="true" className="rail-indicator" />}
    </Link>
  );

  /** A rail destination drawn as a flat outlined glyph (the quiet round style of the theme, log out and hide buttons), not a tile. */
  const renderRailQuietLink = (href: string, icon: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={`rail-item rail-item-quiet ${active ? 'rail-item-active' : ''}`}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      {...tip(label)}
    >
      <Icon name={icon} size={20} variant="outline" />
      {active && <span aria-hidden="true" className="rail-indicator" />}
    </Link>
  );

  /** A rail group: main tile (navigates + expands) with a chevron badge; sub-tiles sit directly below and push the rest down. */
  const renderRailGroup = (
    id: keyof typeof railOpen,
    href: string,
    icon: string,
    tint: Tint,
    label: string,
    links: SidebarLink[],
    groupActive: boolean,
    isLinkActive: (path: string) => boolean,
    dividerBefore: string[] = []
  ) => {
    const open = railOpen[id];
    return (
      <div className="relative flex w-full flex-col items-center gap-1">
        <div className="relative h-[48px] w-[48px]">
          <Link
            href={href}
            onClick={() => setRailGroup(id, true)}
            className={railItemClass(groupActive)}
            aria-label={label}
            {...tip(label)}
          >
            <NavTile icon={icon} tint={tint} size="rail" />
            {groupActive && <span aria-hidden="true" className="rail-indicator" />}
          </Link>
          <button
            type="button"
            onClick={() => setRailGroup(id, !open)}
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${label} sub-menu`}
            className="rail-chevron"
          >
            <Icon name="ChevronDownIcon" size={11} variant="outline" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
        {open && (
          <div className="rail-subgroup">
            {links.map((link) => {
              const active = isLinkActive(link.path);
              return (
                <Fragment key={link.path}>
                  {dividerBefore.includes(link.path) && <span aria-hidden="true" className="rail-subgroup-divider" />}
                  <Link
                    href={link.path}
                    aria-label={link.label}
                    aria-current={active ? 'page' : undefined}
                    className={railItemClass(active, true)}
                    {...tip(link.label)}
                  >
                    <NavTile icon={link.icon} tint={link.tint} size="railSub" soft={!active} />
                  </Link>
                </Fragment>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {canCall && <SidebarAssistant key={user.id} ref={assistantRef} onNavigate={onClose} />}
      {/* ─────────────────────────────────────────────────────────────
          1. ICON-ONLY DOCKED SIDEBAR RAIL (VISIBLE WHEN mode === 'icon-only')
          ───────────────────────────────────────────────────────────── */}
      {mode === 'icon-only' && (
        <aside
          aria-label="Workspace navigation"
          className="app-rail fixed top-0 bottom-0 z-[110] w-[60px] border-r hidden md:flex flex-col justify-between items-center transition-transform duration-200"
        >
          {/* Top header: 60px height to perfectly match app-header height end-to-end */}
          <div className="flex items-center justify-center w-full h-[60px] border-b border-[color:var(--color-separator)] flex-shrink-0">
            <button
              type="button"
              onClick={() => setMode('expanded')}
              className="rail-item rail-item-quiet"
              aria-label="Expand full sidebar"
              {...tip('Expand sidebar')}
            >
              <Icon name="ChevronRightIcon" size={20} variant="outline" />
            </button>
          </div>

          {/* Middle navigation items */}
          <nav className="flex-1 w-full overflow-y-auto overscroll-contain scrollbar-none flex flex-col items-center gap-1 pt-2 pb-[4rem] min-h-0">
            {renderRailLink('/journey', 'MapIcon', 'indigo', 'My Journey', pathname === '/journey')}

            {renderRailGroup('daily', '/daily-session', 'AcademicCapIcon', 'blue', 'Daily Session', dailySessionLinks, isDailySessionRoute, isDailySessionTabActive)}

            {renderRailLink('/swipe-learn', 'Square3Stack3DIcon', 'pink', 'SwipeLearn', isActivePath('/swipe-learn'), 'SwipeLearn · Feed', 'bg-primary')}

            {renderRailLink('/swipe-reader', 'DocumentTextIcon', 'red', 'Swipe Reader', isActivePath('/swipe-reader'), 'Swipe Reader · PDF and HTML', 'bg-emerald-500')}

            {renderRailGroup('labs', LABS_HOME.path, 'BeakerIcon', 'green', 'Labs', LAB_LINKS, isLabRoute, (path) => pathname === path, LAB_RAIL_DIVIDERS)}

            <span aria-hidden="true" className="my-1 h-px w-[24px] flex-shrink-0 bg-[color:var(--color-separator)]" />

            {renderRailGroup('todo', '/ai-todo', 'ClipboardDocumentCheckIcon', 'orange', 'Personalised To-Do', AI_TODO_LINKS, isAiTodoRoute, isAiTodoTabActive)}

            {renderRailLink('/ai-lms', 'SparklesIcon', 'purple', 'AI LMS', pathname === '/ai-lms' || pathname.startsWith('/ai-lms/'))}
            {renderRailLink(
              '/study-groups',
              'UserGroupIcon',
              'teal',
              'Study Groups',
              isActivePath('/study-groups') || isActivePath('/dsa-lab/study-groups')
            )}

            {renderRailLink('/linkedin-post-generator', 'PencilSquareIcon', 'cyan', 'LinkedIn Post Generator', isActivePath('/linkedin-post-generator'))}

            {renderRailGroup('career', '/career', 'BriefcaseIcon', 'brown', 'Career Studio', CAREER_LINKS, isCareerRoute, isCareerLinkActive)}

            {renderRailLink('/verify', 'CheckBadgeIcon', 'teal', 'Certificate Verify', pathname === '/verify' || pathname.startsWith('/verify/'))}
            {renderRailLink('/video-generator', 'VideoCameraIcon', 'indigo', 'Video Generator (Framecraft)', isActivePath('/video-generator'), 'Video Generator · Framecraft', 'bg-primary')}

            {canCall && (
              <button type="button" className={railItemClass(false)} aria-label="Call Hammy" aria-haspopup="dialog" onClick={startCall} {...tip('Call Hammy')}>
                <NavTile tint="orange" size="rail" soft><HammyAvatar size={34} /></NavTile>
              </button>
            )}
            {isAdmin && renderRailLink('/admin', 'ShieldCheckIcon', 'gray', 'Admin Portal', isActivePath('/admin'))}
          </nav>

          {/* Bottom: one account button; Install app, Settings, theme, hide and log out live in its menu. */}
          <div className="flex flex-col items-center w-full py-2 border-t border-[color:var(--color-separator)] flex-shrink-0">
            <button
              type="button"
              onClick={() => {
                setRailTip(null);
                setRailMenuOpen((o) => !o);
              }}
              className={`rail-item rail-item-quiet ${railMenuOpen || pathname === '/config' ? 'rail-item-active' : ''}`}
              aria-label="Account and settings"
              aria-haspopup="menu"
              aria-expanded={railMenuOpen}
              data-rail-menu-trigger
              {...(railMenuOpen ? {} : tip('Account and settings'))}
            >
              {isGuest ? (
                <Icon name="UserCircleIcon" size={22} variant="outline" />
              ) : (
                <span className="rail-avatar" aria-hidden="true">
                  {initialsFor(user?.display_name || user?.email)}
                </span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Rail account menu - fixed, beside the account button */}
      {mode === 'icon-only' && railMenuOpen && (
        <div
          role="menu"
          aria-label="Account and settings"
          data-rail-menu
          className="rail-menu fixed bottom-[8px] left-[68px] z-[360] hidden w-[232px] flex-col p-1 md:flex animate-in fade-in-0 duration-100"
        >
          {!isGuest && (
            <div className="px-2.5 pb-1.5 pt-1">
              <div className="truncate text-[13px] font-semibold text-foreground">{user?.display_name || 'Your account'}</div>
              {user?.email && <div className="truncate text-[12px] text-muted-foreground">{user.email}</div>}
            </div>
          )}
          {!isGuest && <span aria-hidden="true" className="rail-menu-sep" />}
          <Link href="/config" role="menuitem" className="rail-menu-item" onClick={() => setRailMenuOpen(false)}>
            <Icon name="Cog6ToothIcon" size={18} variant="outline" />
            Settings
          </Link>
          {!isNativeApp && (
            <Link href="/config?section=install" role="menuitem" className="rail-menu-item" onClick={() => setRailMenuOpen(false)}>
              <Icon name="ArrowDownTrayIcon" size={18} variant="outline" />
              Install app
            </Link>
          )}
          <button type="button" role="menuitem" className="rail-menu-item" onClick={onToggleTheme}>
            <ThemeToggleIcon theme={theme} size={18} variant="outline" />
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <button
            type="button"
            role="menuitem"
            className="rail-menu-item"
            onClick={() => {
              setRailMenuOpen(false);
              setMode('hidden');
            }}
          >
            <Icon name="EyeSlashIcon" size={18} variant="outline" />
            Hide sidebar
          </button>
          <span aria-hidden="true" className="rail-menu-sep" />
          {isGuest ? (
            <button
              type="button"
              role="menuitem"
              className="rail-menu-item"
              onClick={() => {
                setRailMenuOpen(false);
                openLoginModal();
              }}
            >
              <Icon name="UserCircleIcon" size={18} variant="outline" />
              Log in
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="rail-menu-item rail-menu-item-danger"
              onClick={() => {
                setRailMenuOpen(false);
                logout();
              }}
            >
              <Icon name="ArrowRightOnRectangleIcon" size={18} variant="outline" />
              Log out
            </button>
          )}
        </div>
      )}

      {/* Rail Tooltip - Rendered outside aside */}
      {mode === 'icon-only' && railTip && (
        <div
          role="tooltip"
          style={{ top: railTip.top }}
          className="rail-tooltip pointer-events-none fixed left-[68px] z-[360] -translate-y-1/2 whitespace-nowrap px-2.5 py-1 text-[13px] font-medium text-popover-foreground animate-in fade-in-0 duration-100"
        >
          {railTip.label}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          2. MENU (isOpen === true). md and up: a drawer from the left. Phones: a bottom sheet opened from the tab bar's
          More tab (or the header avatar), laid out like an iOS grouped list. Same links and groups at every size.
          ───────────────────────────────────────────────────────────── */}
      <div
        className={`app-drawer-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="app-drawer"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden={!isOpen && mode !== 'expanded'}
        aria-label="Menu"
      >
        <div className="app-drawer-grabber md:hidden" aria-hidden="true">
          <span />
        </div>

        {/* Top Header */}
        <div className="app-drawer-head">
          <div className="flex items-center gap-2.5">
            <BrandMark size={26} />
            <span className="font-heading text-[17px] font-semibold tracking-[-0.02em] text-foreground">Lab-Ninja</span>
          </div>
          <div className="flex items-center gap-1.5">
            {/* The icon rail exists from md up only, so its controls do too. */}
            <button
              type="button"
              onClick={() => {
                setMode('icon-only');
                onClose();
              }}
              className="theme-toggle hidden md:inline-flex"
              aria-label="Collapse to icon rail"
              title="Collapse to icon rail"
            >
              <Icon name="ChevronLeftIcon" size={18} variant="outline" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('hidden');
                onClose();
              }}
              className="theme-toggle hidden md:inline-flex hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
              aria-label="Hide sidebar"
              title="Hide sidebar completely"
            >
              <Icon name="XMarkIcon" size={18} variant="outline" />
            </button>
            <button type="button" onClick={onClose} className="sheet-done md:hidden">
              Done
            </button>
          </div>
        </div>

        {/* Drawer Links Navigation */}
        <nav className="app-drawer-nav scrollbar-clean">
          {/* Phones: concise account row with Settings right beside the user name. */}
          <section className="drawer-group md:hidden" aria-label="Account">
            {isGuest ? (
              <div className="drawer-row drawer-row-tall">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openLoginModal();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="drawer-avatar" aria-hidden="true">
                    <Icon name="UserIcon" size={20} variant="solid" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold text-foreground">Log in</span>
                    <span className="block text-[13px] text-muted-foreground">Browsing as guest</span>
                  </span>
                </button>
                <Link
                  href="/config"
                  onClick={onClose}
                  aria-label="Settings"
                  title="Settings"
                  className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-border transition-colors ${
                    pathname === '/config'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-fill text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon name="Cog6ToothIcon" size={18} variant="outline" />
                </Link>
              </div>
            ) : (
              <div className="drawer-row drawer-row-tall">
                <span className="drawer-avatar" aria-hidden="true">
                  {initialsFor(user?.display_name || user?.email)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold text-foreground">
                    {user?.display_name || 'Your account'}
                  </span>
                  {user?.email && (
                    <span className="block truncate text-[13px] text-muted-foreground">{user.email}</span>
                  )}
                </span>
                <Link
                  href="/config"
                  onClick={onClose}
                  aria-label="Settings"
                  title="Settings"
                  className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-border transition-colors ${
                    pathname === '/config'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-fill text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon name="Cog6ToothIcon" size={18} variant="outline" />
                </Link>
              </div>
            )}
          </section>

          {(canCall || isAdmin) && (
            <section className="drawer-group" aria-label="Workspace tools">
              {canCall && (
                <button type="button" className={drawerRowClass(false)} aria-haspopup="dialog" onClick={startCall}>
                  <NavTile tint="orange" soft><HammyAvatar size={31} /></NavTile>
                  <span className="flex-1">Call Hammy</span>
                  <Icon name="PhoneIcon" size={17} className="text-muted-foreground" />
                </button>
              )}
              {isAdmin && (
                <Link
                  href="/admin"
                  onClick={onClose}
                  aria-current={isActivePath('/admin') ? 'page' : undefined}
                  className={drawerRowClass(isActivePath('/admin'))}
                >
                  <NavTile icon="ShieldCheckIcon" tint="gray" />
                  <span>Admin Portal</span>
                </Link>
              )}
            </section>
          )}

          <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">Apps</p>

          <section className="drawer-group p-1.5" aria-label="Apps">
            {(() => {
              const apps: Array<{
                label: string;
                path: string;
                icon: string;
                tint: Tint;
                active: boolean;
                submenu?: 'daily' | 'labs' | 'todo' | 'career';
              }> = [
                { label: 'My Journey', path: '/journey', icon: 'MapIcon', tint: 'indigo', active: pathname === '/journey' },
                { label: 'Daily Session', path: '/daily-session', icon: 'AcademicCapIcon', tint: 'blue', active: isDailySessionRoute, submenu: 'daily' },
                { label: 'Labs', path: '/labs', icon: 'BeakerIcon', tint: 'green', active: isLabRoute, submenu: 'labs' },
                { label: 'To-Do', path: '/ai-todo', icon: 'ClipboardDocumentCheckIcon', tint: 'orange', active: isAiTodoRoute, submenu: 'todo' },
                { label: 'SwipeLearn', path: '/swipe-learn', icon: 'Square3Stack3DIcon', tint: 'pink', active: isActivePath('/swipe-learn') },
                { label: 'Swipe Reader', path: '/swipe-reader', icon: 'DocumentTextIcon', tint: 'red', active: isActivePath('/swipe-reader') },
                { label: 'AI LMS', path: '/ai-lms', icon: 'SparklesIcon', tint: 'purple', active: isActivePath('/ai-lms') },
                {
                  label: 'Study Groups',
                  path: '/study-groups',
                  icon: 'UserGroupIcon',
                  tint: 'teal',
                  active: isActivePath('/study-groups') || isActivePath('/dsa-lab/study-groups'),
                },
                { label: 'LinkedIn', path: '/linkedin-post-generator', icon: 'PencilSquareIcon', tint: 'cyan', active: isActivePath('/linkedin-post-generator') },
                { label: 'Career Studio', path: '/career', icon: 'BriefcaseIcon', tint: 'brown', active: isCareerRoute, submenu: 'career' },
                { label: 'Verify', path: '/verify', icon: 'CheckBadgeIcon', tint: 'teal', active: pathname === '/verify' || pathname.startsWith('/verify/') },
                { label: 'Video Gen', path: '/video-generator', icon: 'VideoCameraIcon', tint: 'indigo', active: isActivePath('/video-generator') },
              ];

              const submenus: Record<
                'daily' | 'labs' | 'todo' | 'career',
                { title: string; href: string; links: SidebarLink[]; isLinkActive: (path: string) => boolean }
              > = {
                daily: {
                  title: 'Daily Session',
                  href: '/daily-session',
                  links: dailySessionLinks,
                  isLinkActive: isDailySessionTabActive,
                },
                labs: {
                  title: 'Labs',
                  href: LABS_HOME.path,
                  links: LAB_LINKS,
                  isLinkActive: (path) => pathname === path,
                },
                todo: {
                  title: 'Personalised To-do',
                  href: '/ai-todo',
                  links: AI_TODO_LINKS,
                  isLinkActive: isAiTodoTabActive,
                },
                career: {
                  title: 'Career Studio',
                  href: '/career',
                  links: CAREER_LINKS,
                  isLinkActive: isCareerLinkActive,
                },
              };

              // Grid rows of three; a submenu opens as its own full-width row right after the row of its app.
              const COLS = appCols;
              const rows: (typeof apps)[] = [];
              for (let i = 0; i < apps.length; i += COLS) rows.push(apps.slice(i, i + COLS));
              const openIndex = openAppSubmenu ? apps.findIndex((a) => a.submenu === openAppSubmenu) : -1;
              const openRow = openIndex >= 0 ? Math.floor(openIndex / COLS) : -1;
              const openCol = openIndex >= 0 ? openIndex % COLS : 0;

              const renderSubmenu = (key: string) => {
                const sub = submenus[key as keyof typeof submenus];
                return (
                  <>
                    <div className="mb-1.5 flex items-center justify-between gap-2 pl-1.5">
                      <Link href={sub.href} onClick={onClose} className="app-sub-title">
                        {sub.title}
                        <Icon name="ArrowUpRightIcon" size={12} variant="outline" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setOpenAppSubmenu(null)}
                        aria-label={`Close ${sub.title} menu`}
                        className="app-sub-close"
                      >
                        <Icon name="XMarkIcon" size={16} variant="outline" />
                      </button>
                    </div>
                    <SubmenuGrid label={`${sub.title} menu`}>
                      {sub.links.map((link) => {
                        const subActive = sub.isLinkActive(link.path);
                        return (
                          <Link
                            key={link.path}
                            href={link.path}
                            onClick={onClose}
                            aria-current={subActive ? 'page' : undefined}
                            data-active={subActive}
                            className="app-subtile"
                          >
                            <NavTile icon={link.icon} tint={link.tint} size="sm" soft={!subActive} />
                            <span className="app-tile-label">{link.label}</span>
                          </Link>
                        );
                      })}
                    </SubmenuGrid>
                  </>
                );
              };

              return (
                <div
                  ref={appGridRef}
                  className="app-grid"
                  style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}
                >
                  {rows.map((row, r) => (
                    <Fragment key={r}>
                      {row.map((app) => {
                        if (app.submenu) {
                          const expanded = openAppSubmenu === app.submenu;
                          return (
                            <button
                              key={app.path}
                              type="button"
                              aria-expanded={expanded}
                              aria-haspopup="menu"
                              data-active={app.active}
                              onClick={() => setOpenAppSubmenu((cur) => (cur === app.submenu ? null : app.submenu!))}
                              className="app-tile"
                            >
                              <NavTile icon={app.icon} tint={app.tint} size="rail" />
                              <span className="app-tile-label">{app.label}</span>
                              <span className="app-tile-chevron" aria-hidden="true">
                                <Icon name="ChevronDownIcon" size={10} variant="outline" />
                              </span>
                            </button>
                          );
                        }
                        return (
                          <Link
                            key={app.path}
                            href={app.path}
                            onClick={onClose}
                            aria-current={app.active ? 'page' : undefined}
                            data-active={app.active}
                            className="app-tile"
                          >
                            <NavTile icon={app.icon} tint={app.tint} size="rail" />
                            <span className="app-tile-label">{app.label}</span>
                          </Link>
                        );
                      })}
                      {row.some((a) => a.submenu) && (
                        <AppSubmenuRow
                          openKey={r === openRow ? openAppSubmenu : null}
                          col={r === openRow ? openCol : 0}
                          cols={COLS}
                          render={renderSubmenu}
                        />
                      )}
                    </Fragment>
                  ))}
                </div>
              );
            })()}
          </section>

          {LEARNING_NAV.map(({ label, links }) => (
            <section key={label} className="drawer-group" aria-label={label}>
              <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">{label}</p>
              {links.map((link) => {
                const [path, query = ''] = link.path.split('?');
                const target = new URLSearchParams(query);
                const active =
                  pathname === path &&
                  (path === '/journey'
                    ? (locationParams.get('tab') ?? '') === (target.get('tab') ?? '') &&
                      (locationParams.get('mode') ?? '') === (target.get('mode') ?? '')
                    : [...target.entries()].every(([key, value]) => locationParams.get(key) === value));
                return (
                  <Link
                    key={link.path}
                    href={link.path}
                    onClick={onClose}
                    aria-current={active ? 'page' : undefined}
                    className={drawerRowClass(active)}
                  >
                    <NavTile icon={link.icon} tint={link.tint} soft={!active} />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </section>
          ))}

          {/* Phones: Install app, Appearance & Accent colour live below the apps. */}
          <section className="drawer-group md:hidden" aria-label="Preferences">
            {!isNativeApp && (
              <Link
                href="/config?section=install"
                onClick={onClose}
                className={drawerRowClass(false)}
              >
                <NavTile icon="ArrowDownTrayIcon" tint="blue" />
                <span className="min-w-0 flex-1 truncate">Install app</span>
                <Icon name="ChevronRightIcon" size={16} className="drawer-chevron" />
              </Link>
            )}
            <div className="drawer-row">
              <NavTile tint="indigo">
                <ThemeToggleIcon theme={theme} size={19} variant="solid" />
              </NavTile>
              <span className="min-w-0 flex-1 truncate">Appearance</span>
              <div className="ios-segmented" role="radiogroup" aria-label="Appearance">
                {(['light', 'dark'] as const).map((option) => {
                  const selected = (theme ?? 'light') === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        if (!selected) onToggleTheme();
                      }}
                      className={`ios-segment ${selected ? 'ios-segment-active' : ''}`}
                    >
                      {option === 'light' ? 'Light' : 'Dark'}
                    </button>
                  );
                })}
              </div>
            </div>
            <Link href="/config#appearance" onClick={onClose} className="drawer-row">
              <NavTile icon="SwatchIcon" tint="pink" />
              <span className="min-w-0 flex-1 truncate">Accent colour</span>
              <span aria-hidden="true" className="h-[1.375rem] w-[1.375rem] flex-shrink-0 rounded-full bg-primary shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]" />
              <Icon name="ChevronRightIcon" size={16} className="drawer-chevron" />
            </Link>
          </section>

          {/* Phones: Log out sits on its own at the end, away from everyday rows. */}
          {!isGuest && (
            <section className="drawer-group md:hidden" aria-label="Session">
              <button
                type="button"
                onClick={() => {
                  logout();
                  onClose();
                }}
                className="drawer-row drawer-row-destructive"
              >
                <span className="min-w-0 flex-1 truncate text-center">Log out</span>
              </button>
            </section>
          )}
        </nav>

        {/* Drawer Footer (md and up; phones have the account card and Log out above) */}
        <div className="app-drawer-foot">
          {isGuest ? (
            <button type="button" onClick={() => { onClose(); openLoginModal(); }} className="app-nav-link flex-1">
              <Icon name="UserCircleIcon" size={18} variant="outline" />
              <span>Log in</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                logout();
                onClose();
              }}
              className="app-nav-link flex-1"
              title={user?.email}
            >
              <Icon name="ArrowRightOnRectangleIcon" size={18} variant="outline" />
              <span className="truncate">Log out</span>
            </button>
          )}
          {!isNativeApp && (
            <Link
              href="/config?section=install"
              onClick={onClose}
              className="theme-toggle"
              aria-label="Install app"
              title="Install app"
            >
              <Icon name="ArrowDownTrayIcon" size={18} variant="outline" />
            </Link>
          )}
          <Link
            href="/config"
            onClick={onClose}
            className="theme-toggle"
            aria-label="Settings"
            title="Settings"
          >
            <Icon name="Cog6ToothIcon" size={18} variant="outline" />
          </Link>
          <button
            type="button"
            onClick={onToggleTheme}
            className="theme-toggle"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            <ThemeToggleIcon theme={theme} size={18} variant="outline" />
          </button>
          <button
            type="button"
            onClick={() => {
              const nextMode = mode === 'icon-only' ? 'hidden' : 'icon-only';
              setMode(nextMode);
              if (nextMode === 'hidden') onClose();
            }}
            className="theme-toggle"
            aria-label={mode === 'icon-only' ? 'Hide sidebar completely' : 'Dock sidebar as icon rail'}
            title={mode === 'icon-only' ? 'Hide sidebar completely' : 'Dock sidebar as icon rail'}
          >
            <Icon name={mode === 'icon-only' ? 'EyeSlashIcon' : 'Bars3BottomLeftIcon'} size={18} variant="outline" />
          </button>
        </div>
      </aside>
    </>
  );
}
