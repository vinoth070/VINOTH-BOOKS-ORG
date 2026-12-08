import { useEffect, useRef, useState } from 'react';

export function CustomCursor({ enabled = true }: { enabled?: boolean }) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'default' | 'spine' | 'open-book' | 'button'>('default');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const isFine = window.matchMedia('(pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFine || reduced) return;

    document.documentElement.classList.add('custom-cursor-active');

    const state = {
      mouseX: window.innerWidth / 2,
      mouseY: window.innerHeight / 2,
      cursorX: window.innerWidth / 2,
      cursorY: window.innerHeight / 2,
    };

    const onMove = (e: PointerEvent) => {
      state.mouseX = e.clientX;
      state.mouseY = e.clientY;
      setVisible(true);

      const target = e.target as HTMLElement | null;
      const cursorEl = target?.closest('[data-cursor]') as HTMLElement | null;
      const attr = cursorEl?.getAttribute('data-cursor');
      if (attr === 'open-book') {
        setMode('open-book');
      } else if (attr === 'spine') {
        setMode('spine');
      } else if (
        attr === 'button' ||
        target?.closest('button, a, input, select, textarea, [role="button"]')
      ) {
        setMode('button');
      } else {
        setMode('default');
      }
    };

    const onLeave = () => setVisible(false);

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    let rafId = 0;
    let prev = performance.now();

    const loop = (now: number) => {
      if (!document.hidden) {
        const dt = Math.min((now - prev) / 1000, 0.05);
        prev = now;
        const ease = 1 - Math.exp(-16 * dt);
        state.cursorX += (state.mouseX - state.cursorX) * ease;
        state.cursorY += (state.mouseY - state.cursorY) * ease;

        if (ringRef.current) {
          ringRef.current.style.transform = `translate3d(${state.cursorX}px, ${state.cursorY}px, 0) translate(-50%, -50%)`;
        }
        if (dotRef.current) {
          dotRef.current.style.transform = `translate3d(${state.mouseX}px, ${state.mouseY}px, 0) translate(-50%, -50%)`;
        }
      } else {
        prev = now;
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      document.documentElement.classList.remove('custom-cursor-active');
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [enabled]);

  if (!enabled) return null;

  const ringClass =
    mode === 'open-book'
      ? 'h-24 w-24 border-[var(--accent)] bg-[var(--accent)] text-[#FFFCF6]'
      : mode === 'spine'
        ? 'h-7 w-7 border-[var(--text)] bg-transparent'
        : mode === 'button'
          ? 'h-8 w-8 border-[var(--accent)] bg-[var(--accent-soft)]'
          : 'h-11 w-11 border-[var(--border-strong)] bg-transparent';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[120] hidden transition-opacity duration-200 md:block ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        ref={ringRef}
        className={`fixed top-0 left-0 flex items-center justify-center rounded-full border transition-[width,height,background-color,border-color] duration-200 ease-out will-change-transform ${ringClass}`}
      >
        {mode === 'open-book' && (
          <span className="px-2 text-center text-[10px] font-semibold tracking-[0.14em] leading-tight uppercase">
            Open Book
          </span>
        )}
      </div>
      <div
        ref={dotRef}
        className={`fixed top-0 left-0 h-1.5 w-1.5 rounded-full bg-[var(--accent)] transition-opacity duration-150 will-change-transform ${
          mode === 'open-book' ? 'opacity-0' : 'opacity-100'
        }`}
      />
    </div>
  );
}
