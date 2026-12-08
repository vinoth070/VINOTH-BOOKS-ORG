import type React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../app/providers/ThemeProvider';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || rect.left + rect.width / 2;
    const y = e.clientY || rect.top + rect.height / 2;
    toggleTheme({ x, y });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isDark ? 'Switch to light paper theme' : 'Switch to dark charcoal theme'}
      title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
      data-cursor="button"
      className={`group relative inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-all duration-200 hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)] active:scale-95 ${
        compact ? 'w-10 px-0' : 'px-3.5'
      } ${className}`}
    >
      <span className="relative flex h-4 w-4 items-center justify-center">
        <Sun
          size={15}
          strokeWidth={1.75}
          className={`absolute transition-all duration-400 ${
            isDark
              ? 'rotate-90 scale-0 opacity-0'
              : 'rotate-0 scale-100 opacity-100 text-[var(--accent)]'
          }`}
        />
        <Moon
          size={15}
          strokeWidth={1.75}
          className={`absolute transition-all duration-400 ${
            isDark
              ? 'rotate-0 scale-100 opacity-100 text-[#E8C58E]'
              : '-rotate-90 scale-0 opacity-0'
          }`}
        />
      </span>
      {!compact && (
        <span className="text-xs font-medium tracking-wide whitespace-nowrap shrink-0">
          {isDark ? 'Dark' : 'Light'}
        </span>
      )}
    </button>
  );
}
