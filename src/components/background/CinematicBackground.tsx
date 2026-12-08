import { useEffect, useRef } from 'react';
import { useTheme } from '../../app/providers/ThemeProvider';

interface CinematicBackgroundProps {
  showParticles?: boolean;
  showFloatingMarks?: boolean;
  showGrid?: boolean;
  showPaperTexture?: boolean;
  ambientLightIntensity?: number;
  particleDensity?: 'low' | 'balanced' | 'rich';
  performanceMode?: boolean;
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  depth: number;
  kind: 'dust' | 'spark' | 'glyph';
  glyph?: string;
}

const EDITORIAL_GLYPHS = ['§', '¶', '✦', '◇', '†'];

export function CinematicBackground({
  showParticles = true,
  showFloatingMarks = true,
  showGrid = true,
  showPaperTexture = true,
  ambientLightIntensity = 1,
  particleDensity = 'balanced',
  performanceMode = false,
}: CinematicBackgroundProps) {
  const { theme } = useTheme();
  const lightRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const effectiveParticles = showParticles && !performanceMode;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || performanceMode) return;

    const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;

    const onPointerMove = (e: PointerEvent) => {
      if (!isFinePointer) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      pointer.targetX = nx * 28;
      pointer.targetY = ny * 20;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const canvas = canvasRef.current;
    const ctx = effectiveParticles && canvas ? canvas.getContext('2d') : null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const isCompact = width < 900;
    const densityMultiplier = particleDensity === 'low' ? 0.6 : particleDensity === 'rich' ? 1.45 : 1;
    const baseCount = isCompact ? 12 : 24;
    const count = Math.max(8, Math.min(42, Math.round(baseCount * densityMultiplier)));
    const particles: Particle[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    if (effectiveParticles) {
      for (let i = 0; i < count; i++) {
        const depth = 0.4 + Math.random() * 0.85;
        const isGlyph = showFloatingMarks && i < Math.min(6, Math.floor(count / 4));
        const isSpark = !isGlyph && i % 4 === 0;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: (isSpark ? 1.4 : 0.85 + Math.random() * 1.4) * depth,
          vx: (Math.random() - 0.5) * 6 * depth,
          vy: -(2.8 + Math.random() * 7.2) * depth,
          alpha: isGlyph ? 0.08 + Math.random() * 0.06 : isSpark ? 0.16 + Math.random() * 0.14 : 0.07 + Math.random() * 0.12,
          depth,
          kind: isGlyph ? 'glyph' : isSpark ? 'spark' : 'dust',
          glyph: isGlyph ? EDITORIAL_GLYPHS[i % EDITORIAL_GLYPHS.length] : undefined,
        });
      }
    }

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const frame = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const ease = 1 - Math.exp(-3.5 * dt);
      pointer.x += (pointer.targetX - pointer.x) * ease;
      pointer.y += (pointer.targetY - pointer.y) * ease;

      if (lightRef.current) {
        const driftX = Math.sin(elapsed * 0.18) * 18 + pointer.x;
        const driftY = Math.cos(elapsed * 0.14) * 14 + pointer.y;
        lightRef.current.style.transform = `translate3d(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px, 0)`;
      }

      if (ctx && canvas && effectiveParticles) {
        ctx.clearRect(0, 0, width, height);
        const fillBase = theme === 'dark' ? '237, 226, 212' : '82, 64, 52';
        const accentBase = theme === 'dark' ? '210, 72, 58' : '210, 55, 42';

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y < -18) {
            p.y = height + 18;
            p.x = Math.random() * width;
          }
          if (p.x < -18) p.x = width + 18;
          if (p.x > width + 18) p.x = -18;

          const px = p.x + pointer.x * p.depth * 0.45;
          const py = p.y + pointer.y * p.depth * 0.45;

          if (p.kind === 'glyph' && p.glyph) {
            ctx.font = `${Math.round(11 + p.depth * 5)}px "Newsreader", Georgia, serif`;
            ctx.fillStyle = `rgba(${fillBase}, ${p.alpha})`;
            ctx.fillText(p.glyph, px, py);
          } else {
            ctx.beginPath();
            ctx.arc(px, py, p.r, 0, Math.PI * 2);
            ctx.fillStyle =
              p.kind === 'spark'
                ? `rgba(${accentBase}, ${p.alpha})`
                : `rgba(${fillBase}, ${p.alpha})`;
            ctx.fill();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resize);
    };
  }, [effectiveParticles, showFloatingMarks, particleDensity, performanceMode, theme]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Layer 1: Theme-aware editorial base gradient */}
      <div className="ambient-base-gradient" />

      {/* Layer 2: Drifting Mouse-Responsive Ambient Light Field */}
      <div
        ref={lightRef}
        className="ambient-light"
        style={{ opacity: Math.min(1.5, Math.max(0.2, ambientLightIntensity)) }}
      />

      {/* Layer 3: Subtle Editorial Architectural Grid & Registration Marks */}
      {showGrid && <div className="editorial-grid-bg" />}
      {showFloatingMarks && (
        <>
          <div className="fixed inset-x-8 top-24 hidden justify-between opacity-25 lg:flex">
            <span className="h-3.5 w-3.5 border-t border-l border-[var(--border-strong)]" />
            <span className="h-3.5 w-3.5 border-t border-r border-[var(--border-strong)]" />
          </div>
          <div className="fixed inset-x-8 bottom-8 hidden justify-between opacity-25 lg:flex">
            <span className="h-3.5 w-3.5 border-b border-l border-[var(--border-strong)]" />
            <span className="h-3.5 w-3.5 border-b border-r border-[var(--border-strong)]" />
          </div>
        </>
      )}

      {/* Layer 4: Lightweight Ambient Dust, Sparks & Publication Marks Canvas */}
      {effectiveParticles && (
        <canvas
          ref={canvasRef}
          className="fixed inset-0 h-full w-full pointer-events-none"
        />
      )}

      {/* Layer 5: Fine Paper Grain Texture */}
      {showPaperTexture && <div className="paper-grain-overlay" />}
    </div>
  );
}
