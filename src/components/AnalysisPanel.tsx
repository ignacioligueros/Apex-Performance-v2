import { useState, useEffect, useMemo } from 'react';
import { WorkoutMetrics } from '../types';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { ShieldCheck, Loader2, RefreshCw } from 'lucide-react';
import Markdown from 'react-markdown';
import { formatPaceFromMinKm, isFootSport, isTrailSport } from '../lib/metrics';

interface AnalysisPanelProps {
  metrics: WorkoutMetrics;
  loading: boolean;
  onRequestAnalysis: () => void;
}

type ChartPrimaryMode = 'power' | 'pace' | 'altitude';

export const AnalysisPanel = ({ metrics, loading, onRequestAnalysis }: AnalysisPanelProps) => {
  const footSport = isFootSport(metrics.type);
  const trailSport = isTrailSport(metrics.type);

  const availability = useMemo(() => {
    const data = metrics.telemetryData || [];
    return {
      power: data.some((p) => p.power > 0),
      pace: data.some((p) => typeof p.paceMinKm === 'number' && p.paceMinKm > 0),
      altitude: data.some((p) => typeof p.altitude === 'number'),
      hr: data.some((p) => p.heartRate > 0),
    };
  }, [metrics.telemetryData]);

  const defaultMode: ChartPrimaryMode = useMemo(() => {
    if (!footSport && availability.power) return 'power';
    if (trailSport && availability.altitude) return 'altitude';
    if (footSport && availability.pace) return 'pace';
    if (footSport && availability.altitude) return 'altitude';
    if (availability.power) return 'power';
    if (availability.altitude) return 'altitude';
    if (availability.pace) return 'pace';
    return 'power';
  }, [footSport, trailSport, availability]);

  const [chartMode, setChartMode] = useState<ChartPrimaryMode>(defaultMode);

  useEffect(() => {
    setChartMode(defaultMode);
  }, [defaultMode, metrics.activeSessionId, metrics.title]);

  const availableModes = useMemo(() => {
    const modes: { id: ChartPrimaryMode; label: string }[] = [];
    if (availability.power) modes.push({ id: 'power', label: 'Power' });
    if (availability.pace) modes.push({ id: 'pace', label: 'Ritmo' });
    if (availability.altitude) modes.push({ id: 'altitude', label: 'Altitud' });
    return modes;
  }, [availability]);

  const primaryConfig = useMemo(() => {
    if (chartMode === 'pace') {
      return {
        dataKey: 'paceMinKm',
        label: 'Pace (min/km)',
        name: 'Ritmo',
        color: '#f87171',
        reversed: true,
        domain: ['dataMin - 0.3', 'dataMax + 0.3'] as [string, string],
        tickFormatter: (v: number) => formatPaceFromMinKm(v),
        tooltipFormatter: (v: any) => [`${formatPaceFromMinKm(Number(v))}/km`, 'Ritmo'],
      };
    }
    if (chartMode === 'altitude') {
      return {
        dataKey: 'altitude',
        label: 'Altitude (m)',
        name: 'Altitud',
        color: '#f87171',
        reversed: false,
        domain: ['dataMin - 15', 'dataMax + 15'] as [string, string],
        tickFormatter: (v: number) => `${Math.round(v)}`,
        tooltipFormatter: (v: any) => [`${Math.round(Number(v))} m`, 'Altitud'],
      };
    }
    return {
      dataKey: 'power',
      label: 'Power (W)',
      name: 'Potencia',
      color: '#f87171',
      reversed: false,
      domain: [0, 'dataMax + 25'] as [number, string],
      tickFormatter: (v: number) => `${Math.round(v)}`,
      tooltipFormatter: (v: any) => [`${Math.round(Number(v))} W`, 'Potencia'],
    };
  }, [chartMode]);

  const showPrimarySeries =
    (chartMode === 'power' && availability.power) ||
    (chartMode === 'pace' && availability.pace) ||
    (chartMode === 'altitude' && availability.altitude);

  return (
    <div className="border border-rose-500/30 bg-[#171118]/90 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-[0_0_25px_rgba(244,63,94,0.1)] flex flex-col gap-4 h-full overflow-y-auto lg:overflow-hidden custom-scrollbar backdrop-blur-md">
      <div className="shrink-0">
        {/* Header */}
        <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-rose-900/40 mb-3 sm:mb-4 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white font-mono truncate">
              Performance Analysis
            </h2>
          </div>
          <span className="text-[10px] uppercase font-mono text-rose-400/80 bg-rose-950/60 border border-rose-800/40 px-2 py-0.5 rounded shrink-0">
            AI Diagnostics
          </span>
        </div>

        {/* Active session badge shown cleanly on mobile (since mobile header is compact) */}
        <div className="md:hidden mb-3 bg-[#1f1520]/80 border border-rose-900/35 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-xs font-sans font-semibold text-slate-100 truncate">
            {metrics.title}
          </span>
          {metrics.date ? (
            <span className="text-[10px] font-mono text-teal-300 shrink-0">
              {metrics.date}
            </span>
          ) : null}
        </div>

        {/* Adaptive Dual Telemetry Chart */}
        <div className="bg-[#120d13]/80 border border-rose-950/60 rounded-2xl p-3 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs font-mono mb-2">
            <div className="flex items-center gap-3.5">
              {showPrimarySeries ? (
                <div className="flex items-center gap-1.5 text-rose-400">
                  <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                  <span>{primaryConfig.label}</span>
                </div>
              ) : null}
              {availability.hr || !showPrimarySeries ? (
                <div className="flex items-center gap-1.5 text-sky-400">
                  <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                  <span>Heart Rate (bpm)</span>
                </div>
              ) : null}
            </div>

            {availableModes.length > 1 ? (
              <div
                className="flex items-center gap-1 bg-[#1b121c] border border-rose-950/80 rounded-lg p-0.5"
                role="tablist"
                aria-label="Métrica del gráfico de telemetría"
              >
                {availableModes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={chartMode === mode.id}
                    onClick={() => setChartMode(mode.id)}
                    className={`px-2 py-1 rounded-md text-[10px] font-mono transition-colors ${
                      chartMode === mode.id
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {!metrics.telemetryData || metrics.telemetryData.length === 0 ? (
            <div className="h-40 sm:h-44 w-full flex items-center justify-center text-slate-500 font-mono text-xs text-center px-4">
              {metrics.avgPower === 0 && metrics.history.length === 0
                ? 'Conecta y sincroniza Strava para cargar la telemetría y gráficos de tu entrenamiento.'
                : 'Sin telemetría detallada segundo a segundo para esta sesión.'}
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={metrics.telemetryData}
                  margin={{ top: 6, right: 4, left: -14, bottom: 0 }}
                >
                  <XAxis
                    dataKey="timeMin"
                    stroke="#475569"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    unit="m"
                  />
                  {showPrimarySeries ? (
                    <YAxis
                      yAxisId="primary"
                      reversed={primaryConfig.reversed}
                      domain={primaryConfig.domain}
                      stroke={primaryConfig.color}
                      tick={{ fontSize: 10, fill: primaryConfig.color }}
                      tickFormatter={primaryConfig.tickFormatter}
                      width={42}
                    />
                  ) : null}
                  {availability.hr ? (
                    <YAxis
                      yAxisId="hr"
                      orientation={showPrimarySeries ? 'right' : 'left'}
                      domain={['dataMin - 10', 'dataMax + 8']}
                      stroke="#38bdf8"
                      tick={{ fontSize: 10, fill: '#38bdf8' }}
                      width={36}
                    />
                  ) : null}
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#e11d48',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    labelFormatter={(label) => `Minuto ${label}`}
                    formatter={(val: any, name: any) => {
                      if (name === 'Heart Rate') return [`${Math.round(Number(val))} bpm`, 'FC'];
                      return primaryConfig.tooltipFormatter(val);
                    }}
                  />
                  {showPrimarySeries ? (
                    <Line
                      yAxisId="primary"
                      type="monotone"
                      dataKey={primaryConfig.dataKey}
                      stroke={primaryConfig.color}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, fill: primaryConfig.color }}
                      connectNulls
                      name={primaryConfig.name}
                    />
                  ) : null}
                  {availability.hr ? (
                    <Line
                      yAxisId="hr"
                      type="monotone"
                      dataKey="heartRate"
                      stroke="#38bdf8"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, fill: '#38bdf8' }}
                      connectNulls
                      name="Heart Rate"
                    />
                  ) : null}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Key Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {footSport ? (
            <>
              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  Avg Pace
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-white">
                  {metrics.avgPace || '0:00'}/km
                </span>
              </div>

              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  Distance
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-white">
                  {metrics.distance || 0} km
                </span>
              </div>

              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  Elevation
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-rose-300">
                  +{metrics.elevation || 0} m
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  Avg Power
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-white">
                  {metrics.avgPower} W
                </span>
              </div>

              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  Norm Power
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-white">
                  {metrics.normPower} W
                </span>
              </div>

              <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
                  IF Factor
                </span>
                <span className="text-base sm:text-lg font-bold font-mono text-rose-300">
                  {metrics.ifFactor}
                </span>
              </div>
            </>
          )}

          <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
            <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
              {metrics.tssSource && metrics.tssSource !== 'TSS'
                ? `Load (${metrics.tssSource})`
                : 'TSS Load'}
            </span>
            <span className="text-base sm:text-lg font-bold font-mono text-teal-300">
              {metrics.tss}
            </span>
          </div>

          <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
            <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
              Avg HR
            </span>
            <span className="text-base sm:text-lg font-bold font-mono text-sky-300">
              {metrics.avgHr} bpm
            </span>
          </div>

          <div className="bg-[#1f1520] border border-rose-900/40 rounded-xl p-2.5 sm:p-3 text-center">
            <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">
              Max HR
            </span>
            <span className="text-base sm:text-lg font-bold font-mono text-rose-400">
              {metrics.maxHr} bpm
            </span>
          </div>
        </div>
      </div>

      {/* Verdict / Evaluation Card — expands naturally on mobile, inner scroll on lg+ */}
      {metrics.verdict || loading ? (
        <div className="bg-[#211521] border border-rose-900/50 rounded-2xl p-4 space-y-3 lg:flex-1 lg:min-h-0 lg:overflow-y-auto custom-scrollbar relative">
          <div className="flex items-center gap-2 text-rose-400 font-mono text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4 text-rose-400" />
            <span>Veredicto Apex</span>
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin ml-auto text-rose-500" />
            ) : (
              <button
                type="button"
                onClick={onRequestAnalysis}
                className="ml-auto text-rose-500/60 hover:text-rose-400 transition-colors p-1"
                title="Regenerar análisis"
                aria-label="Regenerar análisis de Apex"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-[14px] sm:text-sm text-slate-200 leading-relaxed font-sans markdown-body">
            {metrics.verdict ? (
              <Markdown>{metrics.verdict}</Markdown>
            ) : (
              <span className="text-slate-500 italic">
                Generando análisis profundo de la sesión...
              </span>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onRequestAnalysis}
          disabled={loading}
          className="w-full mt-auto bg-[#211521] hover:bg-rose-950/60 border border-rose-900/50 hover:border-rose-500/50 rounded-2xl p-4 flex flex-col items-center justify-center gap-1.5 transition-all group disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          <div className="flex items-center gap-2 text-rose-400 font-mono text-xs font-bold uppercase tracking-wider group-hover:text-rose-300">
            <ShieldCheck className="w-4 h-4" />
            <span>Solicitar Análisis de Apex</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 group-hover:text-slate-300 leading-relaxed font-sans text-center transition-colors">
            Generar un diagnóstico detallado usando IA para esta sesión.
          </p>
        </button>
      )}
    </div>
  );
};
