import { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { ToastItem } from '../types';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const variantStyles = {
  success: {
    border: 'border-teal-500/40',
    bg: 'bg-[#0e141d]/95',
    icon: CheckCircle2,
    iconColor: 'text-teal-400',
    shadow: 'shadow-[0_0_20px_rgba(20,184,166,0.18)]',
  },
  error: {
    border: 'border-rose-500/45',
    bg: 'bg-[#171118]/95',
    icon: AlertCircle,
    iconColor: 'text-rose-400',
    shadow: 'shadow-[0_0_20px_rgba(244,63,94,0.18)]',
  },
  warning: {
    border: 'border-amber-500/45',
    bg: 'bg-[#171511]/95',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
    shadow: 'shadow-[0_0_20px_rgba(245,158,11,0.16)]',
  },
  info: {
    border: 'border-sky-500/40',
    bg: 'bg-[#101622]/95',
    icon: Info,
    iconColor: 'text-sky-400',
    shadow: 'shadow-[0_0_20px_rgba(56,189,248,0.16)]',
  },
} as const;

const ToastCard = ({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) => {
  const pausedRef = useRef(false);
  const style = variantStyles[toast.variant];
  const Icon = style.icon;
  const duration = toast.durationMs ?? (toast.variant === 'error' ? 7000 : 4500);

  useEffect(() => {
    if (duration <= 0) return;
    let remaining = duration;
    let lastTick = Date.now();

    const interval = window.setInterval(() => {
      const now = Date.now();
      if (!pausedRef.current) {
        remaining -= now - lastTick;
        if (remaining <= 0) {
          window.clearInterval(interval);
          onDismiss(toast.id);
        }
      }
      lastTick = now;
    }, 200);

    return () => window.clearInterval(interval);
  }, [toast.id, duration, onDismiss]);

  return (
    <div
      role={toast.variant === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
      className={`pointer-events-auto flex items-start gap-3 rounded-2xl border ${style.border} ${style.bg} ${style.shadow} backdrop-blur-md px-4 py-3 text-slate-100 max-w-sm w-full transition-all`}
    >
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconColor}`} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {toast.title ? (
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-white mb-0.5">
            {toast.title}
          </p>
        ) : null}
        <p className="text-xs text-slate-200 font-sans leading-relaxed break-words">
          {toast.message}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Cerrar notificación"
        className="text-slate-400 hover:text-slate-100 p-1 rounded-lg hover:bg-slate-800/70 transition-colors shrink-0 focus:outline-none focus:ring-2 focus:ring-teal-500/60"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const ToastContainer = ({ toasts, onDismiss }: ToastContainerProps) => {
  const latestMessage = toasts[toasts.length - 1]?.message || '';

  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestMessage}
      </div>
      <div
        role="region"
        aria-label="Notificaciones"
        className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto z-50 flex flex-col items-end gap-2.5 pointer-events-none"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </div>
    </>
  );
};
