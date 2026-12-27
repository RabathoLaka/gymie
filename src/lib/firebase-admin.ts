import {initializeApp, getApps, getApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {readFileSync} from 'node:fs';
import 'dotenv/config';

// Load only the Firebase web identifiers needed for sign-in. Never expose admin credentials.
export function getWebConfig() {
  let studio: Record<string, string> = {};
  if (process.env.GYMIE_USE_STUDIO_CONFIG === 'true') {
    try {
      studio = JSON.parse(readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8'));
    } catch { /* The host may instead provide all values via its environment. */ }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || studio.projectId,
    apiKey: process.env.FIREBASE_WEB_API_KEY || studio.apiKey,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || studio.authDomain,
  };
}
const adminApp = getApps().length ? getApp() : initializeApp({projectId: getWebConfig().projectId});
export const adminAuth = getAuth(adminApp);
