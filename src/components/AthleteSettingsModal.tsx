import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Calendar,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { AthleteMemory, AthleteProfile, WeeklySchedule } from '../types';
import { ATHLETE_DEFAULTS, DEFAULT_WEEKLY_SCHEDULE } from '../lib/metrics';

export type SettingsTab = 'profile' | 'schedule' | 'memory';

interface AthleteSettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  profile: AthleteProfile;
  edgeSize: number;
  weeklySchedule: WeeklySchedule;
  athleteMemory: AthleteMemory | null;
  chatCount: number;
  isLoggedIn: boolean;
  summarizingMemory: boolean;
  onClose: () => void;
  onSaveProfile: (profile: AthleteProfile, edgeSize: number) => Promise<boolean>;
  onSaveSchedule: (schedule: WeeklySchedule) => Promise<boolean>;
  onSaveMemory: (memory: AthleteMemory) => Promise<boolean>;
  onSummarizeMemory: () => Promise<boolean>;
}

const DAY_FIELDS: { key: keyof Omit<WeeklySchedule, 'notes'>; label: string }[] = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miércoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
  { key: 'sabado', label: 'Sábado' },
  { key: 'domingo', label: 'Domingo' },
];

export const AthleteSettingsModal = ({
  open,
  initialTab = 'profile',
  profile,
  edgeSize,
  weeklySchedule,
  athleteMemory,
  chatCount,
  isLoggedIn,
  summarizingMemory,
  onClose,
  onSaveProfile,
  onSaveSchedule,
  onSaveMemory,
  onSummarizeMemory,
}: AthleteSettingsModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [saving, setSaving] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Draft forms
  const [draftProfile, setDraftProfile] = useState<AthleteProfile>(profile);
  const [draftEdgeSize, setDraftEdgeSize] = useState<number>(edgeSize);
  const [draftSchedule, setDraftSchedule] = useState<WeeklySchedule>(weeklySchedule);
  const [draftMemoryText, setDraftMemoryText] = useState<string>(athleteMemory?.summary || '');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setActiveTab(initialTab);
      setStatusFeedback(null);
      setDraftProfile(profile);
      setDraftEdgeSize(edgeSize);
      setDraftSchedule(weeklySchedule);
      setDraftMemoryText(athleteMemory?.summary || '');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialTab, profile, edgeSize, weeklySchedule, athleteMemory]);

  // Keep memory textarea synced when AI finishes generating a fresh summary while modal is open
  useEffect(() => {
    if (open && athleteMemory?.summary !== undefined) {
      setDraftMemoryText(athleteMemory.summary);
    }
  }, [open, athleteMemory?.summary, athleteMemory?.updatedAt]);

  const wKg =
    draftProfile.weightKg > 0
      ? (draftProfile.ftp / draftProfile.weightKg).toFixed(2)
      : '0.00';

  const handleSaveProfileClick = async () => {
    setSaving(true);
    setStatusFeedback(null);
    try {
      const clamped: AthleteProfile = {
        ftp: Math.min(600, Math.max(50, Math.round(Number(draftProfile.ftp) || ATHLETE_DEFAULTS.ftp))),
        weightKg: Number(
          Math.min(200, Math.max(30, Number(draftProfile.weightKg) || ATHLETE_DEFAULTS.weightKg)).toFixed(1)
        ),
        maxHr: Math.min(240, Math.max(100, Math.round(Number(draftProfile.maxHr) || ATHLETE_DEFAULTS.maxHr))),
        restingHr: Math.min(
          120,
          Math.max(25, Math.round(Number(draftProfile.restingHr) || ATHLETE_DEFAULTS.restingHr))
        ),
      };
      const safeEdge = Math.min(100, Math.max(4, Math.round(Number(draftEdgeSize) || 20)));
      const ok = await onSaveProfile(clamped, safeEdge);
      setStatusFeedback(
        ok
          ? { type: 'success', text: 'Perfil fisiológico guardado en Firestore.' }
          : {
              type: 'error',
              text: 'No se pudo guardar en Firestore. Publica las reglas P3 actualizadas en Firebase Console.',
            }
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveScheduleClick = async () => {
    setSaving(true);
    setStatusFeedback(null);
    try {
      const ok = await onSaveSchedule({
        lunes: draftSchedule.lunes.trim().slice(0, 300),
        martes: draftSchedule.martes.trim().slice(0, 300),
        miercoles: draftSchedule.miercoles.trim().slice(0, 300),
        jueves: draftSchedule.jueves.trim().slice(0, 300),
        viernes: draftSchedule.viernes.trim().slice(0, 300),
        sabado: draftSchedule.sabado.trim().slice(0, 300),
        domingo: draftSchedule.domingo.trim().slice(0, 300),
        notes: (draftSchedule.notes || '').trim().slice(0, 1000),
      });
      setStatusFeedback(
        ok
          ? { type: 'success', text: 'Agenda semanal sincronizada en Firestore.' }
          : {
              type: 'error',
              text: 'No se pudo guardar la agenda. Publica las reglas P3 actualizadas en Firebase Console.',
            }
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMemoryClick = async () => {
    setSaving(true);
    setStatusFeedback(null);
    try {
      const ok = await onSaveMemory({
        summary: draftMemoryText.trim().slice(0, 5800),
        updatedAt: new Date().toISOString(),
        messagesCovered: athleteMemory?.messagesCovered ?? chatCount,
      });
      setStatusFeedback(
        ok
          ? { type: 'success', text: 'Memoria histórica guardada en Firestore.' }
          : {
              type: 'error',
              text: 'No se pudo guardar la memoria. Publica las reglas P3 actualizadas en Firebase Console.',
            }
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSummarizeClick = async () => {
    setStatusFeedback(null);
    const ok = await onSummarizeMemory();
    setStatusFeedback(
      ok
        ? { type: 'success', text: 'Memoria sintetizada y sincronizada con tu historial.' }
        : {
            type: 'error',
            text: 'No se pudo guardar la memoria sintetizada. Verifica las reglas P3 en Firebase Console.',
          }
    );
  };

  const formattedMemoryDate = athleteMemory?.updatedAt
    ? new Date(athleteMemory.updatedAt).toLocaleString('es-CL', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="athlete-settings-title"
      onClose={onClose}
      className="apex-modal m-auto max-w-2xl w-[calc(100%-1.5rem)] max-h-[88dvh] rounded-3xl border border-teal-500/35 bg-[#0e141d] text-slate-100 p-0 shadow-[0_0_40px_rgba(20,184,166,0.18)] backdrop:bg-[#080b11]/80 backdrop:backdrop-blur-sm overflow-hidden"
    >
      <div className="flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-[#0a0d14]/90 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf]" />
            <div>
              <h1
                id="athlete-settings-title"
                className="text-base sm:text-lg font-bold font-mono text-white tracking-tight"
              >
                Athlete Config // Apex OS
              </h1>
              <p className="text-[11px] text-slate-400 font-sans">
                Sincronizado en Firestore · Fuente única para métricas, agenda y memoria IA
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="p-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div
          className="grid grid-cols-3 gap-1.5 p-3 bg-[#0a0d14]/60 border-b border-slate-800/70 shrink-0"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-mono text-xs font-bold transition-all ${
              activeTab === 'profile'
                ? 'bg-teal-500/15 text-teal-300 border border-teal-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Perfil</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'schedule'}
            onClick={() => setActiveTab('schedule')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-mono text-xs font-bold transition-all ${
              activeTab === 'schedule'
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Agenda</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'memory'}
            onClick={() => setActiveTab('memory')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-mono text-xs font-bold transition-all ${
              activeTab === 'memory'
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            <span>Memoria</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar space-y-4">
          {statusFeedback ? (
            <div
              role={statusFeedback.type === 'error' ? 'alert' : 'status'}
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-sans flex items-center justify-between gap-2 ${
                statusFeedback.type === 'success'
                  ? 'bg-teal-950/50 border-teal-500/40 text-teal-200'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              <span>{statusFeedback.text}</span>
              <button
                type="button"
                onClick={() => setStatusFeedback(null)}
                aria-label="Ocultar aviso"
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}
          {activeTab === 'profile' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="bg-[#121622] border border-slate-800 rounded-2xl p-3 flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    FTP (Watts)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={600}
                    value={draftProfile.ftp}
                    onChange={(e) =>
                      setDraftProfile((p) => ({ ...p, ftp: Number(e.target.value) }))
                    }
                    className="bg-[#090d14] border border-slate-700/80 focus:border-teal-500 rounded-xl px-3 py-2 text-base font-bold font-mono text-teal-300 outline-none"
                  />
                </label>

                <label className="bg-[#121622] border border-slate-800 rounded-2xl p-3 flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Peso (kg)
                  </span>
                  <input
                    type="number"
                    min={30}
                    max={200}
                    step="0.1"
                    value={draftProfile.weightKg}
                    onChange={(e) =>
                      setDraftProfile((p) => ({ ...p, weightKg: Number(e.target.value) }))
                    }
                    className="bg-[#090d14] border border-slate-700/80 focus:border-teal-500 rounded-xl px-3 py-2 text-base font-bold font-mono text-slate-100 outline-none"
                  />
                </label>

                <div className="bg-[#121622] border border-teal-900/50 rounded-2xl p-3 flex flex-col justify-center items-center text-center col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Relación Potencia
                  </span>
                  <span className="text-xl font-bold font-mono text-teal-400 mt-1">
                    {wKg} <span className="text-xs font-normal text-slate-400">W/kg</span>
                  </span>
                </div>

                <label className="bg-[#121622] border border-slate-800 rounded-2xl p-3 flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    FC Máx (bpm)
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={240}
                    value={draftProfile.maxHr}
                    onChange={(e) =>
                      setDraftProfile((p) => ({ ...p, maxHr: Number(e.target.value) }))
                    }
                    className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-base font-bold font-mono text-rose-400 outline-none"
                  />
                </label>

                <label className="bg-[#121622] border border-slate-800 rounded-2xl p-3 flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    FC Reposo (bpm)
                  </span>
                  <input
                    type="number"
                    min={25}
                    max={120}
                    value={draftProfile.restingHr}
                    onChange={(e) =>
                      setDraftProfile((p) => ({ ...p, restingHr: Number(e.target.value) }))
                    }
                    className="bg-[#090d14] border border-slate-700/80 focus:border-sky-500 rounded-xl px-3 py-2 text-base font-bold font-mono text-sky-300 outline-none"
                  />
                </label>

                <label className="bg-[#121622] border border-slate-800 rounded-2xl p-3 flex flex-col gap-1 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Regleta Tindeq (mm)
                  </span>
                  <input
                    type="number"
                    min={4}
                    max={100}
                    value={draftEdgeSize}
                    onChange={(e) => setDraftEdgeSize(Number(e.target.value))}
                    className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-base font-bold font-mono text-rose-300 outline-none"
                  />
                </label>
              </div>

              {/* Quick Coggan Power Zones Reference */}
              <div className="bg-[#121622]/70 border border-slate-800/80 rounded-2xl p-3.5">
                <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                  Zonas de Potencia Estimadas (FTP {draftProfile.ftp || 0}W)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                  <div className="bg-[#090d14] border border-blue-900/40 rounded-xl px-2.5 py-2">
                    <span className="text-blue-400 block">Z2 Aeróbico</span>
                    <span className="text-slate-200 font-bold">
                      {Math.round(draftProfile.ftp * 0.56)}–{Math.round(draftProfile.ftp * 0.75)}W
                    </span>
                  </div>
                  <div className="bg-[#090d14] border border-teal-900/40 rounded-xl px-2.5 py-2">
                    <span className="text-teal-400 block">Z3 Tempo / SS</span>
                    <span className="text-slate-200 font-bold">
                      {Math.round(draftProfile.ftp * 0.76)}–{Math.round(draftProfile.ftp * 0.9)}W
                    </span>
                  </div>
                  <div className="bg-[#090d14] border border-amber-900/40 rounded-xl px-2.5 py-2">
                    <span className="text-amber-400 block">Z4 Umbral</span>
                    <span className="text-slate-200 font-bold">
                      {Math.round(draftProfile.ftp * 0.91)}–{Math.round(draftProfile.ftp * 1.05)}W
                    </span>
                  </div>
                  <div className="bg-[#090d14] border border-rose-900/40 rounded-xl px-2.5 py-2">
                    <span className="text-rose-400 block">Z5 VO2Max</span>
                    <span className="text-slate-200 font-bold">
                      {Math.round(draftProfile.ftp * 1.06)}–{Math.round(draftProfile.ftp * 1.2)}W
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftProfile(ATHLETE_DEFAULTS);
                    setDraftEdgeSize(20);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar base</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveProfileClick}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/40 transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Guardar Perfil</span>
                </button>
              </div>
            </>
          ) : null}

          {activeTab === 'schedule' ? (
            <>
              <div className="space-y-2.5">
                {DAY_FIELDS.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 bg-[#121622] border border-slate-800/80 rounded-xl px-3 py-2"
                  >
                    <span className="text-[11px] font-mono uppercase tracking-wider text-rose-300 w-24 shrink-0 font-bold">
                      {label}
                    </span>
                    <input
                      type="text"
                      maxLength={300}
                      value={draftSchedule[key]}
                      onChange={(e) =>
                        setDraftSchedule((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="flex-1 bg-[#090d14] border border-slate-800 focus:border-rose-500/60 rounded-lg px-3 py-1.5 text-xs text-slate-100 font-sans outline-none"
                    />
                  </label>
                ))}

                <label className="flex flex-col gap-1.5 bg-[#121622] border border-slate-800/80 rounded-2xl p-3">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-teal-300 font-bold">
                    Notas puntuales de esta semana (viajes, descarga, molestias)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={draftSchedule.notes || ''}
                    onChange={(e) =>
                      setDraftSchedule((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="Ej: Esta semana descargo volumen, el jueves tengo reunión tarde y cambio boulder al viernes..."
                    className="w-full bg-[#090d14] border border-slate-800 focus:border-teal-500/60 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 font-sans outline-none resize-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setDraftSchedule(DEFAULT_WEEKLY_SCHEDULE)}
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar agenda base</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveScheduleClick}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Guardar Agenda</span>
                </button>
              </div>
            </>
          ) : null}

          {activeTab === 'memory' ? (
            <>
              <div className="bg-[#121622] border border-sky-900/50 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-mono font-bold text-sky-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Memoria Histórica Viva (Firebase)</span>
                  </p>
                  <p className="text-[11px] text-slate-400 font-sans mt-1 leading-relaxed">
                    Apex destila tus conversaciones pasadas (objetivos, molestias, ajustes) en este
                    resumen permanente sin borrar ningún mensaje de tu historial.
                  </p>
                  {formattedMemoryDate ? (
                    <p className="text-[10px] font-mono text-slate-500 mt-1">
                      Última síntesis: {formattedMemoryDate} · {athleteMemory?.messagesCovered || 0} mensajes cubiertos (actual: {chatCount})
                    </p>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={!isLoggedIn || summarizingMemory || chatCount === 0}
                  onClick={handleSummarizeClick}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono font-bold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 transition-colors disabled:opacity-45"
                >
                  {summarizingMemory ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Brain className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {summarizingMemory
                      ? 'Sintetizando...'
                      : `Sincronizar (${chatCount} msgs)`}
                  </span>
                </button>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Resumen inyectado en cada consulta a Apex (editable manualmente)
                </span>
                <textarea
                  rows={10}
                  maxLength={5800}
                  value={draftMemoryText}
                  onChange={(e) => setDraftMemoryText(e.target.value)}
                  placeholder="Aún no has sintetizado tu memoria histórica. Haz clic en 'Sincronizar' para destilar tus chats guardados en Firebase o escribe notas clave directamente aquí..."
                  className="w-full bg-[#090d14] border border-slate-800 focus:border-sky-500/60 rounded-2xl px-4 py-3 text-xs sm:text-sm text-slate-200 placeholder-slate-500 font-sans leading-relaxed outline-none custom-scrollbar"
                />
              </label>

              <div className="flex items-center justify-end pt-1">
                <button
                  type="button"
                  disabled={saving || !isLoggedIn}
                  onClick={handleSaveMemoryClick}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-bold bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/40 transition-colors disabled:opacity-45"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Guardar Memoria</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </dialog>
  );
};
