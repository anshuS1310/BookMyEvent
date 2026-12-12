import { createContext, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';

type ToastKind = 'success' | 'error';
const ToastContext = createContext<((message: string, kind?: ToastKind) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null);
  const show = (message: string, kind: ToastKind = 'success') => {
    const id = Date.now();
    setToast({ message, kind, id });
    window.setTimeout(() => setToast((current) => current?.id === id ? null : current), 4500);
  };
  return <ToastContext.Provider value={show}>
    {children}
    {toast && <div role="status" className={`toast ${toast.kind}`}>
      {toast.kind === 'success' ? <CheckCircle2 size={20} /> : <CircleAlert size={20} />}
      <span>{toast.message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={18} /></button>
    </div>}
  </ToastContext.Provider>;
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside ToastProvider');
  return show;
}
