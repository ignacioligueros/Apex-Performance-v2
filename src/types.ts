export type TssSource = 'TSS' | 'RE' | 'hrTSS' | 'Est';

export type PullUpGrip = 'prono' | 'neutro' | 'anillas' | 'supino';
export type ElbowStatus = 'none' | 'mild' | 'moderate';

export interface PullUpSession {
  id: string;
  date: string; // YYYY-MM-DD
  addedWeightKg: number;
  bodyWeightKg: number;
  sets: number;
  reps: number;
  rir?: number;
  grip: PullUpGrip;
  elbowPain?: ElbowStatus;
  notes?: string;
}

export interface AthleteProfile {
  ftp: number;
  weightKg: number;
  maxHr: number;
  restingHr: number;
}

export interface WeeklySchedule {
  lunes: string;
  martes: string;
  miercoles: string;
  jueves: string;
  viernes: string;
  sabado: string;
  domingo: string;
  notes?: string;
}

export interface AthleteMemory {
  summary: string;
  updatedAt: string;
  messagesCovered: number;
}

export interface IntervalData {
  name: string;
  watts: number;
  durationMin: number;
  type?: 'ramp' | 'work' | 'recovery';
}

export interface TelemetryPoint {
  timeMin: number;
  power: number;
  heartRate: number;
  altitude?: number;
  paceMinKm?: number | null;
}

export interface HistoricalSession {
  id?: string;
  date: string;
  startDateIso?: string;
  title: string;
  type?: string;
  distance?: number;
  movingTime?: number;
  elevation?: number;
  avgPace?: string;
  tss: number;
  tssSource?: TssSource;
  avgPower?: number;
  normPower?: number;
  ifFactor?: number;
  avgHr?: number;
  maxHr?: number;
}

export interface StrengthMetrics {
  tindeqMax: number;
  edgeSize: number;
  readiness: 'Optimal' | 'Fatigued' | 'Recovering';
}

export interface WorkoutMetrics {
  activeSessionId?: string;
  title: string;
  date: string;
  startDateIso?: string;
  type?: string;
  distance?: number;
  movingTime?: number;
  elevation?: number;
  avgPace?: string;
  avgPower: number;
  normPower: number;
  tss: number;
  tssSource?: TssSource;
  ifFactor: number;
  avgHr: number;
  maxHr: number;
  verdict: string;
  intervals: IntervalData[];
  telemetryData: TelemetryPoint[];
  history: HistoricalSession[];
  strength: StrengthMetrics;
}

export interface ChatMessage {
  role: 'user' | 'model';
  parts: { text: string }[];
  createdAt?: string;
}

export interface StravaTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  updatedAt?: string;
}

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
  durationMs?: number;
}
