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
  const capitalizedDay = day.charAt(0).toUpperCase() + day.slice(1);
  const dateFormatted = now.toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return {
    day: capitalizedDay,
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
    <header className="flex flex-col md:flex-row items-center justify-between gap-2.5 sm:gap-4 px-4 py-2.5 sm:px-6 sm:py-3.5 bg-[#0a0d14]/90 border-b border-slate-800/80 backdrop-blur-md text-slate-100 shrink-0 z-20">
      {/* Title Section */}
      <div className="flex flex-col items-center md:items-start text-center md:text-left min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-8 h-8 bg-teal-500/10 border border-teal-500/30 rounded-xl flex items-center justify-center text-teal-400 shadow-[0_0_12px_rgba(20,184,166,0.3)] shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight text-white font-mono">
            Apex <span className="text-teal-400 font-normal">//</span>{' '}
            <span className="font-sans">Performance</span>
          </h1>
        </div>
        <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 font-medium tracking-wide truncate max-w-[92vw] md:max-w-md lg:max-w-xl">
          Last Training Analysis:{' '}
          <span className="text-slate-200 font-semibold">{title}</span>
          {date ? (
            <span className="text-teal-400/90 font-mono ml-1.5">({date})</span>
          ) : null}
        </p>
      </div>

      {/* Profile, Date & Controls */}
      <div className="flex flex-wrap items-center justify-center md:justify-end gap-2 sm:gap-3.5">
        {/* Recuadro de Fecha Actual */}
        <div
          className="flex items-center gap-2 bg-[#121622] border border-teal-500/30 hover:border-teal-400/60 px-3 py-1.5 rounded-2xl text-xs shadow-[0_0_12px_rgba(20,184,166,0.08)] transition-all cursor-default group"
          title={`Fecha actual del sistema: ${currentDateState.fullText}`}
        >
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 group-hover:scale-105 transition-transform shrink-0">
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <div className="flex flex-col text-left">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
              <span className="text-[9px] uppercase tracking-wider text-teal-300 font-mono font-bold">
                Hoy · {currentDateState.day}
              </span>
            </div>
            <span className="text-[11px] sm:text-xs font-bold text-slate-100 font-mono tracking-tight capitalize">
              {currentDateState.dateFormatted}
            </span>
          </div>
        </div>

        {/* Dynamic Profile Reference Metrics (clickable to edit) */}
        <button
          type="button"
          onClick={() => onOpenSettings('profile')}
          title="Editar FTP, peso, FC Máx, agenda semanal y memoria de Apex"
          className="hidden sm:flex items-center gap-3.5 bg-[#121622] hover:bg-[#171d2e] border border-slate-800 hover:border-teal-500/40 px-3.5 py-1.5 rounded-2xl text-xs text-left transition-all"
        >
          <div>
            <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono block">
              FTP Ref
            </span>
            <span className="text-xs sm:text-sm font-bold text-teal-400 font-mono">
              {profile.ftp}W{' '}
              <span className="text-[10px] text-slate-400 font-normal">({wKg} w/kg)</span>
            </span>
          </div>
          <div className="h-5 w-px bg-slate-800" />
          <div>
            <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono block">
              FC Máx
            </span>
            <span className="text-xs sm:text-sm font-bold text-rose-400 font-mono">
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
              className="bg-[#fc4c02]/10 hover:bg-[#fc4c02]/20 text-[#fc4c02] border border-[#fc4c02]/30 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all shadow-[0_0_10px_rgba(252,76,2,0.1)] active:scale-95 disabled:opacity-50"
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
              className="bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-all shadow-[0_0_10px_rgba(20,184,166,0.1)] active:scale-95 disabled:opacity-50"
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
    </header>
  );
};
