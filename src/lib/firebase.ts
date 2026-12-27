import type { Auth, User } from 'firebase/auth';
import {privateBuild, accountStorage} from '../utils/accountStorage';
export let auth: Auth | null = null;

// A saved public web configuration lets Firebase restore its own signed session
// offline. It never grants server access by itself.
export async function connectHousehold() {
  if (!privateBuild) return false;
  if (auth) return true;
  const cacheKey = 'gymie_public_web_config';
  let client;
  try {
    const response = await fetch('/api/household/status', {cache:'no-store',redirect:'error'});
    if (!response.ok) return false;
    const data = await response.json();
    if (!data.cloudSyncConfigured) return false;
    client = data.client;
    if (!client?.projectId || !client.apiKey || !client.authDomain) return false;
    localStorage.setItem(cacheKey, JSON.stringify(client));
  } catch {
    if (navigator.onLine) return false;
    client = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (!client?.projectId || !client.apiKey || !client.authDomain) return false;
  }
  const {initializeApp, getApp, getApps} = await import('firebase/app');
  const {getAuth} = await import('firebase/auth');
  auth = getAuth(getApps().length ? getApp() : initializeApp(client));
  return true;
}
function client() {
  if (!auth) throw new Error('Private sign-in is unavailable on this host.');
  return auth;
}
export function observeUser(callback: (user:User | null) => void) {
  return auth?.onAuthStateChanged(callback);
}
export async function providerLogin(kind:'Google'|'Apple'|'Facebook') {
  const {GoogleAuthProvider, FacebookAuthProvider, OAuthProvider, signInWithPopup} = await import('firebase/auth');
  const provider = kind === 'Google' ? new GoogleAuthProvider() : kind === 'Facebook' ? new FacebookAuthProvider() : new OAuthProvider('apple.com');
  provider.addScope('email');
  return signInWithPopup(client(), provider);
}
export const signInWithGoogle = () => providerLogin('Google');
export const signInWithApple = () => providerLogin('Apple');
export const signInWithFacebook = () => providerLogin('Facebook');
export async function registerWithEmail(email:string, password:string, username?:string) {
  const sdk = await import('firebase/auth');
  const result = await sdk.createUserWithEmailAndPassword(client(), email.trim(), password);
  if (username) await sdk.updateProfile(result.user, {displayName: username.trim()});
  await sdk.sendEmailVerification(result.user);
  return result;
}
export async function signInWithEmail(entry:string, password:string) {
  const sdk = await import('firebase/auth');
  let email = entry.trim();
  if (!email.includes('@')) {
    // A username alone must never disclose an account's email or sign-in method.
    const r = await fetch('/api/account/username-login', {method:'POST', redirect:'error', cache:'no-store',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({username:email,password})});
    if (!r.ok) throw new Error('Sign-in failed');
    email = (await r.json()).email;
  }
  return sdk.signInWithEmailAndPassword(client(), email, password);
}
export async function resendVerificationEmail() {
  const {sendEmailVerification} = await import('firebase/auth');
  const user = client().currentUser;
  if (!user) throw new Error('Sign in first.');
  await sendEmailVerification(user);
}
export async function reloadCurrentUser() {
  const user = client().currentUser;
  if (!user) return false;
  await user.reload();
  await user.getIdToken(true);
  return Boolean(client().currentUser?.emailVerified);
}
export async function requestPasswordReset(email:string) {
  const {sendPasswordResetEmail} = await import('firebase/auth');
  return sendPasswordResetEmail(client(), email.trim());
}
export async function logOut() {
  try {
    if (auth?.currentUser && 'serviceWorker' in navigator && accountStorage.getItem('pushPermissionProfile')) {
      const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        try {
          await authFetch('/api/push/device',{method:'DELETE',body:JSON.stringify({endpoint}),signal:AbortSignal.timeout(4000)});
        } finally {await subscription.unsubscribe();}
      }
      accountStorage.removeItem('pushPermissionProfile');
    }
  } catch { /* Do not keep someone signed in when the push service is offline. */ }
  await auth?.signOut();
}

export async function authFetch(input:string, init:RequestInit = {}): Promise<Response> {
  if (!auth || !input.startsWith('/api/') || new URL(input, location.href).origin !== location.origin) {
    throw new Error('Private service unavailable.');
  }
  const user = auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Sign in with a verified identity first.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + await user.getIdToken());
  if (user !== auth.currentUser) throw new Error('Account changed.');
  if (typeof init.body === 'string') headers.set('Content-Type','application/json');
  return fetch(input, {...init, headers, redirect:'error', cache:'no-store'});
}

export type GymieUser = User;
export function getActiveUser() { return auth?.currentUser ?? null; }
