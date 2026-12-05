import { useState, useEffect } from 'react';
import {
  Activity,
  Database,
  LogOut,
  Trash2,
  Loader2,
  Calendar,
  SlidersHorizontal,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AthleteProfile } from '../types';
import { SettingsTab } from './AthleteSettingsModal';

interface HeaderProps {
  title: string;
  date: string;
  profile: AthleteProfile;
  user: User | null;
  syncing: boolean;
  onSyncStrava: () => void;
  stravaConnected: boolean;
  onConnectStrava: () => void;
  onClearChat: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onLogout: () => void;
  onLogin: () => void;
}

const computeDateState = () => {
  const now = new Date();
  const day = now.toLocaleDateString('es-CL', { weekday: 'long' });
  const shortDay = now.toLocaleDateString('es-CL', { weekday: 'short' });
  const capitalizedDay = day.charAt(0).toUpperCase() + day.slice(1);
  const capitalizedShortDay = shortDay.charAt(0).toUpperCase() + shortDay.slice(1).replace('.', '');
  const dateFormatted = now.toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const compactDate = now.toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
  });
  return {
    day: capitalizedDay,
    compactLabel: `${capitalizedShortDay} ${compactDate.replace('.', '')}`,
    dateFormatted,
    fullText: now.toLocaleDateString('es-CL', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  };
};

