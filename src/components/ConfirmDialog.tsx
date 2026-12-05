import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog = ({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const result = dialog.returnValue;
    dialog.returnValue = '';
    if (result === 'confirm') {
      onConfirm();
    } else {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      onClose={handleClose}
      className="apex-modal m-auto max-w-md w-[calc(100%-2rem)] rounded-3xl border border-rose-500/35 bg-[#12151f] text-slate-100 p-6 shadow-[0_0_35px_rgba(244,63,94,0.2)] backdrop:bg-[#080b11]/80 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="w-9 h-9 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
        </div>
        <div>
          <h1
            id="confirm-dialog-title"
            className="text-base font-bold font-mono text-white tracking-tight"
          >
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 font-sans leading-relaxed mt-1.5">
            {description}
          </p>
        </div>
      </div>

      <form method="dialog" className="flex items-center justify-end gap-2.5 mt-6">
        <button
          type="submit"
          value="cancel"
          autoFocus
          className="px-4 py-2 rounded-xl text-xs font-semibold font-mono bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/70 transition-colors"
        >
          {cancelLabel}
        </button>
        <button
          type="submit"
          value="confirm"
          className="px-4 py-2 rounded-xl text-xs font-semibold font-mono bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition-colors"
        >
          {confirmLabel}
        </button>
      </form>
    </dialog>
  );
};
