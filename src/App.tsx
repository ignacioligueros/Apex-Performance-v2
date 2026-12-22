import { useState, useEffect, useCallback, useRef } from 'react';
import { Activity, BarChart3, MessageSquare } from 'lucide-react';
import { Header } from './components/Header';
import { AthleteHubPanel } from './components/AthleteHubPanel';
import { AnalysisPanel } from './components/AnalysisPanel';
import { ChatPanel } from './components/ChatPanel';
import { ToastContainer } from './components/ToastContainer';
import { ConfirmDialog } from './components/ConfirmDialog';
import { AthleteSettingsModal, SettingsTab, ActionResult } from './components/AthleteSettingsModal';
import { PullUpModal } from './components/PullUpModal';
import { defaultWorkoutMetrics } from './data/mockWorkout';
import {
  AthleteMemory,
  AthleteProfile,
  ChatMessage,
  HistoricalSession,
  PullUpSession,
  StrengthMetrics,
  ToastItem,
  ToastVariant,
  WeeklySchedule,
  WorkoutMetrics,
} from './types';
import { initAuth, googleSignIn, logout, getFirebaseIdToken } from './lib/auth';
import {
  ATHLETE_DEFAULTS,
  DEFAULT_WEEKLY_SCHEDULE,
  buildCompactMetricsForAI,
  buildTelemetryPoints,
  isFootSport,
  parseStravaActivity,
} from './lib/metrics';
import {
  clearStravaTokens,
  getValidStravaAccessToken,
  loadCloudStravaTokens,
  loadLocalStravaTokens,
  saveStravaTokens,
} from './lib/stravaTokens';
import { User } from 'firebase/auth';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from './lib/firebase';

type MobileTab = 'hub' | 'analysis' | 'chat';

