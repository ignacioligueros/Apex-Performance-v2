import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';

export const AUTHORIZED_EMAIL = 'ignacio.ligueros@gmail.com';

const provider = new GoogleAuthProvider();
provider.setCustomParameters({
  login_hint: AUTHORIZED_EMAIL,
  prompt: 'select_account',
});

export const initAuth = (
  onAuthSuccess?: (user: User) => void,
  onAuthFailure?: (reason?: string) => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (!user) {
      onAuthFailure?.();
      return;
    }

    if (user.email?.toLowerCase() !== AUTHORIZED_EMAIL) {
      await auth.signOut();
      onAuthFailure?.(
        `Acceso denegado: solo ${AUTHORIZED_EMAIL} está autorizado para ingresar.`
      );
      return;
    }

    onAuthSuccess?.(user);
  });
};

export const googleSignIn = async (): Promise<{ user: User } | null> => {
  const result = await signInWithPopup(auth, provider);

  if (result.user.email?.toLowerCase() !== AUTHORIZED_EMAIL) {
    await auth.signOut();
    throw new Error(
      `Acceso denegado: esta aplicación es privada y solo ${AUTHORIZED_EMAIL} está autorizado para ingresar.`
    );
  }

  return { user: result.user };
};

export const getFirebaseIdToken = async (forceRefresh = false): Promise<string | null> => {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
};

export const logout = async () => {
  await auth.signOut();
};
