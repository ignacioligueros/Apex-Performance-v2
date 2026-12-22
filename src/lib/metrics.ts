import {
  AthleteProfile,
  HistoricalSession,
  PullUpSession,
  TelemetryPoint,
  TssSource,
  WeeklySchedule,
  WorkoutMetrics,
} from '../types';

export const ATHLETE_DEFAULTS: AthleteProfile = {
  ftp: 225,
  weightKg: 79.6,
  maxHr: 191,
  restingHr: 52,
};

export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
  lunes: 'Oficina presencial (08:00 a 18:00)',
  martes: 'Oficina presencial (08:00 a 18:00) + Sesión de Boulder y Tindeq (20:00 a 22:00)',
  miercoles: 'Oficina presencial (08:00 a 18:00)',
  jueves: 'Home office (08:00 a 18:00) + Sesión de Boulder y Tindeq (20:00 a 22:00)',
  viernes: 'Home office media jornada (08:00 a 14:00)',
  sabado: 'Fondo largo de ciclismo (ruta o rodillo), trail running o escalada en roca',
  domingo: 'Fondo largo de ciclismo (ruta o rodillo), trail running o escalada en roca',
  notes: '',
};

export const FOOT_SPORTS = new Set(['Run', 'TrailRun', 'Walk', 'Hike', 'VirtualRun']);
export const TRAIL_SPORTS = new Set(['TrailRun', 'Hike']);

export const isFootSport = (sportType?: string): boolean => {
  return Boolean(sportType && FOOT_SPORTS.has(sportType));
};

export const isTrailSport = (sportType?: string): boolean => {
  return Boolean(sportType && TRAIL_SPORTS.has(sportType));
};

/**
 * Formats speed (m/s) into mm:ss/km pace without the "5:60" rounding bug.
 */