export default function App() {
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [summarizingMemory, setSummarizingMemory] = useState(false);

  // Auth & AI Model state
  const [needsAuth, setNeedsAuth] = useState(true);
  const [aiModel, setAiModel] = useState('gemini-2.5-flash');
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Dynamic Athlete Profile, Weekly Schedule & Living Memory (P3)
  const [profile, setProfile] = useState<AthleteProfile>(ATHLETE_DEFAULTS);
  const profileRef = useRef<AthleteProfile>(profile);
  profileRef.current = profile;

  const [weeklySchedule, setWeeklySchedule] = useState<WeeklySchedule>(DEFAULT_WEEKLY_SCHEDULE);
  const scheduleRef = useRef<WeeklySchedule>(weeklySchedule);
  scheduleRef.current = weeklySchedule;

  const [athleteMemory, setAthleteMemory] = useState<AthleteMemory | null>(null);
  const memoryRef = useRef<AthleteMemory | null>(athleteMemory);
  memoryRef.current = athleteMemory;

  // Weighted Pull-Ups Cycle Log
  const [pullUpLog, setPullUpLog] = useState<PullUpSession[]>([]);
  const pullUpLogRef = useRef<PullUpSession[]>(pullUpLog);
  pullUpLogRef.current = pullUpLog;

  // Strava State
  const [stravaConnected, setStravaConnected] = useState(false);
  const autoSyncedRef = useRef(false);

  // Mobile Tab Navigation (< lg)
  const [activeMobileTab, setActiveMobileTab] = useState<MobileTab>('hub');

  // Notifications & Modals
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('profile');
  const [pullUpModalOpen, setPullUpModalOpen] = useState(false);

  // Active Telemetry Metrics & Chat State
  const [metrics, setMetrics] = useState<WorkoutMetrics>(defaultWorkoutMetrics);
  const metricsRef = useRef<WorkoutMetrics>(metrics);
  metricsRef.current = metrics;

  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isChatLoaded, setIsChatLoaded] = useState(false);

  const addToast = useCallback(
    (message: string, variant: ToastVariant = 'info', title?: string, durationMs?: number) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant, title, durationMs }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const openSettings = useCallback((tab: SettingsTab = 'profile') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const fetchStravaStreams = useCallback(async (activityId: string, retried = false) => {
    try {
      const token = await getValidStravaAccessToken(userRef.current?.uid || null, retried);
      if (!token) return;

      const response = await fetch(`/api/strava/activities/${activityId}/streams`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401 && !retried) {
        await fetchStravaStreams(activityId, true);
        return;
      }
      if (!response.ok) return;

      const streams = await response.json();
      const telemetryPoints = buildTelemetryPoints(streams);

      setMetrics((prev) => {
        if (prev.activeSessionId && prev.activeSessionId !== activityId) return prev;
        return {
          ...prev,
          telemetryData: telemetryPoints,
        };
      });
    } catch (err) {
      console.error('Error fetching streams:', err);
    }
  }, []);

  const handleStravaSync = useCallback(
    async (retried = false) => {
      setSyncing(true);
      try {
        const token = await getValidStravaAccessToken(userRef.current?.uid || null, retried);
        if (!token) {
          setStravaConnected(false);
          addToast(
            'Tu sesión de Strava expiró. Conecta Strava nuevamente para sincronizar.',
            'warning',
            'Strava'
          );
          return;
        }

        const response = await fetch('/api/strava/activities', {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          if (!retried) {
            await handleStravaSync(true);
            return;
          }
          setStravaConnected(false);
          await clearStravaTokens(userRef.current?.uid || null);
          addToast(
            'La sesión de Strava expiró y no se pudo renovar. Vuelve a conectar Strava.',
            'warning',
            'Strava'
          );
          return;
        }

        if (!response.ok) throw new Error('No se pudieron obtener las actividades de Strava.');

        const activities = await response.json();
        if (!Array.isArray(activities) || activities.length === 0) {
          addToast('No se encontraron actividades recientes en Strava.', 'info', 'Strava');
          return;
        }

        const parsedHistory: HistoricalSession[] = activities.map((act: any) =>
          parseStravaActivity(act, profileRef.current)
        );
        const latest = parsedHistory[0];

        setMetrics((prev) => ({
          ...prev,
          activeSessionId: latest.id,
          title: latest.title,
          date: latest.date,
          startDateIso: latest.startDateIso,
          type: latest.type,
          distance: latest.distance,
          movingTime: latest.movingTime,
          elevation: latest.elevation,
          avgPace: latest.avgPace,
          avgPower: latest.avgPower ?? 0,
          normPower: latest.normPower ?? 0,
          tss: latest.tss ?? 0,
          tssSource: latest.tssSource,
          ifFactor: latest.ifFactor ?? 0,
          avgHr: latest.avgHr ?? 0,
          maxHr: latest.maxHr ?? 0,
          history: parsedHistory,
          telemetryData: [],
        }));

        if (latest.id) {
          fetchStravaStreams(latest.id);
        }

        addToast(
          `${parsedHistory.length} sesiones sincronizadas (${latest.title}).`,
          'success',
          'Strava Sync'
        );
      } catch (err: any) {
        console.error(err);
        addToast(err?.message || 'Error al sincronizar con Strava.', 'error', 'Strava Error');
      } finally {
        setSyncing(false);
      }
    },
    [addToast, fetchStravaStreams]
  );

  // Check local Strava tokens & listen for OAuth popup callback
  useEffect(() => {
    const localTokens = loadLocalStravaTokens();
    if (localTokens?.accessToken) {
      setStravaConnected(true);
    }

    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      const isTrustedOrigin =
        origin === window.location.origin ||
        origin.endsWith('.vercel.app') ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1');

      if (!isTrustedOrigin) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        const accessToken = event.data.accessToken || event.data.token;
        if (accessToken) {
          await saveStravaTokens(userRef.current?.uid || null, {
            accessToken,
            refreshToken: event.data.refreshToken,
            expiresAt: event.data.expiresAt,
          });
          setStravaConnected(true);
          addToast('Cuenta de Strava conectada con renovación automática.', 'success', 'Strava');
          handleStravaSync();
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [addToast, handleStravaSync]);

  const handleStravaConnect = async () => {
    try {
      const redirectUri = `${window.location.origin}/auth/callback`;
      const response = await fetch(
        `/api/strava/url?redirect_uri=${encodeURIComponent(redirectUri)}`
      );
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'No se pudo obtener la URL de autorización de Strava.');
      }
      const { url } = await response.json();
      const authWindow = window.open(url, 'oauth_popup', 'width=600,height=700');
      if (!authWindow) {
        addToast(
          'Habilita las ventanas emergentes (popups) para conectar tu cuenta de Strava.',
          'warning',
          'Popup bloqueado'
        );
      }
    } catch (error: any) {
      console.error('Strava OAuth error:', error);
      addToast(error?.message || 'Error iniciando la conexión con Strava.', 'error', 'Strava');
    }
  };

  // Listen to Firestore user doc (100% backward-compatible with existing chatHistory & strength + P3 fields)
  useEffect(() => {
    if (user) {
      const userRefDoc = doc(db, 'users', user.uid);
      const unsubscribe = onSnapshot(
        userRefDoc,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (Array.isArray(data.chatHistory)) {
              setChatHistory(data.chatHistory);
            }
            if (data.strength) {
              setMetrics((prev) => ({
                ...prev,
                strength: {
                  ...prev.strength,
                  ...data.strength,
                },
              }));
            }
            if (data.profile) {
              setProfile({
                ...ATHLETE_DEFAULTS,
                ...data.profile,
              });
            }
            if (data.weeklySchedule) {
              setWeeklySchedule({
                ...DEFAULT_WEEKLY_SCHEDULE,
                ...data.weeklySchedule,
              });
            }
            if (data.athleteMemory) {
              setAthleteMemory(data.athleteMemory as AthleteMemory);
            }
            if (Array.isArray(data.pullUpLog)) {
              setPullUpLog(data.pullUpLog as PullUpSession[]);
            }
          }
          setIsChatLoaded(true);
        },
        (error) => {
          console.error('Error fetching from Firestore:', error);
          addToast(`Error leyendo datos de la nube: ${error.message}`, 'error', 'Firestore');
          setIsChatLoaded(true);
        }
      );

      loadCloudStravaTokens(user.uid).then(({ tokens, source }) => {
        if (tokens?.accessToken) {
          setStravaConnected(true);
          if (source === 'local' && tokens.refreshToken && tokens.expiresAt) {
            saveStravaTokens(user.uid, tokens);
          }
        }
      });

      return () => unsubscribe();
    } else {
      setChatHistory([]);
      setAthleteMemory(null);
      setPullUpLog([]);
      setIsChatLoaded(false);
      autoSyncedRef.current = false;
    }
  }, [user, addToast]);

  const saveUserFields = useCallback(
    async (payload: Record<string, any>, errorContext: string): Promise<ActionResult> => {
      if (!userRef.current) {
        return { ok: false, error: 'Inicia sesión con Google para guardar en Firestore.' };
      }
      try {
        await setDoc(doc(db, 'users', userRef.current.uid), payload, { merge: true });
        return { ok: true };
      } catch (e: any) {
        console.error(`Error saving ${errorContext} to Firestore:`, e);
        const msg = e?.message || 'Error desconocido en Firestore.';
        addToast(`Error guardando ${errorContext}: ${msg}`, 'error', 'Firestore');
        return { ok: false, error: `Firestore (${errorContext}): ${msg}` };
      }
    },
    [addToast]
  );

  const saveChatHistory = useCallback(
    (newHistory: ChatMessage[]) => saveUserFields({ chatHistory: newHistory }, 'historial'),
    [saveUserFields]
  );

  const saveStrengthData = useCallback(
    (newStrength: StrengthMetrics) => saveUserFields({ strength: newStrength }, 'fuerza'),
    [saveUserFields]
  );

  const handleSaveProfile = useCallback(
    async (nextProfile: AthleteProfile, nextEdgeSize: number): Promise<ActionResult> => {
      setProfile(nextProfile);
      const nextStrength: StrengthMetrics = {
        ...metricsRef.current.strength,
        edgeSize: nextEdgeSize,
      };
      setMetrics((prev) => ({ ...prev, strength: nextStrength }));

      if (userRef.current) {
        const res = await saveUserFields(
          { profile: nextProfile, strength: nextStrength },
          'perfil fisiológico'
        );
        if (res.ok) {
          addToast('Perfil fisiológico actualizado en la nube.', 'success', 'Perfil');
        }
        return res;
      }
      addToast(
        'Perfil actualizado localmente. Inicia sesión para guardarlo en Firebase.',
        'info',
        'Perfil'
      );
      return { ok: true };
    },
    [saveUserFields, addToast]
  );

  const handleSaveSchedule = useCallback(
    async (nextSchedule: WeeklySchedule): Promise<ActionResult> => {
      setWeeklySchedule(nextSchedule);
      if (userRef.current) {
        const res = await saveUserFields({ weeklySchedule: nextSchedule }, 'agenda semanal');
        if (res.ok) {
          addToast('Agenda semanal sincronizada con Apex.', 'success', 'Agenda');
        }
        return res;
      }
      addToast(
        'Agenda actualizada localmente. Inicia sesión para guardarla en Firebase.',
        'info',
        'Agenda'
      );
      return { ok: true };
    },
    [saveUserFields, addToast]
  );

  const handleSaveMemory = useCallback(
    async (nextMemory: AthleteMemory): Promise<ActionResult> => {
      setAthleteMemory(nextMemory);
      const res = await saveUserFields({ athleteMemory: nextMemory }, 'memoria de Apex');
      if (res.ok) {
        addToast('Memoria histórica guardada en Firestore.', 'success', 'Memoria Apex');
      }
      return res;
    },
    [saveUserFields, addToast]
  );

  const handleAddPullUpSession = useCallback(
    async (session: PullUpSession): Promise<boolean> => {
      const nextLog = [...pullUpLogRef.current, session].slice(-300);
      setPullUpLog(nextLog);
      if (userRef.current) {
        const res = await saveUserFields({ pullUpLog: nextLog }, 'registro de Pull-Ups');
        if (res.ok) {
          addToast(
            `Pull-Ups guardados: ${session.sets}×${session.reps} @ +${session.addedWeightKg} kg.`,
            'success',
            'Pull-Ups'
          );
        }
        return res.ok;
      }
      return true;
    },
    [saveUserFields, addToast]
  );

  const handleDeletePullUpSession = useCallback(
    async (id: string): Promise<boolean> => {
      const nextLog = pullUpLogRef.current.filter((item) => item.id !== id);
      setPullUpLog(nextLog);
      if (userRef.current) {
        const res = await saveUserFields({ pullUpLog: nextLog }, 'registro de Pull-Ups');
        if (res.ok) {
          addToast('Registro de Pull-Ups eliminado.', 'info', 'Pull-Ups');
        }
        return res.ok;
      }
      return true;
    },
    [saveUserFields, addToast]
  );

  const handleSummarizeMemory = useCallback(async (): Promise<ActionResult> => {
    if (!userRef.current) {
      const msg = 'Inicia sesión para sintetizar tu memoria histórica.';
      addToast(msg, 'warning', 'Sesión requerida');
      return { ok: false, error: msg };
    }
    if (chatHistory.length === 0) {
      const msg = 'Aún no hay mensajes en el historial para sintetizar.';
      addToast(msg, 'info', 'Memoria Apex');
      return { ok: false, error: msg };
    }

    setSummarizingMemory(true);
    try {
      const requestSummarize = async (forceRefresh: boolean) => {
        const idToken = await getFirebaseIdToken(forceRefresh);
        if (!idToken) throw new Error('Sesión de Google no disponible.');
        return fetch('/api/memory/summarize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            history: chatHistory.slice(-120),
            currentMemory: memoryRef.current?.summary || '',
            profile: profileRef.current,
          }),
        });
      };

      let response = await requestSummarize(false);
      if (response.status === 401) {
        response = await requestSummarize(true);
      }

      if (!response.ok) {
        let errMsg = `Error HTTP ${response.status} al sintetizar memoria.`;
        try {
          const errData = await response.json();
          if (errData?.error) errMsg = errData.error;
        } catch {
          if (response.status === 504) {
            errMsg = 'Tiempo de espera agotado en Vercel (504). Reintenta en unos segundos.';
          }
        }
        throw new Error(errMsg);
      }

      const data = await response.json();
      const nextMemory: AthleteMemory = {
        summary: data.summary,
        updatedAt: data.updatedAt || new Date().toISOString(),
        messagesCovered: chatHistory.length,
      };
      setAthleteMemory(nextMemory);
      const res = await saveUserFields({ athleteMemory: nextMemory }, 'memoria de Apex');
      if (res.ok) {
        addToast(
          `Memoria sincronizada cubriendo ${nextMemory.messagesCovered} mensajes de Firebase.`,
          'success',
          'Memoria Apex'
        );
      }
      return res;
    } catch (err: any) {
      console.error('Memory summarize error:', err);
      const errMsg = err?.message || 'Error al sintetizar memoria histórica.';
      addToast(errMsg, 'error', 'Memoria Apex');
      return { ok: false, error: errMsg };
    } finally {
      setSummarizingMemory(false);
    }
  }, [chatHistory, addToast, saveUserFields]);

  // Initialize unified Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (u) => {
        setUser(u);
        setNeedsAuth(false);
      },
      (reason) => {
        setUser(null);
        setNeedsAuth(true);
        if (reason) addToast(reason, 'error', 'Acceso restringido');
      }
    );
    return () => unsubscribe();
  }, [addToast]);

  // Auto-sync once on initial load when authenticated & Strava is connected
  useEffect(() => {
    if (
      !needsAuth &&
      user &&
      isChatLoaded &&
      stravaConnected &&
      !autoSyncedRef.current &&
      !syncing
    ) {
      autoSyncedRef.current = true;
      handleStravaSync();
    }
  }, [needsAuth, user, isChatLoaded, stravaConnected, syncing, handleStravaSync]);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        addToast('Sesión iniciada. Historial y métricas sincronizadas.', 'success', 'Cloud Sync');
      }
    } catch (err: any) {
      console.error('Login failed:', err);
      addToast(err?.message || 'Error al iniciar sesión con Google.', 'error', 'Auth');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    addToast('Sesión cerrada correctamente.', 'info', 'Auth');
  };

  const handleUpdateStrength = useCallback(
    (field: 'tindeqMax' | 'readiness', value: number | string) => {
      const nextStrength: StrengthMetrics = {
        ...metricsRef.current.strength,
        [field]: value,
      };
      setMetrics((prev) => ({
        ...prev,
        strength: nextStrength,
      }));
      saveStrengthData(nextStrength);
    },
    [saveStrengthData]
  );

  const sendMessageToApex = async (message: string, isAnalysisRequest = false) => {
    if (!userRef.current) {
      addToast(
        'Inicia sesión con tu cuenta de Google autorizada para consultar a Apex y mantener tu historial en la nube.',
        'warning',
        'Sesión requerida'
      );
      return;
    }

    setLoading(true);
    if (isAnalysisRequest) {
      setMetrics((prev) => ({ ...prev, verdict: '' }));
    }

    const now = new Date();
    const prevHistory = [...chatHistory];
    const newHistory: ChatMessage[] = [
      ...prevHistory,
      { role: 'user', parts: [{ text: message }], createdAt: now.toISOString() },
    ];
    setChatHistory(newHistory);
    saveChatHistory(newHistory);

    const dayOfWeek = now.toLocaleDateString('es-CL', { weekday: 'long' });
    const capitalizedDay = dayOfWeek.charAt(0).toUpperCase() + dayOfWeek.slice(1);
    const dateFormatted = now.toLocaleDateString('es-CL', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const timeFormatted = now.toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const temporalContext = {
      todayDate: dateFormatted,
      todayDay: capitalizedDay,
      time: timeFormatted,
      iso: now.toISOString(),
    };

    try {
      const compactMetrics = buildCompactMetricsForAI(
        metricsRef.current,
        profileRef.current,
        pullUpLogRef.current
      );
      const recentWindow = prevHistory.slice(-24);

      const requestChat = async (forceRefresh: boolean) => {
        const idToken = await getFirebaseIdToken(forceRefresh);
        if (!idToken) {
          throw new Error('No se pudo verificar tu sesión de Google. Vuelve a iniciar sesión.');
        }
        return fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            history: recentWindow,
            message,
            metrics: compactMetrics,
            model: aiModel,
            temporalContext,
            profile: profileRef.current,
            weeklySchedule: scheduleRef.current,
            athleteMemory: memoryRef.current,
          }),
        });
      };

      let response = await requestChat(false);
      if (response.status === 401) {
        response = await requestChat(true);
      }

      if (!response.ok) {
        let errStr = 'Error de red al contactar con Apex.';
        try {
          const errData = await response.json();
          errStr = errData.error || errStr;
        } catch {
          // Keep default error string
        }
        throw new Error(errStr);
      }

      const data = await response.json();
      let botResponse: string = data.text || '';

      if (data.fallbackUsed) {
        addToast(
          `El modelo seleccionado no estuvo disponible; Apex respondió usando ${data.modelUsed}.`,
          'info',
          'Modelo Fallback'
        );
      }

      // Parse conditional [TENDON_STATE: ...] tag
      const tendonMatch = botResponse.match(
        /\[TENDON_STATE:\s*(Optimal|Recovering|Fatigued|Óptimo|Optimo|Recuperando|Fatigado)\]/i
      );
      if (tendonMatch) {
        let newState: StrengthMetrics['readiness'] = 'Optimal';
        const raw = tendonMatch[1].toLowerCase();
        if (raw === 'recovering' || raw === 'recuperando') newState = 'Recovering';
        else if (raw === 'fatigued' || raw === 'fatigado') newState = 'Fatigued';

        handleUpdateStrength('readiness', newState);
        botResponse = botResponse
          .replace(
            /\[TENDON_STATE:\s*(Optimal|Recovering|Fatigued|Óptimo|Optimo|Recuperando|Fatigado)\]/i,
            ''
          )
          .trim();

        const stateLabel =
          newState === 'Optimal'
            ? 'Óptimo'
            : newState === 'Recovering'
            ? 'Recuperando'
            : 'Fatigado';
        addToast(`Estado de tendones actualizado a: ${stateLabel}.`, 'info', 'Tendon State');
      }

      const finalHistory: ChatMessage[] = [
        ...newHistory,
        { role: 'model', parts: [{ text: botResponse }], createdAt: new Date().toISOString() },
      ];
      setChatHistory(finalHistory);

      if (isAnalysisRequest) {
        setMetrics((prev) => ({ ...prev, verdict: botResponse }));
      }

      saveChatHistory(finalHistory);
    } catch (error: any) {
      console.error('Error:', error);
      addToast(error?.message || 'Error al contactar con Apex.', 'error', 'Apex AI');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmClearChat = () => {
    setConfirmClearOpen(false);
    setChatHistory([]);
    saveChatHistory([]);
    addToast('Conversación reiniciada (tu Memoria Apex se conserva intacta).', 'info', 'Chat');
  };

  const handleSelectHistoricalSession = (session: HistoricalSession) => {
    setMetrics((prev) => ({
      ...prev,
      activeSessionId: session.id,
      title: session.title,
      date: session.date,
      startDateIso: session.startDateIso,
      type: session.type,
      distance: session.distance ?? 0,
      movingTime: session.movingTime ?? 0,
      elevation: session.elevation ?? 0,
      avgPace: session.avgPace ?? '0:00',
      avgPower: session.avgPower ?? 0,
      normPower: session.normPower ?? 0,
      tss: session.tss ?? 0,
      tssSource: session.tssSource,
      ifFactor: session.ifFactor ?? 0,
      avgHr: session.avgHr ?? 0,
      maxHr: session.maxHr ?? 0,
      intervals: [],
      telemetryData: [],
      verdict: '',
    }));

    if (window.innerWidth < 1024) {
      setActiveMobileTab('analysis');
    }

    if (session.id && stravaConnected) {
      fetchStravaStreams(session.id);
    }
  };

  return (
    <div className="h-[100dvh] lg:h-screen bg-[#080b11] text-slate-100 font-sans selection:bg-teal-500/30 selection:text-teal-200 flex flex-col overflow-hidden">
      {/* Top Header */}
      <Header
        title={metrics.title}
        date={metrics.date}
        profile={profile}
        user={user}
        syncing={syncing}
        onSyncStrava={() => handleStravaSync()}
        stravaConnected={stravaConnected}
        onConnectStrava={handleStravaConnect}
        onClearChat={() => setConfirmClearOpen(true)}
        onOpenSettings={openSettings}
        onLogout={handleLogout}
        onLogin={handleLogin}
      />

      {/* Main Workspace: Edge-clean tabbed single-view on <lg, 12-col fixed viewport grid on lg+ */}
      <main className="flex-1 min-h-0 overflow-hidden px-2.5 py-2 sm:p-5 lg:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full max-w-[1700px] mx-auto">
          {/* Column 1: Athlete Hub (Left) */}
          <div
            className={`${
              activeMobileTab === 'hub' ? 'flex' : 'hidden'
            } lg:flex flex-col lg:col-span-3 xl:col-span-3 h-full min-h-0`}
          >
            <AthleteHubPanel
              metrics={metrics}
              weightKg={profile.weightKg}
              pullUpLog={pullUpLog}
              syncing={syncing}
              isLoggedIn={!!user}
              onSelectSession={handleSelectHistoricalSession}
              onUpdateStrength={handleUpdateStrength}
              onOpenPullUpModal={() => setPullUpModalOpen(true)}
            />
          </div>

          {/* Column 2: Performance Analysis (Center) */}
          <div
            className={`${
              activeMobileTab === 'analysis' ? 'flex' : 'hidden'
            } lg:flex flex-col lg:col-span-4 xl:col-span-5 h-full min-h-0`}
          >
            <AnalysisPanel
              metrics={metrics}
              loading={loading}
              onRequestAnalysis={() => {
                let metricsText = `Potencia media: ${metrics.avgPower}W, NP: ${metrics.normPower}W, IF: ${metrics.ifFactor}, Carga: ${metrics.tss} ${metrics.tssSource || 'TSS'}, HR media: ${metrics.avgHr}bpm (Máx ${metrics.maxHr}bpm)`;
                if (isFootSport(metrics.type)) {
                  metricsText = `Ritmo medio: ${metrics.avgPace || '0:00'}/km, Distancia: ${metrics.distance || 0}km, Desnivel: +${metrics.elevation || 0}m, Carga: ${metrics.tss} ${metrics.tssSource || 'RE'}, HR media: ${metrics.avgHr}bpm (Máx ${metrics.maxHr}bpm)`;
                }

                sendMessageToApex(
                  `Analiza mi entrenamiento: ${metrics.title}. ${metricsText}. Por favor, entrega un resumen del diagnóstico usando el formato "Feedback de Apex" y "Prescripción Mañana".`,
                  true
                );
              }}
            />
          </div>

          {/* Column 3: Consult Apex Chat (Right) */}
          <div
            className={`${
              activeMobileTab === 'chat' ? 'flex' : 'hidden'
            } lg:flex flex-col lg:col-span-5 xl:col-span-4 h-full min-h-0`}
          >
            <ChatPanel
              chatHistory={chatHistory}
              athleteMemory={athleteMemory}
              onSendMessage={sendMessageToApex}
              onOpenMemory={() => openSettings('memory')}
              onClearChat={() => setConfirmClearOpen(true)}
              loading={loading}
              selectedModel={aiModel}
              setSelectedModel={setAiModel}
              isLoggedIn={!!user}
              onLogin={handleLogin}
            />
          </div>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (< lg) — in-flow shrink-0 with iOS safe-area so content NEVER overlaps */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden shrink-0 z-30 bg-[#0a0d14]/95 border-t border-slate-800/80 backdrop-blur-md px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setActiveMobileTab('hub')}
            aria-current={activeMobileTab === 'hub' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl font-mono text-[10px] font-bold uppercase tracking-wider transition-all ${
              activeMobileTab === 'hub'
                ? 'bg-teal-500/15 text-teal-300 border border-teal-500/35 shadow-[0_0_12px_rgba(20,184,166,0.15)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Hub</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMobileTab('analysis')}
            aria-current={activeMobileTab === 'analysis' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl font-mono text-[10px] font-bold uppercase tracking-wider transition-all ${
              activeMobileTab === 'analysis'
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/35 shadow-[0_0_12px_rgba(244,63,94,0.15)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Análisis</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMobileTab('chat')}
            aria-current={activeMobileTab === 'chat' ? 'page' : undefined}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl font-mono text-[10px] font-bold uppercase tracking-wider transition-all ${
              activeMobileTab === 'chat'
                ? 'bg-teal-500/15 text-teal-300 border border-teal-500/35 shadow-[0_0_12px_rgba(20,184,166,0.15)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Chat</span>
            {loading ? (
              <span className="absolute top-1.5 right-6 w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
            ) : null}
          </button>
        </div>
      </nav>

      {/* Accessible Notifications & Modals */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialog
        open={confirmClearOpen}
        title="¿Reiniciar conversación con Apex?"
        description="Esto vaciará el historial de mensajes del chat. Tu Memoria Histórica sintetizada, tu perfil, tu agenda y tus datos de Tindeq se conservarán intactos."
        confirmLabel="Sí, limpiar chat"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmClearChat}
        onCancel={() => setConfirmClearOpen(false)}
      />
      <AthleteSettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        profile={profile}
        edgeSize={metrics.strength.edgeSize}
        weeklySchedule={weeklySchedule}
        athleteMemory={athleteMemory}
        chatCount={chatHistory.length}
        isLoggedIn={!!user}
        summarizingMemory={summarizingMemory}
        onClose={() => setSettingsOpen(false)}
        onSaveProfile={handleSaveProfile}
        onSaveSchedule={handleSaveSchedule}
        onSaveMemory={handleSaveMemory}
        onSummarizeMemory={handleSummarizeMemory}
      />
      <PullUpModal
        open={pullUpModalOpen}
        bodyWeightKg={profile.weightKg}
        pullUpLog={pullUpLog}
        isLoggedIn={!!user}
        onClose={() => setPullUpModalOpen(false)}
        onAddSession={handleAddPullUpSession}
        onDeleteSession={handleDeletePullUpSession}
        onAskApexAnalysis={(prompt) => {
          if (window.innerWidth < 1024) {
            setActiveMobileTab('chat');
          }
          sendMessageToApex(prompt);
        }}
      />
    </div>
  );
}
