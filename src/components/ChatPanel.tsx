import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Send,
  Sparkles,
  Loader2,
  User,
  Zap,
  ChevronUp,
  Calendar,
  Lock,
  Brain,
  Trash2,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { AthleteMemory, ChatMessage } from '../types';

interface ChatPanelProps {
  chatHistory: ChatMessage[];
  athleteMemory: AthleteMemory | null;
  onSendMessage: (message: string, isAnalysisRequest?: boolean) => void;
  onOpenMemory: () => void;
  onClearChat: () => void;
  loading: boolean;
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  isLoggedIn: boolean;
  onLogin: () => void;
}

const MODEL_OPTIONS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', shortLabel: '2.5 Flash' },
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash', shortLabel: '3 Flash' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Lite', shortLabel: '3.1 Lite' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash', shortLabel: '3.5 Flash' },
];

const formatTodayLabel = () =>
  new Date().toLocaleDateString('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

const getDateGroupKeyAndLabel = (iso?: string): { key: string; label: string } => {
  if (!iso) {
    return { key: 'legacy', label: 'Historial previo' };
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { key: 'legacy', label: 'Historial previo' };
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsg = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfMsg.getTime()) / (1000 * 60 * 60 * 24)
  );

  const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
    parsed.getDate()
  ).padStart(2, '0')}`;

  if (diffDays === 0) return { key, label: 'Hoy' };
  if (diffDays === 1) return { key, label: 'Ayer' };

  const formatted = parsed.toLocaleDateString('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return { key, label: formatted.charAt(0).toUpperCase() + formatted.slice(1) };
};

const formatMsgTime = (iso?: string): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
};

export const ChatPanel = ({
  chatHistory,
  athleteMemory,
  onSendMessage,
  onOpenMemory,
  onClearChat,
  loading,
  selectedModel,
  setSelectedModel,
  isLoggedIn,
  onLogin,
}: ChatPanelProps) => {
  const [message, setMessage] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [todayLabel, setTodayLabel] = useState(formatTodayLabel);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setTodayLabel(formatTodayLabel());
    }, 60000);
    return () => window.clearInterval(interval);
  }, []);

  // Auto-resize textarea up to 120px without forcing native scrollbars on short drafts
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [message]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!message.trim() || loading) return;
    onSendMessage(message);
    setMessage('');
  };

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, loading]);

  const DISPLAY_LIMIT = 6;
  const displayedHistory = showAllHistory ? chatHistory : chatHistory.slice(-DISPLAY_LIMIT);
  const hiddenCount = chatHistory.length - displayedHistory.length;

  const memoryNeedsSync = useMemo(() => {
    if (!isLoggedIn || chatHistory.length < 8) return false;
    if (!athleteMemory?.summary) return true;
    return chatHistory.length - (athleteMemory.messagesCovered || 0) >= 12;
  }, [isLoggedIn, chatHistory.length, athleteMemory]);

  return (
    <div className="border border-slate-700/60 bg-[#12151f]/90 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-2xl flex flex-col h-full overflow-hidden backdrop-blur-md">
      {/* Compact single-row header on mobile, rich header on sm+ */}
      <div className="pb-2.5 sm:pb-3 border-b border-slate-800/80 mb-2.5 sm:mb-4 shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf] shrink-0" />
            <h2 className="text-sm sm:text-lg font-bold tracking-tight text-white font-mono whitespace-nowrap">
              Consult Apex
            </h2>
          </div>
          <div className="hidden sm:flex text-xs text-slate-400 font-sans mt-0.5 flex-wrap items-center gap-2">
            <span>Chat con tu Performance AI</span>
            <span className="text-slate-600">•</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-teal-300 font-mono bg-teal-950/40 border border-teal-800/40 px-2 py-0.5 rounded-md">
              <Calendar className="w-3 h-3 text-teal-400" />
              <span className="capitalize">{todayLabel}</span>
            </span>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenMemory}
            title={
              athleteMemory?.summary
                ? `Memoria activa (${athleteMemory.messagesCovered} msgs cubiertos) — clic para ver o sincronizar`
                : 'Sintetizar memoria viva desde tu historial de Firebase'
            }
            aria-label="Abrir memoria histórica de Apex"
            className={`relative w-9 h-9 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center transition-colors ${
              athleteMemory?.summary
                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25'
                : 'bg-[#090d14] text-slate-400 hover:text-sky-300 border-slate-700/80 hover:border-sky-500/40'
            }`}
          >
            <Brain className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            {memoryNeedsSync ? (
              <span
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse"
                title="Hay conversaciones nuevas para sincronizar en tu memoria"
              />
            ) : null}
          </button>

          <select
            aria-label="Selector de modelo de inteligencia artificial"
            value={selectedModel || 'gemini-2.5-flash'}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="bg-[#090d14] border border-slate-700/80 text-teal-300 text-xs rounded-xl px-2.5 py-2 sm:py-1.5 max-w-[144px] sm:max-w-none leading-tight outline-none focus:border-teal-500 transition-colors font-mono"
            disabled={loading}
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onClearChat}
            aria-label="Limpiar chat de Apex"
            title="Limpiar chat de Apex"
            className="md:hidden w-9 h-9 rounded-xl bg-slate-800/70 text-slate-400 hover:text-rose-300 border border-slate-700/60 flex items-center justify-center transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chat Messages grouped by Date — maximized height & readable mobile typography */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 sm:pr-1 space-y-3.5 font-sans custom-scrollbar">
        {chatHistory.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center space-y-3 py-6 px-4">
            <div className="w-12 h-12 bg-slate-800/60 border border-slate-700 rounded-2xl flex items-center justify-center text-teal-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <p className="font-mono text-xs text-slate-300 font-semibold uppercase tracking-wider">
                Performance OS Terminal
              </p>
              <p className="text-sm sm:text-xs text-slate-400 mt-1.5 max-w-xs leading-relaxed">
                Pregúntale a Apex sobre tu recuperación, zonas de potencia, cargas de boulder o
                ajustes semanales.
              </p>
              {!isLoggedIn ? (
                <button
                  type="button"
                  onClick={onLogin}
                  className="mt-4 inline-flex items-center gap-2 bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/35 px-4 py-2.5 rounded-xl text-xs font-mono font-semibold transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Inicia sesión para cargar tu historial</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {hiddenCount > 0 && !showAllHistory && (
              <div className="flex justify-center pb-1">
                <button
                  type="button"
                  onClick={() => setShowAllHistory(true)}
                  className="flex items-center gap-2 px-3.5 py-2 bg-[#1a2133] hover:bg-[#232c42] text-slate-300 border border-slate-700/50 rounded-full text-xs transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  Cargar {hiddenCount} mensajes anteriores
                </button>
              </div>
            )}

            {displayedHistory.map((msg, i) => {
              const currentGroup = getDateGroupKeyAndLabel(msg.createdAt);
              const prevGroup =
                i > 0 ? getDateGroupKeyAndLabel(displayedHistory[i - 1].createdAt) : null;
              const showDateDivider = !prevGroup || prevGroup.key !== currentGroup.key;
              const msgTime = formatMsgTime(msg.createdAt);

              return (
                <div key={`${msg.createdAt || 'hist'}-${i}`} className="space-y-3">
                  {showDateDivider ? (
                    <div className="flex items-center gap-2.5 my-1">
                      <div className="h-px flex-1 bg-slate-800/80" />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 bg-[#0d111a] border border-slate-800/80 px-2.5 py-0.5 rounded-full">
                        {currentGroup.label}
                      </span>
                      <div className="h-px flex-1 bg-slate-800/80" />
                    </div>
                  ) : null}

                  <div
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[94%] sm:max-w-[92%] rounded-2xl px-3.5 py-3 sm:p-4 shadow-md ${
                        msg.role === 'user'
                          ? 'bg-[#1c2331] border border-slate-700/80 text-slate-100 rounded-tr-xs'
                          : 'bg-[#141d2a] border border-teal-900/40 text-slate-100 rounded-tl-xs'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        {msg.role === 'user' ? (
                          <User className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-teal-400" />
                        )}
                        <span
                          className={`text-[11px] uppercase tracking-wider font-mono font-bold ${
                            msg.role === 'user' ? 'text-slate-300' : 'text-teal-400'
                          }`}
                        >
                          {msg.role === 'user' ? 'You' : 'Apex'}
                        </span>
                        {msgTime ? (
                          <span className="ml-auto text-[10px] font-mono text-slate-500">
                            {msgTime}
                          </span>
                        ) : null}
                      </div>
                      <div className="markdown-body text-[15px] sm:text-sm leading-relaxed text-slate-100 sm:text-slate-200">
                        <Markdown>{msg.parts?.[0]?.text || ''}</Markdown>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#141d2a] border border-teal-900/40 rounded-2xl px-4 py-3 flex items-center gap-3 shadow-md rounded-tl-xs text-xs font-mono text-teal-300">
              <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
              <span>Apex procesando datos de telemetría...</span>
            </div>
          </div>
        )}
        <div ref={endOfMessagesRef} />
      </div>

      {/* Input Box — 16px (text-base) on mobile prevents iOS Safari auto-zoom on focus */}
      <div className="pt-2.5 sm:pt-4 mt-2 sm:mt-3 border-t border-slate-800/80 shrink-0">
        <div className="flex gap-2 items-end">
          <textarea
            ref={textareaRef}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder={
              isLoggedIn
                ? 'Pregúntale a Apex...'
                : 'Inicia sesión arriba para chatear...'
            }
            rows={1}
            className="flex-1 bg-[#090d14] text-slate-100 placeholder-slate-500 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border border-slate-800 focus:outline-none focus:border-teal-500 text-base sm:text-sm leading-snug transition-colors resize-none min-h-[44px] max-h-[120px] custom-scrollbar"
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={loading || !message.trim()}
            aria-label="Enviar mensaje a Apex"
            className="bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/40 min-w-[44px] px-3.5 sm:px-4 rounded-xl disabled:opacity-40 transition-colors shadow-lg active:scale-95 shrink-0 h-[44px] flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