export const formatPace = (speedMs?: number): string => {
  if (!speedMs || speedMs <= 0.1) return '0:00';
  const totalSeconds = Math.round(1000 / speedMs);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Formats decimal min/km (e.g. 5.5 -> "5:30") for Recharts axis ticks & tooltips.
 */
export const formatPaceFromMinKm = (minPerKm?: number | null): string => {
  if (!minPerKm || !Number.isFinite(minPerKm) || minPerKm <= 0) return '--:--';
  const totalSeconds = Math.round(minPerKm * 60);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Estimates heart-rate-based TSS (hrTSS / Banister TRIMP proxy) when power data is absent.
 */
export const estimateHrTss = (
  movingTimeSec: number,
  avgHr: number,
  maxHr = ATHLETE_DEFAULTS.maxHr,
  restingHr = ATHLETE_DEFAULTS.restingHr
): number => {
  if (!movingTimeSec || !avgHr || maxHr <= restingHr) return 0;
  const hrr = Math.min(1, Math.max(0.2, (avgHr - restingHr) / (maxHr - restingHr)));
  const durationMin = movingTimeSec / 60;
  const trimp = durationMin * hrr * 0.64 * Math.exp(1.92 * hrr);
  const thresholdTrimpPerHour = 60 * 0.85 * 0.64 * Math.exp(1.92 * 0.85);
  return Math.max(5, Math.round((trimp / thresholdTrimpPerHour) * 100));
};

/**
 * Parses a raw Strava activity into a physiologically accurate HistoricalSession.
 */
export const parseStravaActivity = (
  act: any,
  profile: AthleteProfile = ATHLETE_DEFAULTS
): HistoricalSession => {
  const ftp = profile.ftp || ATHLETE_DEFAULTS.ftp;
  const maxHr = profile.maxHr || ATHLETE_DEFAULTS.maxHr;
  const restingHr = profile.restingHr || ATHLETE_DEFAULTS.restingHr;

  const startDate = act.start_date_local || act.start_date;
  const parsedDate = startDate ? new Date(startDate) : new Date();
  const dd = String(parsedDate.getDate()).padStart(2, '0');
  const mm = String(parsedDate.getMonth() + 1).padStart(2, '0');

  const avgPower = act.average_watts ? Math.round(act.average_watts) : 0;
  const normPower = act.weighted_average_watts ? Math.round(act.weighted_average_watts) : 0;
  const movingTime = act.moving_time || 0;
  const avgHr = act.average_heartrate ? Math.round(act.average_heartrate) : 0;
  const maxHrVal = act.max_heartrate ? Math.round(act.max_heartrate) : 0;

  // IF uses Normalized Power (NP / FTP); fall back to avgPower only when NP is unavailable
  const effectivePower = normPower || avgPower;
  const ifFactor = effectivePower > 0 && ftp > 0 ? Number((effectivePower / ftp).toFixed(2)) : 0;

  let tss = 0;
  let tssSource: TssSource = 'Est';

  if (normPower > 0 && movingTime > 0 && ftp > 0) {
    const exactIf = normPower / ftp;
    tss = Math.round(((movingTime * normPower * exactIf) / (ftp * 3600)) * 100);
    tssSource = 'TSS';
  } else if (act.suffer_score && act.suffer_score > 0) {
    tss = Math.round(act.suffer_score);
    tssSource = 'RE';
  } else if (avgHr > 0 && movingTime > 0) {
    tss = estimateHrTss(movingTime, avgHr, maxHr, restingHr);
    tssSource = 'hrTSS';
  } else if (movingTime > 0) {
    tss = Math.max(10, Math.round((movingTime / 3600) * 45));
    tssSource = 'Est';
  }

  return {
    id: String(act.id),
    date: `${dd}-${mm}`,
    startDateIso: act.start_date || undefined,
    title: act.name || 'Entrenamiento Strava',
    type: act.sport_type || act.type || 'Workout',
    distance: act.distance ? Number((act.distance / 1000).toFixed(2)) : 0,
    movingTime,
    elevation: act.total_elevation_gain ? Math.round(act.total_elevation_gain) : 0,
    avgPace: formatPace(act.average_speed),
    tss,
    tssSource,
    avgPower,
    normPower,
    ifFactor,
    avgHr,
    maxHr: maxHrVal,
  };
};

/**
 * Builds decimated telemetry points (max ~180 points) including power, HR, altitude, and smoothed pace.
 */
export const buildTelemetryPoints = (streams: any): TelemetryPoint[] => {
  const timeData: number[] | undefined = streams?.time?.data;
  if (!timeData || timeData.length === 0) return [];

  const wattsData: number[] | undefined = streams?.watts?.data;
  const hrData: number[] | undefined = streams?.heartrate?.data;
  const altData: number[] | undefined = streams?.altitude?.data;
  const velData: number[] | undefined = streams?.velocity_smooth?.data;
  const distData: number[] | undefined = streams?.distance?.data;

  const len = timeData.length;
  const targetPoints = 180;
  const step = Math.max(1, Math.ceil(len / targetPoints));

  const points: TelemetryPoint[] = [];

  for (let i = 0; i < len; i += step) {
    const winStart = Math.max(0, i - Math.floor(step / 2));
    const winEnd = Math.min(len - 1, i + Math.floor(step / 2));
    const count = winEnd - winStart + 1;

    let powerSum = 0;
    let hrSum = 0;
    let altSum = 0;
    let velSum = 0;
    let velCount = 0;

    for (let j = winStart; j <= winEnd; j++) {
      if (wattsData) powerSum += wattsData[j] || 0;
      if (hrData) hrSum += hrData[j] || 0;
      if (altData) altSum += altData[j] || 0;
      if (velData && velData[j] > 0.8) {
        velSum += velData[j];
        velCount++;
      }
    }

    let speedMs = velCount > 0 ? velSum / velCount : 0;
    if (!speedMs && distData && i > 0) {
      const prevIdx = Math.max(0, i - step);
      const dt = timeData[i] - timeData[prevIdx];
      const dd = distData[i] - distData[prevIdx];
      if (dt > 0 && dd > 0) speedMs = dd / dt;
    }

    let paceMinKm: number | null = null;
    if (speedMs > 0.8) {
      const rawPace = 1000 / (speedMs * 60);
      if (rawPace >= 2.5 && rawPace <= 12.0) {
        paceMinKm = Number(rawPace.toFixed(2));
      }
    }

    points.push({
      timeMin: Number((timeData[i] / 60).toFixed(1)),
      power: wattsData ? Math.round(powerSum / count) : 0,
      heartRate: hrData ? Math.round(hrSum / count) : 0,
      altitude: altData ? Math.round(altSum / count) : undefined,
      paceMinKm,
    });
  }

  return points;
};

export interface DailyLoadBar {
  dayKey: string;
  label: string;
  dateLabel: string;
  tss: number;
  sessionsCount: number;
  titles: string[];
}

/**
 * Aggregates historical sessions into the exact last 7 calendar days in chronological order (oldest -> today).
 */
export const buildPast7DaysLoad = (
  history: HistoricalSession[]
): { days: DailyLoadBar[]; totalLoad: number } => {
  const shortDays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const now = new Date();
  const buckets = new Map<string, DailyLoadBar>();
  const orderedKeys: string[] = [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - offset);

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const key = `${yyyy}-${mm}-${dd}`;
    orderedKeys.push(key);

    buckets.set(key, {
      dayKey: key,
      label: offset === 0 ? 'Hoy' : shortDays[d.getDay()],
      dateLabel: `${dd}-${mm}`,
      tss: 0,
      sessionsCount: 0,
      titles: [],
    });
  }

  for (const session of history) {
    let key: string | null = null;
    if (session.startDateIso) {
      const d = new Date(session.startDateIso);
      if (!Number.isNaN(d.getTime())) {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        key = `${yyyy}-${mm}-${dd}`;
      }
    } else if (session.date) {
      const match = Array.from(buckets.values()).find((b) => b.dateLabel === session.date);
      if (match) key = match.dayKey;
    }

    if (key && buckets.has(key)) {
      const bucket = buckets.get(key)!;
      bucket.tss += session.tss || 0;
      bucket.sessionsCount += 1;
      bucket.titles.push(session.title);
    }
  }

  const days = orderedKeys.map((k) => buckets.get(k)!);
  const totalLoad = days.reduce((acc, d) => acc + d.tss, 0);
  return { days, totalLoad };
};

export interface PullUpSetEvaluation {
  totalLoadKg: number;
  estimated1RmTotalKg: number;
  estimated1RmAddedKg: number;
  oneRmPercentBw: number;
  target85AddedKg: number;
  target90AddedKg: number;
  target75AddedKg: number;
  totalTonnageKg: number;
  benchmarkLabel: string;
}

/**
 * Evaluates a weighted pull-up set using total system mass (BodyWeight + Added Weight)
 * and the Epley 1RM equation (clamped at 12 reps to avoid endurance-set inflation).
 */
export const evaluatePullUpSet = (
  addedWeightKg: number,
  reps: number,
  sets: number,
  bodyWeightKg = ATHLETE_DEFAULTS.weightKg,
  referenceBodyWeightKg = bodyWeightKg
): PullUpSetEvaluation => {
  const bw = bodyWeightKg > 0 ? bodyWeightKg : ATHLETE_DEFAULTS.weightKg;
  const refBw = referenceBodyWeightKg > 0 ? referenceBodyWeightKg : bw;
  const safeAdded = Number.isFinite(addedWeightKg) ? addedWeightKg : 0;
  const safeReps = Math.max(1, Math.round(reps || 1));
  const safeSets = Math.max(1, Math.round(sets || 1));

  const totalLoadKg = Number((bw + safeAdded).toFixed(1));
  const effectiveReps = Math.min(safeReps, 12);
  const estimated1RmTotalKg =
    effectiveReps <= 1
      ? totalLoadKg
      : Number((totalLoadKg * (1 + effectiveReps / 30)).toFixed(1));

  const estimated1RmAddedKg = Number((estimated1RmTotalKg - refBw).toFixed(1));
  const oneRmPercentBw = Number(((estimated1RmTotalKg / refBw) * 100).toFixed(1));

  const target85AddedKg = Number((estimated1RmTotalKg * 0.85 - refBw).toFixed(1));
  const target90AddedKg = Number((estimated1RmTotalKg * 0.9 - refBw).toFixed(1));
  const target75AddedKg = Number((estimated1RmTotalKg * 0.75 - refBw).toFixed(1));
  const totalTonnageKg = Math.round(safeSets * safeReps * totalLoadKg);

  let benchmarkLabel = 'Base inicial';
  if (oneRmPercentBw >= 160) benchmarkLabel = 'Élite tracción (~V9+)';
  else if (oneRmPercentBw >= 145) benchmarkLabel = 'Muy fuerte (~V8–V9)';
  else if (oneRmPercentBw >= 130) benchmarkLabel = 'Avanzado (~V6–V8)';
  else if (oneRmPercentBw >= 115) benchmarkLabel = 'Base sólida (~V4–V6)';

  return {
    totalLoadKg,
    estimated1RmTotalKg,
    estimated1RmAddedKg,
    oneRmPercentBw,
    target85AddedKg,
    target90AddedKg,
    target75AddedKg,
    totalTonnageKg,
    benchmarkLabel,
  };
};

export interface PullUpCycleSummary {
  totalSessions: number;
  sessionsLast7Days: number;
  latest: (PullUpSession & PullUpSetEvaluation) | null;
  best1RmAddedKg: number;
  best1RmPercentBw: number;
  best1RmTotalKg: number;
  target85AddedKg: number;
  target90AddedKg: number;
  target75AddedKg: number;
  benchmarkLabel: string;
  deltaPercentBw: number | null;
  latestElbowStatus: 'none' | 'mild' | 'moderate';
  progressionSeries: {
    date: string;
    shortDate: string;
    addedWeightKg: number;
    oneRmPercentBw: number;
    estimated1RmAddedKg: number;
    setsReps: string;
  }[];
}

export const summarizePullUpCycle = (
  log: PullUpSession[],
  currentWeightKg = ATHLETE_DEFAULTS.weightKg
): PullUpCycleSummary => {
  const refBw = currentWeightKg > 0 ? currentWeightKg : ATHLETE_DEFAULTS.weightKg;
  if (!log || log.length === 0) {
    return {
      totalSessions: 0,
      sessionsLast7Days: 0,
      latest: null,
      best1RmAddedKg: 0,
      best1RmPercentBw: 0,
      best1RmTotalKg: 0,
      target85AddedKg: 0,
      target90AddedKg: 0,
      target75AddedKg: 0,
      benchmarkLabel: 'Sin registros',
      deltaPercentBw: null,
      latestElbowStatus: 'none',
      progressionSeries: [],
    };
  }

  // Sort chronologically (oldest -> newest)
  const chronological = [...log].sort((a, b) => a.date.localeCompare(b.date));
  const evaluated = chronological.map((entry) => ({
    ...entry,
    ...evaluatePullUpSet(entry.addedWeightKg, entry.reps, entry.sets, entry.bodyWeightKg, refBw),
  }));

  const latest = evaluated[evaluated.length - 1];
  const first = evaluated[0];

  const best = evaluated.reduce((acc, item) =>
    item.estimated1RmTotalKg > acc.estimated1RmTotalKg ? item : acc
  );

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setHours(0, 0, 0, 0);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const sessionsLast7Days = evaluated.filter((item) => {
    const parsed = new Date(`${item.date}T12:00:00`);
    return !Number.isNaN(parsed.getTime()) && parsed >= sevenDaysAgo;
  }).length;

  const deltaPercentBw =
    evaluated.length >= 2
      ? Number((latest.oneRmPercentBw - first.oneRmPercentBw).toFixed(1))
      : null;

  const progressionSeries = evaluated.slice(-12).map((item) => {
    const parts = item.date.split('-');
    const shortDate = parts.length === 3 ? `${parts[2]}-${parts[1]}` : item.date;
    return {
      date: item.date,
      shortDate,
      addedWeightKg: item.addedWeightKg,
      oneRmPercentBw: item.oneRmPercentBw,
      estimated1RmAddedKg: item.estimated1RmAddedKg,
      setsReps: `${item.sets}×${item.reps}`,
    };
  });

  return {
    totalSessions: evaluated.length,
    sessionsLast7Days,
    latest,
    best1RmAddedKg: best.estimated1RmAddedKg,
    best1RmPercentBw: best.oneRmPercentBw,
    best1RmTotalKg: best.estimated1RmTotalKg,
    target85AddedKg: best.target85AddedKg,
    target90AddedKg: best.target90AddedKg,
    target75AddedKg: best.target75AddedKg,
    benchmarkLabel: best.benchmarkLabel,
    deltaPercentBw,
    latestElbowStatus: latest.elbowPain || 'none',
    progressionSeries,
  };
};

/**
 * Produces a token-efficient physiological summary for Gemini instead of sending 200 raw telemetry points.
 */
export const buildCompactMetricsForAI = (
  metrics: WorkoutMetrics,
  profile: AthleteProfile = ATHLETE_DEFAULTS,
  pullUpLog: PullUpSession[] = []
) => {
  const telemetry = metrics.telemetryData || [];
  const validPower = telemetry.map((p) => p.power).filter((v) => v > 0);
  const validHr = telemetry.map((p) => p.heartRate).filter((v) => v > 0);
  const validAlt = telemetry.map((p) => p.altitude).filter((v): v is number => typeof v === 'number');
  const validPace = telemetry
    .map((p) => p.paceMinKm)
    .filter((v): v is number => typeof v === 'number' && v > 0);

  let cardiacDriftPct: number | null = null;
  if (validHr.length >= 10) {
    const mid = Math.floor(validHr.length / 2);
    const firstHalfAvg = validHr.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const secondHalfAvg = validHr.slice(mid).reduce((a, b) => a + b, 0) / (validHr.length - mid);
    if (firstHalfAvg > 0) {
      cardiacDriftPct = Number((((secondHalfAvg - firstHalfAvg) / firstHalfAvg) * 100).toFixed(1));
    }
  }

  const { totalLoad } = buildPast7DaysLoad(metrics.history || []);
  const tindeqMax = metrics.strength?.tindeqMax || 0;
  const weightKg = profile.weightKg || ATHLETE_DEFAULTS.weightKg;
  const pullUpSummary = summarizePullUpCycle(pullUpLog, weightKg);

  return {
    activeSession: {
      title: metrics.title,
      date: metrics.date,
      type: metrics.type,
      distanceKm: metrics.distance || 0,
      movingTimeMin: metrics.movingTime ? Math.round(metrics.movingTime / 60) : 0,
      elevationGainM: metrics.elevation || 0,
      avgPace: metrics.avgPace || '0:00',
      avgPowerW: metrics.avgPower,
      normPowerW: metrics.normPower,
      ifFactor: metrics.ifFactor,
      load: metrics.tss,
      loadMetric: metrics.tssSource || 'TSS',
      avgHr: metrics.avgHr,
      maxHr: metrics.maxHr,
    },
    telemetryHighlights:
      telemetry.length > 0
        ? {
            samplesAnalyzed: telemetry.length,
            peakPowerW: validPower.length ? Math.max(...validPower) : 0,
            cardiacDriftPct,
            minAltitudeM: validAlt.length ? Math.min(...validAlt) : null,
            maxAltitudeM: validAlt.length ? Math.max(...validAlt) : null,
            fastestPace: validPace.length ? formatPaceFromMinKm(Math.min(...validPace)) : null,
          }
        : null,
    weeklyLoad7Days: totalLoad,
    strength: {
      tindeqMaxUnilateralKg: tindeqMax,
      target85Kg: tindeqMax > 0 ? Number((tindeqMax * 0.85).toFixed(1)) : 0,
      tindeqSingleArmBwPct: tindeqMax > 0 ? Math.round((tindeqMax / weightKg) * 100) : 0,
      edgeSizeMm: metrics.strength?.edgeSize || 20,
      readiness: metrics.strength?.readiness || 'Optimal',
    },
    weightedPullUps:
      pullUpSummary.totalSessions > 0
        ? {
            totalSessionsLogged: pullUpSummary.totalSessions,
            sessionsLast7Days: pullUpSummary.sessionsLast7Days,
            best1RmAddedKg: pullUpSummary.best1RmAddedKg,
            best1RmTotalKg: pullUpSummary.best1RmTotalKg,
            best1RmPercentBw: pullUpSummary.best1RmPercentBw,
            benchmark: pullUpSummary.benchmarkLabel,
            workingTargetsAddedKg: {
              neuralStrength85Pct: pullUpSummary.target85AddedKg,
              heavyPeak90Pct: pullUpSummary.target90AddedKg,
              volumeCapacity75Pct: pullUpSummary.target75AddedKg,
            },
            cycleDeltaPercentBw: pullUpSummary.deltaPercentBw,
            latestElbowStatus: pullUpSummary.latestElbowStatus,
            recentSessions: [...pullUpLog]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 6)
              .map((s) => ({
                date: s.date,
                addedWeightKg: s.addedWeightKg,
                bodyWeightKg: s.bodyWeightKg,
                sets: s.sets,
                reps: s.reps,
                rir: s.rir,
                grip: s.grip,
                elbowPain: s.elbowPain || 'none',
                notes: s.notes || undefined,
              })),
          }
        : null,
    recentHistory: (metrics.history || []).slice(0, 10).map((s) => ({
      date: s.date,
      title: s.title,
      type: s.type,
      distanceKm: s.distance || 0,
      movingTimeMin: s.movingTime ? Math.round(s.movingTime / 60) : 0,
      elevationGainM: s.elevation || 0,
      avgPace: s.avgPace,
      load: s.tss,
      loadMetric: s.tssSource || 'TSS',
      avgPowerW: s.avgPower || 0,
      normPowerW: s.normPower || 0,
      avgHr: s.avgHr || 0,
    })),
  };
};
