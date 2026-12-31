import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let cachedAccessToken: string | null = null;
let isSigningIn = false;

export async function consumeAuthRedirectResult(): Promise<{
  user: User;
  accessToken: string | null;
} | null> {
  const result = await getRedirectResult(auth);
  if (!result) return null;

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken ?? null;
  if (token) {
    cachedAccessToken = token;
  }
  return { user: result.user, accessToken: token };
}

export function initAuth(
  onAuthUpdate: (user: User | null, token: string | null) => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthUpdate(user, cachedAccessToken);
      } else if (!isSigningIn) {
        onAuthUpdate(user, null);
      }
    } else {
      cachedAccessToken = null;
      onAuthUpdate(null, null);
    }
  });
}

export async function googleSignIn(): Promise<void> {
  try {
    isSigningIn = true;
    await signInWithRedirect(auth, provider);
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
