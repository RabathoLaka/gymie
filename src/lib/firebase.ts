import type { Auth, User } from 'firebase/auth';

// Static releases never load the auth SDK or contact a household server.
// Private hosts supply the Firebase web configuration at runtime.
export let auth: Auth | null = null;
export async function connectHousehold() {
  if (import.meta.env.VITE_HOUSEHOLD_SERVER !== 'true') return false;
  const res = await fetch('/api/household/status', { cache: 'no-store' });
  if (!res.ok) return false;
  const {cloudSyncConfigured, client} = await res.json();
  if (!cloudSyncConfigured || !client?.projectId || !client.apiKey || !client.authDomain) return false;
  const { initializeApp, getApp, getApps } = await import('firebase/app');
  const { getAuth } = await import('firebase/auth');
  auth = getAuth(getApps().length ? getApp() : initializeApp(client));
  return true;
}

export function observeUser(callback: (user:User | null) => void) {
  return auth?.onAuthStateChanged(callback);
}

export async function signInWithGoogle() {
  if (!auth) throw new Error('Household sync is unavailable.');
  const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  return signInWithPopup(auth, new GoogleAuthProvider());
}
export const logOut = () => auth?.signOut();

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!auth || !input.startsWith('/api/') || new URL(input, location.href).origin !== location.origin) {
    throw new Error('Household service unavailable.');
  }
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Sign in first.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + await auth.currentUser.getIdToken());
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  return fetch(input, { ...init, headers, redirect: 'error', cache: 'no-store' });
}