export const Header = ({
  title,
  date,
  profile,
  user,
  syncing,
  onSyncStrava,
  stravaConnected,
  onConnectStrava,
  onClearChat,
  onOpenSettings,
  onLogout,
  onLogin,
}: HeaderProps) => {
  const [currentDateState, setCurrentDateState] = useState(computeDateState);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentDateState(computeDateState());
    }, 60000);
    return () => window.clearInterval(interval);
  }, []);

  const wKg =
    profile.weightKg > 0 ? (profile.ftp / profile.weightKg).toFixed(2) : '0.00';

  return (
    <header className="bg-[#0a0d14]/95 border-b border-slate-800/80 backdrop-blur-md text-slate-100 shrink-0 z-20 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 px-3 md:py-3.5 md:px-6">
      {/* MOBILE COMPACT SINGLE-ROW BAR (< md) — reclaims ~130px on iPhone */}
      <div className="flex md:hidden items-center justify-between gap-2 min-h-[40px]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 bg-teal-500/10 border border-teal-500/30 rounded-lg flex items-center justify-center text-teal-400 shadow-[0_0_10px_rgba(20,184,166,0.25)] shrink-0">
            <Activity className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-extrabold tracking-tight text-white font-mono whitespace-nowrap">
              Apex <span className="text-teal-400 font-normal">//</span>
            </span>
            <span
              className="inline-flex items-center gap-1 bg-[#121622] border border-teal-500/30 px-2 py-0.5 rounded-lg text-[10px] font-mono text-teal-300 whitespace-nowrap"
              title={currentDateState.fullText}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse shrink-0" />
              <span>{currentDateState.compactLabel}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!stravaConnected ? (
            <button
              type="button"
              onClick={onConnectStrava}
              disabled={syncing}
              aria-label="Conectar Strava"
              className="bg-[#fc4c02]/15 text-[#fc4c02] border border-[#fc4c02]/35 px-2.5 h-9 rounded-xl text-[11px] font-semibold font-mono flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Strava</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSyncStrava}
              disabled={syncing}
              aria-label="Sincronizar Strava"
              className="bg-teal-500/12 text-teal-300 border border-teal-500/35 px-2.5 h-9 rounded-xl text-[11px] font-semibold font-mono flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              <span>Sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenSettings('profile')}
            aria-label="Configurar perfil, agenda y memoria"
            className="bg-slate-800/80 text-slate-300 border border-slate-700/60 w-9 h-9 rounded-xl flex items-center justify-center active:scale-95"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {user ? (
            <button
              type="button"
              onClick={onLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-slate-800/70 border border-teal-500/30 active:scale-95"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt="Perfil"
                  className="w-6 h-6 rounded-full"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-[11px] font-bold font-mono text-teal-300">
                  {user.email?.[0].toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className="bg-teal-500/15 text-teal-300 border border-teal-500/35 px-2.5 h-9 rounded-xl text-[11px] font-mono font-bold active:scale-95"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* DESKTOP / TABLET FULL HEADER (md+) — 100% Master Prompt spec */}
      <div className="hidden md:flex items-center justify-between gap-4">
        {/* Title Section */}
        <div className="flex flex-col items-start text-left min-w-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-teal-500/10 border border-teal-500/30 rounded-xl flex items-center justify-center text-teal-400 shadow-[0_0_12px_rgba(20,184,166,0.3)] shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <h1 className="text-xl lg:text-2xl font-extrabold tracking-tight text-white font-mono">
              Apex <span className="text-teal-400 font-normal">//</span>{' '}
              <span className="font-sans">Performance</span>
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium tracking-wide truncate max-w-md lg:max-w-xl">
            Last Training Analysis:{' '}
            <span className="text-slate-200 font-semibold">{title}</span>
            {date ? (
              <span className="text-teal-400/90 font-mono ml-1.5">({date})</span>
            ) : null}
          </p>
        </div>

        {/* Profile, Date & Controls */}
        <div className="flex flex-wrap items-center justify-end gap-3.5">
          {/* Recuadro de Fecha Actual */}
          <div
            className="flex items-center gap-2.5 bg-[#121622] border border-teal-500/30 hover:border-teal-400/60 px-3.5 py-1.5 rounded-2xl text-xs shadow-[0_0_12px_rgba(20,184,166,0.08)] transition-all cursor-default group"
            title={`Fecha actual del sistema: ${currentDateState.fullText}`}
          >
            <div className="w-7 h-7 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 group-hover:scale-105 transition-transform shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <div className="flex flex-col text-left">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                <span className="text-[9px] uppercase tracking-wider text-teal-300 font-mono font-bold">
                  Hoy · {currentDateState.day}
                </span>
              </div>
              <span className="text-xs font-bold text-slate-100 font-mono tracking-tight capitalize">
                {currentDateState.dateFormatted}
              </span>
            </div>
          </div>

          {/* Dynamic Profile Reference Metrics */}
          <button
            type="button"
            onClick={() => onOpenSettings('profile')}
            title="Editar FTP, peso, FC Máx, agenda semanal y memoria de Apex"
            className="flex items-center gap-3.5 bg-[#121622] hover:bg-[#171d2e] border border-slate-800 hover:border-teal-500/40 px-3.5 py-1.5 rounded-2xl text-xs text-left transition-all"
          >
            <div>
              <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono block">
                FTP Ref
              </span>
              <span className="text-sm font-bold text-teal-400 font-mono">
                {profile.ftp}W{' '}
                <span className="text-[10px] text-slate-400 font-normal">({wKg} w/kg)</span>
              </span>
            </div>
            <div className="h-5 w-px bg-slate-800" />
            <div>
              <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono block">
                FC Máx
              </span>
              <span className="text-sm font-bold text-rose-400 font-mono">
                {profile.maxHr} BPM
              </span>
            </div>
          </button>

          {/* Sync & Action Buttons */}
          <div className="flex items-center gap-2">
            {!stravaConnected ? (
              <button
                type="button"
                onClick={onConnectStrava}
                disabled={syncing}
                className="bg-[#fc4c02]/10 hover:bg-[#fc4c02]/20 text-[#fc4c02] border border-[#fc4c02]/30 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-[0_0_10px_rgba(252,76,2,0.1)] active:scale-95 disabled:opacity-50"
                title="Conectar cuenta de Strava"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Connect Strava</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSyncStrava}
                disabled={syncing}
                className="bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-[0_0_10px_rgba(20,184,166,0.1)] active:scale-95 disabled:opacity-50"
                title="Sincronizar últimas sesiones de Strava"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
                ) : (
                  <Database className="w-3.5 h-3.5" />
                )}
                <span>Sync Strava</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenSettings('profile')}
              className="bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-teal-300 border border-slate-700/60 p-2 rounded-xl text-xs font-medium transition-all"
              title="Configurar perfil, agenda semanal y memoria de Apex"
              aria-label="Configurar perfil, agenda semanal y memoria de Apex"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClearChat}
              className="bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700/60 p-2 rounded-xl text-xs font-medium transition-all"
              title="Limpiar chat de Apex"
              aria-label="Limpiar chat de Apex"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            {user ? (
              <div className="flex items-center gap-2 ml-1 pl-2 border-l border-slate-800">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Perfil de Ignacio"
                    className="w-7 h-7 rounded-full border border-teal-500/30"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-300">
                    {user.email?.[0].toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-rose-400 border border-slate-700/60 p-1.5 rounded-lg text-xs font-medium transition-all"
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onLogin}
                className="bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ml-1"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
