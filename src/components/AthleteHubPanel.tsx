import { useState, useEffect, useMemo, useRef } from 'react';
import { WorkoutMetrics, HistoricalSession, PullUpSession } from '../types';
import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip, Cell } from 'recharts';
import { Mountain, ShieldAlert, Activity, Cloud, AlertCircle, Dumbbell, Plus } from 'lucide-react';
import { ATHLETE_DEFAULTS, buildPast7DaysLoad, summarizePullUpCycle } from '../lib/metrics';

interface AthleteHubPanelProps {
  metrics: WorkoutMetrics;
  weightKg: number;
  pullUpLog: PullUpSession[];
  syncing: boolean;
  isLoggedIn?: boolean;
  onSelectSession: (session: HistoricalSession) => void;
  onUpdateStrength?: (field: 'tindeqMax' | 'readiness', value: number | string) => void;
  onOpenPullUpModal: () => void;
}

export const AthleteHubPanel = ({
  metrics,
  weightKg,
  pullUpLog,
  isLoggedIn,
  onSelectSession,
  onUpdateStrength,
  onOpenPullUpModal,
}: AthleteHubPanelProps) => {
  const [localTindeq, setLocalTindeq] = useState<string>(
    metrics.strength.tindeqMax > 0 ? String(metrics.strength.tindeqMax) : ''
  );
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLocalTindeq(metrics.strength.tindeqMax > 0 ? String(metrics.strength.tindeqMax) : '');
  }, [metrics.strength.tindeqMax]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const commitTindeq = (rawVal: string) => {
    const parsed = Number(rawVal);
    const safeVal = Number.isFinite(parsed) && parsed >= 0 && parsed <= 200 ? parsed : 0;
    if (safeVal !== metrics.strength.tindeqMax) {
      onUpdateStrength?.('tindeqMax', safeVal);
    }
  };

  const handleTindeqChange = (val: string) => {
    setLocalTindeq(val);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(() => {
      commitTindeq(val);
    }, 550);
  };

  const handleTindeqBlur = () => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    commitTindeq(localTindeq);
  };

  // Show exact Past 7 Calendar Days when active; if 0 load in past 7d but Strava history exists, display last 7 sessions chronologically
  const chartModel = useMemo(() => {
    const { days, totalLoad } = buildPast7DaysLoad(metrics.history);
    if (totalLoad > 0 || metrics.history.length === 0) {
      return {
        bars: days,
        badge: metrics.history.length > 0 ? `${totalLoad} · 7d` : 'Past 7 Days',
      };
    }

    const recentChronological = metrics.history
      .slice(0, 7)
      .reverse()
      .map((s, idx) => ({
        dayKey: s.id || `s-${idx}`,
        label: s.date,
        dateLabel: s.date,
        tss: s.tss || 0,
        sessionsCount: 1,
        titles: [s.title],
      }));
    const sum = recentChronological.reduce((acc, b) => acc + b.tss, 0);
    return {
      bars: recentChronological,
      badge: `${sum} · Últ. ${recentChronological.length}`,
    };
  }, [metrics.history]);

  const getTssColor = (tss: number) => {
    if (tss <= 0) return '#1e293b';
    if (tss >= 80) return '#f43f5e';
    if (tss >= 50) return '#f59e0b';
    if (tss >= 30) return '#14b8a6';
    return '#3b82f6';
  };

  const numericTindeq = Number(localTindeq) || 0;
  const effectiveWeight = weightKg > 0 ? weightKg : ATHLETE_DEFAULTS.weightKg;
  const target85Kg = numericTindeq > 0 ? (numericTindeq * 0.85).toFixed(1) : null;
  const bwRatioPct =
    numericTindeq > 0 ? Math.round((numericTindeq / effectiveWeight) * 100) : null;

  const pullUpSummary = useMemo(
    () => summarizePullUpCycle(pullUpLog, effectiveWeight),
    [pullUpLog, effectiveWeight]
  );

  return (
    <div className="border border-teal-500/30 bg-[#0e141d]/90 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-[0_0_25px_rgba(20,184,166,0.1)] flex flex-col gap-4 lg:gap-0 h-full overflow-y-auto lg:overflow-hidden custom-scrollbar backdrop-blur-md">
      {/* 1. TRAINING LOAD HEADER + CHART */}
      <div className="shrink-0">
        <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-teal-900/40 mb-3 sm:mb-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-400 shadow-[0_0_8px_#2dd4bf]" />
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white font-mono">
              Load & Recovery
            </h2>
          </div>
          <span
            className="text-[10px] uppercase font-mono text-teal-400/90 bg-teal-950/60 border border-teal-800/40 px-2 py-0.5 rounded whitespace-nowrap"
            title="Carga acumulada de entrenamiento"
          >
            {chartModel.badge}
          </span>
        </div>

        {/* Chronological Load Bar Chart (left -> right) */}
        <div className="h-24 sm:h-28 w-full relative lg:mb-3">
          {metrics.history.length === 0 ? (
            <div className="h-full w-full rounded-2xl bg-[#151e2b]/50 border border-teal-900/30 flex items-center justify-center text-[11px] font-mono text-slate-500 text-center px-4">
              Sin entrenamientos cargados. Sincroniza Strava para ver tu carga TSS.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartModel.bars} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 9, fill: '#64748b', fontFamily: 'monospace' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#0d9488',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '11px',
                  }}
                  formatter={(val: any, _name: any, props: any) => {
                    const titles: string[] = props?.payload?.titles || [];
                    const label =
                      titles.length > 0 ? titles.join(' + ') : 'Descanso / sin registro';
                    return [`${val} load`, label];
                  }}
                  labelFormatter={(label, payload) => {
                    const dateLabel = payload?.[0]?.payload?.dateLabel;
                    return dateLabel && dateLabel !== label
                      ? `${label} (${dateLabel})`
                      : String(label);
                  }}
                  cursor={{ fill: '#1e293b', opacity: 0.35 }}
                />
                <Bar dataKey="tss" radius={[4, 4, 0, 0]} minPointSize={3}>
                  {chartModel.bars.map((entry) => (
                    <Cell key={entry.dayKey} fill={getTssColor(entry.tss)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 2. RECENT SESSIONS — order-3 on mobile (below Strength), order-2 inner scroll on lg+ */}
      <div className="order-3 lg:order-2 flex flex-col lg:flex-1 lg:min-h-0">
        <div className="flex items-center justify-between mb-2 lg:hidden">
          <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
            Sesiones Recientes
          </span>
          {metrics.history.length > 0 ? (
            <span className="text-[10px] font-mono text-slate-500">
              {metrics.history.length} actividades
            </span>
          ) : null}
        </div>
        <div className="space-y-1.5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1 custom-scrollbar">
          {metrics.history.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-500 font-mono bg-[#151e2b]/40 rounded-xl border border-teal-900/20">
              No hay historial de actividades
            </div>
          ) : (
            metrics.history.map((item, idx) => {
              const isSelected = Boolean(
                item.id && metrics.activeSessionId && item.id === metrics.activeSessionId
              );
              return (
                <button
                  key={item.id || idx}
                  type="button"
                  onClick={() => onSelectSession(item)}
                  className={`w-full min-h-[48px] rounded-xl px-3 py-2 flex items-center justify-between transition-colors text-left border ${
                    isSelected
                      ? 'bg-teal-950/35 border-teal-400/60 shadow-[0_0_12px_rgba(20,184,166,0.12)]'
                      : 'bg-[#151e2b]/80 border-teal-900/30 hover:border-teal-500/40'
                  }`}
                >
                  <div className="flex flex-col min-w-0 mr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-400">{item.date}</span>
                      {item.type ? (
                        <span className="text-[10px] font-mono text-teal-400/80 uppercase">
                          · {item.type}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-sans font-medium text-slate-100 text-xs truncate leading-snug mt-0.5">
                      {item.title.replace(/^Sesión\s+/, '')}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-bold px-2 py-0.5 rounded-md text-[10px] ${
                      item.tss >= 80
                        ? 'bg-rose-950/60 text-rose-300'
                        : item.tss >= 50
                        ? 'bg-amber-950/60 text-amber-300'
                        : item.tss >= 30
                        ? 'bg-teal-950/60 text-teal-300'
                        : 'bg-blue-950/60 text-blue-300'
                    }`}
                  >
                    {item.tss} {item.tssSource || 'TSS'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 3. STRENGTH & CLIMBING HUB — order-2 on mobile (immediately visible), order-3 anchored at bottom on lg+ */}
      <div className="order-2 lg:order-3 pt-3 lg:mt-4 lg:pt-4 border-t border-teal-900/30 shrink-0">
        <div className="flex items-center gap-2 mb-3">
          <Mountain className="w-4 h-4 text-rose-400" />
          <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
            Strength & Boulder
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#1c1622] border border-rose-900/40 rounded-xl p-3 flex flex-col justify-center items-center group relative">
            <span className="text-[10px] text-slate-400 font-mono mb-1 text-center flex items-center gap-1">
              TINDEQ MAX
              {numericTindeq > 0 &&
                (isLoggedIn ? (
                  <span title="Guardado en tu cuenta en la nube">
                    <Cloud className="w-3.5 h-3.5 text-teal-400 cursor-help" />
                  </span>
                ) : (
                  <span title="Inicia sesión arriba para guardar este dato">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400 cursor-help" />
                  </span>
                ))}
            </span>
            <div className="flex items-end gap-1">
              <input
                type="number"
                min={0}
                max={200}
                step="0.5"
                inputMode="decimal"
                aria-label="Tindeq Max en kilogramos"
                value={localTindeq}
                onChange={(e) => handleTindeqChange(e.target.value)}
                onBlur={handleTindeqBlur}
                className="w-16 bg-transparent border-b border-rose-900/30 group-hover:border-rose-900/60 text-xl font-bold text-rose-400 font-mono text-center focus:outline-none focus:border-rose-500 transition-colors"
                placeholder="0"
              />
              <span className="text-[10px] text-rose-400/70 mb-0.5">kg</span>
            </div>
            <span className="text-[9px] text-slate-500 mt-1 font-mono">
              {metrics.strength.edgeSize}mm Edge
            </span>
            {target85Kg ? (
              <span
                className="text-[9px] text-rose-300/85 font-mono mt-0.5 text-center"
                title="Carga de trabajo al 85% y porcentaje respecto a tu peso corporal"
              >
                85%: {target85Kg}kg · {bwRatioPct}% BW
              </span>
            ) : null}
          </div>

          <div className="bg-[#1c1622] border border-rose-900/40 rounded-xl p-3 flex flex-col justify-center items-center">
            <span className="text-[10px] text-slate-400 font-mono mb-1 text-center">
              TENDON STATE
            </span>
            <div className="flex items-center gap-1.5 mt-1">
              {metrics.strength.readiness === 'Optimal' && (
                <Activity className="w-5 h-5 text-teal-400" />
              )}
              {metrics.strength.readiness === 'Recovering' && (
                <Activity className="w-5 h-5 text-amber-400" />
              )}
              {metrics.strength.readiness === 'Fatigued' && (
                <ShieldAlert className="w-5 h-5 text-rose-400" />
              )}
            </div>
            <span
              className={`text-[11px] font-bold mt-1.5 ${
                metrics.strength.readiness === 'Optimal'
                  ? 'text-teal-400'
                  : metrics.strength.readiness === 'Recovering'
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            >
              {metrics.strength.readiness === 'Optimal'
                ? 'Óptimo'
                : metrics.strength.readiness === 'Recovering'
                ? 'Recuperando'
                : 'Fatigado'}
            </span>
          </div>
        </div>

        {/* Weighted Pull-Ups Cycle Tracker Card */}
        <button
          type="button"
          onClick={onOpenPullUpModal}
          className="mt-2.5 w-full bg-[#1c1622] hover:bg-[#241b2c] border border-rose-900/40 hover:border-rose-500/50 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition-all text-left group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <Dumbbell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                  Pull-Ups Lastre
                </span>
                {pullUpSummary.latestElbowStatus !== 'none' ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-400"
                    title="Molestia reportada en codo/hombro"
                  />
                ) : null}
              </div>
              {pullUpSummary.latest ? (
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-xs font-bold font-mono text-rose-300">
                    1RM {pullUpSummary.best1RmAddedKg >= 0 ? '+' : ''}
                    {pullUpSummary.best1RmAddedKg}kg
                  </span>
                  <span className="text-[10px] font-mono text-teal-400">
                    ({pullUpSummary.best1RmPercentBw}% BW)
                  </span>
                </div>
              ) : (
                <span className="text-[11px] font-sans text-slate-300 block truncate">
                  Registrar ciclo & calcular 1RM
                </span>
              )}
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-1 rounded-lg group-hover:bg-rose-500/25 transition-colors">
            <Plus className="w-3 h-3" />
            <span>Log</span>
          </span>
        </button>
      </div>
    </div>
  );
};
