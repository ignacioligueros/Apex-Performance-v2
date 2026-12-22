import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dumbbell,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { ElbowStatus, PullUpGrip, PullUpSession } from '../types';
import { evaluatePullUpSet, summarizePullUpCycle } from '../lib/metrics';

interface PullUpModalProps {
  open: boolean;
  bodyWeightKg: number;
  pullUpLog: PullUpSession[];
  isLoggedIn: boolean;
  onClose: () => void;
  onAddSession: (session: PullUpSession) => Promise<boolean>;
  onDeleteSession: (id: string) => Promise<boolean>;
  onAskApexAnalysis: (prompt: string) => void;
}

const GRIP_OPTIONS: { value: PullUpGrip; label: string }[] = [
  { value: 'neutro', label: 'Neutro (recomendado codos)' },
  { value: 'anillas', label: 'Anillas giratorias' },
  { value: 'prono', label: 'Prono (barra fija)' },
  { value: 'supino', label: 'Supino (chin-up)' },
];

const ELBOW_OPTIONS: { value: ElbowStatus; label: string; color: string }[] = [
  { value: 'none', label: 'Sin molestia', color: 'text-teal-300 border-teal-500/40 bg-teal-500/10' },
  { value: 'mild', label: 'Leve / tensión', color: 'text-amber-300 border-amber-500/40 bg-amber-500/10' },
  { value: 'moderate', label: 'Dolor moderado', color: 'text-rose-300 border-rose-500/40 bg-rose-500/10' },
];

const CYCLE_PRESETS = [
  { id: 's1', label: 'S1 · 3×3', sets: 3, reps: 3, weight: 23.5, note: 'Protocolo S1 (3×3 @ +23.5kg, 4m desc · aprox 0/8/15kg)' },
  { id: 's2', label: 'S2 · 4×3', sets: 4, reps: 3, weight: 23.5, note: 'Protocolo S2 (4×3 @ +23.5kg, 4m desc · aprox 0/8/15kg)' },
  { id: 's3', label: 'S3 · 5×3', sets: 5, reps: 3, weight: 23.5, note: 'Protocolo S3 (5×3 @ +23.5kg, 4m desc · aprox 0/8/15kg)' },
] as const;

const getTodayIsoDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const PullUpModal = ({
  open,
  bodyWeightKg,
  pullUpLog,
  isLoggedIn,
  onClose,
  onAddSession,
  onDeleteSession,
  onAskApexAnalysis,
}: PullUpModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Quick-log form state (pre-configured to Ignacio's active 3:1 cycle)
  const [date, setDate] = useState(getTodayIsoDate);
  const [addedWeightKg, setAddedWeightKg] = useState<string>('23.5');
  const [sets, setSets] = useState<string>('3');
  const [reps, setReps] = useState<string>('3');
  const [rir, setRir] = useState<string>('2');
  const [grip, setGrip] = useState<PullUpGrip>('neutro');
  const [elbowPain, setElbowPain] = useState<ElbowStatus>('none');
  const [notes, setNotes] = useState<string>('');

  const summary = useMemo(
    () => summarizePullUpCycle(pullUpLog, bodyWeightKg),
    [pullUpLog, bodyWeightKg]
  );

  // Pre-fill form with last session's load/grip when opened
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setFeedback(null);
      setDate(getTodayIsoDate());
      if (summary.latest) {
        setAddedWeightKg(String(summary.latest.addedWeightKg));
        setSets(String(summary.latest.sets));
        setReps(String(summary.latest.reps));
        setRir(String(summary.latest.rir ?? 2));
        setGrip(summary.latest.grip);
      }
      setElbowPain('none');
      setNotes('');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, summary.latest]);

  const livePreview = useMemo(
    () =>
      evaluatePullUpSet(
        Number(addedWeightKg) || 0,
        Number(reps) || 1,
        Number(sets) || 1,
        bodyWeightKg,
        bodyWeightKg
      ),
    [addedWeightKg, reps, sets, bodyWeightKg]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const safeAdded = Math.min(120, Math.max(-30, Number(addedWeightKg) || 0));
      const safeSets = Math.min(20, Math.max(1, Math.round(Number(sets) || 1)));
      const safeReps = Math.min(30, Math.max(1, Math.round(Number(reps) || 1)));
      const safeRir = Math.min(5, Math.max(0, Math.round(Number(rir) || 0)));

      const entry: PullUpSession = {
        id: `pu-${Date.now()}`,
        date: date || getTodayIsoDate(),
        addedWeightKg: Number(safeAdded.toFixed(1)),
        bodyWeightKg,
        sets: safeSets,
        reps: safeReps,
        rir: safeRir,
        grip,
        elbowPain,
        notes: notes.trim().slice(0, 240) || undefined,
      };

      const ok = await onAddSession(entry);
      if (ok) {
        setFeedback({
          type: 'success',
          text: isLoggedIn
            ? 'Sesión de Pull-Ups guardada en Firebase y disponible para Apex.'
            : 'Sesión guardada localmente. Inicia sesión para sincronizar en Firebase.',
        });
        setNotes('');
      } else {
        setFeedback({
          type: 'error',
          text: 'No se pudo guardar en Firestore. Publica las reglas actualizadas de firestore.rules en Firebase Console.',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeWithApex = () => {
    const latest = summary.latest;
    const prompt = latest
      ? `Analiza mi ciclo actual de Pull-Ups con lastre. Última sesión (${latest.date}): ${latest.sets}×${latest.reps} con +${latest.addedWeightKg} kg (RIR ${latest.rir ?? 2}, agarre ${latest.grip}, codos: ${latest.elbowPain || 'none'}). 1RM estimado actual: +${summary.best1RmAddedKg} kg (${summary.best1RmPercentBw}% BW). Evalúa mi progresión, relación tracción vs Tindeq, prevención de codos y prescribe el lastre/series para mi próxima sesión.`
      : `Voy a iniciar mi ciclo 3:1 de Pull-Ups con lastre (+23.5 kg: S1 3×3, S2 4×3, S3 5×3, S4 descarga, con aproximación 3×0kg / 3×8kg / 3×15kg; peso corporal ${bodyWeightKg} kg). Evalúa este protocolo respecto a mi Tindeq actual y mi agenda semanal de boulder y ciclismo, y dime qué cuidar en cada semana.`;
    onClose();
    onAskApexAnalysis(prompt);
  };

  const reversedHistory = useMemo(
    () => [...pullUpLog].sort((a, b) => b.date.localeCompare(a.date)),
    [pullUpLog]
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="pullup-modal-title"
      onClose={onClose}
      className="apex-modal m-auto max-w-2xl w-[calc(100%-1.5rem)] max-h-[90dvh] rounded-3xl border border-rose-500/35 bg-[#121018] text-slate-100 p-0 shadow-[0_0_40px_rgba(244,63,94,0.2)] backdrop:bg-[#080b11]/80 backdrop:backdrop-blur-sm overflow-hidden"
    >
      <div className="flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-rose-900/40 bg-[#0a0d14]/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
              <Dumbbell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1
                id="pullup-modal-title"
                className="text-base sm:text-lg font-bold font-mono text-white tracking-tight truncate"
              >
                Weighted Pull-Ups // Cycle Tracker
              </h1>
              <p className="text-[11px] text-slate-400 font-sans truncate">
                Cálculo sobre Masa Total ({bodyWeightKg} kg + Lastre) · Fórmula Epley 1RM
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tracker de Pull-Ups"
            className="p-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700/60 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar space-y-4">
          {feedback ? (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-sans flex items-center justify-between gap-2 ${
                feedback.type === 'success'
                  ? 'bg-teal-950/50 border-teal-500/40 text-teal-200'
                  : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Cerrar aviso"
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          {/* Active 3:1 Cycle Protocol Reference + 1-Tap Presets */}
          <div className="bg-[#15121e] border border-teal-900/45 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-teal-300 font-bold">
                Protocolo Activo (Ciclo 3:1 · +23.5 kg)
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Descanso bloque: 4 min · S4: Descarga total
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-300 bg-[#0d1018] border border-slate-800/80 rounded-xl px-3 py-2 leading-relaxed">
              <span className="text-slate-400">Aproximación:</span> 3×0kg (2m) → 3×+8kg (2m) →
              3×+15kg (3–4m)
            </p>
            <div className="grid grid-cols-3 gap-2">
              {CYCLE_PRESETS.map((preset) => {
                const active =
                  Number(sets) === preset.sets &&
                  Number(reps) === preset.reps &&
                  Number(addedWeightKg) === preset.weight;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setAddedWeightKg(String(preset.weight));
                      setSets(String(preset.sets));
                      setReps(String(preset.reps));
                      setNotes(preset.note);
                    }}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-mono font-bold transition-all ${
                      active
                        ? 'bg-teal-500/20 border-teal-400/60 text-teal-200'
                        : 'bg-[#090d14] border-slate-800 text-slate-300 hover:border-teal-500/40'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Log Form */}
          <form
            onSubmit={handleSave}
            className="bg-[#191421] border border-rose-900/45 rounded-2xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-rose-300 font-bold">
                Registrar Sesión del Ciclo
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Peso base: {bodyWeightKg} kg
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Lastre (+kg)</span>
                <input
                  type="number"
                  step="0.5"
                  min={-30}
                  max={120}
                  inputMode="decimal"
                  required
                  value={addedWeightKg}
                  onChange={(e) => setAddedWeightKg(e.target.value)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-base sm:text-sm font-bold font-mono text-rose-300 outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Series</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  inputMode="numeric"
                  required
                  value={sets}
                  onChange={(e) => setSets(e.target.value)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-base sm:text-sm font-bold font-mono text-white outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Reps / Serie</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  inputMode="numeric"
                  required
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-base sm:text-sm font-bold font-mono text-white outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span
                  className="text-[10px] font-mono uppercase text-slate-400"
                  title="Repeticiones en Reserva (ideal 1-2 en fuerza máxima)"
                >
                  RIR (Reserva)
                </span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  inputMode="numeric"
                  value={rir}
                  onChange={(e) => setRir(e.target.value)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-teal-500 rounded-xl px-3 py-2 text-base sm:text-sm font-bold font-mono text-teal-300 outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Agarre</span>
                <select
                  value={grip}
                  onChange={(e) => setGrip(e.target.value as PullUpGrip)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 outline-none"
                >
                  {GRIP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Fecha</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="bg-[#090d14] border border-slate-700/80 focus:border-rose-500 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 outline-none"
                />
              </label>
            </div>

            {/* Elbow / Tendon Check */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3 text-amber-400" />
                <span>Estado de Codos / Hombros durante la sesión</span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                {ELBOW_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setElbowPain(opt.value)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-mono font-semibold transition-all ${
                      elbowPain === opt.value
                        ? opt.color
                        : 'bg-[#090d14] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota opcional (ej: tras boulder 90 min, descanso 4 min, buena velocidad)..."
              className="w-full bg-[#090d14] border border-slate-800 focus:border-rose-500/60 rounded-xl px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 font-sans outline-none"
            />

            {/* Live Scientific Calculation Preview */}
            <div className="bg-[#120d16] border border-rose-950/80 rounded-xl p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
              <div>
                <span className="text-[9px] uppercase text-slate-400 block">1RM Estimado</span>
                <span className="text-sm font-bold text-rose-300">
                  {livePreview.estimated1RmAddedKg >= 0 ? '+' : ''}
                  {livePreview.estimated1RmAddedKg} kg
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase text-slate-400 block">Fuerza Relativa</span>
                <span className="text-sm font-bold text-teal-300">
                  {livePreview.oneRmPercentBw}% BW
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase text-slate-400 block">Fuerza Máx (85%)</span>
                <span className="text-sm font-bold text-slate-100">
                  {livePreview.target85AddedKg >= 0 ? '+' : ''}
                  {livePreview.target85AddedKg} kg
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase text-slate-400 block">Volumen (75%)</span>
                <span className="text-sm font-bold text-sky-300">
                  {livePreview.target75AddedKg >= 0 ? '+' : ''}
                  {livePreview.target75AddedKg} kg
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[10px] font-mono text-slate-400">
                Nivel: <strong className="text-teal-300">{livePreview.benchmarkLabel}</strong> ·
                Tonelaje: {livePreview.totalTonnageKg} kg
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-mono font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition-colors disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Guardar Sesión</span>
              </button>
            </div>
          </form>

          {/* Progression Chart (shown once >= 2 sessions) */}
          {summary.progressionSeries.length >= 2 ? (
            <div className="bg-[#15121d] border border-slate-800/80 rounded-2xl p-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-teal-300 font-bold flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Progresión 1RM Relativo (% BW)</span>
                </span>
                {summary.deltaPercentBw !== null ? (
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                      summary.deltaPercentBw >= 0
                        ? 'bg-teal-950/60 text-teal-300'
                        : 'bg-rose-950/60 text-rose-300'
                    }`}
                  >
                    {summary.deltaPercentBw >= 0 ? '+' : ''}
                    {summary.deltaPercentBw}% BW en el ciclo
                  </span>
                ) : null}
              </div>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={summary.progressionSeries}
                    margin={{ top: 6, right: 8, left: -16, bottom: 0 }}
                  >
                    <XAxis
                      dataKey="shortDate"
                      stroke="#475569"
                      tick={{ fontSize: 10, fill: '#94a3b8', fontFamily: 'monospace' }}
                    />
                    <YAxis
                      domain={['dataMin - 4', 'dataMax + 4']}
                      stroke="#fb7185"
                      tick={{ fontSize: 10, fill: '#fb7185', fontFamily: 'monospace' }}
                      unit="%"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#e11d48',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                      formatter={(val: any, _name: any, props: any) => [
                        `${val}% BW (1RM +${props?.payload?.estimated1RmAddedKg} kg · ${props?.payload?.setsReps} @ +${props?.payload?.addedWeightKg} kg)`,
                        'Fuerza Relativa',
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="oneRmPercentBw"
                      stroke="#fb7185"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#fb7185' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}

          {/* Logged History */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Historial del Ciclo ({reversedHistory.length})
              </span>
              <button
                type="button"
                onClick={handleAnalyzeWithApex}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/35 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analizar Ciclo con Apex</span>
              </button>
            </div>

            {reversedHistory.length === 0 ? (
              <div className="rounded-xl bg-[#15121d]/60 border border-slate-800/70 p-4 text-center text-xs text-slate-400 font-sans">
                Aún no has registrado sesiones de Pull-Ups con lastre. Registra tu primer test o
                entrenamiento arriba para calcular tu 1RM y zonas de carga.
              </div>
            ) : (
              <div className="space-y-1.5">
                {reversedHistory.slice(0, 12).map((item) => {
                  const ev = evaluatePullUpSet(
                    item.addedWeightKg,
                    item.reps,
                    item.sets,
                    item.bodyWeightKg,
                    bodyWeightKg
                  );
                  return (
                    <div
                      key={item.id}
                      className="bg-[#16131f] border border-slate-800/80 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                          <span className="text-slate-400">{item.date}</span>
                          <span className="text-rose-300 font-bold">
                            {item.sets}×{item.reps} @ {item.addedWeightKg >= 0 ? '+' : ''}
                            {item.addedWeightKg} kg
                          </span>
                          <span className="text-slate-500">· {item.grip}</span>
                          {item.rir !== undefined ? (
                            <span className="text-teal-400/90">· RIR {item.rir}</span>
                          ) : null}
                          {item.elbowPain && item.elbowPain !== 'none' ? (
                            <span className="text-amber-300">
                              · Codo {item.elbowPain === 'mild' ? 'leve' : 'moderado'}
                            </span>
                          ) : null}
                        </div>
                        {item.notes ? (
                          <p className="text-[11px] text-slate-400 font-sans truncate mt-0.5">
                            {item.notes}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono font-bold bg-rose-950/60 text-rose-300 px-2 py-0.5 rounded-md">
                          {ev.oneRmPercentBw}% BW
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(item.id)}
                          aria-label="Eliminar registro"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800/70 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
};
