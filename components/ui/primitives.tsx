import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  style,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const sizeCls =
    size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-xs';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--tl-primary)',
          color: 'var(--tl-primary-fg)',
        }
      : variant === 'secondary'
        ? {
            backgroundColor: 'var(--tl-surface-muted)',
            color: 'var(--tl-text)',
          }
        : variant === 'outline'
          ? {
              backgroundColor: 'transparent',
              borderColor: 'var(--tl-border)',
              color: 'var(--tl-text)',
            }
          : {
              backgroundColor: 'transparent',
              color: 'var(--tl-text-muted)',
            };

  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-45 cursor-pointer ${
        variant === 'outline' ? 'border' : ''
      } ${sizeCls} ${className}`}
      style={{ ...variantStyle, ...style }}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  className = '',
  style,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div
      className={`rounded-xl border ${className}`}
      style={{
        backgroundColor: 'var(--tl-surface)',
        borderColor: 'var(--tl-border)',
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  className = '',
  style,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${className}`}
      style={{
        backgroundColor: 'var(--tl-surface-muted)',
        color: 'var(--tl-text-muted)',
        ...style,
      }}
    >
      {children}
    </span>
  );
}
