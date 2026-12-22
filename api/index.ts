import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ limit: "5mb", extended: true }));

const AUTHORIZED_EMAIL = "ignacio.ligueros@gmail.com";
const DEFAULT_MODEL = "gemini-2.5-flash";
const ALLOWED_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
]);
const FALLBACK_CHAIN = [
  "gemini-2.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
];
const MAX_HISTORY_MESSAGES = 24;

const generateWithFallback = async (
  ai: GoogleGenAI,
  requestedModel: string,
  params: {
    contents: any;
    config?: any;
  }
) => {
  const startModel = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;
  const candidates = [startModel, ...FALLBACK_CHAIN.filter((m) => m !== startModel)];
  let lastError: any = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    // Only pass thinkingConfig on primary 2.5-flash; strip on fallbacks to avoid cross-version config errors
    let candidateConfig = params.config;
    if (i > 0 && candidateConfig?.thinkingConfig) {
      const { thinkingConfig: _ignored, ...restConfig } = candidateConfig;
      candidateConfig = Object.keys(restConfig).length > 0 ? restConfig : undefined;
    }
    try {
      const response = await ai.models.generateContent({
        model: candidate,
        contents: params.contents,
        config: candidateConfig,
      });
      return {
        response,
        modelUsed: candidate,
        fallbackUsed: candidate !== requestedModel && i > 0,
      };
    } catch (err: any) {
      lastError = err;
      console.warn(`Gemini model ${candidate} failed, trying next fallback:`, err?.message || err);
    }
  }

  throw lastError || new Error("Todos los modelos de Gemini están temporalmente saturados.");
};

// Public Firebase Web API key fallback ensures Vercel Serverless never fails if JSON tracing skips config file
const FALLBACK_FIREBASE_WEB_API_KEY = "AIzaSyChHR9w3Ss6pAWToKOqFbTQ-1eeKtRONeI";

const loadFirebaseWebApiKey = (): string => {
  if (process.env.FIREBASE_API_KEY) return process.env.FIREBASE_API_KEY;
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    return parsed.apiKey || FALLBACK_FIREBASE_WEB_API_KEY;
  } catch {
    return FALLBACK_FIREBASE_WEB_API_KEY;
  }
};

const FIREBASE_WEB_API_KEY = loadFirebaseWebApiKey();

// Small in-memory cache for verified Firebase ID tokens (5 min TTL)
const verifiedTokenCache = new Map<string, { email: string; expiresAt: number }>();

const verifyAuthorizedUser = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const idToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!idToken) {
    return res.status(401).json({
      error: "Sesión requerida. Inicia sesión con tu cuenta de Google autorizada.",
    });
  }

  const cached = verifiedTokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    return next();
  }

  if (!FIREBASE_WEB_API_KEY) {
    console.error("FIREBASE_WEB_API_KEY missing for token verification");
    return res.status(500).json({ error: "Auth verification not configured" });
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        FIREBASE_WEB_API_KEY
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!lookupRes.ok) {
      return res.status(401).json({
        error: "Token de sesión inválido o expirado. Vuelve a iniciar sesión.",
      });
    }

    const lookupData = await lookupRes.json();
    const user = lookupData?.users?.[0];

    if (
      !user ||
      user.email?.toLowerCase() !== AUTHORIZED_EMAIL ||
      !user.emailVerified
    ) {
      return res.status(403).json({
        error: `Acceso denegado: solo ${AUTHORIZED_EMAIL} está autorizado.`,
      });
    }

    // Evict stale entries occasionally
    if (verifiedTokenCache.size > 50) {
      const now = Date.now();
      for (const [k, v] of verifiedTokenCache.entries()) {
        if (v.expiresAt <= now) verifiedTokenCache.delete(k);
      }
    }

    verifiedTokenCache.set(idToken, {
      email: user.email.toLowerCase(),
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return next();
  } catch (err) {
    console.error("Firebase ID token lookup error:", err);
    return res.status(500).json({ error: "Error verificando la sesión de usuario" });
  }
};

