'use client';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HANDOFF_MS, HOLD_MS, SPRING, isMotionReduced, hapticTick } from '@/lib/ui/motion';

/** Keep a shaped skeleton visibly behind the incoming content for the full handoff. */
export function SkeletonHandoff({ loading, skeleton, children, className = '' }: {
  loading: boolean; skeleton: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  const [linger, setLinger] = useState(loading);
  useEffect(() => {
    if (loading) { setLinger(true); return; }
    if (!linger) return;
    const timer = window.setTimeout(() => setLinger(false), isMotionReduced() ? 0 : HANDOFF_MS);
    return () => window.clearTimeout(timer);
  }, [loading, linger]);
  return (
    <div className={`motion-handoff ${className}`} aria-busy={loading}>
      {!loading && <div className={linger ? 'motion-handoff-in' : undefined}>{children}</div>}
      {(loading || linger) && (
        <div aria-hidden="true" className={loading ? undefined : 'motion-handoff-out'}>{skeleton}</div>
      )}
      {loading && <span role="status" className="sr-only">Loading…</span>}
    </div>
  );
}
export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`motion-skeleton ${className}`} />;
}

/** The icon does not change size; a clipped duplicate rises from the bottom. */
export function LiquidReaction({ active, kind = 'heart', size = 20 }: {
  active: boolean; kind?: 'heart' | 'bookmark'; size?: number;
}) {
  const path = kind === 'heart'
    ? 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z'
    : 'M6 4h12a1 1 0 0 1 1 1v16l-7-5-7 5V5a1 1 0 0 1 1-1Z';
  return <span className="motion-reaction" data-active={active} aria-hidden="true" style={{ width: size, height: size }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={path}/></svg>
    <svg className="motion-reaction-fill" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={path}/></svg>
  </span>;
}

function RollingDigit({ char }: { char: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(char);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = char;
    if (before === char || !/\d/.test(before) || !/\d/.test(char) || isMotionReduced()) return;
    const animation = ref.current?.animate?.([
      { transform: `translateY(${Number(char) > Number(before) ? 100 : -100}%)`, opacity: 0 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: 280, easing: SPRING });
    return () => animation?.cancel();
  }, [char]);
  return <span className="motion-digit-window"><span ref={ref}>{char}</span></span>;
}
export function RollingNumber({ value }: { value: number | string }) {
  const text = String(value);
  if (!/^[\d.,+−%\-\s]+$/.test(text)) return <>{text}</>;
  return <span className="motion-number"><span className="sr-only">{text}</span>
    <span aria-hidden="true">{Array.from(text).map((char, i) => /\d/.test(char)
      ? <RollingDigit key={text.length - i} char={char} />
      : <span key={text.length - i}>{char}</span>)}</span>
  </span>;
}

export function MotionCheck({ size = 16 }: { size?: number }) {
  return <svg aria-hidden="true" className="motion-check" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path pathLength="1" d="m5 12 4 4L19 6" />
  </svg>;
}

/** Pointer/keyboard hold; cancel on release, leaving bounds, blur or pointer cancellation. */
export function HoldConfirmButton({ children, onConfirm, className = '', disabled = false }: {
  children: React.ReactNode; onConfirm: () => void; className?: string; disabled?: boolean;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const keyHeld = useRef(false);
  const completed = useRef(false);
  const callback = useRef(onConfirm);
  callback.current = onConfirm;
  function cancel() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null; pointer.current = null; keyHeld.current = false; setHolding(false);
  }
  function start() {
    if (disabled || completed.current || timer.current !== null) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null; completed.current = true; setHolding(false); hapticTick(); callback.current();
    }, HOLD_MS);
  }
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  useEffect(() => { if (disabled) cancel(); }, [disabled]);
  useEffect(() => {
    const stop = () => cancel();
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => { window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, []);
  return <button type="button" disabled={disabled} className={`motion-hold ${className}`} data-holding={holding}
    onPointerDown={(e) => {
      if (e.button !== 0 || !e.isPrimary || timer.current !== null) return;
      pointer.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); start();
    }}
    onPointerMove={(e) => {
      if (pointer.current !== e.pointerId) return;
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cancel();
    }}
    onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onBlur={cancel}
    onContextMenu={(e) => e.preventDefault()}
    onKeyDown={(e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat && !keyHeld.current) { keyHeld.current = true; start(); }
    }}
    onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); cancel(); } }}
    onClick={(e) => {
      // Assistive tech may dispatch a synthetic click without physical press events; the
      // surrounding alert dialog is already an explicit confirmation step.
      if (e.detail === 0 && !completed.current && !keyHeld.current) { completed.current = true; callback.current(); }
    }}>
    <span className="motion-hold-fill" aria-hidden="true" />
    <span className="motion-hold-label">{holding ? 'Keep holding…' : <>Hold to {children}</>}</span>
  </button>;
}

/** Controlled button feedback: only show success after the caller confirms the write. */
export function ActionFeedback({ state, idle, pending = 'Working…', success = 'Done' }: {
  state: 'idle' | 'pending' | 'success'; idle: React.ReactNode; pending?: React.ReactNode; success?: React.ReactNode;
}) {
  if (state === 'pending') return <><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />{pending}</>;
  if (state === 'success') return <><MotionCheck />{success}</>;
  return <>{idle}</>;
}
