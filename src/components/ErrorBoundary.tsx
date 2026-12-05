import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Apex ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080b11] text-slate-100 flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full rounded-3xl border border-rose-500/35 bg-[#12151f] p-6 shadow-[0_0_30px_rgba(244,63,94,0.16)] text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-mono text-lg font-bold text-white">
                Apex // Recuperación de Sesión
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1.5 leading-relaxed">
                Ocurrió un error inesperado al renderizar la vista. Tus conversaciones y métricas en
                Firebase están a salvo.
              </p>
              {this.state.message ? (
                <p className="mt-2 text-[11px] font-mono text-rose-300/80 bg-[#090d14] border border-rose-950/70 rounded-xl px-3 py-2 break-words">
                  {this.state.message}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-mono font-bold bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/40 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recargar Apex</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
