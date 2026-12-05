import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase';
import { StravaTokenBundle } from '../types';
import { getFirebaseIdToken } from './auth';

const STORAGE_KEY = 'apex_strava_tokens_v2';
const LEGACY_ACCESS_KEY = 'strava_access_token';
const REFRESH_BUFFER_SECONDS = 300; // Refresh 5 min before expiry

// Deduplicates concurrent Strava refresh calls (prevents refresh_token rotation races)
let inFlightRefreshPromise: Promise<string | null> | null = null;

export const loadLocalStravaTokens = (): StravaTokenBundle | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StravaTokenBundle;
      if (parsed?.accessToken) return parsed;
    }
    const legacy = localStorage.getItem(LEGACY_ACCESS_KEY);
    if (legacy) {
      return { accessToken: legacy };
    }
  } catch {
    // Ignore corrupted storage
  }
  return null;
};

export const saveLocalStravaTokens = (bundle: StravaTokenBundle) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bundle));
  localStorage.setItem(LEGACY_ACCESS_KEY, bundle.accessToken);
};

export const clearLocalStravaTokens = () => {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(LEGACY_ACCESS_KEY);
};

export const saveStravaTokens = async (uid: string | null, bundle: StravaTokenBundle) => {
  const enriched: StravaTokenBundle = {
    ...bundle,
    updatedAt: new Date().toISOString(),
  };
  saveLocalStravaTokens(enriched);

  if (uid && enriched.refreshToken && enriched.expiresAt) {
    try {
      await setDoc(doc(db, 'users', uid, 'private', 'strava'), enriched, { merge: true });
    } catch (err) {
      console.warn('Could not persist Strava tokens to Firestore:', err);
    }
  }
};

export const loadCloudStravaTokens = async (
  uid: string
): Promise<{ tokens: StravaTokenBundle | null; source: 'cloud' | 'local' | 'none' }> => {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'strava'));
    if (snap.exists()) {
      const data = snap.data() as StravaTokenBundle;
      if (data?.accessToken) {
        saveLocalStravaTokens(data);
        return { tokens: data, source: 'cloud' };
      }
    }
  } catch (err) {
    console.warn('Could not load Strava tokens from Firestore:', err);
  }
  const local = loadLocalStravaTokens();
  return local ? { tokens: local, source: 'local' } : { tokens: null, source: 'none' };
};

export const clearStravaTokens = async (uid: string | null) => {
  clearLocalStravaTokens();
  if (uid) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'private', 'strava'));
    } catch {
      // Ignore if doc does not exist
    }
  }
};

const performRefresh = async (
  uid: string | null,
  bundle: StravaTokenBundle
): Promise<string | null> => {
  if (!bundle.refreshToken) return null;

  const callRefresh = async (forceIdTokenRefresh: boolean) => {
    const firebaseToken = await getFirebaseIdToken(forceIdTokenRefresh);
    if (!firebaseToken) return null;
    return fetch('/api/strava/refresh', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseToken}`,
      },
      body: JSON.stringify({ refresh_token: bundle.refreshToken }),
    });
  };

  let res = await callRefresh(false);
  if (res && res.status === 401) {
    res = await callRefresh(true);
  }
  if (!res || !res.ok) return null;

  const refreshed = await res.json();
  if (!refreshed?.access_token) return null;

  const nextBundle: StravaTokenBundle = {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token || bundle.refreshToken,
    expiresAt: refreshed.expires_at,
  };
  await saveStravaTokens(uid, nextBundle);
  return nextBundle.accessToken;
};

/**
 * Returns a valid Strava access token, automatically refreshing via /api/strava/refresh if expired or expiring soon.
 */
export const getValidStravaAccessToken = async (
  uid: string | null,
  forceRefresh = false
): Promise<string | null> => {
  let bundle = loadLocalStravaTokens();
  if (!bundle && uid) {
    const loaded = await loadCloudStravaTokens(uid);
    bundle = loaded.tokens;
  }
  if (!bundle) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const isExpiring = Boolean(
    bundle.expiresAt && nowSec >= bundle.expiresAt - REFRESH_BUFFER_SECONDS
  );

  if (!forceRefresh && !isExpiring) {
    return bundle.accessToken;
  }

  if (!bundle.refreshToken) {
    return forceRefresh ? null : bundle.accessToken;
  }

  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = performRefresh(uid, bundle).finally(() => {
      inFlightRefreshPromise = null;
    });
  }

  return inFlightRefreshPromise;
};
