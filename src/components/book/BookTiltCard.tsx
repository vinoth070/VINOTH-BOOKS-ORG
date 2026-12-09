import React, { useCallback, useEffect, useRef } from 'react';

interface BookTiltCardProps {
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel: string;
  className?: string;
  children: React.ReactNode;
}

const MAX_TILT_DEG = 5.5;

/**
 * Lightweight GPU-only 3D hover tilt wrapper for storefront book covers.
 * Automatically stays inert on touch devices and when prefers-reduced-motion is enabled.
 */
export function BookTiltCard({
  onClick,
  ariaLabel,
  className = '',
  children,
}: BookTiltCardProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const canTiltRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      canTiltRef.current = false;
      return;
    }
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const evaluate = () => {
      canTiltRef.current = finePointer.matches && !reducedMotion.matches;
    };
    evaluate();
    finePointer.addEventListener?.('change', evaluate);
    reducedMotion.addEventListener?.('change', evaluate);
    return () => {
      finePointer.removeEventListener?.('change', evaluate);
      reducedMotion.removeEventListener?.('change', evaluate);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (!canTiltRef.current || event.pointerType === 'touch') return;
    const el = buttonRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

    const rotateY = (px - 0.5) * 2 * MAX_TILT_DEG;
    const rotateX = (0.5 - py) * 2 * MAX_TILT_DEG;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      if (!buttonRef.current) return;
      buttonRef.current.style.transition = 'transform 110ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease';
      buttonRef.current.style.transform = `perspective(920px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-4px) scale3d(1.012, 1.012, 1.012)`;

      if (sheenRef.current) {
        sheenRef.current.style.opacity = '1';
        sheenRef.current.style.background = `radial-gradient(circle 220px at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(255, 248, 232, 0.16), transparent 68%)`;
      }
    });
  }, []);

  const resetTilt = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (buttonRef.current) {
      buttonRef.current.style.transition = 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 260ms ease';
      buttonRef.current.style.transform = 'perspective(920px) rotateX(0deg) rotateY(0deg) translateY(0px) scale3d(1, 1, 1)';
    }
    if (sheenRef.current) {
      sheenRef.current.style.opacity = '0';
    }
  }, []);

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onBlur={resetTilt}
      data-cursor="open-book"
      className={`relative aspect-[3/4] w-full overflow-hidden bg-[var(--surface-2)] shadow-[var(--shadow-sm)] will-change-transform hover:shadow-[var(--shadow-md)] ${className}`}
    >
      {children}
      <div
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
      />
    </button>
  );
}