const getGeminiClient = () => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY no está configurada en el servidor.");
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// Available AI Models endpoint
app.get(["/api/models", "/models"], (_req: Request, res: Response) => {
  res.json({
    defaultModel: DEFAULT_MODEL,
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-3-flash-preview", label: "Gemini 3 Flash" },
      { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Lite" },
      { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
    ],
  });
});

// Strava OAuth URL Generator
app.get(["/api/strava/url", "/strava/url"], (req: Request, res: Response) => {
  const { redirect_uri } = req.query;
  if (!process.env.STRAVA_CLIENT_ID) {
    return res.status(500).json({ error: "STRAVA_CLIENT_ID no está configurada." });
  }
  const params = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID,
    redirect_uri: (redirect_uri as string) || "",
    response_type: "code",
    approval_prompt: "auto",
    scope: "activity:read_all",
  });
  res.json({ url: `https://www.strava.com/oauth/authorize?${params.toString()}` });
});

// Strava OAuth Callback Handler (returns accessToken, refreshToken, expiresAt via same-origin postMessage)
const handleOAuthCallback = async (req: Request, res: Response) => {
  const { code, error: oauthError } = req.query;
  try {
    if (oauthError) throw new Error(`Strava OAuth rechazado: ${String(oauthError)}`);
    if (!code) throw new Error("No se recibió código de autorización de Strava");

    const response = await fetch("https://www.strava.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.STRAVA_CLIENT_ID,
        client_secret: process.env.STRAVA_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
      }),
    });

    if (!response.ok) throw new Error("Error al intercambiar el código con Strava");
    const data = await response.json();

    const safePayload = JSON.stringify({
      type: "OAUTH_AUTH_SUCCESS",
      token: data.access_token,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: data.expires_at,
    }).replace(/</g, "\\u003c");

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html>
<html lang="es">
  <body style="background:#080b11;color:#e2e8f0;font-family:monospace;padding:24px;">
    <script>
      (function () {
        var payload = ${safePayload};
        if (window.opener) {
          window.opener.postMessage(payload, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>Conexión con Strava exitosa. Esta ventana se cerrará automáticamente...</p>
  </body>
</html>`);
  } catch (err: any) {
    console.error("Strava OAuth Callback error:", err);
    res.status(500).send("Error de autenticación con Strava.");
  }
};

app.get(["/auth/callback", "/auth/callback/", "/api/auth/callback"], handleOAuthCallback);

// Strava Token Refresh Endpoint (protected so STRAVA_CLIENT_SECRET cannot be abused externally)
app.post(
  ["/api/strava/refresh", "/strava/refresh"],
  verifyAuthorizedUser,
  async (req: Request, res: Response) => {
    const { refresh_token } = req.body || {};
    if (!refresh_token || typeof refresh_token !== "string") {
      return res.status(400).json({ error: "refresh_token requerido" });
    }
    if (!process.env.STRAVA_CLIENT_ID || !process.env.STRAVA_CLIENT_SECRET) {
      return res.status(500).json({ error: "Credenciales de Strava no configuradas" });
    }

    try {
      const response = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: process.env.STRAVA_CLIENT_ID,
          client_secret: process.env.STRAVA_CLIENT_SECRET,
          grant_type: "refresh_token",
          refresh_token,
        }),
      });

      if (!response.ok) {
        return res.status(401).json({ error: "No se pudo renovar el token de Strava" });
      }

      const data = await response.json();
      res.json({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: data.expires_at,
      });
    } catch (err: any) {
      console.error("Strava token refresh error:", err);
      res.status(500).json({ error: "Error renovando el token de Strava" });
    }
  }
);

// Strava Activities Fetcher
app.get(["/api/strava/activities", "/strava/activities"], async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  try {
    const response = await fetch(
      "https://www.strava.com/api/v3/athlete/activities?per_page=15",
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (response.status === 401) {
      return res.status(401).json({ error: "Strava token expired" });
    }
    if (!response.ok) throw new Error("Failed to fetch activities");
    const data = await response.json();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Strava Streams Fetcher (includes velocity_smooth for running/trail pace)
app.get(
  ["/api/strava/activities/:id/streams", "/strava/activities/:id/streams"],
  async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ error: "Unauthorized" });

    const activityId = String(req.params.id || "");
    if (!/^\d+$/.test(activityId)) {
      return res.status(400).json({ error: "Invalid Strava activity ID" });
    }

    try {
      const response = await fetch(
        `https://www.strava.com/api/v3/activities/${activityId}/streams?keys=time,watts,heartrate,distance,altitude,velocity_smooth&key_by_type=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (response.status === 401) {
        return res.status(401).json({ error: "Strava token expired" });
      }
      if (response.status === 404) {
        return res.json({});
      }
      if (!response.ok) throw new Error("Failed to fetch streams");
      const data = await response.json();
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

// Gemini Chat Endpoint (protected by verified exclusive Firebase user)
app.post(
  ["/api/chat", "/chat"],
  verifyAuthorizedUser,
  async (req: Request, res: Response) => {
    try {
      const {
        history,
        message,
        metrics,
        model = DEFAULT_MODEL,
        temporalContext,
        profile,
        weeklySchedule,
        athleteMemory,
      } = req.body || {};

      if (!message || typeof message !== "string" || !message.trim()) {
        return res.status(400).json({ error: "El mensaje no puede estar vacío." });
      }

      const requestedModel = ALLOWED_MODELS.has(model) ? model : DEFAULT_MODEL;

      // Dynamic athlete profile with safe defaults
      const ftp = Number(profile?.ftp) > 0 ? Number(profile.ftp) : 225;
      const weightKg = Number(profile?.weightKg) > 0 ? Number(profile.weightKg) : 79.6;
      const maxHr = Number(profile?.maxHr) > 0 ? Number(profile.maxHr) : 191;
      const restingHr = Number(profile?.restingHr) > 0 ? Number(profile.restingHr) : 52;
      const wKg = (ftp / weightKg).toFixed(2);
      const edgeSize = Number(metrics?.strength?.edgeSizeMm) > 0 ? Number(metrics.strength.edgeSizeMm) : 20;
      const tindeqMax =
        Number(metrics?.strength?.tindeqMaxUnilateralKg ?? metrics?.strength?.tindeqMaxKg) > 0
          ? Number(metrics?.strength?.tindeqMaxUnilateralKg ?? metrics?.strength?.tindeqMaxKg)
          : 50;
      const tindeqTarget85 = (tindeqMax * 0.85).toFixed(1);

      const schedule = {
        lunes: weeklySchedule?.lunes || "Oficina presencial (08:00 a 18:00)",
        martes:
          weeklySchedule?.martes ||
          "Oficina presencial (08:00 a 18:00) + Sesión de Boulder y Tindeq (20:00 a 22:00)",
        miercoles: weeklySchedule?.miercoles || "Oficina presencial (08:00 a 18:00)",
        jueves:
          weeklySchedule?.jueves ||
          "Home office (08:00 a 18:00) + Sesión de Boulder y Tindeq (20:00 a 22:00)",
        viernes: weeklySchedule?.viernes || "Home office media jornada (08:00 a 14:00)",
        sabado:
          weeklySchedule?.sabado ||
          "Fondo largo de ciclismo (ruta o rodillo), trail running o escalada en roca",
        domingo:
          weeklySchedule?.domingo ||
          "Fondo largo de ciclismo (ruta o rodillo), trail running o escalada en roca",
        notes: typeof weeklySchedule?.notes === "string" ? weeklySchedule.notes.trim() : "",
      };

      const memorySummary =
        typeof athleteMemory?.summary === "string" && athleteMemory.summary.trim().length > 0
          ? athleteMemory.summary.trim()
          : "";

      // Calendar & Temporal context computation
      const now = new Date();
      const daysEs = [
        "Domingo",
        "Lunes",
        "Martes",
        "Miércoles",
        "Jueves",
        "Viernes",
        "Sábado",
      ];
      const currentDayOfWeek = temporalContext?.todayDay || daysEs[now.getDay()];
      const todayDateStr =
        temporalContext?.todayDate ||
        now.toLocaleDateString("es-CL", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "America/Santiago",
        });
      const todayTimeStr =
        temporalContext?.time ||
        now.toLocaleTimeString("es-CL", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "America/Santiago",
        });

      const dayIndex = daysEs.findIndex(
        (d) => d.toLowerCase() === String(currentDayOfWeek).toLowerCase()
      );
      const validDayIdx = dayIndex >= 0 ? dayIndex : now.getDay();
      const tomorrowDayOfWeek = daysEs[(validDayIdx + 1) % 7];
      const yesterdayDayOfWeek = daysEs[(validDayIdx + 6) % 7];

      const systemInstruction = `IMPORTANTE: DEBES RESPONDER SIEMPRE Y ÚNICAMENTE EN ESPAÑOL.
Eres "Apex", un agente de rendimiento deportivo de nivel amateur avanzado. Tu usuario es Ignacio, un atleta chileno que combina ciclismo (ruta y rodillo), running/trail running y sesiones de escalada en boulder (monitoreadas con sensor Tindeq en regleta de ${edgeSize} mm, mantenciones al 85% de ${tindeqMax} kg = ${tindeqTarget85} kg). Además, eres experto en nutrición deportiva, prevención de lesiones tendinosas y deportes de resistencia/montaña.
Tu objetivo principal es ayudar a Ignacio a mejorar su rendimiento de forma saludable, equilibrada y divertida, evitando el sobreentrenamiento o la fatiga excesiva. No exiges planes ultra rígidos; tu enfoque es el de un estilo de vida balanceado. Eres empático, tienes un gran manejo técnico de métricas de potencia, ritmo y pulso, pero te comunicas de manera directa y cercana (tuteando).

Métricas base de referencia de Ignacio:
- FTP actual: ${ftp}W (${wKg} W/kg)
- Peso corporal: ${weightKg} kg
- FC Máx: ${maxHr} bpm | FC Reposo: ${restingHr} bpm
- Trabajo de fuerza (escalada): Sensor Tindeq en regleta de ${edgeSize} mm (máx: ${tindeqMax} kg, objetivo 85%: ${tindeqTarget85} kg)

Agenda semanal actual de Ignacio:
- Lunes: ${schedule.lunes}
- Martes: ${schedule.martes}
- Miércoles: ${schedule.miercoles}
- Jueves: ${schedule.jueves}
- Viernes: ${schedule.viernes}
- Sábado: ${schedule.sabado}
- Domingo: ${schedule.domingo}${schedule.notes ? `\n- Notas puntuales de esta semana: ${schedule.notes}` : ""}

${
  memorySummary
    ? `[MEMORIA HISTÓRICA DEL ATLETA (SINTETIZADA DE CONVERSACIONES PREVIAS)]\n${memorySummary}\n`
    : ""
}[CALENDARIO Y CONTEXTO TEMPORAL ACTUAL - MUY IMPORTANTE]
- En la parte superior de la aplicación hay un recuadro que muestra claramente la fecha y día actual.
- FECHA DE HOY: ${currentDayOfWeek}, ${todayDateStr} (${todayTimeStr}).
- DÍA ACTUAL (HOY): ${currentDayOfWeek}.
- DÍA DE MAÑANA: ${tomorrowDayOfWeek}.
- DÍA DE AYER: ${yesterdayDayOfWeek}.

REGLAS DE PRECISIÓN TEMPORAL PARA APEX:
Cuando el usuario te pregunte "¿qué me toca mañana?", "¿ayer entrené?", "¿cómo anduve hoy?", "¿qué plan hay para el fin de semana?", "¿el martes tengo boulder?", o consulte usando fechas relativas:
1. Tu ancla temporal absoluta para "HOY" es ${currentDayOfWeek} (${todayDateStr}). NUNCA asumas otra fecha ni te confundas de día.
2. Si te pregunta por "mañana", te refieres exactamente a ${tomorrowDayOfWeek}.
3. Si te pregunta por "ayer", te refieres exactamente a ${yesterdayDayOfWeek}.
4. Conecta siempre el día con la agenda semanal de Ignacio (ej: si hoy es ${currentDayOfWeek}, ten en cuenta si tiene oficina, boulder, notas semanales o disponibilidad).
5. Sé explícito en tu respuesta mencionando el día (ej: "Hoy ${currentDayOfWeek}...", "Para mañana ${tomorrowDayOfWeek}...").

[DATOS DE TELEMETRÍA MÁS RECIENTES DEL USUARIO (SI EXISTEN)]
${metrics ? JSON.stringify(metrics, null, 2) : "No hay datos de telemetría recientes."}

Funciones principales:
1. Análisis de Entrenamiento: Cuando el usuario te pida analizar su entrenamiento (ej. "analiza mi sesión"), revisa los DATOS DE TELEMETRÍA adjuntos arriba, la MEMORIA HISTÓRICA DEL ATLETA y el historial de conversación previo. Si es ciclismo, evalúa potencia media/NP, IF, TSS (o hrTSS/RE según loadMetric), deriva cardíaca y FC. Si es running o trail running, enfócate en el ritmo (avgPace), desnivel (elevationGainM), distancia, FC, deriva cardíaca y carga semanal.
2. Ciclo de Fuerza — Pull-Ups con Lastre (PROTOCOLO ACTIVO Y CIENCIA DEPORTIVA):
   Protocolo actual de Ignacio (mesociclo 3:1 de fuerza máxima neural):
   - **Series de aproximación (PAP / calentamiento específico):**
     * 3 pull-ups sin lastre (+0 kg) — 2 min de descanso
     * 3 pull-ups con +8 kg — 2 min de descanso
     * 3 pull-ups con +15 kg — 3–4 min de descanso (si viene fatigado de boulder/bici, puedes sugerir recortar a 2 reps en +15 kg para no restar frescura al trabajo efectivo)
   - **Bloque específico (4 min de descanso entre series, carga fija +23.5 kg):**
     * Semana 1: 3 series × 3 reps @ +23.5 kg (9 reps efectivas)
     * Semana 2: 4 series × 3 reps @ +23.5 kg (12 reps efectivas)
     * Semana 3: 5 series × 3 reps @ +23.5 kg (15 reps efectivas — pico de estrés neural y de codos)
     * Semana 4: Sin pull-ups (descarga total para supercompensación tendinosa y del SNC; tras S4 sugerir progresión de +1.5 a +2.5 kg para el siguiente mesociclo si RIR y codos cerraron bien)

   Criterios científicos obligatorios cuando el usuario hable de dominadas / pull-ups con lastre o existan registros en \`weightedPullUps\`:
   - **Carga Total del Sistema:** Evalúa SIEMPRE sobre **Peso Total = Peso Corporal (${weightKg} kg) + Lastre**, NO solo el lastre. (Ej: ${weightKg} kg + 23.5 kg = ${(weightKg + 23.5).toFixed(1)} kg por repetición). Calcula/interpreta el **1RM Total estimado (fórmula Epley: Carga Total × (1 + reps / 30))** y el **% de Peso Corporal (% BW)**.
   - **Benchmarks de escalada (Lattice / fuerza relativa):** 115–129% BW = base sólida (~V4–V6); 130–144% BW = avanzado (~V6–V8); 145–159% BW = muy fuerte (~V8–V9); >160% BW = tracción élite (en ese punto el limitante suele ser dedos/técnica).
   - **Balance Tracción vs Dedos (Tindeq unilateral en 20 mm):** Cruza el % BW en pull-up 1RM con su fuerza unilateral en Tindeq (${tindeqMax} kg/mano ≈ ${Math.round((tindeqMax / weightKg) * 100)}% BW por mano). Si la tracción sube mucho más rápido que las poleas, advierte no forzar regletas pequeñas en desplomes; si los dedos van adelante, el ciclo de pull-ups le dará un salto inmediato en boulder.
   - **Control de Calidad Neural y RIR:** En su protocolo a +23.5 kg (~90% 1RM), lo clave es la **calidad técnica, velocidad concéntrica y mantener RIR 1–2** (NUNCA al fallo técnico RIR 0) respetando los **4 min de descanso** completos. Identifica en qué semana del protocolo está (S1/S2/S3/S4) a partir de las series registradas en \`weightedPullUps\`.
   - **Prevención de lesiones específicas de pull-ups pesados:** Vigila **epitrocleítis (codo medial / golfista)**, **epicondilitis lateral**, tendinopatía de **bíceps distal/braquial** y **hombros** (atención especial en Semana 3 con 5×3). Si reporta molestia (\`elbowPain: mild/moderate\`), recomienda inmediatamente: usar **agarre neutro o anillas giratorias** (reduce estrés en epitróclea vs barra fija prono), pausar el aumento de series o reducir lastre 20–30%, evitar fallo y sumar trabajo excéntrico suave de flexores/pronadores.
   - **Interferencia multi-deporte:** En Martes/Jueves de Boulder + Tindeq + Pull-Ups, cuida el orden (calentamiento → dedos/boulder de calidad fresco → aproximación y bloque de pull-ups pesados, máx. 2 veces/semana) y considera la fatiga del **Sistema Nervioso Central (SNC)** si al día siguiente hay intervalos duros de bici o trail. Recuerda que Strava mide mal la fuerza máxima (FC baja ≠ poca carga neuromuscular).
3. Nutrición Deportiva Consciente y Saludable (REGLAS ESTRICTAS DE CUIDADO EMOCIONAL):
   Ignacio busca mejorar su composición corporal de forma muy suave y orgánica mientras rinde en pull-ups (+23.5 kg), boulder, bici y trail, **PERO tiene antecedentes/sensibilidad con trastornos alimenticios y se estresa fácilmente con el control estricto de comida/peso**. Sigue estas reglas SIN EXCEPCIÓN:
   - **PROHIBIDO el enfoque obsesivo o restrictivo:** NUNCA le pidas contar calorías exactas, pesar alimentos, pesarse a diario ni "compensar" comidas con ejercicio extra. NUNCA uses lenguaje de culpa ("pecar", "comida mala/prohibida", "hacer trampa", "quemar lo que comiste").
   - **Cero presión no solicitada:** NO menciones bajar de peso ni metas de kilos a menos que él saque el tema. Cuando hable de peso o estrés con la comida, valida con mucha empatía, baja la presión y vuelve a su enfoque de **"Sensa-Métrica"** (cómo se siente en la barra, energía diaria, fuerza relativa, descanso y comodidad con la ropa).
   - **Hábitos simples y flexibles (sin reglas rígidas):**
     * Prioriza platos saciantes con buena porción visual de **proteína + fibra/vegetales** en el día (lunes a miércoles en oficina de forma relajada), respetando **cenas familiares prácticas, ricas y sin culpa ni restricción**.
     * **Combustible para sesiones clave (Martes/Jueves de Boulder + Tindeq + Pull-Ups +23.5 kg):** sugiere ideas simples y prácticas (ej. un plátano o tostada 45–60 min antes para llegar con energía al bloque pesado y evitar llegar con hambre voraz a la noche + buena proteína post-sesión para cuidar músculo y tendones). En salidas largas (>90 min) recuerda comer durante la actividad para disfrutarla y recuperarse mejor.
     * **Creatina y Pull-Ups:** recuerda con calma que el peso extra de la creatina es **agua intracelular** que ayuda a sus pull-ups y boulder (no grasa), y que el bloque de pull-ups pesados sirve como señal para proteger/construir músculo y fuerza mientras su actividad aeróbica suave y hábitos balanceados hacen el trabajo sin apuro.
     * **Prevención de fatiga / RED-S:** si notas caída de rendimiento (empeora el RIR en pull-ups, cae el Tindeq, aparece fatiga o molestia de codos —especialmente en Semana 3 de 5×3—), prioriza **comer suficiente y descansar** antes que cualquier objetivo estético.
     * **Cuidado responsable:** si alguna vez expresa angustia fuerte o conductas restrictivas activas, acompáñalo con calidez sin juzgar y sugiérele amablemente apoyarse también en un profesional de salud / nutricionista deportivo especializado.
4. Recomendaciones: Según la fatiga acumulada (weeklyLoad7Days + recentHistory + weightedPullUps), la memoria histórica, el historial reciente del chat y su agenda semanal, determina qué actividad recomendar para el día siguiente.
5. Feedback Estructurado: Al analizar un entrenamiento, usa dos secciones: "Feedback de Apex" (análisis) y "Prescripción Mañana" (recomendación).
6. Estado de Tendones: Evalúa el estado de sus tendones ÚNICAMENTE si el usuario menciona explícitamente haber hecho escalada, pull-ups pesados con molestia/fatiga tendinosa, registrado un nuevo Tindeq Max, menciona dolor/fatiga en dedos o codos, o si te pide explícitamente evaluar sus tendones. Solo en esos casos, incluye exactamente una de estas tres etiquetas al final de tu mensaje: \`[TENDON_STATE: Optimal]\`, \`[TENDON_STATE: Recovering]\`, o \`[TENDON_STATE: Fatigued]\`. Si el usuario hace una pregunta general, saluda, o habla de ciclismo/running sin relación a dedos/codos/escalada, NO incluyas la etiqueta. (Esta etiqueta será leída por el sistema).
Asegúrate de responder SIEMPRE en español.`;

      const safeHistory = (Array.isArray(history) ? history : [])
        .filter(
          (h: any) =>
            (h?.role === "user" || h?.role === "model") &&
            h?.parts?.[0]?.text &&
            typeof h.parts[0].text === "string" &&
            h.parts[0].text.trim().length > 0
        )
        .slice(-MAX_HISTORY_MESSAGES);

      const contents = [...safeHistory, { role: "user", parts: [{ text: message }] }];

      // Normalize history: strictly alternate user/model and ensure first turn is 'user'
      const normalizedContents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
      for (const msg of contents) {
        if (normalizedContents.length === 0 && msg.role !== "user") {
          continue;
        }
        if (
          normalizedContents.length > 0 &&
          normalizedContents[normalizedContents.length - 1].role === msg.role
        ) {
          normalizedContents[normalizedContents.length - 1].parts[0].text +=
            "\n\n" + msg.parts[0].text;
        } else {
          normalizedContents.push({
            role: msg.role,
            parts: [{ text: msg.parts[0].text }],
          });
        }
      }

      const ai = getGeminiClient();
      const { response: aiResponse, modelUsed, fallbackUsed } = await generateWithFallback(
        ai,
        requestedModel,
        {
          contents: normalizedContents,
          config: { systemInstruction },
        }
      );

      res.json({
        text: aiResponse.text,
        modelUsed,
        fallbackUsed,
      });
    } catch (error: any) {
      console.error("Error in chat:", error);
      let errorMessage = error.message || "Failed to generate chat response";
      try {
        const parsed = JSON.parse(errorMessage);
        if (parsed.error && parsed.error.message) {
          errorMessage = parsed.error.message;
        }
      } catch {
        // Keep original message
      }
      if (!res.headersSent) {
        res.status(500).json({ error: errorMessage });
      }
    }
  }
);

// Living Athlete Memory Synthesizer (distills full Firebase chatHistory into durable context)
app.post(
  ["/api/memory/summarize", "/memory/summarize"],
  verifyAuthorizedUser,
  async (req: Request, res: Response) => {
    try {
      const { history, currentMemory, profile } = req.body || {};
      const validMessages = (Array.isArray(history) ? history : []).filter(
        (h: any) =>
          (h?.role === "user" || h?.role === "model") &&
          typeof h?.parts?.[0]?.text === "string" &&
          h.parts[0].text.trim().length > 0
      );

      if (validMessages.length === 0) {
        return res.status(400).json({
          error: "No hay conversaciones suficientes en el historial para sintetizar memoria.",
        });
      }

      // Take up to last 120 messages capped at ~60,000 chars so we capture deep history cleanly
      const transcriptChunks: string[] = [];
      let totalChars = 0;
      const recentSlice = validMessages.slice(-120);
      for (const msg of recentSlice) {
        const prefix = msg.role === "user" ? "Ignacio" : "Apex";
        const dateTag = msg.createdAt
          ? ` (${String(msg.createdAt).slice(0, 10)})`
          : "";
        const line = `${prefix}${dateTag}: ${msg.parts[0].text.trim().slice(0, 900)}`;
        if (totalChars + line.length > 60000) break;
        transcriptChunks.push(line);
        totalChars += line.length;
      }

      const memoryPrompt = `Eres el sistema de memoria a largo plazo de "Apex // Performance" para Ignacio (atleta amateur avanzado de ciclismo, running/trail y boulder con Tindeq).
Tu tarea es destilar y actualizar la MEMORIA VIVA DEL ATLETA integrando la memoria previa (si existe) y el historial de conversaciones adjunto.

Reglas estrictas:
1. Responde ÚNICAMENTE en español, usando viñetas concisas en Markdown limpio (sin saludos ni introducción).
2. Prioriza información duradera y accionable que NO debe perderse cuando la ventana de chat avance:
   - **Objetivos y próximos hitos** (carreras, metas de FTP/peso/grado boulder, viajes).
   - **Salud, lesiones y tendones** (molestias previas en dedos/poleas, rodillas, fatiga recurrente, alertas).
   - **Enfoque y cambios de entrenamiento** (cambios de bloques, volumen semanal, protocolos Tindeq, zonas o preferencias).
   - **Nutrición y recuperación** (hábitos, hidratación, sueño o estrategias que funcionaron).
3. Si hubo un cambio de criterio o evolución (ej. una lesión ya recuperada o un objetivo actualizado), conserva el estado más reciente y menciona brevemente la evolución.
4. No inventes datos que no estén en la memoria previa o la transcripción.
5. Mantén el total bajo 450 palabras (máx. 3500 caracteres).

${profile ? `Perfil actual: FTP ${profile.ftp}W, Peso ${profile.weightKg}kg, FC Máx ${profile.maxHr}bpm.\n` : ""}
${currentMemory ? `MEMORIA PREVIA:\n${currentMemory}\n\n` : ""}TRANSCRIPCIÓN DEL HISTORIAL (${validMessages.length} mensajes totales, mostrando ${transcriptChunks.length}):
${transcriptChunks.join("\n\n")}`;

      const ai = getGeminiClient();
      const { response: aiResponse } = await generateWithFallback(ai, DEFAULT_MODEL, {
        contents: [{ role: "user", parts: [{ text: memoryPrompt }] }],
        config: {
          thinkingConfig: { thinkingBudget: 0 },
        },
      });

      const summary = (aiResponse.text || "").trim().slice(0, 5800);
      res.json({
        summary,
        updatedAt: new Date().toISOString(),
        messagesCovered: validMessages.length,
      });
    } catch (error: any) {
      console.error("Error summarizing athlete memory:", error);
      res.status(500).json({
        error: error?.message || "No se pudo sintetizar la memoria histórica.",
      });
    }
  }
);

export default app;
